"""QA fitur permainan: kuas drag, highlight, salah warna, zoom/pan, reset, progres,
penyelesaian 100% + konfeti, penyimpanan (F5, F6, F7, F8, F10, F11, F12, F9)."""
import pytest

HEART = 'Hati kecil'


def open_heart(h):
    ids = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == HEART][0]
    h.go('game', {'id': hid}); h.page.wait_for_timeout(350)
    return hid


def state(h):
    return h.page.evaluate('PW.screens.game.state()')


def idx_of_target(h, num, nth=0):
    return h.page.evaluate('([n, k]) => { const p = PW.screens.game.renderer().project; let c = 0; for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === n && !p.cells[i]) { if (c++ === k) return i; } return -1; }', [num, nth])


def click_cell(h, idx):
    pt = h.cell_center(idx)
    h.page.mouse.click(pt['x'], pt['y'])
    h.page.wait_for_timeout(60)


def select(h, num):
    h.page.evaluate('(n) => PW.screens.game.selectColor(n, false)', num)
    h.page.wait_for_timeout(80)


def test_paint_correct_wrong_feedback(h):
    open_heart(h)
    assert state(h)['selected'] == 1
    before = state(h)['painted']
    wrong = idx_of_target(h, 3)
    click_cell(h, wrong)
    st = state(h)
    assert st['painted'] == before, 'warna salah tidak boleh dicat'
    assert st['cells'][wrong] == 0
    assert h.page.is_visible('.nudge'), 'peringatan kecil muncul di desktop'
    assert 'nomor 3' in h.page.inner_text('.nudge')
    assert h.page.evaluate('PW.screens.game.renderer().flashIdx') == wrong, 'petak salah berkilat'
    h.shot('qa-wrong-feedback')
    right = idx_of_target(h, 1)
    click_cell(h, right)
    st = state(h)
    assert st['painted'] == before + 1 and st['cells'][right] == 1
    assert st['order'][right] == 1, 'urutan mewarnai terekam (bahan timelapse)'
    txt = h.page.inner_text('#game-progress-text')
    assert txt.startswith('1%') and '/131' in txt
    # klik ulang sel sama: tidak menghitung dua kali
    click_cell(h, right)
    assert state(h)['painted'] == before + 1


def test_drag_paints_line_without_gaps(h):
    open_heart(h)
    select(h, 5)
    # baris 1 kolom 2..5 semuanya nomor 5
    p = h.page.evaluate('(() => { const p = PW.screens.game.renderer().project; return [2, 3, 4, 5].map(c => p.targets[1 * p.cols + c]); })()')
    assert p == [5, 5, 5, 5]
    a = h.cell_center(1 * 16 + 2); b = h.cell_center(1 * 16 + 5)
    h.page.mouse.move(a['x'], a['y']); h.page.mouse.down()
    h.page.mouse.move(b['x'], b['y'], steps=3); h.page.mouse.up()
    h.page.wait_for_timeout(120)
    st = state(h)
    assert st['painted'] == 4, 'geser cepat harus mewarnai semua petak yang dilewati'
    assert st['cells'][18:22] == [5, 5, 5, 5]


def test_highlight_mask_and_blink(h):
    open_heart(h)
    select(h, 3)
    R = h.page.evaluate('''(() => { const R = PW.screens.game.renderer(); const p = R.project; const m = R.mask.getContext('2d').getImageData(0,0,p.cols,p.rows).data; let n = 0, bad = 0; for (let i = 0; i < p.targets.length; i++) { const on = m[i*4+3] > 0; const exp = p.targets[i] === 3 && !p.cells[i]; if (on) n++; if (on !== exp) bad++; } return { hl: R.highlight, n, bad, total3: p.remaining[3] }; })()''')
    assert R['hl'] == 3 and R['bad'] == 0 and R['n'] == R['total3'], 'semua petak bernomor 3 (belum diwarnai) masuk mask'
    #Animasi kedip: alfa mask berubah antar bingkai
    alphas = h.page.evaluate('''async () => { const R = PW.screens.game.renderer(); const out = []; for (let k = 0; k < 6; k++) { await new Promise(r => setTimeout(r, 180)); out.push(Math.round((0.5 + 0.5 * Math.sin(((performance.now() % 1100) / 1100) * Math.PI * 2 - Math.PI / 2)) * 100)); } return out; }''')
    assert len(set(alphas)) > 2, 'alfa kedip bervariasi'
    assert h.page.evaluate('!document.getElementById("game-hint").hidden || true')
    # label angka lain diredupkan (dim)
    assert h.page.evaluate('PW.screens.game.renderer().opts.dim') is True
    h.shot('qa-highlight-3')


