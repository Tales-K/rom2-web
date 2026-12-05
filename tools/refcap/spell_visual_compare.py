"""F3.3 — compara o visual de cada magia: ORIGINAL (spellvis/orig_spells.py) × NOSSO (spellvis/ours_spells.mjs), tique a tique.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/refcap/spell_visual_compare.py [--orig refs/spellvis/orig]
        [--ours refs/spellvis/ours] [--spells 1,2|all] [--out refs/spellvis/report.json] [--md]

Entradas por lado: `base/` (a cena sem magia) e `sNN/` (a magia NN), cada uma com `t000.png`.. (vista 848×768, um quadro por tique de
16/s depois do lançamento) e `log.json` (os objetos de efeito por tique: no original os do cliente — tipo de projectiles.reg, quadro,
direção, tela —, no nosso os sprites de mission/effects.ts).

Por magia:
  - sprites: os ids de projectiles.reg que aparecem em cada lado (original: tipo +0x24 do objeto do cliente e os efeitos presos às
    unidades, CArray +0x130; nosso: a imagem `pr_<id>.webp` do sprite);
  - tempo: 1.º e último tique de cada sprite (duração em tiques) e a fase (quadro dentro da direção) tique a tique, alinhada pelo 1.º
    tique em que o efeito aparece em cada lado (o atraso ordem → efeito vai à parte: é do servidor/sim);
  - posição: centro do sprite na tela (px) nos tiques alinhados (original: +0x54, +0x58 − altura − z; nosso: posição global);
  - pixels: máscara |quadro − base| > 32 (o efeito e o que ele causa), caixa da máscara por tique, e SSIM do recorte da união das
    caixas dos dois lados nos tiques alinhados — `ssim` com a magia e `ssim_base` do mesmo recorte sem magia (o quanto o fundo já
    difere); a diferença `ssim_base − ssim` é a parte da magia.
Saída: JSON com tudo e uma tabela (stdout; `--md` em Markdown para notes/visual-magias.md).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from compare import ssim_map  # noqa: E402

THR = 32
NAMES = {1: "Fire Arrow", 2: "Fireball", 3: "Wall of Fire", 4: "Protection from Fire", 5: "Ice Missile", 6: "Poison Cloud", 7: "Blizzard",
         8: "Protection from Water", 9: "Acid Stream", 10: "Lightning", 11: "Prismatic Spray", 12: "Invisibility",
         13: "Protection from Air", 14: "Darkness", 15: "Light", 16: "Stone Missile", 17: "Wall of Earth", 18: "Stone Curse",
         19: "Protection from Earth", 20: "Bless", 21: "Haste", 22: "Animate Dead", 23: "Teleport", 24: "Heal", 25: "Summon",
         26: "Drain Life", 27: "Shield", 28: "Curse", 29: "Slow"}


def load_world() -> dict:
    p = os.path.join(REPO, "game", "public", "assets", "ui", "hud", "anim", "world", "world.json")
    try:
        return json.load(open(p, encoding="utf-8"))["projectiles"]
    except OSError:
        return {}


PR = load_world()


def img_id(image: str | None) -> str | None:
    m = re.match(r"pr_(\w+)\.webp", image or "")
    return m.group(1) if m else None


def frame_index(pid: str | None, fr: dict | None) -> int | None:
    d = PR.get(pid or "")
    if not d or not fr:
        return None
    return int(fr["y"] // d["ch"]) * d["cols"] + int(fr["x"] // d["cw"])


# ------------------------------------------------------------------------------------------- timelines
def orig_timeline(log: dict) -> list[dict]:
    """por tique: {id: [(fase, direção, x, y)]} dos objetos do cliente + efeitos presos às unidades (id, contador)."""
    out = []
    for f in log["frames"]:
        t: dict = {}
        for e in f["fx"]:
            pid = str(e["type"])
            t.setdefault(pid, []).append({"phase": e["frame"], "dir": (e["dir"] - 8) & 15, "x": e["sx"], "y": e["sy"] - e["alt"] - e["z"],
                                          "count": e["count"], "left": e["left"]})
        for u in f["ufx"]:
            for typ, cnt in u["fx"]:
                t.setdefault(f"u{typ}", []).append({"unit": u["unit"], "count": cnt})
        out.append(t)
    return out


def ours_timeline(log: dict) -> list[dict]:
    out = []
    for f in log["frames"]:
        t: dict = {}
        for e in f["flying"] + f["shots"]:
            pid = img_id(e.get("image")) or "?"
            i = frame_index(pid, e.get("frame"))
            d = PR.get(pid)
            ph = None if i is None or not d else i % d["phases"]
            dr = None if i is None or not d else i // d["phases"]
            t.setdefault(pid, []).append({"phase": ph, "dir": dr, "x": e["pos"][0], "y": e["pos"][1], "flip": e.get("flip"),
                                          "visible": e.get("visible")})
        # os raios (Lightning 28, Prismatic Spray 30; mission/effects.ts `rays`): o quadro já é a fase, a posição a da partida
        for e in f.get("rays") or []:
            if not e.get("pos"):
                continue  # ainda sem sprite: o efeito do Prismatic Spray nasce ShootDelay tiques depois do pacote 0x8a
            pid = img_id(e.get("image")) or "?"
            t.setdefault(pid, []).append({"phase": e.get("frame"), "dir": None, "x": e["pos"][0], "y": e["pos"][1], "n": e.get("n"),
                                          "visible": e.get("visible")})
        for a in f["areas"]:
            pid = img_id(a.get("image")) or "?"
            t.setdefault(f"a{pid}", []).append({"cells": len(a["cells"]), "phase": frame_index(pid, (a.get("frames") or [None])[0])})
        for a in f["auras"]:
            if "list" in a:   # partículas presas (mission/unitfx.ts): a lista +0x130 como no original
                for typ, cnt in a["list"]:
                    t.setdefault(f"u{typ}", []).append({"unit": a["unit"], "count": cnt, "n": a["n"]})
                continue
            pid = img_id(a.get("image")) or "?"
            t.setdefault(f"u{pid}", []).append({"unit": a["unit"], "n": a["n"]})
        out.append(t)
    return out


def spans(tl: list[dict]) -> dict[str, list[int]]:
    s: dict[str, list[int]] = {}
    for k, t in enumerate(tl):
        for pid in t:
            if pid not in s:
                s[pid] = [k, k]
            s[pid][1] = k
    return s


# ------------------------------------------------------------------------------------------- pixels
def frames_of(d: str) -> list[str]:
    return sorted(f for f in os.listdir(d) if re.match(r"t\d{3}\.png$", f)) if os.path.isdir(d) else []


def arr(p: str) -> np.ndarray:
    return np.asarray(Image.open(p).convert("RGB"), dtype=np.int16)


def masks(side: str, sid: str) -> tuple[list[np.ndarray], list[np.ndarray], list[np.ndarray]]:
    dc, db = os.path.join(side, sid), os.path.join(side, "base")
    fc, fb = frames_of(dc), frames_of(db)
    n = min(len(fc), len(fb))
    cast, base, ms = [], [], []
    for k in range(n):
        a, b = arr(os.path.join(dc, fc[k])), arr(os.path.join(db, fb[k]))
        cast.append(a)
        base.append(b)
        ms.append(np.abs(a - b).max(-1) > THR)
    return cast, base, ms


def bbox(m: np.ndarray) -> list[int] | None:
    ys, xs = np.nonzero(m)
    if len(xs) < 12:
        return None
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def gray(a: np.ndarray) -> np.ndarray:
    return (a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114).astype(np.float32)


def crop_ssim(a: np.ndarray, b: np.ndarray, box: list[int]) -> float:
    x0, y0, x1, y1 = box
    ga, gb = gray(a[y0:y1, x0:x1]), gray(b[y0:y1, x0:x1])
    if ga.size < 16:
        return float("nan")
    return float(ssim_map(ga, gb, 3).mean())


# ------------------------------------------------------------------------------------------- comparação
def first_fx(tl: list[dict]) -> int | None:
    for k, t in enumerate(tl):
        if t:
            return k
    return None


def compare(orig: str, ours: str, sid: int) -> dict:
    key = f"s{sid:02d}"
    r: dict = {"spell": sid, "name": NAMES.get(sid, "?")}
    lo = os.path.join(orig, key, "log.json")
    lu = os.path.join(ours, key, "log.json")
    if not os.path.exists(lo) or not os.path.exists(lu):
        r["missing"] = [s for s, p in (("orig", lo), ("ours", lu)) if not os.path.exists(p)]
        return r
    Lo, Lu = json.load(open(lo, encoding="utf-8")), json.load(open(lu, encoding="utf-8"))
    tlo, tlu = orig_timeline(Lo), ours_timeline(Lu)
    so, su = spans(tlo), spans(tlu)
    r["orig_sprites"] = {k: [v[0], v[1], v[1] - v[0] + 1] for k, v in sorted(so.items())}
    r["ours_sprites"] = {k: [v[0], v[1], v[1] - v[0] + 1] for k, v in sorted(su.items())}
    k0o, k0u = first_fx(tlo), first_fx(tlu)
    r["start"] = {"orig": k0o, "ours": k0u}
    # fases por tique dos sprites comuns, alinhadas pelo início de cada sprite
    seqs = {}
    for pid in sorted(set(so) & set(su)):
        if pid.startswith(("u", "a")):
            continue
        po = [(t.get(pid) or [{}])[0].get("phase") for t in tlo[so[pid][0]:so[pid][1] + 1]]
        pu = [(t.get(pid) or [{}])[0].get("phase") for t in tlu[su[pid][0]:su[pid][1] + 1]]
        xo = [((t.get(pid) or [{}])[0].get("x"), (t.get(pid) or [{}])[0].get("y")) for t in tlo[so[pid][0]:so[pid][1] + 1]]
        xu = [((t.get(pid) or [{}])[0].get("x"), (t.get(pid) or [{}])[0].get("y")) for t in tlu[su[pid][0]:su[pid][1] + 1]]
        n = min(len(xo), len(xu))
        dpos = [round(float(np.hypot(xo[j][0] - xu[j][0], xo[j][1] - xu[j][1])), 1) for j in range(n)
                if None not in (xo[j][0], xu[j][0])]
        seqs[pid] = {"phase_orig": po, "phase_ours": pu, "same_phases": po[:n] == pu[:n],
                     "pos_err_px": {"mean": round(float(np.mean(dpos)), 1) if dpos else None, "max": max(dpos) if dpos else None}}
    r["common"] = seqs
    # pixels
    co, bo, mo = masks(orig, key)
    cu, bu, mu = masks(ours, key)
    r["px_span"] = {}
    for nm, ms in (("orig", mo), ("ours", mu)):
        ks = [k for k, m in enumerate(ms) if bbox(m)]
        r["px_span"][nm] = [ks[0], ks[-1], len(ks)] if ks else None
    if k0o is not None and k0u is not None and co and cu:
        n = min(len(co) - k0o, len(cu) - k0u)
        ss, sb, boxes = [], [], []
        for j in range(n):
            bxo, bxu = bbox(mo[k0o + j]), bbox(mu[k0u + j])
            bs = [b for b in (bxo, bxu) if b]
            if not bs:
                continue
            b = [max(0, min(x[0] for x in bs) - 8), max(0, min(x[1] for x in bs) - 8),
                 min(848, max(x[2] for x in bs) + 8), min(768, max(x[3] for x in bs) + 8)]
            boxes.append(b)
            ss.append(crop_ssim(co[k0o + j], cu[k0u + j], b))
            sb.append(crop_ssim(bo[k0o + j], bu[k0u + j], b))
        if ss:
            r["ssim"] = round(float(np.nanmean(ss)), 3)
            r["ssim_base"] = round(float(np.nanmean(sb)), 3)
            r["ssim_ticks"] = [round(x, 3) for x in ss]
    return r


def verdict(r: dict) -> str:
    if r.get("missing"):
        return "não capturada (" + ", ".join(r["missing"]) + ")"
    so = {k for k in r["orig_sprites"]}
    su = {k for k in r["ours_sprites"]}
    if not so and not su:
        return "sem sprite nos dois lados"
    if so != su:
        return f"sprites diferentes: original {sorted(so)} × nosso {sorted(su)}"
    bad = []
    for pid in so:
        if r["orig_sprites"][pid][2] != r["ours_sprites"][pid][2]:
            bad.append(f"{pid}: duração {r['orig_sprites'][pid][2]} × {r['ours_sprites'][pid][2]}")
    for pid, c in r.get("common", {}).items():
        if not c["same_phases"]:
            bad.append(f"{pid}: fases diferem")
        if c["pos_err_px"]["max"] is not None and c["pos_err_px"]["max"] > 4:
            bad.append(f"{pid}: posição até {c['pos_err_px']['max']} px")
    return "igual" if not bad else "; ".join(bad)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--orig", default=os.path.join(REPO, "refs", "spellvis", "orig"))
    ap.add_argument("--ours", default=os.path.join(REPO, "refs", "spellvis", "ours"))
    ap.add_argument("--spells", default="all")
    ap.add_argument("--out", default=os.path.join(REPO, "refs", "spellvis", "report.json"))
    ap.add_argument("--md", action="store_true")
    a = ap.parse_args()
    ids = list(range(1, 30)) if a.spells == "all" else [int(x) for x in a.spells.split(",")]
    rep = [compare(a.orig, a.ours, s) for s in ids]
    for r in rep:
        r["verdict"] = verdict(r)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    json.dump(rep, open(a.out, "w", encoding="utf-8"), indent=1)
    if a.md:
        print("| # | magia | sprites original (início, fim, tiques) | sprites nosso | SSIM (base) | veredito |")
        print("|---|---|---|---|---|---|")
    for r in rep:
        so = ", ".join(f"{k} {v[0]}–{v[1]} ({v[2]})" for k, v in r.get("orig_sprites", {}).items()) or "—"
        su = ", ".join(f"{k} {v[0]}–{v[1]} ({v[2]})" for k, v in r.get("ours_sprites", {}).items()) or "—"
        ss = f"{r['ssim']} ({r['ssim_base']})" if "ssim" in r else "—"
        if a.md:
            print(f"| {r['spell']} | {r['name']} | {so} | {su} | {ss} | {r['verdict']} |")
        else:
            print(f"{r['spell']:2d} {r['name']:22s} orig[{so}] ours[{su}] ssim {ss} :: {r['verdict']}")


if __name__ == "__main__":
    main()
