/* =====================================================================
   PixelWarna — audio.js
   Efek suara kecil yang disintesis dengan WebAudio (tanpa berkas).
   Konteks dibuat setelah gerakan pertama pengguna (kebijakan autoplay).
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  let ctx = null, master = null, enabled = true, volume = 0.5, lastPaint = 0;

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  /** Nada persegi pendek (8-bit) */
  function blip(freq, dur, gain, type, when) {
    const c = ensure(); if (!c) return;
    const t = (when || 0) + c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.08, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  PW.audio = {
    setEnabled(v) { enabled = !!v; if (!enabled && ctx) ctx.suspend().catch(() => {}); },
    setVolume(v) { volume = PW.util.clamp(+v || 0, 0, 1); if (master) master.gain.value = volume; },
    unlock() { ensure(); },
    get enabled() { return enabled; },
    /** 'tok' saat kuas menyentuh petak (dibatasi frekuensinya) */
    paint() {
      const t = performance.now();
      if (t - lastPaint < 55) return;
      lastPaint = t;
      blip(520 + Math.random() * 80, 0.045, 0.03);
    },
    erase() { blip(300, 0.05, 0.025); },
    select() { blip(660, 0.06, 0.05); },
    wrong() { blip(140, 0.09, 0.05, 'sawtooth'); },
    click() { blip(880, 0.03, 0.025, 'triangle'); },
    /** arpeggio kecil saat satu warna selesai */
    colorDone() { blip(523, 0.09, 0.06); blip(659, 0.09, 0.06, 'square', 0.08); blip(784, 0.14, 0.06, 'square', 0.16); },
    /** fanfare 100% */
    complete() {
      const seq = [[523, 0], [659, 0.11], [784, 0.22], [1047, 0.33], [784, 0.48], [1047, 0.6], [1319, 0.72]];
      seq.forEach(([f, w]) => blip(f, w > 0.6 ? 0.5 : 0.12, 0.07, 'square', w));
      blip(262, 0.9, 0.03, 'triangle', 0);
    },
    stopAll() { if (ctx && master) { master.gain.setValueAtTime(0.0001, ctx.currentTime); master.gain.setValueAtTime(volume, ctx.currentTime + 0.05); } }
  };
  // Buka kunci audio pada gerakan pertama.
  const unlock = () => { ensure(); window.removeEventListener('pointerdown', unlock, true); window.removeEventListener('keydown', unlock, true); };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
})();
