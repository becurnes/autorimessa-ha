"""API privata della companion. Il solo punto d'ingresso è il socket Unix di nginx."""
import hashlib
import hmac
import json
import re
import sqlite3
from contextlib import closing, contextmanager
from datetime import date, datetime, timezone, timedelta
from urllib.parse import parse_qs
from uuid import UUID

class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status

def check(ok, message="Controlla i dati inseriti."):
    if not ok:
        raise Problem("400 Bad Request", message)

def integer(n, low=1, high=99999999):
    check(type(n) is int and low <= n <= high)
    return n

def label(s, limit, required=True):
    check(isinstance(s, str) and len(s) <= limit and (s.strip() or not required))
    return s.strip()

def day(s):
    check(isinstance(s, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", s))
    return date.fromisoformat(s)

def summary(app, month):
    month = app.valid_month(month)
    with app.database() as db:
        db.execute("BEGIN")
        people = app.rows(db, "SELECT id,name FROM people ORDER BY id")
        past = app.prior_balances(db, month)
        owed = dict(db.execute("""SELECT person_id,SUM(cents) FROM shares
          JOIN expenses ON expense_id=expenses.id WHERE month=? GROUP BY person_id""",(month,)))
        credits = dict(db.execute("""SELECT person_id,SUM(cents) FROM payment_credits
          WHERE month=? AND cents>0 GROUP BY person_id""",(month,)))
        for p in people:
            k = p["id"]
            p.update(balance=owed.get(k,0)-credits.get(k,0),
                     arrears=sum(i["cents"] for i in past if i["person_id"]==k))
        entries = app.rows(db, """SELECT e.id,e.day,e.description,
            COALESCE(f.pending_cents,(SELECT SUM(cents) FROM shares WHERE expense_id=e.id),0) cents,
            f.pending_cents IS NOT NULL AS pending
            FROM expenses e LEFT JOIN fuel_records f ON f.expense=e.id
            WHERE month=? ORDER BY day DESC,e.id DESC LIMIT 20""",(month,))
        return dict(month=month,people=people,expenses=entries)

def add_expense(app, db, body):
    check(set(body)=={"day","month","description","people","cents"})
    day(body["day"])
    label(body["description"], 200)
    integer(body["cents"])
    ids = body["people"]
    check(isinstance(ids,list) and 1<=len(ids)<=50)
    for k in ids:
        integer(k)
        check(db.execute("SELECT 1 FROM people WHERE id=?", (k,)).fetchone(),
              "Persona non disponibile. Aggiorna il mese.")
    check(len(set(ids))==len(ids))
    return str(app.save_expense(db,body))

@contextmanager
def garage_db(app):
    with closing(sqlite3.connect(app.DB, timeout=8)) as db:
        app.fuel_sync.initialize(db)
        db.execute("""CREATE TABLE IF NOT EXISTS garages(
          owner TEXT PRIMARY KEY, rev INTEGER NOT NULL, payload TEXT NOT NULL)""")
        with db:
            yield db

def garage_data(app,db,owner):
    row=db.execute("SELECT rev,payload FROM garages WHERE owner=?", (owner,)).fetchone()
    return (row[0],json.loads(row[1])) if row else (0,app.empty())

def mileage(car):
    return max([car["initialKm"]]+[e["km"] for e in car["events"] if e.get("km") is not None])

def details(c):
    events = sorted(c["events"],key=lambda e:e["date"])
    total = {}
    cycles = []
    baseline = {}
    epoch = datetime(2001,1,1)
    for e in events:
        if e["kind"] in ("Rifornimento","Spesa","Manutenzione"):
            month = (epoch+timedelta(seconds=e["date"],hours=1)).strftime("%Y-%m")
            total[month] = total.get(month,0)+e["cents"]
        if e["kind"] != "Rifornimento":
            continue
        fuel,km,q = e["fuel"],e.get("km"),e.get("quantity")
        if km is None or not q or q<=0:
            baseline.pop(fuel,None)
            continue
        prev=baseline.get(fuel)
        if prev and km<prev["last"]:
            baseline.pop(fuel)
            prev=None
        if prev:
            prev["quantity"]+=q
            prev["cents"]+=e["cents"]
            prev["last"]=km
            if e["full"] and km>prev["start"]:
                cycles.append(dict(fuel=fuel,km=km-prev["start"],date=e["date"],
                                   quantity=prev["quantity"],cents=prev["cents"]))
        if e["full"]:
            baseline[fuel]=dict(start=km,last=km,quantity=0,cents=0)
    return dict(model=c["make"]+" "+c["model"],year=c["year"],months=total,
                cycles=cycles[-60:],baseline=baseline)


def garage(app,owner):
    with garage_db(app) as db:
        db.execute("BEGIN")
        rev,backup=garage_data(app,db,owner)
        cars=[]
        for c in backup["garage"]["cars"]:
            events=sorted((e for e in c["events"] if e["kind"]=="Rifornimento"),
                          key=lambda e:e["date"], reverse=True)[:10]
            cars.append(dict(**details(c),id=c["id"],name=c["name"],km=mileage(c),
                fuels=list(dict.fromkeys(f for f in (c["fuel"],c.get("secondaryFuel")) if f)),
                dues=[{k:d.get(k) for k in ("id","title","date","km","repeatMonths","repeatKm")} for d in c["dues"] if not d["done"]],
                fills=[{k:e.get(k) for k in ("id","date","km","quantity","fuel","station","cents","payment","stationAddress","unitPrice","full")} for e in events]))
        return dict(features=3,payments=backup["garage"]["preferences"]["payments"],revision=rev,cars=cars,pending=app.fuel_sync.pending(db,owner),
                    integrated=len(app.fuel_sync.KEY)>=32)

def add_fill(app,db,owner,user,key,b):
    check(set(b)-{"payment","price","stationAddress","photo"}=={"car","revision","day","seconds","km","milli","cents","fuel","station","full","paid"})
    rev,backup=garage_data(app,db,owner)
    if integer(b["revision"],0,2**53-1)!=rev:
        raise Problem("409 Conflict","Il garage è cambiato. Controlla la lettura e conferma.")
    car=next((c for c in backup["garage"]["cars"] if c["id"]==b["car"]),None)
    check(car and not any(e["id"].lower()==key for e in car["events"]))
    check(b["fuel"] and b["fuel"] in (car["fuel"],car.get("secondaryFuel")))
    check(type(b["full"]) is bool and type(b["paid"]) is bool)
    km=integer(b["km"],0,9999999)
    check(km>=mileage(car),"La lettura è inferiore a quella del veicolo.")
    cents=integer(b["cents"])
    quantity=integer(b["milli"],1,9999999)/1000
    seconds=integer(b["seconds"],-978307200,4102444800)
    stamp=datetime(2001,1,1,tzinfo=timezone.utc)+timedelta(seconds=seconds)
    check(abs((stamp.date()-day(b["day"])).days)<=1)
    check(len(app.fuel_sync.KEY)>=32,"Attiva il collegamento a rendiCo in Autorimessa.")
    car["events"].append(dict(id=key,kind="Rifornimento",date=seconds,title="Rifornimento",
        cents=cents,km=km,quantity=quantity,unitPrice=round(cents/100/quantity,4),
        fuel=b["fuel"],station=label(b["station"],80,False),full=b["full"],
        payment=label(b.get("payment",""),80,False),stationAddress=label(b.get("stationAddress",""),300,False),notes="",destination="",items=[],checks=[],rendico=dict(paid=b["paid"],day=b["day"])))
    event=car["events"][-1]
    if "price" in b:
        price=integer(b["price"],1,9999999)/10000
        check(abs(price*quantity-cents/100)<=0.011+quantity*0.00005+price*0.0005,"Importi incoerenti.")
        event["unitPrice"]=price
    if "photo" in b:
        import base64
        raw=base64.b64decode(b["photo"],validate=True)
        check(0<len(raw)<=1000000 and app.receipts.image_type(raw)=="image/jpeg" and raw.endswith(b"\xff\xd9"))
        app.receipts.initialize(db)
        photo=app.receipts.store(db,owner,raw)
        db.execute("UPDATE receipts SET attached=1 WHERE owner=? AND id=?",(owner,photo))
        event["receipt"]=dict(name="Scontrino.jpg",photo=photo)
    app.validate(backup)
    payload=json.dumps(backup,ensure_ascii=False,allow_nan=False,separators=(",",":"))
    check(len(payload.encode())<app.MAX-2048,"Il garage è troppo grande. Controllalo sul Mac.")
    app.fuel_sync.enqueue(db,owner,user,backup["garage"],dict(car=car["id"],event=key),rev+1)
    db.execute("UPDATE garages SET rev=?,payload=? WHERE owner=?",(rev+1,payload,owner))
    return key

def save_due(app,db,owner,key,b):
    from calendar import monthrange
    from uuid import uuid4
    check(set(b)<={"car","revision","id","title","date","km","done","repeatKm","repeatMonths"})
    rev,backup=garage_data(app,db,owner)
    if integer(b["revision"],0,2**53-1)!=rev:
        raise Problem("409 Conflict","Garage modificato. Controlla la scadenza prima di riprovare.")
    car=next((c for c in backup["garage"]["cars"] if c["id"]==b["car"]),None)
    check(car and type(b["done"]) is bool)
    rows=car["dues"]
    d=dict(id=b.get("id",key),title=label(b["title"],100),done=b["done"])
    if "date" in b:
        d["date"]=integer(b["date"],-978307200,4102444800)
    if "km" in b:
        d["km"]=integer(b["km"],1,9999999)
    check("date" in d or "km" in d)
    if "repeatMonths" in b:
        check("date" in d)
        d["repeatMonths"]=integer(b["repeatMonths"],1,600)
    if "repeatKm" in b:
        check("km" in d)
        d["repeatKm"]=integer(b["repeatKm"],1,9999999)
    if "id" in b:
        old=next((x for x in rows if x["id"]==d["id"]),None)
        check(old and not old["done"])
        rows[rows.index(old)]=d
    else:
        check(not d["done"])
        rows.append(d)
    if d["done"] and ("repeatMonths" in d or "repeatKm" in d):
        nxt=dict(d,id=str(uuid4()),done=False)
        if "repeatMonths" in d:
            base=datetime(2001,1,1)
            t=base+timedelta(seconds=d["date"])
            y,m=divmod(t.year*12+t.month-1+d["repeatMonths"],12)
            nxt["date"]=int((t.replace(year=y,month=m+1,day=min(t.day,monthrange(y,m+1)[1]))-base).total_seconds())
        else:
            nxt.pop("date",None)
        if "repeatKm" in d:
            nxt["km"]=integer(d["km"]+d["repeatKm"],1,9999999)
        else:
            nxt.pop("km",None)
        rows.append(nxt)
    app.validate(backup)
    payload=json.dumps(backup,ensure_ascii=False,allow_nan=False,separators=(",",":"))
    check(len(payload.encode())<app.MAX-2048)
    db.execute("UPDATE garages SET rev=?,payload=? WHERE owner=?",(rev+1,payload,owner))
    return d["id"]

def commit(app,config,data,due=False):
    auto=config["module"]=="auto"
    owner=config["owner"]
    check(set(data)=={"id","scope","body"} and isinstance(data["body"],dict))
    if data["scope"]!=config["scope"]:
        raise Problem("403 Forbidden","Associazione non valida.")
    key=label(data["id"],36).lower()
    check(str(UUID(key))==key and UUID(key).version==4)
    digest=hashlib.sha256((b"due:" if due else b"")+json.dumps(data["body"],sort_keys=True,allow_nan=False).encode()).hexdigest()
    with (garage_db(app) if auto else app.database()) as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS companion_receipts(
            owner TEXT, request TEXT, digest TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(owner,request))""")
        row=db.execute("SELECT digest,result FROM companion_receipts WHERE owner=? AND request=?",(owner,key)).fetchone()
        if row:
            if row[0]!=digest:
                raise Problem("422 Unprocessable Entity","Operazione già ricevuta con dati diversi.")
            return dict(id=data["id"],record=row[1])
        result=(save_due(app,db,owner,key,data["body"]) if due else add_fill(app,db,owner,config["user"],key,data["body"]) if auto
                else add_expense(app,db,data["body"]))
        db.execute("INSERT INTO companion_receipts VALUES(?,?,?,?)",(owner,key,digest,result))
    return dict(id=data["id"],record=result)

def endpoint(app,config):
    auto=config["module"]=="auto"
    errors=(ValueError,TypeError,KeyError,OverflowError,RecursionError)
    if not auto:
        errors+=(app.InputError,)
    def handle(env):
        auth=env.get("HTTP_AUTHORIZATION","")
        if not (re.fullmatch(r"Bearer [a-f0-9]{64}",auth) and
                hmac.compare_digest(hashlib.sha256(auth[7:].encode()).hexdigest(),config["digest"])):
            raise Problem("401 Unauthorized","Token non valido.")
        if not app.ALLOWED_USER or app.ALLOWED_USER!=config["user"]:
            raise Problem("403 Forbidden","Profilo disabilitato.")
        path=env["PATH_INFO"]
        method=env["REQUEST_METHOD"]
        if method=="GET" and path==("/v1/garage" if auto else "/v1/month"):
            if auto:
                result=garage(app,config["owner"])
            else:
                q=parse_qs(env["QUERY_STRING"],max_num_fields=1)
                result=summary(app,q["month"][0])
            return dict(scope=config["scope"],writable=config["write"],**result)
        if method=="POST" and auto and path=="/v1/retry" and config["write"]:
            size=int(env.get("CONTENT_LENGTH") or "0")
            check(0<size<=512 and env.get("CONTENT_TYPE")=="application/json")
            check(json.loads(env["wsgi.input"].read(size))==dict(scope=config["scope"]))
            with garage_db(app) as db:
                app.fuel_sync.flush(db,config["owner"])
                return dict(pending=app.fuel_sync.pending(db,config["owner"]))
        if method=="POST" and auto and path=="/v1/stations":
            size=int(env.get("CONTENT_LENGTH") or "0")
            check(0<size<=512 and env.get("CONTENT_TYPE")=="application/json")
            query=json.loads(env["wsgi.input"].read(size))
            check(isinstance(query,dict) and set(query) in ({"lat","lon","accuracy"},{"query"}))
            return dict(stations=app.stations.search(query))
        if method=="POST" and path in (("/v1/fill","/v1/due") if auto else ("/v1/expense",)):
            if not config["write"]:
                raise Problem("403 Forbidden","Consultazione soltanto.")
            check(env.get("CONTENT_TYPE")=="application/json")
            size=int(env.get("CONTENT_LENGTH") or "0")
            check(0<size<=(2097152 if path=="/v1/fill" else 8192))
            result=commit(app,config,json.loads(env["wsgi.input"].read(size)),path=="/v1/due")
            if path=="/v1/fill":
                # The event and receipt are already durable, even if delivery fails.
                with garage_db(app) as db:
                    app.fuel_sync.flush(db,config["owner"])
            return result
        raise Problem("404 Not Found","Funzione non disponibile.")
    def application(env,start):
        try:
            status,payload="200 OK",handle(env)
        except Problem as exc:
            status,payload=exc.status,dict(error=str(exc))
        except errors:
            status,payload="400 Bad Request",dict(error="Controlla i campi e la data.")
        except Exception:
            status,payload="503 Service Unavailable",dict(error="Servizio temporaneamente non disponibile.")
        body=json.dumps(payload,allow_nan=False).encode()
        start(status,[("Content-Type","application/json"),("Cache-Control","no-store"),("Content-Length",str(len(body)))])
        return [body]
    return application
