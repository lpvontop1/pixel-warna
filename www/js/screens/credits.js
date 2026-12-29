/* =====================================================================
   PixelWarna — credits.js (layar Kredit)
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine;
  let built = false, clicks = 0;

  function link(url, label) {
    const a = U.el('a', { href: url, target: '_blank', rel: 'noopener', text: label || url });
    U.on(a, 'click', (e) => { e.preventDefault(); PW.bridge.openExternal(url); });
    return a;
  }
  const row = (name, role, links) => U.el('div.credit-row', null, [U.el('div', null, [U.el('div.credit-row__name', { text: name }), U.el('div.credit-row__role', { text: role })]), links && links.length ? U.el('div.credit-row__links', null, links) : null]);

  function build() {
    if (built) return;
    built = true;
    const body = document.getElementById('credits-body');
    U.clear(body);
    const maker = U.el('div.card.maker', null, [
      U.el('canvas.maker__mark#credits-mark', { width: 88, height: 88, 'aria-hidden': 'true' }),
      U.el('div', null, [
        U.el('div.small.faint', { text: 'Game ini dibuat oleh' }),
        U.el('h2.maker__title', { text: 'zdn_gg' }),
        U.el('div.maker__sub', { text: 'Desain, kode, pixel art, dan uji coba — dibuat dan dirawat sendiri.' })
      ])
    ]);
    const stack = U.el('div.card', null, [
      U.el('h3.section-title', { html: PW.icons.markup('code'), text: 'Teknologi' }),
      U.el('p.small.muted', { text: 'Mesin permainan ditulis dalam HTML, CSS, dan JavaScript modular, lalu dibungkus Kotlin (Android) dan Rust + Tauri (Windows) yang menyediakan WebView layar penuh.' }),
      U.el('hr.divider'),
      row('HTML5 Canvas + IndexedDB', 'Kanvas mewarnai dan penyimpanan internal'),
      row('Kotlin · Android WebView', 'Bungkus Android 8.0 ke atas, layar penuh + jembatan JS'),
      row('Rust · Tauri 2', 'Bungkus Windows 11: WebView2, penyimpanan, jembatan JS', [link('https://tauri.app', 'Buka situs')]),
      row('NSIS', 'Pemasang Windows (per pengguna)', [link('https://nsis.sourceforge.io', 'Buka situs')])
    ]);
    const src = U.el('div.card', null, [
      U.el('h3.section-title', { html: PW.icons.markup('image'), text: 'Sumber gambar & hak cipta' }),
      U.el('p.small.muted', { text: 'Gambar yang diambil dari layanan online tetapi milik pembuatnya dan mengikuti lisensi masing-masing. Nama layanan adalah merek dagang pemiliknya.' }),
      U.el('hr.divider'),
      row('Wikimedia Commons', 'Gambar bebas berlisensi (CC, domain publik)', [link('https://commons.wikimedia.org/', 'Buka situs')]),
      row('Openverse', 'Agregator CC (Flickr, museum, arsip)', [link('https://openverse.org/', 'Buka situs')]),
      row('Unsplash', 'Foto (Lisensi Unsplash), lewat API resmi', [link('https://unsplash.com/developers', 'API')]),
      row('Pinterest', 'Pin milik penggunanya masing-masing', [link('https://developers.pinterest.com/', 'API')])
    ]);
    const fonts = U.el('div.card', null, [
      U.el('h3.section-title', { html: PW.icons.markup('palette'), text: 'Font & pustaka' }),
      U.el('hr.divider'),
      row('Pixelify Sans — Stefie Justprince', 'SIL Open Font License 1.1', [link('https://fonts.google.com/specimen/Pixelify+Sans', 'Lihat')]),
      row('Nunito — Vernon Adams, Cyreal', 'SIL Open Font License 1.1', [link('https://fonts.google.com/specimen/Nunito', 'Lihat')]),
      row('WebView2 SDK', 'Microsoft, lisensi MIT — loader resmi untuk Tauri'),
      row('Logo layanan (Simple Icons)', 'CC0 1.0 — merek milik pemiliknya masing-masing', [link('https://simpleicons.org', 'Buka situs')])
    ]);
    const thanks = U.el('div.card', null, [
      U.el('h3.section-title', { html: PW.icons.markup('heart'), text: 'Terima kasih' }),
      U.el('p.small.muted', { text: 'Untuk pemain yang sabar mewarnai petak demi petak, dan untuk komunitas pixel art yang menjaga seni piksel tetap hidup.' }),
      U.el('p.small.faint', { style: { marginTop: '8px' }, text: 'Karya contoh di dalam aplikasi (hati, jamur, tulip, kucing, roket, senja, akuarium) digambar sendiri oleh zdn_gg dan bebas dipakai.' })
    ]);
    const foot = U.el('div.credits__foot', { html: 'PixelWarna ' + PW.bridge.version + ' · dibuat oleh <strong>zdn_gg</strong> · ' + new Date().getFullYear() });
    U.append(body, [maker, stack, src, fonts, thanks, foot]);
    const c = document.getElementById('credits-mark');
    const p = PW.samples.createProject('cat');
    const img = E.renderCanvas(p, { target: true, scale: 4 });
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    // gambar 96×96 dipusatkan di kanvas 88×88
    ctx.drawImage(img, (88 - img.width * (88 / 96)) / 2, (88 - img.height * (88 / 96)) / 2, img.width * (88 / 96), img.height * (88 / 96));
    U.on(maker, 'click', () => {
      clicks++;
      if (clicks === 7) { PW.FX.confetti({ colors: p.palette, count: 90 }); PW.UI.toast('Kucing oren menikmati perhatiannya.', { icon: 'heart' }); clicks = 0; }
    });
  }

  PW.screens.credits = {
    enter() { build(); },
    init() {
      U.on(document.getElementById('credits-back'), 'click', () => PW.app.go('menu'));
    }
  };
})();
