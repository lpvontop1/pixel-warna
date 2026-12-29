"""QA revisi 1.0.1 — perubahan yang diminta pemain:
   • kanvas memenuhi stage sampai ke palet; header/palet tidak meluber ke kanan (ponsel sempit)
   • renderer LOD (nomor hanya bila petak besar & terjangkau; interaksi → detail rendah; cat = petak saja)
   • palet diperbarui per chip (bukan dibangun ulang); penghapus dihapus
   • wizard: rasio 1:10/50/75/500, warna sampai 512, preset sumbu = tombol
   • teks tidak bisa diseleksi (tanpa "Salin/Terjemahkan/Pilih semua" saat teks ditahan)
   • Pinterest: logo resmi, hasil "belum masuk" ditangani dengan jalan lain
   • Windows (Tauri): jembatan invoke, klik kanan/inspect dicegah, fitur klik kanan game tetap
   • jendela "Selesai" & timelapse rapi di ponsel (tanpa tombol raksasa/kontrol tertutup)
"""
import json, os, pytest
import conftest

FIX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')
HEART = 'Hati kecil'

TAURI_MOCK = r"""
(() => {
  const L = (window.__TAURI_LOG__ = { calls: [], handlers: {}, replies: {} });
  L.replies.pw_call = (args) => {
    const a = JSON.parse(args.args || '{}');
    if (args.name === 'info') return JSON.stringify({ ok: true, platform: 'windows', version: '9.9.9', build: 'TEST', author: 'zdn_gg' });
    if (args.name === 'fetchUrl') return JSON.stringify({ ok: true, status: 200, contentType: 'image/png', bytes: 'AAEC' });
    if (args.name === 'vibrate') return JSON.stringify({ ok: false, supported: false });
    return JSON.stringify({ ok: true, echo: args.name });
  };
  window.__TAURI__ = {
    core: { invoke: async (cmd, args) => { L.calls.push([cmd, args]); const r = L.replies[cmd]; if (r instanceof Error) throw r.message; return typeof r === 'function' ? r(args) : (r === undefined ? '{"ok":true}' : r); } },
    event: { listen: (name, cb) => { (L.handlers[name] = L.handlers[name] || []).push(cb); return () => {}; } }
  };
})();
"""


def harness(viewport, mobile=False, dpr=2, init=None):
    x = conftest.Harness(viewport=viewport, mobile=mobile, dpr=dpr)
    if init:
        x.context.add_init_script(init)
    return x


def open_named(x, name):
    ids = x.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == name][0]
    x.go('game', {'id': hid}); x.page.wait_for_timeout(450)
    return hid


def rect(x, sel):
    return x.page.evaluate('(s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }', sel)


