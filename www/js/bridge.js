/* =====================================================================
   PixelWarna — bridge.js
   Satu API untuk tiga host:
     android → Kotlin @JavascriptInterface "AndroidHost"
     windows → host Rust (Tauri 2) lewat window.__TAURI__.core.invoke('pw_call')
     web     → fallback (unduhan, Web Share API, navigator.vibrate)
   Semua panggilan mengembalikan Promise; hasil dari host masuk lewat
   PW.bridge._nativeResult(id, json) (Android) atau jawaban invoke (Windows).
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const pending = new Map();
  let seq = 0;
  const webview = window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function' ? window.chrome.webview : null;
  /** Tauri: window.__TAURI__ disuntikkan host sebelum skrip halaman (withGlobalTauri). */
  const tauri = () => {
    const t = window.__TAURI__;
    return t && t.core && typeof t.core.invoke === 'function' ? t : null;
  };

  const B = (PW.bridge = {
    platform() { return window.AndroidHost ? 'android' : (tauri() || webview) ? 'windows' : 'web'; },
    isNative() { return B.platform() !== 'web'; },
    isTauri() { return !!tauri(); },
    version: '1.0.1',
    appInfo: null,

    /** Info aplikasi (platform, versi). Di-cache. */
    info() {
      if (B.appInfo) return Promise.resolve(B.appInfo);
      const p = B.platform();
      if (p === 'web') { B.appInfo = { platform: 'web', version: B.version, build: 'web' }; return Promise.resolve(B.appInfo); }
      if (window.AndroidHost && window.AndroidHost.getInfo) {
        try { B.appInfo = JSON.parse(window.AndroidHost.getInfo()); return Promise.resolve(B.appInfo); } catch (e) { /* lanjut ke call */ }
      }
      return B.call('info', {}, 1500).then((r) => (B.appInfo = r)).catch(() => (B.appInfo = { platform: p, version: B.version, build: 'unknown' }));
    },

    /** Panggil method host. mengembalikan Promise; di web jatuh ke fallback web. */
    call(name, args, timeoutMs) {
      args = args || {};
      const p = B.platform();
      if (p === 'web') return B.web(name, args);
      const id = 'c' + (++seq);
      return new Promise((resolve, reject) => {
        let timer = null;
        const done = (fn) => { if (timer) clearTimeout(timer); pending.delete(id); fn(); };
        pending.set(id, {
          resolve: (v) => done(() => resolve(v)),
          reject: (e) => done(() => reject(e))
        });
        if (timeoutMs) timer = setTimeout(() => { const h = pending.get(id); if (h) h.reject(Object.assign(new Error('host tidak merespons'), { timeout: true })); }, timeoutMs);
        try {
          if (p === 'android') {
            // Semua argumen diserialisasi; host memanggil _nativeResult/_nativeError.
            const ok = window.AndroidHost._call(id, name, JSON.stringify(args));
            if (!ok) throw Object.assign(new Error('metode host tidak tersedia'), { unavailable: true });
          } else if (tauri()) {
            // Windows (Tauri): satu dispatcher pw_call(name, argsJson) → JSON hasil
            tauri().core.invoke('pw_call', { name, args: JSON.stringify(args) }).then((raw) => {
              let v;
              try { v = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { v = { ok: true }; }
              B._nativeResult(id, v || { ok: true });
            }, (err) => B._nativeError(id, typeof err === 'string' ? err : (err && err.message) || String(err)));
          } else {
            webview.postMessage(JSON.stringify({ id, name, args }));
          }
        } catch (e) {
          const h = pending.get(id);
          if (h) h.reject(e); else { pending.delete(id); reject(e); }
        }
      });
    },

    /** Dipanggil oleh host Android (dan Windows via 'message'). */
    _nativeResult(id, json) {
      const h = pending.get(id); if (!h) return;
      try { h.resolve(typeof json === 'string' ? JSON.parse(json) : json); } catch (e) { h.reject(e); }
    },
    /** Balas event dari host (Windows: postMessage; Android: _nativeResult untuk id yang tertunda). */
    hostReply(id, result) {
      if (tauri()) tauri().core.invoke('pw_event_reply', { id });   // host Rust menutup jendela setelah flush
      else if (webview) webview.postMessage(JSON.stringify({ id, ok: true, result: result || {} }));
      else B._nativeResult(id, result || {});
    },
    _nativeError(id, msg) {
      const h = pending.get(id); if (!h) return;
      h.reject(new Error(String(msg || 'gagal pada host')));
    },

    // ── API publik ───────────────────────────────────────────────────────
    /** Getar singkat (Android / perangkat yang mendukung). */
    vibrate(ms) {
      const p = B.platform();
      try {
        if (p === 'android') window.AndroidHost.vibrate(ms || 40);
        else if (p === 'web' && navigator.vibrate) navigator.vibrate(ms || 40);
      } catch (e) { /* abaikan */ }
    },
    /** Simpan berkas ke penyimpanan device. mengembalikan {ok, path?} */
    saveFile(file) {
      return B.call('saveFile', file).then((r) => r || { ok: false });
    },
    /** Bagikan berkas/teks. mengembalikan {ok, method?} */
    share(data) {
      return B.call('share', data).then((r) => r || { ok: false });
    },
    /** Salin gambar PNG ke clipboard. mengembalikan boolean. */
    copyImage(bytes, mime) {
      return B.call('copyImage', { bytes: PW.util.bytesToBase64(bytes), mime: mime || 'image/png' }).then((r) => !!(r && r.ok));
    },
    /** Buka tautan di luar aplikasi. */
    openExternal(url) {
      if (!/^https?:\/\//i.test(url)) return Promise.resolve(false);
      return B.call('openExternal', { url }).then((r) => !!(r && r.ok), () => { try { window.open(url, '_blank', 'noopener'); } catch (e) { /* abaikan */ } return true; });
    },

    /** HTTP GET asli di host (tanpa CORS). → {ok, status, bytes(base64), contentType, error} */
    fetchUrl(url, opts) {
      if (!/^https?:\/\//i.test(url || '')) return Promise.resolve({ ok: false, error: 'URL tidak sah' });
      return B.call('fetchUrl', { url, headers: (opts && opts.headers) || {} }, 60000).catch((e) => ({ ok: false, error: e.message }));
    },

    // ── Fallback web ──────────────────────────────────────────────────────
    web(name, a) {
      const U = PW.util;
      switch (name) {
        case 'info': return Promise.resolve({ platform: 'web', version: B.version, build: 'web' });
        case 'vibrate': return Promise.resolve({ ok: true });
        case 'saveFile':
          try { U.download(new Blob([U.base64ToBytes(a.bytes || '')], { type: a.mime || 'application/octet-stream' }), a.name || 'berkas'); return Promise.resolve({ ok: true, method: 'download' }); }
          catch (e) { return Promise.reject(e); }
        case 'share': return B.webShare(a);
        case 'copyImage': return B.webCopyImage(a);
        case 'openExternal': try { window.open(a.url, '_blank', 'noopener'); return Promise.resolve({ ok: true }); } catch (e) { return Promise.resolve({ ok: false }); }
        case 'fetchUrl': return Promise.resolve({ ok: false, error: 'fetch asli hanya di aplikasi' });
        default: return Promise.reject(Object.assign(new Error('tidak didukung'), { unavailable: true }));
      }
    },
    async webShare(a) {
      const U = PW.util;
      const file = a.bytes ? new File([U.base64ToBytes(a.bytes)], a.name || 'pixelwarna.png', { type: a.mime || 'image/png' }) : null;
      const data = { title: a.title || 'PixelWarna', text: a.text || '' };
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
      if (navigator.share) { try { await navigator.share(data); return { ok: true, method: 'share' }; } catch (e) { if (e && e.name === 'AbortError') return { ok: false, canceled: true }; } }
      if (file) { U.download(file, a.name || 'pixelwarna.png'); return { ok: true, method: 'download' }; }
      try { await navigator.clipboard.writeText(a.text || ''); return { ok: true, method: 'clipboard' }; } catch (e) { return { ok: false }; }
    },
    async webCopyImage(a) {
      const U = PW.util;
      const blob = new Blob([U.base64ToBytes(a.bytes || '')], { type: a.mime || 'image/png' });
      try {
        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
        return { ok: true };
      } catch (e) { return { ok: false, error: String(e && e.message) }; }
    }
  });

  // Event dari host Tauri (mis. 'flush' saat jendela ditutup).
  function listenTauri() {
    const api = tauri();
    if (!api || !api.event || typeof api.event.listen !== 'function') return false;
    api.event.listen('pw-event', (e) => {
      const msg = e && e.payload;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') { B.ready = true; PW.app && PW.app.onHostReady && PW.app.onHostReady(msg); return; }
      if (msg.type === 'event') { PW.app && PW.app.onHostEvent && PW.app.onHostEvent(msg); }
    });
    return true;
  }
  if (tauri() && !listenTauri()) document.addEventListener('DOMContentLoaded', listenTauri);

  // Hasil dari host Windows (WebView2 postingan lama) datang sebagai pesan JSON.
  if (webview && !tauri()) {
    webview.addEventListener('message', (e) => {
      let msg = e.data;
      if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (err) { return; } }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') { B.ready = true; PW.app && PW.app.onHostReady && PW.app.onHostReady(msg); return; }
      if (msg.type === 'event') { PW.app && PW.app.onHostEvent && PW.app.onHostEvent(msg); return; }
      if (msg.id) { if (msg.ok) B._nativeResult(msg.id, msg.result === undefined ? { ok: true } : msg.result); else B._nativeError(msg.id, msg.error); }
    });
  }
})();
