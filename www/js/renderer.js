/* =====================================================================
   PixelWarna — renderer.js
   Tiga lapisan kanvas:
     base    (resolusi grid, 1px = 1 petak)  → warna petak, digambar sekali
     mask    (resolusi grid)                 → petak bernomor terpilih, berkedip
     overlay (ukuran viewport)              → garis grid + angka, di-cache
   Ditampilkan tiap bingkai: base → mask(alfa berdenyut) → overlay → kursor.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine;
  const LABEL_MIN = 12;        // px CSS minimum agar angka terbaca
  const GRID_MIN = 6;
  const BLINK_MS = 1100;
  const FRAME_MS = 33;         // ~30fps untuk kedip: cukup halus, hemat baterai

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.project = null;
      this.opts = { grid: true, numbers: true, hints: false, dim: true };
      this.highlight = null;
      this.hover = -1;
      this.cell = 8; this.fitCell = 8; this.maxCell = 64;
      this.ox = 0; this.oy = 0;
      this.W = 0; this.H = 0; this.dpr = 1;
      this.labels = new Map();
      this.base = null; this.mask = null; this.overlay = document.createElement('canvas');
      this.overlayDirty = true;
      this._raf = 0; this._last = 0; this._needs = true;
      this._sized = false;
      this.tool = 'brush';
      this.rgbCache = null;
      this.flashIdx = -1; this.flashUntil = 0;
      this._offTheme = null;
      this._offVis = null;
    }

    // ── Siklus ───────────────────────────────────────────────────────────
    attach(p) {
      this.project = p;
      this.rgbCache = p.palette.map(U.hexToRgb);
      this.labels.clear();
      if (!this._offTheme) {
        this._offTheme = PW.theme.onChange(() => { this.labels.clear(); this.rebuild(); });
        this._offVis = U.on(document, 'visibilitychange', () => { if (document.hidden) this._stop(); else this._kick(); });
      }
      this.rebuild();
    }
    detach() {
      this.project = null;
      this._stop();
      if (this._offTheme) { this._offTheme(); this._offTheme = null; }
      if (this._offVis) { this._offVis(); this._offVis = null; }
    }
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const W = Math.max(1, Math.round(rect.width)), H = Math.max(1, Math.round(rect.height));
      const dpr = U.dpr();
      if (W === this.W && H === this.H && dpr === this.dpr) return false;
      const cx = this.W / 2, cy = this.H / 2;
      const gx = (cx - this.ox) / this.cell, gy = (cy - this.oy) / this.cell; // titik grid di tengah layar
      this.W = W; this.H = H; this.dpr = dpr;
      this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
      this.overlay.width = this.canvas.width; this.overlay.height = this.canvas.height;
      this.overlayDirty = true;
      const oldFit = this.fitCell;
      const wasFit = this._sized && Math.abs(this.cell - oldFit) < 1e-6;
      this.computeFit();
      if (!this._sized || wasFit) { this.fit(); this._sized = true; }
      else { this.cell = U.clamp(this.cell, this.fitCell, this.maxCell); this.ox = W / 2 - gx * this.cell; this.oy = H / 2 - gy * this.cell; this.clampView(); }
      this.overlayDirty = true;
      this._kick();
      return true;
    }
    computeFit() {
      const p = this.project; if (!p) return;
      this.fitCell = Math.min((this.W - 12) / p.cols, (this.H - 12) / p.rows);
      this.fitCell = Math.max(0.25, this.fitCell);
    }

    // ── Kanvas dasar & mask ─────────────────────────────────────────────
    rebuild() {
      const p = this.project; if (!p) return;
      const n = p.cells.length;
      const base = document.createElement('canvas'); base.width = p.cols; base.height = p.rows;
      const bctx = base.getContext('2d');
      const img = bctx.createImageData(p.cols, p.rows);
      const d = img.data, T = PW.theme.tokens();
      const blank = U.hexToRgb(T.cellBlank), blank2 = U.hexToRgb(T.cellBlank2);
      const useHint = this.opts.hints;
      for (let i = 0; i < n; i++) {
        const o = i * 4, t = p.targets[i], c = p.cells[i];
        let k;
        if (c) k = this.rgbCache[c - 1];
        else if (!t) k = blank2;
        else if (useHint) { const tc = this.rgbCache[t - 1]; k = { r: blank.r + (tc.r - blank.r) * 0.28, g: blank.g + (tc.g - blank.g) * 0.28, b: blank.b + (tc.b - blank.b) * 0.28 }; }
        else k = blank;
        d[o] = k.r; d[o + 1] = k.g; d[o + 2] = k.b; d[o + 3] = 255;
      }
      bctx.putImageData(img, 0, 0);
      this.base = base;
      this.mask = document.createElement('canvas'); this.mask.width = p.cols; this.mask.height = p.rows;
      if (this.highlight != null) this.buildMask(this.highlight);
      this.invalidateOverlay();
      this._kick();
    }
    buildMask(num) {
      const p = this.project; if (!p || !this.mask) return;
      const mctx = this.mask.getContext('2d');
      mctx.clearRect(0, 0, p.cols, p.rows);
      if (num == null) return;
      const img = mctx.createImageData(p.cols, p.rows);
      const d = img.data, T = p.targets, C = p.cells, rgb = this.rgbCache[num - 1];
      if (!rgb) return;
      let any = false;
      for (let i = 0, o = 0; i < T.length; i++, o += 4) {
        if (T[i] === num && C[i] === 0) { d[o] = rgb.r; d[o + 1] = rgb.g; d[o + 2] = rgb.b; d[o + 3] = 255; any = true; }
      }
      if (any) mctx.putImageData(img, 0, 0);
    }
    setHighlight(num) {
      if (num === this.highlight) return;
      this.highlight = num;
      this.buildMask(num);
      this.overlayDirty = true;
      this._kick();
    }
    setOptions(partial) {
      Object.assign(this.opts, partial);
      if ('hints' in partial) this.rebuild();
      if ('grid' in partial || 'numbers' in partial || 'dim' in partial) this.invalidateOverlay();
      this._kick();
    }
    /** Setelah petak berubah (cat/hapus), panggil ini. */
    cellsChanged(...idx) {
      const p = this.project; if (!p || !this.base) return;
      const bctx = this.base.getContext('2d');
      const mctx = this.mask.getContext('2d');
      const T = PW.theme.tokens();
      for (const i of idx) {
        if (!(i >= 0 && i < p.cells.length)) continue;
        const c = p.cells[i], t = p.targets[i];
        let k;
        if (c) k = this.rgbCache[c - 1];
        else if (!t) k = U.hexToRgb(T.cellBlank2);
        else if (this.opts.hints) { const tc = this.rgbCache[t - 1]; const b = U.hexToRgb(T.cellBlank); k = { r: b.r + (tc.r - b.r) * 0.28, g: b.g + (tc.g - b.g) * 0.28, b: b.b + (tc.b - b.b) * 0.28 }; }
        else k = U.hexToRgb(T.cellBlank);
        const x = i % p.cols, y = (i / p.cols) | 0;
        const img = bctx.createImageData(1, 1); img.data[0] = k.r; img.data[1] = k.g; img.data[2] = k.b; img.data[3] = 255;
        bctx.putImageData(img, x, y);
        if (this.highlight != null) mctx.clearRect(x, y, 1, 1);
      }
      this.overlayDirty = true;
      this._kick();
    }

    // ── Overlay (garis grid + angka) ─────────────────────────────────────
    invalidateOverlay() { this.overlayDirty = true; this._kick(); }
    labelFor(num, cellDev, emphasized) {
      const key = num + ':' + cellDev + ':' + (emphasized ? 1 : 0);
      let c = this.labels.get(key);
      if (c) return c;
      c = document.createElement('canvas'); c.width = cellDev; c.height = cellDev;
      const ctx = c.getContext('2d');
      const T = PW.theme.tokens();
      let fill = T.ink;
      if (emphasized) { const hex = this.project.palette[num - 1]; fill = U.inkFor(hex); }
      let fs = Math.round(cellDev * (num >= 1000 ? 0.5 : num >= 100 ? 0.56 : 0.66));
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (;;) {
        ctx.font = '800 ' + fs + 'px ' + '"Nunito", system-ui, sans-serif';
        const w = ctx.measureText(String(num)).width;
        if (w <= cellDev * 0.84 || fs <= 5) break;
        fs -= 1;
      }
      ctx.fillStyle = fill;
      ctx.fillText(String(num), cellDev / 2, cellDev / 2 + cellDev * 0.04);
      if (this.labels.size > 4000) this.labels.clear();
      this.labels.set(key, c);
      return c;
    }
    renderOverlay() {
      const p = this.project; if (!p) return;
      const dpr = this.dpr, octx = this.overlay.getContext('2d');
      const cellDev = Math.round(this.cell * dpr);
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
      if (!this.opts.grid && !this.opts.numbers) { this.overlayDirty = false; return; }
      const T = PW.theme.tokens();
      const col0 = Math.max(0, Math.floor(-this.ox / this.cell)), col1 = Math.min(p.cols - 1, Math.floor((this.W - this.ox) / this.cell));
      const row0 = Math.max(0, Math.floor(-this.oy / this.cell)), row1 = Math.min(p.rows - 1, Math.floor((this.H - this.oy) / this.cell));
      if (col0 > col1 || row0 > row1) return;
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // garis grid (rappa ke piksel device agar tajam)
      if (this.opts.grid && cellDev >= GRID_MIN) {
        octx.fillStyle = T.gridLine;
        const lw = 1 / dpr;
        for (let c = col0; c <= col1 + 1; c++) { const x = Math.round((this.ox + c * this.cell) * dpr) / dpr; octx.fillRect(x, this.oy + row0 * this.cell, lw, (row1 - row0 + 1) * this.cell); }
        for (let r = row0; r <= row1 + 1; r++) { const y = Math.round((this.oy + r * this.cell) * dpr) / dpr; octx.fillRect(this.ox + col0 * this.cell, y, (col1 - col0 + 1) * this.cell, lw); }
      }
      // bingkai luar
      if (cellDev >= GRID_MIN) {
        octx.fillStyle = T.ink;
        const x0 = Math.round((this.ox) * dpr) / dpr, y0 = Math.round((this.oy) * dpr) / dpr;
        const x1 = Math.round((this.ox + p.cols * this.cell) * dpr) / dpr, y1 = Math.round((this.oy + p.rows * this.cell) * dpr) / dpr;
        const bw = Math.max(1, Math.round(2 * dpr / 2)) / dpr;
        octx.fillRect(x0 - bw, y0 - bw, x1 - x0 + 2 * bw, bw);
        octx.fillRect(x0 - bw, y1, x1 - x0 + 2 * bw, bw);
        octx.fillRect(x0 - bw, y0, bw, y1 - y0); octx.fillRect(x1, y0, bw, y1 - y0);
      }
      // angka
      if (this.opts.numbers && cellDev >= LABEL_MIN * Math.min(dpr, 2) * 0.9) {
        const hl = this.highlight, dim = this.opts.dim && hl != null;
        for (let r = row0; r <= row1; r++) {
          for (let c = col0; c <= col1; c++) {
            const i = r * p.cols + c;
            if (p.cells[i] || !p.targets[i]) continue;
            const num = p.targets[i];
            const emph = hl != null && num === hl;
            octx.globalAlpha = emph ? 1 : dim ? 0.3 : 0.92;
            const x = this.ox + c * this.cell, y = this.oy + r * this.cell;
            octx.drawImage(this.labelFor(num, cellDev, emph), Math.round(x * dpr) / dpr, Math.round(y * dpr) / dpr, cellDev / dpr, cellDev / dpr);
          }
        }
        octx.globalAlpha = 1;
      }
      this.overlayDirty = false;
    }

    // ── Bingkai utama ───────────────────────────────────────────────────
    draw() {
      const p = this.project; if (!p || !this.base) return;
      this._needs = false;
      if (this.overlayDirty) this.renderOverlay();
      const ctx = this.ctx, dpr = this.dpr, T = PW.theme.tokens();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = T.board;
      ctx.fillRect(0, 0, this.W, this.H);
      const x0 = Math.round(this.ox * dpr) / dpr, y0 = Math.round(this.oy * dpr) / dpr;
      const w = p.cols * this.cell, h = p.rows * this.cell;
      ctx.drawImage(this.base, x0, y0, w, h);
      if (this.highlight != null && this.mask) {
        const t = performance.now();
        const phase = (t % BLINK_MS) / BLINK_MS;
        const pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2 - Math.PI / 2); // 0..1..0
        ctx.globalAlpha = 0.5 + 0.5 * pulse;
        ctx.drawImage(this.mask, x0, y0, w, h);
        // kilat putih tipis di puncak kedip → efek "menyala"
        if (pulse > 0.82) { ctx.globalAlpha = (pulse - 0.82) / 0.18 * 0.55; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(this.mask, x0, y0, w, h); ctx.globalCompositeOperation = 'source-over'; }
        ctx.globalAlpha = 1;
      }
      ctx.drawImage(this.overlay, 0, 0, this.W, this.H);
      if (this.flashIdx >= 0 && performance.now() < this.flashUntil) {
        const c = this.flashIdx % p.cols, r = (this.flashIdx / p.cols) | 0;
        const sx = Math.round((this.ox + c * this.cell) * dpr) / dpr, sy = Math.round((this.oy + r * this.cell) * dpr) / dpr;
        const lw = Math.max(2, Math.round(2 * dpr)) / dpr;
        ctx.lineWidth = lw; ctx.strokeStyle = T.danger; ctx.strokeRect(sx + lw / 2, sy + lw / 2, this.cell - lw, this.cell - lw);
        this._needs = true;
      } else if (this.flashIdx >= 0) this.flashIdx = -1;
      if (this.hover >= 0 && (this.tool === 'brush' || this.tool === 'eraser')) {
        const c = this.hover % p.cols, r = (this.hover / p.cols) | 0;
        const sx = Math.round((this.ox + c * this.cell) * dpr) / dpr, sy = Math.round((this.oy + r * this.cell) * dpr) / dpr;
        const lw = Math.max(1, Math.round(dpr)) / dpr;
        ctx.lineWidth = lw; ctx.strokeStyle = T.ink; ctx.fillStyle = T.ink;
        ctx.strokeRect(sx + lw / 2, sy + lw / 2, this.cell - lw, this.cell - lw);
        if (this.tool === 'eraser') { const cx = sx + this.cell / 2, cy = sy + this.cell / 2, s = Math.min(this.cell * 0.22, 5); ctx.lineWidth = lw * 1.5; ctx.beginPath(); ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s); ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s); ctx.stroke(); }
      }
    }
    _loop = (t) => {
      this._raf = 0;
      if (!this.project) return;
      const active = this.highlight != null && !document.hidden && !U.reducedMotion();
      const flashing = this.flashIdx >= 0 && t < this.flashUntil;
      if (this._needs || active || flashing) {
        if (!active || t - this._last >= FRAME_MS) { this._last = t; this.draw(); }
      }
      if (active || flashing) this._raf = requestAnimationFrame(this._loop);
    }
    _kick() { this._needs = true; if (!this._raf && this.project && !document.hidden) this._raf = requestAnimationFrame(this._loop); }
    _stop() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = 0; }
    forceDraw() { this.overlayDirty = true; this._kick(); }

    // ── View (zoom / pan) ───────────────────────────────────────────────
    snap() { const d = this.dpr; this.cell = Math.max(1, Math.round(this.cell * d)) / d; }
    fit() {
      this.computeFit();
      const p = this.project; if (!p) return;
      this.cell = this.fitCell;
      this.ox = (this.W - p.cols * this.cell) / 2; this.oy = (this.H - p.rows * this.cell) / 2;
      this.clampView(); this.overlayDirty = true; this._kick();
    }
    /** Atur ukuran petak (px CSS) dengan titik jangkar (ax, ay) tetap. */
    setCell(cell, ax, ay) {
      const p = this.project; if (!p) return;
      if (ax == null) { ax = this.W / 2; ay = this.H / 2; }
      const gx = (ax - this.ox) / this.cell, gy = (ay - this.oy) / this.cell;
      this.cell = U.clamp(cell, this.fitCell, this.maxCell);
      this.ox = ax - gx * this.cell; this.oy = ay - gy * this.cell;
      this.clampView(); this.overlayDirty = true; this._kick();
    }
    zoomBy(factor, ax, ay) { this.setCell(this.cell * factor, ax, ay); }
    /** Langkah zoom tombol: geometris ~1,25× per tingkat (terasa jelas, tidak melompat terlalu jauh). */
    stepCell(dir) {
      const d = this.dpr;
      const dev = Math.round(this.cell * d);
      let next = dir > 0 ? Math.max(dev + 1, Math.round(dev * 1.25)) : Math.max(1, Math.round(dev / 1.25));
      if (dir < 0 && next >= dev) next = dev - 1;
      return U.clamp(next, 1, Math.round(this.maxCell * d)) / d;
    }
    zoomStep(dir, ax, ay) { this.setCell(this.stepCell(dir), ax, ay); }
    panBy(dx, dy) { this.ox += dx; this.oy += dy; this.clampView(); this.overlayDirty = true; this._kick(); }
    clampView() {
      const p = this.project; if (!p || !this.W) return;
      this.cell = U.clamp(this.cell, this.fitCell, this.maxCell);
      const gw = p.cols * this.cell, gh = p.rows * this.cell;
      this.ox = gw <= this.W ? (this.W - gw) / 2 : U.clamp(this.ox, this.W - gw, 0);
      this.oy = gh <= this.H ? (this.H - gh) / 2 : U.clamp(this.oy, this.H - gh, 0);
    }
    /** Simpan/pulihkan view (zoom disimpan sebagai kelipatan fit). */
    saveView(p) { p.zoom = this.cell / (this.fitCell || 1); p.panX = this.ox / (this.fitCell || 1); p.panY = this.oy / (this.fitCell || 1); }
    restoreView(p) {
      if (!(p.zoom > 0)) { this.fit(); return; }
      this.cell = U.clamp(p.zoom * this.fitCell, this.fitCell, this.maxCell);
      this.ox = p.panX * this.fitCell; this.oy = p.panY * this.fitCell;
      this.clampView(); this.overlayDirty = true; this._kick();
    }
    zoomLabel() { return Math.round((this.cell / (this.fitCell || 1)) * 100) + '%'; }
    /** Kilat bingkai merah pada petak (umpan balik salah warna, tidak mengganggu). */
    flashCell(idx, ms) { this.flashIdx = idx; this.flashUntil = performance.now() + (ms || 380); this._kick(); }

    // ── Hitung sel ──────────────────────────────────────────────────────
    /** Koordinat CSS kanvas → indeks petak (dijepit ke grid). inside=false bila di luar. */
    cellAt(x, y) {
      const p = this.project; if (!p) return -1;
      const c = Math.floor((x - this.ox) / this.cell), r = Math.floor((y - this.oy) / this.cell);
      const cc = U.clamp(c, 0, p.cols - 1), rr = U.clamp(r, 0, p.rows - 1);
      return { idx: rr * p.cols + cc, inside: c === cc && r === rr, x: cc, y: rr };
    }
    cellCenter(idx) {
      const p = this.project;
      return { x: this.ox + (idx % p.cols + 0.5) * this.cell, y: this.oy + (((idx / p.cols) | 0) + 0.5) * this.cell };
    }
  }
  PW.Renderer = Renderer;
})();
