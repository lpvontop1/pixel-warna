/* =====================================================================
   PixelWarna — samples.js
   Karya contoh bawaan (pixel art digambar sendiri, tanpa internet).
   Legend: huruf → warna; '.' → transparan (dilewati saat mewarnai).
   ===================================================================== */
(function () {
  'use strict';
  const PW = (window.PW = window.PW || {});
  const U = PW.util, E = PW.engine;

  // Baris dirata-kan ke lebar kanvas (kanan diisi '.') supaya tahan salah hitung.
  const R = (s, w) => s.padEnd(w, '.').slice(0, w);
  const art = (w, legend, lines) => ({ legend, rows: lines.map((l) => R(l, w)) });

  const HEART = art(16, { D: '#7a1224', M: '#c9273b', R: '#ef3b4f', L: '#ff7d8a', P: '#ffd3d8' }, [
    '',
    '..DDDD....DDDD',
    '.DPPPLD..DRRRRD',
    '.DPPLLLDDRRRRMD',
    '.DLLLLLLRRRRMMD',
    '.DLLLLLRRRRRMMD',
    '.DLLLLRRRRRRMMD',
    '..DLLLRRRRRMMD',
    '..DRRRRRRRRMMD',
    '...DRRRRRRMMD',
    '....DRRRRRMMD',
    '.....DDMMMD',
    '......DDDD',
    '.......DD',
    '', ''
  ]);
  const MUSH = art(16, { s: '#3a2418', R: '#e6332e', r: '#a92025', W: '#fffaf0', w: '#e8d3b3', G: '#45a04f' }, [
    '',
    '......ssss',
    '....ssWWRRss',
    '...sRWWRRRRRs',
    '..sWWRRRRRRRRs',
    '.sRRRRRWWRRRRRs',
    '.sRRRRRRRRRRrrs',
    '..ssssssssssss',
    '...swwwwwwwws',
    '...swWwwwwwws',
    '...swWwwwwwws',
    '...swwwwwwwws',
    '...swwwwwwwws',
    '..GswwwwwwwwsG',
    '.GGssssssssssGG',
    '.GGG..GGGG..GGG'
  ]);
  const FLOWER = art(16, { P: '#f2649a', p: '#ffa6c6', d: '#c93373', G: '#3a9a4f', L: '#6ecb72' }, [
    '',
    '....PPPPPPPP',
    '...ppPPPPPPPd',
    '..pppPPPPPPPPdd',
    '..ppPPPPPPPPPdd',
    '..dPPPPPPPPPPdd',
    '...dPPPPPPPPdd',
    '....ddPPPPdd',
    '......dGGd',
    '..LLL..GG..LLL',
    '.LLLLL.GG.LLLLL',
    '..LLLL.GG.LLLL',
    '...LLL.GG.LLL',
    '......dGGd',
    '......GGGG',
    ''
  ]);
  // Kucing: kepala simetris dibangun dengan band() agar outline kiri-kanan selalu ada.
  const O20 = 'O'.repeat(20);
  const band = (w, inner) => '.'.repeat((24 - w) / 2) + 'K' + inner + 'K' + '.'.repeat((24 - w) / 2);
  const CAT = art(24, { K: '#1d1a16', O: '#f28a2e', o: '#c9611b', C: '#fff0d4', P: '#f4a6b8', G: '#3b8f4a' }, [
    '',
    '...KK..............KK',
    '..KOOK............KOOK',
    '..KOOOK..........KOOOK',
    '..KOOOOKKKKKKKKKKOOOOK',
    band(22, O20),
    band(22, 'OOOOOooOOOOOOOOooOOO'),
    band(22, 'OOOooooOOOOOOooooOOO'),
    band(22, O20),
    band(22, O20),
    band(22, 'OOOGGGGOOOOOOOOGGGGOO'),
    band(22, 'OOOGKGGGOOOOOOGGKGOO'),
    band(22, 'OOOGGGGOOOOOOOOGGGGOO'),
    band(22, O20),
    band(22, 'OOOOOOOOOPPOOOOOOOOOK'),
    band(22, 'OOOOOOOOOoOOOoOOOOOO'),
    band(22, 'OOOOOOOOOCOOOOOOOOOO'),
    band(22, O20),
    band(20, 'O'.repeat(18)),
    band(18, 'O'.repeat(16)),
    band(14, 'O'.repeat(12)),
    band(10, 'O'.repeat(8)),
    '........KKKKKKKK........',
    ''
  ]);
  const ROCKET = art(24, { N: '#e8452f', n: '#a82a1e', W: '#f2f4f8', w: '#c9cfdd', B: '#62b6e8', b: '#2d6fa8', F: '#f6a531', f: '#ff6a2d' }, [
    '...........NN',
    '..........NNNN',
    '.........NNNNNN',
    '.........NnNNNN',
    '........NnNNNNNN',
    '........NnNNNNNN',
    '.......WWWWWWWWWW',
    '.......WwwwwwwwwW',
    '.......WwBBBBBwwW',
    '.......WwBbbbbBwW',
    '.......WwBBBBBwwW',
    '.......WwwwwwwwwW',
    '.......WwwwwwwwwW',
    '......NWwwwwwwwwWN',
    '.....NNWwwwwwwwwWNN',
    '....NNNWwwwwwwwwWNNN',
    '....NNNWwwwwwwwwWNNN',
    '...NNNNWwwwwwwwwWNNNN',
    '...NNNnWwwwwwwwwWnNNN',
    '......nWwwwwwwwwWn',
    '........nnnnnnnn',
    '.........FfFfFf',
    '..........FfFf',
    '...........fF'
  ]);

  /** Pemandangan prosedural → {w, h, grid[y][x] = hex | null}. */
  function sunset() {
    const w = 48, h = 48, grid = [];
    const sky = ['#ffd48a', '#ffb36b', '#f07d5a', '#c94f63'];
    const sun = '#fff3c4', rim = '#ffcf5c', far = '#6b4c7a', near = '#3d2d52', ground = '#2a1f3a', tree = '#1d1530';
    for (let y = 0; y < h; y++) {
      const row = [];
      for (let x = 0; x < w; x++) {
        const dx = x - 32, dy = y - 24, d2 = dx * dx + dy * dy;
        let c = sky[Math.min(3, Math.floor(y / 10))];
        if (d2 <= 49 && y <= 32) c = d2 >= 30 ? rim : sun;
        if (y >= 22 && y <= 33 && Math.abs(x - 12) <= (33 - y) * 0.9) c = far;
        if (y >= 22 && y <= 33 && Math.abs(x - 14) <= (33 - y) * 0.55) c = near;
        if (y > 33) c = ground;
        if (y >= 30 && y <= 35 && (x === 4 || x === 7 || y === 30)) c = tree;
        row.push(c);
      }
      grid.push(row);
    }
    return { w, h, grid };
  }
  function aquarium() {
    const w = 64, h = 64, grid = [];
    const water = ['#1b6fa8', '#1f7bb5', '#2588c2', '#2c96cf'];
    const sand = '#d9b36c', sand2 = '#b8904a', weed = '#2f8f4e', weed2 = '#49b35f', fish = '#ff8a3d', fish2 = '#ffb36b', eye = '#1a1a1a', bub = '#bfe6ff';
    for (let y = 0; y < h; y++) { const row = []; for (let x = 0; x < w; x++) row.push(y < 12 ? water[3] : y < 28 ? water[2] : y < 44 ? water[1] : water[0]); grid.push(row); }
    for (let y = 56; y < h; y++) for (let x = 0; x < w; x++) grid[y][x] = ((x * 7 + y * 3) % 11) < 6 ? sand : sand2;
    [[8, 14], [14, 9], [24, 12], [46, 16], [54, 10]].forEach(([x0, len], k) => {
      for (let i = 0; i < len; i++) {
        const y = 55 - i, x = x0 + Math.round(Math.sin(i * 0.7 + k) * 1.6);
        if (y < 0 || x < 0 || x >= w) continue;
        grid[y][x] = i % 3 === 0 ? weed2 : weed;
        if (i % 4 === 2 && x + 1 < w) grid[y][x + 1] = weed2;
      }
    });
    [[30, 22, 1], [18, 36, -1], [44, 40, 1]].forEach(([cx, cy, dir]) => {
      for (let y = -4; y <= 4; y++) for (let x = -7; x <= 7; x++) if ((x * x) / 49 + (y * y) / 16 <= 1) grid[cy + y][cx + x] = y > 1 ? fish2 : fish;
      for (let y = -3; y <= 3; y++) for (let x = 0; x <= 3; x++) grid[cy + y][cx + dir * (8 + x)] = fish;
      grid[cy - 1][cx + dir * 5] = eye;
    });
    [[36, 30], [37, 27], [22, 20], [47, 14], [50, 9]].forEach(([x, y]) => { grid[y][x] = bub; grid[y][x + 1] = bub; grid[y - 1][x] = bub; grid[y - 1][x + 1] = bub; });
    return { w, h, grid };
  }

  const DEFS = [
    { key: 'heart', name: 'Hati kecil', art: HEART, hint: 'pemanasan' },
    { key: 'mushroom', name: 'Jamur merah', art: MUSH, hint: 'klasik' },
    { key: 'flower', name: 'Tulip', art: FLOWER, hint: '5 warna' },
    { key: 'cat', name: 'Kucing oren', art: CAT, hint: '24×24' },
    { key: 'rocket', name: 'Roket', art: ROCKET, hint: '24×24' },
    { key: 'sunset', name: 'Senja di bukit', gen: sunset, hint: 'prosedural' },
    { key: 'aquarium', name: 'Akuarium', gen: aquarium, hint: 'prosedural' }
  ];

  /** Susun targets (nomor = urutan warna muncul pertama kali) dari grid warna. */
  function fromGrid(w, h, get) {
    const legend = [], index = new Map();
    const targets = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = get(x, y);
      if (!c) continue;
      let n = index.get(c);
      if (!n) { n = legend.length + 1; index.set(c, n); legend.push(c); }
      targets[y * w + x] = n;
    }
    // urutkan nomor terang → gelap agar konsisten dengan mode bawaan aplikasi
    const perm = PW.imageproc.orderPerm(legend, 'light');
    return { cols: w, rows: h, palette: perm.map((i) => legend[i]), targets: PW.imageproc.reindex(targets, perm) };
  }

  PW.samples = {
    DEFS,
    get(key) { return DEFS.find((d) => d.key === key); },
    build(key) {
      const d = PW.samples.get(key);
      if (!d) throw new Error('contoh tidak dikenal: ' + key);
      if (d.gen) { const g = d.gen(); return Object.assign(fromGrid(g.w, g.h, (x, y) => g.grid[y][x]), { name: d.name }); }
      const rows = d.art.rows, w = rows[0].length;
      return Object.assign(fromGrid(w, rows.length, (x, y) => { const ch = rows[y][x]; return ch === '.' ? null : d.art.legend[ch] || null; }), { name: d.name });
    },
    createProject(key) {
      const b = PW.samples.build(key);
      return E.create({ cols: b.cols, rows: b.rows, palette: b.palette, targets: b.targets, name: b.name, source: { provider: 'sample', key } });
    },
    /** Gambar tujuan untuk pratinjau. */
    preview(key, scale) {
      const b = PW.samples.build(key);
      const p = E.create(b);
      return E.renderCanvas(p, { target: true, scale: scale || 4 }).toDataURL('image/png');
    },
    STARTERS: ['heart', 'mushroom']
  };
})();