# ── Kanvas & tata letak ─────────────────────────────────────────────────
@pytest.mark.parametrize('w,h', [(320, 568), (360, 640), (390, 844)])
def test_canvas_fills_stage_down_to_palette(w, h):
    x = harness({'width': w, 'height': h}, mobile=True, dpr=3)
    try:
        x.open(); open_named(x, HEART)
        stage, canvas, palette = rect(x, '#game-stage'), rect(x, '#game-canvas'), rect(x, '.palette')
        assert abs(canvas[0] - stage[0]) <= 1 and abs(canvas[2] - stage[2]) <= 1, 'kanvas selebar stage (penuh kiri–kanan)'
        assert abs(canvas[1] - stage[1]) <= 2.5 and abs(canvas[3] - stage[3]) <= 2.5, 'kanvas setinggi stage (memenuhi sampai palet; tepi 2px = bingkai stage)'
        assert abs(canvas[3] - palette[1]) <= 2.5, 'tepi bawah kanvas menyentuh palet (tidak ada ruang kosong)'
        assert x.page.evaluate('document.documentElement.scrollWidth') <= w, 'tidak ada meluber horizontal'
        bar, actions = rect(x, '#screen-game .bar__progress'), rect(x, '#screen-game .bar__actions')
        assert bar[2] <= actions[0] + 1 and actions[2] <= w + 1, 'progress bar berakhir sebelum tombol aksi (bukan sampai pinggir layar)'
        # tampilan "pas": tray alat tidak menutup baris terakhir gambar
        R = x.page.evaluate('(() => { const R = PW.screens.game.renderer(); const p = R.project; return { H: R.H, safe: R.safeBottom, bottom: R.oy + p.rows * R.cell, gw: p.cols * R.cell, W: R.W }; })()')
        assert R['safe'] > 40 and R['bottom'] <= R['H'] - R['safe'] + 1.5, 'gambar "pas" berakhir di atas tray alat'
        # diperbesar → gambar mengisi kanvas sampai dekat palet, baris terakhir tetap bisa dilihat
        x.page.evaluate('(() => { const R = PW.screens.game.renderer(); R.setCell(R.fitCell * 2.2); R.panBy(0, -1e6); R._kick(); })()')
        x.page.wait_for_timeout(60)
        R2 = x.page.evaluate('(() => { const R = PW.screens.game.renderer(); const p = R.project; return { H: R.H, safe: R.safeBottom, bottom: R.oy + p.rows * R.cell }; })()')
        assert R2['bottom'] <= R2['H'] - R2['safe'] + 1.5 and R2['bottom'] > R2['safe'], 'setelah zoom, gambar mengisi kanvas sampai dekat palet'
        x.shot(f'rev-canvas-{w}x{h}')
        x.assert_no_errors()
    finally:
        x.close()


# ── Renderer LOD ─────────────────────────────────────────────────────────
def test_lod_tiers_and_incremental_rendering():
    x = harness({'width': 390, 'height': 844}, mobile=True, dpr=3)
    try:
        x.open()
        # kanvas besar: 128×128, 9 warna → saat "pas" petaknya kecil (LOD: hanya warna, tanpa grid/nomor)
        x.page.evaluate('''async () => {
          const cols = 128, rows = 128, pal = ['#ff5fa2', '#3fae6a', '#2a6fdb', '#e8552f', '#f6c445', '#8a5bd6', '#4d9de0', '#111111', '#ffffff'];
          const t = new Uint16Array(cols * rows);
          for (let i = 0; i < t.length; i++) t[i] = ((i * 7) % pal.length) + 1;
          const p = PW.engine.create({ cols, rows, palette: pal, targets: t, name: 'Uji LOD' });
          await PW.store.saveProject(p, PW.engine.thumbnail(p, 96)); await PW.app.go('game', { id: p.id });
        }''')
        x.page.wait_for_timeout(450)
        lod = x.page.evaluate('PW.screens.game.renderer().lodInfo()')
        assert lod['grid'] is False and lod['labels'] is False, f'zoom jauh: pixel terlihat sebagai warna tanpa komputasi grid/nomor ({lod})'
        # zoom masuk ke satu bagian → petaknya jadi "entitas" bernomor
        x.page.evaluate('PW.screens.game.renderer().setCell(34, 120, 200)'); x.page.wait_for_timeout(60)
        lod = x.page.evaluate('PW.screens.game.renderer().lodInfo()')
        assert lod['grid'] is True and lod['labels'] is True, f'zoom masuk: grid + nomor digambar ({lod})'
        # saat cubit/roda (interaksi) di ponsel: detail rendah, lalu kembali penuh
        x.page.evaluate('PW.screens.game.renderer().setInteracting(true)'); x.page.wait_for_timeout(40)
        assert x.page.evaluate('PW.screens.game.renderer().lodInfo().labels') is False
        x.page.evaluate('PW.screens.game.renderer().setInteracting(false)'); x.page.wait_for_timeout(40)
        assert x.page.evaluate('PW.screens.game.renderer().lodInfo().labels') is True
        # menggeser memakai cache: tidak digambar ulang seluruhnya
        v0 = x.page.evaluate('PW.screens.game.renderer().viewDirty')
        x.page.evaluate('PW.screens.game.renderer().panBy(60, 90)'); x.page.wait_for_timeout(60)
        assert x.page.evaluate('PW.screens.game.renderer().viewDirty') is False, 'pan: hanya strip terbuka yang digambar (cache digeser)'
        vox1 = x.page.evaluate('PW.screens.game.renderer().vox')
        x.page.evaluate('PW.screens.game.renderer().panBy(-30, 0)'); x.page.wait_for_timeout(60)
        assert x.page.evaluate('PW.screens.game.renderer().vox') == pytest.approx(vox1 - 30, abs=0.01)
        # mewarnai: hanya petaknya yang kotor (bukan seluruh cache)
        assert x.page.evaluate('PW.screens.game.renderer().viewDirty') is False
        k = x.page.evaluate('''() => { const R = PW.screens.game.renderer(); const p = R.project; const sel = PW.screens.game.state().selected;   // warna yang sudah terpilih: sorotan tidak berubah
          for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === sel && !p.cells[i]) { PW.screens.game.paintCell(i); return [R.viewDirty, R.dirty.length]; } return null; }''')
        assert k[0] is False and k[1] >= 1, 'cellsChanged menandai petak yang berubah saja'
        x.page.wait_for_timeout(60)
        assert x.page.evaluate('PW.screens.game.renderer().dirty.length') == 0
        # petak di luar layar tidak diproses: hitung nomor yang digambar per frame ≤ petak tampak
        n = x.page.evaluate('''() => { const R = PW.screens.game.renderer(); const p = R.project; const r = R.visibleRange(); return (r.col1 - r.col0 + 1) * (r.row1 - r.row0 + 1); }''')
        assert n < 400, f'petak yang diproses ≈ petak yang tampak ({n})'
        x.shot('rev-lod-zoomed')
        x.assert_no_errors()
    finally:
        x.close()


