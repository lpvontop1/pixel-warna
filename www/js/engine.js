/* =====================================================================
   PixelWarna — engine.js
   Model data & aturan permainan. Murni data, tidak menyentuh DOM.

   targets  Uint16Array  nomor target per petak (1..N, 0 = transparan)
   cells    Uint16Array  warna yang dipakai pemain (0 = kosong)
   order    Uint32Array  urutan mewarnai (1..seq) — bahan timelapse
   palette  string[]     sudah terurut: palette[0] = nomor 1
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util;

  const E = (PW.engine = {
    MAX_CELLS: 4194304,      // 4 juta petak: batas aman memori di ponsel
    MAX_SIDE: 4096,
    SCHEMA: 1,

    create(opts) {
      const { cols, rows, palette, targets } = opts;
      const n = cols * rows;
      const now = Date.now();
      const p = {
        v: E.SCHEMA,
        id: opts.id || U.uid('p'),
        name: opts.name || 'Karya',
        cols, rows,
        palette: palette.slice(),
        targets,
        cells: new Uint16Array(n),
        order: new Uint32Array(n),
        seq: 0, painted: 0, total: 0,
        createdAt: now, updatedAt: now, startedAt: null, completedAt: null,
        source: opts.source || null,
        zoom: 0, panX: 0, panY: 0
      };
      let total = 0;
      for (let i = 0; i < n; i++) if (targets[i]) total++;
      p.total = total;
      E.recount(p);
      return p;
    },

    /** Hitung ulang turunan (painted, total, seq, remaining) dari cells. */
    recount(p) {
      const n = p.cols * p.rows;
      let painted = 0, total = 0, seq = 0;
      const rem = new Uint32Array(p.palette.length + 1);
      for (let i = 0; i < n; i++) {
        const t = p.targets[i];
        if (!t) continue;
        total++;
        if (p.cells[i]) { painted++; if (p.order[i] > seq) seq = p.order[i]; }
        else rem[t]++;
      }
      p.painted = painted; p.total = total; p.seq = seq;
      p.remaining = rem;
      return p;
    },

    /** Mewarnai satu petak. mengembalikan {ok, state, expect?, completed?} */
    paint(p, idx, num) {
      if (!(idx >= 0 && idx < p.cells.length)) return { ok: false, state: 'out' };
      const t = p.targets[idx];
      if (!t) return { ok: false, state: 'empty' };
      if (t !== num) return { ok: false, state: 'wrong', expect: t };
      if (p.cells[idx] === num) return { ok: true, state: 'same' };
      const now = Date.now();
      if (p.cells[idx] === 0) { p.painted++; if (p.remaining) p.remaining[t]--; }
      p.seq++;
      p.order[idx] = p.seq;
      p.cells[idx] = num;
      p.updatedAt = now;
      if (!p.startedAt) p.startedAt = now;
      let completed = false;
      if (p.painted >= p.total) { completed = true; if (!p.completedAt) p.completedAt = now; }
      return { ok: true, state: 'painted', completed };
    },

    /** Menghapus warna satu petak. urutan (order) dipertahankan agar timelapse tetap konsisten. */
    erase(p, idx) {
      if (!(idx >= 0 && idx < p.cells.length)) return false;
      const c = p.cells[idx];
      if (!c) return false;
      p.painted--;
      if (p.remaining) p.remaining[p.targets[idx]]++;
      p.cells[idx] = 0;
      p.completedAt = null;
      p.updatedAt = Date.now();
      return true;
    },

    progress(p) {
      const total = p.total || 1;
      const frac = U.clamp(p.painted / total, 0, 1);
      return { painted: p.painted, total: p.total, frac, pct: Math.round(frac * 100) };
    },

    reset(p) {
      p.cells.fill(0); p.order.fill(0);
      p.painted = 0; p.seq = 0;
      p.startedAt = null; p.completedAt = null;
      p.updatedAt = Date.now();
      E.recount(p);
      return p;
    },

    /** Nomor berikutnya yang belum selesai (melingkar), atau 0. */
    nextUnfinished(p, from) {
      const n = p.palette.length;
      for (let k = 1; k <= n; k++) {
        const num = ((from + k - 1) % n) + 1;
        if (p.remaining[num] > 0) return num;
      }
      return 0;
    },
    firstUnfinished(p) {
      for (let num = 1; num <= p.palette.length; num++) if (p.remaining[num] > 0) return num;
      return 0;
    },

    /**
     * Daftar indeks petak yang sudah diwarnai, terurut menurut urutan mewarnai.
     * Dipakai timelapse: memutar kembali gerakan pemain dari kosong → penuh.
     */
    playbackList(p) {
      const n = p.cells.length;
      const seq = p.seq;
      const buckets = new Uint32Array(seq + 1);
      const flag = new Uint8Array(seq + 1);
      let count = 0;
      for (let i = 0; i < n; i++) {
        if (!p.cells[i]) continue;
        const o = p.order[i];
        if (o >= 1 && o <= seq && !flag[o]) { flag[o] = 1; buckets[o] = i; count++; }
      }
      const out = new Uint32Array(count);
      let k = 0;
      for (let o = 1; o <= seq; o++) if (flag[o]) out[k++] = buckets[o];
      return out;
    },

    /** ImageData resolusi-grid dari sebuah keadaan. target=true → gambar tujuan. */
    imageData(p, opts) {
      opts = opts || {};
      const n = p.cols * p.rows;
      const img = new ImageData(p.cols, p.rows);
      const d = img.data;
      const rgb = p._rgbCache || (p._rgbCache = p.palette.map(U.hexToRgb));
      const upto = opts.upto == null ? Infinity : opts.upto;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        const t = p.targets[i];
        if (!t) continue; // transparan
        let c = 0;
        if (opts.target) c = t;
        else if (p.cells[i] && p.order[i] <= upto) c = p.cells[i];
        if (c) { const k = rgb[c - 1]; d[o] = k.r; d[o + 1] = k.g; d[o + 2] = k.b; d[o + 3] = 255; }
      }
      return img;
    },

    /**
     * Render ke kanvas HTML. scale integer; jika autoScale, pilih skala agar sisi terpanjang ≈ size.
     * opts: {target, upto, scale|size, background, blank, grid}
     */
    renderCanvas(p, opts) {
      opts = opts || {};
      let scale = opts.scale;
      if (!scale) {
        const size = opts.size || 512;
        scale = Math.max(1, Math.floor(size / Math.max(p.cols, p.rows)));
      }
      const src = document.createElement('canvas');
      src.width = p.cols; src.height = p.rows;
      src.getContext('2d').putImageData(E.imageData(p, opts), 0, 0);
      const out = document.createElement('canvas');
      out.width = p.cols * scale; out.height = p.rows * scale;
      const ctx = out.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, out.width, out.height); }
      if (opts.blank) { ctx.fillStyle = opts.blank; ctx.fillRect(0, 0, out.width, out.height); }
      ctx.drawImage(src, 0, 0, out.width, out.height);
      return out;
    },

    /** Thumbnail galeri: petak kosong diberi cuplikan samar warna target agar gambar dikenali. */
    thumbnail(p, size, opts) {
      size = size || 96;
      const src = document.createElement('canvas');
      src.width = p.cols; src.height = p.rows;
      const img = E.imageData(p, {});
      if (!opts || opts.teaser !== false) {
        const T = PW.theme.tokens(), b = U.hexToRgb(T.cellBlank), rgb = p._rgbCache || (p._rgbCache = p.palette.map(U.hexToRgb));
        const d = img.data;
        for (let i = 0, o = 0; i < p.cells.length; i++, o += 4) {
          const t = p.targets[i];
          if (p.cells[i] || !t) continue;
          const c = rgb[t - 1];
          d[o] = b.r + (c.r - b.r) * 0.3; d[o + 1] = b.g + (c.g - b.g) * 0.3; d[o + 2] = b.b + (c.b - b.b) * 0.3; d[o + 3] = 255;
        }
      }
      src.getContext('2d').putImageData(img, 0, 0);
      const out = document.createElement('canvas');
      const scale = size / Math.max(p.cols, p.rows);
      out.width = Math.max(1, Math.round(p.cols * scale)); out.height = Math.max(1, Math.round(p.rows * scale));
      const ctx = out.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    },

    summary(p, thumb) {
      return {
        id: p.id, name: p.name, cols: p.cols, rows: p.rows,
        painted: p.painted, total: p.total,
        colors: p.palette.length,
        createdAt: p.createdAt, updatedAt: p.updatedAt, startedAt: p.startedAt || null, completedAt: p.completedAt || null,
        source: p.source || null,
        thumb: thumb || null
      };
    },

    /** Validasi rekaman (muat dari DB / impor). melempar Error jika rusak. */
    validate(rec) {
      const fail = (m) => { throw new Error(m); };
      if (!rec || typeof rec !== 'object') fail('Berkas tidak berisi karya.');
      if (rec.v !== E.SCHEMA) fail('Versi berkas tidak dikenal.');
      const cols = rec.cols, rows = rec.rows;
      if (!(Number.isInteger(cols) && Number.isInteger(rows) && cols >= 1 && rows >= 1 && cols <= E.MAX_SIDE && rows <= E.MAX_SIDE)) fail('Ukuran kanvas tidak sah.');
      if (cols * rows > E.MAX_CELLS) fail('Kanvas melebihi batas ' + E.MAX_CELLS + ' petak.');
      if (!Array.isArray(rec.palette) || rec.palette.length < 1 || rec.palette.length > 65535) fail('Palet tidak sah.');
      for (const c of rec.palette) if (!/^#[0-9a-fA-F]{6}$/.test(c)) fail('Warna palet tidak sah.');
      const n = cols * rows, k = rec.palette.length;
      const arr = (v, Type, label) => {
        if (!(v instanceof Type)) fail('Data ' + label + ' hilang atau salah jenis.');
        if (v.length !== n) fail('Panjang data ' + label + ' tidak sesuai kanvas.');
      };
      arr(rec.targets, Uint16Array, 'target');
      arr(rec.cells, Uint16Array, 'warna');
      arr(rec.order, Uint32Array, 'urutan');
      for (let i = 0; i < n; i++) {
        if (rec.targets[i] > k) fail('Nomor target di luar palet.');
        if (rec.cells[i] > k) fail('Warna petak di luar palet.');
      }
      rec.name = U.safeName(rec.name, 'Karya');
      if (!rec.id || typeof rec.id !== 'string') rec.id = U.uid('p');
      const ts = (v) => (Number.isFinite(v) ? v : Date.now());
      rec.createdAt = ts(rec.createdAt); rec.updatedAt = ts(rec.updatedAt);
      rec.startedAt = Number.isFinite(rec.startedAt) ? rec.startedAt : null;
      rec.completedAt = Number.isFinite(rec.completedAt) ? rec.completedAt : null;
      rec.zoom = +rec.zoom || 0; rec.panX = +rec.panX || 0; rec.panY = +rec.panY || 0;
      E.recount(rec);
      if (rec.painted >= rec.total && rec.total > 0) rec.completedAt = rec.completedAt || rec.updatedAt;
      return rec;
    },

    /** Peta grid → koordinat */
    xy(p, idx) { return { x: idx % p.cols, y: (idx / p.cols) | 0 }; },
    idx(p, x, y) { return y * p.cols + x; }
  });
})();
