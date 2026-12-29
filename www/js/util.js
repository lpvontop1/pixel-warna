/* =====================================================================
   PixelWarna — util.js
   Helper murni tanpa dependensi. Semua modul lain menempel di window.PW.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  PW.screens = PW.screens || {};   // registri layar (diisi modul screens/*.js yang berjalan lebih dulu)
  const U = (PW.util = {});

  // ── DOM ────────────────────────────────────────────────────────────────
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  U.on = (el, ev, fn, opts) => {
    el.addEventListener(ev, fn, opts);
    return () => el.removeEventListener(ev, fn, opts);
  };
  /** Buat elemen: el('button.btn--primary', {title, onclick, dataset, html, text}, [children]) */
  U.el = function (spec, attrs, children) {
    const m = /^([a-z0-9]+)((?:[.#][\w-]+)*)$/i.exec(spec || 'div');
    const tag = m ? m[1] : 'div';
    const el = document.createElement(tag);
    if (m && m[2]) {
      const parts = m[2].match(/[.#][\w-]+/g) || [];
      const cls = parts.filter((p) => p[0] === '.').map((p) => p.slice(1));
      if (cls.length) el.className = cls.join(' ');
      const id = parts.find((p) => p[0] === '#');
      if (id) el.id = id.slice(1);
    }
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = (el.className ? el.className + ' ' : '') + v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'disabled' || k === 'checked' || k === 'selected' || k === 'hidden') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    U.append(el, children);
    return el;
  };
  U.append = function (parent, children) {
    if (!children) return parent;
    if (!Array.isArray(children)) children = [children];
    for (const c of children) {
      if (c == null || c === false) continue;
      parent.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return parent;
  };
  U.getSvg = function (markup, size) {
    const host = document.createElement('div');
    host.innerHTML = markup;
    const svg = host.firstElementChild;
    if (size) { svg.setAttribute('width', size); svg.setAttribute('height', size); }
    return svg;
  };
  U.icon = function (name, size) { return U.getSvg(PW.icons.markup(name), size); };
  U.clear = (el) => { while (el && el.firstChild) el.removeChild(el.firstChild); return el; };
  U.escapeHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
  U.cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ── Angka ──────────────────────────────────────────────────────────────
  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.now = () => Date.now();
  U.uid = (prefix) => {
    const b = new Uint8Array(8);
    (window.crypto || window.msCrypto).getRandomValues(b);
    let s = '';
    for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
    return (prefix || 'id') + '_' + Date.now().toString(36) + s;
  };
  U.humanCount = (n) => {
    n = +n || 0;
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + ' jt';
    if (n >= 1e4) return Math.round(n / 1e3) + ' rb';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace('.', ',') + ' rb';
    return String(n);
  };
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  U.formatDate = (ts) => {
    const d = new Date(ts);
    return d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0');
  };
  U.formatDateLong = (ts) => {
    const d = new Date(ts);
    return d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + d.getFullYear();
  };
  U.formatDuration = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + ' dtk';
    const m = Math.floor(s / 60), r = s % 60;
    if (m < 60) return m + ' mnt' + (r ? ' ' + r + ' dtk' : '');
    const h = Math.floor(m / 60);
    return h + ' jam ' + (m % 60) + ' mnt';
  };
  U.formatBytes = (n) => {
    n = +n || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
    return (n / 1073741824).toFixed(2).replace('.', ',') + ' GB';
  };
  U.debounce = (fn, wait) => {
    let t = null, lastArgs;
    const d = function () { lastArgs = arguments; clearTimeout(t); t = setTimeout(() => { t = null; fn.apply(null, lastArgs); }, wait); };
    d.cancel = () => { clearTimeout(t); t = null; };
    d.flush = function () { if (t) { clearTimeout(t); t = null; fn.apply(null, lastArgs); } };
    return d;
  };
  U.throttle = (fn, wait) => {
    let last = 0, timer = null, lastArgs;
    return function () {
      const now = Date.now();
      lastArgs = arguments;
      const remaining = wait - (now - last);
      if (remaining <= 0) { last = now; fn.apply(null, lastArgs); }
      else if (!timer) timer = setTimeout(() => { last = Date.now(); timer = null; fn.apply(null, lastArgs); }, remaining);
    };
  };
  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  U.nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

  // ── Seeded RNG (mulberry32) ─────────────────────────────────────────────
  U.rng = (seed) => {
    let a = (seed >>> 0) || 1;
    const f = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = (n) => Math.floor(f() * n);
    f.pick = (arr) => arr[f.int(arr.length)];
    return f;
  };
  U.shuffle = (arr, rand) => {
    const r = rand || Math.random;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };

  // ── Warna ───────────────────────────────────────────────────────────────
  U.hexToRgb = (hex) => {
    const h = String(hex == null ? '#000' : hex).replace('#', '').trim();
    const full = h.length === 3 || h.length === 4 ? h.split('').map((c) => c + c).join('') : h;
    // heksa sah: tepat 6 atau 8 digit; selain itu (panjang ganjil, karakter asing) → hitam agar tak ada NaN
    if (!/^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(full)) return { r: 0, g: 0, b: 0 };
    const n = parseInt(full.slice(0, 6), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  U.rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  /** Luminans relatif WCAG (0..1) */
  U.luminance = (hexOrRgb) => {
    const c = typeof hexOrRgb === 'string' ? U.hexToRgb(hexOrRgb) : hexOrRgb;
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  /** Warna teks yang kontras di atas warna latar */
  U.inkFor = (hex) => (U.luminance(hex) > 0.36 ? '#1d1712' : '#ffffff');
  U.mix = (a, b, t) => {
    const A = U.hexToRgb(a), B = U.hexToRgb(b);
    return U.rgbToHex(U.lerp(A.r, B.r, t), U.lerp(A.g, B.g, t), U.lerp(A.b, B.b, t));
  };
  U.rgb2lab = (r, g, b) => {
    // sRGB -> XYZ(D65) -> Lab
    const f = (v) => { v /= 255; return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92; };
    const x = (f(r) * 0.4124 + f(g) * 0.3576 + f(b) * 0.1805) / 0.95047;
    const y = (f(r) * 0.2126 + f(g) * 0.7152 + f(b) * 0.0722);
    const z = (f(r) * 0.0193 + f(g) * 0.1192 + f(b) * 0.9505) / 1.08883;
    const g2 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = g2(x), fy = g2(y), fz = g2(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  };
  U.hex2lab = (hex) => { const c = U.hexToRgb(hex); return U.rgb2lab(c.r, c.g, c.b); };

  // ── Byte / base64 ──────────────────────────────────────────────────────
  const te = new TextEncoder(), td = new TextDecoder('utf-8');
  U.utf8 = (s) => te.encode(s);
  U.utf8dec = (b) => td.decode(b);
  U.bytesToBase64 = (bytes) => {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let bin = '';
    const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) bin += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(bin);
  };
  U.base64ToBytes = (b64) => {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };

  // ── File / blob ─────────────────────────────────────────────────────────
  U.download = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name || 'unduhan';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  U.pickFile = (accept) => new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept || '';
    input.value = '';
    let done = false;
    const cancel = () => { if (!done) { done = true; reject(Object.assign(new Error('dibatalkan'), { canceled: true })); } };
    U.on(input, 'change', () => {
      done = true;
      if (input.files && input.files[0]) resolve(input.files[0]); else reject(Object.assign(new Error('dibatalkan'), { canceled: true }));
    });
    // Sebagian WebView tidak mengirim event cancel; deteksi saat fokus kembali tanpa file.
    U.on(window, 'focus', () => setTimeout(cancel, 900));
    input.click();
  });
  U.readBlob = (blob, as) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('gagal membaca berkas'));
    if (as === 'dataurl') r.readAsDataURL(blob); else r.readAsArrayBuffer(blob);
  });
  U.safeName = (s, fallback) => {
    let n = String(s || '').normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    return n || fallback || 'Karya';
  };

  // ── Lingkungan ──────────────────────────────────────────────────────────
  U.isTouch = () => ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  U.dpr = () => Math.min(window.devicePixelRatio || 1, 4);
  U.reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  U.scheduleIdle = (fn) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 500 }) : setTimeout(fn, 30));
})();
