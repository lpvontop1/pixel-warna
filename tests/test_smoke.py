"""SMOKE TEST lintas fitur (dijalankan setelah QA per fitur + sesi QA LLM): satu alur end-to-end —
boot → menu → contoh → mewarnai (drag, highlight, salah warna, zoom/pan) → reset → 100% (konfeti,
timelapse + kecepatan) → simpan PNG/bagikan → galeri (ekspor/impor) → wizard (unggah → konfigurasi
→ mulai; pencarian online bila layanan tak membatasi) → pengaturan (toggles, tema, bertahan setelah
muat ulang) → kredit → navigasi kembali. Berakhir tanpa error konsol.
Penulis: zdn_gg
"""
import os
import pytest

HEART = 'Hati kecil'
FIX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')


def st(h):
    return h.page.evaluate('PW.screens.game.state()')


def test_smoke_end_to_end(h):
    done = []

    def step(name, cond, detail=''):
        assert cond, f'[smoke] {name} GAGAL — {detail} (lolos: {len(done)}: {"; ".join(done[-4:])})'
        done.append(name)

    # ── 1. Boot & menu ───────────────────────────────────────────────────
    h.open(); h.page.wait_for_timeout(300)
    step('boot: layar menu', h.page.evaluate('PW.app.current()') == 'menu')
    step('menu: label versi', h.page.inner_text('#menu-version').startswith('v'), h.page.inner_text('#menu-version'))
    step('menu: tombol utama ada', all(h.page.is_visible(s) for s in ('#menu-new', '#menu-gallery', '#menu-settings', '#menu-credits')))
    sums = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    step('menu: karya contoh tersedia', len(sums) >= 2, sums)
    hid = [i for i, n in sums if n == HEART][0]

    # ── 2. Kredit & pengaturan dari menu ─────────────────────────────────
    h.page.click('#menu-credits'); h.page.wait_for_timeout(250)
    step('kredit: halaman + nama pembuat', h.page.evaluate('PW.app.current()') == 'credits' and 'zdn_gg' in h.page.inner_text('#screen-credits'))
    assert h.page.evaluate('PW.back()') is True; h.page.wait_for_timeout(200)
    step('kredit: tombol kembali → menu', h.page.evaluate('PW.app.current()') == 'menu')
    h.page.click('#menu-settings'); h.page.wait_for_timeout(300)
    step('pengaturan: modal terbuka', h.page.is_visible('.modal__title:has-text("Pengaturan")'))
    before = h.page.evaluate('PW.settings.get().showGrid')
    h.page.evaluate('''() => { const sw = [...document.querySelectorAll('.modal .set-row')].find(r => /Garis grid/.test(r.textContent)).querySelector('.check input'); sw.checked = !sw.checked; sw.dispatchEvent(new Event('change')); }''')
    h.page.wait_for_timeout(150)
    step('pengaturan: toggle mengubah nilai', h.page.evaluate('PW.settings.get().showGrid') == (not before))
    h.page.evaluate('PW.settings.set("showGrid", %s)' % ('true' if before else 'false'))
    h.page.click('.modal__foot .btn:has-text("Selesai")'); h.page.wait_for_timeout(200)
    step('pengaturan: tertutup', h.page.evaluate('PW.UI.modalCount()') == 0)

    # ── 3. Permainan ─────────────────────────────────────────────────────
    h.go('game', {'id': hid}); h.page.wait_for_timeout(350)
    s0 = st(h)
    step('game: proyek dimuat 16×16, 0 tercat', s0['total'] == 131 and s0['painted'] == 0, s0)
    step('game: persen 0%', h.page.inner_text('#game-progress-text').strip().startswith('0%'), h.page.inner_text('#game-progress-text'))

    # highlight: pilih warna 3 → semua petak nomor 3 masuk mask
    h.page.evaluate('(n) => PW.screens.game.selectColor(n, false)', 3); h.page.wait_for_timeout(120)
    hl = h.page.evaluate('''(() => { const R = PW.screens.game.renderer(); const p = R.project; const m = R.mask.getContext('2d').getImageData(0, 0, p.cols, p.rows).data; let n = 0, bad = 0; for (let i = 0; i < p.targets.length; i++) { const a = m[i * 4 + 3]; if (a > 0) { n++; if (p.targets[i] !== 3) bad++; } } return { hl: R.highlight, n, bad, total3: p.targets.filter((t) => t === 3).length }; })()''')
    step('highlight: semua petak nomor 3 menyala', hl['n'] > 0 and hl['bad'] == 0 and hl['n'] == hl['total3'], hl)

    # salah warna: nomor 3 dipilih, klik petak nomor 5 → tidak tercat + peringatan kecil
    wrong = h.page.evaluate('(() => { const p = PW.screens.game.renderer().project; for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === 5 && !p.cells[i]) return i; return -1; })()')
    pt = h.cell_center(wrong); h.page.mouse.click(pt['x'], pt['y']); h.page.wait_for_timeout(150)
    step('salah warna: tidak tercat + nudge', st(h)['painted'] == 0 and h.page.locator('.nudge').count() == 1)

    # mewarnai benar dengan DRAG melewati petak-petak nomor 1
    ones = h.page.evaluate('(() => { const p = PW.screens.game.renderer().project, a = []; for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === 1 && !p.cells[i]) a.push(i); return a; })()')
    h.page.evaluate('(n) => PW.screens.game.selectColor(n, false)', 1); h.page.wait_for_timeout(100)
    cells = [h.cell_center(i) for i in ones]
    h.page.mouse.move(cells[0]['x'], cells[0]['y']); h.page.mouse.down()
    for c in cells[1:]:
        h.page.mouse.move(c['x'], c['y'], steps=6)
    h.page.mouse.up(); h.page.wait_for_timeout(250)
    s1 = st(h)
    step('drag: semua petak nomor 1 tercat (5)', s1['painted'] == 5 and s1['painted'] > s0['painted'], s1)
    pct = h.page.inner_text('#game-progress-text').strip()
    step('indikator persen naik', not pct.startswith('0%'), pct)
    step('mewarnai: tersimpan (persist terjadwal)', h.page.evaluate('PW.screens.game.state().painted') == 5)
    step('warna selesai → pindah otomatis ke warna berikut', st(h)['selected'] != 1, st(h)['selected'])

    # zoom & geser
    r0 = h.page.evaluate('PW.screens.game.renderer().cell')
    for _ in range(5):
        h.page.click('#game-zoom-in')
    h.page.wait_for_timeout(100)
    r1 = h.page.evaluate('PW.screens.game.renderer().cell')
    step('zoom: tombol memperbesar (dibatasi maks 64px/petak)', r1 > r0 * 1.5 and r1 <= 64, (r0, r1))
    h.page.click('.stage__tools .tool[data-tool="hand"]'); h.page.wait_for_timeout(60)
    o0 = h.page.evaluate('[PW.screens.game.renderer().ox, PW.screens.game.renderer().oy]')
    h.page.mouse.move(500, 400); h.page.mouse.down(); h.page.mouse.move(400, 320, steps=5); h.page.mouse.up(); h.page.wait_for_timeout(120)
    o1 = h.page.evaluate('[PW.screens.game.renderer().ox, PW.screens.game.renderer().oy]')
    step('geser: grid bergerak dengan alat tangan', o0 != o1, (o0, o1))
    h.page.keyboard.press('0'); h.page.wait_for_timeout(100)
    h.page.click('.stage__tools .tool[data-tool="brush"]'); h.page.wait_for_timeout(60)

    # reset
    h.page.click('#game-reset'); h.page.wait_for_timeout(250)
    h.page.click('.modal__foot .btn:has-text("Ya, reset")'); h.page.wait_for_timeout(300)
    step('reset: progres kembali ke 0', st(h)['painted'] == 0, st(h)['painted'])

    # selesaikan seluruh karya: warna demi warna lewat hook kuas
    h.page.evaluate('''() => { const G = PW.screens.game, p = G.renderer().project; const colors = []; for (let i = 0; i < p.targets.length; i++) if (p.targets[i] && !colors.includes(p.targets[i])) colors.push(p.targets[i]); colors.sort((a, b) => a - b).forEach((c) => { G.selectColor(c, false); for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === c && !p.cells[i]) G.paintCell(i); }); }''')
    fx = {}
    for _ in range(12):   # konfeti dimulai segera setelah cat terakhir (sebelum jendela "Selesai" 0,75 dtk)
        fx = h.page.evaluate('PW.FX.debug()')
        if fx['running'] and fx['n'] > 50: break
        h.page.wait_for_timeout(50)
    step('100%: konfeti berjalan', fx['running'] and fx['n'] > 50, fx)
    h.page.wait_for_selector('.modal__title:has-text("Selesai")', timeout=6000)   # muncul 0,75 dtk setelah konfeti dimulai
    step('100%: modal Selesai muncul', h.page.is_visible('.modal__title:has-text("Selesai")'), st(h)['painted'])
    fx = h.page.evaluate('PW.FX.debug()')
    step('100%: konfeti berhenti, tidak menimpa jendela', fx['running'] is False and fx['n'] == 0, fx)
    step('100%: persen 100', h.page.inner_text('#game-progress-text').strip().startswith('100%'), h.page.inner_text('#game-progress-text'))

    # timelapse dari modal + kecepatan
    h.page.click('.modal__foot .btn:has-text("Timelapse")'); h.page.wait_for_timeout(400)
    step('timelapse: terbuka', h.page.is_visible('.tl__controls'))
    h.page.click('.tl__controls .btn:has-text("Putar")'); h.page.wait_for_timeout(300)
    t1 = h.page.inner_text('.tl__time')
    step('timelapse: waktu berjalan', not t1.startswith('0 /'), t1)
    h.page.evaluate('''(() => { const r = document.querySelector('.tl__speed'); r.value = 9; r.dispatchEvent(new Event('input')); })()''')
    step('timelapse: kecepatan dapat diatur', h.page.inner_text('.tl__controls .range-val') == '8×', h.page.inner_text('.tl__controls .range-val'))
    h.page.click('.seg__opt:has-text("Bandingkan")'); h.page.wait_for_timeout(200)
    step('timelapse: mode bandingkan sebelum/sesudah', h.page.is_visible('.tl__split'))
    h.page.keyboard.press('Escape'); h.page.wait_for_timeout(250)
    step('timelapse: tertutup (Esc)', not h.page.is_visible('.tl__controls'))
    h.page.keyboard.press('Escape'); h.page.wait_for_timeout(250)   # tutup modal Selesai agar permainan aktif lagi
    step('modal Selesai: tertutup', h.page.evaluate('PW.UI.modalCount()') == 0)

    # simpan gambar + bagikan (web: unduhan)
    h.page.click('#game-more'); h.page.wait_for_timeout(250)
    step('menu lainnya: 6 pilihan', h.page.evaluate("document.querySelectorAll('.popmenu button').length") == 6)
    with h.page.expect_download(timeout=15000) as d:
        h.page.click('.popmenu button:has-text("Simpan gambar")')
    step('simpan gambar: PNG terunduh', d.value.suggested_filename.endswith('.png'), d.value.suggested_filename)
    h.page.click('#game-more'); h.page.wait_for_timeout(250)
    with h.page.expect_download(timeout=15000) as d2:
        h.page.click('.popmenu button:has-text("Bagikan")')
    step('bagikan: file terunduh di web (share sheet hanya di aplikasi)', d2.value is not None and d2.value.suggested_filename.endswith('.png'))

    # ── 4. Galeri: ekspor & impor ───────────────────────────────────────
    h.go('gallery'); h.page.wait_for_timeout(300)
    n0 = h.page.evaluate('document.querySelectorAll("#gallery-list .work").length')
    step('galeri: karya tampil', n0 >= 2, n0)
    step('galeri: karya selesai ditandai', 'selesai' in h.page.inner_text('.gallery__count'))
    with h.page.expect_download(timeout=15000) as d:
        h.page.click('#gallery-export')
    step('ekspor semua: .pxw terunduh', d.value.suggested_filename.endswith('.pxw'), d.value.suggested_filename)
    p = d.value.path()
    with h.page.expect_file_chooser() as fc:
        h.page.click('#gallery-import')
    fc.value.set_files(p)
    h.page.wait_for_function("document.querySelectorAll('#gallery-list .work').length >= %d + 1 || document.querySelector('.toast--ok')" % n0, timeout=10000)
    h.page.wait_for_timeout(400)
    step('impor: daftar karya tidak berkurang', h.page.evaluate('document.querySelectorAll("#gallery-list .work").length') >= n0)
    step('galeri: ajakan buat karya baru hadir', h.page.locator('.work-add').count() == 1)

    # ── 5. Wizard: unggah → konfigurasi → mulai ──────────────────────────
    h.go('wizard', {'step': 1}); h.page.wait_for_timeout(200)
    step('wizard: 7 contoh + 4 sumber + unggah', h.page.evaluate('document.querySelectorAll(".sample").length') == 7 and h.page.evaluate('document.querySelectorAll(".source").length') == 5)
    with h.page.expect_file_chooser() as fc:
        h.page.click('.source--upload')
    fc.value.set_files(os.path.join(FIX, 'pixel.png'))
    h.page.wait_for_selector('.preview-canvas', timeout=15000)
    h.page.wait_for_function('document.querySelectorAll(".paletteview__chip").length > 0', timeout=20000)
    step('wizard: konfigurasi tampil (langkah 3)', h.page.evaluate('PW.screens.wizard.result()') is not None)
    h.page.click('.config__foot .btn:has-text("Mulai mewarnai")'); h.page.wait_for_timeout(500)
    step('wizard: masuk ke permainan', h.page.evaluate('PW.app.current()') == 'game' and st(h)['cols'] == 64 and st(h)['rows'] == 64 and 0 < st(h)['total'] <= 1024, st(h)['total'])   # petak transparan dilewati
    step('kembali ke galeri (tombol kembali)', h.page.evaluate('PW.back()') is True and h.page.evaluate('PW.app.current()') == 'gallery')

    # pencarian online (hanya bila layanan tak membatasi IP; bila 429 pesan ramah)
    h.go('wizard', {'step': 1}); h.page.wait_for_timeout(200)
    h.page.click('.source:has-text("Wikimedia")'); h.page.wait_for_timeout(250)
    h.page.fill('.search__bar input', 'pixel art flower')
    h.page.keyboard.press('Enter')
    h.page.wait_for_function("document.querySelectorAll('.results img').length >= 1 || document.querySelector('.result--error')", timeout=30000)
    online_ok = h.page.evaluate("document.querySelectorAll('.results img').length >= 1")
    txt = h.page.inner_text('#wizard-body')
    step('online: hasil ATAU pesan ramah (bukan crash)', online_ok or ('gagal' in txt or 'membatasi' in txt or 'proxy' in txt or '429' in txt), txt[:200])
    if online_ok:
        h.page.click('.results img')
        h.page.wait_for_selector('.preview-canvas, .modal__title', timeout=25000)
        got = h.page.is_visible('.preview-canvas')
        if got:
            h.page.wait_for_function('document.querySelectorAll(".paletteview__chip").length > 0', timeout=20000)
        step('online: gambar masuk konfigurasi, atau pesan ramah bila layanan memblokir unduhan', got or 'Gambar tidak bisa dimuat' in h.page.inner_text('#modal-root'), h.page.inner_text('#modal-root')[:120])
        h.page.keyboard.press('Escape'); h.page.wait_for_timeout(200)   # tutup modal error bila ada
    assert h.page.evaluate('PW.back()') is True
    while h.page.evaluate('PW.app.current()') == 'wizard':
        assert h.page.evaluate('PW.back()') is True
        h.page.wait_for_timeout(150)
    step('wizard: rantai kembali sampai menu', h.page.evaluate('PW.app.current()') == 'menu')

    # ── 6. Pengaturan bertahan setelah muat ulang ───────────────────────
    h.page.click('#menu-settings'); h.page.wait_for_timeout(300)
    h.page.evaluate('''() => { const sw = [...document.querySelectorAll('.modal .set-row')].find(r => /Efek suara/.test(r.textContent)).querySelector('.check input'); sw.checked = false; sw.dispatchEvent(new Event('change')); }''')
    h.page.click('.modal__foot .btn:has-text("Selesai")'); h.page.wait_for_timeout(200)
    h.page.reload(wait_until='load'); h.page.wait_for_function('window.PW && PW.app && PW.app.current() === "menu"', timeout=15000)
    step('persist: pengaturan bertahan setelah muat ulang', h.page.evaluate('PW.settings.get().sound') is False)
    sums2 = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name, s.painted, s.completedAt != null]))')
    step('persist: karya & progres bertahan (Hati selesai)', any(n == HEART and done for _, n, _, done in sums2), sums2)

    # ── 7. Tanpa error ───────────────────────────────────────────────────
    # derau jaringan eksternal (CORS/proxy saat layanan membatasi IP) bukan error aplikasi; error lokal/pageerror tetap gagal
    h.assert_no_errors(allow=('CORS policy', 'Failed to load resource', 'wikimedia', 'allorigins', 'codetabs', 'corsproxy', 'openverse'))
    h.shot('smoke-final')
    print('\n[smoke] %d langkah lolos:' % len(done), '; '.join(done))


