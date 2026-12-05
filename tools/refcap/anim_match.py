"""F3.2: o quadro do sprite de uma unidade, tique a tique, numa captura (tools/refcap/spellvis), achado pelos pixels.

    python tools/refcap/anim_match.py --cap DIR --sheet hero_mage_st --at X Y [--pal N] [--ticks 0-64] [--vs DIR2]
                                      [--follow hero|target] [--frames 0-15,76-85]

Para cada tNNN.png de DIR recorta a janela em volta do ponto da unidade (células X, Y; câmera do log.json: `camera` em células no
original, `cam` em px no nosso) e acha, entre todos os quadros da folha game/public/assets/ui/hud/anim/<sheet>.png (e os espelhados),
o que melhor casa: correlação normalizada em cinza, só nos pixels opacos do quadro (o brilho da hora e o nível de sombra não
importam). `--pal N` pinta a folha com a paleta N de human.pal (human_pal.json: a cor do jogador; o herói do jogador 1 é a 1) — sem
isso a túnica azul × verde inverte o cinza. O deslocamento do quadro na janela sai do 1.º tique (busca em toda a janela de 2 em 2
px; de 1 em 1 com `--frames`, porque o pico da correlação é estreito e a busca de 2 em 2 erra os deslocamentos ímpares) e depois ±2
px. Saída: um quadro por tique, a margem para o 2.º melhor (> ~50 = seguro), e a sequência em blocos "quadro×tiques". Com `--vs`
roda também DIR2 (o nosso, por exemplo) e mostra as duas sequências lado a lado com os tiques que diferem.
`--follow hero|target`: a janela anda com a posição da unidade no log.json de cada tique (a unidade andando; ajuste fino de ±3 px).
`--frames 0-15,76-85`: só estes quadros (os parados e o bloco da direção, por exemplo): a unidade com partículas em volta (o efeito
62 do herói do m10_mage) casa mal com a folha toda.

Os índices são os da folha (units.json): parados 0..staticDirs−1, depois os blocos (move, attack, dying, bones) de `blocks`.
"""
import argparse
import base64
import json
import os

import numpy as np
from PIL import Image

ANIM = "game/public/assets/ui/hud/anim"


