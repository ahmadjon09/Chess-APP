"""Generate FARZIN assets from the supplied reference. Requires Pillow.

The chess emblem is cropped from the supplied image; placeholder text is not
used. The destination filenames are versioned so installed PWAs refresh icons.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / 'public' / 'icons'
OUT.mkdir(parents=True, exist_ok=True)
reference = Image.open(ROOT / 'reference.webp').convert('RGB')
# Crop only the chess pieces and flags, leaving the reference's sample text out.
mark = reference.crop((184, 91, 416, 282))
mark.save(OUT / 'farzin-mark.png', optimize=True)


def fitted_mark(width, height):
    result = mark.copy()
    result.thumbnail((width, height), Image.Resampling.LANCZOS)
    return result


def icon(size, fraction, filename):
    image = Image.new('RGB', (size, size), 'white')
    emblem = fitted_mark(round(size * fraction), round(size * fraction))
    image.paste(emblem, ((size - emblem.width) // 2, (size - emblem.height) // 2))
    image.save(OUT / filename, optimize=True)


icon(192, 0.82, 'farzin-icon-192.png')
icon(512, 0.82, 'farzin-icon-512.png')
icon(512, 0.65, 'farzin-maskable-512.png')
icon(180, 0.82, 'farzin-apple-touch-180.png')

# Large social-sharing artwork: the real emblem, not the reference's sample copy.
og = Image.new('RGB', (1200, 630), 'white')
draw = ImageDraw.Draw(og)
emblem = mark.resize((430, round(430 * mark.height / mark.width)), Image.Resampling.LANCZOS)
og.paste(emblem, ((1200 - emblem.width) // 2, 25))
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 103)
subtitle = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 28)
draw.text((600, 442), 'FARZIN', fill='#111111', font=font, anchor='mm', stroke_width=0)
draw.text((600, 528), 'SHAXMAT PLATFORMASI', fill='#444444', font=subtitle, anchor='mm')
og.save(OUT / 'farzin-og.png', optimize=True)
