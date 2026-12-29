/* =====================================================================
   PixelWarna — settings.js
   Nilai pengaturan (tersimpan di IndexedDB) + layar Pengaturan.
   Perubahan langsung disimpan; efek sampingnya (tema, suara) langsung diterapkan.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, UI = PW.UI;

  const DEFAULTS = {
    theme: 'system', vibration: true, sound: true, volume: 0.5,
    autoNextColor: true, dimOthers: true, showGrid: true, showNumbers: true, hints: false, hideDone: true,
    timelapseSpeed: 1,
    unsplashKey: '', openverseKey: '', pinterestToken: '', customProxy: '', useBuiltinProxies: true,
    tipsSeen: false
  };
  const listeners = new Set();
  const S = (PW.settings = {
    values: Object.assign({}, DEFAULTS),
    async load() {
      const v = await PW.store.getSettings();
      S.values = Object.assign({}, DEFAULTS, v || {});
      S.applyAll();
      return S.values;
    },
    get() { return S.values; },
    set(patch, silent) {
      Object.assign(S.values, patch);
      const rec = {}; for (const k in S.values) if (k !== 'tipsSeen') rec[k] = S.values[k];
      PW.store.setSettings(rec).catch(() => {});
      S.applyAll();
      if (!silent) listeners.forEach((fn) => { try { fn(patch); } catch (e) { console.error(e); } });
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    applyAll() {
      const v = S.values;
      PW.theme.set(v.theme, false);
      PW.audio.setEnabled(v.sound);
      PW.audio.setVolume(v.volume);
    }
  });

  // ── Pembangun baris ──────────────────────────────────────────────────
  function group(title) { const el = U.el('div.set-group', null, [U.el('h3.set-group__title', { text: title })]); return el; }
  function row(title, desc, control) {
    return U.el('div.set-row', null, [U.el('div.set-row__text', null, [U.el('div.set-row__title', { text: title }), desc ? U.el('div.set-row__desc', { text: desc }) : null]), control]);
  }
  function switchRow(key, title, desc, onChange) {
    const input = U.el('input', { type: 'checkbox' });
    const checked = !!S.values[key];
    input.checked = checked;
    const sw = U.el('label.check.check--switch', null, [input, U.el('span.check__box'), U.el('span.sr-only', { text: title })]);
    U.on(input, 'change', () => { S.set({ [key]: input.checked }); if (onChange) onChange(input.checked); });
    const r = row(title, desc, sw);
    U.on(r, 'click', (e) => { if (e.target.closest('.check')) return; input.checked = !input.checked; input.dispatchEvent(new Event('change')); });   // seluruh baris bisa disentuh
    return r;
  }
  function segRow(key, title, desc, options) {
    const seg = U.el('div.seg', { role: 'radiogroup', 'aria-label': title });
    options.forEach((o) => {
      const b = U.el('button.seg__opt', { type: 'button', role: 'radio', 'aria-checked': String(S.values[key] === o.value), text: o.label });
      U.on(b, 'click', () => { S.set({ [key]: o.value }); seg.querySelectorAll('.seg__opt').forEach((x) => x.setAttribute('aria-checked', String(x === b))); });
      seg.appendChild(b);
    });
    return row(title, desc, seg);
  }
  function rangeRow(key, title, desc, min, max, step, fmt) {
    const val = U.el('span.range-val');
    const r = U.el('input.range', { type: 'range', min, max, step, 'aria-label': title });
    r.value = S.values[key];
    val.textContent = fmt(+r.value);
    U.on(r, 'input', () => { val.textContent = fmt(+r.value); S.set({ [key]: +r.value }); });
    return row(title, desc, U.el('div.range-row', null, [r, val]));
  }

  // ── Layar pengaturan ─────────────────────────────────────────────────
  async function open() {
    const body = U.el('div.settings');
    const plat = PW.bridge.platform();

    // 1) Tampilan
    const g1 = group('Tampilan');
    g1.appendChild(segRow('theme', 'Tema', 'Warna antarmuka aplikasi', [{ value: 'light', label: 'Terang' }, { value: 'dark', label: 'Gelap' }, { value: 'system', label: 'Sistem' }]));
    g1.appendChild(switchRow('showGrid', 'Garis grid', 'Garis tipis pemisah antar petak'));
    g1.appendChild(switchRow('showNumbers', 'Angka di petak', 'Sembunyikan bila petak terlalu kecil di layar'));
    g1.appendChild(switchRow('hints', 'Petunjuk warna', 'Rintisan warna samar pada petak kosong'));
    g1.appendChild(switchRow('dimOthers', 'Redupkan petak lain', 'Saat memilih warna, petak lain diredupkan agar nomor yang dicari menonjol'));
    body.appendChild(g1);

    // 2) Kontrol & umpan balik
    const g2 = group('Kontrol & umpan balik');
    const vib = switchRow('vibration', 'Getar saat salah warna', plat === 'android' ? 'Getaran singkat saat petak tidak cocok' : plat === 'windows' ? 'Di desktop muncul peringatan kecil, getaran tidak tersedia' : 'Perangkat yang mendukung akan bergetar');
    if (plat !== 'android') vib.querySelector('input').disabled = true;
    g2.appendChild(vib);
    g2.appendChild(switchRow('sound', 'Efek suara', 'Bunyi kecil saat mewarnai, salah, dan selesai'));
    g2.appendChild(rangeRow('volume', 'Volume', null, 0, 1, 0.05, (v) => Math.round(v * 100) + '%'));
    g2.appendChild(switchRow('autoNextColor', 'Pindah warna otomatis', 'Saat satu warna selesai, langsung pilih warna berikutnya'));
    g2.appendChild(switchRow('hideDone', 'Sembunyikan warna selesai', 'Palet hanya menampilkan warna yang belum tuntas'));
    body.appendChild(g2);

    // 3) Timelapse
    const g3 = group('Timelapse');
    g3.appendChild(rangeRow('timelapseSpeed', 'Kecepatan awal', 'Bisa diubah kapan saja di jendela timelapse', 0.25, 32, 0.25, (v) => (v >= 10 ? Math.round(v) : v) + '×'));
    body.appendChild(g3);

    // 4) Layanan online
    const g4 = group('Layanan online');
    const keyRow = (key, title, desc, type, link) => {
      const input = U.el('input.input.input--mono', { type: type || 'text', value: S.values[key] || '', placeholder: type === 'password' ? '••••••••' : '', autocomplete: 'off', spellcheck: 'false', 'aria-label': title });
      const deb = U.debounce(() => S.set({ [key]: input.value.trim() }, true), 300);
      U.on(input, 'input', deb);
      const f = U.el('div.field', null, [U.el('label.field__label', { text: title }), input, U.el('div.field__help', { html: desc + (link ? ' <a href="' + link.href + '" target="_blank" rel="noopener">' + link.label + '</a>' : '') })]);
      f.querySelector('a') && U.on(f.querySelector('a'), 'click', (e) => { e.preventDefault(); PW.bridge.openExternal(link.href); });
      return f;
    };
    g4.appendChild(U.el('div.set-keys', null, [
      keyRow('unsplashKey', 'Access key Unsplash', 'Tanpa kunci ini Unsplash tidak bisa dicari. Gratis: daftar sebagai aplikasi di unsplash.com/developers, lalu salin Access Key.', 'password', { href: 'https://unsplash.com/developers', label: 'Dapatkan kunci' }),
      keyRow('openverseKey', 'Token Openverse (opsional)', 'Tanpa token: 100 permintaan/hari. Dengan token gratis jauh lebih banyak.', 'password', { href: 'https://openverse.org/account/register', label: 'Daftar' }),
      keyRow('pinterestToken', 'Token Pinterest (opsional)', 'Tanpa token, Pinterest memakai pencarian publik. Token API v5 diperoleh dari developers.pinterest.com.', 'password', { href: 'https://developers.pinterest.com/', label: 'Info' })
    ]));
    g4.appendChild(U.el('div.set-keys', null, [keyRow('customProxy', 'Proxy kustom', 'Template URL, contoh: https://proxy saya/?url={url}. Dipakai bila koneksi langsung diblokir. Kosongkan bila tidak perlu.', 'text', { href: 'https://github.com/lpvontop1/pixel-warna/tree/main/proxy', label: 'Pasang proxy sendiri' })]));
    g4.appendChild(switchRow('useBuiltinProxies', 'Gunakan proxy bawaan', 'Cadangan terakhir bila koneksi langsung dan koneksi asli gagal'));
    const status = U.el('div.status-list');
    const testBtn = UI.button('Uji koneksi', 'network', 'btn--secondary btn--sm');
    const native = PW.bridge.platform() === 'web' ? 'web (fetch langsung)' : PW.bridge.platform() + ' (koneksi asli tanpa CORS)';
    const testRow = U.el('div.set-row.set-row--stack', null, [U.el('div.set-row__text', null, [U.el('div.set-row__title', { text: 'Status layanan' }), U.el('div.set-row__desc', { text: 'Host: ' + native })]), U.el('div.row', null, [testBtn, U.el('span.small.faint', { id: 'settings-test-note' })]), status]);
    g4.appendChild(testRow);
    U.on(testBtn, 'click', async () => {
      U.clear(status); testBtn.disabled = true;
      const l = UI.loader('Menguji 4 layanan…'); status.appendChild(l);
      const rows = await PW.providers.diagnose();
      l.remove(); testBtn.disabled = false;
      rows.forEach((r) => {
        const cls = r.ok ? 'status-row--ok' : r.state ? '' : 'status-row--fail';
        status.appendChild(U.el('div.status-row.' + cls, null, [U.el('span', { text: r.name }), r.ok ? U.el('span.badge.badge--ok', { text: 'OK · ' + r.ms + ' ms' }) : U.el('span.badge.badge--' + (r.state === 'key' ? 'warn' : 'danger'), { text: r.state === 'key' ? 'perlu kunci' : 'gagal' }), U.el('span.small.faint', { text: r.note })]));
      });
      U.$('#settings-test-note') && (U.$('#settings-test-note').textContent = 'diuji ' + new Date().toLocaleTimeString('id-ID'));
    });
    body.appendChild(g4);

    // 5) Data
    const g5 = group('Data');
    const est = await PW.store.storageEstimate();
    const sum = await PW.store.listSummaries();
    g5.appendChild(U.el('div.set-row', null, [
      U.el('div.set-row__text', null, [U.el('div.set-row__title', { text: 'Penyimpanan internal' }), U.el('div.set-row__desc', { text: sum.length + ' karya · ' + (est ? 'terpakai ' + U.formatBytes(est.usage) + ' dari ' + U.formatBytes(est.quota) : 'tersimpan di perangkat ini') })]),
      U.el('div.row', null, [UI.button('Ekspor', 'export', 'btn--secondary btn--sm', () => PW.screens.gallery.exportAll()), UI.button('Impor', 'import', 'btn--secondary btn--sm', () => PW.screens.gallery.importFile())])
    ]));
    g5.appendChild(U.el('div.set-row', null, [
      U.el('div.set-row__text', null, [U.el('div.set-row__title', { text: 'Hapus semua data' }), U.el('div.set-row__desc', { text: 'Semua karya dan pengaturan dihapus dari perangkat ini. Ekspor dulu bila perlu.' })]),
      UI.button('Hapus…', 'trash', 'btn--danger btn--sm', async () => {
        if (await UI.confirm({ title: 'Hapus semua data?', message: 'Semua karya, kemajuan, dan pengaturan akan hilang dan tidak bisa dikembalikan.', okLabel: 'Ya, hapus semua', danger: true })) {
          await PW.store.clearProjects(); PW.store.setSettings({}); S.set(Object.assign({}, DEFAULTS), true);
          UI.toast('Semua data dihapus.', { kind: 'ok', icon: 'trash' }); UI.closeMenu(); UI.topModal() && UI.topModal().close();
          PW.app.go('menu');
        }
      })
    ]));
    g5.appendChild(U.el('div.set-row', null, [U.el('div.set-row__text', null, [U.el('div.set-row__title', { text: 'Tentang' }), U.el('div.set-row__desc', { id: 'settings-about', text: '' })])]));
    body.appendChild(g5);
    PW.bridge.info().then((i) => { const a = U.$('#settings-about'); if (a) a.textContent = 'PixelWarna ' + (i.version || '1.0.0') + ' · host ' + i.platform + (i.build ? ' · build ' + i.build : '') + ' · dibuat oleh zdn_gg'; });

    return UI.modal({ title: 'Pengaturan', wide: true, body, actions: [{ label: 'Selesai', kind: 'primary' }] });
  }
  S.open = open;
})();
