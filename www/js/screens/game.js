/* =====================================================================
   PixelWarna — game.js (layar permainan)
   Kuas drag, highlight nomor terpilih (berkedip), umpan balik salah warna
   (getar di Android / peringatan kecil di desktop), zoom & geser, palet,
   progres, reset, timelapse, konfeti saat 100%, simpan & bagikan.
   Palet diperbarui per chip (bukan dibangun ulang) saat mewarnai agar tidak lag.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine, UI = PW.UI, S = PW.settings;
  const $ = (id) => document.getElementById(id);
  let R = null, input = null, p = null, selected = null, ro = null;
  let lastWrong = 0, tipTimer = 0, chipScrollPending = false, progressDirty = false;
  let gameOverShown = false;
  const chips = new Map();        // num → {el, numEl, left, done}
  const chipDirty = new Set();    // nomor warna yang teks/status chipnya perlu diperbarui

  function dom() {
    return { canvas: $('game-canvas'), stage: $('game-stage'), strip: $('palette-strip'), label: $('palette-label'), fill: $('game-progress-fill'), text: $('game-progress-text'), name: $('game-name'), zoomVal: $('game-zoom-val'), hideDone: $('palette-hide-done'), tip: $('game-hint'), back: $('game-back') };
  }
  const platform = () => PW.bridge.platform();

  // ── Palet ───────────────────────────────────────────────────────────
  /** Bangun ulang semua chip (saat masuk karya, reset, atau ubah pengaturan). */
  function renderPalette() {
    if (!p) return;
    const d = dom();
    chips.clear(); chipDirty.clear();
    const frag = document.createDocumentFragment();
    for (let num = 1; num <= p.palette.length; num++) {
      const digits = String(num).length;
      const chip = U.el('button.chip' + (digits >= 4 ? '.chip--4' : digits === 3 ? '.chip--3' : ''), {
        type: 'button', role: 'radio', 'aria-checked': 'false', 'data-num': String(num), tabindex: '-1',
      }, [
        U.el('span.chip__num', { text: String(num) }),
        U.el('span.chip__left')
      ]);
      chip.style.setProperty('--chip', p.palette[num - 1]); chip.style.setProperty('--chip-ink', U.inkFor(p.palette[num - 1]));
      U.on(chip, 'click', () => selectColor(num, true));
      U.on(chip, 'keydown', (e) => {
        const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 1e3 : e.key === 'ArrowUp' ? -1e3 : 0;
        if (!dir) return;
        e.preventDefault();
        const nums = Array.from(d.strip.querySelectorAll('.chip:not([hidden])')).map((c) => +c.dataset.num);
        const i = nums.indexOf(num), next = nums[U.clamp(i + (Math.abs(dir) === 1e3 ? (dir > 0 ? 3 : -3) : dir), 0, nums.length - 1)];
        selectColor(next, true);
        const cur = d.strip.querySelector('.chip[aria-checked="true"]'); if (cur) cur.focus();
      });
      chips.set(num, { el: chip, numEl: chip.firstChild, left: chip.lastChild });
      frag.appendChild(chip);
    }
    U.clear(d.strip); d.strip.appendChild(frag);
    for (let num = 1; num <= p.palette.length; num++) { updateChip(num); syncChip(num); }
    updatePaletteLabel();
    chipScrollPending = true;
  }
  /** Perbarui satu chip (angka tersisa / selesai / terpilih) — murah, dipanggil saat mewarnai. */
  function updateChip(num) {
    const ch = chips.get(num); if (!ch || !p) return;
    const rem = p.remaining[num], done = rem === 0;
    const el = ch.el;
    el.classList.toggle('chip--done', done);
    el.setAttribute('aria-checked', String(num === selected));
    el.setAttribute('tabindex', num === selected ? '0' : '-1');
    el.setAttribute('aria-label', 'Warna nomor ' + num + (done ? ' (selesai)' : ', ' + rem.toLocaleString('id-ID') + ' petak tersisa'));
    el.title = 'Nomor ' + num + ' · ' + p.palette[num - 1] + (done ? ' · selesai' : ' · ' + U.humanCount(rem) + ' tersisa');
    if (done) { if (!ch.done) ch.done = U.el('span.chip__done', { html: PW.icons.markup('check') }); if (ch.done.parentNode !== el) el.appendChild(ch.done); ch.left.remove(); }
    else { if (ch.done) ch.done.remove(); if (ch.left.parentNode !== el) el.appendChild(ch.left); ch.left.textContent = rem > 9999 ? U.humanCount(rem) : rem.toLocaleString('id-ID'); }
  }
  /** Chip warna selesai disembunyikan bila pengaturannya aktif (kecuali yang sedang dipilih). */
  function syncChip(num) {
    const ch = chips.get(num); if (!ch || !p) return;
    const hide = S.get().hideDone && p.remaining[num] === 0 && num !== selected;
    ch.el.hidden = hide;
  }
  function updatePaletteLabel() {
    const d = dom();
    const rem = selected ? p.remaining[selected] : 0;
    d.label.textContent = !selected ? 'Pilih warna' : p.painted >= p.total ? 'Semua warna selesai' : 'Warna ' + selected + ' · ' + U.humanCount(rem) + ' petak tersisa' + (p.remaining[selected] === 0 ? ' · selesai' : '');
  }
  function flushPalette() {
    if (!p) return;
    let anySel = false;
    chipDirty.forEach((num) => { updateChip(num); syncChip(num); if (num === selected) anySel = true; });
    chipDirty.clear();
    updatePaletteLabel();
    if (anySel) chipScrollPending = true;
    if (chipScrollPending) { chipScrollPending = false; scrollSelectedIntoView(); }
  }
  /** Tandai chip berubah (dipanggil tiap cat) — dikerjakan bergabung lewat flushUiSoon. */
  function markChip(num) { if (num) chipDirty.add(num); }
  function scrollSelectedIntoView() {
    const d = dom();
    const chip = d.strip.querySelector('.chip[aria-checked="true"]');
    if (!chip || chip.hidden) return;
    const sw = d.strip;
    const l = chip.offsetLeft, r = l + chip.offsetWidth;
    if (l < sw.scrollLeft + 8 || r > sw.scrollLeft + sw.clientWidth - 8) sw.scrollTo({ left: l - (sw.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }
  function selectColor(num, byUser) {
    if (!p || num < 1 || num > p.palette.length) return;
    const prev = selected;
    selected = num; p.lastColor = num;
    R.setHighlight(num);
    // hanya chip yang berubah (terpilih lama/baru + warna selesai yang muncul/hilang)
    if (prev && chips.has(prev)) { updateChip(prev); syncChip(prev); }
    updateChip(num); syncChip(num);
    updatePaletteLabel();
    chipScrollPending = true;
    requestAnimationFrame(() => { if (chipScrollPending) { chipScrollPending = false; scrollSelectedIntoView(); } });
    if (byUser) { PW.audio.select(); persistSoon(); }
  }

  // ── Progres ──────────────────────────────────────────────────────────
  function updateProgress() {
    const d = dom();
    const pr = E.progress(p);
    d.fill.style.width = pr.frac * 100 + '%';
    d.fill.parentElement.classList.toggle('progress--ok', pr.frac >= 1);
    const wide = window.innerWidth > 520;
    d.text.textContent = pr.pct + '%' + (wide ? ' · ' + pr.painted.toLocaleString('id-ID') + '/' + pr.total.toLocaleString('id-ID') : '');
    d.name.textContent = p.name;
    progressDirty = false;
  }
  function persistSoon() { if (p) { R.saveView(p); PW.persist.schedule(p); } }
  const flushUiSoon = U.debounce(() => { if (p && chipDirty.size) flushPalette(); if (p && progressDirty) updateProgress(); }, 160);

  // ── Aksi kuas ───────────────────────────────────────────────────────
  /** mengembalikan true bila petak berubah (dipakai Input untuk deteksi ketukan ganda). */
  function paintCell(idx) {
    const t = p.targets[idx];
    if (!t) return false;
    if (!selected) selectColor(E.firstUnfinished(p), false);
    const r = E.paint(p, idx, selected);
    if (r.ok) {
      if (r.state === 'same') return false;
      R.cellsChanged(idx);
      PW.audio.paint();
      markChip(selected); progressDirty = true; flushUiSoon();
      if (r.completed) onCompleted();
      else if (p.remaining[selected] === 0) onColorDone(selected);
      return true;
    } else if (r.state === 'wrong') { wrongFeedback(idx, t); return true; }
    return false;
  }
  function wrongFeedback(idx, expect) {
    const now = performance.now();
    if (now - lastWrong < 320) return;
    lastWrong = now;
    const set = S.get();
    if (set.vibration && platform() === 'android') PW.bridge.vibrate(45);
    else if (set.vibration && platform() === 'web') PW.bridge.vibrate(45);
    if (set.sound) PW.audio.wrong();
    R.flashCell(idx, 380);
    if (platform() !== 'android') UI.nudge($('game-stage'), 'Petak ini nomor ' + expect + ', bukan ' + selected);
  }
  function onColorDone(num) {
    PW.audio.colorDone();
    if (S.get().autoNextColor) {
      const next = E.nextUnfinished(p, num);
      if (next) setTimeout(() => { if (p && selected === num && p.remaining[num] === 0) { selectColor(next, false); UI.toast('Warna ' + num + ' selesai. Lanjut ke warna ' + next + '.', { kind: 'ok', icon: 'check', timeout: 1800 }); } }, 280);
    } else UI.toast('Warna ' + num + ' selesai!', { kind: 'ok', icon: 'check', timeout: 1800 });
  }
  async function onCompleted() {
    if (gameOverShown) return;
    gameOverShown = true;
    R.saveView(p);
    await PW.persist.flushOne(p.id);
    if (!p || PW.app.current() !== 'game') return;
    flushPalette(); updateProgress();
    PW.audio.complete();
    PW.FX.confetti({ colors: p.palette, count: 180, duration: 2200 });
    setTimeout(() => { if (p && PW.app.current() === 'game') showComplete(); }, 750);
  }
  function showComplete() {
    PW.FX.stopConfetti();   // konfeti tidak menimpa jendela "Selesai"
    const hero = U.el('div.done-hero');
    const stats = U.el('div.done-stats', null, [
      stat(U.formatDuration((p.completedAt || Date.now()) - (p.startedAt || p.createdAt)), 'waktu mewarnai'),
      stat(p.total.toLocaleString('id-ID'), 'petak diwarnai'),
      stat(p.palette.length, 'warna'),
      stat(p.cols + '×' + p.rows, 'ukuran kanvas')
    ]);
    const body = U.el('div.col', null, [hero, stats]);
    const draw = () => { const wrap = hero; if (!wrap.clientWidth) return; const s = Math.min((wrap.clientWidth - 4) / p.cols, (wrap.clientHeight - 4) / p.rows); const c = E.renderCanvas(p, { scale: 1 }); const cv = U.el('canvas', { style: { width: Math.round(p.cols * s) + 'px', height: Math.round(p.rows * s) + 'px' } }); cv.width = Math.round(p.cols * s * U.dpr()); cv.height = Math.round(p.rows * s * U.dpr()); const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.drawImage(c, 0, 0, cv.width, cv.height); U.clear(wrap); wrap.appendChild(cv); };
    // ponsel: tombol ringkas & label pendek agar ketiganya muat dalam satu baris
    const compact = window.innerWidth <= 480;
    const ctrl = UI.modal({
      title: 'Selesai — 100%!', body, wide: false, closable: true,
      actions: [
        { label: 'Timelapse', icon: 'play', kind: 'primary', small: compact, autofocus: true, onClick: (c) => { c(null); setTimeout(() => { if (p && PW.app.current() === 'game') PW.FX.openTimelapse(p, { autoplay: true }); }, 60); } },
        { label: compact ? 'Simpan' : 'Simpan gambar', icon: 'save', small: compact, onClick: () => { savePng(); } },
        { label: 'Bagikan', icon: 'share', small: compact, onClick: () => { sharePng(); } }
      ]
    });
    requestAnimationFrame(draw);
    const ob = new ResizeObserver(draw); ob.observe(hero);
    const oc = ctrl.close; ctrl.close = (v) => { ob.disconnect(); oc(v); };
  }
  const stat = (v, l) => U.el('div.done-stat', null, [U.el('b', { text: v }), U.el('span', { text: l })]);

  // ── Simpan / bagikan / ekspor ────────────────────────────────────────
  async function pngBytes() {
    const r = await PW.io.renderPng(p, { size: 1024, blank: PW.theme.tokens().cellBlank });
    return new Uint8Array(await r.blob.arrayBuffer());
  }
  // Penjelasan tiap cara berbagi: Android = pemilih aplikasi, Windows = Explorer + clipboard
  const SHARE_NOTE = { chooser: 'Pilih aplikasi untuk membagikan gambar.', download: 'Gambar diunduh untuk dibagikan.', explorer: 'Gambar tersimpan di Pictures\\PixelWarna dan disalin ke clipboard — pilih "Bagikan" di Explorer.', clipboard: 'Disalin ke clipboard — tempel di aplikasi lain.' };
  async function savePng() {
    try { await PW.io.save(await pngBytes(), PW.io.pngName(p), 'image/png'); } catch (e) { UI.toast('Gagal membuat gambar: ' + (e.message || e), { kind: 'danger', icon: 'warn' }); }
  }
  async function sharePng() {
    try {
      const bytes = await pngBytes();
      const res = await PW.bridge.share({ bytes: U.bytesToBase64(bytes), name: PW.io.pngName(p), mime: 'image/png', title: 'PixelWarna — ' + p.name, text: 'Karya pixel art aku di PixelWarna: ' + p.name + ' (' + p.cols + '×' + p.rows + ')' });
      if (res && res.ok && res.method !== 'share') UI.toast(SHARE_NOTE[res.method] || 'Gambar siap dibagikan.', { icon: 'share', timeout: 5200 });
      else if (res && res.ok === false && !res.canceled) UI.toast('Berbagi tidak tersedia — gambar disimpan sebagai PNG.', { icon: 'save' }), await savePng();
    } catch (e) { UI.toast('Gagal berbagi: ' + (e.message || e), { kind: 'danger', icon: 'warn' }); }
  }
  async function exportProject() {
    try { const { blob, name } = await PW.store.exportBlob([p.id]); await PW.io.save(new Uint8Array(await blob.arrayBuffer()), name, 'application/octet-stream'); } catch (e) { UI.toast(String(e.message || e), { kind: 'danger', icon: 'warn' }); }
  }
  async function rename() {
    const name = await UI.prompt({ title: 'Nama karya', value: p.name, label: 'Nama baru' });
    if (!name) return;
    p.name = U.safeName(name); updateProgress(); persistSoon(); UI.toast('Nama diubah.', { kind: 'ok', icon: 'check' });
  }
  function showGoal() {
    const wrap = U.el('div.done-hero');
    const cv = E.renderCanvas(p, { scale: 1 });
    const draw = () => { if (!wrap.clientWidth) return; const s = Math.min((wrap.clientWidth - 4) / p.cols, (wrap.clientHeight - 4) / p.rows); const c = U.el('canvas', { style: { width: Math.round(p.cols * s) + 'px', height: Math.round(p.rows * s) + 'px' } }); c.width = Math.round(p.cols * s * U.dpr()); c.height = Math.round(p.rows * s * U.dpr()); const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.drawImage(cv, 0, 0, c.width, c.height); U.clear(wrap); wrap.appendChild(c); };
    const a = p.source && p.source.attribution;
    const body = U.el('div.col', null, [wrap, U.el('p.small.faint', { style: { textAlign: 'center' }, text: 'Inilah hasil akhirnya: ' + p.cols + '×' + p.rows + ' petak, ' + p.palette.length + ' warna.' }), a && a.title ? U.el('p.xs.faint', { style: { textAlign: 'center' }, text: 'Sumber: ' + a.title + (a.author ? ' · ' + a.author : '') + (a.license ? ' · ' + a.license : '') }) : null]);
    const ctrl = UI.modal({ title: 'Gambar tujuan', narrow: true, body, actions: [{ label: 'Lanjut mewarnai', kind: 'primary' }] });
    requestAnimationFrame(draw); const ob = new ResizeObserver(draw); ob.observe(wrap); const oc = ctrl.close; ctrl.close = (v) => { ob.disconnect(); oc(v); };
  }
  async function resetProject() {
    if (!await UI.confirm({ title: 'Reset "' + p.name + '"?', message: 'Semua warna dihapus dan gambar kembali kosong (0%).', okLabel: 'Ya, reset', danger: true })) return;
    E.reset(p); R.rebuild(); gameOverShown = false;
    for (let k = 1; k <= p.palette.length; k++) { updateChip(k); syncChip(k); }
    selectColor(1, false); updateProgress(); persistSoon();
    UI.toast('Karya direset dari awal.', { icon: 'reset' });
  }
  function openMore(anchor) {
    UI.menu(anchor, [
      { label: 'Simpan gambar (PNG)', icon: 'save', onClick: savePng },
      { label: 'Bagikan', icon: 'share', onClick: sharePng },
      { label: 'Lihat gambar tujuan', icon: 'eye', onClick: showGoal },
      { label: 'Ganti nama', icon: 'pencil', onClick: rename },
      { label: 'Ekspor karya (.pxw)', icon: 'export', onClick: exportProject },
      '-',
      { label: 'Pengaturan', icon: 'settings', onClick: () => PW.settings.open() }
    ]);
  }

  // ── Alat ────────────────────────────────────────────────────────────
  function setTool(tool) {
    R.tool = tool;
    const stage = $('game-stage');
    stage.classList.toggle('stage--hand', tool === 'hand');
    document.querySelectorAll('.stage__tools .tool').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    R.hover = -1; R._kick();
  }
  function updateZoomLabel() { $('game-zoom-val').textContent = R.zoomLabel(); }

  // ── Petunjuk ─────────────────────────────────────────────────────────
  function showTip() {
    const el = $('game-hint');
    if (S.get().tipsSeen) return;
    el.textContent = U.isTouch() ? 'Seret untuk mewarnai · cubit untuk zoom' : 'Klik & seret untuk mewarnai · roda mouse untuk zoom · tahan spasi untuk menggeser';
    el.hidden = false; el.classList.remove('stage__tip--out');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => hideTip(true), 7000);
  }
  /** Petunjuk menghilang (memudar) setelah goresan pertama — tidak menutupi petak di atas kanvas. */
  function hideTip(markSeen) {
    const el = $('game-hint');
    clearTimeout(tipTimer);
    if (el.hidden) { if (markSeen && !S.get().tipsSeen) S.set({ tipsSeen: true }, true); return; }
    el.classList.add('stage__tip--out');
    tipTimer = setTimeout(() => { el.hidden = true; }, 260);
    if (markSeen && !S.get().tipsSeen) S.set({ tipsSeen: true }, true);
  }
  /** Ukuran tray alat di bawah → area "pas" kanvas tidak menimpa tray. */
  function measureTrays() {
    if (!R || !p) return;
    const t = document.querySelector('.stage__tools');
    const bottom = t ? parseFloat(getComputedStyle(t).bottom) || 0 : 0;
    R.setSafeBottom(t ? t.offsetHeight + bottom + 4 : 0);
  }

  // ── Layar ────────────────────────────────────────────────────────────
  const handlers = {
    paintCell,
    onStrokeEnd() { if (!p) return; if (!$('game-hint').hidden) hideTip(true);   // petunjuk hilang setelah goresan pertama
      updateProgress(); if (chipDirty.size) flushPalette(); R.saveView(p); PW.persist.schedule(p); },
    setTool, onNumberKey: (n) => { if (p && n >= 1 && n <= p.palette.length) selectColor(n, true); },
    onViewChange() { updateZoomLabel(); if (p) R.saveView(p); }
  };

  PW.screens.game = {
    /** Hook untuk QA otomatis (tests/) */
    renderer: () => R,
    selectColor: (n, byUser) => selectColor(n, !!byUser),
    paintCell: (i) => paintCell(i),
    state: () => (p && R ? { id: p.id, cols: p.cols, rows: p.rows, painted: p.painted, total: p.total, selected, remaining: Array.from(p.remaining), palette: p.palette.slice(), cells: Array.from(p.cells), targets: Array.from(p.targets), order: Array.from(p.order), completedAt: p.completedAt, zoom: R.cell / R.fitCell } : null),
    init() {
      const d = dom();
      R = new PW.Renderer(d.canvas);
      input = new PW.Input(d.canvas, R, handlers);
      U.on(d.back, 'click', () => PW.app.go('gallery'));
      document.querySelectorAll('.stage__tools .tool').forEach((b) => U.on(b, 'click', () => setTool(b.dataset.tool)));
      U.on($('game-zoom-in'), 'click', () => { R.zoomStep(1); updateZoomLabel(); });
      U.on($('game-zoom-out'), 'click', () => { R.zoomStep(-1); updateZoomLabel(); });
      U.on($('game-zoom-fit'), 'click', () => { R.fit(); updateZoomLabel(); });
      U.on($('game-reset'), 'click', resetProject);
      U.on($('game-more'), 'click', (e) => openMore(e.currentTarget));
      U.on($('game-timelapse'), 'click', () => PW.FX.openTimelapse(p, { autoplay: false }));
      U.on(d.hideDone, 'change', () => { S.set({ hideDone: d.hideDone.checked }); for (let k = 1; k <= (p ? p.palette.length : 0); k++) syncChip(k); });
      U.on(d.strip, 'wheel', (e) => { if (!e.deltaX && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { d.strip.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
      S.onChange((patch) => { if (!R || !p) return; const k = ['showGrid', 'showNumbers', 'hints', 'dimOthers'].some((x) => x in patch); if (k) R.setOptions({ grid: S.get().showGrid, numbers: S.get().showNumbers, hints: S.get().hints, dim: S.get().dimOthers }); if ('hideDone' in patch && p) for (let n = 1; n <= p.palette.length; n++) syncChip(n); });
    },
    async enter(params) {
      if (!p || p.id !== params.id) {
        const rec = await PW.store.loadProject(params.id);
        if (!rec) { UI.toast('Karya tidak ditemukan.', { kind: 'danger', icon: 'warn' }); return PW.app.go('gallery'); }
        p = rec;
      }
      gameOverShown = p.completedAt != null;
      const d = dom();
      R.attach(p);
      R.setOptions({ grid: S.get().showGrid, numbers: S.get().showNumbers, hints: S.get().hints, dim: S.get().dimOthers });
      setTool('brush');
      d.hideDone.checked = S.get().hideDone;
      selected = p.lastColor && p.remaining[p.lastColor] > 0 ? p.lastColor : E.firstUnfinished(p) || 1;
      // palet dirender dulu: tingginya menentukan ukuran stage & zoom "pas"
      R.highlight = null; R.interacting = false;
      renderPalette();
      await new Promise((r) => requestAnimationFrame(r));
      measureTrays();
      R.resize();
      if (p.zoom > 0) R.restoreView(p); else R.fit();
      R.setHighlight(selected);
      updateProgress(); updateZoomLabel();
      input.attach();
      if (!ro) ro = new ResizeObserver(U.debounce(() => { if (!p || !R.project) return; measureTrays(); R.resize(); updateZoomLabel(); }, 60));
      ro.observe(d.stage);
      showTip();
      PW.persist.flush(); // pastikan karya lain yang tertunda ikut tersimpan
    },
    leave() {
      clearTimeout(tipTimer); $('game-hint').hidden = true;
      if (ro) ro.disconnect();
      input.detach();
      if (p && R.project) { R.saveView(p); p.lastColor = selected; PW.persist.schedule(p, 0); }
      R.detach();
      p = null; selected = null;
    }
  };
})();
