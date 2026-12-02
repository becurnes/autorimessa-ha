"""Transactional delivery queue for individual fuel expenses."""
import hashlib
import hmac
import http.client
import json
from datetime import date

HOST = '7dcb770a-rendiconti-familiari'
KEY = ''

def initialize(db):
    db.execute("""CREATE TABLE IF NOT EXISTS fuel_queue(
        owner TEXT, event TEXT, revision INTEGER, payload TEXT NOT NULL,
        PRIMARY KEY(owner,event))""")

def enqueue(db, owner, user, garage, ref, revision):
    vehicle = next(c for c in garage['cars'] if c['id']==ref['car'])
    event = next(e for e in vehicle['events'] if e['id']==ref['event'])
    info = event['rendico']
    if (event['kind']!='Rifornimento' or not 0<event['cents']<=99999999
            or type(info['paid']) is not bool or not isinstance(info['person'],str)
            or not 0<len(info['person'].strip())<=60):
        raise ValueError('Dati rimborso non validi.')
    day = date.fromisoformat(info['day']).isoformat()
    key = hashlib.sha256(json.dumps([owner,vehicle['id'].lower(),event['id'].lower()]).encode()).hexdigest()
    body = dict(event=key, revision=revision, user=user, day=day, cents=event['cents'],
                person=info['person'].strip(), paid=info['paid'],
                description=' · '.join(filter(None,[vehicle['name'][:80],event['station'][:80]])) or 'Carburante')
    db.execute("INSERT OR REPLACE INTO fuel_queue VALUES(?,?,?,?)",
               (owner,key,revision,json.dumps(body,ensure_ascii=False)))

def pending(db,owner):
    return db.execute('SELECT COUNT(*) FROM fuel_queue WHERE owner=?',(owner,)).fetchone()[0]

def flush(db,owner):
    for event,rev,payload in db.execute('SELECT event,revision,payload FROM fuel_queue WHERE owner=? ORDER BY revision',(owner,)).fetchall():
        conn=http.client.HTTPConnection(HOST,8101,timeout=3)
        body=payload.encode()
        try:
            signature=hmac.new(KEY.encode(),body,hashlib.sha256).hexdigest()
            conn.request('POST','/fuel',body,{'X-Fuel-Signature':signature,'Content-Type':'application/json'})
            response=conn.getresponse()
            result=json.loads(response.read(4096))
            if response.status!=200 or result.get('ok') is not True:
                return result.get('error') or 'Verifica la chiave e l’utente configurati nelle due app.'
        except (OSError,http.client.HTTPException,ValueError):
            return 'rendiCo non raggiungibile. Verifica che sia aggiornato e avviato.'
        finally:
            conn.close()
        with db:
            db.execute('DELETE FROM fuel_queue WHERE owner=? AND event=? AND revision=?',(owner,event,rev))
    return ''