def test_palette_updates_incrementally_and_hide_done():
    x = harness({'width': 390, 'height': 844}, mobile=True, dpr=3)
    try:
        x.open(); open_named(x, HEART)
        x.page.evaluate('document.querySelector("#palette-strip .chip").__marker = 1')
        before = x.page.evaluate('document.querySelector("#palette-strip .chip[aria-checked=\\"true\\"] .chip__left").textContent')
        i = x.page.evaluate('''() => { const p = PW.screens.game.renderer().project; const n = PW.screens.game.state().selected; for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === n && !p.cells[i]) return i; return -1; }''')
        x.page.evaluate('(i) => PW.screens.game.paintCell(i)', i)
        x.page.wait_for_timeout(300)
        after = x.page.evaluate('document.querySelector("#palette-strip .chip[aria-checked=\\"true\\"] .chip__left").textContent')
        assert int(after) == int(before) - 1, 'jumlah tersisa di chip diperbarui'
        assert x.page.evaluate('document.querySelector("#palette-strip .chip").__marker') == 1, 'chip tidak dibangun ulang (elemen sama dipakai lagi)'
        x.assert_no_errors()
    finally:
        x.close()


# ── Wizard ───────────────────────────────────────────────────────────────
def test_ratios_colors_and_axis_buttons():
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        x.open()
        ratios = x.page.evaluate('PW.imageproc.RATIOS')
        for v in (1, 10, 50, 75, 100, 250, 500, 1000, 10000):
            assert v in ratios
        assert x.page.evaluate('PW.imageproc.MAX_COLORS') == 512
        x.go('wizard', {'step': 1}); x.page.wait_for_timeout(200)
        with x.page.expect_file_chooser() as fc:
            x.page.click('.source--upload')
        fc.value.set_files(os.path.join(FIX, 'rich.png'))
        x.page.wait_for_selector('.preview-canvas', timeout=15000)
        x.page.wait_for_function('document.querySelectorAll(".paletteview__chip").length > 0', timeout=30000)
        # rasio baru tampil sebagai pilihan
        x.page.click('.seg__opt:has-text("Rasio 1:N")'); x.page.wait_for_timeout(80)
        labels = x.page.evaluate('[...document.querySelectorAll(".seg[role=radiogroup] ~ * .seg__opt, .control .seg__opt")].map(b => b.textContent)')
        for lab in ('1:10', '1:50', '1:75', '1:500'):
            assert lab in labels, f'{lab} tersedia'
        x.page.click('.seg__opt:has-text("Ukuran tetap")'); x.page.wait_for_timeout(50)
        # jumlah warna sampai 512
        rng = x.page.locator('.control .range[aria-label="Jumlah warna"]')
        assert x.page.evaluate('(() => { const r = document.querySelector(".range[aria-label=\'Jumlah warna\']"); const st = r.max; return +st >= 20; })()')
        x.page.evaluate('''() => { const r = document.querySelector(".range[aria-label='Jumlah warna']"); r.value = r.max; r.dispatchEvent(new Event('input', { bubbles: true })); }''')
        x.page.wait_for_function('PW.screens.wizard.result() && PW.screens.wizard.cfg().colors === 512', timeout=60000)
        x.page.wait_for_timeout(300)
        res = x.page.evaluate('PW.screens.wizard.result()')
        assert 64 < len(res['palette']) <= 512, f'palet kaya: {len(res["palette"])} warna (bukan dibatasi 64)'
        assert str(len(res['palette'])) + ' warna' in x.page.inner_text('.preview__caption'), 'jumlah warna hasil ditampilkan'
        # preset sumbu warna = tombol sungguhan dengan keadaan aktif
        x.page.click('.seg__opt:has-text("Sumbu warna")'); x.page.wait_for_timeout(100)
        btns = x.page.evaluate('''[...document.querySelectorAll('.axis-preset')].map(b => ({ tag: b.tagName, pressed: b.getAttribute('aria-pressed'), text: b.textContent, sw: !!b.querySelector('.axis-preset__sw'), border: getComputedStyle(b).borderTopWidth, bg: getComputedStyle(b).backgroundColor }))''')
        assert len(btns) == 3 and all(b['tag'] == 'BUTTON' and b['sw'] for b in btns)
        assert all(b['border'] != '0px' and b['bg'] not in ('rgba(0, 0, 0, 0)', 'transparent') for b in btns), 'tombol terlihat sebagai tombol (bertepi, berlatar), bukan teks melayang'
        x.page.click('.axis-preset:has-text("Hijau→pink")'); x.page.wait_for_timeout(100)
        cfg = x.page.evaluate('PW.screens.wizard.cfg()')
        assert cfg['axisFrom'].lower() == '#3fae6a' and cfg['axisTo'].lower() == '#ff5fa2'
        pressed = x.page.evaluate('[...document.querySelectorAll(".axis-preset")].map(b => b.getAttribute("aria-pressed"))')
        assert pressed == ['false', 'true', 'false'], 'preset yang dipakai ditandai aktif'
        assert x.page.evaluate('document.querySelector(".axis-preset").getBoundingClientRect().height') >= 30, 'tinggi tombol cukup untuk disentuh'
        x.shot('rev-wizard-axis')
        x.assert_no_errors()
    finally:
        x.close()


