"""Harness QA Playwright untuk PixelWarna.
Menjalankan www/ lewat server statis lokal (thread), Chromium headless,
mengumpulkan error konsol & pageerror. Dipakai semua skrip tests/test_*.py.
Jalankan:  cd tests && python3 -m pytest -q            (perlu: pytest)
       atau  python3 tests/smoke.py
"""
import os, sys, threading, functools, http.server, socketserver, json, time, atexit
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WWW = os.path.join(ROOT, 'www')
PORT = int(os.environ.get('PW_PORT', '8765'))
BASE = f'http://127.0.0.1:{PORT}/'
SHOTS = os.environ.get('PW_SHOTS', '/tmp/render')


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def serve():
    handler = functools.partial(Quiet, directory=WWW)
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    socketserver.ThreadingTCPServer.daemon_threads = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv


_srv = None
_pw = None


def ensure_server():
    global _srv
    if _srv is None:
        _srv = serve()
    return _srv


class Harness:
    """Konteks uji: browser + halaman + perekam error."""

    def __init__(self, viewport=None, mobile=False, dpr=2, storage=None):
        ensure_server()
        global _pw
        if _pw is None:
            _pw = sync_playwright().start()
        self.pw = _pw
        self.browser = self.pw.chromium.launch()
        opts = {'viewport': viewport or {'width': 1280, 'height': 800}, 'device_scale_factor': dpr, 'locale': 'id-ID'}
        if mobile:
            opts.update({'is_mobile': True, 'has_touch': True, 'user_agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36'})
        self.context = self.browser.new_context(**opts)
        if storage:
            self.context.add_init_script(f"window.__PW_TEST_STORAGE = {json.dumps(storage)};")
        self.page = self.context.new_page()
        self.errors, self.console = [], []
        self.page.on('pageerror', lambda e: self.errors.append(f'pageerror: {e}'))
        self.page.on('console', lambda m: self.console.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        self.page.on('requestfailed', lambda r: self.console.append(f'requestfailed: {r.url} {r.failure}'))
        self.page.on('response', lambda r: self.console.append(f'http {r.status}: {r.url}') if r.status >= 400 else None)

    def open(self, path=''):
        self.page.goto(BASE + path, wait_until='load')
        self.page.wait_for_function('window.PW && window.PW.app && window.PW.app.current() === "menu"', timeout=15000)
        return self

    def go(self, screen, params=None):
        self.page.evaluate('([s, p]) => PW.app.go(s, p)', [screen, params or {}])
        self.page.wait_for_function('(s) => PW.app.current() === s', arg=screen)
        return self

    def shot(self, name, full=False):
        os.makedirs(SHOTS, exist_ok=True)
        path = os.path.join(SHOTS, name + '.png')
        self.page.screenshot(path=path, full_page=full)
        return path

    def assert_no_errors(self, allow=()):
        # ERR_ABORTED = permintaan dibatalkan navigasi/muat ulang (bukan kegagalan): diabaikan
        # ERR_ABORTED = permintaan dibatalkan navigasi; ERR_BLOCKED_BY_ORB = browser memblokir respons layanan luar
        # (mis. HTML 'terlalu banyak permintaan' saat IP dibatasi) — aplikasi memakai fallback sendiri
        ign = list(allow) + ['net::ERR_ABORTED', 'net::ERR_BLOCKED_BY_ORB']
        bad = [e for e in self.errors if not any(a in e for a in ign)]
        badc = [c for c in self.console if not any(x in c for x in ign)]
        assert not bad, f'pageerror: {bad}'
        assert not badc, f'console: {badc}'

    def cell_center(self, idx):
        """Pusat petak (indeks) dalam koordinat halaman."""
        return self.page.evaluate('(i) => { const c = document.getElementById("game-canvas"); const r = c.getBoundingClientRect(); const R = PW.screens.game.renderer(); const p = R.project; return { x: r.left + R.ox + (i % p.cols + 0.5) * R.cell, y: r.top + R.oy + (((i / p.cols) | 0) + 0.5) * R.cell }; }', idx)

    def close(self):
        self.context.close()
        self.browser.close()
        # IDB per konteks baru → aman untuk paralel


def shutdown():
    global _pw
    if _pw:
        _pw.stop()
        _pw = None


atexit.register(shutdown)


# ── Fixture pytest ─────────────────────────────────────────────────────
try:
    import pytest

    @pytest.fixture(scope="session", autouse=True)
    def _server():
        ensure_server()
        yield
        shutdown()

    def _check_close(x):
        errs = list(x.errors)
        x.close()
        assert not errs, f'pageerror: {errs}'

    @pytest.fixture
    def h():
        x = Harness(viewport={'width': 1280, 'height': 800}, dpr=1)
        x.open()
        yield x
        _check_close(x)

    @pytest.fixture
    def mobile():
        x = Harness(viewport={'width': 390, 'height': 844}, mobile=True, dpr=2)
        x.open()
        yield x
        _check_close(x)

    @pytest.fixture
    def landscape():
        x = Harness(viewport={'width': 844, 'height': 390}, mobile=True, dpr=2)
        x.open()
        yield x
        _check_close(x)

    @pytest.fixture
    def tiny():
        x = Harness(viewport={'width': 360, 'height': 640}, mobile=True, dpr=2)
        x.open()
        yield x
        _check_close(x)
except ImportError:  # dijalankan sebagai skrip biasa (smoke.py)
    pass
