#!/usr/bin/env python3
"""Draw the home-screen icons for an app: a dark board with a row of bulbs.

Usage:  python3 scripts/make-icons.py apps/movies [board-colour] [bulb-colour] [bulbs|bars|tiles]
Needs:  Pillow (pip install pillow). Only needed when you want new icons;
        the generated PNG files are committed to the repository.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


def draw_bars(size: int, board: str, colour: str, maskable: bool) -> Image.Image:
    """Three rising columns, as in a weekly progress chart."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=board)
        inset = 0.24
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=board)
        inset = 0.18
    left, right = s * inset, s * (1 - inset)
    bottom, top = s * (1 - inset), s * inset
    span = right - left
    w = span / 3 * 0.62
    heights = [0.42, 0.68, 1.0]
    for i, f in enumerate(heights):
        cx = left + span * (i + 0.5) / 3
        y0 = bottom - (bottom - top) * f
        d.rounded_rectangle([cx - w / 2, y0, cx + w / 2, bottom], radius=int(w * 0.28), fill=colour)
    return img.resize((size, size), Image.LANCZOS)


def draw_tiles(size: int, board: str, colour: str, maskable: bool) -> Image.Image:
    """Four letter tiles in a square, as in a word game: two marked, two not."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=board)
        inset = 0.25
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=board)
        inset = 0.17
    left, top = s * inset, s * inset
    span = s * (1 - 2 * inset)
    gap = span * 0.08
    t = (span - gap) / 2
    fills = [colour, "#e9b949", "#ffffff33", colour]
    for i, fill in enumerate(fills):
        x = left + (i % 2) * (t + gap)
        y = top + (i // 2) * (t + gap)
        d.rounded_rectangle([x, y, x + t, y + t], radius=int(t * 0.16), fill=fill)
    return img.resize((size, size), Image.LANCZOS)


def draw(size: int, board: str, bulb: str, maskable: bool) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=board)
        inset = 0.20
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=board)
        inset = 0.13

    left, right = s * inset, s * (1 - inset)
    span = right - left
    r = span / 3 * 0.34
    centres = [left + span * (i + 0.5) / 3 for i in range(3)]
    lit = [True, True, False]
    off = "#54303f"

    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    for cx, on in zip(centres, lit):
        if on:
            g.ellipse([cx - r * 1.5, s / 2 - r * 1.5, cx + r * 1.5, s / 2 + r * 1.5], fill=bulb + "88")
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(s * 0.035)))

    d = ImageDraw.Draw(img)
    for cx, on in zip(centres, lit):
        d.ellipse([cx - r, s / 2 - r, cx + r, s / 2 + r], fill=bulb if on else off)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    out = Path(sys.argv[1]) / "icons"
    board = sys.argv[2] if len(sys.argv) > 2 else "#2a1020"
    bulb = sys.argv[3] if len(sys.argv) > 3 else "#f4c21f"
    style = sys.argv[4] if len(sys.argv) > 4 else "bulbs"
    paint = {"bars": draw_bars, "tiles": draw_tiles}.get(style, draw)
    out.mkdir(parents=True, exist_ok=True)
    paint(192, board, bulb, False).save(out / "icon-192.png")
    paint(512, board, bulb, False).save(out / "icon-512.png")
    paint(512, board, bulb, True).save(out / "icon-maskable-512.png")
    print(f"Wrote 3 icons to {out}")


if __name__ == "__main__":
    main()