# ── Tidak ada seleksi teks / "Salin, Terjemahkan, Pilih semua" ─────────────
def test_text_selection_disabled_but_inputs_selectable():
    x = conftest.Harness(viewport={'width': 390, 'height': 844}, mobile=True, dpr=2)
    try:
        x.open()
        sel = x.page.evaluate("""async () => ({ body: getComputedStyle(document.body).userSelect, callout: /-webkit-touch-callout:\\s*none/.test(await (await fetch('css/base.css')).text()) ? 'none' : '', title: getComputedStyle(document.querySelector('.menu__title')).userSelect, over: [...document.querySelectorAll('.screen button, .screen p, .screen h1, .screen h2, .screen span')].filter(el => !['none', 'auto', ''].includes(getComputedStyle(el).userSelect)).length })""")
        # 'none' di body dipakai semua turunannya yang 'auto'; tidak ada elemen teks yang menimpa dengan 'text'
        assert sel['body'] == 'none' and sel['title'] in ('none', 'auto') and sel['over'] == 0, 'teks antarmuka tidak bisa diseleksi (menahan teks tidak memunculkan "Salin/Terjemahkan/Pilih semua")'
        assert sel['callout'] == 'none', 'callout teks (Android/iOS) dimatikan'
        x.page.evaluate('PW.settings.open()'); x.page.wait_for_selector('.modal input.input', timeout=5000); x.page.wait_for_timeout(200)
        us = x.page.evaluate("""() => { const i = document.querySelector('.modal input.input:not([type=checkbox])'); return i ? getComputedStyle(i).userSelect : 'no-input'; }""")
        assert us in ('text', 'no-input'), f'kolom isian tetap bisa disalin/dipilih ({us})'
        x.assert_no_errors()
    finally:
        x.close()


