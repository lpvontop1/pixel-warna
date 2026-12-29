#!/usr/bin/env python3
"""PixelWarna — tools/screenshots.py
Membuat tangkapan layar README (docs/screenshots/) dari aplikasi yang benar-benar berjalan
(Chromium headless via Playwright, memakai harness tests/conftest.py).
Jalankan:  /home/z/.venv/bin/python3 tools/screenshots.py
Penulis: zdn_gg
"""
import os, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'screenshots')
TMP = '/tmp/render/shots'
os.environ['PW_SHOTS'] = TMP
os.makedirs(TMP, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, 'tests'))
import conftest  # noqa: E402
from test_revision import FIX, harness  # noqa: E402


def open_sample(x, key):
    """Buka contoh bawaan (dibangun sesuai permintaan, lalu disimpan & dibuka di layar game)."""
    x.page.evaluate('''async (k) => { const p = PW.samples.createProject(k); await PW.store.saveProject(p, PW.engine.thumbnail(p, 96)); await PW.app.go('game', { id: p.id }); }''', key)
    x.page.wait_for_timeout(500)

DESK = {'width': 1280, 'height': 800}
PONSEL = {'width': 360, 'height': 640}

# Pemandangan prosedural 120×90 (palet pasti, tanpa kuantisasi) — contoh LOD
SCENE = '''async () => {
  const W = 120, H = 90;
  const pal = ['#fff6d6', '#ffe3a3', '#fbc98a', '#f7b267', '#f9a55c', '#8a5bd6', '#2f6b4f', '#173a5e'];
  const idx = (x, y) => {
    const t = y / H;
    const jauh = 0.52 + 0.05 * Math.sin(x * 0.09), dekat = 0.7 + 0.05 * Math.sin(x * 0.17 + 2);
    if (t > 0.87) return 8;
    if (t > dekat) return 7;
    if (t > jauh) return 6;
    const dx = x - 0.62 * W, dy = y - 0.4 * H;
    if (dx * dx + dy * dy < (0.13 * H) * (0.13 * H)) return 1;
    if (t > 0.4) return 2;
    if (t > 0.26) return 3;
    if (t > 0.12) return 4;
    return 5;
  };
  const targets = new Uint16Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) targets[y * W + x] = idx(x, y);
  const p = PW.engine.create({ cols: W, rows: H, palette: pal, targets, name: 'Senja pantai' });
  await PW.store.saveProject(p, PW.engine.thumbnail(p, 96));
  await PW.app.go('game', { id: p.id });
}'''


def done(x):
    """Selesaikan seluruh petak (untuk jendela Selesai/timelapse)."""
    x.page.evaluate('''() => { const p = PW.screens.game.renderer().project; for (let num = 1; num <= p.palette.length; num++) for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === num && !p.cells[i]) { PW.screens.game.selectColor(num, false); PW.screens.game.paintCell(i); } }''')


def main():
    # 1) Menu utama (desktop)
    x = conftest.Harness(viewport=DESK, dpr=1)
    x.open(); x.page.wait_for_timeout(700); x.shot('menu'); x.close()

    # 2) Mewarnai di desktop: 24×24, separuh atas sudah diwarnai
    x = conftest.Harness(viewport=DESK, dpr=1)
    x.open(); open_sample(x, 'cat')
    x.page.evaluate('''() => { const R = PW.screens.game.renderer(), p = R.project; for (let i = 0; i < p.targets.length; i++) { if (((i / p.cols) | 0) < p.rows * 0.5 && p.targets[i]) { PW.screens.game.selectColor(p.targets[i], false); PW.screens.game.paintCell(i); } } PW.screens.game.selectColor(1, true); }''')
    x.page.wait_for_timeout(900); x.shot('game-desktop'); x.close()

    # 3) LOD: zoom jauh (hanya warna) vs zoom masuk (petak bernomor)
    x = conftest.Harness(viewport=DESK, dpr=1)
    x.open(); x.page.evaluate(SCENE); x.page.wait_for_timeout(600)
    print('LOD fit :', x.page.evaluate('PW.screens.game.renderer().lodInfo()'))
    x.shot('lod-jauh')
    x.page.evaluate('PW.screens.game.renderer().setCell(30, 0.62 * 1280, 0.4 * 800)'); x.page.wait_for_timeout(500)
    x.page.evaluate('PW.screens.game.renderer().setInteracting(false)'); x.page.wait_for_timeout(300)
    print('LOD masuk:', x.page.evaluate('PW.screens.game.renderer().lodInfo()'))
    x.shot('lod-masuk'); x.close()

    # 4) Wizard: preset sumbu warna (tombol)
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    x.open(); x.go('wizard', {'step': 1}); x.page.wait_for_timeout(200)
    with x.page.expect_file_chooser() as fc:
        x.page.click('.source--upload')
    fc.value.set_files(os.path.join(FIX, 'rich.png'))
    x.page.wait_for_selector('.preview-canvas', timeout=15000)
    x.page.wait_for_function('document.querySelectorAll(".paletteview__chip").length > 0', timeout=30000)
    x.page.click('.seg__opt:has-text("Sumbu warna")'); x.page.wait_for_timeout(300)
    x.page.click('.axis-preset:has-text("Biru→merah")'); x.page.wait_for_timeout(1500)
    x.shot('wizard'); x.close()

    # 5) Selesai 100% + timelapse (ponsel 360×640)
    x = harness(PONSEL, mobile=True, dpr=2)
    x.open(); open_sample(x, 'mushroom'); done(x)
    x.page.wait_for_selector('.modal__title:has-text("Selesai")', timeout=8000); x.page.wait_for_timeout(2600)
    x.shot('selesai-ponsel')
    x.page.click('.modal__foot .btn:has-text("Timelapse")')
    x.page.wait_for_selector('.modal__title:has-text("Timelapse")', timeout=5000); x.page.wait_for_timeout(1500)
    x.shot('timelapse-ponsel'); x.close()

    # 6) Kredit (desktop)
    x = conftest.Harness(viewport=DESK, dpr=1)
    x.open(); x.go('credits'); x.page.wait_for_timeout(500); x.shot('kredit'); x.close()

    os.makedirs(OUT, exist_ok=True)
    for f in sorted(os.listdir(TMP)):
        shutil.copy(os.path.join(TMP, f), os.path.join(OUT, f))
        print(f'{f}: {os.path.getsize(os.path.join(OUT, f)) // 1024} KiB')


if __name__ == '__main__':
    main()
