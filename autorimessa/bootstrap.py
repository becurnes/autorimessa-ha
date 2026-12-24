"""Read Supervisor settings, prepare SQLite storage and serve as an unprivileged user."""
import json
import os
import stat
import sys
from pathlib import Path

UID = 10001
DATA = Path('/data')

def prepare():
    os.umask(0o077)
    directory = os.open(DATA, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        # Supervisor supplies this file at startup. Invalid settings prevent startup.
        flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
        fd = os.open('options.json', flags, dir_fd=directory)
        with os.fdopen(fd, 'rb') as settings:
            if not stat.S_ISREG(os.fstat(settings.fileno()).st_mode):
                raise ValueError('Configurazione non valida')
            raw = settings.read(65537)
        if len(raw) > 65536:
            raise ValueError('Configurazione troppo grande')
        options = json.loads(raw)
        user = options.get('utente_autorizzato') or ''
        if not isinstance(user, str):
            raise ValueError('Nome utente non valido')
        for suffix in ('','-shm','-wal','-journal'):
            try:
                fd = os.open('autorimessa.sqlite' + suffix, flags, dir_fd=directory)
            except FileNotFoundError:
                continue
            try:
                info = os.fstat(fd)
                if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                    raise ValueError('File SQLite non valido')
                os.fchmod(fd,0o600)
                os.fchown(fd,UID,UID)
            finally:
                os.close(fd)
        os.fchmod(directory,0o700)
        os.fchown(directory,UID,UID)
    finally:
        os.close(directory)
    import mobile_tls
    mobile_tls.prepare(options, 'auto', UID, UID)
    os.setgroups([])
    os.setgid(UID)
    os.setuid(UID)
    return user, options.get("chiave_rendico") or ""

if __name__ == '__main__':
    sys.path.insert(0,'/app')
    allowed_user, fuel_key = prepare()
    import server
    from waitress import serve
    server.fuel_sync.KEY = fuel_key
    server.ALLOWED_USER = allowed_user
    server.enable_wal()
    import mobile_tls
    server.fuel_sync.TLS_HOST = os.environ.get('FUEL_TLS_HOST','')
    mobile_tls.start(server)
    serve(server.application, host='0.0.0.0', port=8099, threads=4,
          connection_limit=48, channel_timeout=20, cleanup_interval=5,
          max_request_header_size=16384, max_request_body_size=server.MAX,
          clear_untrusted_proxy_headers=True, expose_tracebacks=False)