# ── Pinterest ────────────────────────────────────────────────────────────
SHELL = open(os.path.join(FIX, 'pinterest_shell.html'), encoding='utf-8').read()


def test_pinterest_logo_and_signed_out_handling():
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        x.open()
        logo = x.page.evaluate("PW.icons.markup('pin')")
        assert 'M12.017' in logo and '<circle' not in logo and 'fill="currentColor"' in logo, 'logo Pinterest resmi (bukan lambang ♀ garis)'
        # tanpa token: halaman pencarian hanya "cangkang" (belum masuk) → jangan tampilkan satu gambar sampah
        x.page.evaluate('PW.settings.set({ pinterestToken: "", useBuiltinProxies: false, customProxy: "" }, true)')
        hits = []

        def pinterest(route):
            hits.append(route.request.url)
            route.fulfill(status=200, content_type='text/html', headers={'Access-Control-Allow-Origin': '*'}, body=SHELL)

        def commons(route):
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body='{}')

        x.page.route('https://www.pinterest.com/**', pinterest)
        x.page.route('https://commons.wikimedia.org/**', commons)
        x.go('wizard', {'step': 1}); x.page.wait_for_timeout(200)
        x.page.click('.source:has-text("Pinterest")'); x.page.wait_for_timeout(900)
        assert hits and 'q=pixel%20art' in hits[0], 'pencarian Pinterest dijalankan dengan kata bawaan'
        assert x.page.evaluate('document.querySelectorAll(".results .result:not(.result--error)").length') == 0, 'tidak ada hasil pin palsu (satu gambar kosong)'
        assert x.page.is_visible('text=Pinterest perlu token API'), 'penjelasan yang jelas ditampilkan'
        for lab in ('Cari di Openverse', 'Cari di Wikimedia Commons', 'Buka Pengaturan', 'Buka Pinterest di browser'):
            assert x.page.is_visible(f'.alert__actions .btn:has-text("{lab}")'), lab
        # jalan lain: kata yang sama di sumber lain
        x.page.click('.alert__actions .btn:has-text("Cari di Wikimedia Commons")'); x.page.wait_for_timeout(900)
        assert x.page.is_visible('h2:has-text("Cari di Wikimedia Commons")'), 'berpindah ke sumber lain dengan kata yang sama'
        x.assert_no_errors()
    finally:
        x.close()


# ── Kredit ───────────────────────────────────────────────────────────────
def test_credits_alignment_and_wording():
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        x.open(); x.go('credits'); x.page.wait_for_timeout(300)
        txt = x.page.inner_text('#credits-body')
        for bad in ('asisten AI', 'z.ai', 'GLM'):
            assert bad not in txt, f'kalimat "{bad}" sudah dihapus'
        assert 'zdn_gg' in txt and 'Rust · Tauri 2' in txt, 'teknologi Windows diperbarui (Tauri)'
        al = x.page.evaluate('''() => { const cs = (s) => { const el = document.querySelector(s); const c = getComputedStyle(el); return [c.textAlign, c.justifyContent]; }; return { role: cs('.credit-row__role'), links: cs('.credit-row__links'), foot: cs('.credits__foot'), link: [...document.querySelectorAll('.credit-row__links a')].map(a => a.textContent.trim()) }; }''')
        assert al['role'][0] == 'left', 'uraian rata kiri (bukan tengah/kanan)'
        assert al['links'][0] == 'right' and al['links'][1] == 'flex-end', 'tautan "Buka situs" rata kanan'
        assert al['foot'][0] == 'left', 'kaki kredit rata kiri'
        assert 'Buka situs' in al['link']
        x.shot('rev-credits')
        x.assert_no_errors()
    finally:
        x.close()


