/* =====================================================================
   PixelWarna — providers.js
   Sumber gambar: unggah, Wikimedia Commons, Openverse, Unsplash, Pinterest.
   Jaringan: coba langsung → fetch asli (Kotlin, tanpa CORS) → proxy kustom →
   proxy bawaan. Semua hasil seragam: {id,title,author,license,thumb,url,pageUrl}.
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util;
  const UA = 'PixelWarna/1.0 (color-by-number game; contact: zdn_gg)';
  const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  const MAX_RESPONSE = 40 * 1024 * 1024;   // batas respons (aplikasi memproses ≤25 MB)
  const BUILTIN_PROXIES = [
    { id: 'allorigins', name: 'allorigins.win', url: 'https://api.allorigins.win/raw?url={url}' },
    { id: 'codetabs', name: 'codetabs.com', url: 'https://api.codetabs.com/v1/proxy?quest={url}' },
    { id: 'corsproxy', name: 'corsproxy.io', url: 'https://corsproxy.io/?url={url}' }
  ];

  class NetError extends Error {
    constructor(msg, opts) { super(msg); Object.assign(this, opts || {}); }
  }
  const withTimeout = (ms) => {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms);
    return { signal: c.signal, done: () => clearTimeout(t) };
  };
  async function direct(url, opts) {
    if (!/^https?:\/\//i.test(url)) throw new NetError('URL tidak sah', { invalid: true });   // hanya http(s): bukan file:, data:, jaringan internal
    const to = withTimeout(opts.timeout || 25000);
    try {
      const r = await fetch(url, { signal: to.signal, headers: opts.headers || {}, credentials: 'omit' });
      if (!r.ok) throw new NetError('HTTP ' + r.status, { status: r.status });
      const cl = +(r.headers.get('content-length') || 0);
      if (cl > MAX_RESPONSE) { try { r.body.cancel(); } catch (e) { /* abaikan */ } throw Object.assign(new NetError('berkas terlalu besar (maks 40 MB)'), { tooLarge: true }); }
      return r;
    } catch (e) {
      const err = new NetError(e && e.name === 'AbortError' ? 'habis waktu' : (e.status ? e.message : 'jaringan/CORS'), { status: e.status || 0, cors: !(e && e.status), network: !(e && e.status) });
      throw err;
    } finally { to.done(); }
  }
  /** Ambil teks dengan rantai fallback. mengembalikan {text, via} */
  async function text(url, opts) {
    opts = opts || {};
    const S = PW.settings.get();
    const errors = [];
    try { const r = await direct(url, opts); return { text: await r.text(), via: 'direct' }; }
    catch (e) { errors.push('langsung: ' + e.message); }
    if (!opts.noNative && PW.bridge.isNative()) {
      try {
        const res = await PW.bridge.fetchUrl(url, { headers: opts.headers || {} });
        if (res && res.ok && res.bytes != null) return { text: U.utf8dec(U.base64ToBytes(res.bytes)), via: 'native' };
        errors.push('native: ' + (res && res.error ? res.error : 'HTTP ' + (res && res.status)));
      } catch (e) { errors.push('native: ' + e.message); }
    }
    const list = [];
    if (opts.noProxy) throw new NetError(errors[0] || 'tidak terjangkau', { chain: errors });
    if (S.customProxy && /^https?:\/\//i.test(S.customProxy.trim())) list.push({ id: 'custom', name: 'kustom', url: S.customProxy.trim() });   // hanya http(s)
    if (S.useBuiltinProxies !== false) list.push(...BUILTIN_PROXIES);
    for (const p of list) {
      try {
        const r = await direct(p.url.replace('{url}', encodeURIComponent(url)), { timeout: 30000, noNative: true, headers: {} });
        const t = await r.text();
        if (t && t.length > 20) return { text: t, via: 'proxy:' + p.name };
        errors.push(p.name + ' jawaban kosong');
      } catch (e) { errors.push(p.name + ': ' + e.message); }
    }
    throw new NetError(errors.length ? errors[0] : 'tidak terjangkau', { chain: errors });
  }
  async function json(url, opts) {
    const { text: t, via } = await text(url, opts);
    try { return { data: JSON.parse(t), via }; }
    catch (e) { throw new NetError('balasan bukan JSON (layanan mungkin memblokir)', { via, chain: [t.slice(0, 120)] }); }
  }
  /** Ambil bytes gambar dengan fallback. */
  async function bytes(url, opts) {
    opts = opts || {};
    const S = PW.settings.get();
    const errors = [];
    try {
      const r = await direct(url, opts);
      const buf = await r.arrayBuffer();
      if (buf.byteLength < 64) throw new NetError('berkas terlalu kecil');
      return { bytes: new Uint8Array(buf), via: 'direct', type: r.headers.get('content-type') || '' };
    } catch (e) { errors.push('langsung: ' + e.message); }
    if (!opts.noNative && PW.bridge.isNative()) {
      try {
        const res = await PW.bridge.fetchUrl(url, { headers: opts.headers || {} });
        if (res && res.ok && res.bytes != null) return { bytes: U.base64ToBytes(res.bytes), via: 'native', type: res.contentType || '' };
        errors.push('native: ' + (res && res.error ? res.error : 'HTTP ' + (res && res.status)));
      } catch (e) { errors.push('native: ' + e.message); }
    }
    const list = [];
    if (S.customProxy && /^https?:\/\//i.test(S.customProxy.trim())) list.push({ id: 'custom', name: 'kustom', url: S.customProxy.trim() });   // hanya http(s)
    if (S.useBuiltinProxies !== false) list.push(...BUILTIN_PROXIES);
    for (const p of list) {
      try {
        const r = await direct(p.url.replace('{url}', encodeURIComponent(url)), { timeout: 45000, noNative: true, headers: {} });
        const buf = await r.arrayBuffer();
        if (buf.byteLength < 64) throw new NetError('berkas terlalu kecil');
        return { bytes: new Uint8Array(buf), via: 'proxy:' + p.name, type: r.headers.get('content-type') || '' };
      } catch (e) { errors.push(p.name + ': ' + e.message); }
    }
    throw new NetError(errors.length ? errors[0] : 'tidak terjangkau', { chain: errors });
  }
  const asBlob = (b, type) => new Blob([b], { type: type || 'application/octet-stream' });
  function failMessage(e, what) {
    if (e instanceof NetError) {
      if (e.signedOut) return e.message;
      if (e.status === 429) return 'Layanan membatasi jumlah permintaan (' + (what || 'sumber') + '). Tunggu sebentar lalu coba lagi.';
      if (e.status === 401 || e.status === 403) return 'Kunci API ditolak. Periksa kunci di Pengaturan → Layanan online.';
      if (e.status === 404) return 'Layanan tidak mengenal permintaan ini (' + (what || '') + ').';
      return 'Tidak bisa terhubung ke ' + (what || 'layanan') + ' — ' + e.message + (e.chain ? ' (dicoba: ' + e.chain.slice(0, 3).join('; ') + ')' : '');
    }
    return String(e && e.message || e);
  }

  // ── Wikimedia Commons ────────────────────────────────────────────────
  const commonsApi = 'https://commons.wikimedia.org/w/api.php';
  const wikimedia = {
    id: 'wikimedia', name: 'Wikimedia Commons', icon: 'wiki', kind: 'online',
    desc: 'Jutaan gambar bebas: foto, lukisan, peta, diagram.',
    async search(q, o) {
      o = o || {};
      const params = {
        action: 'query', format: 'json', origin: '*',
        generator: 'search', gsrsearch: q + ' filetype:bitmap', gsrnamespace: 6, gsrlimit: 40, gsroffset: (o.page || 0) * 40,
        prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: 560
      };
      const { data } = await json(commonsApi + '?' + Object.keys(params).map((k) => k + '=' + encodeURIComponent(params[k])).join('&'), { headers: { 'Api-User-Agent': UA }, timeout: 20000 });
      const pages = (data.query && data.query.pages) || {};
      const items = Object.values(pages).map((pg) => {
        const ii = pg.imageinfo && pg.imageinfo[0];
        if (!ii) return null;
        const md = ii.extmetadata || {};
        return {
          id: 'wm' + pg.pageid, title: pg.title.replace(/^File:/, ''), author: U.stripHtml((md.Artist && (md.Artist.value || '')) || '').slice(0, 60),
          license: U.stripHtml((md.LicenseShortName && md.LicenseShortName.value) || ''),
          thumb: ii.thumburl || ii.url, url: (ii.thumburl || ii.url).replace(/\/(\d+)px-/, '/1600px-'),
          pageUrl: ii.descriptionurl, width: ii.width, height: ii.height, provider: 'wikimedia'
        };
      }).filter(Boolean);
      return { items, more: !!(data.continue && data.continue.gsroffset) };
    },
    async load(item) { const r = await bytes(item.url, { headers: { 'Api-User-Agent': UA } }); return { blob: asBlob(r.bytes, r.type), via: r.via }; }
  };

  // ── Openverse ────────────────────────────────────────────────────────
  const openverse = {
    id: 'openverse', name: 'Openverse', icon: 'openverse', kind: 'online',
    desc: 'Cari gambar berlisensi terbuka dari Flickr, museum, arsip.',
    async search(q, o) {
      o = o || {};
      const headers = { Accept: 'application/json' };
      const S = PW.settings.get();
      if (S.openverseKey) headers.Authorization = 'Bearer ' + S.openverseKey;
      const { data } = await json('https://api.openverse.org/v1/images/?' + new URLSearchParams({ q, page_size: 20, page: (o.page || 0) + 1 }).toString(), { headers, timeout: 20000 });
      const items = (data.results || []).map((r) => ({
        id: 'ov' + r.id, title: (r.title || '').slice(0, 90) || 'Tanpa judul', author: (r.creator || '').slice(0, 60),
        license: [r.license, r.license_version].filter(Boolean).join(' ').toUpperCase(),
        thumb: r.thumbnail, url: r.url, pageUrl: r.foreign_landing_url, width: r.width, height: r.height, provider: 'openverse', source: r.source
      }));
      return { items, more: (o.page || 0) + 1 < (data.page_count || 1) };
    },
    async load(item) { const r = await bytes(item.url); return { blob: asBlob(r.bytes, r.type), via: r.via }; }
  };

  // ── Unsplash (API resmi, kunci pemain) ───────────────────────────────
  const unsplash = {
    id: 'unsplash', name: 'Unsplash', icon: 'camera', kind: 'online', needsKey: 'unsplashKey',
    desc: 'Foto beresolusi tinggi. Perlu access key gratis (API resmi).',
    async search(q, o) {
      o = o || {};
      const S = PW.settings.get();
      if (!S.unsplashKey) throw new NetError('Perlu access key Unsplash.', { needsKey: true });
      const { data } = await json('https://api.unsplash.com/search/photos?' + new URLSearchParams({ query: q, per_page: 24, page: (o.page || 0) + 1 }).toString(), { headers: { Authorization: 'Client-ID ' + S.unsplashKey, 'Accept-Version': 'v1' }, timeout: 20000 });
      const items = (data.results || []).map((r) => ({
        id: 'us' + r.id, title: (r.description || r.alt_description || '').slice(0, 90) || 'Foto ' + (r.user && r.user.name ? 'oleh ' + r.user.name : ''),
        author: (r.user && r.user.name) || '', license: 'Lisensi Unsplash', thumb: r.urls && r.urls.thumb, url: (r.urls && r.urls.raw || r.urls && r.urls.full) + (r.urls && r.urls.raw ? '&w=1800&q=85&fm=jpg' : ''),
        pageUrl: r.links && r.links.html, width: r.width, height: r.height, provider: 'unsplash'
      }));
      return { items, more: (o.page || 0) + 1 < (data.total_pages || 1) };
    },
    async load(item) { const r = await bytes(item.url); return { blob: asBlob(r.bytes, r.type), via: r.via }; }
  };

  // ── Pinterest ────────────────────────────────────────────────────────
  // Catatan: tanpa login, halaman pencarian Pinterest hanya menampilkan dinding "masuk"
  // (tanpa pin) dan titik API internal membalas 403. Pencarian lewat API v5 resmi perlu token
  // pemain (Pengaturan → Layanan online). Tanpa token, hasil "kosong karena belum masuk"
  // ditandai supaya antarmuka menawarkan jalan lain (bukan satu gambar sampah).
  function parsePins(html) {
    const found = new Map();
    // hanya gambar pin dari domain Pinterest sendiri, dan jumlahnya dibatai (data JSON bisa sangat besar)
    const add = (pin) => { if (found.size >= 60 || !pin || !pin.id || !/^https:\/\/i\.pinimg\.com\//.test(pin.url || '') || found.has(pin.id)) return; found.set(pin.id, pin); };
    const m = html.match(/<script id="__PWS_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    let parsed = null;
    if (m) { try { parsed = JSON.parse(m[1]); } catch (e) { parsed = null; } }
    const walk = (node, depth) => {
      if (!node || typeof node !== 'object' || depth > 24) return;
      if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
      if (node.images && typeof node.images === 'object' && node.id && typeof node.id === 'string' && node.images.orig) {
        const pick = node.images.orig || node.images['736x'] || node.images['564x'] || node.images['474x'];
        if (pick && pick.url) add({ id: node.id, title: node.title || node.description || node.grid_title || '', link: node.link, url: String(pick.url || '').replace(/\/(\d+)x\//, '/736x/'), w: pick.width, h: pick.height });
      }
      for (const k in node) walk(node[k], depth + 1);
    };
    if (parsed) walk(parsed, 0);
    // cadangan: URL gambar pin yang benar-benar dipakai sebagai pin (harus banyak — dinding login
    // hanya memuat 1 gambar hiasan, yang tidak boleh dihitung sebagai hasil)
    if (!found.size) {
      const re = /https:\/\/i\.pinimg\.com\/(?:\d+x|originals|236x|564x|736x)\/[a-f0-9\/]+\.(?:jpg|jpeg|png|webp)/g;
      const seen = new Set();
      let mm; const list = [];
      while ((mm = re.exec(html)) && list.length < 120) {
        if (seen.has(mm[0])) continue;
        seen.add(mm[0]); list.push(mm[0].replace(/\/(\d+)x\//, '/736x/').replace('/originals/', '/736x/'));
      }
      if (list.length >= 4) list.forEach((url, i) => add({ id: 'url' + i, title: '', url }));
    }
    return Array.from(found.values());
  }
  const pinterest = {
    id: 'pinterest', name: 'Pinterest', icon: 'pin', kind: 'online',
    desc: 'Ilustrasi, pixel art, dan lukisan dari pin. Pencarian tanpa token dibatasi Pinterest (perlu masuk) — tekan tombol kunci untuk informasi.',
    async search(q, o) {
      o = o || {};
      const page = (o.page || 0) + 1;
      const S = PW.settings.get();
      if (S.pinterestToken) {
        const { data } = await json('https://api.pinterest.com/v5/search/pins?' + new URLSearchParams({ query: q, page_size: 25 }).toString(), { headers: { Authorization: 'Bearer ' + S.pinterestToken, Accept: 'application/json' }, noProxy: true, timeout: 20000 });
        const items = ((data && data.items) || []).map((r) => ({ id: 'pt' + r.id, title: (r.title || r.description || '').slice(0, 90), author: (r.pin_description && r.board_owner) || '', license: 'Pin Pinterest', thumb: (r.images && (r.images['150x150'] || {}).url) || '', url: (r.images && ((r.images['1200x'] || r.images['736x'] || r.images['600x'] || r.images['150x150']) || {}).url) || '', pageUrl: 'https://www.pinterest.com/pin/' + r.id + '/', provider: 'pinterest' })).filter((i) => i.url);
        return { items, more: data && data.bookmark != null };
      }
      const { text: html, via } = await text('https://www.pinterest.com/search/pins/?q=' + encodeURIComponent(q) + '&rs=typed&page=' + page, { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' }, timeout: 30000 });
      const pins = parsePins(html);
      if (!pins.length) {
        // tanpa login halaman pencarian hanya "cangkang" tanpa pin → penanda agar wizard menawarkan sumber lain
        throw Object.assign(new NetError('Pinterest hanya menampilkan hasil pencarian bagi pengguna yang sudah masuk. Isi token API di Pengaturan → Layanan online, atau cari kata yang sama di sumber lain.'), { signedOut: true, via });
      }
      const items = pins.map((p) => ({ id: 'p' + p.id, title: U.stripHtml(p.title || '').slice(0, 90), author: '', license: 'Pin Pinterest', thumb: p.url.replace(/\/\d+x\//, '/236x/'), url: p.url, pageUrl: p.link || 'https://www.pinterest.com/pin/' + String(p.id).replace(/^p/, '') + '/', width: p.w, height: p.h, provider: 'pinterest' }));
      return { items, more: items.length >= 10, via };
    },
    async load(item) {
      const headers = { 'User-Agent': BROWSER_UA, Referer: 'https://www.pinterest.com/' };
      const r = await bytes(item.url, { headers });
      return { blob: asBlob(r.bytes, r.type || 'image/jpeg'), via: r.via };
    }
  };

  const registry = [wikimedia, openverse, unsplash, pinterest];
  PW.providers = {
    registry, BUILTIN_PROXIES, NetError, text, json, bytes, failMessage,
    get: (id) => registry.find((p) => p.id === id),
    /** Uji layanan & proxy; mengembalikan daftar status untuk layar Pengaturan. */
    async diagnose() {
      const out = [];
      for (const p of registry) {
        const row = { id: p.id, name: p.name, ok: false, note: '' };
        const t0 = Date.now();
        try {
          if (p.id === 'unsplash' && !PW.settings.get().unsplashKey) { row.note = 'perlu access key'; row.state = 'key'; }
          else if (p.id === 'pinterest' && !PW.bridge.isNative() && !PW.settings.get().customProxy) { row.note = 'di web butuh proxy'; row.state = 'warn'; }
          else { const r = await p.search('pixel art', { page: 0 }); row.ok = !!(r.items && r.items.length); row.note = r.items.length + ' hasil' + (r.via ? ' via ' + r.via : ''); }
        } catch (e) { row.note = failMessage(e, p.name); if (e && e.signedOut) row.state = 'key'; }
        row.ms = Date.now() - t0;
        out.push(row);
      }
      return out;
    }
  };
})();
