"""Transactional delivery queue for individual fuel expenses."""
import hashlib
import hmac
import http.client
import ipaddress
import ssl
import json
from datetime import date

HOST = '7dcb770a-rendiconti-familiari'
KEY = ''
TLS_HOST = ''

class SecureFuel(http.client.HTTPSConnection):
    def connect(self):
        # Resolve the original internal service and validate the configured certificate name.
        try:
            ipaddress.ip_address(TLS_HOST)
        except ValueError:
            context = self._context
        else:
            # Trust only the individually provisioned public certificate.
            # Missing or outdated trust material leaves the record queued.
            context = ssl.create_default_context(cafile='/config/rendico-public.pem')
            context.minimum_version = ssl.TLSVersion.TLSv1_2
        http.client.HTTPConnection.connect(self)
        self.sock = context.wrap_socket(self.sock, server_hostname=TLS_HOST)


def initialize(db):
    db.execute("""CREATE TABLE IF NOT EXISTS fuel_queue(
        owner TEXT, event TEXT, revision INTEGER, payload TEXT NOT NULL,
        PRIMARY KEY(owner,event))""")

def event_key(owner, car, event):
    return hashlib.sha256(json.dumps([owner,car.lower(),event.lower()]).encode()).hexdigest()

def queue(db, owner, body):
    db.execute("INSERT OR REPLACE INTO fuel_queue VALUES(?,?,?,?)",
               (owner,body['event'],body['revision'],json.dumps(body,ensure_ascii=False)))

def enqueue(db, owner, user, garage, ref, revision):
    vehicle = next(c for c in garage['cars'] if c['id']==ref['car'])
    event = next(e for e in vehicle['events'] if e['id']==ref['event'])
    info = event['rendico']
    if (event['kind']!='Rifornimento' or not 0<event['cents']<=99999999
            or type(info['paid']) is not bool):
        raise ValueError('Dati rimborso non validi.')
    day = date.fromisoformat(info['day']).isoformat()
    key = event_key(owner,vehicle['id'],event['id'])
    body = dict(event=key, revision=revision, user=user, day=day, cents=event['cents'],
                paid=info['paid'],
                description=' · '.join(filter(None,[vehicle['name'][:80],event['station'][:80]])) or 'Carburante')
    queue(db,owner,body)

def delete(db, owner, user, previous, current, ref, revision):
    vehicle = next(c for c in previous['cars'] if c['id']==ref['car'])
    event = next(e for e in vehicle['events'] if e['id']==ref['event'])
    if event['kind']!='Rifornimento' or any(e['id']==event['id']
        for car in current['cars'] if car['id']==vehicle['id'] for e in car['events']):
        raise ValueError('Rifornimento non eliminato.')
    if event.get('rendico'):
        queue(db, owner, dict(event=event_key(owner,vehicle['id'],event['id']),
                              revision=revision,user=user,deleted=True))

def pending(db,owner):
    return db.execute('SELECT COUNT(*) FROM fuel_queue WHERE owner=?',(owner,)).fetchone()[0]

def flush(db,owner):
    for event,rev,payload in db.execute('SELECT event,revision,payload FROM fuel_queue WHERE owner=? ORDER BY revision',(owner,)).fetchall():
        conn=SecureFuel(HOST,8453,timeout=3) if TLS_HOST else http.client.HTTPConnection(HOST,8101,timeout=3)
        body=payload.encode()
        try:
            signature=hmac.new(KEY.encode(),body,hashlib.sha256).hexdigest()
            conn.request('POST','/fuel',body,{'Host':TLS_HOST or HOST,'X-Fuel-Signature':signature,'Content-Type':'application/json'})
            response=conn.getresponse()
            result=json.loads(response.read(4096))
            if response.status!=200 or result.get('ok') is not True:
                if json.loads(payload).get('deleted') and result.get('error') == "'paid'":
                    return 'Aggiorna rendiCo alla versione 1.10.0 per completare l’eliminazione.'
                return result.get('error') or 'Verifica la chiave e l’utente configurati nelle due app.'
        except (OSError,http.client.HTTPException,ValueError):
            return 'rendiCo non raggiungibile. Verifica che sia aggiornato e avviato.'
        finally:
            conn.close()
        with db:
            db.execute('DELETE FROM fuel_queue WHERE owner=? AND event=? AND revision=?',(owner,event,rev))
    return ''