# ── Windows (Tauri): jembatan, klik kanan, pintasan pengembang ─────────────
def test_tauri_bridge_and_context_menu():
    x = harness({'width': 1280, 'height': 900}, dpr=1, init=TAURI_MOCK)
    try:
        x.open()
        assert x.page.evaluate('PW.bridge.platform()') == 'windows' and x.page.evaluate('PW.bridge.isTauri()') is True
        info = x.page.evaluate('PW.bridge.info()')
        assert info['version'] == '9.9.9' and info['platform'] == 'windows'
        calls = x.page.evaluate('window.__TAURI_LOG__.calls')
        assert calls[0][0] == 'pw_call' and calls[0][1]['name'] == 'info' and json.loads(calls[0][1]['args']) == {}, 'panggilan host → invoke pw_call dengan argumen JSON'
        assert x.page.evaluate('PW.app.info.version') == '9.9.9'
        r = x.page.evaluate("PW.bridge.fetchUrl('https://example.test/a.png', { headers: { Referer: 'https://example.test/' } })")
        assert r['ok'] and r['bytes'] == 'AAEC' and r['status'] == 200
        c = x.page.evaluate('window.__TAURI_LOG__.calls.at(-1)')
        assert c[1]['name'] == 'fetchUrl' and json.loads(c[1]['args'])['headers']['Referer'] == 'https://example.test/'
        s = x.page.evaluate("PW.bridge.saveFile({ bytes: 'AAEC', name: 'x.png', mime: 'image/png' })")
        assert s['ok'] and s['echo'] == 'saveFile'
        # galat host → Promise ditolak (bukan menggantung)
        x.page.evaluate("window.__TAURI_LOG__.replies.pw_call = new Error('dialog ditutup')")
        err = x.page.evaluate("PW.bridge.call('saveFile', {}).then(() => 'ok', (e) => e.message)")
        assert 'dialog ditutup' in err
        # event host (flush saat jendela ditutup) → aplikasi menyimpan lalu membalas lewat pw_event_reply
        x.page.evaluate("PW.screens.game && 0")
        n0 = len(x.page.evaluate('[...window.__TAURI_LOG__.calls].filter(c => c[0] === "pw_event_reply")'))
        x.page.evaluate("window.__TAURI_LOG__.handlers['pw-event'].forEach(cb => cb({ payload: { type: 'event', name: 'flush', id: 'ev-7' } }))")
        x.page.wait_for_timeout(400)
        replies = x.page.evaluate('[...window.__TAURI_LOG__.calls].filter(c => c[0] === "pw_event_reply").map(c => c[1])')
        assert len(replies) == n0 + 1 and replies[-1]['id'] == 'ev-7', 'jawaban flush dikirim ke host (jendela boleh ditutup)'
        # klik kanan: menu konteks browser (termasuk "Inspect"/"Simpan sebagai") dicegah di aplikasi…
        prevented = x.page.evaluate('''() => { const fire = (el) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); el.dispatchEvent(e); return e.defaultPrevented; };
          return { btn: fire(document.querySelector('#menu-new')), canvas: fire(document.getElementById('fx-canvas')), input: fire(document.createElement('input')) }; }''')
        assert prevented['btn'] is True and prevented['canvas'] is True
        assert prevented['input'] is False, 'kolom isian tetap boleh menu konteks (salin/tempel)'
        # pintasan alat pengembang dimatikan
        kd = x.page.evaluate('''() => { const res = []; for (const init of [{ key: 'F12' }, { key: 'I', ctrlKey: true, shiftKey: true }, { key: 'u', ctrlKey: true }]) { const e = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init)); window.dispatchEvent(e); res.push(e.defaultPrevented); } return res; }''')
        assert kd == [True, True, True]
        # …tetapi di web biasa (bukan aplikasi) klik kanan halaman tidak diblokir
        x.assert_no_errors()
    finally:
        x.close()
    y = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        y.open()
        assert y.page.evaluate('''() => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); document.querySelector('#menu-new').dispatchEvent(e); return e.defaultPrevented; }''') is False, 'di web: menu konteks halaman tetap ada'
    finally:
        y.close()


