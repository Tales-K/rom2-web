"""Compara as areas clicaveis da loja: ORIGINAL (lidas do exe, shop_hit_regions.json) x NOSSO antes/depois (frente SHOP-FIDELIDADE, 19/10).

    .venv\\Scripts\\python.exe tools/refcap/shop_hit_extract.py                      # gera shop_hit_regions.json
    node tools/refcap/ours/capture.mjs --only shop_hit_plagat,shop_hit_kaarg,shop_hit_druids   # mapa de acerto do nosso (refs/ours/shop_hit_*.json)
    .venv\\Scripts\\python.exe tools/refcap/shop_hit_compare.py [--before-only]

Saidas: docs/COMPARE/shop_hit_<cidade>.png (antes | depois; verde = os dois acertam a mesma regiao, vermelho = so o original, azul = so o nosso,
amarelo = regiao diferente), docs/COMPARE/shop_hit.md (tabela) e docs/COMPARE/shop_hit.json.
"ANTES" = modelo das constantes do ShopScene antes desta frente (retangulos escolhidos por mim; PLAQUES 144x38; celulas em y=32; livro/olho sem clique);
"DEPOIS" = o teste de acerto do Pixi da cena atual (ShopScene.debugHitAt, um ponto por pixel).
Metrica: sobre os pixels de regioes COM ACAO (prateleiras, plaquetas, livro, olho, celulas que tem item), acordo = pixels em que os dois dizem a
mesma regiao / pixels em que qualquer um diz alguma regiao (Jaccard dos rotulos). Setas ficam fora (so agem acesas); celulas vazias ficam fora do clique
(a dica das celulas vazias vale pela mesma tabela: ver notes/hitareas.md).
"""
from __future__ import annotations

import base64
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
REG = json.load(open(os.path.join(HERE, "shop_hit_regions.json"), encoding="utf-8"))
OUT = os.path.join(ROOT, "docs", "COMPARE")
SHOT = {"plagat": "shop_default", "kaarg": "shop_kaarg", "druids": "shop_druids"}
SCENE = (169, 8)
ACTION = ("shelf0", "shelf1", "shelf2", "shelf3", "undo", "buy", "sell", "exit", "book", "eye")
KIND = {"plagat": ["armor", "weapon", "magic", "potion"], "kaarg": ["armor", "magic", "potion", "weapon"], "druids": ["armor", "magic", "potion", "elven"]}
OLD_HOT = [("weapon", 0, 70, 70, 218), ("armor", 150, 150, 138, 138), ("magic", 70, 84, 100, 44), ("potion", 170, 40, 118, 100)]   # relativos a SCENE (Plagat)
OLD_PLAQUES = [("undo", 480, 22, 144, 38), ("buy", 480, 70, 144, 38), ("sell", 480, 122, 144, 38), ("exit", 480, 170, 144, 38)]


def paint(m, names, name, rects):
    k = names.setdefault(name, len(names) + 1)
    for l, t, r, b in rects:
        m[max(t, 0):b, max(l, 0):r] = k


def original_map(town, cells):
    names: dict[str, int] = {}
    m = np.zeros((480, 640), np.int16)
    allr = REG["towns"][town]["scene"] + REG["common"]
    for r in sorted(allr, key=lambda r: -r["priority"]):   # menor prioridade por ultimo (vence)
        if r["group"] == "cell" and r["id"] not in cells:
            continue
        if r["group"] == "arrow" or r["id"] == "keeper" or r["id"] in ("prev_hero", "next_hero"):
            continue
        paint(m, names, r["id"], r["rects"])
    return m, names


def before_map(town, cells):
    names: dict[str, int] = {}
    m = np.zeros((480, 640), np.int16)
    kinds = KIND[town]
    if town == "plagat":
        for kind, x, y, w, h in OLD_HOT:
            paint(m, names, f"shelf{kinds.index(kind)}", [(SCENE[0] + x, SCENE[1] + y, SCENE[0] + x + w, SCENE[1] + y + h)])
    else:
        hili = json.load(open(os.path.join(ROOT, "game", "public", "assets", "ui", "shop", town, "shop.json"), encoding="utf-8"))["hili"]
        for kind, h in hili.items():
            if kind in kinds:
                paint(m, names, f"shelf{kinds.index(kind)}", [(SCENE[0] + h["x"], SCENE[1] + h["y"], SCENE[0] + h["x"] + h["w"], SCENE[1] + h["y"] + h["h"])])
    for n, x, y, w, h in OLD_PLAQUES:
        paint(m, names, n, [(x, y, x + w, y + h)])
    for c in cells:   # celulas da grade na arte (y=32)
        if c.startswith("grid_"):
            _, r, cc = c.split("_")
            paint(m, names, c, [(1 + 80 * int(cc), 32 + 80 * int(r), 81 + 80 * int(cc), 112 + 80 * int(r))])
    return m, names


