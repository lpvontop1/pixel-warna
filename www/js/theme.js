/* =====================================================================
   PixelWarna — theme.js
   Tema terang/gelap. Mode disimpan di localStorage agar bisa diterapkan
   sebelum catihan layar pertama; tema efektif dipantau lewat matchMedia.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const KEY = 'pw.theme';
  const listeners = new Set();
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const systemDark = () => !!(mq && mq.matches);
  const read = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'; } catch (e) { return 'system'; } };

  const T = (PW.theme = {
    mode: read(),
    resolved: 'light',
    init(mode) {
      if (mode) T.mode = mode;
      if (mq) { if (mq.addEventListener) mq.addEventListener('change', () => T.apply()); else mq.addListener(() => T.apply()); }
      T.apply();
    },
    /** mode: 'light' | 'dark' | 'system' */
    set(mode, persist) {
      T.mode = mode;
      if (persist !== false) { try { localStorage.setItem(KEY, mode); } catch (e) { /* abaikan */ } }
      T.apply();
    },
    get() { return T.mode; },
    isDark() { return T.resolved === 'dark'; },
    apply() {
      const next = T.mode === 'system' ? (systemDark() ? 'dark' : 'light') : T.mode;
      const changed = next !== T.resolved;
      T.resolved = next;
      document.documentElement.setAttribute('data-theme', next);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', next === 'dark' ? '#161418' : '#f4ecdd');
      T.cache = null;
      if (changed) listeners.forEach((fn) => { try { fn(next); } catch (e) { console.error(e); } });
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Nilai token CSS yang dipakai renderer kanvas. Di-cache sampai tema berubah. */
    cache: null,
    tokens() {
      if (T.cache) return T.cache;
      const v = (n) => PW.util.cssVar(n);
      T.cache = {
        dark: T.resolved === 'dark',
        ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'),
        paper: v('--paper'), paper2: v('--paper-2'), paper3: v('--paper-3'),
        accent: v('--accent'), mark: v('--mark'), ok: v('--ok'), danger: v('--danger'), warn: v('--warn'),
        cellBlank: v('--cell-blank'), cellBlank2: v('--cell-blank-2'),
        gridLine: v('--grid-line'), board: v('--board')
      };
      return T.cache;
    }
  });
})();
