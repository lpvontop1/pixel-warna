/* =====================================================================
   PixelWarna — icons.js
   Ikon SVG buatan sendiri, garis 24x24, ujung persegi (biar terasa piksel).
   Tidak ada emoji di UI: semua ikon adalah fungsi markup().
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">';
  const P = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    forward: '<path d="M9 5l7 7-7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
    settings: '<path d="M4 7h16M4 12h16M4 17h16"/><rect x="7" y="4" width="4" height="6" fill="currentColor"/><rect x="13" y="9" width="4" height="6" fill="currentColor"/><rect x="5" y="14" width="4" height="6" fill="currentColor"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><rect x="10.8" y="7" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
    import: '<path d="M12 3v12M8 11l4 4 4-4M4 19h16"/>',
    export: '<path d="M12 15V3M8 7l4-4 4 4M4 19h16"/>',
    play: '<path d="M7 4l12 8-12 8z" fill="currentColor"/>',
    pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z" fill="currentColor"/>',
    stop: '<rect x="6" y="6" width="12" height="12" fill="currentColor"/>',
    replay: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v5h5"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v5h5"/>',
    more: '<circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/>',
    brush: '<path d="M10 15l8.5-8.5a2.1 2.1 0 0 1 3 3L13 18"/><path d="M4 20c.8-3 2-4.5 4-4.5 2 0 3.2 1.3 3.2 3 0 2-3 3.5-7.2 1.5z" fill="currentColor"/>',
    hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 11V3.5a1.5 1.5 0 0 1 3 0V11M14 11V5.5a1.5 1.5 0 0 1 3 0V13"/><path d="M8 13l-2.5-2.5a1.5 1.5 0 0 0-2 2L7 17c1 2.6 2.6 4 5.5 4 3.4 0 5-2.4 5-5.5V13"/>',
    'zoom-in': '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6M11 8v6"/>',
    'zoom-out': '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6"/>',
    fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    image: '<rect x="3" y="4" width="18" height="16"/><rect x="6.5" y="7.5" width="3" height="3" fill="currentColor" stroke="none"/><path d="M4 18l5-6 4 4 3-3 4 5"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.3 10.8l6.4-3.6M8.3 13.2l6.4 3.6"/>',
    save: '<path d="M12 3v11M8 10l4 4 4-4M4 17v3h16v-3"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4v2a3 3 0 0 0 3 3M16 6h4v2a3 3 0 0 1-3 3M12 13v4M8 20h8M9 17h6v3"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.5-1.3.5-2.8 2-2.8H17a4 4 0 0 0 4-4c0-5-4-9-9-9z"/><rect x="7.5" y="8" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="11" y="6" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="15.5" y="8" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
    copy: '<rect x="9" y="9" width="11" height="11"/><path d="M5 15V4h11"/>',
    'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5"/><rect x="10.8" y="17" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M11 5H4v15h15v-7"/>',
    wiki: '<path d="M4 5h7v15H4zM13 5h7v15h-7zM11 8h2M11 12h2M11 16h2"/>',
    openverse: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5M12 15v5M4 12h5M15 12h5" stroke-width="1.6"/>',
    camera: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    sparkle: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="currentColor"/>',
    key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M15 12v3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18z"/>',
    database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    volume: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
    heart: '<path d="M12 20l-7-7a4 4 0 0 1 6-6l1 1 1-1a4 4 0 0 1 6 6z" fill="currentColor"/>',
    code: '<path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/>',
    compare: '<rect x="3" y="5" width="18" height="14"/><path d="M12 5v14M6.5 10l2 2-2 2M17.5 10l-2 2 2 2"/>',
    tag: '<path d="M3 12V3h9l9 9-9 9z"/><rect x="6.8" y="6.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
    network: '<path d="M3 9a13 13 0 0 1 18 0M6.5 12.5a8 8 0 0 1 11 0M10 16a3 3 0 0 1 4 0"/><rect x="10.8" y="18" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
    swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    monitor: '<rect x="3" y="4" width="18" height="12"/><path d="M8 20h8M12 16v4"/>',
    phone: '<rect x="7" y="3" width="10" height="18"/><path d="M10 18h4"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><rect x="4" y="5" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="4" y="11" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="4" y="17" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
    zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'
  };
  // Logo merek (bentuk terisi, bukan garis) — logo resmi layanan yang disebut di aplikasi.
  const BRAND_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" stroke="none" aria-hidden="true" focusable="false">';
  const BRAND = {
    // Logo Pinterest (CC0, Simple Icons) — menggantikan lambang lama yang menyerupai tanda gender
    pin: '<path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.39 18.592.026 11.985.026L12.017 0z"/>'
  };
  PW.icons = {
    names: Object.keys(P).concat(Object.keys(BRAND)),
    markup: (name, cls) => (BRAND[name] ? BRAND_OPEN : OPEN).replace('aria-hidden="true"', (cls ? 'class="' + cls + '" ' : '') + 'aria-hidden="true"') + (P[name] || BRAND[name] || P.sparkle) + '</svg>',
    mount(root) {
      (root || document).querySelectorAll('[data-icon]').forEach((n) => {
        if (n.dataset.iconDone) return;
        n.innerHTML = PW.icons.markup(n.dataset.icon);
        n.dataset.iconDone = '1';
      });
    }
  };
})();
