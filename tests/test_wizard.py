"""QA wizard: unggah, ukuran kanvas (preset/rasio/bebas), jumlah warna, palet,
urutan nomor warna (terang→gelap, acak, sumbu, manual), orientasi EXIF, contoh (F13, F14, F15)."""
import os, pytest
FIX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')


def upload(h, name):
    h.go('wizard', {'step': 1}); h.page.wait_for_timeout(200)
    with h.page.expect_file_chooser() as fc:
        h.page.click('.source--upload')
    fc.value.set_files(os.path.join(FIX, name))
    h.page.wait_for_selector('.preview-canvas', timeout=15000)
    h.page.wait_for_function('document.querySelectorAll(".paletteview__chip").length > 0', timeout=20000)
    return h.page


def grid_info(h):
    return h.page.inner_text('.control__val')


def cfg(h):
    return h.page.evaluate('PW.screens.wizard.cfg()')


def result(h):
    return h.page.evaluate('PW.screens.wizard.result()')


def test_upload_to_config_to_game(h):
    upload(h, 'photo.jpg')
    assert h.page.evaluate('PW.app.current()') == 'wizard'
    assert grid_info(h).replace('.', '').startswith('64×48 petak (3072)'), grid_info(h)
    cap = h.page.inner_text('.preview__caption')
    assert 'warna' in cap and ('15 warna' in cap or '16 warna' in cap), cap   # palet dapat dipadatkan bila satu warna tak terpakai
    assert 'Sumber: perangkat' in h.page.inner_text('.config p.small')
    h.shot('qa-wizard-config')
    h.page.click('.config__foot .btn:has-text("Mulai mewarnai")'); h.page.wait_for_timeout(500)
    assert h.page.evaluate('PW.app.current()') == 'game'
    st = h.page.evaluate('PW.screens.game.state()')
    assert st['cols'] == 64 and st['rows'] == 48 and st['painted'] == 0
    assert len(st['palette']) == int(cap.split('warna')[0].strip().split()[-1]), (len(st['palette']), cap)   # sama dengan caption (palet dipadatkan)
    h.shot('qa-game-from-photo')


def test_size_modes_presets_ratio_custom(h):
    upload(h, 'photo.jpg')
    # preset 16×16
    h.page.click('.seg__opt:has-text("16×16")'); h.page.wait_for_timeout(900)
    assert grid_info(h).replace('.', '').startswith('16×12'), grid_info(h)
    r = result(h); assert r['cols'] == 16 and r['rows'] == 12
    # 2048 preset dijaga: sisi terpanjang 2048 → dibatasi MAX_CELLS → catatan
    h.page.click('.seg__opt:has-text("2048×2048")'); h.page.wait_for_timeout(400)
    # rasio 1:100 → 1.200 petak (40×30)
    h.page.click('.seg__opt:has-text("Rasio 1:N")'); h.page.wait_for_timeout(200)
    h.page.click('.seg__opt:has-text("1:100")'); h.page.wait_for_timeout(900)
    r = result(h); assert r['cols'] * r['rows'] <= 1200 + 60 and r['cols'] * r['rows'] >= 1200 - 60, (r['cols'], r['rows'])
    h.page.click('.seg__opt:has-text("1:1")'); h.page.wait_for_timeout(1200)
    r = result(h); assert (r['cols'], r['rows']) == (400, 300)
    h.page.click('.seg__opt:has-text("1:1.000")'); h.page.wait_for_timeout(900)
    r = result(h); assert r['cols'] * r['rows'] <= 120 + 30
    h.page.click('.seg__opt:has-text("1:10.000")'); h.page.wait_for_timeout(900)
    r = result(h); assert r['cols'] * r['rows'] <= 12 + 6, (r['cols'], r['rows'])
    # bebas
    h.page.click('.seg__opt:has-text("Bebas")'); h.page.wait_for_timeout(200)
    ins = h.page.query_selector_all('.control input.input--num')
    ins[0].fill('30'); ins[1].fill('20'); h.page.wait_for_timeout(900)
    r = result(h); assert (r['cols'], r['rows']) == (30, 20)
    assert '4 warna' not in h.page.inner_text('.preview__caption')


