"""Varredura de hover na loja do ORIGINAL (frente SHOP-FIDELIDADE, 19/10): mede as areas que respondem ao mouse.

    python shop_sweep.py <estado> <town:plagat|kaarg|druids> <pasta_saida> x0,y0,x1,y1,passo [--wait 0.7] [--click-shelf]

Entra na loja (TOWN_SPOT), fecha a dica, e percorre a grade (coordenadas de TELA 1024x768; a loja 640x480 fica em (192,144)). Em cada ponto
espera `wait` s e procura a etiqueta do mouse (caixa quase preta com borda dourada 165,121,49 acima/a direita do cursor); guarda largura e
altura da caixa (identifica o texto) e um recorte da 1a etiqueta de cada largura. Resultado: <pasta>/sweep.json = lista de
{"p":[x,y],"w":largura|0,"h":altura}. Usa a trava scratch/refcap.lock via run_steps.acquire/release (uma instancia por vez).
"""
from __future__ import annotations

import json
import os
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402

import capture  # noqa: E402
import flows  # noqa: E402
from run_steps import acquire, open_session, release  # noqa: E402

GOLD = np.array([165, 121, 49])


def find_tip(img: np.ndarray, x: int, y: int):
    """(largura, altura, x0, y0) da etiqueta do mouse junto de (x, y) ou None. Procura a borda dourada superior (corrida horizontal >= 14 px)
    com fundo escuro logo abaixo."""
    x0, y0 = max(0, x - 6), max(0, y - 40)
    sub = img[y0:y + 6, x0:min(1024, x + 330)].astype(int)
    gold = (np.abs(sub - GOLD).sum(2) < 40)
    dark = (sub.max(2) <= 20)
    best = None
    for r in range(gold.shape[0] - 6):
        row = gold[r]
        if row.sum() < 14:
            continue
        # corridas
        c = 0
        while c < len(row):
            if row[c]:
                e = c
                while e < len(row) and row[e]:
                    e += 1
                if e - c >= 14 and dark[r + 2:r + 5, c + 3:e - 3].mean() > 0.6:
                    # altura: desce pela borda esquerda ate perder o dourado
                    h = 0
                    while r + h < gold.shape[0] and (gold[r + h, c] or gold[r + h, c + 1]):
                        h += 1
                    cand = (e - c, h, x0 + c, y0 + r)
                    if best is None or cand[0] * cand[1] > best[0] * best[1]:
                        best = cand
                c = e
            else:
                c += 1
        if best:
            break
    return best


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("state")
    ap.add_argument("town")
    ap.add_argument("out")
    ap.add_argument("box", help="x0,y0,x1,y1,passo | @arquivo.json (lista de [x,y])")
    ap.add_argument("--wait", type=float, default=0.7)
    ap.add_argument("--max-runtime", type=float, default=1500)
    ap.add_argument("--pre", default="", help="passos antes da varredura: click:x,y;key:q;...")
    a = ap.parse_args()
    if a.box.startswith("@"):
        pts = [tuple(p) for p in json.load(open(a.box[1:]))]
    else:
        x0, y0, x1, y1, st = map(int, a.box.split(","))
        pts = [(x, y) for y in range(y0, y1 + 1, st) for x in range(x0, x1 + 1, st)]
    os.makedirs(a.out, exist_ok=True)
    if not acquire():
        print("[trava] nao consegui a trava")
        sys.exit(3)
    closer = None
    try:
        g, inp, closer = open_session(a.state, a.max_runtime)
        spot = flows.TOWN_SPOTS[a.town]["shop"] if hasattr(flows, "TOWN_SPOTS") else flows.TOWN_SPOT["shop"]
        inp.click(*spot)
        g.wait(2.5)
        inp.click(587, 410)   # CLOSE da dica
        g.wait(0.8)
        for s in filter(None, a.pre.split(";")):
            c, _, arg = s.partition(":")
            if c == "click":
                inp.click(*map(int, arg.split(",")))
            elif c == "key":
                inp.key(arg)
            g.wait(0.6)
        inp.move(*flows.MOUSE_AWAY)
        g.wait(0.5)
        capture.grab(g).save(os.path.join(a.out, "base.png"))
        res, seen = [], {}
        t0 = time.time()
        for n, (x, y) in enumerate(pts):
            inp.move(x, y, steps=2)
            time.sleep(a.wait)
            img = capture.grab(g)
            arr = np.asarray(img.convert("RGB"))
            tip = find_tip(arr, x, y)
            if tip:
                w, h, tx, ty = tip
                res.append({"p": [x, y], "w": int(w), "h": int(h)})
                if w not in seen:
                    seen[w] = 1
                    img.crop((tx - 2, ty - 2, tx + w + 4, ty + 22)).save(os.path.join(a.out, f"tip_w{w}_{x}_{y}.png"))
            else:
                res.append({"p": [x, y], "w": 0, "h": 0})
            if n % 25 == 24 or n == len(pts) - 1:
                json.dump(res, open(os.path.join(a.out, "sweep.json"), "w"))
                print(f"{n + 1}/{len(pts)} ({time.time() - t0:.0f}s) tips={sum(1 for r in res if r['w'])}", flush=True)
    except Exception:  # noqa: BLE001
        traceback.print_exc()
    finally:
        if closer:
            try:
                closer()
            except Exception as e:  # noqa: BLE001
                print("[aviso] fechar:", e)
        release()
        from launch import list_game_pids
        print("allods2 restantes:", list_game_pids())


if __name__ == "__main__":
    main()
