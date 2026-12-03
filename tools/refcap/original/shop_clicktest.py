"""Valida no ORIGINAL (por CLIQUE real) as areas das prateleiras da loja de Plagat lidas do exe (frente SHOP-FIDELIDADE, 19/10).

    python shop_clicktest.py <saida.json>

Para cada ponto de TELA (1024x768) da lista PONTOS (com a prateleira esperada ou "none"), clica numa prateleira de reinicio, clica no ponto e
classifica a grade de itens (recorte 193,176..353,416) contra as grades de referencia das 4 prateleiras. "none" so vale se o resultado ficou igual
ao reinicio nas DUAS tentativas (reinicios diferentes). Trava scratch/refcap.lock.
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

BOX = (193, 176, 353, 416)
REF_PT = {"weapon": (380, 300), "potion": (430, 205), "magic": (526, 215), "armor": (596, 414)}
# retangulos do exe (quadro 640x480) + (192,144): potion (172,5,314,105) magic (314,5,454,105) weapon (169,110,274,295) armor (354,110,459,295) keeper (274,110,354,295)
PONTOS = [
    (365, 150, "potion"), (505, 248, "potion"), (363, 150, "none"), (365, 251, "none"), (505, 150, "potion"), (507, 150, "magic"),
    (645, 248, "magic"), (647, 150, "none"), (645, 251, "none"),
    (362, 255, "weapon"), (465, 438, "weapon"), (360, 255, "none"), (362, 441, "none"), (362, 252, "none"),
    (467, 255, "none"), (545, 438, "none"), (547, 438, "armor"), (547, 255, "armor"), (650, 438, "armor"), (652, 438, "none"),
    (500, 330, "none"), (420, 330, "weapon"), (600, 330, "armor"), (440, 200, "potion"), (560, 200, "magic"),
]


def grab_grid(g):
    return np.asarray(capture.grab(g).convert("RGB").crop(BOX), dtype=float)


def main():
    out = sys.argv[1]
    if not acquire():
        sys.exit(3)
    closer = None
    res = []
    try:
        g, inp, closer = open_session("plagat_start", 300)
        inp.click(*flows.TOWN_SPOTS["plagat"]["shop"])
        g.wait(2.5)
        inp.click(587, 410)
        g.wait(0.8)
        refs = {}
        for k, p in REF_PT.items():
            inp.click(*p)
            g.wait(0.5)
            inp.move(*flows.MOUSE_AWAY)
            g.wait(0.3)
            refs[k] = grab_grid(g)

        def classify(img):
            d = {k: float(np.abs(img - v).mean()) for k, v in refs.items()}
            k = min(d, key=d.get)
            return k if d[k] < 4 else "?"

        def test(x, y, reset):
            inp.click(*REF_PT[reset])
            g.wait(0.4)
            inp.click(x, y)
            g.wait(0.45)
            inp.move(*flows.MOUSE_AWAY)
            g.wait(0.25)
            return classify(grab_grid(g))

        for x, y, exp in PONTOS:
            r1 = test(x, y, "weapon" if exp != "weapon" else "armor")
            if exp == "none":
                r2 = test(x, y, "magic")
                got = "none" if (r1 == "weapon" and r2 == "magic") else f"{r1}/{r2}"
            else:
                got = r1
            res.append({"p": [x, y], "expect": exp, "got": got, "ok": got == exp})
            print(x, y, exp, got, flush=True)
        json.dump(res, open(out, "w"), indent=1)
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
    print("ok", sum(r["ok"] for r in res), "/", len(res))


if __name__ == "__main__":
    main()
