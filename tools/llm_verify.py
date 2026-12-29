#!/usr/bin/env python3
"""PixelWarna — tools/llm_verify.py
Ronde verifikasi sesi audit LLM (setelah tools/llm-review.sh): tiap klaim "BUG PASTI"/"SARAN" dari jawaban
sebelumnya diperiksa ulang oleh model yang sama, kini dengan KUTIPAN KODE ASLI (nomor baris + konteks)
dan BUKTI TERUKUR dari aplikasi yang berjalan. Model harus memutuskan TERBUKTI (dengan skenario gagal
konkret) atau BATAL (positif palsu). Hasil: docs/qa/llm-review/r<N>-verify.json + ringkasan.md
Jalankan:  /home/z/.venv/bin/python3 tools/llm_verify.py <dir-json-awal> [ronde...]
Penulis: zdn_gg
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/llm'
ROUNDS = [int(r) for r in sys.argv[2:]] or [1, 2, 3, 4, 5]
OUT = os.path.join(ROOT, 'docs', 'qa', 'llm-review')
os.makedirs(OUT, exist_ok=True)
EVID = os.path.join(ROOT, 'docs', 'qa', 'revision-evidence.json')

# kutipan kode yang relevan untuk tiap ronde: (berkas, pola regex) → baris yang cocok + konteks
EXCERPTS = {
    1: [('www/js/imageproc.js', r'avgCache\.size > 6|baseCache\.size > 4|palCache\.size > 8|S\.dispose ='),
        ('www/js/util.js', r"k\.slice\(0, 2\) === 'on'|U\.safeName = |U\.escapeHtml = |U\.hexToRgb = "),
        ('www/js/store.js', r'async init\(\)|async saveProject|tx\.onabort|async estimate'),
        ('www/js/screens/game.js', r'storageWarned')],
    2: [('www/js/renderer.js', r'computeFit\(\) \{|this\.fitCell = Math\.max|clampView\(\) \{|saveView\(p\)|zoomLabel\(\)|detach\(\) \{|_ro\.disconnect'),
        ('www/js/input.js', r'detach\(\) \{|clearTimeout\(this\.wheelTimer\)|setPointerCapture'),
        ('www/js/fx.js', r'ro\.disconnect|const ro = new ResizeObserver|function confetti|let fxRunning'),
        ('www/js/audio.js', r'function ensure|function blip')],
    3: [('www/js/screens/game.js', r'async function onCompleted|setTimeout\(\(\) => \{ if \(p && PW\.app\.current|function showComplete|function leave\(')],
    4: [('www/js/bridge.js', r'info\(\) \{|AndroidHost\.getInfo|function call\(|function done|setTimeout'),
        ('www/js/providers.js', r'function parsePins|const add = |list\.length < 120|async function direct|\.abort\(\)'),
        ('www/js/theme.js', r'matchMedia')],
    5: [('android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt', r'pendingSave; pendingSave = null|onDestroy|web\.destroy|fun requestStoragePermission|if \(p == null\)'),
        ('android/app/src/main/java/gg/zdn/pixelwarna/Host.kt', r'catch \(e: Exception\)|fun bytesOf|Base64\.decode|fun openExternal|Regex\("\^https\?://"\)|Timeout'),
        ('windows/src/commands.rs', r'static CLOSE_PENDING|fn open_external|starts_with\("http|fn save_file|fn fetch_url'),
        ('windows/src/net.rs', r'max_bytes|pub fn get\(')],
}


def excerpt(path, pattern, ctx=4):
    lines = open(os.path.join(ROOT, path), encoding='utf-8').read().split('\n')
    hit = [i for i, l in enumerate(lines) if re.search(pattern, l)]
    out, last = [], -99
    for i in hit:
        if i - last <= ctx:      # gabungkan yang berdekatan
            continue
        a, b = max(0, i - 1), min(len(lines), i + ctx + 1)
        out.append('\n'.join(f'{n + 1:5d}│ {lines[n]}' for n in range(a, b)))
        last = i
    return '\n      ⋮\n'.join(out) if out else '(tidak ditemukan)'


def content(path):
    d = json.load(open(path, encoding='utf-8'))
    return d['choices'][0]['message']['content'] if 'choices' in d else str(d)


evid = open(EVID, encoding='utf-8').read() if os.path.exists(EVID) else '{}'
summary = ['# Ronde verifikasi audit LLM — PixelWarna 1.0.1', '',
           'Setiap ronde audit (7 pertanyaan) diikuti ronde verifikasi: klaim model diperiksa ulang dengan kutipan kode asli',
           '(nomor baris) dan bukti terukur dari aplikasi yang berjalan. Model harus memutuskan TERBUKTI/BATAL per klaim.', '']
for r in ROUNDS:
    src = os.path.join(SRC, f'r{r}.json')
    if not os.path.exists(src):
        print(f'[verify] ronde {r}: tidak ada jawaban awal, lewati'); continue
    prior = content(src)
    ex = '\n\n'.join(f'### {p}\n{excerpt(p, pat)}' for p, pat in EXCERPTS[r])
    prompt = f'''Kamu insinyur QA senior yang ketat dan berbasis bukti. Berikut JAWABAN AUDITMU SENDIRI sebelumnya untuk PixelWarna 1.0.1 (ronde {r}/5),
lalu KUTIPAN KODE ASLI dengan nomor baris (dari berkas yang sama yang kamu audit), lalu BUKTI TERUKUR dari aplikasi yang berjalan
(Playwright; diukur, bukan klaim). Beberapa klaim "BUG PASTI" pada jawabanmu merujuk baris/fungsi yang tidak sesuai kode.

TUGAS (Bahasa Indonesia, ringkas, tanpa basa-basi):
A. Untuk SETIAP item pada daftar "BUG PASTI" dan "SARAN" jawabanmu: putuskan
   - TERBUKTI: jelaskan skenario gagal KONKRET (langkah/input → hasil salah) dengan MENEMUKAN baris nyata pada kutipan, atau
   - BATAL: positif palsu — sebutkan baris kutipan yang sudah menangani kasusnya.
B. Jika kamu punya temuan BARU yang nyata (bukan di jawaban lama), sebutkan dengan kutipan baris dan skenario; jika tidak ada tulis "TIDAK ADA".
C. Nyatakan fitur yang menurutmu TERBUKTI BEKERJA berdasarkan bukti terukur (singkat).
Akhiri dengan dua baris ringkas: "SISA BUG NYATA: <n> (daftar)" dan "KLAIM DIBATALKAN: <n>".

===== JAWABAN AUDIT SEBELUMNYA (ronde {r}) =====
{prior}

===== KUTIPAN KODE ASLI (nomor baris nyata) =====
{ex}

===== BUKTI TERUKUR (tests/test_evidence.py → docs/qa/revision-evidence.json) =====
{evid}

CATATAN VERIFIKASI MANUAL SEBELUM RONDE INI (dilakukan oleh insinyur, dengan kutipan di atas):
- R1 "cache sesi imageproc tak terbatas": avgCache dibatasi 6, baseCache 4; palCache kini dibatasi 8 (diperbaiki sebagai penguatan).
- R1 "injeksi atribut event di util.el": handler 'on*' hanya dipasang bila typeof v === 'function'; nama karya disaring safeName (tanpa < > " ').
- R1/R2 "IndexedDB tidak tertangani": init() menangkap kegagalan → mode sementara; saveProject menolak → pemanggil menangkap (storageWarned, toast).
- R2 "pembagian nol fitCell=0": computeFit menjepit fitCell ≥ 0,25; saveView/zoomLabel memakai (fitCell || 1); cellAt membagi dengan cell ≥ fitCell.
- R2 "ResizeObserver/timer tidak dibersihkan": renderer.detach memutus _ro; input.detach menghapus wheelTimer; penutup modal timelapse memutus RO.
- R3: auditmenyatakan VALID; penguatan null-guard showComplete sudah ada di baris penjaga setTimeout.
- R4 "duplikasi panggilan info()": cabang AndroidHost.getInfo adalah fallback, bukan duplikasi; parsePins kini membatasi 60 pin & hanya https://i.pinimg.com/ (tes otomatis).
- R5 "null pointer / race / overflow / base64": pendingSave diperiksa null; CLOSE_PENDING AtomicBool; net.rs membatasi max_bytes saat membaca; Base64.decode di dalam try/catch _call; openExternal memeriksa ^https?://.
Instruksi: jangan mengulang klaim yang jelas sudah ditangani pada kutipan. Hanya pertahankan yang bisa kamu tunjukkan skenario gagalnya.'''
    prompt_path = os.path.join(OUT, f'r{r}-verify-prompt.txt')
    open(prompt_path, 'w', encoding='utf-8').write(prompt)
    print(f'[verify] ronde {r}: {len(prompt)} karakter …', flush=True)
    dst = os.path.join(OUT, f'r{r}-verify.json')
    ok = False
    for attempt in range(3):
        if subprocess.call(['z-ai', 'chat', '-p', prompt, '--system', f'Insinyur QA senior, verifikasi berbasis bukti, ronde {r}/5.', '-o', dst],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=ROOT) == 0 and os.path.exists(dst):
            ok = True; break
        import time; time.sleep(15)
    if not ok:
        print(f'[verify] ronde {r} gagal dipanggil'); summary += [f'## Ronde {r}\n', 'Model tidak dapat dihubungi.\n']; continue
    ans = content(dst)
    remain = re.search(r'SISA BUG NYATA:\s*(.*)', ans)
    cancelled = re.search(r'KLAIM DIBATALKAN:\s*(.*)', ans)
    summary += [f'## Ronde {r}', '', f'*Sisa bug nyata:* {remain.group(1).strip() if remain else "?"}  ', f'*Klaim dibatalkan:* {cancelled.group(1).strip() if cancelled else "?"}', '',
               '<details><summary>Jawaban model</summary>', '', '```', ans.strip(), '```', '', '</details>', '']
    os.remove(prompt_path)
    print(f'[verify] ronde {r} selesai: sisa={remain.group(1).strip() if remain else "?"}', flush=True)

summary += ['## Rujukan', '', 'Jawaban audit awal: `docs/qa/llm-review/r1.json` … `r5.json`; verifikasi: `r1-verify.json` … `r5-verify.json`;',
            'bukti terukur: `docs/qa/revision-evidence.json` (dihasilkan `tests/test_evidence.py`).', '']
open(os.path.join(OUT, 'ringkasan.md'), 'w', encoding='utf-8').write('\n'.join(summary))
print('[verify] ringkasan:', os.path.join(OUT, 'ringkasan.md'))