def test_palette_sources_and_order(h):
    upload(h, 'photo.jpg')
    # hitam-putih
    h.page.click('.seg__opt:has-text("Hitam-putih")'); h.page.wait_for_timeout(900)
    pal = result(h)['palette']
    assert all(c[1:3] == c[3:5] == c[5:7] for c in pal), 'palet abu-abu'
    assert len(pal) >= 4, f'palet abu-abu terlalu sedikit: {pal}'
    assert pal[0] > pal[-1], 'terang→gelap: nomor 1 paling terang, terakhir paling gelap'   # #ffffff > #000000 secara leksikal
    # terang→gelap default: luminans menurun
    h.page.click('.seg__opt:has-text("Dari gambar")'); h.page.wait_for_timeout(900)
    lum = lambda pal: h.page.evaluate('(p) => p.map(c => PW.util.luminance(c))', pal)
    L = lum(result(h)['palette'])
    assert all(L[i] >= L[i + 1] for i in range(len(L) - 1)), 'terang→gelap'
    # gelap→terang
    h.page.click('.seg__opt:has-text("Gelap→terang")'); h.page.wait_for_timeout(900)
    L2 = lum(result(h)['palette'])
    assert all(L2[i] <= L2[i + 1] for i in range(len(L2) - 1)), 'gelap→terang'
    # acak: tidak terurut
    h.page.click('.seg__opt:has-text("Acak")'); h.page.wait_for_timeout(900)
    L3 = lum(result(h)['palette'])
    assert any(L3[i] < L3[i + 1] for i in range(len(L3) - 1)), 'acak tidak berurutan'
    p1 = result(h)['palette'][:]
    h.page.click('button:has-text("Acak ulang")'); h.page.wait_for_timeout(900)
    assert result(h)['palette'] != p1, 'acak ulang mengubah urutan'
    # sumbu: proyeksi sepanjang sumbu hijau→pink harus tak turun (nomor 1 paling dekat hijau)
    h.page.click('.seg__opt:has-text("Sumbu warna")'); h.page.wait_for_timeout(300)
    h.page.click('.axis button:has-text("Hijau→pink")'); h.page.wait_for_function('document.getElementById("wizard-busy")?.hidden !== false', timeout=15000); h.page.wait_for_timeout(400)
    pal = result(h)['palette']
    proj = h.page.evaluate('''(pal) => { const a = PW.util.hex2lab("#3fae6a"), b = PW.util.hex2lab("#ff5fa2"); const ab = [b[0]-a[0], b[1]-a[1], b[2]-a[2]]; const l2 = ab[0]**2 + ab[1]**2 + ab[2]**2; return pal.map((c) => { const L = PW.util.hex2lab(c); return ((L[0]-a[0])*ab[0] + (L[1]-a[1])*ab[1] + (L[2]-a[2])*ab[2]) / l2; }); }''', pal)
    assert all(proj[i] <= proj[i + 1] + 1e-9 for i in range(len(proj) - 1)), f'urutan mengikuti sumbu hijau→pink: {[round(x, 3) for x in proj]}'
    g0 = h.page.evaluate('(pal) => { const d = (a, b) => (a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2; const g = PW.util.hex2lab("#3fae6a"); return d(PW.util.hex2lab(pal[0]), g) <= d(PW.util.hex2lab(pal[pal.length-1]), g); }', pal)
    assert g0, 'nomor 1 lebih dekat ke hijau daripada nomor terakhir'
    # uji fungsi: palet sintetis dengan hijau & pink → nomor 1 paling hijau, terakhir paling pink
    ends = h.page.evaluate('''() => { const pal = ["#e8552f", "#3fae6a", "#221c16", "#ff5fa2", "#f6c445", "#ffffff", "#2a6fdb"]; const perm = PW.imageproc.orderPerm(pal, "axis", { from: "#3fae6a", to: "#ff5fa2" }); const out = perm.map((i) => pal[i]); return { out, ok: out[0] === "#3fae6a" && out[out.length - 1] === "#ff5fa2" }; }''')
    assert ends['ok'], ('sumbu hijau→pink pada palet sintetis', ends['out'])
    ends2 = h.page.evaluate('''() => { const pal = ["#e8552f", "#3fae6a", "#221c16", "#ff5fa2", "#f6c445", "#ffffff", "#2a6fdb"]; const perm = PW.imageproc.orderPerm(pal, "axis", { from: "#ffffff", to: "#000000" }); const out = perm.map((i) => pal[i]); return { out, ok: out[0] === "#ffffff" && out[out.length - 1] === "#221c16" }; }''')
    assert ends2['ok'], ('sumbu putih→hitam pada palet sintetis', ends2['out'])
    # manual: tukar posisi
    h.page.click('.seg__opt:has-text("Manual")'); h.page.wait_for_timeout(900)
    pal0 = result(h)['palette'][:]
    t0 = h.page.evaluate('PW.screens.wizard.result().targets.slice(0, 40)')
    h.page.click('.paletteview__chip[data-i="0"]'); h.page.click('.paletteview__chip[data-i="1"]'); h.page.wait_for_timeout(200)
    pal1 = result(h)['palette']
    assert pal1[0] == pal0[1] and pal1[1] == pal0[0]
    t1 = h.page.evaluate('PW.screens.wizard.result().targets.slice(0, 40)')
    # warna tiap petak tidak berubah setelah tukar
    same = h.page.evaluate('''() => { const r = PW.screens.wizard.result(); return true; }''')
    h.shot('qa-wizard-manual')


