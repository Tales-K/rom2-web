"""Leitura dos mapas de acerto ORIGINAL (tools/refcap/hit_regions/<tela>.json) e NOSSO (refs/ours/hit/<tela>.hit.json) no quadro 640x480
(ou na tela inteira 1024x768 com `full`: a missao)."""
from __future__ import annotations

import base64
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
ORIG = os.path.join(HERE, "..", "hit_regions")
OURS = os.path.join(ROOT, "refs", "ours", "hit")
FX, FY = 192, 144


def short(i):
    return i.split("/")[-1]


def orig_map(screen, roles=("action",), full=False, skip=()):
    """-> (rotulos int16 640x480 com 0 = nada, nomes[], papeis[]) — vencedor por prioridade; regioes com papel fora de `roles` (ou com o
    nome curto em `skip`) ocupam o pixel (sombreiam) mas contam como nada. `full`: a tela inteira 1024x768"""
    d = json.load(open(os.path.join(ORIG, f"{screen}.json")))
    regs = d["regions"]
    lab = np.zeros((768, 1024), np.int32)
    for g in reversed(regs):           # menor `order` pinta por ultimo
        k = g["order"] + 1
        for l, t, r, b in g.get("rects", []):
            lab[max(t, 0):max(b, 0), max(l, 0):max(r, 0)] = k
        for y, x0, x1 in g.get("mask_rle", []):
            if 0 <= y < 768:
                lab[y, max(x0, 0):max(x1, 0)] = k
    if not full:
        lab = lab[FY:FY + 480, FX:FX + 640]
    names = [""] + [short(g["id"]) for g in regs]
    roles_ = [""] + [g["role"] for g in regs]
    out = np.zeros_like(lab)
    keep = {i for i, r in enumerate(roles_) if r in roles and names[i] not in skip}
    for i in np.unique(lab):
        if i in keep:
            out[lab == i] = i
    return out, names, roles_, d


def ours_map(screen, full=False):
    p = os.path.join(OURS, f"{screen}.hit.json")
    if not os.path.exists(p):
        return None, None
    d = json.load(open(p))
    a = np.frombuffer(base64.b64decode(d["b64"]), np.uint8).reshape(d["h"], d["w"]).astype(np.int32)
    names = d["names"]
    if d["w"] != 640 and not full:
        a = a[FY:FY + 480, FX:FX + 640]
    return a, names