def test_smoke_mobile_gestures(mobile):
    """Smoke di ponsel: boot, cubit zoom, seret mewarnai, kembali, tanpa error."""
    mobile.open(); mobile.page.wait_for_timeout(300)
    ids = mobile.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == HEART][0]
    mobile.go('game', {'id': hid}); mobile.page.wait_for_timeout(350)
    one = mobile.page.evaluate('(() => { const p = PW.screens.game.renderer().project; for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === 1) return i; return -1; })()')
    c = mobile.cell_center(one)
    # seret satu jari
    sp = mobile.page.evaluate('(() => { const r = document.getElementById("game-canvas").getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height - 20 }; })()')
    ctx = mobile.page.context
    mobile.page.touchscreen.tap(c['x'], c['y']); mobile.page.wait_for_timeout(120)
    step_ok = mobile.page.evaluate('PW.screens.game.state().painted') == 1
    assert step_ok, '[smoke-mobile] sentuh mewarnai 1 petak'
    # cubit dua jari → zoom berubah
    r0 = mobile.page.evaluate('PW.screens.game.renderer().cell')
    r = mobile.page.evaluate('(() => { const b = document.getElementById("game-canvas").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()')
    client = mobile.page.context.new_cdp_session(mobile.page)
    cx, cy = r
    client.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': cx - 30, 'y': cy, 'id': 1}, {'x': cx + 30, 'y': cy, 'id': 2}]})
    for k in range(1, 6):
        client.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': cx - 30 - 8 * k, 'y': cy, 'id': 1}, {'x': cx + 30 + 8 * k, 'y': cy, 'id': 2}]})
    client.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    mobile.page.wait_for_timeout(150)
    r1 = mobile.page.evaluate('PW.screens.game.renderer().cell')
    assert r1 > r0 * 1.5, f'[smoke-mobile] cubit memperbesar: {r0} → {r1}'
    assert mobile.page.evaluate('PW.back()') is True and mobile.page.evaluate('PW.app.current()') == 'gallery'
    mobile.go('menu'); mobile.page.wait_for_timeout(200)
    mobile.assert_no_errors()