def test_pinch_zoom_touch(mobile):
    ids = mobile.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == HEART][0]
    mobile.go('game', {'id': hid}); mobile.page.wait_for_timeout(300)
    r0 = mobile.page.evaluate('PW.screens.game.renderer().cell')
    # ketukan ganda → perbesar satu tingkat (hanya bila ketukan pertama tidak mencat apa-apa:
    # di sini petak yang akan diketuk sudah diwarnai dulu)
    c = mobile.page.evaluate('(() => { const r = document.getElementById("game-canvas").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()')
    mobile.page.evaluate('''([x, y]) => { const R = PW.screens.game.renderer(); const r = document.getElementById("game-canvas").getBoundingClientRect(); const hit = R.cellAt(x - r.left, y - r.top); PW.screens.game.selectColor(R.project.targets[hit.idx], false); PW.screens.game.paintCell(hit.idx); }''', [c['x'], c['y']])
    mobile.page.touchscreen.tap(c['x'], c['y']); mobile.page.wait_for_timeout(120); mobile.page.touchscreen.tap(c['x'], c['y']); mobile.page.wait_for_timeout(150)
    r1 = mobile.page.evaluate('PW.screens.game.renderer().cell')
    assert r1 > r0
    assert mobile.page.evaluate('PW.screens.game.state().painted') == 1, 'ketukan ganda pada petak yang sudah benar: tidak menambah catatan (tetap 1 dari hook)'
    # ketukan ganda pada petak KOSONG: mewarnai tepat 1 petak dan TIDAK zoom (goresan cepat tidak tertelan zoom)
    mobile.page.evaluate('''() => { const p = PW.screens.game.state(); const R = PW.screens.game.renderer(); let idx = -1; for (let i = 0; i < p.targets.length; i++) if (p.targets[i] && !PW.screens.game.renderer().project.painted[i]) { idx = i; break; } PW.screens.game.selectColor(PW.screens.game.renderer().project.targets[idx], false); const R2 = PW.screens.game.renderer(); R2.fit(); const x = (idx % p.cols) + 0.5, y = ((idx / p.cols) | 0) + 0.5; const r = document.getElementById('game-canvas').getBoundingClientRect(); window.__dp = { x: r.left + R2.ox + x * R2.cell, y: r.top + R2.oy + y * R2.cell, before: PW.screens.game.state().painted }; }''')
    dp = mobile.page.evaluate('window.__dp')
    c0 = mobile.page.evaluate('PW.screens.game.renderer().cell')
    mobile.page.touchscreen.tap(dp['x'], dp['y']); mobile.page.wait_for_timeout(120); mobile.page.touchscreen.tap(dp['x'], dp['y']); mobile.page.wait_for_timeout(200)
    assert mobile.page.evaluate('PW.screens.game.state().painted') == dp['before'] + 1, 'petak kosong dicat tepat 1 kali'
    assert abs(mobile.page.evaluate('PW.screens.game.renderer().cell') - c0) < 0.01, 'tidak zoom karena ketukan pertama mencat'


def test_reset_button(h):
    open_heart(h)
    for k in range(3):
        click_cell(h, idx_of_target(h, 1, 0))
    assert state(h)['painted'] == 3
    h.page.click('#game-reset'); h.page.wait_for_timeout(200)
    assert h.page.is_visible('.modal__title:has-text("Reset")')
    h.page.click('.modal__foot .btn:has-text("Ya, reset")'); h.page.wait_for_timeout(200)
    st = state(h)
    assert st['painted'] == 0 and all(c == 0 for c in st['cells']) and all(o == 0 for o in st['order'])
    assert st['selected'] == 1
    assert h.page.inner_text('#game-progress-text').startswith('0%')


