"""Local search of the MIMIT registry of active fuel stations."""
import csv
from io import StringIO
from http.client import HTTPException
from math import asin, cos, radians, sin, sqrt
from pathlib import Path
from threading import Lock
from time import time
from urllib.request import urlopen

SOURCE = 'https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv'
CACHE = Path('/data/distributori-mimit.csv')
MAX_CSV = 12 * 1024 * 1024
REFRESH_SECONDS = 7 * 86400
RETRY_SECONDS = 900
_lock = Lock()
_records = ()
_refresh_at = 0


def parse(raw):
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = raw.decode('cp1252')
    lines = StringIO(text, newline='')
    first = lines.readline()
    if not first.casefold().lstrip().startswith('estrazione'):
        lines.seek(0)
    reader = csv.DictReader(lines, delimiter='|', quoting=csv.QUOTE_NONE)
    columns = {'idImpianto','Bandiera','Nome Impianto','Indirizzo','Comune','Provincia','Latitudine','Longitudine'}
    if not columns.issubset(reader.fieldnames or ()):
        raise ValueError('Intestazione MIMIT non valida')
    records = []
    for row in reader:
        station_id = (row['idImpianto'] or '').strip()
        address = (row['Indirizzo'] or '').strip()
        town = (row['Comune'] or '').strip()
        province = (row['Provincia'] or '').strip()
        if not station_id.isdecimal() or not (town or address):
            continue
        name = (row['Nome Impianto'] or '').strip()
        brand = (row['Bandiera'] or '').strip()
        if brand and name and brand.casefold() not in name.casefold() and brand.casefold() != 'pompe bianche':
            name = brand + ' · ' + name
        name = name or brand or 'Distributore'
        try:
            lat, lon = (float(row[key].replace(',','.')) for key in ('Latitudine','Longitudine'))
            point = (lat, lon) if 35 <= lat <= 48 and 5 <= lon <= 20 else None
        except (ValueError, AttributeError):
            point = None
        locality = ' '.join(filter(None,[town,'('+province+')' if province else '']))
        display = {'id':station_id,'name':name[:200],'address':', '.join(filter(None,[address,locality]))[:300]}
        searchable = ' '.join([name, brand, town, province, address]).casefold()
        records.append((display, point, searchable))
    if not records:
        raise ValueError('Anagrafica MIMIT vuota')
    return tuple(records)


def registry():
    global _records, _refresh_at
    now = time()
    if _records and now < _refresh_at:
        return _records
    if not _lock.acquire(blocking=False):
        if _records:
            return _records
        raise RuntimeError('Aggiornamento dell’anagrafica in corso. Riprova tra poco.')
    try:
        if not _records and now < _refresh_at:
            raise RuntimeError('Anagrafica MIMIT non disponibile. Riprova più tardi o inserisci i dati a mano.')
        if not _records:
            try:
                _records = parse(CACHE.read_bytes())
                _refresh_at = CACHE.stat().st_mtime + REFRESH_SECONDS
            except (OSError, ValueError):
                pass
        if now >= _refresh_at:
            _refresh_at = now + RETRY_SECONDS
            try:
                with urlopen(SOURCE, timeout=7) as reply:
                    raw = reply.read(MAX_CSV + 1)
                if len(raw) > MAX_CSV:
                    raise ValueError('Anagrafica MIMIT troppo grande')
                downloaded = parse(raw)
                staging = CACHE.with_suffix('.tmp')
                staging.write_bytes(raw)
                staging.replace(CACHE)
                _records = downloaded
                _refresh_at = now + REFRESH_SECONDS
            except (OSError, HTTPException, ValueError):
                # Search remains available from the latest complete local copy.
                pass
        if not _records:
            raise RuntimeError('Anagrafica MIMIT non disponibile. Riprova più tardi o inserisci i dati a mano.')
        return _records
    finally:
        _lock.release()


def search(data):
    query = data.get('query')
    point = None
    if query is not None:
        if type(query) is not str or not 2 <= len(query.strip()) <= 100:
            raise ValueError('Inserisci almeno due caratteri del comune o del distributore.')
        terms = query.casefold().replace(',', ' ').split()
        if not terms:
            raise ValueError('Inserisci il comune o la via.')
    else:
        lat, lon = data['lat'], data['lon']
        if type(lat) not in (int,float) or type(lon) not in (int,float) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError('Posizione non valida.')
        accuracy = data.get('accuracy', 100)
        if type(accuracy) not in (int,float) or not 0 <= accuracy <= 10000:
            raise ValueError('Posizione troppo imprecisa. Cerca per comune o distributore.')
        radius = 5000
        point = (lat,lon)
    if point is None:
        matches = [display for display, _, label in registry() if all(term in label for term in terms)]
        return matches[:12]
    lat_rad = radians(lat)
    matches = []
    for display, station, _ in registry():
        if station is None:
            continue
        slat, slon = station
        if abs(slat-lat) > 0.046 or abs(slon-lon) > 0.07:
            continue
        a = sin(radians(slat-lat)/2)**2 + cos(lat_rad)*cos(radians(slat))*sin(radians(slon-lon)/2)**2
        distance = 12742000 * asin(sqrt(min(1,a)))
        if distance <= radius:
            matches.append(({**display,'distance':round(distance/50)*50}, distance))
    return [display for display, _ in sorted(matches,key=lambda item:item[1])[:6]]
