"""Mengumpulkan BUKTI terukur bahwa fitur revisi 1.0.1 bekerja (dipakai sebagai konteks
sesi tanya-jawab LLM & dilampirkan di laporan QA). Hasil: docs/qa/revision-evidence.json.
Semua nilai diukur langsung dari aplikasi yang berjalan (bukan klaim)."""
import json, os, pytest
import conftest
from test_revision import TAURI_MOCK, FIX, SHELL, harness, open_named, HEART, rect

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'docs', 'qa', 'revision-evidence.json')
E = {}


def test_evidence_phone_canvas_and_lod():
    x = harness({'width': 360, 'height': 640}, mobile=True, dpr=3)
    try:
        x.open(); open_named(x, HEART)
        stage, canvas, pal = rect(x, '#game-stage'), rect(x, '#game-canvas'), rect(x, '.palette')
        E['kanvas_ponsel_360x640'] = {
            'stage': [round(v) for v in stage], 'kanvas': [round(v) for v in canvas], 'palet_atas': round(pal[1]),
            'celah_bawah_kanvas_ke_palet_px': round(abs(canvas[3] - pal[1]), 1),
            'meluber_horizontal': x.page.evaluate('document.documentElement.scrollWidth > innerWidth'),
            'progress_bar_kanan': round(rect(x, '#screen-game .bar__progress')[2]), 'tombol_aksi_kiri': round(rect(x, '#screen-game .bar__actions')[0]),
            'petunjuk_mengambang': x.page.evaluate("getComputedStyle(document.getElementById('game-hint')).position"),
        }
        # LOD pada kanvas besar (128×128): saat "pas" petaknya ~3 px → hanya warna (tanpa grid/nomor)
        x.page.evaluate('''async () => {
          const pal = ['#ff5fa2', '#3fae6a', '#2a6fdb', '#e8552f', '#f6c445', '#8a5bd6', '#4d9de0', '#111111', '#ffffff'];
          const t = new Uint16Array(128 * 128); for (let i = 0; i < t.length; i++) t[i] = ((i * 7) % pal.length) + 1;
          const p = PW.engine.create({ cols: 128, rows: 128, palette: pal, targets: t, name: 'Uji LOD' });
          await PW.store.saveProject(p, PW.engine.thumbnail(p, 96)); await PW.app.go('game', { id: p.id });
        }''')
        x.page.wait_for_timeout(450)
        far = x.page.evaluate('PW.screens.game.renderer().lodInfo()')
        x.page.evaluate('PW.screens.game.renderer().setCell(36)'); x.page.wait_for_timeout(80)
        near = x.page.evaluate('PW.screens.game.renderer().lodInfo()')
        x.page.evaluate('PW.screens.game.renderer().setInteracting(true)'); x.page.wait_for_timeout(60)
        inter = x.page.evaluate('PW.screens.game.renderer().lodInfo()')
        x.page.evaluate('PW.screens.game.renderer().setInteracting(false)'); x.page.wait_for_timeout(60)
        # biaya: pan tanpa gambar ulang penuh, cat tanpa gambar ulang penuh
        x.page.evaluate('PW.screens.game.renderer().setCell(40)'); x.page.wait_for_timeout(60)
        x.page.evaluate('PW.screens.game.renderer().setCell(40)'); x.page.wait_for_timeout(60)
        x.page.evaluate('PW.screens.game.renderer().panBy(80, 120)'); x.page.wait_for_timeout(60)
        pan = x.page.evaluate('[PW.screens.game.renderer().viewDirty, PW.screens.game.renderer().dirty.length]')
        sel = x.page.evaluate('PW.screens.game.state().selected')
        n0 = x.page.evaluate('PW.screens.game.state().painted')
        t0 = x.page.evaluate('performance.now()')
        x.page.evaluate('''([sel]) => { const R = PW.screens.game.renderer(); const p = R.project; let k = 0; for (let i = 0; i < p.targets.length && k < 200; i++) if (p.targets[i] === sel && !p.cells[i]) { PW.screens.game.paintCell(i); k++; } }''', [sel])
        x.page.wait_for_timeout(40)
        paint_ms = x.page.evaluate('performance.now()') - t0
        after = x.page.evaluate('[PW.screens.game.renderer().viewDirty, PW.screens.game.renderer().dirty.length, PW.screens.game.state().painted]')
        E['lod'] = {'zoom_jauh_fit_128x128': far, 'zoom_masuk_petak_36px': near, 'saat_cubit': inter, 'pan_viewDirty_dirty': pan,
                   'cat_200_petak': {'painted_sebelum': n0, 'painted_sesudah': after[2], 'viewDirty': after[0], 'dirty_tersisa': after[1], 'waktu_incl_40ms_tunggu_ms': round(paint_ms, 1)}}
        # palet per chip: elemen sama dipakai lagi setelah mewarnai
        x.page.evaluate('document.querySelector("#palette-strip .chip").__m = 1'); x.page.wait_for_timeout(300)
        E['palet'] = {'chip_sama_dipakai_lagi': x.page.evaluate('document.querySelector("#palette-strip .chip").__m === 1'),
                      'jumlah_chip': x.page.evaluate('document.querySelectorAll("#palette-strip .chip").length'),
                      'tombol_penghapus': x.page.evaluate('document.querySelectorAll(\'[data-tool="eraser"]\').length'),
                      'engine_erase': x.page.evaluate('typeof PW.engine.erase')}
        x.assert_no_errors()
    finally:
        x.close()


