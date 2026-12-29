/* =====================================================================
   PixelWarna — menu.js (menu utama)
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, UI = PW.UI;
  let raf = 0, timer = 0, mark = null;

  // Animasi logo: hati 16×16 diwarnai selang demi selang, berulang.
  const heart = () => PW.samples.build('heart');
  function startMark() {
    const c = document.getElementById('menu-mark');
    if (!c || raf) return;
    const ctx = c.getContext('2d');
    const b = heart();
    const scale = 7, off = (120 - 16 * scale) / 2;
    const cells = [];
    for (let i = 0; i < b.targets.length; i++) if (b.targets[i]) cells.push(i);
    // urut: atas ke bawah, kiri ke kanan (natural)
    let k = 0, hold = 0, tick = 0;
    const rgb = b.palette.map(U.hexToRgb);
    const draw = () => {
      ctx.clearRect(0, 0, 120, 120);
      ctx.imageSmoothingEnabled = false;
      for (let i = 0; i < cells.length; i++) {
        const idx = cells[i], t = b.targets[idx];
        ctx.fillStyle = i < k ? 'rgb(' + rgb[t - 1].r + ',' + rgb[t - 1].g + ',' + rgb[t - 1].b + ')' : PW.theme.tokens().paper2;
        ctx.fillRect(off + (idx % 16) * scale, off + ((idx / 16) | 0) * scale, scale - 1, scale - 1);
      }
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (U.reducedMotion()) { if (k !== cells.length) { k = cells.length; draw(); } return; }
      const now = performance.now();
      if (now - tick < (hold ? 110 : 70)) return;
      tick = now;
      if (k >= cells.length) { if (hold < 14) { hold++; return; } hold = 0; k = 0; }
      k++; draw();
    };
    draw();
    raf = requestAnimationFrame(loop);
  }
  function stopMark() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  async function refreshContinue() {
    const btn = document.getElementById('menu-continue');
    const sums = await PW.store.listSummaries();
    const last = sums.find((s) => s.completedAt == null) || sums[0];
    if (!last) { btn.hidden = true; return; }
    btn.hidden = false;
    document.getElementById('menu-continue-img').src = last.thumb || PW.samples.preview('heart', 3);
    document.getElementById('menu-continue-name').textContent = last.name;
    const pct = last.total ? Math.round(last.painted / last.total * 100) : 0;
    document.getElementById('menu-continue-fill').style.width = pct + '%';
    document.getElementById('menu-continue-pct').textContent = last.completedAt != null ? 'selesai' : pct + '%';
    btn.onclick = () => PW.app.go('game', { id: last.id });
  }

  PW.screens.menu = {
    init() {
      U.on(document.getElementById('menu-new'), 'click', () => { PW.audio.click(); PW.app.go('wizard', { step: 1 }); });
      U.on(document.getElementById('menu-gallery'), 'click', () => { PW.audio.click(); PW.app.go('gallery'); });
      U.on(document.getElementById('menu-settings'), 'click', () => PW.settings.open());
      U.on(document.getElementById('menu-credits'), 'click', () => { PW.audio.click(); PW.app.go('credits'); });
    },
    async enter() {
      stopMark();
      startMark();
      await refreshContinue();
      if (!PW.settings.get().tipsSeen && !U.isTouch()) {
        setTimeout(() => { if (PW.app.current() === 'menu' && !UI.modalCount()) UI.toast('Kiat: di dalam karya, tahan dan geser untuk mewarnai banyak petak sekaligus.', { timeout: 5000, icon: 'sparkle' }); }, 900);
      }
    },
    leave() { stopMark(); }
  };
})();