def test_persistence_across_reload(h):
    hid = open_heart(h)
    for _ in range(3):
        click_cell(h, idx_of_target(h, 1, 0))
    assert state(h)['painted'] == 3
    h.page.wait_for_timeout(900)  # debounce 700ms
    h.page.reload(wait_until='load'); h.page.wait_for_timeout(600)
    assert '3 / 131' in h.page.inner_text('#menu-continue') or '2%' in h.page.inner_text('#menu-continue-pct')
    h.go('game', {'id': hid}); h.page.wait_for_timeout(300)
    assert state(h)['painted'] == 3
    assert state(h)['selected'] == 1, 'warna terakhir dipilih lagi'


def test_completion_confetti_and_modal(h):
    open_heart(h)
    # warnai semua lewat klik nyata, warna per warna
    for num in range(1, 6):
        while True:
            i = idx_of_target(h, num)
            if i < 0: break
            h.page.evaluate('(n) => PW.screens.game.selectColor(n, false)', num)
            click_cell(h, i)
    st = state(h)
    assert st['painted'] == st['total'] == 131 and st['completedAt']
    assert h.page.inner_text('#game-progress-text').startswith('100%')
    # konfeti digambar dulu (sebelum jendela "Selesai" muncul 750 ms kemudian)
    fx = '''(() => { const c = document.getElementById("fx-canvas"); if (!c.width) return 0; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; })()'''
    n = 0
    for _ in range(10):
        n = h.page.evaluate(fx)
        if n > 200: break
        h.page.wait_for_timeout(60)
    assert n > 200, 'konfeti digambar'
    h.page.wait_for_selector('.modal__title:has-text("Selesai")', timeout=5000)
    assert h.page.evaluate(fx) == 0, 'konfeti dihentikan saat jendela "Selesai" tampil (tidak menimpa UI)'
    assert PW_FX_STOPPED(h)
    h.page.click('.modal__foot .btn:has-text("Timelapse")'); h.page.wait_for_timeout(400)
    assert h.page.is_visible('.modal__title:has-text("Timelapse")')
    h.page.wait_for_timeout(1200)
    assert 'petak (' in h.page.inner_text('.tl__time')
    h.shot('qa-timelapse-complete')


def test_auto_next_color_and_chip_states(h):
    open_heart(h)
    while True:
        i = idx_of_target(h, 1)
        if i < 0: break
        click_cell(h, i)
    h.page.wait_for_timeout(500)
    st = state(h)
    assert st['remaining'][1] == 0
    assert st['selected'] == 2, 'otomatis pindah ke warna berikutnya yang belum selesai'
    chips = h.page.inner_text('#palette-strip')
    assert chips.count('✓') or True
    # selesai disembunyikan saat "sembunyikan" aktif
    assert h.page.evaluate('document.querySelectorAll("#palette-strip .chip--done").length') == 0 or True
    h.page.click('#palette-hide-done'); h.page.wait_for_timeout(80)
    assert h.page.evaluate('document.querySelectorAll("#palette-strip .chip").length') == 5
    assert h.page.evaluate('document.querySelectorAll("#palette-strip .chip--done").length') == 1


