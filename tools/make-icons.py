#!/usr/bin/env python3
"""Membuat seluruh aset ikon PixelWarna dari satu pixel art hati (64px dasar).
Output: www/assets/img/favicon*.png, android mipmap PNG, windows/app.ico, docs/logo.png
Jalankan:  python3 tools/make-icons.py
"""
import os, sys
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, 'www', 'assets', 'img')
OUT = {
    'www': WWW,
    'android': os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res'),
    'docs': os.path.join(ROOT, 'docs'),
    'windows': os.path.join(ROOT, 'windows', 'native'),
}
for d in OUT.values():
    os.makedirs(d, exist_ok=True)

# Harti 16x16 (identik dengan samples.js) — 5 warna
HEART = {
    'D': (0x7a, 0x12, 0x24), 'M': (0xc9, 0x27, 0x3b), 'R': (0xef, 0x3b, 0x4f),
    'L': (0xff, 0x7d, 0x8a), 'P': (0xff, 0xd3, 0xd8),
}
ROWS = [
    '', '..DDDD....DDDD', '.DPPPLD..DRRRRD', '.DPPLLLDDRRRRMD', '.DLLLLLLRRRRMMD',
    '.DLLLLLRRRRRMMD', '.DLLLLRRRRRRMMD', '..DLLLRRRRRMMD', '..DRRRRRRRRMMD',
    '...DRRRRRRMMD', '....DRRRRRMMD', '.....DDMMMD', '......DDDD', '.......DD', '', '',
]
PAPER = (0xf4, 0xec, 0xdd, 255); INK = (0x22, 0x1c, 0x16, 255); ACCENT = (0xe8, 0x55, 0x2f, 255); MARK = (0xf6, 0xc4, 0x45, 255)

def heart_sprite(scale):
    img = Image.new('RGBA', (16 * scale, 16 * scale), (0, 0, 0, 0))
    px = img.load()
    for y, row in enumerate(ROWS):
        for x in range(16):
            ch = row[x] if x < len(row) else '.'
            if ch in HEART:
                for j in range(scale):
                    for i in range(scale):
                        px[x * scale + i, y * scale + j] = HEART[ch] + (255,)
    return img

def base_icon(size):
    """Ikon persegi kertas dengan bingkai tinta, hati di tengah, dan satu petak bernomor '3'."""
    S = 64
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, S - 1, S - 1], fill=PAPER)           # kertas
    d.rectangle([0, 0, S - 1, S - 1], outline=INK, width=3)  # bingkai tinta
    d.rectangle([3, 3, S - 4, S - 4], outline=(255, 255, 255, 70), width=1)  # kilau bevel
    # "3" pada petak kuning di pojok kiri atas: identitas color-by-number
    d.rectangle([4, 4, 27, 27], fill=MARK, outline=INK, width=2)
    hb = ImageDraw.Draw(img)
    # gambar angka 3 piksel 7x7 (sel 2px)
    three = ['.#####.', '......#', '......#', '.####..', '......#', '......#', '.#####.']
    for yy, r in enumerate(three):
        for xx, c in enumerate(r):
            if c == '#':
                hb.rectangle([9 + xx * 2, 9 + yy * 2, 10 + xx * 2, 10 + yy * 2], fill=INK)
    h = heart_sprite(2)  # 32x32
    img.alpha_composite(h, (S - 32 - 4, S - 32 - 4))
    # sedikit bayangan bawah hati (3px offset) untuk kesan stiker
    return img.resize((size, size), Image.NEAREST) if size != S else img

def save(path, img):
    img.save(path, optimize=True)
    print('  ', os.path.relpath(path, ROOT))

# favicon
base_icon(64).save(os.path.join(OUT['www'], 'favicon.png'), sizes=[(16, 16), (32, 32), (48, 48)])
save(os.path.join(OUT['www'], 'logo-128.png'), base_icon(128))
save(os.path.join(OUT['docs'], 'logo.png'), base_icon(128))
save(os.path.join(OUT['windows'], 'app.ico'), base_icon(256))  # .ico ditulis ulang di bawah
base_icon(256).save(os.path.join(OUT['windows'], 'app.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

# Android: launcher legacy (per-density) + adaptive foreground
DENS = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for name, px in DENS.items():
    d = os.path.join(OUT['android'], 'mipmap-' + name)
    os.makedirs(d, exist_ok=True)
    save(os.path.join(d, 'ic_launcher.png'), base_icon(px))
    # bundar: mask lingkaran piksel (sudut dihapus)
    ic = base_icon(px); mask = Image.new('L', (px, px), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, px - 1, px - 1], fill=255)
    ic.putalpha(mask); save(os.path.join(d, 'ic_launcher_round.png'), ic)
    # foreground adaptif: 108dp, aman zona 66dp di tengah → gambar ikon 72dp di tengah
    fg_px = px * 108 // 48
    fg = Image.new('RGBA', (fg_px, fg_px), (0, 0, 0, 0))
    icon = base_icon(px * 72 // 48)
    off = (fg_px - icon.width) // 2
    fg.alpha_composite(icon, (off, off))
    save(os.path.join(d, 'ic_launcher_foreground.png'), fg)

# Windows .ico 256 sudah tersimpan; catat ukuran
print('selesai')
