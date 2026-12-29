"""QA timelapse & mode bandingkan (F12) — kecepatan diatur, seek, pembagi."""
import pytest

HEART = 'Hati kecil'


def paint_some(h, n):
    return h.page.evaluate('''(n) => { const p = PW.screens.game.renderer().project; let k = 0; for (let i = 0; i < p.targets.length && k < n; i++) { if (p.targets[i] === 3) { PW.engine.paint(p, i, 3); PW.screens.game.renderer().cellsChanged(i); k++; } } PW.screens.game.updateProgressSoon && PW.screens.game.updateProgressSoon(); return k; }''', n)


def test_timelapse_play_speed_seek(h):
    ids = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == HEART][0]
    h.go('game', {'id': hid}); h.page.wait_for_timeout(300)
    paint_some(h, 20)
    h.page.click('#game-timelapse'); h.page.wait_for_timeout(400)
    t0 = h.page.inner_text('.tl__time')
    assert t0.startswith('0 / 20'), t0
    h.page.click('.tl__controls .btn:has-text("Putar")')
    h.page.wait_for_timeout(1500)
    t1 = h.page.inner_text('.tl__time')
    assert not t1.startswith('0 /'), 'timelapse berjalan'
    h.shot('qa-timelapse-playing')
    # kecepatan 8×: posisi slider log 0.25..32
    h.page.evaluate('''(() => { const r = document.querySelector('.tl__speed'); r.value = 9; r.dispatchEvent(new Event('input')); })()''')
    assert h.page.inner_text('.tl__controls .range-val') == '8×'
    assert h.page.evaluate('PW.settings.get().timelapseSpeed') == 8
    # seek ke awal
    h.page.evaluate('''(() => { const s = document.querySelector('.tl__seek'); s.value = 100; s.dispatchEvent(new Event('input')); })()''')
    assert h.page.inner_text('.tl__time').startswith('2 / 20')
    # mode bandingkan
    h.page.click('.seg__opt:has-text("Bandingkan")'); h.page.wait_for_timeout(200)
    assert h.page.is_visible('.tl__split')
    assert 'pembagi' in h.page.inner_text('.tl__time')
    h.shot('qa-timelapse-compare')
    h.page.keyboard.press('Escape'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('PW.UI.modalCount()') == 0


def test_timelapse_empty_project(h):
    ids = h.page.evaluate('PW.store.listSummaries().then(a => a.map(s => [s.id, s.name]))')
    hid = [i for i, n in ids if n == 'Jamur merah'][0]
    h.go('game', {'id': hid}); h.page.wait_for_timeout(300)
    h.page.click('#game-timelapse'); h.page.wait_for_timeout(300)
    h.page.click('.tl__controls .btn:has-text("Putar")'); h.page.wait_for_timeout(200)
    assert h.page.is_visible('.toast'), 'pesan ramah saat belum ada petak'
    h.page.keyboard.press('Escape')