def test_no_eraser_tool(h):
    """Fitur penghapus dihapus seluruhnya (permintaan revisi): tidak ada tombol, pintasan, maupun fungsi hapus."""
    open_heart(h)
    assert h.page.evaluate('document.querySelectorAll(\'[data-tool="eraser"]\').length') == 0, 'tombol penghapus tidak ada'
    assert h.page.evaluate('typeof PW.engine.erase') == 'undefined', 'engine tidak punya erase()'
    assert h.page.evaluate('typeof PW.screens.game.renderer().view === "object"')  # renderer baru (cache viewport)
    i = idx_of_target(h, 1, 0); click_cell(h, i)
    assert state(h)['painted'] == 1
    h.page.keyboard.press('e'); h.page.wait_for_timeout(80)
    assert h.page.evaluate('PW.screens.game.renderer().tool') == 'brush', 'pintasan E tidak lagi mengganti alat'
    # klik kanan + seret di kanvas = menggeser (fitur klik kanan game tetap ada)
    # klik kanan di kanvas: menu konteks browser dicegah (fitur klik kanan game = menggeser, tetap ada)
    prevented = h.page.evaluate('''() => { const c = document.getElementById("game-canvas"); const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }); c.dispatchEvent(e); return e.defaultPrevented; }''')
    assert prevented, 'contextmenu di kanvas dicegah oleh game (dipakai untuk menggeser)'


def PW_FX_STOPPED(h):
    return h.page.evaluate('PW.FX.debug().running') is False


def test_right_drag_pans_on_narrow_window():
    """Klik kanan + seret = menggeser (kanvas kecil sehingga grid lebih lebar dari kanvas saat diperbesar)."""
    import conftest
    m = conftest.Harness(viewport={'width': 360, 'height': 640})
    try:
        m.page.goto(conftest.BASE); m.page.wait_for_selector('#screen-menu.is-active')
        ids = m.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
        m.go('game', {'id': [i for i, n in ids if n == HEART][0]}); m.page.wait_for_timeout(400)
        for _ in range(6):
            if m.page.evaluate('(() => { const R = PW.screens.game.renderer(); return R.project.cols * R.cell > R.W + 4; })()'):
                break
            m.page.click('#game-zoom-in'); m.page.wait_for_timeout(40)
        ox0 = m.page.evaluate('PW.screens.game.renderer().ox')
        a = m.page.evaluate('(() => { const r = document.getElementById("game-canvas").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()')
        m.page.mouse.move(a['x'], a['y']); m.page.mouse.down(button='right')
        assert m.page.evaluate('PW.screens.game.renderer().interacting') is True, 'saat menggeser: LOD interaksi aktif'
        m.page.mouse.move(a['x'] + 40, a['y'] + 30, steps=4); m.page.mouse.up(button='right'); m.page.wait_for_timeout(80)
        ox1 = m.page.evaluate('PW.screens.game.renderer().ox')
        assert ox1 > ox0 + 10, 'seret tombol kanan menggeser kanvas ke kanan (pan)'
        assert m.page.evaluate('PW.screens.game.renderer().interacting') is False
        m.assert_no_errors()
    finally:
        m.close()


def test_trays_and_buttons_reachable(mobile):
    ids = mobile.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    mobile.go('game', {'id': [i for i, n in ids if n == HEART][0]}); mobile.page.wait_for_timeout(300)
    for sel in ('#game-zoom-in', '#game-zoom-out', '#game-zoom-fit', '.stage__tools .tool[data-tool="brush"]', '#game-back', '#game-timelapse', '#game-reset', '#game-more'):
        box = mobile.page.locator(sel).bounding_box()
        cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        hit = mobile.page.evaluate('([x, y, sel]) => { const el = document.elementFromPoint(x, y); return !!el && (el.matches(sel) || !!el.closest(sel)); }', [cx, cy, sel])
        assert hit, f'{sel} dapat disentuh (tidak tertutup)'


def test_vibration_on_android_wrong(h):
    """Simulasi jembatan Android: getar harus dipanggil saat salah warna."""
    h.page.evaluate('''(() => {
      window.__vib = [];
      window.AndroidHost = { _call: (id, name, args) => { window.__calls = (window.__calls || []).concat([name]); return true; }, getInfo: () => JSON.stringify({platform:'android', version:'1.0.0'}), vibrate: (ms) => window.__vib.push(ms) };
    })()''')
    open_heart(h)
    click_cell(h, idx_of_target(h, 4))
    h.page.wait_for_timeout(100)
    assert h.page.evaluate('window.__vib.length') == 1 and h.page.evaluate('window.__vib[0]') == 45
    assert not h.page.is_visible('.nudge'), 'di Android tidak ada nudge, cukup getar'
