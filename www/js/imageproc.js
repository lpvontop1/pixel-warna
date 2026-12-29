/* =====================================================================
   PixelWarna — imageproc.js
   Gambar → grid mewarnai. Semua langkah berat dijadikan async dan
   diselang-seling bingkai supaya UI tetap responsif di ponsel.

   Sesi (IP.session) menyimpan hasil antara agar layar konfigurasi bisa
   mengubah urutan warna / jumlah warna tanpa menghitung ulang semuanya.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine;
  const PRESETS = [16, 32, 64, 128, 256, 512, 1024, 2048];
  const RATIOS = [1, 10, 50, 75, 100, 250, 500, 1000, 10000];
  const MAX_COLORS = 512;   // jumlah warna maksimum (bila gambar memang punya seligi itu)
  const DECODE_MAX = E.MAX_SIDE;
  const CLASSIC = ['#ffffff', '#ffd9b3', '#f6c445', '#e8552f', '#b3202a', '#ff7bb0', '#c94c8c', '#8a5bd6',
    '#4d9de0', '#2a6fdb', '#1f3a93', '#9ee6d0', '#3f9d6b', '#1f6b45', '#d9f0a0', '#8bc34a',
    '#a0724a', '#5a3d1e', '#e6d5b8', '#9aa0a6', '#5a6068', '#221c16', '#c0d8f0', '#111111'];

  // ── Dekode sumber ────────────────────────────────────────────────────
  async function decode(blob, maxDim) {
    const scale = (w, h) => {
      const m = Math.max(w, h);
      if (!maxDim || m <= maxDim) return null;
      const f = maxDim / m;
      return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
    };
    if (window.createImageBitmap) {
      // Ekspor EXIF diikuti; pengecilan dilakukan dekoder (cepat & hemat memori).
      const probe = await createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(() => null);
      if (probe) {
        const sz = scale(probe.width, probe.height);
        let bmp = probe;
        if (sz) {
          const small = await createImageBitmap(probe, { resizeWidth: sz.w, resizeHeight: sz.h, resizeQuality: 'high' }).catch(() => null);
          if (small) { if (probe !== small) probe.close && probe.close(); bmp = small; }
        }
        return { bitmap: bmp, width: bmp.width, height: bmp.height, downscaled: !!sz };
      }
    }
    // fallback: <img>
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('Format gambar tidak didukung atau berkas rusak.'));
        im.src = url;
      });
      const sz = scale(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = sz ? sz.w : img.naturalWidth; c.height = sz ? sz.h : img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return { bitmap: c, width: c.width, height: c.height, downscaled: !!sz };
    } finally { URL.revokeObjectURL(url); }
  }

  // ── Ukuran grid ───────────────────────────────────────────────────────
  function clampGrid(cols, rows) {
    let c = U.clamp(Math.round(cols) || 1, 1, E.MAX_SIDE), r = U.clamp(Math.round(rows) || 1, 1, E.MAX_SIDE);
    if (c * r > E.MAX_CELLS) {
      const f = Math.sqrt(E.MAX_CELLS / (c * r));
      c = Math.max(1, Math.floor(c * f)); r = Math.max(1, Math.floor(r * f));
    }
    return { cols: c, rows: r };
  }
  /** mode: preset(ratio terjaga, sisi terpanjang = n) | ratio(1 petak = N piksel sumber) | custom */
  function gridSize(mode, n, W, H) {
    const long = Math.max(W, H), short = Math.min(W, H);
    let cols, rows, note = null;
    if (mode === 'preset') {
      cols = W >= H ? n : Math.max(1, Math.round(n * short / long));
      rows = H > W ? n : Math.max(1, Math.round(n * short / long));
    } else if (mode === 'custom') {
      cols = n[0]; rows = n[1];
    } else {
      // rasio 1:N → total petak = W*H / N, bentuk mengikuti rasio gambar
      let cells = (W * H) / n;
      cols = Math.round(Math.sqrt(cells * (W / H)));
      rows = Math.max(1, Math.round(cells / Math.max(1, cols)));
      if (n === 1) { cols = W; rows = H; }
      if (cols * rows > E.MAX_CELLS || Math.max(cols, rows) > E.MAX_SIDE) {
        note = 'Gambar terlalu besar untuk 1:' + U.humanCount(n) + ' penuh; otomatis diperkecil ke ' + U.humanCount(Math.min(E.MAX_CELLS, W * H)) + ' petak.';
      }
    }
    const g = clampGrid(cols, rows);
    if (g.cols !== Math.round(cols) || g.rows !== Math.round(rows)) note = note || 'Jumlah petak dibatasi ' + U.humanCount(E.MAX_CELLS) + ' (maksimum aplikasi).';
    return { cols: g.cols, rows: g.rows, note };
  }

  // ── Rata-rata warna per petak ─────────────────────────────────────────
  async function cellAverages(bitmap, cols, rows, small, onProgress) {
    const s = U.clamp(Math.floor(1024 / Math.max(cols, rows)), 1, 4);
    const w = cols * s, h = rows * s;
    const src = (small && Math.max(w, h) * 2 <= 1024) ? small : bitmap;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const n = cols * rows;
    const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n), cov = new Float32Array(n);
    const area = s * s;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        let sr = 0, sg = 0, sb = 0, sa = 0, opaque = 0;
        for (let yy = 0; yy < s; yy++) {
          let o = ((cy * s + yy) * w + cx * s) * 4;
          for (let xx = 0; xx < s; xx++, o += 4) {
            const a = data[o + 3];
            if (a < 16) continue;
            if (a >= 250) opaque++;
            const af = a / 255;
            sr += data[o] * af; sg += data[o + 1] * af; sb += data[o + 2] * af; sa += af;
          }
        }
        const i = cy * cols + cx;
        cov[i] = opaque / area;
        if (sa > 0) { r[i] = sr / sa; g[i] = sg / sa; b[i] = sb / sa; }
      }
      if (onProgress && (rows > 64 || cols > 256)) { if (cy % 32 === 31) { onProgress(cy / rows); await U.nextFrame(); } }
    }
    return { r, g, b, cov, n };
  }

  // ── Kuantisasi palet (median cut + halus k-means) ────────────────────
  function medianCut(items, k) {
    // items: [{r,g,b,c(count)}] warna unik
    const rngOf = (box, ch) => {
      let mn = 255, mx = 0;
      for (const it of box) { const v = it[ch]; if (v < mn) mn = v; if (v > mx) mx = v; }
      return mx - mn;
    };
    const boxes = [items];
    while (boxes.length < k) {
      let bi = -1, best = -1, bch = 'r';
      for (let i = 0; i < boxes.length; i++) {
        const bx = boxes[i];
        if (bx.length < 2) continue;
        for (const ch of ['r', 'g', 'b']) {
          const rg = rngOf(bx, ch);
          if (rg > best) { best = rg; bi = i; bch = ch; }
        }
      }
      if (bi < 0) break;
      const bx = boxes[bi];
      bx.sort((p, q) => p[bch] - q[bch]);
      let total = 0; for (const it of bx) total += it.c;
      let acc = 0, cut = 1;
      for (let j = 0; j < bx.length - 1; j++) { acc += bx[j].c; if (acc >= total / 2) { cut = j + 1; break; } }
      boxes.splice(bi, 1, bx.slice(0, cut), bx.slice(cut));
    }
    const mean = (bx) => {
      let r = 0, g = 0, b = 0, t = 0;
      for (const it of bx) { const w = it.c; r += it.r * w; g += it.g * w; b += it.b * w; t += w; }
      return t ? [r / t, g / t, b / t] : [0, 0, 0];
    };
    let pal = boxes.map(mean);
    // k-means: 2 iterasi
    for (let it = 0; it < 2; it++) {
      const acc = pal.map(() => [0, 0, 0, 0]);
      for (const c of items) {
        let bi = 0, bd = Infinity;
        for (let j = 0; j < pal.length; j++) {
          const p = pal[j];
          const rp = (p[0] + c.r) * 0.5, dr = p[0] - c.r, dg = p[1] - c.g, db = p[2] - c.b;
          const d = (2 + rp / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rp) / 256) * db * db;
          if (d < bd) { bd = d; bi = j; }
        }
        const a = acc[bi]; const w = c.c;
        a[0] += c.r * w; a[1] += c.g * w; a[2] += c.b * w; a[3] += w;
      }
      const next = [];
      for (let j = 0; j < pal.length; j++) {
        const a = acc[j];
        if (a[3] > 0) next.push([a[0] / a[3], a[1] / a[3], a[2] / a[3]]);
      }
      if (next.length) pal = next;
    }
    return pal.map((p) => U.rgbToHex(p[0], p[1], p[2]));
  }
  function quantize(data, k) {
    const hist = new Map();
    const n = (data.length / 4) | 0;
    const stride = Math.max(1, Math.floor(n / 200000));
    // palet besar (≥128 warna): warna unik dikelompokkan 12-bit (4096 kotak) supaya median-cut + k-means tetap cepat di ponsel
    const sh = k >= 128 ? 4 : 3, bits = 8 - sh;
    for (let i = 0; i < n; i += stride) {
      const o = i * 4;
      if (data[o + 3] < 128) continue;
      const key = (data[o] >> sh << 2 * bits) | (data[o + 1] >> sh << bits) | (data[o + 2] >> sh);
      const e = hist.get(key);
      if (e) e.c++; else hist.set(key, { r: data[o], g: data[o + 1], b: data[o + 2], c: 1 });
    }
    const items = Array.from(hist.values());
    if (!items.length) return ['#000000'];
    if (items.length <= k) {
      items.sort((a, b) => b.c - a.c);
      return items.map((it) => U.rgbToHex(it.r, it.g, it.b));
    }
    const out = [];
    for (const h of medianCut(items, k)) if (!out.includes(h)) out.push(h);
    return out;
  }
  /** Skala abu-abu dari putih (nomor 1) ke hitam (nomor k). */
  const grayscale = (k) => (k <= 1 ? ['#808080'] : Array.from({ length: k }, (_, i) => { const v = 255 - Math.round(255 * i / (k - 1)); return U.rgbToHex(v, v, v); }));
  /** Palet "Piksel klasik" buatan sendiri (24 warna); k < 24 → diambil merata. */
  const classic = (k) => {
    if (k >= CLASSIC.length) return CLASSIC.slice();
    const out = [];
    for (let i = 0; i < k; i++) out.push(CLASSIC[Math.round(i * (CLASSIC.length - 1) / (k - 1 || 1))]);
    return Array.from(new Set(out));
  };

  // ── Penetapan target ─────────────────────────────────────────────────
  const nearCache = new Map();
  function nearestFactory(palette) {
    const labs = palette.map(U.hex2lab);
    nearCache.clear();
    return (r, g, b) => {
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let v = nearCache.get(key);
      if (v !== undefined) return v;
      const L = U.rgb2lab(r, g, b);
      let bi = 0, bd = Infinity;
      for (let j = 0; j < labs.length; j++) {
        const p = labs[j];
        const d = (L[0] - p[0]) ** 2 + (L[1] - p[1]) ** 2 + (L[2] - p[2]) ** 2;
        if (d < bd) { bd = d; bi = j; }
      }
      nearCache.set(key, bi);
      return bi;
    };
  }
  async function assign(avg, palette, onProgress) {
    const near = nearestFactory(palette);
    const n = avg.n;
    const t = new Uint16Array(n);
    let transparent = 0;
    for (let i = 0; i < n; i++) {
      if (avg.cov[i] < 0.5) { transparent++; continue; }
      t[i] = near(Math.round(avg.r[i]), Math.round(avg.g[i]), Math.round(avg.b[i])) + 1;
      if (onProgress && n > 200000 && (i & 65535) === 65535) { onProgress(i / n); await U.nextFrame(); }
    }
    return { targets: t, transparent };
  }

  // ── Urutan nomor palet ────────────────────────────────────────────────
  /** Mengembalikan perm: perm[nomorBaru-1] = indeksLama. */
  function orderPerm(palette, mode, opts) {
    opts = opts || {};
    const idx = palette.map((_, i) => i);
    if (mode === 'shuffle') {
      U.shuffle(idx, U.rng(opts.seed || 1));
      return idx;
    }
    if (mode === 'manual' && Array.isArray(opts.perm) && opts.perm.length === palette.length) return opts.perm.slice();
    const labs = palette.map(U.hex2lab);
    if (mode === 'axis') {
      const a = U.hex2lab(opts.from || '#ffffff'), b = U.hex2lab(opts.to || '#000000');
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
      const score = idx.map((i) => {
        const L = labs[i];
        const proj = ((L[0] - a[0]) * ab[0] + (L[1] - a[1]) * ab[1] + (L[2] - a[2]) * ab[2]) / len2;
        const d = (L[0] - a[0]) ** 2 + (L[1] - a[1]) ** 2 + (L[2] - a[2]) ** 2;
        return [proj, d, i];
      });
      score.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
      return score.map((s) => s[2]);
    }
    // terang → gelap (default) atau sebaliknya
    idx.sort((p, q) => (mode === 'dark' ? 1 : -1) * (labs[p][0] - labs[q][0]) || p - q);
    return idx;
  }
  function reindex(targets, perm) {
    const inv = new Uint16Array(perm.length + 1);
    perm.forEach((oldIdx, newIdx) => { inv[oldIdx + 1] = newIdx + 1; });
    const out = new Uint16Array(targets.length);
    for (let i = 0; i < targets.length; i++) { const t = targets[i]; out[i] = t ? inv[t] : 0; }
    return out;
  }
  /** Buang warna yang tidak dipakai, pertahankan urutan. */
  function compact(palette, targets) {
    const used = new Uint8Array(palette.length + 1);
    let count = 0;
    for (let i = 0; i < targets.length; i++) { const t = targets[i]; if (t && !used[t]) { used[t] = 1; count++; } }
    if (count === palette.length) return { palette: palette.slice(), targets, perm: palette.map((_, i) => i) };
    const perm = []; const inv = new Uint16Array(palette.length + 1);
    for (let i = 1; i <= palette.length; i++) if (used[i]) { inv[i] = perm.length + 1; perm.push(i - 1); }
    const out = new Uint16Array(targets.length);
    for (let i = 0; i < targets.length; i++) { const t = targets[i]; out[i] = t ? inv[t] : 0; }
    return { palette: perm.map((pi) => palette[pi]), targets: out, perm };
  }

  // ── Sesi konfigurasi ──────────────────────────────────────────────────
  function session(source) {
    const S = { source, avgCache: new Map(), palCache: new Map(), baseCache: new Map() };
    function scaled(max) {
      if (Math.max(source.width, source.height) <= max) return source.bitmap;
      const c = document.createElement('canvas');
      const f = max / Math.max(source.width, source.height);
      c.width = Math.max(1, Math.round(source.width * f)); c.height = Math.max(1, Math.round(source.height * f));
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source.bitmap, 0, 0, c.width, c.height);
      return c;
    }
    S.small = Math.max(source.width, source.height) <= 1024 ? source.bitmap : scaled(1024);
    S.sample = (function () {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(S.small, 0, 0, 256, 256);
      return ctx.getImageData(0, 0, 256, 256).data;
    })();

    /** cfg: {sizeMode, preset, ratio, cols, rows, colors, paletteSource, order, axisFrom, axisTo, seed, perm} */
    S.compute = async function (cfg, onProgress) {
      const step = async (label, f) => { onProgress && onProgress(label, 0); const r = await f(); return r; };
      const g = gridSize(cfg.sizeMode, cfg.sizeMode === 'preset' ? cfg.preset : cfg.sizeMode === 'ratio' ? cfg.ratio : [cfg.cols, cfg.rows], source.width, source.height);
      const gk = g.cols + 'x' + g.rows;
      if (!S.avgCache.has(gk)) S.avgCache.set(gk, await step('Merata-ratakan warna petak…', () => cellAverages(source.bitmap, g.cols, g.rows, S.small, (p) => onProgress && onProgress('Merata-ratakan warna petak…', p))));
      if (S.avgCache.size > 6) S.avgCache.delete(S.avgCache.keys().next().value);
      const avg = S.avgCache.get(gk);
      const k = cfg.paletteSource === 'classic' ? Math.min(CLASSIC.length, cfg.colors) : cfg.colors;
      const pk = cfg.paletteSource + ':' + k;
      if (!S.palCache.has(pk)) S.palCache.set(pk, await step('Menyusun palet…', async () => {
        if (cfg.paletteSource === 'gray') return grayscale(k);
        if (cfg.paletteSource === 'classic') return classic(k);
        return quantize(S.sample, k);
      }));
      for (const key of Array.from(S.palCache.keys())) if (S.palCache.size > 8) S.palCache.delete(key);
      const base = S.palCache.get(pk);
      const bk = gk + ':' + pk;
      if (!S.baseCache.has(bk)) S.baseCache.set(bk, await step('Mencocokkan warna…', () => assign(avg, base, (p) => onProgress && onProgress('Mencocokkan warna…', p))));
      for (const key of Array.from(S.baseCache.keys())) if (S.baseCache.size > 4) S.baseCache.delete(key);
      const baseT = S.baseCache.get(bk);
      // urutkan + buang warna tak terpakai
      let perm = orderPerm(base, cfg.order, Object.assign({ from: cfg.axisFrom, to: cfg.axisTo, seed: cfg.seed, perm: cfg.perm }, cfg));   // sumbu: axisFrom→axisTo
      let ordered = perm.map((i) => base[i]);
      let targets = reindex(baseT.targets, perm);
      if (cfg.order === 'manual' && Array.isArray(cfg.perm) && cfg.perm.length === ordered.length) { ordered = cfg.perm.map((i) => ordered[i]); targets = reindex(targets, cfg.perm); }
      const cp = compact(ordered, targets);
      targets = cp.targets; ordered = cp.palette;
      const paletteLabs = ordered.map(U.hex2lab);
      return {
        cols: g.cols, rows: g.rows, palette: ordered, targets,
        basePalette: base, gridKey: gk,
        stats: { cells: g.cols * g.rows, transparent: baseT.transparent, distinct: ordered.length, note: g.note, avg, maxL: paletteLabs.length ? Math.max(...paletteLabs.map((l) => l[0])) : 0 }
      };
    };
    S.dispose = () => { S.avgCache.clear(); S.palCache.clear(); S.baseCache.clear(); };
    return S;
  }

  /** Alternatif cepat untuk tampilan palet: susun ulang hasil terakhir tanpa menghitung ulang. */
  PW.imageproc = {
    PRESETS, RATIOS, CLASSIC, MAX_COLORS,
    decode: (blob) => decode(blob, DECODE_MAX),
    gridSize, cellAverages, quantize, grayscale, classic, assign, orderPerm, reindex, compact,
    session,
    /** Palet sesuai mode, untuk pratinjau UI */
    paletteFor(sampleData, cfg) { return cfg.paletteSource === 'gray' ? grayscale(cfg.colors) : cfg.paletteSource === 'classic' ? classic(Math.min(CLASSIC.length, cfg.colors)) : quantize(sampleData, cfg.colors); }
  };
})();
