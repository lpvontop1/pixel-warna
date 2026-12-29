/* =====================================================================
   PixelWarna — gallery.js (galeri karya) + helper simpan berkas via bridge
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine, UI = PW.UI;

  // ── Helper I/O ───────────────────────────────────────────────────────
  const io = (PW.io = {
    /** Simpan bytes ke penyimpanan device. mengembalikan {ok, method, path?, canceled?} */
    async save(bytes, name, mime) {
      const res = await PW.bridge.saveFile({ name, mime, bytes: U.bytesToBase64(bytes) });
      if (res && res.ok) UI.toast('Tersimpan' + (res.path ? ': ' + res.path.split(/[\\/]/).pop() : ' sebagai ' + name) + '.', { kind: 'ok', icon: 'save', timeout: 4000 });
      else if (res && res.canceled) UI.toast('Dibatalkan.', { icon: 'x' });
      else UI.toast((res && res.error) || 'Gagal menyimpan berkas.', { kind: 'danger', icon: 'warn', timeout: 5000 });
      return res;
    },
    canvasBlob(canvas) { return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png')); },
    /** PNG hasil karya: skala dipilih agar gambar tajam namun tidak terlalu besar. */
    async renderPng(p, opts) {
      opts = opts || {};
      const target = opts.size || 1024;
      let scale = Math.max(1, Math.floor(target / Math.max(p.cols, p.rows)));
      const canvas = E.renderCanvas(p, { scale, blank: opts.blank, background: opts.background });
      return { blob: await io.canvasBlob(canvas), width: canvas.width, height: canvas.height, scale };
    },
    pngName(p) { return U.safeName(p.name) + '.png'; }
  });

  // ── Galeri ───────────────────────────────────────────────────────────
  let listEl = null, scrollEl = null, cache = [];

  function card(s) {
    const pct = s.total ? Math.round(s.painted / s.total * 100) : 0;
    const done = s.completedAt != null;
    const pal = s.thumbPalette || [];
    const more = U.el('button.iconbtn.work__more', { type: 'button', 'aria-label': 'Pilihan untuk ' + s.name, html: PW.icons.markup('more'), onclick: (e) => { e.stopPropagation(); openMenu(s, more); } });
    const openIt = () => PW.app.go('game', { id: s.id });
    const el = U.el('div.work', { role: 'button', tabindex: '0', 'aria-label': (done ? 'Selesai: ' : 'Progres ' + pct + '%: ') + s.name, onclick: openIt, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIt(); } } }, [
      U.el('div.work__thumb', null, [
        U.el('img', { src: s.thumb || '', alt: '', loading: 'lazy' }),
        done ? U.el('span.badge.badge--ok.work__done', { html: PW.icons.markup('check') + '<span>Selesai</span>' }) : null,
        more
      ]),
      U.el('div.work__body', null, [
        U.el('div.work__name', { text: s.name }),
        U.el('div.work__meta', null, [U.el('span', null, [document.createTextNode(s.cols + '×' + s.rows), U.el('i', { text: '·' }), document.createTextNode(s.colors + ' warna')]), U.el('span', { text: U.formatDate(s.updatedAt) })]),
        U.el('div.progress.work__bar' + (done ? '.progress--ok' : ''), null, [U.el('span.progress__fill', { style: { width: pct + '%' } })]),
        U.el('div.work__meta', null, [U.el('span', { text: s.painted.toLocaleString('id-ID') + ' / ' + s.total.toLocaleString('id-ID') + ' petak' }), U.el('span.bold', { text: done ? '100%' : pct + '%' })])
      ])
    ]);
    return el;
  }
  function openMenu(s, anchor) {
    UI.menu(anchor, [
      { label: 'Lanjutkan mewarnai', icon: 'brush', onClick: () => PW.app.go('game', { id: s.id }) },
      { label: 'Ganti nama', icon: 'pencil', onClick: async () => {
        const name = await UI.prompt({ title: 'Nama karya', value: s.name, label: 'Nama baru' });
        if (!name) return;
        const p = await PW.store.loadProject(s.id); if (!p) return;
        p.name = U.safeName(name); await PW.store.saveProject(p, s.thumb);
        UI.toast('Nama diubah.', { kind: 'ok', icon: 'check' }); render();
      } },
      { label: 'Ekspor karya (.pxw)', icon: 'export', onClick: async () => {
        try { const { blob, name } = await PW.store.exportBlob([s.id]); await io.save(new Uint8Array(await blob.arrayBuffer()), name, 'application/octet-stream'); } catch (e) { UI.toast(String(e.message || e), { kind: 'danger', icon: 'warn' }); }
      } },
      '-',
      { label: 'Reset dari awal', icon: 'reset', onClick: async () => {
        if (await UI.confirm({ title: 'Reset "' + s.name + '"?', message: 'Semua warna yang sudah diwarnai akan dikosongkan. Gambar tujuan tetap sama.', okLabel: 'Ya, reset', danger: true })) {
          const p = await PW.store.loadProject(s.id); if (!p) return;
          E.reset(p); await PW.store.saveProject(p, E.thumbnail(p, 96)); UI.toast('Karya direset.', { icon: 'reset' }); render();
        }
      } },
      { label: 'Hapus karya', icon: 'trash', danger: true, onClick: async () => {
        if (await UI.confirm({ title: 'Hapus "' + s.name + '"?', message: 'Karya dan seluruh kemajuannya akan dihapus dari perangkat ini.', okLabel: 'Ya, hapus', danger: true })) {
          await PW.store.deleteProject(s.id); PW.persist.forget(s.id); UI.toast('Karya dihapus.', { icon: 'trash' }); render();
        }
      } }
    ]);
  }
  async function render() {
    cache = await PW.store.listSummaries();
    U.clear(listEl);
    if (!cache.length) {
      listEl.appendChild(U.el('div.gallery__empty', null, [UI.empty('Belum ada karya', 'Buat karya dari foto, gambar, atau sumber online — atau mainkan contoh bawaan.', [
        UI.button('Buat karya baru', 'plus', 'btn--primary', () => PW.app.go('wizard', { step: 1 })),
        UI.button('Mainkan contoh', 'sparkle', 'btn--secondary', () => { const p = PW.samples.createProject('cat'); PW.store.saveProject(p, E.thumbnail(p, 96)).then(() => PW.app.go('game', { id: p.id })); })
      ], PW.samples.preview('heart', 4))]));
      return;
    }
    const n = cache.length;
    listEl.appendChild(U.el('div.gallery__count', { text: n + ' karya · ' + cache.filter((s) => s.completedAt != null).length + ' selesai' }));
    cache.forEach((s) => listEl.appendChild(card(s)));
    // ajakan di akisi grid: buat karya baru (bukan ruang kosong)
    listEl.appendChild(U.el('button.work-add', { type: 'button', 'aria-label': 'Buat karya baru', onclick: () => PW.app.go('wizard', { step: 1 }) }, [U.el('span', { html: PW.icons.markup('plus') }), U.el('span', { text: 'Buat karya baru' })]));
  }

  PW.screens.gallery = {
    init() {
      listEl = document.getElementById('gallery-list');
      scrollEl = document.getElementById('gallery-scroll');
      U.on(document.getElementById('gallery-back'), 'click', () => PW.app.go('menu'));
      U.on(document.getElementById('gallery-new'), 'click', () => PW.app.go('wizard', { step: 1 }));
      U.on(document.getElementById('gallery-import'), 'click', () => gallery.importFile());
      U.on(document.getElementById('gallery-export'), 'click', () => gallery.exportAll());
    },
    async enter() { render(); scrollEl.scrollTop = 0; },
    exportAll: () => gallery.exportAll(),
    importFile: () => gallery.importFile()
  };
  const gallery = {
    async exportAll() {
      try {
        const { blob, name, count } = await PW.store.exportBlob();
        UI.toast('Mengekspor ' + count + ' karya…');
        await io.save(new Uint8Array(await blob.arrayBuffer()), name, 'application/octet-stream');
      } catch (e) { UI.toast(e && e.empty ? e.message : 'Ekspor gagal: ' + (e.message || e), { kind: e && e.empty ? 'warn' : 'danger', icon: 'warn', timeout: 5000 }); }
    },
    async importFile() {
      let file;
      try { file = await U.pickFile('.pxw,application/octet-stream'); } catch (e) { if (e.canceled) return; UI.toast('Tidak bisa membuka pemilih berkas.', { kind: 'danger', icon: 'warn' }); return; }
      try {
        UI.toast('Mengimpor…');
        const buf = await U.readBlob(file, 'arraybuffer');
        const { imported } = await PW.store.importBuffer(buf);
        UI.toast(imported.length + ' karya berhasil diimpor.', { kind: 'ok', icon: 'import' });
        if (PW.app.current() === 'gallery') render();
      } catch (e) { UI.infoBox('danger', 'Impor gagal', U.escapeHtml(String(e.message || e)), [{ label: 'Baik', kind: 'primary' }]); }
    }
  };
})();
