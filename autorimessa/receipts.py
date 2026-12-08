"""Private photo storage and portable backups."""
from base64 import b64decode, b64encode
import json
import re
import sqlite3
import time
from uuid import uuid4

MAX_PHOTO = 15 * 1024 * 1024
PHOTO_ID = r'[0-9a-f]{32}'
STAGED_SECONDS = 86400


def initialize(db):
    db.execute("""CREATE TABLE IF NOT EXISTS receipts (
        owner TEXT NOT NULL, id TEXT NOT NULL, data BLOB NOT NULL,
        created INTEGER NOT NULL, attached INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(owner,id))""")


def image_type(data):
    if data.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'image/webp'
    if data[4:8] == b'ftyp' and data[8:12] in (b'heic', b'heix', b'mif1', b'msf1'):
        return 'image/heic'
    return 'application/octet-stream'


def store(db, owner, data):
    photo = uuid4().hex
    db.execute('INSERT INTO receipts(owner,id,data,created) VALUES(?,?,?,?)',
               (owner, photo, data, int(time.time())))
    return photo


def read(db, owner, photo):
    row = db.execute('SELECT data FROM receipts WHERE owner=? AND id=?', (owner, photo)).fetchone()
    return row[0] if row else None


def expire(db, owner):
    db.execute('DELETE FROM receipts WHERE owner=? AND attached=0 AND created<?',
               (owner, int(time.time()) - STAGED_SECONDS))


def retain(db, owner, backup):
    """Replace inline attachments and reconcile photos in the garage transaction."""
    available = {photo: attached for photo, attached in db.execute(
        'SELECT id,attached FROM receipts WHERE owner=?', (owner,))}
    referenced = set()
    for car in backup['garage']['cars']:
        for event in car['events']:
            receipt = event.get('receipt')
            if not receipt:
                continue
            if 'data' in receipt:
                receipt['photo'] = store(db, owner, b64decode(receipt.pop('data'), validate=True))
                available[receipt['photo']] = 0
            photo = receipt['photo']
            if photo not in available:
                raise ValueError('Uno scontrino non è più disponibile. Ricarica il garage o allega di nuovo la foto.')
            referenced.add(photo)
    db.executemany('UPDATE receipts SET attached=1 WHERE owner=? AND id=?',
                   ((owner, photo) for photo in referenced if not available[photo]))
    db.executemany('DELETE FROM receipts WHERE owner=? AND id=?',
                   ((owner, photo) for photo, attached in available.items() if attached and photo not in referenced))


def portable_json(db, owner, value):
    """Stream valid version-1 JSON, loading one archived receipt at a time."""
    if type(value) is dict:
        if 'photo' in value and re.fullmatch(PHOTO_ID, str(value['photo'])) and set(value) == {'name','photo'}:
            data = read(db, owner, value['photo'])
            value = {'name':value['name'],'data':b64encode(data).decode('ascii')} if data is not None else None
        if value is not None:
            yield b'{'
            for i, (key, child) in enumerate(value.items()):
                if i:
                    yield b','
                yield json.dumps(key, ensure_ascii=False).encode() + b':'
                yield from portable_json(db, owner, child)
            yield b'}'
            return
    if type(value) is list:
        yield b'['
        for i, child in enumerate(value):
            if i:
                yield b','
            yield from portable_json(db, owner, child)
        yield b']'
        return
    yield json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',',':')).encode()


def export(path, owner, empty):
    db = sqlite3.connect(path,timeout=10)
    try:
        initialize(db)
        db.execute('CREATE TABLE IF NOT EXISTS garages(owner TEXT PRIMARY KEY, rev INTEGER NOT NULL, payload TEXT NOT NULL)')
        db.execute('BEGIN')
        row = db.execute('SELECT payload FROM garages WHERE owner=?', (owner,)).fetchone()
        backup = json.loads(row[0]) if row else empty()
        chunk = bytearray()
        for part in portable_json(db, owner, backup):
            chunk.extend(part)
            if len(chunk) >= 65536:
                yield bytes(chunk)
                chunk.clear()
        if chunk:
            yield bytes(chunk)
    finally:
        db.close()
