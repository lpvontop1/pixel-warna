/* =====================================================================
   PixelWarna — app.js
   Titik masuk: boot, router layar, penjadwal simpan (debounce + flush),
   handler tombol kembali (Android) dan event dari host.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine, UI = PW.UI;
  const screens = PW.screens;
  const dirty = new Map();     // id → project
  const timers = new Map();
  let current = null;
  let storageWarned = false;

  // ── Penyimpanan tertunda ────────────────────────────────────────────
  const persist = (PW.persist = {
    schedule(p, delay) {
      dirty.set(p.id, p);
      clearTimeout(timers.get(p.id));
      timers.set(p.id, setTimeout(() => persist.flushOne(p.id), delay == null ? 700 : delay));
    },
    async flushOne(id) {
      const p = dirty.get(id);
      if (!p) return;
      clearTimeout(timers.get(id)); timers.delete(id);
      let thumb = null;
      try { thumb = E.thumbnail(p, 96); } catch (e) { thumb = null; }
      try {
        await PW.store.saveProject(p, thumb);
        if (dirty.get(id) === p) dirty.delete(id);
        storageWarned = false;
      } catch (e) {
        console.error('PixelWarna: gagal menyimpan', e);
        if (!storageWarned) { storageWarned = true; UI.toast('Gagal menyimpan (penyimpanan mungkin penuh). Ekspor karya dari Galeri.', { kind: 'danger', icon: 'warn', timeout: 6000 }); }
      }
    },
    async flush() {
      for (const id of Array.from(dirty.keys())) await persist.flushOne(id);
    },
    forget(id) { dirty.delete(id); clearTimeout(timers.get(id)); timers.delete(id); }
  });
  const flushSoon = U.debounce(() => persist.flush(), 250);
  // Di aplikasi (Android/Windows) menu konteks browser & pintasan alat pengembang dimatikan —
  // tidak ada "Inspect"/"Simpan sebagai". Klik kanan game (geser dengan tombol kanan) tetap jalan:
  // kanvas mencegah menu sendiri; kolom isian & elemen bertanda data-allow-contextmenu tetap boleh menu.
  U.on(document, 'contextmenu', (e) => {
    if (PW.bridge.platform() === 'web') return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, [contenteditable="true"], [contenteditable=""], [data-allow-contextmenu]')) return;
    e.preventDefault();
  });
  U.on(window, 'keydown', (e) => {
    if (PW.bridge.platform() === 'web') return;
    const k = (e.key || '').toUpperCase();
    if (e.key === 'F12' || (e.ctrlKey && e.shiftKey && (k === 'I' || k === 'J' || k === 'C')) || (e.ctrlKey && !e.shiftKey && k === 'U')) e.preventDefault();
  }, true);
  U.on(document, 'visibilitychange', () => { if (document.hidden) flushSoon.flush(); });
  U.on(window, 'pagehide', () => persist.flush());
  U.on(window, 'beforeunload', () => persist.flush());

  // ── Router ──────────────────────────────────────────────────────────
  const app = (PW.app = {
    screens,
    register(name, def) {
      screens[name] = Object.assign({ el: document.querySelector('[data-screen="' + name + '"]') }, def);
      if (def.init) def.init();
    },
    current() { return current; },
    async go(name, params) {
      const prev = current ? screens[current] : null;
      const next = screens[name];
      if (!next) { console.error('layar tidak dikenal', name); return; }
      if (!next.el) next.el = document.querySelector('[data-screen="' + name + '"]');
      if (!next.el) { console.error('elemen layar tidak ditemukan', name); return; }
      if (current === name && next.reenter) { next.reenter(params); return; }
      if (prev && prev.leave) { try { prev.leave(); } catch (e) { console.error(e); } }
      if (prev && prev.el) prev.el.classList.remove('is-active');
      current = name;
      next.el.classList.add('is-active');
      PW.icons.mount(next.el);
      if (next.enter) { try { await next.enter(params || {}); } catch (e) { console.error('PixelWarna: layar gagal', name, e); UI.toast('Terjadi kesalahan saat membuka layar.', { kind: 'danger', icon: 'warn' }); } }
      document.documentElement.dataset.screen = name;
    },
    back() {
      if (UI.modalCount()) { const top = UI.topModal(); if (top) top.close(null); return true; }
      PW.UI.closeMenu();
      if (current === 'wizard') { if (PW.screens.wizard.back()) return true; PW.app.go('menu'); return true; }
      if (current === 'game' || current === 'gallery' || current === 'credits') { PW.app.go(current === 'game' ? 'gallery' : 'menu'); return true; }
      return false;
    },
    onHostEvent(msg) {
      if (!msg) return;
      if (msg.name === 'back') {
        // host menunggu hasil: true bila ditangani aplikasi, false bila boleh keluar
        const handled = PW.app.back();
        PW.bridge.hostReply(msg.id, { handled });
      } else if (msg.name === 'flush') { persist.flush().then(() => PW.bridge.hostReply(msg.id, { ok: true }), () => PW.bridge.hostReply(msg.id, { ok: true })); }
    },
    async boot() {
      const t0 = performance.now();
      window.addEventListener('error', (e) => console.error('PixelWarna error:', e.message, e.filename, e.lineno));
      PW.icons.mount();
      PW.theme.init();
      try { await PW.store.init(); } catch (e) { console.error(e); }
      await PW.settings.load();
      if (!PW.store.available) UI.toast('Penyimpanan browser tidak tersedia — kemajuan tidak akan tersimpan.', { kind: 'danger', icon: 'warn', timeout: 8000 });
      PW.bridge.info().then((i) => { PW.app.info = i; document.getElementById('menu-version') && (document.getElementById('menu-version').textContent = 'v' + (i.version || PW.bridge.version)); });
      // karya contoh awal supaya bisa langsung dimainkan
      if (PW.store.available) {
        const sums = await PW.store.listSummaries();
        if (!sums.length) {
          for (const key of PW.samples.STARTERS) {
            const p = PW.samples.createProject(key);
            await PW.store.saveProject(p, E.thumbnail(p, 96));
          }
        }
      }
      // inisialisasi semua layar terdaftar (init sekali; el dicari dari [data-screen])
      for (const name in screens) {
        const sc = screens[name];
        if (!sc.el) sc.el = document.querySelector('[data-screen="' + name + '"]');
        if (sc.init && !sc._inited) { try { sc.init(); } catch (e) { console.error('PixelWarna: init layar ' + name + ' gagal', e); } sc._inited = true; }
      }
      await PW.app.go('menu');
      // kembali ke karya terakhir bila aplikasi dibuka dari daftar terbaru (opsional host)
      console.log('PixelWarna siap dalam', Math.round(performance.now() - t0), 'ms');
    }
  });
  /** Dipanggil host Android saat tombol kembali ditekan. */
  window.PW.back = () => { try { return !!PW.app.back(); } catch (e) { return false; } };
  window.PW.flush = () => { persist.flush(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => PW.app.boot()); else PW.app.boot();
})();
