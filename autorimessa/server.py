import json
import sqlite3
import fuel_sync
from pathlib import Path
from validate import PREFS, validate

ALLOWED_USER = ''
DB = Path('/data/autorimessa.sqlite')
ROOT = Path(__file__).parent / 'static'
MAX = 16 * 1024 * 1024
ASSETS = {'/':('index.html','text/html'),'/app.js':('app.js','application/javascript'),'/style.css':('style.css','text/css')}

def empty():
    return {'version':1,'garage':{'preferences':{k:[] for k in PREFS},'cars':[]}}

def application(env, start):
    def reply(status, body, mime='application/json'):
        if mime=='application/json':
            body=json.dumps(body,allow_nan=False).encode()
        start(status,[('Content-Type',mime+'; charset=utf-8'),('Content-Length',str(len(body))),
            ('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),('Referrer-Policy','no-referrer'),
            ('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://photon.komoot.io; img-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'")])
        return [body]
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
            if not 0<length<=MAX: return reply('413 Payload Too Large',{'error':'Limite del garage: 16 MiB.'})
            req=json.loads(env['wsgi.input'].read(length))
            rev=req['revision']
            if type(rev) is not int or rev<0: raise ValueError()
            validate(req['backup'])
            payload=json.dumps(req['backup'],separators=(',',':'),ensure_ascii=False,allow_nan=False)
        except (ValueError,TypeError,KeyError,OverflowError,RecursionError):
            return reply('400 Bad Request',{'error':'Formato del garage non valido.'})
    conn=sqlite3.connect(DB,timeout=10)
    try:
        fuel_sync.initialize(conn)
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
            if ref:
                try:
                    fuel_sync.enqueue(conn,uid,env.get('HTTP_X_REMOTE_USER_NAME',''),req['backup']['garage'],ref,current+1)
                except (TypeError,KeyError,ValueError,StopIteration):
                    return reply('400 Bad Request',{'error':'Controlla importo, data e risposta sul rimborso.'})
            conn.execute('INSERT OR REPLACE INTO garages VALUES(?,?,?)',(uid,current+1,payload))
        error=fuel_sync.flush(conn,uid) if integrated else setup_error
        return reply('200 OK',{'revision':current+1,'syncError':error,'pending':fuel_sync.pending(conn,uid)})
    finally:
        conn.close()
