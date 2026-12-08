"""Validate the Codable backup format before committing a garage."""
from base64 import b64decode
from math import isfinite
import re
from uuid import UUID
from receipts import PHOTO_ID

KINDS = ('Rifornimento','Manutenzione','Spesa','Entrata','Percorso','Lettura','Lista di controllo')
PREFS = 'stations places payments services expenses incomes reasons inspections fuels'.split()

def require(condition):
    if not condition:
        raise ValueError('File o campi incompatibili con Autorimessa.')

def fields(obj, required, optional=()):
    require(isinstance(obj, dict))
    for name, kind in required.items():
        require(name in obj)
        typed(obj[name], kind)
    for name, kind in dict(optional).items():
        if obj.get(name) is not None:
            typed(obj[name], kind)

def typed(value, kind):
    if kind == 'id':
        require(isinstance(value,str) and str(UUID(value)) == value.lower())
    elif kind == 'num':
        require(type(value) in (float,int) and isfinite(value) and abs(value)<1e12)
    elif kind == 'date':
        typed(value,'num')
        require(-63113904000 <= value <= 252423993599)
    elif kind is int:
        require(type(value) is int and abs(value) <= 9007199254740991)
    else:
        require(type(value) is kind)

def records(seq, check):
    require(type(seq) is list)
    seen=set()
    for item in seq:
        fields(item,{'id':'id'})
        key=item['id'].lower()
        require(key not in seen)
        seen.add(key)
        check(item)
    return seen

def position(p):
    fields(p,{'latitude':'num','longitude':'num','date':'date'})
    require(abs(p['latitude'])<=90 and abs(p['longitude'])<=180)

def attachment(a):
    fields(a,{'name':str,'data':str})
    b64decode(a['data'], validate=True)

def event(e):
    fields(e,{'kind':str,'date':'date','title':str,'cents':int,'fuel':str,'full':bool,'station':str,'payment':str,'notes':str,'destination':str,'items':list,'checks':list},
           {'km':int,'quantity':'num','unitPrice':'num','startKm':int,'route':list,'stationAddress':str})
    require(e['kind'] in KINDS)
    if e.get('unitPrice') is not None: require(e['unitPrice'] >= 0)
    if e.get('stationAddress') is not None: require(len(e['stationAddress'])<=300)
    records(e['items'],lambda x:fields(x,{'name':str,'cents':int}))
    records(e['checks'],lambda x:fields(x,{'name':str,'done':bool}))
    for p in e.get('route') or []: position(p)
    if e.get('receipt') is not None:
        receipt = e['receipt']
        fields(receipt,{'name':str})
        if 'photo' in receipt:
            require(set(receipt)=={'name','photo'} and type(receipt['photo']) is str and
                    re.fullmatch(PHOTO_ID,receipt['photo']))
        else:
            attachment(receipt)

def car(c):
    fields(c,{**dict.fromkeys('name make model plate year vin fuel'.split(),str),'initialKm':int,'budget':int,'events':list,'dues':list},
           {'secondaryFuel':str,'tankCapacity':'num','purchaseCents':int,'saleCents':int,'notes':str,'documents':list})
    records(c['events'],event)
    records(c['dues'],lambda x:fields(x,{'title':str,'done':bool},{'date':'date','km':int,'repeatMonths':int,'repeatKm':int}))
    for doc in c.get('documents') or []: attachment(doc)
    if c.get('parking') is not None: position(c['parking'])

def validate(b):
    fields(b,{'version':int,'garage':dict})
    require(b['version']==1)
    g=b['garage']
    fields(g,{'cars':list,'preferences':dict},{'selected':'id'})
    ids=records(g['cars'],car)
    require(g.get('selected') is None or g['selected'].lower() in ids)
    fields(g['preferences'],dict.fromkeys(PREFS,list))
    for k in PREFS: require(all(type(s) is str for s in g['preferences'][k]))
