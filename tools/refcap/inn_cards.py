"""Identifica o retrato de cada cartão da taverna numa captura 1024x768 (original ou nossa) — frente MERCS, 19/10.

    .venv/Scripts/python.exe -I tools/refcap/inn_cards.py refs/original/inn_kaarg.png [mais.png ...] [--json]

A taverna fica no quadro 640x480 centrado (192,144); cartões 48x64 em (176 + 48k, 416) do quadro (até 6; com mais o passo encolhe —
`--step`). Cada cartão é casado por NCC mascarada (alfa do sprite) contra os 8 quadros de TODOS os `graphics/interface/inn/*/sprites.16a`
(o cartão escolhido gira pelos 8 quadros a cada 125 ms — exe 0x4980ad; os outros ficam no quadro em que pararam).
Saída por cartão: sprite, quadro e NCC (≥ 0,95 = idêntico; < 0,6 = cartão vazio). Sprites idênticos (unit10/11, 12/13, 18/19,
20/21, 23/24) empatam: o primeiro em ordem alfabética é o relatado.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "pipeline"))
SRC = r"C:\Users\TALES K\Games\allods2-extracted"
FRAME = (192, 144)
CARD0 = (176, 416)


def load_sprites(src=SRC):
    from town import sprite_frames  # decodificador comum dos .16a (tools/pipeline/town.py)
    out = {}
    for f in sorted(glob.glob(os.path.join(src, "graphics", "interface", "inn", "*", "sprites.16a"))):
        nm = os.path.basename(os.path.dirname(f)).lower()
        for i, fr in enumerate(sprite_frames(f, half_index=True)):
            a = np.asarray(fr.convert("RGBA")).astype(np.float32)
            out[(nm, i)] = (a[..., :3].mean(2), a[..., 3] > 200)
    return out


def _ncc(p, t, m):
    p = p[m]; t = t[m]
    p = p - p.mean(); t = t - t.mean()
    d = np.sqrt((p * p).sum() * (t * t).sum())
    return float((p * t).sum() / d) if d > 0 else 0.0


def cards(img_path, sprites, n=8, step=48, search=3):
    g = np.asarray(Image.open(img_path).convert("RGB")).astype(np.float32).mean(2)
    res = []
    for k in range(n):
        x0, y0 = FRAME[0] + CARD0[0] + k * step, FRAME[1] + CARD0[1]
        best = (-1.0, None, None)
        for (nm, fi), (t, m) in sprites.items():
            th, tw = t.shape
            for dy in range(-search, search + 1):
                for dx in range(-search, search + 1):
                    xx, yy = x0 + (48 - tw) // 2 + dx, y0 + (64 - th) // 2 + dy
                    if xx < 0 or yy < 0 or yy + th > g.shape[0] or xx + tw > g.shape[1]:
                        continue
                    s = _ncc(g[yy:yy + th, xx:xx + tw], t, m)
                    if s > best[0] + 1e-6:
                        best = (s, nm, fi)
        res.append({"card": k, "sprite": best[1] if best[0] >= 0.6 else None, "frame": best[2], "ncc": round(best[0], 3)})
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("images", nargs="+")
    ap.add_argument("--n", type=int, default=7)
    ap.add_argument("--step", type=int, default=48)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    sp = load_sprites()
    allr = {}
    for p in a.images:
        r = cards(p, sp, a.n, a.step)
        allr[os.path.basename(p)] = r
        if not a.json:
            print(os.path.basename(p) + ": " + " | ".join(f"{c['card']}:{c['sprite']}#{c['frame']}({c['ncc']:.2f})" if c["sprite"] else f"{c['card']}:-" for c in r))
    if a.json:
        print(json.dumps(allr, indent=1))


if __name__ == "__main__":
    main()