def after_map(town):
    j = json.load(open(os.path.join(ROOT, "refs", "ours", f"shop_hit_{town}.hit.json")))
    raw = np.frombuffer(base64.b64decode(j["b64"]), dtype=np.uint8).reshape(480, 640)
    names: dict[str, int] = {}
    m = np.zeros((480, 640), np.int16)
    for k, n in enumerate(j["names"]):
        if n:
            names[n] = len(names) + 1
            m[raw == k] = names[n]
    return m, names


def relabel(m, names):
    inv = {v: k for k, v in names.items()}
    return np.vectorize(lambda v: inv.get(int(v), ""), otypes=[object])(m) if False else inv


def score(a, an, b, bn):
    """a = original, b = nosso: rotulos por nome; so regioes com acao."""
    ia = {v: k for k, v in an.items()}
    ib = {v: k for k, v in bn.items()}
    la = np.array([ia.get(i, "") for i in range(max(ia, default=0) + 1)] + [""], dtype=object)
    lb = np.array([ib.get(i, "") for i in range(max(ib, default=0) + 1)] + [""], dtype=object)
    A = la[a]
    B = lb[b]
    isact = lambda n: n in ACTION or (n.startswith("grid_") and n[5:6].isdigit())
    mA = np.vectorize(isact)(A)
    mB = np.vectorize(isact)(B)
    union = mA | mB
    same = union & (A == B)
    per = {}
    for n in sorted({x for x in np.unique(A) if x and isact(x)} | {x for x in np.unique(B) if x and isact(x)}):
        ua = A == n
        ub = B == n
        per[n] = {"orig_px": int(ua.sum()), "ours_px": int(ub.sum()), "iou": round(float((ua & ub).sum() / max(1, (ua | ub).sum())), 3)}
    return A, B, mA, mB, float(same.sum() / max(1, union.sum())), per


def heat(A, B, mA, mB, town):
    base = np.asarray(Image.open(os.path.join(ROOT, "refs", "original", SHOT[town] + ".png")).convert("L").crop((192, 144, 832, 624)), dtype=float) * 0.45
    img = np.stack([base, base, base], 2)
    both = mA & mB & (A == B)
    diff = mA & mB & (A != B)
    onlyA = mA & ~mB
    onlyB = mB & ~mA
    for mask, col in ((both, (40, 200, 60)), (onlyA, (235, 40, 40)), (onlyB, (50, 90, 240)), (diff, (240, 220, 40))):
        img[mask] = img[mask] * 0.35 + np.array(col) * 0.65
    return Image.fromarray(img.astype(np.uint8))


def main():
    res = {}
    for town in ("plagat", "kaarg", "druids"):
        am, an = after_map(town)
        cells = {n for n in an if n.startswith("grid_") and n[5:6].isdigit()}
        om, on = original_map(town, cells)
        bm, bn = before_map(town, cells)
        A0, B0, mA0, mB0, s0, per0 = score(om, on, bm, bn)
        A1, B1, mA1, mB1, s1, per1 = score(om, on, am, an)
        h0, h1 = heat(A0, B0, mA0, mB0, town), heat(A1, B1, mA1, mB1, town)
        sheet = Image.new("RGB", (1290, 480), (0, 0, 0))
        sheet.paste(h0, (0, 0))
        sheet.paste(h1, (650, 0))
        os.makedirs(OUT, exist_ok=True)
        sheet.save(os.path.join(OUT, f"shop_hit_{town}.png"))
        res[town] = {"before": round(s0, 4), "after": round(s1, 4), "regions_before": per0, "regions_after": per1}
        print(town, "antes", round(100 * s0, 1), "% depois", round(100 * s1, 1), "%")
    json.dump(res, open(os.path.join(OUT, "shop_hit.json"), "w"), indent=1)
    with open(os.path.join(OUT, "shop_hit.md"), "w", encoding="utf-8") as f:
        f.write("# Areas clicaveis da loja: original (exe) x nosso\n\n")
        f.write("Gerado por `tools/refcap/shop_hit_compare.py`. Mapa por cidade em `shop_hit_<cidade>.png` (esquerda = antes, direita = depois; verde = mesma regiao nos dois, "
                "vermelho = so o original, azul = so o nosso, amarelo = regiao diferente). Metodo: notes/hitareas.md.\n\n")
        f.write("| cidade | antes | depois |\n|---|---|---|\n")
        for t, r in res.items():
            f.write(f"| {t} | {100 * r['before']:.1f}% | {100 * r['after']:.1f}% |\n")
        for t, r in res.items():
            f.write(f"\n## {t}: IoU por regiao (antes -> depois)\n\n| regiao | px original | IoU antes | IoU depois |\n|---|---|---|---|\n")
            for n in sorted(set(r["regions_before"]) | set(r["regions_after"])):
                a, b = r["regions_before"].get(n), r["regions_after"].get(n)
                px = (a or b)["orig_px"]
                f.write(f"| {n} | {px} | {a['iou'] if a else '-'} | {b['iou'] if b else '-'} |\n")
    print("gravado docs/COMPARE/shop_hit.md")


if __name__ == "__main__":
    main()
