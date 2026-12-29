/* =====================================================================
   PixelWarna — renderer.js
   Renderer bertingkat detail (LOD) dengan cache viewport.
     base   (resolusi grid, 1px = 1 petak)  → warna petak, digambar sekali
     mask   (resolusi grid)                 → petak bernomor terpilih, berkedip
     view   (ukuran viewport, cache)        → papan + base + garis grid + angka
   Tiap bingkai: view (1 salinan) → mask berdenyut → kursor/kilat.
   LOD: nomor hanya digambar bila petak cukup besar dan jumlah petak tampak
   masih dalam anggaran; saat cubit/roda hanya warna + grid; petak di luar
   layar tidak diproses. Menggeser memakai cache (hanya strip yang baru
   terbuka yang digambar ulang); mewarnai hanya menggambar ulang petaknya.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util;
  const LABEL_MIN = 10.5;      // px CSS minimum petak agar nomor terbaca
  const GRID_MIN = 5;          // px CSS minimum petak agar garis grid digambar
  const BLINK_MS = 1100;
  const FRAME_MS = 33;         // ~30fps untuk kedip: cukup halus, hemat baterai
  const BUDGET_TOUCH = 4200;   // batas petak tampak untuk menggambar nomor (ponsel)
  const BUDGET_DESKTOP = 16000;
  const FAST_LABELS = 4000;    // saat interaksi di desktop, nomor tetap digambar bila sedikit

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
      this.safeBottom = 0;     // tinggi tray alat di bawah (px CSS): area "pas" tidak menimpa tray
      this.touch = U.isTouch();
      this.labels = new Map();
      this.base = null; this.mask = null;
      this.view = document.createElement('canvas');
      this.vox = NaN; this.voy = NaN;    // offset grid saat cache view terakhir konsisten
      this.viewLod = null;
      this.dirty = [];        // persegi (px CSS) yang berubah sejak cache terakhir
      this.viewDirty = true;  // cache harus digambar ulang seluruhnya
      this.interacting = false;   // cubit / roda / geser sedang berlangsung
      this._raf = 0; this._last = 0; this._needs = true;
      this._sized = false;
      this.tool = 'brush';
      this.rgbCache = null; this.rgbStr = null; this.hintStr = null;
      this.flashIdx = -1; this.flashUntil = 0;
      this._offTheme = null;
      this._offVis = null;
      this._ro = null;
    }

    // ── Siklus ───────────────────────────────────────────────────────────
    attach(p) {
      this.project = p;
      this.rgbCache = p.palette.map(U.hexToRgb);
      this.rgbStr = this.rgbCache.map((c) => 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')');
      this.hintStr = null;
      this.labels.clear();
      if (!this._offTheme) {
        this._offTheme = PW.theme.onChange(() => { this.hintStr = null; this.labels.clear(); this.rebuild(); });
        this._offVis = U.on(document, 'visibilitychange', () => { if (document.hidden) this._stop(); else this._kick(); });
      }
      // ukuran kanvas berubah (palet bertambah, rotasi, jendela) → langsung diukung di sini
      if (!this._ro && typeof ResizeObserver !== 'undefined') {
        this._ro = new ResizeObserver(() => { if (this.project) this.resize(); });
        this._ro.observe(this.canvas);
      }
      this.rebuild();
    }
    detach() {
      this.project = null;
      this._stop();
      if (this._ro) { this._ro.disconnect(); this._ro = null; }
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
      this.view.width = this.canvas.width; this.view.height = this.canvas.height;
      this.vox = NaN; this.viewDirty = true;
      const oldFit = this.fitCell;
      const wasFit = this._sized && Math.abs(this.cell - oldFit) < 1e-6;
      this.computeFit();
      if (!this._sized || wasFit) { this.fit(); this._sized = true; }
      else { this.cell = U.clamp(this.cell, this.fitCell, this.maxCell); this.ox = W / 2 - gx * this.cell; this.oy = H / 2 - gy * this.cell; this.clampView(); }
      this.viewDirty = true;
      this._kick();
      return true;
    }
    computeFit() {
      const p = this.project; if (!p) return;
      const availH = Math.max(24, this.H - this.safeBottom - 8);
      this.fitCell = Math.max(0.25, Math.min((this.W - 8) / p.cols, availH / p.rows));
    }
    /** Offset grid yang rata ke piksel perangkat (agar geser/zoom tajam & cache konsisten). */
    sx() { return Math.round(this.ox * this.dpr) / this.dpr; }
    sy() { return Math.round(this.oy * this.dpr) / this.dpr; }

    // ── Kanvas dasar & mask ─────────────────────────────────────────────
    _cellColor(c, t, T) {
      if (c) return this.rgbStr[c - 1];
      if (!t) return T.cellBlank2;
      if (!this.opts.hints) return T.cellBlank;
      if (!this.hintStr) this.hintStr = this.rgbCache.map((tc) => { const b = U.hexToRgb(PW.theme.tokens().cellBlank); return 'rgb(' + Math.round(b.r + (tc.r - b.r) * 0.28) + ',' + Math.round(b.g + (tc.g - b.g) * 0.28) + ',' + Math.round(b.b + (tc.b - b.b) * 0.28) + ')'; });
      return this.hintStr[t - 1];
    }
    rebuild() {
      const p = this.project; if (!p) return;
      const n = p.cells.length;
      const base = document.createElement('canvas'); base.width = p.cols; base.height = p.rows;
      const bctx = base.getContext('2d');
      const img = bctx.createImageData(p.cols, p.rows);
      const d = img.data, T = PW.theme.tokens();
      for (let i = 0; i < n; i++) {
        const o = i * 4, t = p.targets[i], c = p.cells[i];
        let k;
        if (c) k = this.rgbCache[c - 1];
        else if (!t) k = U.hexToRgb(T.cellBlank2);
        else if (this.opts.hints) { const tc = this.rgbCache[t - 1], b = U.hexToRgb(T.cellBlank); k = { r: b.r + (tc.r - b.r) * 0.28, g: b.g + (tc.g - b.g) * 0.28, b: b.b + (tc.b - b.b) * 0.28 }; }
        else k = U.hexToRgb(T.cellBlank);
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
      this.viewDirty = true;   // nomor petak lain berubah redup/tebal → cache digambar ulang
      this._kick();
    }
    setOptions(partial) {
      Object.assign(this.opts, partial);
      if ('hints' in partial) { this.hintStr = null; this.rebuild(); }
      if ('grid' in partial || 'numbers' in partial || 'dim' in partial) this.invalidateOverlay();
      this._kick();
    }
    /** Tampilan berubah (opsi, sorotan, tema) → cache digambar ulang seluruhnya. */
    invalidateOverlay() { this.viewDirty = true; this._kick(); }
    /** Setelah petak berubah (cat), panggil ini — hanya petaknya yang digambar ulang. */
    cellsChanged(...idx) {
      const p = this.project; if (!p || !this.base) return;
      const bctx = this.base.getContext('2d');
      const mctx = this.mask.getContext('2d');
      const T = PW.theme.tokens(), cell = this.cell, ox = this.sx(), oy = this.sy(), pad = 3;
      for (const i of idx) {
        if (!(i >= 0 && i < p.cells.length)) continue;
        const c = p.cells[i], t = p.targets[i];
        const x = i % p.cols, y = (i / p.cols) | 0;
        bctx.fillStyle = this._cellColor(c, t, T);
        bctx.fillRect(x, y, 1, 1);
        if (this.highlight != null) mctx.clearRect(x, y, 1, 1);
        this.dirty.push([ox + x * cell - pad, oy + y * cell - pad, ox + (x + 1) * cell + pad, oy + (y + 1) * cell + pad]);
      }
      this._kick();
    }

    // ── LOD ─────────────────────────────────────────────────────────────
    /** Rentang petak yang tampak (di luar itu tidak diproses sama sekali). */
    visibleRange() {
      const p = this.project, cell = this.cell, ox = this.sx(), oy = this.sy();
      const col0 = Math.max(0, Math.floor(-ox / cell)), col1 = Math.min(p.cols - 1, Math.floor((this.W - ox) / cell));
      const row0 = Math.max(0, Math.floor(-oy / cell)), row1 = Math.min(p.rows - 1, Math.floor((this.H - oy) / cell));
      return { col0, col1, row0, row1 };
    }
    /** Keputusan LOD: {grid, labels}. Zoom jauh / petak terlalu banyak → hanya warna. */
    _lod() {
      const p = this.project; if (!p) return { grid: false, labels: false };
      const r = this.visibleRange();
      const grid = this.opts.grid && this.cell >= GRID_MIN;
      if (!this.opts.numbers || this.cell < LABEL_MIN || r.col1 < r.col0 || r.row1 < r.row0) return { grid, labels: false };
      const visible = (r.col1 - r.col0 + 1) * (r.row1 - r.row0 + 1);
      const est = p.total ? visible * (p.total - p.painted) / p.total : visible;   // perkiraan nomor yang perlu digambar
      const budget = this.touch ? BUDGET_TOUCH : BUDGET_DESKTOP;
      const labels = est <= budget && (!this.interacting || (!this.touch && est <= FAST_LABELS));
      return { grid, labels };
    }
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
    /**
     * Gambar satu region cache view (papan, warna petak, grid, bingkai, nomor) —
     * hanya sel area [x0,x1)×[y0,y1) px CSS yang disentuh; sel lain tidak diproses.
     */
    _paintRegion(ctx, x0, y0, x1, y1, lod) {
      const p = this.project, dpr = this.dpr, T = PW.theme.tokens(), cell = this.cell;
      x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
      x1 = Math.min(this.W, Math.ceil(x1)); y1 = Math.min(this.H, Math.ceil(y1));
      if (x1 <= x0 || y1 <= y0) return;
      const ox = this.sx(), oy = this.sy();
      ctx.save();
      ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = T.board; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.drawImage(this.base, 0, 0, p.cols, p.rows, ox, oy, p.cols * cell, p.rows * cell);
      const col0 = Math.max(0, Math.floor((x0 - ox) / cell)), col1 = Math.min(p.cols - 1, Math.floor((x1 - 1e-6 - ox) / cell));
      const row0 = Math.max(0, Math.floor((y0 - oy) / cell)), row1 = Math.min(p.rows - 1, Math.floor((y1 - 1e-6 - oy) / cell));
      if (col0 > col1 || row0 > row1) { ctx.restore(); return; }
      // garis grid (rappa ke piksel device agar tajam)
      if (lod.grid) {
        ctx.fillStyle = T.gridLine;
        const lw = 1 / dpr;
        for (let c = col0; c <= col1 + 1; c++) { const x = Math.round((ox + c * cell) * dpr) / dpr; ctx.fillRect(x, oy + row0 * cell, lw, (row1 - row0 + 1) * cell); }
        for (let r = row0; r <= row1 + 1; r++) { const y = Math.round((oy + r * cell) * dpr) / dpr; ctx.fillRect(ox + col0 * cell, y, (col1 - col0 + 1) * cell, lw); }
        // bingkai luar
        ctx.fillStyle = T.ink;
        const bx0 = Math.round(ox * dpr) / dpr, by0 = Math.round(oy * dpr) / dpr;
        const bx1 = Math.round((ox + p.cols * cell) * dpr) / dpr, by1 = Math.round((oy + p.rows * cell) * dpr) / dpr;
        const bw = Math.max(1, Math.round(2 * dpr / 2)) / dpr;
        if (by0 >= y0 - bw && by0 <= y1 + bw) ctx.fillRect(bx0 - bw, by0 - bw, bx1 - bx0 + 2 * bw, bw);
        if (by1 >= y0 - bw && by1 <= y1 + bw) ctx.fillRect(bx0 - bw, by1, bx1 - bx0 + 2 * bw, bw);
        if (bx0 >= x0 - bw && bx0 <= x1 + bw) ctx.fillRect(bx0 - bw, by0, bw, by1 - by0);
        if (bx1 >= x0 - bw && bx1 <= x1 + bw) ctx.fillRect(bx1, by0, bw, by1 - by0);
      }
      // nomor petak (hanya petak kosong yang tampak)
      if (lod.labels) {
        const hl = this.highlight, dim = this.opts.dim && hl != null, cellDev = Math.max(8, Math.round(cell * dpr));
        for (let r = row0; r <= row1; r++) {
          for (let c = col0; c <= col1; c++) {
            const i = r * p.cols + c;
            if (p.cells[i] || !p.targets[i]) continue;
            const num = p.targets[i];
            const emph = hl != null && num === hl;
            ctx.globalAlpha = emph ? 1 : dim ? 0.3 : 0.92;
            ctx.drawImage(this.labelFor(num, cellDev, emph), Math.round((ox + c * cell) * dpr) / dpr, Math.round((oy + r * cell) * dpr) / dpr, cellDev / dpr, cellDev / dpr);
          }
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    /** Selaraskan cache view dengan tampilan sekarang (penuh / strip geser / petak berubah). */
    _updateView() {
      const vctx = this.view.getContext('2d'), dpr = this.dpr;
      vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      vctx.imageSmoothingEnabled = false;
      const lod = this._lod();
      if (this.viewDirty || !this.viewLod || lod.grid !== this.viewLod.grid || lod.labels !== this.viewLod.labels || !Number.isFinite(this.vox)) {
        this._paintRegion(vctx, 0, 0, this.W, this.H, lod);
        this.dirty.length = 0; this.viewDirty = false; this.viewLod = lod;
      } else {
        const dx = this.sx() - this.vox, dy = this.sy() - this.voy;
        if (dx || dy) this._shiftView(vctx, dx, dy, lod);
        for (let i = 0; i < this.dirty.length; i++) { const r = this.dirty[i]; this._paintRegion(vctx, r[0], r[1], r[2], r[3], lod); }
        this.dirty.length = 0;
      }
      this.vox = this.sx(); this.voy = this.sy();
    }
    /** Menggeser: cache lama disalin bergeser, hanya strip yang baru terbuka yang digambar. */
    _shiftView(vctx, dx, dy, lod) {
      const dpr = this.dpr, sdx = Math.round(dx * dpr), sdy = Math.round(dy * dpr);   // piksel device (dibulatkan)
      if (Math.abs(sdx) >= this.view.width || Math.abs(sdy) >= this.view.height) { this.viewDirty = true; return; }
      vctx.setTransform(1, 0, 0, 1, 0, 0);
      if (sdx || sdy) vctx.drawImage(this.view, sdx, sdy);   // salin diri (browser membuat snapshot)
      vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const e = 1 / dpr;
      if (sdx > 0) this._paintRegion(vctx, 0, 0, sdx / dpr + e, this.H, lod);
      else if (sdx < 0) this._paintRegion(vctx, this.W + sdx / dpr - e, 0, this.W, this.H, lod);
      if (sdy > 0) this._paintRegion(vctx, 0, 0, this.W, sdy / dpr + e, lod);
      else if (sdy < 0) this._paintRegion(vctx, 0, this.H + sdy / dpr - e, this.W, this.H, lod);
    }

    // ── Bingkai utama ───────────────────────────────────────────────────
    draw() {
      const p = this.project; if (!p || !this.base) return;
      this._needs = false;
      this._updateView();
      const ctx = this.ctx, dpr = this.dpr, T = PW.theme.tokens();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.view, 0, 0, this.W, this.H);
      if (this.highlight != null && this.mask) {
        const x0 = this.sx(), y0 = this.sy(), w = p.cols * this.cell, h = p.rows * this.cell;
        const phase = ((performance.now() % BLINK_MS) / BLINK_MS);
        const pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2 - Math.PI / 2); // 0..1..0
        ctx.globalAlpha = 0.5 + 0.5 * pulse;
        ctx.drawImage(this.mask, x0, y0, w, h);
        // kilat putih tipis di puncak kedip → efek "menyala"
        if (pulse > 0.82) { ctx.globalAlpha = (pulse - 0.82) / 0.18 * 0.55; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(this.mask, x0, y0, w, h); ctx.globalCompositeOperation = 'source-over'; }
        ctx.globalAlpha = 1;
      }
      if (this.flashIdx >= 0 && performance.now() < this.flashUntil) {
        const c = this.flashIdx % p.cols, r = (this.flashIdx / p.cols) | 0;
        const sx = Math.round((this.sx() + c * this.cell) * dpr) / dpr, sy = Math.round((this.sy() + r * this.cell) * dpr) / dpr;
        const lw = Math.max(2, Math.round(2 * dpr)) / dpr;
        ctx.lineWidth = lw; ctx.strokeStyle = T.danger; ctx.strokeRect(sx + lw / 2, sy + lw / 2, this.cell - lw, this.cell - lw);
        this._needs = true;
      } else if (this.flashIdx >= 0) this.flashIdx = -1;
      if (this.hover >= 0 && this.tool === 'brush') {
        const c = this.hover % p.cols, r = (this.hover / p.cols) | 0;
        const sx = Math.round((this.sx() + c * this.cell) * dpr) / dpr, sy = Math.round((this.sy() + r * this.cell) * dpr) / dpr;
        const lw = Math.max(1, Math.round(dpr)) / dpr;
        ctx.lineWidth = lw; ctx.strokeStyle = T.ink;
        ctx.strokeRect(sx + lw / 2, sy + lw / 2, this.cell - lw, this.cell - lw);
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
    forceDraw() { this.viewDirty = true; this._kick(); }
    /** Interaksi geser/cubit/roda sedang berlangsung → LOD rendah (tanpa nomor) agar licin. */
    setInteracting(on) {
      on = !!on;
      if (on === this.interacting) return;
      this.interacting = on;
      this._kick();
    }
    /** Dipakai game.js: tinggi tray alat di bawah kanvas (px CSS), agar tampilan "pas" menimpanya. */
    setSafeBottom(px) {
      px = Math.max(0, +px || 0);
      if (px === this.safeBottom) return;
      this.safeBottom = px;
      if (!this.project) return;
      this.computeFit();
      const wasFit = Math.abs(this.cell - this._lastFit) < 1e-6;
      if (wasFit) this.fit(); else { this.clampView(); this.viewDirty = true; this._kick(); }
    }
    get overlayDirty() { return this.viewDirty; }
    set overlayDirty(v) { this.viewDirty = !!v; if (v) this._kick(); }

    // ── View (zoom / pan) ───────────────────────────────────────────────
    snap() { const d = this.dpr; this.cell = Math.max(1, Math.round(this.cell * d)) / d; this.viewDirty = true; }
    fit() {
      this.computeFit();
      const p = this.project; if (!p) return;
      this._lastFit = this.fitCell;
      this.cell = this.fitCell;
      this.ox = (this.W - p.cols * this.cell) / 2; this.oy = (this.H - this.safeBottom - p.rows * this.cell) / 2;
      this.clampView(); this.viewDirty = true; this._kick();
    }
    /** Atur ukuran petak (px CSS) dengan titik jangkar (ax, ay) tetap. */
    setCell(cell, ax, ay) {
      const p = this.project; if (!p) return;
      if (ax == null) { ax = this.W / 2; ay = this.H / 2; }
      const gx = (ax - this.ox) / this.cell, gy = (ay - this.oy) / this.cell;
      this.cell = U.clamp(cell, this.fitCell, this.maxCell);
      this.ox = ax - gx * this.cell; this.oy = ay - gy * this.cell;
      this.clampView(); this.viewDirty = true; this._kick();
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
    panBy(dx, dy) { this.ox += dx; this.oy += dy; this.clampView(); this._kick(); }
    clampView() {
      const p = this.project; if (!p || !this.W) return;
      this.cell = U.clamp(this.cell, this.fitCell, this.maxCell);
      const gw = p.cols * this.cell, gh = p.rows * this.cell;
      this.ox = gw <= this.W ? (this.W - gw) / 2 : U.clamp(this.ox, this.W - gw, 0);
      // ruang bawah untuk tray alat: gambar boleh didorong ke atas sampai baris terakhir terlihat di atas tray
      const avail = this.H - this.safeBottom;
      this.oy = gh <= avail ? (avail - gh) / 2 : U.clamp(this.oy, avail - gh, 0);
    }
    /** Simpan/pulihkan view (zoom disimpan sebagai kelipatan fit). */
    saveView(p) { p.zoom = this.cell / (this.fitCell || 1); p.panX = this.ox / (this.fitCell || 1); p.panY = this.oy / (this.fitCell || 1); }
    restoreView(p) {
      if (!(p.zoom > 0)) { this.fit(); return; }
      this.cell = U.clamp(p.zoom * this.fitCell, this.fitCell, this.maxCell);
      this.ox = p.panX * this.fitCell; this.oy = p.panY * this.fitCell;
      this.clampView(); this.viewDirty = true; this._kick();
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
    /** Info LOD untuk QA. */
    lodInfo() {
      const lod = this._lod();
      return { cell: this.cell, grid: lod.grid, labels: lod.labels, interacting: this.interacting, viewLod: this.viewLod, dirty: this.dirty.length, viewDirty: this.viewDirty, W: this.W, H: this.H, dpr: this.dpr };
    }
  }
  PW.Renderer = Renderer;
})();
