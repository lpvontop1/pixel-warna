# Proxy CORS PixelWarna (Cloudflare Worker)

Di **web** (bukan aplikasi), browser memblokir permintaan lintas-domain yang tidak mengirim
header CORS. Aplikasi sudah punai rantai fallback: langsung → proxy bawaan publik
(allorigins.win, codetabs.com, corsproxy.io). Proxy publik kadang lambat atau mati, jadi
Anda bisa menjalankan proxy sendiri secara gratis dengan Cloudflare Workers:

```bash
# sekali saja
npm install -g wrangler
wrangler login
cd proxy
wrangler deploy            # memakai wrangler.toml di folder ini → https://pixelwarna-proxy.<akun>.workers.dev
```

Uji: `https://<nama>.<akun>.workers.dev/health` → `{"ok":true,"service":"pixelwarna-proxy",…}`

Lalu di PixelWarna: **Pengaturan → Layanan online → Proxy kustom** isi

```
https://<nama>.<akun>.workers.dev/?url={url}
```

`{url}` diganti aplikasi dengan URL target terenkode. (Tanpa `{url}`, aplikasi menambahkan
`?url=` otomatis.) Setelah itu, gambar dari layanan yang memblokir CORS akan diteruskan lewat
proxy ini sebelum proxy bawaan.

Catatan:
- Di **aplikasi Android dan Windows** fetch dilakukan host secara asli (tanpa CORS), jadi
  proxy umumnya tidak dibutuhkan.
- Pinterest (`i.pinimg.com`) menolak pusat data; proxy mana pun bisa gagal untuknya.
- Kode proxy: `worker.js` (MIT). Penulis: zdn_gg
