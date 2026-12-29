"""QA responsif: banyak ukuran layar, tak ada overflow horizontal, elemen kunci di dalam viewport,
tombol alat & zoom tidak menutupi, tanpa error. Sekaligus membuat tangkapan untuk penilaian VLM (F19)."""
import os, pytest
VIEWPORTS = [(320, 568), (360, 640), (390, 844), (412, 915), (768, 1024), (1024, 768), (1280, 800), (1920, 1080), (844, 390), (667, 375)]
SHOTS = os.environ.get('PW_SHOTS', '/tmp/render') + '/resp'
os.makedirs(SHOTS, exist_ok=True)


def check(h, tag):
    r = h.page.evaluate('''() => {
      const de = document.documentElement;
      const bad = [];
      // wadah gulir vertikal terdekat (modal/panel yang bisa digulir): isinya sah berada di luar viewport
      const scrollParent = (el, root) => { let p = el.parentElement; while (p && p !== root && p !== document.body && !p.classList.contains('screen')) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) return p; p = p.parentElement; } return null; };
      const hParent = (el, root) => { let p = el.parentElement; while (p && p !== root && p !== document.body && !p.classList.contains('screen')) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1) return p; p = p.parentElement; } return null; };
      for (const el of document.querySelectorAll('.screen.is-active button, .screen.is-active input, .modal button, .modal input, .popmenu button')) {
        const b = el.getBoundingClientRect(); if (!b.width) continue;
        const sp = scrollParent(el, de);   // wadah gulir vertikal
        const hs = hParent(el, de);        // strip gulir horizontal (contoh gambar, palet)
        const name = (el.id || el.className);
        if (!hs) {
          if (b.left < -1 || b.right > innerWidth + 1) { bad.push(name + ' keluar layar (x) ' + Math.round(b.left) + ',' + Math.round(b.right)); continue; }
          if (sp) { const sb = sp.getBoundingClientRect(); if (b.left < sb.left - 1 || b.right > sb.right + 1) { bad.push(name + ' melebar keluar wadah gulir ' + Math.round(b.left) + ',' + Math.round(b.right) + ' wadah ' + Math.round(sb.left) + ',' + Math.round(sb.right)); continue; } }
        }
        if (!sp && (b.top < -1 || b.bottom > innerHeight + 1)) bad.push(name + ' ' + Math.round(b.left) + ',' + Math.round(b.top) + ',' + Math.round(b.right) + ',' + Math.round(b.bottom));
      }
      const act = document.querySelector('.screen.is-active');
      const sw = Math.max(act.scrollWidth, de.scrollWidth);
      return { sw, iw: innerWidth, sh: act.scrollHeight, ih: innerHeight, bad };
    }''')
    assert r['sw'] <= r['iw'] + 1, f'[{tag}] overflow horizontal: scrollWidth {r["sw"]} > {r["iw"]}'
    assert not r['bad'], f'[{tag}] elemen keluar viewport: {r["bad"][:5]}'
    # layar kecuali wizard/gallery boleh digulir; menu harus muat
    h.shot('resp-' + tag)


@pytest.mark.parametrize('w,h', VIEWPORTS)
def test_menu_and_game(w, h):
    from conftest import Harness
    x = Harness(viewport={'width': w, 'height': h}, mobile=(w < 1000), dpr=2)
    try:
        x.open(); x.page.wait_for_timeout(350)
        check(x, f'menu-{w}x{h}')
        ids = x.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
        x.go('game', {'id': [i for i, n in ids if n == 'Kucing oren' or n == 'Hati kecil'][0]}); x.page.wait_for_timeout(350)
        check(x, f'game-{w}x{h}')
        # tray alat & zoom tidak menutupi palet / bar; berada di dalam stage
        boxes = x.page.evaluate('''() => ['game-stage', 'game-canvas'].map(id => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })''')
        for sel in ('.stage__tools', '.stage__zoom'):
            b = x.page.locator(sel).bounding_box()
            assert b['x'] >= boxes[0][0] - 1 and b['y'] >= boxes[0][1] - 1 and b['x'] + b['width'] <= boxes[0][2] + 1 and b['y'] + b['height'] <= boxes[0][3] + 1, sel
        t = x.page.locator('.stage__tools').bounding_box(); z = x.page.locator('.stage__zoom').bounding_box()
        assert t['x'] + t['width'] <= z['x'] or t['y'] + t['height'] <= z['y'] or z['x'] + z['width'] <= t['x'], 'tray alat dan zoom bertumpuk'
        # palet tidak menutupi kanvas (berada di luar stage)
        pb = x.page.locator('.palette').bounding_box()
        assert pb['y'] >= boxes[0][3] - 1 or pb['x'] >= boxes[0][2] - 1 or pb['x'] + pb['width'] <= boxes[0][0] + 1
        x.page.evaluate('PW.settings.open()'); x.page.wait_for_timeout(300)
        check(x, f'settings-{w}x{h}'); x.page.keyboard.press('Escape'); x.page.wait_for_timeout(150)
        x.go('gallery'); x.page.wait_for_timeout(250); check(x, f'gallery-{w}x{h}')
        x.go('wizard', {'step': 1}); x.page.wait_for_timeout(250); check(x, f'wizard1-{w}x{h}')
        x.go('credits'); x.page.wait_for_timeout(250); check(x, f'credits-{w}x{h}')
        assert not [e for e in x.errors if 'pageerror' in e], x.errors
    finally:
        x.close()
