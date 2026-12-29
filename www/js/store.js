/* =====================================================================
   PixelWarna — store.js
   Penyimpanan internal (IndexedDB) + ekspor/impor.
   - 'projects' : rekaman lengkap (typed array disimpan efisien)
   - 'summaries': ringkasan + thumbnail untuk galeri (tanpa array besar)
   - 'settings'  : satu rekaman 'app'
   Format ekspor .pxw = header "PXW1" + JSON + array mentah (LE).
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine;
  const DB_NAME = 'pixelwarna', VERSION = 1;
  const MAGIC = 0x31575850; // "PXW1" little-endian
  const MAX_FILE = 128 * 1024 * 1024, MAX_HEADER = 8 * 1024 * 1024;
  let db = null;

  const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error || new Error('kesalahan IndexedDB')); });
  function openDb() {
    if (!window.indexedDB) return Promise.reject(new Error('IndexedDB tidak tersedia'));
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('summaries')) d.createObjectStore('summaries', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'k' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error || new Error('tidak bisa membuka IndexedDB'));
      r.onblocked = () => reject(new Error('database terkunci'));
    });
  }
  function run(store, mode, fn) {
    if (!db) return Promise.reject(new Error('penyimpanan belum siap'));
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      let out;
      const os = tx.objectStore(store);
      try { out = fn(os); } catch (e) { try { tx.abort(); } catch (_) {} reject(e); return; }
      tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
      tx.onerror = () => reject(tx.error || new Error('transaksi gagal'));
      tx.onabort = () => reject(tx.error || new Error('transaksi dibatalkan'));
    });
  }
  function reqAll(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  const S = (PW.store = {
    persistent: false,
    async init() {
      try { db = await openDb(); S.persistent = true; } catch (e) { S.persistent = false; console.warn('PixelWarna: IndexedDB tidak tersedia, mode sementara.', e); }
      return S;
    },
    /** Bila benar-benar tanpa IDB, peringatkan pemain bahwa kemajuan tidak tersimpan. */
    get available() { return !!db; },

    // ── Pengaturan ──────────────────────────────────────────────────────
    async getSettings() {
      if (!db) return {};
      try { const rec = await run('settings', 'readonly', (os) => os.get('app')); return (rec && rec.v) || {}; } catch (e) { return {}; }
    },
    async setSettings(obj) {
      if (!db) return false;
      try { await run('settings', 'readwrite', (os) => os.put({ k: 'app', v: obj })); return true; } catch (e) { return false; }
    },

    // ── Proyek ───────────────────────────────────────────────────────────
    async listSummaries() {
      if (!db) return [];
      try {
        const all = await run('summaries', 'readonly', (os) => os.getAll());
        all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        return all;
      } catch (e) { return []; }
    },
    async loadProject(id) {
      if (!db) return null;
      try {
        const rec = await run('projects', 'readonly', (os) => os.get(id));
        if (!rec) return null;
        return E.validate(rec);
      } catch (e) { console.error('PixelWarna: rekaman rusak', id, e); return null; }
    },
    /** Simpan proyek + ringkasan dalam satu transaksi. */
    async saveProject(p, thumb) {
      if (!db) return false;
      const rec = {};
      for (const k in p) if (k !== 'remaining' && k !== '_rgbCache' && typeof p[k] !== 'function') rec[k] = p[k];
      rec.updatedAt = p.updatedAt = Date.now();
      const sum = E.summary(p, thumb || null);
      sum.updatedAt = rec.updatedAt;
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['projects', 'summaries'], 'readwrite');
        tx.objectStore('projects').put(rec);
        tx.objectStore('summaries').put(sum);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error('transaksi gagal'));
        tx.onabort = () => reject(tx.error || new Error('transaksi dibatalkan (kuota penuh?)'));
      });
      return true;
    },
    async deleteProject(id) {
      if (!db) return false;
      try {
        await run('projects', 'readwrite', () => new Promise((resolve, reject) => {
          const tx = db.transaction(['projects', 'summaries'], 'readwrite');
          tx.objectStore('projects').delete(id); tx.objectStore('summaries').delete(id);
          tx.oncomplete = () => resolve(true); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
        }));
        return true;
      } catch (e) { return Promise.reject(e); }
    },
    async clearProjects() {
      if (!db) return false;
      await run('projects', 'readwrite', (os) => os.clear());
      await run('summaries', 'readwrite', (os) => os.clear());
      return true;
    },
    async allProjects() {
      if (!db) return [];
      const recs = await run('projects', 'readonly', (os) => os.getAll());
      const out = [];
      for (const r of recs) { try { out.push(E.validate(r)); } catch (e) { /* lewati yang rusak */ } }
      return out;
    },
    async storageEstimate() {
      if (navigator.storage && navigator.storage.estimate) { try { return await navigator.storage.estimate(); } catch (e) { /* lanjut */ } }
      return null;
    },

    // ── Ekspor / impor biner ─────────────────────────────────────────────
    encode(projects) {
      let total = 6;
      const headers = projects.map((p) => {
        const h = {};
        for (const k in p) if (k !== 'targets' && k !== 'cells' && k !== 'order' && k !== 'remaining' && k !== '_rgbCache' && typeof p[k] !== 'function') h[k] = p[k];
        const b = U.utf8(JSON.stringify(h));
        total += 4 + b.length + p.targets.byteLength + p.cells.byteLength + p.order.byteLength;
        return b;
      });
      const buf = new ArrayBuffer(total);
      const dv = new DataView(buf);
      dv.setUint32(0, MAGIC, true);
      dv.setUint16(4, projects.length, true);
      let o = 6;
      projects.forEach((p, i) => {
        const b = headers[i];
        dv.setUint32(o, b.length, true); o += 4;
        new Uint8Array(buf, o, b.length).set(b); o += b.length;
        new Uint8Array(buf, o, p.targets.byteLength).set(new Uint8Array(p.targets.buffer, p.targets.byteOffset, p.targets.byteLength)); o += p.targets.byteLength;
        new Uint8Array(buf, o, p.cells.byteLength).set(new Uint8Array(p.cells.buffer, p.cells.byteOffset, p.cells.byteLength)); o += p.cells.byteLength;
        new Uint8Array(buf, o, p.order.byteLength).set(new Uint8Array(p.order.buffer, p.order.byteOffset, p.order.byteLength)); o += p.order.byteLength;
      });
      return new Uint8Array(buf, 0, o);
    },
    /** decode(buffer) → { projects } ; melempar Error jika format tidak sah */
    decode(buffer, opts) {
      const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      if (u8.length < 6) throw new Error('Berkas terlalu pendek.');
      if (u8.length > MAX_FILE) throw new Error('Berkas terlalu besar (maks 128 MB).');   // jangan alokasi untuk berkas mencurigakan
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      if (dv.getUint32(0, true) !== MAGIC) throw new Error('Ini bukan berkas PixelWarna (.pxw).');
      const count = dv.getUint16(4, true);
      if (count < 1) throw new Error('Berkas tidak berisi karya.');
      let o = 6;
      const out = [];
      for (let i = 0; i < count; i++) {
        if (o + 4 > u8.length) throw new Error('Berkas terpotong.');
        const hl = dv.getUint32(o, true); o += 4;
        if (hl > MAX_HEADER) throw new Error('Berkas tidak sah (header terlalu besar).');
        if (o + hl > u8.length) throw new Error('Berkas terpotong.');
        const h = JSON.parse(U.utf8dec(u8.subarray(o, o + hl))); o += hl;
        const n = h.cols * h.rows;
        const need = n * 8;
        if (o + need > u8.length) throw new Error('Berkas terpotong.');
        if (!(n > 0) || n > E.MAX_CELLS) throw new Error('Kanvas di luar batas.');
        h.targets = new Uint16Array(n); new Uint8Array(h.targets.buffer).set(u8.subarray(o, o + n * 2)); o += n * 2;
        h.cells = new Uint16Array(n); new Uint8Array(h.cells.buffer).set(u8.subarray(o, o + n * 2)); o += n * 2;
        h.order = new Uint32Array(n); new Uint8Array(h.order.buffer).set(u8.subarray(o, o + n * 4)); o += n * 4;
        try { E.validate(h); } catch (e) { throw new Error('Karya "' + (h.name || '?') + '" tidak sah: ' + e.message); }
        // pratinjau sumber hanya boleh data-URL buatan aplikasi: URL eksternal dari berkas orang lain
        // bisa membuat aplikasi "menelepon rumah" saat timelapse dibuka
        if (h.sourcePreview != null && !(typeof h.sourcePreview === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(h.sourcePreview))) delete h.sourcePreview;
        out.push(h);
      }
      return { projects: out };
    },
    /** Ekspor beberapa proyek → Blob */
    async exportBlob(ids) {
      let list;
      if (ids && ids.length) {
        list = [];
        for (const id of ids) { const p = await S.loadProject(id); if (p) list.push(p); }
      } else list = await S.allProjects();
      if (!list.length) throw Object.assign(new Error('Belum ada karya untuk diekspor.'), { empty: true });
      const bytes = S.encode(list);
      const stamp = new Date().toISOString().slice(0, 10);
      const name = (list.length === 1 ? U.safeName(list[0].name) + '.pxw' : 'pixelwarna-' + stamp + '.pxw').replace(/\s+/g, '_');
      return { blob: new Blob([bytes], { type: 'application/octet-stream' }), name, count: list.length, bytes };
    },
    /** Impor dari ArrayBuffer → { imported: [...], renamed } */
    async importBuffer(buffer) {
      const { projects } = S.decode(buffer);
      const imported = [];
      for (const p of projects) {
        const existing = await S.loadProject(p.id);
        if (existing) { p.id = U.uid('p'); p.name = (p.name + ' (impor)').slice(0, 60); }
        p.createdAt = p.createdAt || Date.now(); p.updatedAt = Date.now();
        imported.push(p);
      }
      // Validasi penuh sebelum menulis: bila satu gagal, tidak ada yang tersimpan.
      imported.forEach(E.validate);
      for (const p of imported) await S.saveProject(p, E.thumbnail(p, 96));
      return { imported };
    }
  });
})();