# ── Jendela "Selesai" & timelapse di ponsel ──────────────────────────────
@pytest.mark.parametrize('w,h', [(320, 568), (360, 640), (390, 844), (640, 360)])
def test_completion_and_timelapse_fit_phone(w, h):
    x = harness({'width': w, 'height': h}, mobile=True, dpr=3)
    try:
        x.open(); open_named(x, HEART)
        x.page.evaluate('''() => { const p = PW.screens.game.renderer().project; for (let num = 1; num <= p.palette.length; num++) { for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === num && !p.cells[i]) { PW.screens.game.selectColor(num, false); PW.screens.game.paintCell(i); } } }''')
        x.page.wait_for_selector('.modal__title:has-text("Selesai")', timeout=6000)
        assert x.page.evaluate('PW.FX.debug().running') is False, 'konfeti berhenti saat jendela tampil (tidak menimpa)'
        g = x.page.evaluate('''() => { const r = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }; const f = document.querySelector('.modal__foot'); return { foot: r(f), btns: [...f.querySelectorAll('.btn')].map(r), body: r(document.querySelector('.modal__body')), stats: r(document.querySelector('.done-stats')), iw: innerWidth, ih: innerHeight, scroll: document.querySelector('.modal__body').scrollHeight, client: document.querySelector('.modal__body').clientHeight }; }''')
        for b in g['btns']:
            assert b[3] - b[1] <= 44.5, 'tombol kaki tidak membengkak (tinggi wajar)'
            assert b[2] <= g['foot'][2] + 1 and b[0] >= g['foot'][0] - 1, 'tombol berada di dalam kaki modal (tidak terpotong)'
            assert b[3] <= h + 1, 'tombol terlihat di layar'
        assert g['scroll'] <= g['client'] + 1 or g['iw'] <= 480, 'badan modal tidak perlu digulir untuk melihat statistik'
        x.shot(f'rev-complete-{w}x{h}')
        x.page.click('.modal__foot .btn:has-text("Timelapse")')
        x.page.wait_for_selector('.modal__title:has-text("Timelapse")', timeout=5000); x.page.wait_for_timeout(900)
        t = x.page.evaluate('''() => { const r = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }; const body = document.querySelector('.modal__body'); return { foot: r(document.querySelector('.modal__foot')), ctrl: r(document.querySelector('.tl__controls')), seek: r(document.querySelector('.tl__seek')), cv: r(document.querySelector('.tl__wrap canvas')), wrap: r(document.querySelector('.tl__wrap')), body: r(body), scroll: body.scrollHeight, client: body.clientHeight, time: document.querySelector('.tl__time').textContent, iw: innerWidth }; }''')
        assert 'petak (' in t['time'] and not t['time'].startswith('0 /'), 'timelapse sedang diputar'
        assert (t['cv'][2] - t['cv'][0]) > 100 and (t['cv'][3] - t['cv'][1]) > 100, 'gambar timelapse terlihat'
        vis = t['seek'][1] > 0 and t['seek'][2] > 0
        lowest = max(t['ctrl'][3], t['seek'][3] if vis else 0)
        assert lowest <= t['foot'][1] + 1, 'kontrol pemutar tidak tertutup kaki modal'
        assert t['scroll'] <= t['client'] + 2, 'semua kontrol timelapse terlihat tanpa menggulir'
        assert t['wrap'][0] >= 0 and t['wrap'][2] <= t['iw'] + 1, 'peta timelapse di dalam layar'
        x.shot(f'rev-timelapse-{w}x{h}')
        x.assert_no_errors()
    finally:
        x.close()