def test_evidence_completion_and_timelapse_phone():
    x = harness({'width': 360, 'height': 640}, mobile=True, dpr=3)
    try:
        x.open(); open_named(x, HEART)
        x.page.evaluate('''() => { const p = PW.screens.game.renderer().project; for (let num = 1; num <= p.palette.length; num++) { for (let i = 0; i < p.targets.length; i++) if (p.targets[i] === num && !p.cells[i]) { PW.screens.game.selectColor(num, false); PW.screens.game.paintCell(i); } } }''')
        for _ in range(12):
            if x.page.evaluate('PW.FX.debug().running'):
                break
            x.page.wait_for_timeout(50)
        E['selesai_ponsel'] = {'konfeti_saat_100persen': x.page.evaluate('PW.FX.debug()')}
        x.page.wait_for_selector('.modal__title:has-text("Selesai")', timeout=6000); x.page.wait_for_timeout(150)
        g = x.page.evaluate('''() => [...document.querySelectorAll('.modal__foot .btn')].map(b => { const r = b.getBoundingClientRect(); return { label: b.textContent.trim(), tinggi: Math.round(r.height), kanan: Math.round(r.right), bawah: Math.round(r.bottom) }; })''')
        E['selesai_ponsel'].update({'konfeti_di_jendela': x.page.evaluate('PW.FX.debug().running'), 'tombol_kaki': g, 'lebar_layar': 360})
        x.shot('rev-final-selesai-360x640')
        x.page.click('.modal__foot .btn:has-text("Timelapse")')
        x.page.wait_for_selector('.modal__title:has-text("Timelapse")', timeout=5000); x.page.wait_for_timeout(1200)
        t = x.page.evaluate('''() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { atas: Math.round(b.top), bawah: Math.round(b.bottom) }; }; return { kaki: r('.modal__foot'), kontrol: r('.tl__controls'), gambar: r('.tl__wrap canvas'), teks_waktu: document.querySelector('.tl__time').textContent, body_scroll: document.querySelector('.modal__body').scrollHeight, body_client: document.querySelector('.modal__body').clientHeight }; }''')
        E['timelapse_ponsel_360x640'] = t
        x.shot('rev-final-timelapse-360x640')
        x.assert_no_errors()
    finally:
        x.close()


