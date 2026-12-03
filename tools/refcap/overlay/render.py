"""Desenho do overlay (PIL, RGBA 1024x768): bordas de cada regiao, rotulos, destaque da regiao sob o mouse."""
from __future__ import annotations

import colorsys
import hashlib

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H = 1024, 768
try:
    FONT = ImageFont.truetype("consola.ttf", 11)
    FONT_B = ImageFont.truetype("consolab.ttf", 13)
except OSError:
    FONT = FONT_B = ImageFont.load_default()

ROLE_STYLE = {  # cor fixa por papel (None = cor pelo nome)
    "action": None, "hint": (255, 220, 0), "inert": (150, 150, 150), "container": (90, 140, 255),
}


def color_of(name: str):
    h = int(hashlib.md5(name.encode()).hexdigest()[:6], 16)
    r, g, b = colorsys.hsv_to_rgb((h % 360) / 360.0, 0.85, 1.0)
    return int(r * 255), int(g * 255), int(b * 255)


def edges(m: np.ndarray) -> np.ndarray:
    """pixels da mascara com algum vizinho-4 fora dela (contorno interno)"""
    p = np.pad(m, 1)
    inner = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m & ~inner


def bbox_mask(g):
    """(x0, y0, mascara local) da regiao, recortada na tela"""
    if g.mask is not None and not g.rects:
        ox, oy = g.origin
        return ox, oy, g.mask
    full = g.bool_mask(W, H)
    ys, xs = np.nonzero(full)
    if len(xs) == 0:
        return 0, 0, np.zeros((1, 1), bool)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    return x0, y0, full[y0:y1, x0:x1]


def short(gid: str) -> str:
    return gid.split("/")[-1]


def draw(regs, hover=None, info_lines=(), show_containers=True, labels=True) -> Image.Image:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = np.zeros((H, W, 4), np.uint8)
    text_jobs = []
    for g in reversed(regs):
        if g.role == "container" and not show_containers:
            continue
        col = ROLE_STYLE.get(g.role) or color_of(short(g.id))
        x0, y0, m = bbox_mask(g)
        e = edges(m)
        if g.kind == "window" and g.role in ("container", "inert"):
            # janela: pontilhado
            yy, xx = np.nonzero(e)
            keep = ((xx + yy) % 4) < 2
            yy, xx = yy[keep], xx[keep]
        else:
            yy, xx = np.nonzero(e)
        yy = yy + y0
        xx = xx + x0
        ok = (xx >= 0) & (xx < W) & (yy >= 0) & (yy < H)
        px[yy[ok], xx[ok]] = (*col, 255)
        if labels and g.role != "container":
            ys, xs = np.nonzero(m)
            if len(xs):
                text_jobs.append((int(xs.mean()) + x0, int(ys.mean()) + y0, f"{short(g.id)}", col))
    if hover is not None and hover.role != "container":
        x0, y0, m = bbox_mask(hover)
        h, w = m.shape
        sub = px[max(y0, 0):y0 + h, max(x0, 0):x0 + w]
        mm = m[max(-y0, 0):max(-y0, 0) + sub.shape[0], max(-x0, 0):max(-x0, 0) + sub.shape[1]]
        fill = np.array([*color_of(short(hover.id)), 90], np.uint8)
        sub[mm & (sub[..., 3] == 0)] = fill
        e = edges(m)[max(-y0, 0):max(-y0, 0) + sub.shape[0], max(-x0, 0):max(-x0, 0) + sub.shape[1]]
        sub[e] = (255, 255, 255, 255)
    img = Image.fromarray(px, "RGBA")
    d = ImageDraw.Draw(img)
    for x, y, t, col in text_jobs:
        tw = d.textlength(t, font=FONT)
        d.rectangle([x - tw / 2 - 2, y - 7, x + tw / 2 + 2, y + 7], fill=(0, 0, 0, 170))
        d.text((x - tw / 2, y - 6), t, font=FONT, fill=(*col, 255))
    if info_lines:
        lines = [l for l in info_lines if l]
        wmax = max(d.textlength(l, font=FONT_B) for l in lines) if lines else 0
        d.rectangle([2, 2, 10 + wmax, 6 + 16 * len(lines)], fill=(0, 0, 0, 200))
        for i, l in enumerate(lines):
            d.text((6, 4 + 16 * i), l, font=FONT_B, fill=(255, 255, 255, 255))
    return img


def composite(game_rgb: Image.Image, ov: Image.Image) -> Image.Image:
    base = game_rgb.convert("RGBA")
    if base.size != ov.size:
        ov = ov.resize(base.size)
    return Image.alpha_composite(base, ov).convert("RGB")
