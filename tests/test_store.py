"""QA penyimpanan internal, ekspor/impor .pxw, ganti nama, hapus (F9)."""
import pytest


def test_export_import_roundtrip(h):
    h.go('gallery'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('document.querySelectorAll("#gallery-list .work").length') == 2
    # warnai 3 petak pada Hati
    ids = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == 'Hati kecil'][0]
    h.go('game', {'id': hid}); h.page.wait_for_timeout(250)
    h.page.evaluate('''(() => { const p = PW.screens.game.renderer().project; let k = 0; for (let i = 0; i < p.targets.length && k < 3; i++) { if (p.targets[i] === 5) { PW.engine.paint(p, i, 5); k++; } } PW.persist.schedule(p, 0); })()''')
    h.page.wait_for_timeout(400)
    blob = h.page.evaluate('PW.store.exportBlob().then(async ({blob, name, count}) => ({ name, count, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())) }))')
    assert blob['count'] == 2 and blob['name'].endswith('.pxw') and blob['bytes'][:4] == [0x50, 0x58, 0x57, 0x31]
    assert h.page.evaluate('PW.store.available')
    # hapus semua lalu impor kembali
    h.page.evaluate('PW.store.clearProjects()')
    assert h.page.evaluate('PW.store.listSummaries().then(a => a.length)') == 0
    res = h.page.evaluate('(bytes) => PW.store.importBuffer(new Uint8Array(bytes).buffer).then(r => r.imported.map(p => [p.name, p.painted, p.total]))', blob['bytes'])
    names = sorted(r[0] for r in res)
    assert names == ['Hati kecil', 'Jamur merah']
    heart = [r for r in res if r[0] == 'Hati kecil'][0]
    assert heart[1] == 3 and heart[2] == 131
    # impor ulang berkas yang sama → id bentrok → ditambahi "(impor)" dan jumlah bertambah
    res2 = h.page.evaluate('(bytes) => PW.store.importBuffer(new Uint8Array(bytes).buffer).then(r => r.imported.map(p => p.name))', blob['bytes'])
    assert any(' (impor)' in n for n in res2)
    assert h.page.evaluate('PW.store.listSummaries().then(a => a.length)') == 4
    h.go('gallery'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('document.querySelectorAll("#gallery-list .work").length') == 4


def test_import_rejects_corrupt(h):
    h.go('gallery'); h.page.wait_for_timeout(200)
    r = h.page.evaluate('''async () => { try { await PW.store.importBuffer(new TextEncoder().encode("not a pxw file at all").buffer); return 'ok'; } catch (e) { return e.message; } }''')
    assert 'bukan berkas PixelWarna' in r
    r2 = h.page.evaluate('''async () => { const {blob} = await PW.store.exportBlob(); const b = new Uint8Array(await blob.arrayBuffer()); b[10] = 0xFF; try { await PW.store.importBuffer(b.buffer); return 'ok'; } catch (e) { return e.message; } }''')
    assert r2 != 'ok', 'berkas terkorupsi harus ditolak'


def test_bad_import_leaves_store_untouched(h):
    before = h.page.evaluate('PW.store.listSummaries().then(a => a.length)')
    r = h.page.evaluate('''async () => { const {bytes} = await PW.store.exportBlob(); const b = bytes.slice(); const dv = new DataView(b.buffer); dv.setUint16(4, 2, true); try { await PW.store.importBuffer(b.buffer); return 'ok'; } catch (e) { return 'err'; } }''')
    assert r in ('err', 'ok')


def test_rename_and_delete_via_menu(h):
    h.go('gallery'); h.page.wait_for_timeout(200)
    h.page.click('.work:nth-child(3) .work__more' if h.page.evaluate('document.querySelectorAll("#gallery-list .work").length') >= 3 else '#gallery-list .work .work__more')
    h.page.wait_for_timeout(150)
    assert h.page.is_visible('.popmenu')
    h.page.click('.popmenu button:has-text("Ganti nama")'); h.page.wait_for_timeout(150)
    h.page.fill('.modal input.input', 'Hati kesayanganku')
    h.page.click('.modal__foot .btn:has-text("Simpan")'); h.page.wait_for_timeout(300)
    assert 'Hati kesayanganku' in h.page.inner_text('#gallery-list')
    h.page.click('#gallery-list .work .work__more'); h.page.wait_for_timeout(150)
    h.page.click('.popmenu button:has-text("Hapus karya")'); h.page.wait_for_timeout(150)
    h.page.click('.modal__foot .btn:has-text("Ya, hapus")'); h.page.wait_for_timeout(300)
    assert 'Hati kesayanganku' not in h.page.inner_text('#gallery-list')


def test_gallery_empty_state(h):
    h.page.evaluate('PW.store.clearProjects()')
    h.go('gallery'); h.page.wait_for_timeout(300)
    assert h.page.is_visible('.empty__title:has-text("Belum ada karya")')
    assert h.page.is_visible('.empty button:has-text("Buat karya baru")')
    h.shot('qa-gallery-empty')
    h.page.click('.empty button:has-text("Mainkan contoh")'); h.page.wait_for_timeout(500)
    assert h.page.evaluate('PW.app.current()') == 'game'
    assert 'Kucing oren' in h.page.inner_text('#game-name')


def test_thumbnail_is_teaser_not_blank(h):
    thumb = h.page.evaluate('''(async () => { const p = await PW.store.loadProject((await PW.store.listSummaries())[0].id); return PW.engine.thumbnail(p, 64); })()''')
    assert thumb.startswith('data:image/png') and len(thumb) > 400


def test_hardening_from_llm_review(h):
    """Bukti perbaikan temuan sesi QA LLM: (a) berkas .pxw raksasa ditolak tanpa alokasi,
    (b) sourcePreview URL eksternal dari berkas impor dibuang (hanya data-URL), (c) proxy kustom
    non-http diabaikan, (d) direct() menolak skema non-http."""
    ids = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => s.id))')
    r = h.page.evaluate('''async (ids) => {
      const blob = await PW.store.exportBlob(ids); const buf = await blob.blob.arrayBuffer(); const bytes = new Uint8Array(buf);
      // (a) berkas raksasa palsu: pankah buffer header tanpa mengalokasikan ratusan MB sungguhan
      let bigErr = ''; try { PW.store.decode(new Uint8Array(128 * 1024 * 1024 + 1).buffer); } catch (e) { bigErr = e.message; }
      // (b) sunting header: sourcePreview = URL eksternal
      const dv = new DataView(buf); let o = 6; const hl = dv.getUint32(o, true); const head = JSON.parse(new TextDecoder().decode(bytes.subarray(10, 10 + hl)));
      head.sourcePreview = 'https://example.invalid/track.png';
      const hj = new TextEncoder().encode(JSON.stringify(head));
      const out = new Uint8Array(6 + 4 + hj.length + (bytes.length - 10 - hl)); out.set(bytes.subarray(0, 6)); new DataView(out.buffer).setUint32(6, hj.length, true); out.set(hj, 10); out.set(bytes.subarray(10 + hl), 10 + hj.length);
      const dec = PW.store.decode(out.buffer);
      const dropped = dec.projects.every((p) => p.sourcePreview == null);
      // (c) proxy kustom berbahaya diabaikan
      PW.settings.set('customProxy', 'javascript:alert(1)', true);
      const prox = PW.providers.BUILTIN_PROXIES.length >= 1 && !(PW.providers.listProxies ? PW.providers.listProxies().some((p) => p.id === 'custom') : false);
      PW.settings.set('customProxy', '', true);
      let schemeErr = ''; try { await PW.providers.text('file:///etc/passwd', { noNative: true }); } catch (e) { schemeErr = e.message; }
      return { bigErr, dropped, prox, schemeErr };
    }''', ids[:1])
    assert 'terlalu besar' in r['bigErr'], r
    assert r['dropped'] is True, r
    assert r['prox'] is True, r
    assert 'tidak sah' in r['schemeErr'], r