def test_evidence_wizard_ratios_colors_axis():
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        x.open()
        x.go('wizard', {'step': 1}); x.page.wait_for_timeout(200)
        with x.page.expect_file_chooser() as fc:
            x.page.click('.source--upload')
        fc.value.set_files(os.path.join(FIX, 'rich.png'))
        x.page.wait_for_selector('.preview-canvas', timeout=15000)
        x.page.wait_for_function('document.querySelectorAll(".paletteview__chip").length > 0', timeout=30000)
        x.page.click('.seg__opt:has-text("Rasio 1:N")'); x.page.wait_for_timeout(80)
        ratios = x.page.evaluate('[...document.querySelectorAll(".control .seg__opt")].map(b => b.textContent).filter(t => t.startsWith("1:"))')
        x.page.click('.seg__opt:has-text("1:75")'); x.page.wait_for_timeout(900)
        g75 = x.page.evaluate('PW.screens.wizard.result() && [PW.screens.wizard.result().cols, PW.screens.wizard.result().rows]')
        x.page.click('.seg__opt:has-text("Ukuran tetap")'); x.page.wait_for_timeout(60)
        t0 = x.page.evaluate('performance.now()')
        x.page.evaluate('''() => { const r = document.querySelector(".range[aria-label='Jumlah warna']"); r.value = r.max; r.dispatchEvent(new Event('input', { bubbles: true })); }''')
        x.page.wait_for_function('PW.screens.wizard.result() && PW.screens.wizard.cfg().colors === 512', timeout=90000)
        wait_ms = x.page.evaluate('performance.now()') - t0
        x.page.wait_for_timeout(400)
        res = x.page.evaluate('PW.screens.wizard.result()')
        E['wizard'] = {'rasio_tersedia': ratios, 'grid_1_75': g75, 'slider_max': x.page.evaluate("document.querySelector(\".range[aria-label='Jumlah warna']\").max"),
                       'warna_diminta': 512, 'warna_hasil': len(res['palette']), 'detik_hingga_hasil': round(wait_ms / 1000, 1), 'petak': res['cols'] * res['rows']}
        x.page.click('.seg__opt:has-text("Sumbu warna")'); x.page.wait_for_timeout(150)
        x.page.click('.axis-preset:has-text("Biru→merah")'); x.page.wait_for_timeout(900)
        btn = x.page.evaluate('''[...document.querySelectorAll('.axis-preset')].map(b => { const cs = getComputedStyle(b); return { label: b.textContent, tag: b.tagName, tepi: cs.borderTopWidth, latar: cs.backgroundColor, tinggi: Math.round(b.getBoundingClientRect().height), aktif: b.getAttribute('aria-pressed') }; })''')
        cfg = x.page.evaluate('PW.screens.wizard.cfg()')
        first = x.page.evaluate('PW.screens.wizard.result() && PW.screens.wizard.result().targets.find((t, i) => t === 1)')
        E['wizard']['preset_sumbu'] = {'tombol': btn, 'sumbu_aktif': [cfg['axisFrom'], cfg['axisTo']]}
        x.shot('rev-final-wizard-sumbu')
        x.assert_no_errors()
    finally:
        x.close()


def test_evidence_credits_pinterest_selection():
    x = conftest.Harness(viewport={'width': 1280, 'height': 900}, dpr=1)
    try:
        x.open()
        logo = x.page.evaluate("PW.icons.markup('pin')")
        E['pinterest'] = {'logo': {'mulai_path': logo[logo.index('<path d="') + 10: logo.index('<path d="') + 24], 'berisi_fill': 'fill="currentColor"' in logo, 'tanpa_lingkaran': '<circle' not in logo}}
        x.page.evaluate('PW.settings.set({ pinterestToken: "", useBuiltinProxies: false, customProxy: "" }, true)')
        hits = []
        x.page.route('https://www.pinterest.com/**', lambda route: (hits.append(route.request.url), route.fulfill(status=200, content_type='text/html', headers={'Access-Control-Allow-Origin': '*'}, body=SHELL)))
        x.page.route('https://commons.wikimedia.org/**', lambda route: route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body='{}'))
        x.page.route('https://api.openverse.org/**', lambda route: route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body='{"results": [], "page_count": 1}'))
        x.go('wizard', {'step': 1}); x.page.wait_for_timeout(200)
        x.page.click('.source:has-text("Pinterest")'); x.page.wait_for_timeout(900)
        E['pinterest'].update({'permintaan': hits[0] if hits else None,
                               'hasil_pin_palsu': x.page.evaluate('document.querySelectorAll(".results .result:not(.result--error)").length'),
                               'penjelasan': x.page.inner_text('.alert__title') if x.page.is_visible('.alert__title') else None,
                               'tombol_alternatif': x.page.evaluate('[...document.querySelectorAll(".alert__actions .btn")].map(b => b.textContent.trim())')})
        x.page.click('.alert__actions .btn:has-text("Cari di Openverse")'); x.page.wait_for_timeout(700)
        E['pinterest']['pindah_ke'] = x.page.inner_text('.search h2')
        x.go('credits'); x.page.wait_for_timeout(300)
        cs = x.page.evaluate('''() => { const c = (s) => { const st = getComputedStyle(document.querySelector(s)); return { textAlign: st.textAlign, justifyContent: st.justifyContent || null }; }; return { peran: c('.credit-row__role'), tautan: c('.credit-row__links'), kaki: c('.credits__foot') }; }''')
        txt = x.page.inner_text('#credits-body')
        E['kredit'] = {'rata': cs, 'sebutan_AI_dihapus': not any(w in txt for w in ('asisten AI', 'z.ai', 'GLM')), 'teknologi_windows': 'Rust · Tauri 2' in txt, 'penyusun': 'zdn_gg' in txt}
        x.shot('rev-final-kredit')
        E['seleksi_teks'] = x.page.evaluate("getComputedStyle(document.body).userSelect")
        x.assert_no_errors()
    finally:
        x.close()


