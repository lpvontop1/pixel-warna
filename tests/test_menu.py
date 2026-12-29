"""QA fitur menu utama, pengaturan, kredit (F18)."""
import pytest

CRE = 'zdn_gg'


def test_menu_has_required_elements(h):
    h.page.wait_for_timeout(300)
    assert h.page.inner_text('.menu__title') == 'PixelWarna'
    for sel in ('#menu-new', '#menu-gallery', '#menu-settings', '#menu-credits'):
        assert h.page.is_visible(sel), sel
    assert h.page.is_visible('#menu-continue'), 'kartu lanjutkan harus tampil (karya contoh disemai)'
    assert 'Hati kecil' in h.page.inner_text('#menu-continue-name') or 'Jamur' in h.page.inner_text('#menu-continue-name')
    foot = h.page.inner_text('.menu__foot')
    ver = h.page.evaluate('PW.bridge.version')
    assert 'v' + ver in foot and CRE in foot


def test_navigation_and_settings_modal(h):
    h.page.click('#menu-gallery'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('PW.app.current()') == 'gallery'
    assert h.page.is_visible('#gallery-new')
    h.page.click('#gallery-back'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('PW.app.current()') == 'menu'
    h.page.click('#menu-settings'); h.page.wait_for_timeout(300)
    assert h.page.is_visible('.modal__title:has-text("Pengaturan")')
    assert h.page.is_visible('text=Layanan online') and h.page.is_visible('text=Hapus semua data')
    h.page.click('.modal__foot .btn:has-text("Selesai")'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('PW.UI.modalCount()') == 0


def test_settings_persist_and_theme(h):
    h.page.click('#menu-settings'); h.page.wait_for_timeout(300)
    h.page.click('.set-group:has-text("Tampilan") .seg__opt:has-text("Gelap")')
    h.page.wait_for_timeout(150)
    assert h.page.evaluate('document.documentElement.dataset.theme') == 'dark'
    assert h.page.evaluate('PW.settings.get().theme') == 'dark'
    h.page.click('.modal__foot .btn:has-text("Selesai")'); h.page.wait_for_timeout(300)
    h.page.reload(wait_until='load'); h.page.wait_for_timeout(500)
    assert h.page.evaluate('PW.settings.get().theme') == 'dark', 'pengaturan harus tersimpan'
    assert h.page.evaluate('document.documentElement.dataset.theme') == 'dark'
    h.shot('qa-settings-dark-menu')


def test_credits_screen(h):
    h.go('credits'); h.page.wait_for_timeout(300)
    body = h.page.inner_text('#credits-body')
    assert CRE in body
    assert 'Game ini dibuat oleh' in body
    assert 'Kotlin' in body and 'WebView' in body
    h.shot('qa-credits')
    h.page.click('#credits-back'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('PW.app.current()') == 'menu'


def test_credits_easter_egg_no_error(h):
    h.go('credits'); h.page.wait_for_timeout(200)
    for _ in range(7):
        h.page.click('.maker')
    h.page.wait_for_timeout(300)


def test_android_back_button_handling(h):
    assert h.page.evaluate('PW.back()') is False, 'di menu: tidak ditangani → boleh keluar'
    h.page.click('#menu-gallery'); h.page.wait_for_timeout(150)
    assert h.page.evaluate('PW.back()') is True
    h.page.wait_for_timeout(150)
    assert h.page.evaluate('PW.app.current()') == 'menu'
    h.page.click('#menu-settings'); h.page.wait_for_timeout(200)
    assert h.page.evaluate('PW.back()') is True, 'modal tertutup dulu'
    assert h.page.evaluate('PW.UI.modalCount()') == 0
