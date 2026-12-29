/* =====================================================================
   PixelWarna — wizard.js
   Tiga langkah membuat karya: 1) Sumber  2) Gambar  3) Konfigurasi kanvas
   (ukuran, jumlah warna, palet, urutan nomor warna, nama) → mulai mewarnai.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine, IP = PW.imageproc, UI = PW.UI, P = PW.providers;
  const body = () => document.getElementById('wizard-body');
  const STEPS = [1, 2, 3];
  const W = {
    step: 1, provider: null, source: null, session: null,
    cfg: { sizeMode: 'preset', preset: 64, ratio: 100, cols: 64, rows: 64, colors: 16, paletteSource: 'image', order: 'light', axisFrom: '#3fae6a', axisTo: '#ff5fa2', seed: 1, perm: null },
    result: null, search: { q: 'pixel art', page: 0, items: [], more: false, error: null, loading: false, via: '' },
    busy: 0, token: 0, loadingItemId: null
  };

  function setStep(n) {
    W.step = n;
    document.querySelectorAll('#wizard-stepper .stepper__step').forEach((li) => {
      const s = +li.dataset.step;
      li.classList.toggle('is-active', s === n);
      li.classList.toggle('is-done', s < n);
      li.querySelector('.stepper__num').textContent = s < n ? '✓' : s;
    });
  }
  const fmt = (n) => n.toLocaleString('id-ID');

  // ── Langkah 1: sumber ─────────────────────────────────────────────
  function renderSources() {
    setStep(1);
    W.provider = null; W.source = null; W.session = null; W.result = null;
    const keyState = (p) => p.needsKey && !PW.settings.get()[p.needsKey];
    const online = P.registry.map((p) => {
      const needs = keyState(p);
      return U.el('button.source', { type: 'button', 'aria-disabled': needs ? 'true' : null, onclick: () => { if (needs) { PW.settings.open(); return; } W.provider = p; renderSearch(); } }, [
        U.el('div.source__ico', { html: PW.icons.markup(p.icon) }),
        U.el('div.source__text', null, [
          U.el('div.source__title', null, [U.el('span', { text: p.name }), needs ? U.el('span.badge.badge--warn', { text: 'perlu kunci' }) : U.el('span.badge', { text: 'gratis' })]),
          U.el('div.source__desc', { text: p.desc })
        ])
      ]);
    });
    const upload = U.el('button.source.source--upload', { type: 'button', onclick: pickUpload }, [
      U.el('div.source__ico', { html: PW.icons.markup('upload') }),
      U.el('div.source__text', null, [U.el('div.source__title', { text: 'Unggah dari perangkat' }), U.el('div.source__desc', { text: 'JPG, PNG, WebP, GIF — dari galeri foto atau berkas. Dimensi bebas, rasio dijaga.' })])
    ]);
    const samples = U.el('div.samples', null, [
      U.el('h3.section-title', { html: PW.icons.markup('sparkle'), text: 'Atau langsung mainkan contoh' }),
      U.el('div.samples__hint', { 'aria-hidden': 'true', text: 'Geser ke samping untuk contoh lain →' }),
      U.el('div.samples__row', null, PW.samples.DEFS.map((d) => U.el('button.sample', { type: 'button', title: d.name, onclick: async () => {
        const p = PW.samples.createProject(d.key);
        await PW.store.saveProject(p, E.thumbnail(p, 96));
        PW.app.go('game', { id: p.id });
      } }, [U.el('img', { src: PW.samples.preview(d.key, 4), alt: '' }), U.el('span', null, [U.el('span', { text: d.name }), U.el('em', { text: d.hint })])])))
    ]);
    U.clear(body());
    body().appendChild(U.el('div', null, [
      U.el('h2.wizard__title', { style: { marginBottom: '4px' }, text: 'Dari mana gambar yang mau diwarnai?' }),
      U.el('p.muted.small', { style: { marginBottom: 'var(--s4)' }, text: 'Gambar dipecah jadi petak-petak ber nomor. Semua diproses di perangkat ini.' }),
      U.el('div.sources', null, [upload, ...online]),
      samples
    ]));
  }
  async function pickUpload() {
    let file;
    try { file = await U.pickFile('image/*'); } catch (e) { if (e.canceled) return; UI.toast('Pemilih berkas tidak tersedia.', { kind: 'danger', icon: 'warn' }); return; }
    if (file.size > 60 * 1024 * 1024) { UI.infoBox('warn', 'Berkas terlalu besar', 'Berkas lebih dari 60 MB tidak diproses. Perkecil dulu gambarnya.'); return; }
    try {
      const busy = busyStart('Membuka gambar…');
      const src = await IP.decode(file);
      busy.done();
      setSource({ provider: 'upload', name: U.safeName(file.name, 'Unggahan'), bitmap: src.bitmap, width: src.width, height: src.height, downscaled: src.downscaled, attribution: null });
    } catch (e) {
      UI.infoBox('danger', 'Gambar tidak bisa dibuka', 'Format tidak didukung atau berkas rusak. Coba JPG/PNG/WebP.', [{ label: 'Baik', kind: 'primary' }]);
    }
  }

  // ── Langkah 2: cari ────────────────────────────────────────────────
  function renderSearch() {
    setStep(2);
    const p = W.provider;
    W.search = Object.assign(W.search, { page: 0, items: [], more: false, error: null, signedOut: false, loading: false, via: '' });
    const input = U.el('input.input', { type: 'search', value: W.search.q, placeholder: 'Cari gambar… (mis. kucing pixel art)', 'aria-label': 'Kata kunci' });
    const go = (e) => { e && e.preventDefault(); const q = input.value.trim(); if (!q) return; W.search.q = q; runSearch(0); };
    const form = U.el('form.search__bar', { onsubmit: go }, [input, UI.button('Cari', 'search', 'btn--primary', go)]);
    W.searchEl = U.el('div.results');
    const opts = U.el('div.search__opts', null, [
      U.el('span.badge.badge--accent', { text: p.name }),
      U.el('span', { text: p.id === 'unsplash' ? 'Rate demo 50 permintaan/jam.' : p.id === 'pinterest' ? 'Perlu token API v5: tanpa itu Pinterest tidak memberi hasil. Sertakan "pixel art" atau "coloring page".' : 'Sertakan "pixel art", "icon" atau "clipart" agar pas dipecah ke petak.' }),
      U.el('span.faint', { id: 'search-via' })
    ]);
    const back = UI.button('Ganti sumber', 'back', 'btn--ghost btn--sm', () => renderSources());
    U.clear(body());
    body().appendChild(U.el('div.search', null, [U.el('div.row', { style: { alignItems: 'flex-start' } }, [back, U.el('h2.wizard__title.grow', { text: 'Cari di ' + p.name })]), form, opts, W.searchEl]));
    if (p.id === 'unsplash' && !PW.settings.get().unsplashKey) {
      W.searchEl.appendChild(U.el('div.result--error', null, [U.el('div.alert.alert--warn', null, [U.el('span', { html: PW.icons.markup('key') }), U.el('div.alert__body', null, [U.el('div.alert__title', { text: 'Unsplash perlu access key' }), U.el('div', { text: 'Dapatkan gratis di unsplash.com/developers, lalu tempel di Pengaturan → Layanan online.' }), U.el('div.alert__actions', null, [UI.button('Buka Pengaturan', 'settings', 'btn--secondary btn--sm', (async () => { const ctrl = await PW.settings.open(); const orig = ctrl.close; ctrl.close = (v) => { orig(v); renderSearch(); }; }))])])])]));
      return;
    }
    runSearch(0);
  }
  async function runSearch(page) {
    const S = W.search, p = W.provider;
    S.loading = true; S.error = null;
    if (page === 0) { S.items = []; renderResults(UI.loader('Mencari di ' + p.name + '…', true)); }
    else renderResults(null, true);
    const token = ++W.token;
    try {
      const r = await p.search(S.q, { page });
      if (token !== W.token) return;
      const fresh = r.items.filter((it) => !S.items.some((o) => o.id === it.id));
      S.items = page === 0 ? r.items : S.items.concat(fresh);
      S.more = !!r.more && fresh.length > 0;
      S.via = r.via || '';
    } catch (e) {
      if (token !== W.token) return;
      S.error = P.failMessage(e, p.name);
      S.signedOut = !!e.signedOut;
    }
    S.loading = false;
    renderResults();
  }
  /** Sumber gagal (mis. Pinterest tanpa token) → ulangi pencarian kata yang sama di sumber lain. */
  function searchElsewhere(id) {
    const x = P.get(id); if (!x) return;
    W.provider = x; renderSearch();
  }
  function renderResults(loaderEl, appendLoader) {
    const el = W.searchEl; if (!el) return;
    const S = W.search;
    const via = U.$('#search-via'); if (via) via.textContent = S.via ? '· lewat ' + S.via : '';
    if (loaderEl) { U.clear(el); el.appendChild(loaderEl); return; }
    U.clear(el);
    if (S.error && !S.items.length && !S.signedOut) {
      el.appendChild(U.el('div.result--error', null, [
        U.el('div.alert.alert--danger', null, [U.el('span', { html: PW.icons.markup('warn') }), U.el('div.alert__body', null, [U.el('div.alert__title', { text: 'Pencarian gagal' }), U.el('div', { text: S.error }), U.el('div.alert__actions', null, [UI.button('Coba lagi', 'replay', 'btn--secondary btn--sm', () => runSearch(0)), UI.button('Pengaturan jaringan', 'settings', 'btn--ghost btn--sm', () => PW.settings.open())])])])
      ]));
      return;
    }
    S.items.forEach((it) => el.appendChild(U.el('button.result', { type: 'button', title: it.title + (it.author ? ' — ' + it.author : ''), 'aria-label': 'Pilih ' + it.title, onclick: (e) => pickItem(it, e.currentTarget) }, [
      U.el('img', { src: it.thumb || '', alt: '', loading: 'lazy', onerror: (ev) => { ev.target.style.visibility = 'hidden'; } }),
      U.el('div.result__meta', { text: it.title + (it.author ? ' · ' + it.author : '') })
    ])));
    if (S.items.length && (S.more || S.loading)) el.appendChild(UI.button(appendLoader ? 'Memuat…' : 'Muat lagi', appendLoader ? 'pause' : 'plus', 'result result--more', () => runSearch(S.page + 1)));
    if (!S.items.length && !S.loading) {
      if (S.signedOut) {
        // Pinterest tanpa token: tawarkan jalan lain dengan kata yang sama
        const alt = P.registry.filter((x) => x.id !== 'pinterest' && !x.needsKey);
        el.appendChild(U.el('div.result--error', null, [U.el('div.alert.alert--info', null, [U.el('span', { html: PW.icons.markup('key') }), U.el('div.alert__body', null, [
          U.el('div.alert__title', { text: 'Pinterest perlu token API' }),
          U.el('div', { text: 'Pinterest tidak menampilkan hasil pencarian untuk pengguna yang belum masuk. Isi token API v5 (Pengaturan → Layanan online), atau cari kata yang sama di sumber lain:' }),
          U.el('div.alert__actions', null, [
            ...alt.map((x) => UI.button('Cari di ' + x.name, x.icon, 'btn--secondary btn--sm', () => searchElsewhere(x.id))),
            UI.button('Buka Pengaturan', 'settings', 'btn--ghost btn--sm', async () => { const ctrl = await PW.settings.open(); const orig = ctrl.close; ctrl.close = (v) => { orig(v); renderSearch(); }; }),
            UI.button('Buka Pinterest di browser', 'external', 'btn--ghost btn--sm', () => PW.bridge.openExternal('https://www.pinterest.com/search/pins/?q=' + encodeURIComponent(W.search.q)))
          ])
        ])])]));
        return;
      }
      el.appendChild(U.el('div.result--error', null, [U.el('div.alert', null, [U.el('span', { html: PW.icons.markup('search') }), U.el('div.alert__body', null, [U.el('div.alert__title', { text: 'Tidak ada hasil untuk "' + W.search.q + '"' }), U.el('div', { text: 'Coba kata kunci lain, misalnya "kucing", "bunga", "rumah", atau tambahkan "pixel art".' })])])]));
    }
  }
  async function pickItem(it, el) {
    if (W.loadingItemId) return;
    const p = W.provider;
    W.loadingItemId = it.id;
    el.classList.add('is-loading');
    const busy = busyStart('Mengambil gambar…');
    try {
      const r = await p.load(it);
      if (!PW.bridge.isNative() && /proxy/.test(r.via || '')) UI.toast('Gambar diambil lewat proxy (' + r.via + ').', { icon: 'network', timeout: 4000 });
      const src = await IP.decode(r.blob);
      setSource({ provider: p.id, name: U.safeName(it.title, p.name), bitmap: src.bitmap, width: src.width, height: src.height, downscaled: src.downscaled, attribution: { title: it.title, author: it.author, license: it.license, pageUrl: it.pageUrl, via: r.via } });
    } catch (e) {
      const msg = P.failMessage(e, p.name);
      UI.infoBox('danger', 'Gambar tidak bisa dimuat', U.escapeHtml(msg) + (PW.bridge.platform() === 'web' ? '<br>Di web, sebagian layanan memerlukan proxy CORS. Isi proxy kustom di Pengaturan → Layanan online, atau gunakan aplikasi Android/Windows yang memakai koneksi asli.' : ''), [{ label: 'Coba lagi', kind: 'secondary', onClick: (c) => { c(null); pickItem(it, el); } }, { label: 'Baik', kind: 'primary' }]);
    } finally { busy.done(); el.classList.remove('is-loading'); W.loadingItemId = null; }
  }

  // ── Pemuat global ──────────────────────────────────────────────────
  function busyStart(label) {
    W.busy++;
    const bar = document.getElementById('wizard-busy');
    if (bar) { bar.hidden = false; bar.querySelector('span').textContent = label; }
    return { done: () => { W.busy = Math.max(0, W.busy - 1); if (!W.busy && bar) bar.hidden = true; } };
  }

  // ── Langkah 3: konfigurasi ──────────────────────────────────────────
  function setSource(src) {
    W.source = src;
    W.session = IP.session(src);
    W.result = null; W.cfg.perm = null;
    if (!src) return renderSources();
    W.cfg.name = src.name;
    // ukuran bawaan: jaga petak tetap wajar untuk gambar besar
    const px = src.width * src.height;
    W.cfg.preset = px > 2e6 ? 128 : 64;
    renderConfig();
  }
  function cfgSize() {
    const c = W.cfg;
    const g = IP.gridSize(c.sizeMode, c.sizeMode === 'preset' ? c.preset : c.sizeMode === 'ratio' ? c.ratio : [c.cols, c.rows], W.source.width, W.source.height);
    return g;
  }
  function renderConfig() {
    setStep(3);
    const c = W.cfg, src = W.source;
    const canvas = U.el('canvas.preview-canvas');
    const cap = U.el('div.preview__caption');
    const pal = U.el('div.paletteview');
    const busyOverlay = U.el('div.preview__busy', { hidden: true }, [UI.loader('Menyiapkan…')]);
    const preview = U.el('div.preview', null, [
      U.el('div.preview__wrap', null, [canvas, busyOverlay]),
      cap, pal
    ]);

    // ukuran kanvas
    const gridInfo = U.el('span.control__val');
    const presets = U.el('div.seg.seg--tight', null, IP.PRESETS.map((n) => U.el('button.seg__opt', { type: 'button', role: 'radio', 'aria-checked': String(c.sizeMode === 'preset' && c.preset === n), text: n + '×' + n, onclick: () => { c.sizeMode = 'preset'; c.preset = n; refreshSize(); schedule(); } })));
    const ratios = U.el('div.seg', null, IP.RATIOS.map((n) => U.el('button.seg__opt', { type: 'button', role: 'radio', 'aria-checked': String(c.sizeMode === 'ratio' && c.ratio === n), text: '1:' + n.toLocaleString('id-ID'), title: '1 petak mewakili ' + n.toLocaleString('id-ID') + ' piksel gambar sumber', onclick: () => { c.sizeMode = 'ratio'; c.ratio = n; refreshSize(); schedule(); } })));
    const numIn = (key, label) => { const i = U.el('input.input.input--num', { type: 'number', min: 1, max: E.MAX_SIDE, value: c[key], 'aria-label': label, inputmode: 'numeric' }); U.on(i, 'input', () => { c[key] = U.clamp(Math.round(+i.value || 1), 1, E.MAX_SIDE); c.sizeMode = 'custom'; refreshSize(); schedule(); }); return i; };
    const custom = U.el('div.row', null, [numIn('cols', 'Kolom'), U.el('span.bold', { text: '×' }), numIn('rows', 'Baris')]);
    const sizePanes = { preset: presets, ratio: ratios, custom };
    const sizePane = U.el('div', null, [presets]);
    const modeSeg = U.el('div.seg', { role: 'radiogroup', 'aria-label': 'Cara menentukan ukuran' }, [['preset', 'Ukuran tetap'], ['ratio', 'Rasio 1:N'], ['custom', 'Bebas']].map(([v, l]) => U.el('button.seg__opt', { type: 'button', role: 'radio', 'aria-checked': String(c.sizeMode === v), text: l, onclick: () => { c.sizeMode = v; refreshSize(); schedule(); } })));
    function refreshSize() {
      modeSeg.querySelectorAll('.seg__opt').forEach((b) => b.setAttribute('aria-checked', String(b.textContent === ({ preset: 'Ukuran tetap', ratio: 'Rasio 1:N', custom: 'Bebas' })[c.sizeMode])));
      U.clear(sizePane); sizePane.appendChild(sizePanes[c.sizeMode]);
      presets.querySelectorAll('.seg__opt').forEach((b) => b.setAttribute('aria-checked', String(b.textContent === c.preset + '×' + c.preset)));
      ratios.querySelectorAll('.seg__opt').forEach((b) => b.setAttribute('aria-checked', String(+b.textContent.replace('1:', '').replace(/\./g, '') === c.ratio)));
      custom.querySelectorAll('input').forEach((i) => { if (document.activeElement !== i) i.value = c[i.getAttribute('aria-label') === 'Kolom' ? 'cols' : 'rows']; });
      const g = cfgSize();
      gridInfo.textContent = g.cols + '×' + g.rows + ' petak (' + fmt(g.cols * g.rows) + ')';
    }
    const sizeCtl = U.el('div.control', null, [
      U.el('div.control__head', null, [U.el('span.control__title', { text: 'Ukuran kanvas' }), gridInfo]),
      modeSeg, sizePane,
      U.el('div.field__help', { text: 'Ukuran tetap menjaga rasio gambar (sisi terpanjang). Rasio 1:N: satu petak mewakili N piksel gambar sumber; 1:1 berarti tiap piksel gambar diwarnai sendiri (dibatasi ' + fmt(E.MAX_CELLS) + ' petak).' })
    ]);

    // jumlah warna: langkah tak-linier 4 … 512 (halus di bawah, lebar di atas)
    const COLOR_STEPS = [4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 448, 512];
    const stepsFor = () => COLOR_STEPS.filter((v) => v <= maxColors());
    const maxColors = () => (c.paletteSource === 'classic' ? IP.CLASSIC.length : IP.MAX_COLORS);
    const colorsVal = U.el('span.range-val', { text: c.colors + ' warna' });
    const colorsRange = U.el('input.range', { type: 'range', min: 0, max: COLOR_STEPS.length - 1, step: 1, value: 0, 'aria-label': 'Jumlah warna' });
    const nearestStep = (v) => { let bi = 0, bd = Infinity; stepsFor().forEach((st, i) => { const d = Math.abs(Math.log(st / v)); if (d < bd) { bd = d; bi = i; } }); return bi; };
    const syncColors = () => {
      const st = stepsFor(); colorsRange.max = st.length - 1;
      const i = U.clamp(nearestStep(c.colors), 0, st.length - 1); colorsRange.value = i; c.colors = st[i];
      colorsVal.textContent = c.colors + ' warna'; colorsRange.setAttribute('aria-valuetext', c.colors + ' warna');
    };
    U.on(colorsRange, 'input', () => { c.colors = stepsFor()[+colorsRange.value]; colorsVal.textContent = c.colors + ' warna'; colorsRange.setAttribute('aria-valuetext', c.colors + ' warna'); c.perm = null; schedule(); });
    const colorsCtl = U.el('div.control', null, [U.el('div.control__head', null, [U.el('span.control__title', { text: 'Jumlah warna' }), colorsVal]), U.el('div.range-row', null, [colorsRange, colorsVal]), U.el('div.field__help', { text: 'Lebih banyak warna = lebih detail, lebih lama diwarnai. Bisa sampai 512 warna bila gambarnya kaya — warna yang tak terpakai dibuang otomatis.' })]);

    // sumber palet
    const palSeg = U.el('div.seg', { role: 'radiogroup', 'aria-label': 'Palet' }, [['image', 'Dari gambar'], ['gray', 'Hitam-putih'], ['classic', 'Piksel klasik']].map(([v, l]) => U.el('button.seg__opt', { type: 'button', role: 'radio', 'aria-checked': String(c.paletteSource === v), text: l, onclick: () => { c.paletteSource = v; palSeg.querySelectorAll('.seg__opt').forEach((b) => b.setAttribute('aria-checked', String(b.textContent === l))); if (c.colors > maxColors()) c.colors = maxColors(); syncColors(); c.perm = null; schedule(); } })));
    const palCtl = U.el('div.control', null, [U.el('div.control__head', null, [U.el('span.control__title', { text: 'Palet warna' })]), palSeg]);

    // urutan nomor
    const from = U.el('input.colorpick', { type: 'color', value: c.axisFrom, 'aria-label': 'Warna untuk nomor 1' });
    const to = U.el('input.colorpick', { type: 'color', value: c.axisTo, 'aria-label': 'Warna untuk nomor terakhir' });
    // preset sumbu warna: tombol sungguhan (bertepi, berbayang, dengan contoh gradasi & keadaan aktif)
    const AXES = [['Putih→hitam', '#ffffff', '#000000'], ['Hijau→pink', '#3fae6a', '#ff5fa2'], ['Biru→merah', '#2a6fdb', '#e8552f']];
    const presetBtns = AXES.map(([l, f, t]) => {
      const b = U.el('button.btn.btn--sm.axis-preset', { type: 'button', 'aria-pressed': 'false', title: 'Nomor 1 = ' + l.split('→')[0].toLowerCase() + ', nomor terakhir = ' + l.split('→')[1].toLowerCase() }, [U.el('span.axis-preset__sw', { 'aria-hidden': 'true' }), U.el('span.btn__label', { text: l })]);
      b.style.setProperty('--a', f); b.style.setProperty('--b', t);
      U.on(b, 'click', () => { from.value = f; to.value = t; c.axisFrom = f; c.axisTo = t; refreshPresets(); schedule(); });
      return b;
    });
    const refreshPresets = () => presetBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(c.axisFrom.toLowerCase() === AXES[i][1] && c.axisTo.toLowerCase() === AXES[i][2])));
    U.on(from, 'input', () => { c.axisFrom = from.value; refreshPresets(); schedule(); });
    U.on(to, 'input', () => { c.axisTo = to.value; refreshPresets(); schedule(); });
    const axis = U.el('div.axis', null, [U.el('span', { text: 'Nomor 1' }), from, U.el('span.axis__arrow', { text: '→' }), to, U.el('span', { text: 'nomor terakhir' }), U.el('div.axis__presets', { role: 'group', 'aria-label': 'Preset sumbu warna' }, presetBtns)]);
    const reshuffle = UI.button('Acak ulang', 'swap', 'btn--secondary btn--sm', () => { c.seed = Math.floor(Math.random() * 1e9); c.perm = null; schedule(); });
    const manualHint = U.el('div.field__help', { text: 'Klik dua warna pada deretan di atas untuk bertukar posisi.' });
    const extra = U.el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
    const orderLabels = { light: 'Terang→gelap', dark: 'Gelap→terang', shuffle: 'Acak', axis: 'Sumbu warna', manual: 'Manual' };
    const orderSeg = U.el('div.seg', { role: 'radiogroup', 'aria-label': 'Urutan nomor warna' }, [['light', 'Terang→gelap'], ['dark', 'Gelap→terang'], ['shuffle', 'Acak'], ['axis', 'Sumbu warna'], ['manual', 'Manual']].map(([v, l]) => U.el('button.seg__opt', { type: 'button', role: 'radio', 'aria-checked': String(c.order === v), text: l, onclick: () => { c.order = v; c.perm = null; refreshOrder(); schedule(); } })));
    function refreshOrder() {
      orderSeg.querySelectorAll('.seg__opt').forEach((b) => b.setAttribute('aria-checked', String(b.textContent === orderLabels[c.order])));
      U.clear(extra);
      if (c.order === 'axis') { extra.appendChild(axis); refreshPresets(); }
      if (c.order === 'shuffle') extra.appendChild(U.el('div.row', null, [reshuffle, U.el('span.field__help', { text: 'Nomor warna tidak berurutan: nomor 1 bisa saja hijau muda, nomor 2 hitam pekat.' })]));
      if (c.order === 'manual') extra.appendChild(manualHint);
      if (c.order === 'light' || c.order === 'dark') extra.appendChild(U.el('div.field__help', { text: c.order === 'light' ? 'Nomor 1 = paling terang/putih, nomor terakhir = paling gelap.' : 'Nomor 1 = paling gelap, nomor terakhir = paling terang.' }));
    }
    const orderCtl = U.el('div.control', null, [U.el('div.control__head', null, [U.el('span.control__title', { text: 'Urutan nomor warna' }), U.el('span.control__val', { text: 'nomor terkecil → terbesar' })]), orderSeg, extra]);

    // nama
    const nameIn = U.el('input.input', { type: 'text', value: c.name || src.name, maxlength: 60, placeholder: 'Nama karya', 'aria-label': 'Nama karya' });
    U.on(nameIn, 'input', () => { c.name = nameIn.value; });
    const nameCtl = U.el('div.control', null, [U.el('div.control__head', null, [U.el('span.control__title', { text: 'Nama karya' })]), nameIn]);

    const summary = U.el('div.config__summary');
    const start = UI.button('Mulai mewarnai', 'brush', 'btn--primary btn--lg', startProject);
    const change = UI.button('Ganti gambar', 'image', 'btn--ghost btn--sm', () => { W.provider ? renderSearch() : renderSources(); });
    const foot = U.el('div.config__foot', null, [U.el('div.grow', null, [summary]), U.el('div.row', null, [change, start])]);
    const controls = U.el('div.config__controls', null, [sizeCtl, colorsCtl, palCtl, orderCtl, nameCtl, foot]);
    const srcLine = U.el('p.small.faint', { style: { margin: '4px 0 12px' } });
    const a = src.attribution;
    srcLine.innerHTML = 'Sumber: <strong>' + (src.provider === 'upload' ? 'perangkat' : (P.get(src.provider) || {}).name) + '</strong> · ' + src.width + '×' + src.height + (src.downscaled ? ' (diperkecil ke ' + E.MAX_SIDE + 'px sisi terpanjang)' : '') + (a ? ' · ' + U.escapeHtml(a.title) + (a.author ? ' · ' + U.escapeHtml(a.author) : '') + (a.license ? ' · ' + U.escapeHtml(a.license) : '') : '');
    if (a && a.pageUrl) { const l = U.el('a', { href: a.pageUrl, text: 'Lihat sumber' }); U.on(l, 'click', (e) => { e.preventDefault(); PW.bridge.openExternal(a.pageUrl); }); srcLine.appendChild(document.createTextNode(' · ')); srcLine.appendChild(l); }
    U.clear(body());
    body().appendChild(U.el('div.config', null, [preview, U.el('div', null, [srcLine, controls])]));
    refreshSize(); refreshOrder(); syncColors();
    schedule(0);
    requestAnimationFrame(() => fitPreview(canvas, W.result));
    const ro = new ResizeObserver(() => fitPreview(canvas, W.result)); ro.observe(preview);
    W._ro = () => ro.disconnect();

    // tukar posisi warna (mode manual)
    let pickedChip = null;
    U.on(pal, 'click', (e) => {
      const chip = e.target.closest('.paletteview__chip'); if (!chip || c.order !== 'manual' || !W.result) return;
      const i = +chip.dataset.i;
      if (pickedChip == null) { pickedChip = i; chip.classList.add('is-picked'); return; }
      if (pickedChip === i) { pickedChip = null; chip.classList.remove('is-picked'); return; }
      swapColors(pickedChip, i); pickedChip = null;
    });
  }
  function swapColors(i, j) {
    const r = W.result; if (!r) return;
    const perm = r.palette.map((_, k) => k);
    perm[i] = j; perm[j] = i;
    const pal = perm.map((k) => r.palette[k]);
    const t = IP.reindex(r.targets, perm);
    Object.assign(r, { palette: pal, targets: t });
    const c = W.cfg;
    c.perm = c.perm ? perm.map((k) => c.perm[k]) : perm; // gabungkan dengan pertukaran sebelumnya
    renderResult(W.result);
  }
  function fitPreview(canvas, r) {
    if (!r || !canvas) return;
    const wrap = canvas.parentElement; if (!wrap || !wrap.clientWidth) return;
    const maxW = wrap.clientWidth - 4, maxH = wrap.clientHeight - 4;
    const s = Math.min(maxW / r.cols, maxH / r.rows);
    canvas.width = Math.max(1, Math.round(r.cols * s * U.dpr())); canvas.height = Math.max(1, Math.round(r.rows * s * U.dpr()));
    canvas.style.width = Math.round(r.cols * s) + 'px'; canvas.style.height = Math.round(r.rows * s) + 'px';
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const tmp = E.renderCanvas({ cols: r.cols, rows: r.rows, palette: r.palette, targets: r.targets, cells: new Uint16Array(0), order: new Uint32Array(0) }, { target: true });
    ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height);
  }
  function renderResult(r) {
    const canvas = U.$('.preview-canvas'), pal = U.$('.paletteview'), cap = U.$('.preview__caption'), sum = U.$('.config__summary'), busy = U.$('.preview__busy');
    if (!canvas) return;
    if (busy) busy.hidden = true;
    pal.classList.toggle('paletteview--many', r.palette.length > 32);
    U.clear(pal);
    r.palette.forEach((hex, i) => pal.appendChild(U.el('button.paletteview__chip', { type: 'button', dataset: { i }, title: 'Nomor ' + (i + 1) + ' · ' + hex, tabindex: '-1' }, [U.el('span.paletteview__swatch', { style: { background: hex } }), U.el('span', { text: i + 1 })])));
    cap.innerHTML = '<strong>' + r.cols + '×' + r.rows + '</strong> · ' + fmt(r.stats.cells) + ' petak · <strong>' + r.palette.length + ' warna</strong>' + (r.stats.transparent ? ' · ' + fmt(r.stats.transparent) + ' petak transparan dilewati' : '');
    let s = fmt(r.cols * r.rows - r.stats.transparent) + ' petak untuk diwarnai dengan ' + r.palette.length + ' nomor warna.';
    if (r.stats.note) s += ' <strong>Catatan:</strong> ' + U.escapeHtml(r.stats.note);
    sum.innerHTML = s;
    fitPreview(canvas, r);
  }
  const schedule = U.debounce(() => compute(), 220);
  async function compute() {
    if (!W.session || PW.app.current() !== 'wizard' || W.step !== 3) return;
    const token = ++W.token;
    const busy = U.$('.preview__busy'); if (busy) busy.hidden = false;
    const lbl = busy && busy.querySelector('div:last-child');
    try {
      const c = W.cfg;
      const base = await W.session.compute(c, (label, p) => { if (lbl && token === W.token) lbl.textContent = label + (p ? ' ' + Math.round(p * 100) + '%' : ''); });
      if (token !== W.token || !W.session) return;
      // urutan manual diterapkan di atas hasil terang→gelap
      if (c.order === 'manual' && Array.isArray(c.perm) && c.perm.length === base.palette.length) {
        base.palette = c.perm.map((k) => base.palette[k]);
        base.targets = IP.reindex(base.targets, c.perm);
      }
      W.result = base;
      renderResult(base);
    } catch (e) {
      console.error(e);
      if (token === W.token) { if (busy) busy.hidden = true; UI.infoBox('danger', 'Gagal memproses gambar', U.escapeHtml(String(e.message || e)), [{ label: 'Baik', kind: 'primary' }]); }
    }
  }
  async function startProject() {
    const r = W.result, c = W.cfg, src = W.source;
    if (!r) { UI.toast('Masih menyiapkan kanvas…', { icon: 'clock' }); return; }
    const p = E.create({ cols: r.cols, rows: r.rows, palette: r.palette, targets: r.targets, name: U.safeName(c.name, src.name) });
    p.source = { provider: src.provider, attribution: src.attribution || null, width: src.width, height: src.height, orderMode: c.order, colors: r.palette.length, paletteSource: c.paletteSource };
    p.sourcePreview = makePreview(src);
    try { await PW.store.saveProject(p, E.thumbnail(p, 96)); }
    catch (e) { UI.infoBox('danger', 'Gagal menyimpan karya', 'Penyimpanan mungkin penuh. Hapus karya lama atau ekspor lalu hapus.', [{ label: 'Baik', kind: 'primary' }]); return; }
    if (W._ro) { W._ro(); W._ro = null; }
    W.session && W.session.dispose(); W.session = null;
    if (src.bitmap && src.bitmap.close) { try { src.bitmap.close(); } catch (e) { /* abaikan */ } }
    PW.app.go('game', { id: p.id, fresh: true });
  }
  function makePreview(src) {
    try {
      const max = 256, f = Math.min(1, max / Math.max(src.width, src.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * f)); c.height = Math.max(1, Math.round(src.height * f));
      const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src.bitmap, 0, 0, c.width, c.height);
      const type = 'image/webp'; const d = c.toDataURL(type, 0.78);
      return d.startsWith('data:image/webp') ? d : c.toDataURL('image/jpeg', 0.78);
    } catch (e) { return null; }
  }

  PW.screens.wizard = {
    /** Hook QA */
    cfg: () => Object.assign({}, W.cfg),
    result: () => (W.result ? { cols: W.result.cols, rows: W.result.rows, palette: W.result.palette.slice(), targets: Array.from(W.result.targets.slice(0, 4000)), stats: W.result.stats } : null),
    init() {
      U.on(document.getElementById('wizard-back'), 'click', () => { if (!PW.screens.wizard.back()) PW.app.go('menu'); });
      const busy = U.el('div.wizard__busy', { id: 'wizard-busy', hidden: true }, [U.el('div.loader', null, [U.el('span'), U.el('span'), U.el('span'), U.el('span')]), U.el('span', { text: 'Memuat…' })]);
      document.getElementById('wizard-body').before(busy);
    },
    async enter(params) {
      const step = params && params.step === 1 ? 1 : W.step;
      if (step === 2 && W.provider && !W.source) renderSearch(); else if (step === 3 && W.source) renderConfig(); else renderSources();
    },
    leave() { W.token++; if (W._ro) { W._ro(); W._ro = null; } },
    /** Kembali satu langkah: konfigurasi → pencarian/sumber → (false = ke menu). */
    back() {
      if (UI.modalCount()) { const t = UI.topModal(); if (t) t.close(null); return true; }
      if (W.step === 3) { if (W._ro) { W._ro(); W._ro = null; } W.token++; if (W.provider) renderSearch(); else renderSources(); return true; }
      if (W.step === 2) { W.token++; renderSources(); return true; }
      return false;
    }
  };
})();