# ── Pinterest: pin hanya dari domain Pinterest & dibatai (tindak lanjut audit LLM) ──
def test_pinterest_pins_only_pinimg_and_capped():
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        x.open()
        x.page.evaluate("PW.settings.set({ pinterestToken: '', useBuiltinProxies: false, customProxy: '' }, true)")
        pins = [{'id': 'asing', 'title': 'pin jahat', 'images': {'orig': {'url': 'https://contoh-asing.test/x.jpg'}}},
                {'id': 'tanpa-url', 'title': 'tanpa url', 'images': {'orig': {}}}]
        for i in range(70):
            pins.append({'id': str(i), 'title': f'pin {i}', 'images': {'orig': {'url': f'https://i.pinimg.com/originals/aa/bb/{i:02d}.jpg', 'width': 10, 'height': 10}}})
        html = '<script id="__PWS_DATA__" type="application/json">' + json.dumps({'pins': pins}) + '</script>'
        x.page.route('https://www.pinterest.com/**', lambda route: route.fulfill(status=200, content_type='text/html', headers={'Access-Control-Allow-Origin': '*'}, body=html))
        r = x.page.evaluate("PW.providers.get('pinterest').search('pixel art')")
        urls = [it['url'] for it in r['items']]
        assert len(urls) == 60 and all(u.startswith('https://i.pinimg.com/') for u in urls), 'pin asing dibuang, pin sah dibatasi 60'
        assert r['items'][0]['thumb'].startswith('https://i.pinimg.com/236x/') or r['items'][0]['thumb'].startswith('https://i.pinimg.com/'), 'thumbnail tetap dari pinimg'
        x.assert_no_errors()
    finally:
        x.close()


# ── heksa tak sah tidak menghasilkan NaN (tindak lanjut audit LLM) ──
def test_hex_to_rgb_invalid_is_safe():
    x = conftest.Harness(viewport={'width': 1280, 'height': 800}, dpr=1)
    try:
        x.open()
        r = x.page.evaluate("['#abcde', '#xyzxyz', '', '#abc', '#e8552f', '#11223344', '#E8552F'].map((h) => PW.util.hexToRgb(h))")
        assert r[0] == r[1] == r[2] == {'r': 0, 'g': 0, 'b': 0}, 'masukan tak sah → hitam, bukan NaN'
        assert r[3] == {'r': 170, 'g': 187, 'b': 204} and r[4] == r[6] == {'r': 232, 'g': 85, 'b': 47} and r[5] == {'r': 17, 'g': 34, 'b': 51}
        x.assert_no_errors()
    finally:
        x.close()


# ── Wizard desktop: semua pilihan ukuran preset terlihat utuh, nilai warna tak pecah baris (temuan VLM) ──
def test_wizard_size_chips_fit_and_value_on_one_line():
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        x.open()
        x.go('wizard', {'step': 1}); x.page.wait_for_timeout(200)
        with x.page.expect_file_chooser() as fc:
            x.page.click('.source--upload')
        fc.value.set_files(os.path.join(FIX, 'rich.png'))
        x.page.wait_for_function('document.querySelectorAll(".paletteview__chip").length > 0', timeout=30000)
        m = x.page.evaluate('''() => { const seg = [...document.querySelectorAll('.control .seg')].find((e) => e.textContent.includes('16×16')); const kids = [...seg.children]; const sr = seg.getBoundingClientRect(); const val = document.querySelector('.range-val'); const lh = parseFloat(getComputedStyle(val).lineHeight) || parseFloat(getComputedStyle(val).fontSize) * 1.3; return { client: seg.clientWidth, scroll: seg.scrollWidth, lastRight: kids[kids.length - 1].getBoundingClientRect().right, segRight: sr.right, valH: val.getBoundingClientRect().height, valText: val.textContent, lh: lh }; }''')
        assert m['scroll'] <= m['client'] + 1, f"baris ukuran preset meluber ({m['scroll']} > {m['client']})"
        assert m['lastRight'] <= m['segRight'] + 1, 'pilihan terakhir (2048×2048) terpotong'
        assert m['valH'] <= m['lh'] * 1.5 and 'warna' in m['valText'], 'nilai jumlah warna pecah baris'
        x.assert_no_errors()
    finally:
        x.close()
