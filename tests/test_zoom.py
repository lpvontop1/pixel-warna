"""QA zoom & geser (F8): tombol zoom dengan langkah jelas, pas-ke-layar, alat tangan,
roda mouse, batas pan, pintasan keyboard, tetap pas setelah jendela berubah."""
from test_game import state


def R(h):
    return h.page.evaluate('(() => { const R = PW.screens.game.renderer(); return { cell: R.cell, ox: R.ox, oy: R.oy, fit: R.fitCell }; })()')


def test_zoom_buttons_and_fit(h):
    ids = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == 'Hati kecil'][0]
    h.go('game', {'id': hid}); h.page.wait_for_timeout(350)
    r0 = R(h)
    assert abs(r0['cell'] - r0['fit']) < 0.01, 'masuk layar → tampilan pas'
    h.page.click('#game-zoom-in'); h.page.wait_for_timeout(80)
    r1 = R(h)
    assert r1['cell'] >= r0['cell'] * 1.2, f'langkah zoom terasa: {r0["cell"]} → {r1["cell"]}'
    assert h.page.inner_text('#game-zoom-val').endswith('%')
    h.page.click('#game-zoom-out'); h.page.wait_for_timeout(80)
    assert R(h)['cell'] < r1['cell']
    h.page.click('#game-zoom-in'); h.page.wait_for_timeout(80)
    h.page.click('#game-zoom-fit'); h.page.wait_for_timeout(80)
    r3 = R(h)
    assert abs(r3['cell'] - r3['fit']) < 0.01
    # tidak bisa lebih kecil dari pas
    h.page.click('#game-zoom-out'); h.page.wait_for_timeout(80)
    assert abs(R(h)['cell'] - R(h)['fit']) < 0.01, 'zoom minimum = pas ke layar'


def test_pan_limits_wheel_and_resize(h):
    ids = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    h.page.evaluate('''async () => { const p = PW.samples.createProject("aquarium"); await PW.store.saveProject(p, PW.engine.thumbnail(p, 96)); window.__aq = p.id; }''')
    aqid = h.page.evaluate('window.__aq')
    h.go('game', {'id': aqid}); h.page.wait_for_timeout(350)
    ra0 = R(h)
    assert ra0['cell'] < 20, 'kanvas 64×64 dimulai dari zoom pas yang kecil'
    for _ in range(6):
        h.page.click('#game-zoom-in')
    h.page.wait_for_timeout(80)
    ra1 = R(h)
    assert ra1['cell'] >= ra0['cell'] * 2.5, 'enam tingkat zoom ≈ 3,8×'
    cw = h.page.evaluate('document.getElementById("game-canvas").clientWidth')
    assert 64 * ra1['cell'] > cw, 'grid lebih lebar dari layar sehingga bisa digeser'
    h.page.click('.stage__tools .tool[data-tool="hand"]'); h.page.wait_for_timeout(50)
    assert h.page.evaluate('PW.screens.game.renderer().tool') == 'hand'
    h.page.mouse.move(600, 400); h.page.mouse.down(); h.page.mouse.move(400, 300, steps=5); h.page.mouse.up(); h.page.wait_for_timeout(80)
    ra2 = R(h)
    assert ra2['ox'] != ra1['ox'] or ra2['oy'] != ra1['oy'], 'grid bergerak mengikuti seretan'
    c0 = R(h)['cell']
    h.page.mouse.move(640, 400); h.page.mouse.wheel(0, -400); h.page.wait_for_timeout(250)
    assert R(h)['cell'] > c0, 'roda mouse memperbesar'
    cl = h.page.evaluate('(() => { const R = PW.screens.game.renderer(); R.panBy(100000, 100000); return [R.ox, R.oy]; })()')
    assert cl[0] <= 0 and cl[1] <= 0, 'pan dibatasi: tepi grid tidak melewati tepi kiri/atas'
    h.page.keyboard.press('0'); h.page.wait_for_timeout(60)
    assert abs(R(h)['cell'] - R(h)['fit']) < 0.01
    h.page.keyboard.press('b')
    assert h.page.evaluate('PW.screens.game.renderer().tool') == 'brush'
    h.page.keyboard.press('3'); h.page.wait_for_timeout(60)
    assert state(h)['selected'] == 3
    h.page.set_viewport_size({'width': 1000, 'height': 700}); h.page.wait_for_timeout(250)
    assert abs(R(h)['cell'] - R(h)['fit']) < 0.01, 'tetap pas setelah jendela diubah'
    # setelah zoom manual, zoom dipertahankan (dibatasi) saat jendela berubah
    h.page.click('#game-zoom-in'); h.page.click('#game-zoom-in'); h.page.wait_for_timeout(60)
    z = R(h)['cell'] / R(h)['fit']
    h.page.set_viewport_size({'width': 1280, 'height': 800}); h.page.wait_for_timeout(250)
    assert R(h)['cell'] >= R(h)['fit'], 'zoom tidak pernah di bawah pas'
    assert R(h)['cell'] > R(h)['fit'], 'zoom manual dipertahankan saat jendela berubah'
    h.shot('qa-game-resized')