def load_sheet(name, pal=None):
    meta = json.load(open(os.path.join(ANIM, "units.json"), encoding="utf-8"))[name]
    src = Image.open(os.path.join(ANIM, meta["image"]))
    img = np.asarray(src.convert("RGBA"), dtype=np.float32).copy()
    if src.mode == "P" and meta.get("transparent") is not None:   # o índice transparente da folha
        img[..., 3] = np.where(np.asarray(src) == meta["transparent"], 0, 255)
    if pal is not None and src.mode == "P":   # a cor do jogador: o índice da folha na paleta N de human.pal
        hp = np.frombuffer(base64.b64decode(json.load(open(os.path.join(ANIM, "human_pal.json")))[pal]), dtype=np.uint8).reshape(-1, 3)
        img[..., :3] = hp[np.asarray(src)].astype(np.float32)
    cw, ch, cols = meta["cellW"], meta["cellH"], meta["cols"]
    return meta, [img[(n // cols) * ch:(n // cols + 1) * ch, (n % cols) * cw:(n % cols + 1) * cw] for n in range(meta["count"])]


def gray(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def candidates(frames, only=None):
    """(quadro, espelho, cinza, máscara dos pixels opacos); `only` = os índices aceitos (None = todos)"""
    out = []
    for i, f in enumerate(frames):
        if only is not None and i not in only:
            continue
        for flip in (False, True):
            g = f[:, ::-1] if flip else f
            m = g[..., 3] > 200
            if m.sum() >= 20:
                out.append((i, flip, gray(g), m))
    return out


def score(win, cand, dx, dy):
    """1000 × (1 − correlação) nos pixels opacos do quadro posto em (dx, dy) da janela"""
    _, _, g, m = cand
    h, w = g.shape
    if dx < 0 or dy < 0:
        return 1e18
    sub = win[dy:dy + h, dx:dx + w]
    if sub.shape != g.shape:
        return 1e18
    a, b = g[m], sub[m]
    a = a - a.mean()
    b = b - b.mean()
    d = float(np.sqrt((a * a).sum() * (b * b).sum()))
    return 1e18 if d <= 0 else 1000 * (1 - float((a * b).sum()) / d)


def run(cap, meta, cands, at, ticks, lift=0.0, follow=None):
    log = json.load(open(os.path.join(cap, "log.json"), encoding="utf-8"))
    f0 = log["frames"][0]
    cam = f0.get("camera") or [f0["cam"][0] / 32, f0["cam"][1] / 32]
    cw, ch = meta["cellW"], meta["cellH"]
    px, py = (at[0] - cam[0]) * 32, (at[1] - cam[1]) * 32 - lift
    R = 40
    x0, y0 = int(px - cw / 2 - R), int(py - ch - R)
    off, out = None, []
    E = 3 if follow else 2
    for k in range(ticks[0], ticks[1] + 1):
        p = os.path.join(cap, f"t{k:03d}.png")
        if not os.path.exists(p):
            break
        if follow:   # a unidade anda: a janela vai com a posição dela no log (`hero` ou `target`) do tique
            u = log["frames"][k][follow]
            x0, y0 = int((u["x"] - cam[0]) * 32 - cw / 2 - R), int((u["y"] - cam[1]) * 32 - lift - ch - R)
        im = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)
        P = cw + ch + 2 * R   # a janela pode passar da borda da tela (a unidade perto dela): borda preta
        im = np.pad(im, ((P, P), (P, P), (0, 0)))
        win = gray(im[y0 + P:y0 + P + ch + 2 * R + 30, x0 + P:x0 + P + cw + 2 * R])
        if off is None:   # de 2 em 2 px com a folha toda; de 1 em 1 com `--frames`
            st = 1 if len(cands) <= 160 else 2
            best = (1e18, (0, 0))
            for dy in range(0, win.shape[0] - ch + 1, st):
                for dx in range(0, win.shape[1] - cw + 1, st):
                    for c in cands[::2]:
                        s = score(win, c, dx, dy)
                        if s < best[0]:
                            best = (s, (dx, dy))
            off = best[1]
        res = sorted((min((score(win, c, off[0] + ex, off[1] + ey), (ex, ey)) for ex in range(-E, E + 1) for ey in range(-E, E + 1)) + (c[0], c[1])
                      for c in cands), key=lambda r: r[0])
        b0 = res[0]
        b1 = next(r for r in res[1:] if (r[2], r[3]) != (b0[2], b0[3]))
        out.append({"k": k, "frame": b0[2], "flip": b0[3], "err": round(b0[0], 1), "margin": round(b1[0] - b0[0], 1)})
    return out


def blocks(seq):
    """[(rótulo, tiques)] dos quadros seguidos iguais"""
    out = []
    for s in seq:
        lab = f"{s['frame']}{'m' if s['flip'] else ''}"
        if out and out[-1][0] == lab:
            out[-1][1] += 1
        else:
            out.append([lab, 1])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cap", required=True)
    ap.add_argument("--vs")
    ap.add_argument("--sheet", required=True)
    ap.add_argument("--at", nargs=2, type=float, required=True)
    ap.add_argument("--lift", type=float, default=0)
    ap.add_argument("--ticks", default="0-64")
    ap.add_argument("--pal", type=int)
    ap.add_argument("--json")
    ap.add_argument("--frames", help="só estes quadros da folha: '16-25,0-15' (a unidade com efeitos em volta casa mal com a folha toda)")
    ap.add_argument("--follow", choices=["hero", "target"], help="a janela segue a posição da unidade no log.json a cada tique")
    a = ap.parse_args()
    meta, frames = load_sheet(a.sheet, a.pal)
    only = None
    if a.frames:
        only = set()
        for part in a.frames.split(","):
            lo, _, hi = part.partition("-")
            only.update(range(int(lo), int(hi or lo) + 1))
    cands = candidates(frames, only)
    ticks = tuple(int(v) for v in a.ticks.split("-"))
    seqs = {a.cap: run(a.cap, meta, cands, a.at, ticks, a.lift, a.follow)}
    if a.vs:
        seqs[a.vs] = run(a.vs, meta, cands, a.at, ticks, a.lift, a.follow)
    for cap, seq in seqs.items():
        weak = [s["k"] for s in seq if s["margin"] < 50]
        print(f"{cap}: {' '.join(f'{lab}×{n}' for lab, n in blocks(seq))}" + (f"  (margem < 50 nos tiques {weak})" if weak else ""))
    if a.vs:
        o, n = seqs[a.cap], seqs[a.vs]
        diff = [s["k"] for s, t in zip(o, n) if (s["frame"], s["flip"]) != (t["frame"], t["flip"])]
        print(f"tiques iguais {len(o) - len(diff)}/{min(len(o), len(n))}; diferem: {diff}")
    if a.json:
        json.dump(seqs, open(a.json, "w", encoding="utf-8"), indent=1)


if __name__ == "__main__":
    main()
