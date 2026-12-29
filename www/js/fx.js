/* =====================================================================
   PixelWarna — fx.js
   Konfeti piksel saat 100% dan modal timelapse (memutar ulang urutan
   mewarnai pemain) + mode "bandingkan" sebelum/sesudah dengan pembagi geser.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine, UI = PW.UI;

  // ── Konfeti ──────────────────────────────────────────────────────────
  let fxRaf = 0, particles = [], fxRunning = false, fxResolve = null, fxEnd = 0;
  function confetti(opts) {
    opts = opts || {};
    const c = document.getElementById('fx-canvas');
    if (!c || U.reducedMotion()) return Promise.resolve(false);
    if (fxRunning) { fxEnd = Math.max(fxEnd, performance.now() + (opts.duration || 2400)); return Promise.resolve(true); }
    const ctx = c.getContext('2d');
    const dpr = U.dpr(), W = window.innerWidth, H = window.innerHeight;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const colors = (opts.colors && opts.colors.length ? opts.colors : [PW.theme.tokens().accent, PW.theme.tokens().mark, PW.theme.tokens().ok, '#4d9de0', '#c94c8c']).map(U.hexToRgb);
    const rnd = Math.random;
    const n = opts.count || 160;
    for (let i = 0; i < n; i++) {
      const fromLeft = i % 2 === 0;
      // meriam kiri menembak ke kanan-atas, kanan ke kiri-atas (menuju tengah layar)
      const angle = fromLeft ? -Math.PI / 2 + 0.25 + rnd() * 0.5 : -Math.PI / 2 - 0.25 - rnd() * 0.5;
      const speed = 900 + rnd() * 900;
      particles.push({
        x: fromLeft ? W * (0.02 + rnd() * 0.12) : W * (0.86 + rnd() * 0.12), y: H * 0.95,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        size: 6 + Math.floor(rnd() * 7), color: colors[Math.floor(rnd() * colors.length)],
        rot: rnd() * Math.PI, vr: (rnd() - 0.5) * 8, life: 1.6 + rnd() * 1.4, t: 0, long: rnd() < 0.3
      });
    }
    fxRunning = true;
    fxEnd = performance.now() + (opts.duration || 2400);
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      let alive = 0;
      for (const p of particles) {
        if (p.t >= p.life) continue;
        p.t += dt; p.vy += 1500 * dt; p.vx *= 0.995; p.vy *= 0.995;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.y > H + 40) { p.t = p.life; continue; }
        alive++;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        const s = p.size, k = p.t / p.life;
        ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
        ctx.fillStyle = 'rgb(' + p.color.r + ',' + p.color.g + ',' + p.color.b + ')';
        if (p.long) ctx.fillRect(-s / 2, -s / 6, s, s / 3); else ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (now < fxEnd && alive > 0) fxRaf = requestAnimationFrame(step);
      else { fxRunning = false; particles = []; ctx.clearRect(0, 0, W, H); if (fxResolve) { const r = fxResolve; fxResolve = null; r(true); } }
    };
    fxRaf = requestAnimationFrame(step);
    return new Promise((r) => { fxResolve = r; });
  }
  function stopConfetti() { if (fxRaf) cancelAnimationFrame(fxRaf); fxRaf = 0; fxRunning = false; particles = []; const c = document.getElementById('fx-canvas'); if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height); }

  // ── Timelapse / bandingkan ──────────────────────────────────────────
  function openTimelapse(p, opts) {
    opts = opts || {};
    const list = E.playbackList(p);
    const T = PW.theme.tokens();
    const settings = PW.settings.get();
    const state = { mode: 'tl', k: 0, drawn: 0, playing: false, speed: opts.speed || settings.timelapseSpeed || 1, last: 0, raf: 0, split: 0.5, usePhoto: false };
    const duration1 = U.clamp(list.length / 450, 4, 18);   // detik pada kecepatan 1×

    const src = document.createElement('canvas'); src.width = p.cols; src.height = p.rows;
    const sctx = src.getContext('2d');
    const blank = document.createElement('canvas'); blank.width = p.cols; blank.height = p.rows;
    const bctx = blank.getContext('2d');
    const full = document.createElement('canvas'); full.width = p.cols; full.height = p.rows;
    full.getContext('2d').putImageData(E.imageData(p, {}), 0, 0);
    const rgb = p.palette.map(U.hexToRgb);
    const bc = U.hexToRgb(T.cellBlank), tc = {};
    function paintBlank(ctx) {
      // "belum diwarnai": petak kosong dengan rintisan warna target yang sangat samar
      const img = ctx.createImageData(p.cols, p.rows); const d = img.data;
      for (let i = 0, o = 0; i < p.targets.length; i++, o += 4) {
        const t = p.targets[i];
        if (!t) continue;
        let k = bc;
        if (t && p.cells[i] === 0) { const c = rgb[t - 1]; k = { r: bc.r + (c.r - bc.r) * 0.18, g: bc.g + (c.g - bc.g) * 0.18, b: bc.b + (c.b - bc.b) * 0.18 }; }
        else if (p.cells[i]) k = rgb[p.cells[i] - 1];
        d[o] = k.r; d[o + 1] = k.g; d[o + 2] = k.b; d[o + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }
    paintBlank(sctx); paintBlank(bctx);
    let photo = null;
    if (typeof p.sourcePreview === 'string' && /^data:image\//.test(p.sourcePreview)) { photo = new Image(); photo.src = p.sourcePreview; }   // hanya data-URL, bukan URL jaringan
    const wrap = U.el('div.tl__wrap');
    const canvas = U.el('canvas'); canvas.width = p.cols; canvas.height = p.rows;
    wrap.appendChild(canvas);
    const splitEl = U.el('div.tl__split', { hidden: true }, [U.el('div.tl__knob', { html: PW.icons.markup('swap') })]);
    const badgeBefore = U.el('span.badge.tl__badge', { hidden: true, text: 'Sebelum' }); wrap.appendChild(badgeBefore);
    const badgeAfter = U.el('span.badge.badge--ok.tl__badge', { hidden: true, text: 'Sesudah' }); wrap.appendChild(badgeAfter);
    wrap.appendChild(splitEl);
    const tab = (label, mode) => U.el('button.seg__opt', { type: 'button', role: 'radio', 'aria-checked': 'false', text: label, onclick: () => setMode(mode) });
    const tabs = U.el('div.seg.tl__tabs', { role: 'radiogroup', 'aria-label': 'Mode tampilan' }, [tab('Timelapse', 'tl'), tab('Bandingkan', 'cmp')]);
    const playBtn = UI.button(opts.autoplay ? 'Jeda' : 'Putar', opts.autoplay ? 'pause' : 'play', 'btn--secondary btn--sm');
    const restartBtn = UI.button('Ulangi', 'replay', 'btn--secondary btn--sm');
    const speedRange = U.el('input.range.tl__speed', { type: 'range', min: 0, max: 13, step: 1, 'aria-label': 'Kecepatan timelapse' });
    const speedVal = U.el('span.range-val', { text: '1×' });
    const time = U.el('span.tl__time', { text: '0%' });
    const seek = U.el('input.range.tl__seek', { type: 'range', min: 0, max: 1000, step: 1, value: 0, 'aria-label': 'Posisi timelapse' });
    const photoCheck = p.sourcePreview ? U.el('label.check.check--switch', null, [U.el('input', { type: 'checkbox' }), U.el('span.check__box'), 'Bandingkan dengan foto asli']) : null;
    const speedRow = U.el('div.tl__speed-row', null, [U.el('span.tl__speed-label', { text: 'Kecepatan' }), speedRange, speedVal]);
    const controls = U.el('div.tl__controls', null, [playBtn, restartBtn, time, speedRow]);
    const photoRow = photoCheck ? U.el('div.row', { style: { marginTop: '4px' } }, [photoCheck]) : null;
    const body = U.el('div.tl', null, [tabs, wrap, seek, controls, photoRow]);
    // kecepatan: tingkat diskrit 0.25× … 32×
    const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32];
    const nearestSpeed = (v) => { let bi = 0, bd = Infinity; SPEEDS.forEach((s, i) => { const d = Math.abs(Math.log(s / v)); if (d < bd) { bd = d; bi = i; } }); return bi; };
    speedRange.min = 0; speedRange.max = SPEEDS.length - 1; speedRange.step = 1;
    const fmtSpeed = (s) => (s >= 10 ? Math.round(s) : s) + '×';
    speedRange.value = nearestSpeed(state.speed);
    state.speed = SPEEDS[+speedRange.value];
    speedVal.textContent = fmtSpeed(state.speed);

    let fit = { w: 160, h: 160, dpr: 1 };
    function layout() {
      const r = wrap.getBoundingClientRect();
      const maxW = Math.max(80, r.width || 300), maxH = Math.max(80, r.height || 220);
      fit.dpr = U.dpr();
      const s = Math.min(maxW / p.cols, maxH / p.rows);
      fit.w = Math.max(1, Math.floor(p.cols * s * fit.dpr)); fit.h = Math.max(1, Math.floor(p.rows * s * fit.dpr));
      canvas.width = fit.w; canvas.height = fit.h;
      canvas.style.width = Math.round(fit.w / fit.dpr) + 'px'; canvas.style.height = Math.round(fit.h / fit.dpr) + 'px';
    }
    function reset() { paintBlank(sctx); state.drawn = 0; state.k = 0; }
    function ensure(k) {
      if (k < state.drawn) { paintBlank(sctx); state.drawn = 0; }
      while (state.drawn < k) { const i = list[state.drawn]; const c = rgb[p.cells[i] - 1]; sctx.fillStyle = 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')'; sctx.fillRect(i % p.cols, (i / p.cols) | 0, 1, 1); state.drawn++; }
    }
    function draw() {
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      if (state.mode === 'tl') {
        ensure(Math.floor(state.k));
        ctx.drawImage(src, 0, 0, fit.w, fit.h);
      } else {
        const sp = Math.round(fit.w * state.split);
        const before = (state.usePhoto && photo && photo.complete && photo.naturalWidth) ? null : blank;
        ctx.drawImage(full, 0, 0, fit.w, fit.h);
        if (before) ctx.drawImage(blank, 0, 0, sp, fit.h, 0, 0, sp, fit.h);
        else { // foto asli: pas kotak (object-fit: contain) di sisi kiri
          const pw = fit.w, ph = fit.h; const s = Math.min(pw / photo.naturalWidth, ph / photo.naturalHeight);
          const w = photo.naturalWidth * s, h = photo.naturalHeight * s;
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, sp, fit.h); ctx.clip();
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(photo, (pw - w) / 2, (ph - h) / 2, w, h);
          ctx.restore();
        }
        splitEl.style.left = (sp / fit.dpr) + 'px';
      }
      const pct = list.length ? Math.floor((state.mode === 'tl' ? state.k / list.length : state.split) * 100) : 0;
      time.textContent = state.mode === 'tl' ? Math.floor(state.k) + ' / ' + list.length + ' petak (' + pct + '%)' : 'pembagi ' + pct + '%';
      seek.value = state.mode === 'tl' ? Math.round(state.k / Math.max(1, list.length) * 1000) : Math.round(state.split * 1000);
    }
    const loop = (now) => {
      state.raf = 0;
      if (!state.playing) return;
      const dt = state.last ? Math.min(0.1, (now - state.last) / 1000) : 0; state.last = now;
      if (state.mode === 'tl') {
        state.k = Math.min(list.length, state.k + dt * list.length / duration1 * state.speed);
        draw();
        if (state.k >= list.length) { state.playing = false; setPlayLabel(); state.last = 0; return; }
      }
      state.raf = requestAnimationFrame(loop);
    };
    function setPlayLabel() { const ic = playBtn.querySelector('span.btn__ico'); if (ic) ic.innerHTML = PW.icons.markup(state.playing ? 'pause' : 'play'); playBtn.querySelector('.btn__label').textContent = state.playing ? 'Jeda' : (state.k >= list.length && list.length ? 'Putar lagi' : 'Putar'); }
    function play() {
      if (!list.length) { UI.toast('Belum ada petak yang diwarnai. Mulai mewarnai dulu, ya.', { kind: 'warn', icon: 'info' }); return; }
      if (state.mode !== 'tl') setMode('tl');
      if (state.k >= list.length) reset();
      state.playing = true; state.last = 0; setPlayLabel();
      if (!state.raf) state.raf = requestAnimationFrame(loop);
    }
    function pause() { state.playing = false; state.last = 0; if (state.raf) cancelAnimationFrame(state.raf); state.raf = 0; setPlayLabel(); }
    function setMode(m) {
      state.mode = m; state.playing = false; state.last = 0;
      const isCmp = m === 'cmp';
      splitEl.hidden = !isCmp; badgeBefore.hidden = !isCmp; badgeAfter.hidden = !isCmp;
      seek.disabled = isCmp; speedRange.disabled = isCmp; playBtn.disabled = isCmp; restartBtn.disabled = isCmp;
      tabs.querySelectorAll('.seg__opt').forEach((b) => b.setAttribute('aria-checked', String((b.textContent === 'Timelapse') !== isCmp)));
      seek.setAttribute('aria-label', isCmp ? 'Posisi pembagi' : 'Posisi timelapse');
      draw();
    }
    U.on(playBtn, 'click', () => (state.playing ? pause() : play()));
    U.on(restartBtn, 'click', () => { reset(); state.k = 0; draw(); play(); });
    U.on(speedRange, 'input', () => { state.speed = SPEEDS[+speedRange.value]; speedVal.textContent = fmtSpeed(state.speed); PW.settings.set({ timelapseSpeed: state.speed }); });
    U.on(seek, 'input', () => { pause(); if (state.mode === 'tl') { state.k = (+seek.value / 1000) * list.length; } else { state.split = (+seek.value / 1000); } draw(); });
    if (photoCheck) U.on(photoCheck.querySelector('input'), 'change', (e) => { state.usePhoto = e.target.checked; draw(); });
    // pembagi geser (mode bandingkan)
    let dragging = false;
    const setSplit = (clientX) => { const r = canvas.getBoundingClientRect(); state.split = U.clamp((clientX - r.left) / r.width, 0, 1); draw(); };
    U.on(wrap, 'pointerdown', (e) => { if (state.mode !== 'cmp') return; dragging = true; try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ } setSplit(e.clientX); e.preventDefault(); });
    U.on(wrap, 'pointermove', (e) => { if (dragging) setSplit(e.clientX); });
    U.on(wrap, 'pointerup', () => { dragging = false; });
    U.on(wrap, 'pointercancel', () => { dragging = false; });

    const ctrl = UI.modal({ title: 'Timelapse — ' + p.name, wide: true, body, closable: true, actions: [{ label: 'Tutup', kind: 'primary' }], onClose: () => { pause(); } });
    requestAnimationFrame(() => { layout(); draw(); if (opts.autoplay && list.length) play(); else if (!list.length) setPlayLabel(); });
    const ro = new ResizeObserver(() => { if (!wrap.clientWidth) return; layout(); draw(); });
    ro.observe(wrap);
    const origClose = ctrl.close; ctrl.close = (v) => { ro.disconnect(); pause(); origClose(v); };
    return ctrl;
  }

  PW.FX = { confetti, stopConfetti, openTimelapse, debug: () => ({ running: fxRunning, n: particles.length, ys: particles.slice(0, 3).map((p) => [Math.round(p.y), p.t.toFixed(2), p.life.toFixed(2)]) }) };
})();
