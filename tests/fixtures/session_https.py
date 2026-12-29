"""Run only via the disposable PR #8 manage.py shell (see FC-IR-06.md)."""
import http.client
import shutil
import ssl
import subprocess
import tempfile
import threading
from unittest.mock import patch
from wsgiref.simple_server import make_server, WSGIRequestHandler
from django.conf import settings
from django.core.management import call_command
from django.core.wsgi import get_wsgi_application
db = settings.DATABASES['default']
if db['ENGINE'] != 'django.db.backends.sqlite3' or db['NAME'] != ':memory:':
    raise RuntimeError('The session fixture requires in-memory SQLite')
origin = 'https://localhost:19456'
settings.DEBUG = False
settings.CSRF_COOKIE_SECURE = True
settings.CORS_ALLOWED_ORIGINS = [origin]
settings.CSRF_TRUSTED_ORIGINS = [origin]
settings.SMSC_LOGIN = settings.SMSC_PASSWORD = 'fixture'
call_command('migrate', interactive=False, verbosity=0, run_syncdb=True)
app = get_wsgi_application()


class Quiet(WSGIRequestHandler):

    def log_message(self, *args):
        pass

    def get_environ(self):
        e = super().get_environ()
        e['HTTPS'] = 'on'
        return e


def web(env, start):
    if env['SERVER_PORT'] == '19456':
        conn = http.client.HTTPConnection('127.0.0.1', 19893, timeout=12)
        uri = env['PATH_INFO']
        if env['QUERY_STRING']:
            uri += '?' + env['QUERY_STRING']
        headers = {'Host': 'localhost:19456', 'X-Forwarded-Proto': 'https'}
        conn.request('GET', uri, headers=headers)
        reply = conn.getresponse()
        body = reply.read()
        start(str(reply.status) + ' ' + reply.reason, [
            (h, v) for h, v in reply.getheaders()
            if h.lower() not in ('connection', 'transfer-encoding', 'keep-alive')
        ])
        conn.close()
        return [body]
    return app(env, start)


with (
    tempfile.TemporaryDirectory() as td,
    patch('apps.custom_auth.views.send_sms', return_value=(True, 'ok')),
    patch('apps.custom_auth.services.sms_code.secrets.randbelow', return_value=23456),
):
    key = td + '/key'
    cert = td + '/cert'
    subprocess.run([
        shutil.which('openssl') or 'openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
        '-subj', '/CN=localhost', '-keyout', key, '-out', cert
    ], check=True, stderr=subprocess.DEVNULL)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, key)

    def serve(port):
        s = make_server('127.0.0.1', port, web, handler_class=Quiet)
        s.socket = ctx.wrap_socket(s.socket, server_side=True)
        return s
    with serve(19456) as frontend, serve(19457) as backend:
        threading.Thread(target=frontend.serve_forever, daemon=True).start()
        print('READY', flush=True)
        backend.serve_forever()
