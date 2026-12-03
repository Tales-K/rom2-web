"""Mapa de sons dos cliques no HUD da missão do ORIGINAL (frente AUDIO-2): clica em cada ponto de interesse e registra os pedidos de som.

    .venv\\Scripts\\python.exe tools/refcap/original/audio_hud.py [estado]
"""
from __future__ import annotations

import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
import audio_hook as ah  # noqa: E402

# (nome, x, y) na tela 1024x768
POINTS = [
    ("cmd1 espada", 890, 182), ("cmd2", 922, 182), ("cmd3", 955, 182), ("cmd4 escudo", 990, 182),
    ("cmd5", 890, 214), ("cmd6", 922, 214), ("cmd7", 955, 214), ("cmd8", 990, 214),
    ("retrato-cima-esq", 873, 258), ("retrato-baixo-esq", 875, 453), ("retrato-baixo-dir", 1004, 457),
    ("retrato centro", 940, 360),
    ("barra1", 884, 497), ("barra2 caveira", 940, 497), ("barra3", 996, 497),
    ("minimapa", 940, 80), ("ficha", 930, 620), ("ficha2", 930, 700),
]


def main():
    state = sys.argv[1] if len(sys.argv) > 1 else "m10_mage"
    res = []
    with ah.session(state) as (g, inp, hook):
        time.sleep(0.5)
        hook.take()
        for name, x, y in POINTS:
            for rep in (1, 2):
                inp.click(x, y)
                g.wait(0.5)
                ev = [e for e in hook.take() if e["tag"] in (1, 8, 9) and not (e["tag"] == 1 and e["ret"] == 0x41bdb0)]
                res.append({"name": name, "rep": rep, "events": [{k: e[k] for k in ("tag", "label", "vol", "pan", "prio", "ret") if k in e} for e in ev]})
                print(name, rep, [(e["label"].split(chr(92))[-1], hex(e["ret"])) for e in ev])
            # tira o foco de modo/painel aberto
            inp.key("esc") if False else None
    json.dump(res, open(os.path.join(ROOT, "refs", "audio", "hud_" + state + ".json"), "w"), indent=0)


if __name__ == "__main__":
    main()
