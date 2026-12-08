import json
import re
import sqlite3
import fuel_sync
import receipts
import stations
from pathlib import Path
from validate import PREFS, validate

ALLOWED_USER = ''
DB = Path('/data/autorimessa.sqlite')
ROOT = Path(__file__).parent / 'static'
MAX = 16 * 1024 * 1024
ASSETS = {
    '/': ('index.html', 'text/html'),
    '/app.js': ('app.js', 'application/javascript'),
    '/workspace.js': ('workspace.js', 'application/javascript'),
    '/style.css': ('style.css', 'text/css'),
    '/manifest.webmanifest': ('manifest.webmanifest', 'application/manifest+json'),
    '/icon-192.png': ('icon-192.png', 'image/png'),
    '/icon-512.png': ('icon-512.png', 'image/png'),
}

def empty():
    return {'version':1,'garage':{'preferences':{k:[] for k in PREFS},'cars':[]}}

def enable_wal():
    conn=sqlite3.connect(DB,timeout=10)
    try:
        conn.execute('PRAGMA journal_mode=WAL')
    finally:
        conn.close()

def application(env, start):
    def reply(status, body, mime='application/json', headers=()):
        if mime=='application/json':
            body=json.dumps(body,allow_nan=False).encode()
        binary = isinstance(body,bytes)
        content_type = mime if mime.startswith('image/') or mime=='application/octet-stream' else mime+'; charset=utf-8'
        start(status,[('Content-Type',content_type),
            ('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),('Referrer-Policy','no-referrer'),
            ('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; manifest-src 'self'; img-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"),
            *([('Content-Length',str(len(body)))] if binary else []), *headers])
        return [body] if binary else body
    uid=env.get('HTTP_X_REMOTE_USER_ID','').strip()
    if env.get('REMOTE_ADDR')!='172.30.32.2' or not uid:
        return reply('403 Forbidden',{'error':'Apri Autorimessa da Home Assistant.'})
    if ALLOWED_USER and env.get('HTTP_X_REMOTE_USER_NAME') != ALLOWED_USER:
        return reply('403 Forbidden', {'error':'Utente non autorizzato.'})
    path=env['PATH_INFO']
    method=env['REQUEST_METHOD']
    if path in ASSETS and method=='GET':
        name,mime=ASSETS[path]
        return reply('200 OK',(ROOT/name).read_bytes(),mime)
    if path=='/api/stations' and method=='POST':
        if env.get('HTTP_X_AUTORIMESSA')!='1' or env.get('CONTENT_TYPE','').split(';')[0]!='application/json':
            return reply('403 Forbidden',{})
        try:
            length=int(env.get('CONTENT_LENGTH',''))
            if not 0<length<=1024:
                raise ValueError('Richiesta di ricerca non valida.')
            data=json.loads(env['wsgi.input'].read(length))
            if type(data) is not dict:
                raise ValueError('Richiesta di ricerca non valida.')
            return reply('200 OK',{'stations':stations.search(data)})
        except (ValueError,TypeError,KeyError,RecursionError):
            return reply('400 Bad Request',{'error':'Controlla la posizione o cerca per comune o distributore.'})
        except RuntimeError as err:
            return reply('503 Service Unavailable',{'error':str(err)})
    if path=='/api/export' and method=='GET':
        return reply('200 OK',receipts.export(DB,uid,empty),'application/octet-stream',
                     [('Content-Disposition','attachment; filename="Autorimessa-backup.json"')])
    photo=re.fullmatch(r'/api/receipts/('+receipts.PHOTO_ID+r')',path)
    if photo and method=='GET':
        conn=sqlite3.connect(DB,timeout=10)
        try:
            receipts.initialize(conn)
            data=receipts.read(conn,uid,photo[1])
        finally:
            conn.close()
        if data is None:
            return reply('404 Not Found',{'error':'Scontrino non disponibile.'})
        mime=receipts.image_type(data)
        return reply('200 OK',data,mime,[('Content-Disposition','attachment')])
    if path=='/api/receipts' and method=='POST':
        if env.get('HTTP_X_AUTORIMESSA')!='1' or env.get('CONTENT_TYPE')!='application/octet-stream':
            return reply('403 Forbidden',{})
        try:
            length=int(env.get('CONTENT_LENGTH',''))
            if not 0<length<=receipts.MAX_PHOTO:
                return reply('413 Payload Too Large',{'error':'La copia preparata supera il limite di invio per singolo allegato.'})
            data=env['wsgi.input'].read(length)
            if len(data)!=length:
                raise ValueError()
        except ValueError:
            return reply('400 Bad Request',{'error':'Invio dell’allegato incompleto.'})
        conn=sqlite3.connect(DB,timeout=10)
        try:
            receipts.initialize(conn)
            with conn:
                receipts.expire(conn,uid)
                photo=receipts.store(conn,uid,data)
            return reply('201 Created',{'photo':photo})
        finally:
            conn.close()
    integrated=len(fuel_sync.KEY)>=32
    setup_error = ''
    if not integrated:
        reason = 'manca' if not fuel_sync.KEY else 'è troppo corta'
        setup_error = f'La chiave rendiCo letta da Autorimessa {reason}. Imposta la stessa chiave di almeno 32 caratteri nelle due app, salva e riavviale.'
    if path=='/api/fuel-sync' and method=='POST' and integrated and env.get('HTTP_X_AUTORIMESSA')=='1':
        db=sqlite3.connect(DB,timeout=10)
        try:
            fuel_sync.initialize(db)
            error=fuel_sync.flush(db,uid)
            return reply('200 OK',{'syncError':error,'pending':fuel_sync.pending(db,uid)})
        finally:
            db.close()
    if path!='/api/garage': return reply('404 Not Found',{})
    if method not in ('GET','PUT'): return reply('405 Method Not Allowed',{})
    if method=='PUT':
        if env.get('CONTENT_TYPE','').split(';')[0]!='application/json' or env.get('HTTP_X_AUTORIMESSA')!='1':
            return reply('403 Forbidden',{})
        try:
            length=int(env.get('CONTENT_LENGTH',''))
            if not 0<length<=MAX: return reply('413 Payload Too Large',{'error':'I dati del garage superano il limite di invio. Le foto archiviate hanno uno spazio separato.'})
            req=json.loads(env['wsgi.input'].read(length))
            rev=req['revision']
            if type(rev) is not int or rev<0: raise ValueError()
            validate(req['backup'])
        except (ValueError,TypeError,KeyError,OverflowError,RecursionError):
            return reply('400 Bad Request',{'error':'Formato del garage non valido.'})
    conn=sqlite3.connect(DB,timeout=10)
    try:
        fuel_sync.initialize(conn)
        receipts.initialize(conn)
        with conn:
            conn.execute('CREATE TABLE IF NOT EXISTS garages(owner TEXT PRIMARY KEY, rev INTEGER NOT NULL, payload TEXT NOT NULL)')
            if method=='PUT':
                conn.execute('BEGIN IMMEDIATE')
            row=conn.execute('SELECT rev,payload FROM garages WHERE owner=?',(uid,)).fetchone()
            current=row[0] if row else 0
            if method=='GET':
                return reply('200 OK',{'integrated':integrated,'setupError':setup_error,'pending':fuel_sync.pending(conn,uid),'revision':current,'backup':json.loads(row[1]) if row else empty()})
            if current!=rev:
                return reply('409 Conflict',{'error':'Il garage è cambiato su un altro dispositivo. Ricarica prima di riprovare.'})
            ref=req.get('fuel')
            removal=req.get('fuelDelete')
            if ref:
                try:
                    fuel_sync.enqueue(conn,uid,env.get('HTTP_X_REMOTE_USER_NAME',''),req['backup']['garage'],ref,current+1)
                except (TypeError,KeyError,ValueError,StopIteration):
                    return reply('400 Bad Request',{'error':'Controlla importo, data e risposta sul rimborso.'})
            if removal:
                try:
                    prior=json.loads(row[1]) if row else empty()
                    fuel_sync.delete(conn,uid,env.get('HTTP_X_REMOTE_USER_NAME',''),prior['garage'],
                                     req['backup']['garage'],removal,current+1)
                except (TypeError,KeyError,ValueError,StopIteration):
                    raise ValueError('Impossibile verificare il rifornimento da eliminare.')
            receipts.retain(conn,uid,req['backup'])
            payload=json.dumps(req['backup'],separators=(',',':'),ensure_ascii=False,allow_nan=False)
            conn.execute('INSERT OR REPLACE INTO garages VALUES(?,?,?)',(uid,current+1,payload))
        error=fuel_sync.flush(conn,uid) if integrated else setup_error
        return reply('200 OK',{'revision':current+1,'syncError':error,'pending':fuel_sync.pending(conn,uid),
                               'backup':req['backup']})
    except (ValueError,OverflowError,RecursionError) as err:
        return reply('400 Bad Request',{'error':str(err)})
    finally:
        conn.close()