def test_evidence_windows_tauri_bridge():
    x = harness({'width': 1280, 'height': 900}, dpr=1, init=TAURI_MOCK)
    try:
        x.open()
        info = x.page.evaluate('PW.bridge.info()')
        r = x.page.evaluate("PW.bridge.fetchUrl('https://contoh.test/gambar.png')")
        x.page.evaluate("window.__TAURI_LOG__.handlers['pw-event'].forEach(cb => cb({ payload: { type: 'event', name: 'flush', id: 'ev-1' } }))")
        x.page.wait_for_timeout(400)
        calls = x.page.evaluate('window.__TAURI_LOG__.calls.map(c => c[0] + (c[1] && c[1].name ? ":" + c[1].name : ""))')
        cm = x.page.evaluate('''() => { const fire = (el) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); el.dispatchEvent(e); return e.defaultPrevented; }; return { tombol: fire(document.querySelector('#menu-new')), kanvas: fire(document.getElementById('fx-canvas')), input: fire(document.createElement('input')) }; }''')
        E['windows_tauri'] = {'platform': x.page.evaluate('PW.bridge.platform()'), 'info_dari_host': info, 'fetchUrl': r, 'panggilan_invoke': calls,
                             'klik_kanan_dicegah': cm,
                             'pintasan_devtools_dicegah': x.page.evaluate('''() => ['F12', 'Ctrl+Shift+I', 'Ctrl+U'].map((k, i) => { const init = [{ key: 'F12' }, { key: 'I', ctrlKey: true, shiftKey: true }, { key: 'u', ctrlKey: true }][i]; const e = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init)); window.dispatchEvent(e); return k + '=' + e.defaultPrevented; })'''),
                             'catatan': 'jembatan diuji dengan mock window.__TAURI__; host Rust diverifikasi statis (kompilasi, impor PE, devtools=false)'}
        x.assert_no_errors()
    finally:
        x.close()


def test_evidence_static_assets():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    conf = json.load(open(os.path.join(root, 'windows', 'tauri.conf.json'), encoding='utf-8'))
    cargo = open(os.path.join(root, 'windows', 'Cargo.toml'), encoding='utf-8').read()
    caps = json.load(open(os.path.join(root, 'windows', 'capabilities', 'default.json'), encoding='utf-8'))
    apk = open(os.path.join(root, 'android', 'app', 'src', 'main', 'java', 'gg', 'zdn', 'pixelwarna', 'MainActivity.kt'), encoding='utf-8').read()
    E['statis'] = {'tauri_window': conf['app']['windows'][0], 'capabilities': caps['permissions'], 'fitur_devtools_di_cargo': 'devtools' in cargo.split('[dependencies]')[1],
                   'devtools_di_config': conf['app']['windows'][0].get('devtools'),
                   'android_long_click_nonaktif': 'setOnLongClickListener { true }' in apk and 'isLongClickable = false' in apk,
                   'versi': {'package.json': json.load(open(os.path.join(root, 'windows', 'package.json')))['version'], 'tauri.conf': conf['version'], 'bridge.js': None}}


@pytest.fixture(scope='session', autouse=True)
def _write():
    """Setelah semua pengukuran, simpan bukti (dengan versi bridge.js)."""
    yield
    import re
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    b = open(os.path.join(root, 'www', 'js', 'bridge.js'), encoding='utf-8').read()
    m = re.search(r"version: '([\d.]+)'", b)
    if 'versi' in E.get('statis', {}):
        E['statis']['versi']['bridge.js'] = m.group(1) if m else None
    json.dump(E, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('\n[bukti] ditulis ke', OUT)
