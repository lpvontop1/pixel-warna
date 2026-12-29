// PixelWarna — proxy/worker.js
// Proxy CORS untuk PixelWarna (Cloudflare Worker, gratis). Dipakai di web bila layanan
// gambar (Wikimedia, Openverse, Unsplash, Pinterest) tidak mengirim header CORS.
// Di aplikasi Android/Windows proxy TIDAK dibutuhkan (koneksi asli tanpa CORS via host).
//
// Pemakaian:
//   1. wrangler deploy  (lihat proxy/README.md) → https://<nama>.<akun>.workers.dev
//   2. Di PixelWarna: Pengaturan → Layanan online → Proxy kustom:
//        https://<nama>.<akun>.workers.dev/?url={url}
//      ({url} diganti aplikasi dengan URL terenkode; satu permintaan gambar per gambar).
//
// Batas: hanya GET, target harus http(s), 25 MB, 25 detik, cache 1 jam di edge.
// Catatan: Pinterest sering menolak pusat data — hasil paling andal tetap fetch asli
// dari aplikasi (Android/Windows). Penulis: zdn_gg

export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    if (u.pathname === '/health') return json({ ok: true, service: 'pixelwarna-proxy', author: 'zdn_gg', version: '1.0.0', time: new Date().toISOString() }, 200);
    if (u.pathname !== '/' && u.pathname !== '/raw') return json({ ok: false, error: ' endpoint tidak dikenal; pakai /?url=…' }, 404);
    const target = u.searchParams.get('url');
    if (!target || !/^https?:\/\//i.test(target)) return json({ ok: false, error: 'url tidak sah (harus http/https)' }, 400);
    if (isPrivate(target)) return json({ ok: false, error: 'target tidak diizinkan' }, 403);

    const upstream = await fetch(target, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(25000),
      headers: {
        'User-Agent': 'PixelWarna/1.0 (CORS proxy; color-by-number game; contact: zdn_gg)',
        'Accept': 'image/avif,image/webp,image/apng,image/*,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id,en;q=0.8',
      },
    });
    const type = upstream.headers.get('content-type') || 'application/octet-stream';
    const len = Number(upstream.headers.get('content-length') || 0);
    if (len > 25 * 1024 * 1024) return json({ ok: false, error: 'berkas terlalu besar (maks 25 MB)' }, 413);

    // Cache 1 jam di edge (proxy publik gratis membatasi jumlah permintaan).
    // Stream hanya boleh punya satu pembaca → tee() untuk cache dan respons.
    const headers = {
      'content-type': type,
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'content-type, content-length, x-pixelwarna-via',
      'cache-control': 'public, max-age=3600',
      'x-pixelwarna-via': 'upstream',
    };
    const cacheKey = new Request(target, { method: 'GET' });
    const cached = await caches.default.match(cacheKey);
    if (cached && cached.status === upstream.status) {
      const h = new Headers(cached.headers); h.set('x-pixelwarna-via', 'cache');
      return new Response(cached.body, { status: cached.status, headers: h });
    }
    if (!upstream.body) return new Response(null, { status: upstream.status, headers });
    let body = upstream.body;
    if (upstream.status === 200) {
      const [a, b] = upstream.body.tee();
      body = a;
      ctx.waitUntil(caches.default.put(cacheKey, new Response(b, { status: 200, headers })));
    }
    return new Response(body, { status: upstream.status, headers });
  },
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
  });
}

// Jangan jadi proxy menuju jaringan internal (SSRF)
function isPrivate(url) {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') ||
      /^(10\.|127\.|169\.254\.|192\.168\.|0\.|\[)/.test(h) ||
      /^(::1|fd|fe80)/.test(h);
  } catch (e) { return true; }
}