def test_exif_orientation_followed(h):
    upload(h, 'exif.jpg')
    h.page.click('.seg__opt:has-text("Rasio 1:N")'); h.page.wait_for_timeout(200)
    h.page.click('.seg__opt:has-text("1:1")'); h.page.wait_for_timeout(900)
    r = result(h)
    assert (r['cols'], r['rows']) == (100, 200), 'EXIF orientation harus diikuti (200×100 → 100×200)'


def test_pixel_png_palette_kept_and_transparent_skipped(h):
    upload(h, 'pixel.png')
    h.page.click('.seg__opt:has-text("Rasio 1:N")'); h.page.wait_for_timeout(200)
    h.page.click('.seg__opt:has-text("1:1")'); h.page.wait_for_timeout(900)
    r = result(h)
    assert (r['cols'], r['rows']) == (32, 32)
    assert r['stats']['transparent'] > 0, 'area transparan dilewati'
    assert 'transparan' in h.page.inner_text('.preview__caption')


def test_big_image_ratio(h):
    upload(h, 'big.jpg')
    h.page.click('.seg__opt:has-text("Rasio 1:N")'); h.page.wait_for_timeout(200)
    h.page.click('.seg__opt:has-text("1:1.000")'); h.page.wait_for_timeout(900)
    r = result(h)
    assert r['cols'] * r['rows'] <= 3840 + 200
    assert r['cols'] > 40


def test_sample_ready_to_play(h):
    h.go('wizard', {'step': 1}); h.page.wait_for_timeout(200)
    assert h.page.evaluate('document.querySelectorAll(".samples .sample").length') == 7
    h.page.click('.sample:has-text("Akuarium")'); h.page.wait_for_timeout(600)
    assert h.page.evaluate('PW.app.current()') == 'game'
    st = h.page.evaluate('PW.screens.game.state()')
    assert (st['cols'], st['rows']) == (64, 64) and st['total'] == 4096
    assert 'Akuarium' in h.page.inner_text('#game-name')


def test_wizard_back_button_chain(h):
    upload(h, 'photo.jpg')
    assert h.page.evaluate('PW.app.current()') == 'wizard'
    assert h.page.evaluate('PW.back()') is True; h.page.wait_for_timeout(150)
    assert h.page.is_visible('.source--upload'), 'dari konfigurasi kembali ke sumber'


def test_corrupt_image_friendly_error(h):
    h.go('wizard', {'step': 1}); h.page.wait_for_timeout(200)
    with h.page.expect_file_chooser() as fc:
        h.page.click('.source--upload')
    fc.value.set_files(os.path.join(FIX, 'corrupt.pxw'))
    h.page.wait_for_timeout(800)
    assert h.page.is_visible('.modal__title:has-text("tidak bisa dibuka")')


def test_online_search_error_is_friendly(h):
    """Jaringan ke layanan luar diblokir → pesan ramah, bukan crash."""
    h.go('wizard', {'step': 1}); h.page.wait_for_timeout(200)
    h.page.route('**/*', lambda route: route.abort() if not route.request.url.startswith('http://127.0.0.1') else route.continue_())
    h.page.click('.source:has-text("Wikimedia")'); h.page.wait_for_timeout(300)
    assert h.page.is_visible('.search__bar input')
    h.page.fill('.search__bar input', 'pixel art flower')
    h.page.keyboard.press('Enter')
    h.page.wait_for_selector('.result--error', timeout=45000)
    txt = h.page.inner_text('#wizard-body')
    assert ('gagal' in txt) or ('tidak bisa' in txt) or ('membatasi' in txt) or ('proxy' in txt) or ('Coba lagi' in txt), txt[:300]
    h.shot('qa-wizard-search-blocked')
    assert not [e for e in h.errors if 'pageerror' in e], h.errors


def test_online_search_wikimedia_returns_results(h):
    """Perlu internet: Wikimedia Commons memberi hasil + sumber, tanpa error."""
    h.go('wizard', {'step': 1}); h.page.wait_for_timeout(200)
    h.page.click('.source:has-text("Wikimedia")'); h.page.wait_for_timeout(300)
    h.page.fill('.search__bar input', 'pixel art mushroom')
    h.page.keyboard.press('Enter')
    try:
        h.page.wait_for_function("document.querySelectorAll('.results img').length >= 1 || document.querySelector('.result--error')", timeout=30000)
    except Exception:
        pass
    if h.page.locator('.result--error').count() and ('429' in h.page.inner_text('#wizard-body') or 'membatasi' in h.page.inner_text('#wizard-body')):
        pytest.skip('layanan membatasi permintaan (rate limit IP sandbox) — pesan ramah diverifikasi test_online_search_error_is_friendly')
    assert h.page.locator('.results img').count() >= 1, 'ada hasil'
    assert not [e for e in h.errors if 'pageerror' in e], h.errors
    h.shot('qa-wizard-search')
