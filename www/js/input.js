/* =====================================================================
   PixelWarna — input.js
   Kuas drag (interpolasi antar petak supaya cepat geser tidak melompat),
   cubit untuk zoom, geser dengan tangan/tombol tengah/kanan/spasi, roda,
   ketukan ganda untuk perbesar, dan pintasan keyboard.
   Renderer diberi tahu saat interaksi geser/cubit/roda (setInteracting) agar
   memakai LOD rendah selama gerakan, lalu detail penuh saat berhenti.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util;

  class Input {
    constructor(canvas, renderer, handlers) {
      this.canvas = canvas; this.R = renderer; this.h = handlers;
      this.pointers = new Map();
      this.mode = 'idle';
      this.last = null;           // petak terakhir yang dicat
      this.lastPos = null;
      this.panStart = null;
      this.pinch = null;
      this.space = false;
      this.suppress = false;       // jangan mencati setelah cubit sampai semua jari terangkat
      this.lastTap = { t: 0, x: 0, y: 0 };
      this.wheelTimer = null;
      this.strokeCells = 0;
      this.lastHit = false;
      this._offs = [];
      this.active = false;
    }
    attach() {
      const c = this.canvas, on = (el, ev, fn, o) => this._offs.push(U.on(el, ev, fn, o));
      on(c, 'pointerdown', (e) => this.down(e));
      on(c, 'pointermove', (e) => this.move(e));
      on(c, 'pointerup', (e) => this.up(e));
      on(c, 'pointercancel', (e) => this.up(e, true));
      on(c, 'pointerleave', () => { if (this.mode === 'idle') this.hover(-1); });
      on(c, 'wheel', (e) => this.wheel(e), { passive: false });
      on(c, 'contextmenu', (e) => e.preventDefault());
      on(window, 'keydown', (e) => this.key(e));
      on(window, 'keyup', (e) => { if (e.code === 'Space') this.space = false; });
      on(window, 'blur', () => { this.space = false; this.cancel(); });
      this.active = true;
      return this;
    }
    detach() { this._offs.forEach((f) => f()); this._offs = []; this.active = false; this.cancel(); this.pointers.clear(); clearTimeout(this.wheelTimer); }
    local(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    isPanButton(e) { return this.R.tool === 'hand' || this.space || e.button === 1 || e.button === 2; }

    cancel() {
      const wasPaint = this.mode === 'paint';
      this.mode = 'idle'; this.last = null; this.lastPos = null; this.pinch = null; this.panStart = null;
      if (this.R) this.R.setInteracting(false);
      if (wasPaint) this.endStroke();
    }
    endStroke() {
      const n = this.strokeCells; this.strokeCells = 0;
      if (this.h.onStrokeEnd) this.h.onStrokeEnd(n);
    }
    hover(idx) { if (this.R.hover !== idx) { this.R.hover = idx; this.R._kick(); } }

    down(e) {
      if (!this.R.project) return;
      const p = this.local(e);
      try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
      this.pointers.set(e.pointerId, p);
      PW.audio.unlock();
      if (this.pointers.size === 2) {
        // jari kedua: hentikan goresan, mulai cubit
        this.cancel();
        this.suppress = true;
        const pts = [...this.pointers.values()];
        this.pinch = { d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1, cell0: this.R.cell, mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }, gx: 0, gy: 0 };
        const g = (this.pinch.mid.x - this.R.ox) / this.R.cell, h = (this.pinch.mid.y - this.R.oy) / this.R.cell;
        this.pinch.gx = g; this.pinch.gy = h;
        this.mode = 'pinch';
        this.R.setInteracting(true);
        return;
      }
      if (this.pointers.size > 2) return;
      if (this.mode !== 'idle') return;
      if (this.isPanButton(e)) {
        this.mode = 'pan'; this.panStart = p; this.lastPos = p;
        this.canvas.parentElement.classList.add('is-panning');
        this.R.setInteracting(true);
        return;
      }
      if (this.suppress) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      // Ketukan ganda → perbesar satu tingkat di titik itu. Hanya bila ketukan pertama
      // TIDAK mencat apa pun (agar ketukan cepat saat mewarnai tidak tertelan zoom).
      const now = performance.now();
      const near = Math.hypot(p.x - this.lastTap.x, p.y - this.lastTap.y) < 28;
      if (near && now - this.lastTap.t < 320 && !this.lastTap.hit) { this.lastTap.t = 0; this.R.zoomStep(1, p.x, p.y); this.mode = 'tap'; return; }
      this.lastTap = { t: now, x: p.x, y: p.y, hit: false };
      this.mode = 'paint';
      this.last = null;
      this.lastHit = false;
      this.apply(p.x, p.y);
      this.lastTap.hit = this.lastHit;
    }
    move(e) {
      if (!this.R.project) return;
      const p = this.local(e);
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
      if (e.pointerType === 'mouse' && this.mode === 'idle') { this.hover(this.R.cellAt(p.x, p.y).inside ? this.R.cellAt(p.x, p.y).idx : -1); }
      if (this.mode === 'paint') this.apply(p.x, p.y);
      else if (this.mode === 'pan' && this.lastPos) { this.R.panBy(p.x - this.lastPos.x, p.y - this.lastPos.y); this.lastPos = p; }
      else if (this.mode === 'pinch' && this.pinch && this.pointers.size >= 2) {
        const pts = [...this.pointers.values()];
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        // jaga titik grid yang ada di tengah tetap di bawah jari
        this.R.setCell(this.pinch.cell0 * (d / this.pinch.d0), mid.x, mid.y);
        this.R.ox = mid.x - this.pinch.gx * this.R.cell; this.R.oy = mid.y - this.pinch.gy * this.R.cell;
        this.R.clampView(); this.R.viewDirty = true; this.R._kick();
        const g = (mid.x - this.R.ox) / this.R.cell, h = (mid.y - this.R.oy) / this.R.cell;
        this.pinch.gx = g; this.pinch.gy = h; this.pinch.cell0 = this.R.cell; this.pinch.d0 = d;
      }
    }
    up(e, canceled) {
      this.pointers.delete(e.pointerId);
      this.canvas.parentElement.classList.remove('is-panning');
      if (this.mode === 'pinch') {
        if (this.pointers.size < 2) {
          this.pinch = null;
          this.R.snap(); this.R.setInteracting(false); this.R._kick();
          this.mode = 'idle';
        }
        if (this.pointers.size === 0) this.suppress = false;
        return;
      }
      if (this.pointers.size === 0) {
        const wasPaint = this.mode === 'paint', wasPan = this.mode === 'pan';
        this.mode = 'idle'; this.last = null;
        this.suppress = false;
        this.R.setInteracting(false);
        if (wasPaint) this.endStroke();
        if (wasPan && this.h.onViewChange) this.h.onViewChange();
        if (e.pointerType === 'mouse') this.hover(-1);
      }
    }
    /** Cat/hapus petak di (x,y) dan semua petak di garis dari petak sebelumnya. */
    apply(x, y) {
      const R = this.R, p = R.project;
      const hit = R.cellAt(x, y);
      const first = this.last == null;
      if (first) { this.last = hit; this.applyCell(hit.idx); this.strokeCells++; }
      else if (hit.idx !== this.last.idx) {
        // Bresenham di koordinat petak: tidak ada celah saat geser cepat
        let x0 = this.last.x, y0 = this.last.y; const x1 = hit.x, y1 = hit.y;
        const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
        let err = dx + dy, guard = 0;
        for (;;) {
          if (!(x0 === this.last.x && y0 === this.last.y)) { this.applyCell(y0 * p.cols + x0); this.strokeCells++; }
          if (x0 === x1 && y0 === y1 || ++guard > 100000) break;
          const e2 = 2 * err;
          if (e2 >= dy) { err += dy; x0 += sx; }
          if (e2 <= dx) { err += dx; y0 += sy; }
        }
        this.last = hit;
      }
    }
    applyCell(idx) {
      if (!!this.h.paintCell(idx)) this.lastHit = true;
    }

    wheel(e) {
      if (!this.R.project) return;
      e.preventDefault();
      const p = this.local(e);
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018));
      this.R.setInteracting(true);
      this.R.zoomBy(U.clamp(factor, 0.5, 2), p.x, p.y);
      clearTimeout(this.wheelTimer);
      this.wheelTimer = setTimeout(() => { this.R.snap(); this.R.setInteracting(false); this.R._kick(); this.h.onViewChange && this.h.onViewChange(); }, 140);
    }
    key(e) {
      if (!this.active || !this.R.project || e.target.matches('input, textarea, select')) return;
      if (PW.UI.modalCount()) return;
      const h = this.h;
      switch (e.key) {
        case '+': case '=': e.preventDefault(); this.R.zoomStep(1); h.onViewChange && h.onViewChange(); break;
        case '-': case '_': e.preventDefault(); this.R.zoomStep(-1); h.onViewChange && h.onViewChange(); break;
        case '0': e.preventDefault(); this.R.fit(); h.onViewChange && h.onViewChange(); break;
        case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
          e.preventDefault();
          const step = e.shiftKey ? 160 : 48;
          this.R.panBy(e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0, e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0);
          h.onViewChange && h.onViewChange();
          break;
        }
        case ' ': this.space = true; if (!e.repeat) e.preventDefault(); break;
        case 'b': case 'B': h.setTool && h.setTool('brush'); break;
        case 'h': case 'H': h.setTool && h.setTool('hand'); break;
        default:
          if (/^[1-9]$/.test(e.key)) h.onNumberKey && h.onNumberKey(+e.key);
      }
    }
  }
  PW.Input = Input;
})();
