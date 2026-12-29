/* =====================================================================
   PixelWarna — ui.js
   Primitif antarmuka: modal (fokus terjebak, Esc), konfirmasi, prompt,
   toast, peringatan kecil "nudge", menu pop-up, pemuat.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util;
  const modalStack = [];
  let idSeq = 0;

  const focusables = (root) => U.$$('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root).filter((e) => e.offsetParent !== null || e === document.activeElement);

  // ── Modal ───────────────────────────────────────────────────────────
  function modal(opts) {
    const root = document.getElementById('modal-root');
    const prevFocus = document.activeElement;
    const id = 'modal-' + (++idSeq);
    const backdrop = U.el('div.modal-backdrop', { id });
    const box = U.el('div.modal' + (opts.wide ? '.modal--wide' : '') + (opts.narrow ? '.modal--narrow' : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id + '-title' });
    const head = U.el('div.modal__head', null, [
      U.el('h3.modal__title#' + id + '-title', { text: opts.title || '' }),
      opts.closable === false ? null : U.el('button.iconbtn.iconbtn--ghost', { type: 'button', 'aria-label': 'Tutup', title: 'Tutup (Esc)', html: PW.icons.markup('x'), onclick: () => close(null) })
    ]);
    const body = U.el('div.modal__body' + (opts.flush ? '.modal__body--flush' : ''));
    if (opts.body) U.append(body, opts.body instanceof Node ? opts.body : U.el('div', { html: opts.body }));
    const foot = opts.actions && opts.actions.length ? U.el('div.modal__foot') : null;
    U.append(box, [head, body, foot]);
    backdrop.appendChild(box);
    root.appendChild(backdrop);

    let closed = false;
    function close(value) {
      if (closed) return;
      closed = true;
      const i = modalStack.indexOf(ctrl); if (i >= 0) modalStack.splice(i, 1);
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) { /* abaikan */ } }
      if (opts.onClose) opts.onClose(value);
    }
    function onKey(e) {
      if (modalStack[modalStack.length - 1] !== ctrl) return; // hanya modal teratas
      if (e.key === 'Escape') { if (opts.closable !== false) { e.preventDefault(); e.stopPropagation(); close(null); } return; }
      if (e.key === 'Tab') {
        const f = focusables(box);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      }
    }
    if (opts.backdropClose !== false && opts.closable !== false) {
      U.on(backdrop, 'pointerdown', (e) => { if (e.target === backdrop) close(null); });
    }
    const ctrl = { el: box, body, head, foot, backdrop, close, id };
    modalStack.push(ctrl);
    document.addEventListener('keydown', onKey, true);
    if (foot) {
      opts.actions.forEach((a) => {
        const b = U.el('button.btn' + (a.kind ? '.btn--' + a.kind : '') + (a.small ? '.btn--sm' : ''), { type: 'button' });
        if (a.icon) b.appendChild(U.icon(a.icon, 18));
        b.appendChild(document.createTextNode(a.label));
        U.on(b, 'click', () => (a.onClick ? a.onClick(close, b) : close(a.value)));
        foot.appendChild(b);
      });
    }
    PW.icons.mount(box);
    requestAnimationFrame(() => {
      const auto = (opts.autofocus && box.querySelector(opts.autofocus)) || (foot ? foot.querySelector('.btn--primary, .btn--danger') : null) || (head.querySelector('.iconbtn:not(.iconbtn--ghost)')) || focusables(box)[0];
      if (auto) { try { auto.focus({ preventScroll: true }); } catch (e) { /* abaikan */ } }
    });
    return ctrl;
  }
  function confirm(opts) {
    return new Promise((resolve) => {
      modal({
        title: opts.title || 'Yakin?',
        narrow: true, closable: true,
        body: U.el('div.col', null, [
          opts.message ? U.el('p', { text: opts.message }) : null,
          opts.detail ? U.el('p.small.faint', { text: opts.detail }) : null
        ]),
        actions: [
          { label: opts.cancelLabel || 'Batal', onClick: (c) => { resolve(false); c(null); } },
          { label: opts.okLabel || 'Ya, lanjutkan', kind: opts.danger ? 'danger' : 'primary', autofocus: true, onClick: (c) => { resolve(true); c(null); } }
        ],
        onClose: (v) => { if (v === null) resolve(false); }
      });
    });
  }
  function prompt(opts) {
    return new Promise((resolve) => {
      let val = null;
      const input = U.el('input.input', { type: 'text', value: opts.value || '', placeholder: opts.placeholder || '', maxlength: opts.maxlength || 60, 'aria-label': opts.label || opts.title });
      const body = U.el('div.col', null, [opts.label ? U.el('label.small.bold', { text: opts.label }) : null, input]);
      U.on(input, 'keydown', (e) => { if (e.key === 'Enter') { val = input.value.trim(); ctrl.close(val); } });
      const ctrl = modal({
        title: opts.title || 'Nama', narrow: true, body, autofocus: 'input',
        actions: [
          { label: 'Batal', onClick: (c) => c(null) },
          { label: opts.okLabel || 'Simpan', kind: 'primary', onClick: (c) => { val = input.value.trim(); c(val); } }
        ],
        onClose: (v) => resolve(v === null ? null : v)
      });
      requestAnimationFrame(() => input.select());
    });
  }
  function infoBox(kind, title, msg, actions) {
    const icon = kind === 'danger' ? 'warn' : kind === 'ok' ? 'check' : kind === 'warn' ? 'warn' : 'info';
    return modal({
      title, narrow: true,
      body: U.el('div.col', null, [U.el('.alert.alert--' + (kind || 'info'), null, [U.el('span', { html: PW.icons.markup(icon) }), U.el('.alert__body', null, [U.el('.alert__title', { text: title }), U.el('div', { html: msg })])])]),
      actions: actions || [{ label: 'Baik', kind: 'primary' }]
    });
  }

  // ── Toast ───────────────────────────────────────────────────────────
  function toast(msg, opts) {
    opts = opts || {};
    const root = document.getElementById('toast-root');
    if (!root) return;
    while (root.children.length >= 3) root.removeChild(root.firstElementChild);
    const el = U.el('div.toast' + (opts.kind ? '.toast--' + opts.kind : ''), { role: 'status', html: (opts.icon ? PW.icons.markup(opts.icon) : '') + '<span></span>' });
    el.querySelector('span').textContent = msg;
    root.appendChild(el);
    const t = setTimeout(() => { el.classList.add('toast--out'); setTimeout(() => el.remove(), 200); }, opts.timeout || 2600);
    U.on(el, 'click', () => { clearTimeout(t); el.remove(); });
    return el;
  }
  /** Peringatan kecil, tidak mengganggu, di dalam area kanvas (dipakai saat salah warna di desktop). */
  const nudgeState = new WeakMap();
  function nudge(container, msg) {
    let st = nudgeState.get(container);
    if (st) { st.el.querySelector('span').textContent = msg; st.el.classList.remove('nudge--out'); clearTimeout(st.t); }
    else {
      const el = U.el('div.nudge', { html: PW.icons.markup('warn') + '<span></span>' });
      el.querySelector('span').textContent = msg;
      container.appendChild(el);
      st = { el, t: 0 };
      nudgeState.set(container, st);
    }
    st.t = setTimeout(() => { st.el.classList.add('nudge--out'); setTimeout(() => { st.el.remove(); nudgeState.delete(container); }, 200); }, 1300);
  }

  // ── Menu pop-up ─────────────────────────────────────────────────────
  function menu(anchor, items) {
    closeMenu();
    const back = U.el('div.popmenu-backdrop');
    const box = U.el('div.popmenu', { role: 'menu' });
    items.forEach((it) => {
      if (it === '-') { box.appendChild(U.el('hr')); return; }
      const b = U.el('button' + (it.danger ? '.is-danger' : ''), { type: 'button', role: 'menuitem' });
      if (it.icon) b.appendChild(U.icon(it.icon, 18));
      b.appendChild(document.createTextNode(it.label));
      U.on(b, 'click', () => { closeMenu(); if (it.onClick) it.onClick(); });
      box.appendChild(b);
    });
    back.appendChild(box);
    document.body.appendChild(back);
    const r = anchor.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    box.style.visibility = 'hidden'; box.style.left = '0px'; box.style.top = '0px';
    const bw = box.offsetWidth, bh = box.offsetHeight;
    let left = U.clamp(r.right - bw, 8, vw - bw - 8);
    let top = r.bottom + 6;
    if (top + bh > vh - 8) top = Math.max(8, r.top - bh - 6);
    box.style.left = left + 'px'; box.style.top = top + 'px'; box.style.visibility = '';
    U.on(back, 'pointerdown', (e) => { if (e.target === back) closeMenu(); });
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); closeMenu(); } };
    document.addEventListener('keydown', onKey, true);
    let current = { back, close() { document.removeEventListener('keydown', onKey, true); back.remove(); if (currentMenu === current) currentMenu = null; } };
    currentMenu = current;
    const f = box.querySelector('button'); if (f) f.focus({ preventScroll: true });
    return current;
  }
  let currentMenu = null;
  function closeMenu() { if (currentMenu) currentMenu.close(); }

  function loader(label, big) {
    return U.el('div.loading-block', null, [
      U.el('div.loader' + (big ? '.loader--lg' : ''), null, [U.el('span'), U.el('span'), U.el('span'), U.el('span')]),
      label ? U.el('div', { text: label }) : null
    ]);
  }
  function empty(title, text, actions, art) {
    const el = U.el('div.empty', null, [
      art ? U.el('img.empty__art', { src: art, alt: '' }) : null,
      U.el('h3.empty__title', { text: title }),
      text ? U.el('p', { html: text }) : null,
      actions ? U.el('.empty__actions', null, actions) : null
    ]);
    PW.icons.mount(el);
    return el;
  }
  /** Tombol ikon + label. */
  function button(label, iconName, cls, onClick) {
    const b = U.el('button.btn', { type: 'button', class: cls || null });
    if (iconName) { b.appendChild(U.el('span.btn__ico', { html: PW.icons.markup(iconName) })); }
    b.appendChild(U.el('span.btn__label', { text: label }));
    if (onClick) U.on(b, 'click', onClick);
    return b;
  }
  function emptyArt() { return PW.samples.preview('heart', 3); }

  PW.UI = { modal, confirm, prompt, infoBox, toast, nudge, menu, closeMenu, loader, empty, button, emptyArt, modalCount: () => modalStack.length, topModal: () => modalStack[modalStack.length - 1] || null, icon: (n, s) => U.icon(n, s) };
})();
