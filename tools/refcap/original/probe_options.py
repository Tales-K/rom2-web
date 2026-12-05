"""Efeito das opções da janela Game Options no ORIGINAL, escrevendo as variáveis na memória (frente F7, 05/12).

    python probe_options.py [estado=m10_start] --out <pasta>

Não usa a janela nem o registro: abre o estado, grava quadros com o valor padrão, troca UMA variável na memória do processo,
grava de novo e devolve o valor antes da próxima (e antes de fechar). Variáveis (exe 0x441372/0x4415d4, as do registro
"GameOptions"): Shadows DAT_005f17e8, Lighting DAT_005f17f0, Animation DAT_005f17ec, Smoothing DAT_00622768, ShowTimeFlow
DAT_00622770. Saída: <out>/<nome>_<a|b>.png (dois quadros a `--gap` s) e <out>/log.json.
"""
from __future__ import annotations

import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture  # noqa: E402
import flows  # noqa: E402
import run_steps as rs  # noqa: E402
from memory import Proc  # noqa: E402

VARS = {"shadows": 0x5F17E8, "lighting": 0x5F17F0, "animation": 0x5F17EC, "smoothing": 0x622768, "timeflow": 0x622770}


def main():
    state = next((a for a in sys.argv[1:] if not a.startswith("-") and "=" not in a and not os.path.isabs(a)), "m10_start")
    out = sys.argv[sys.argv.index("--out") + 1]
    gap = float(sys.argv[sys.argv.index("--gap") + 1]) if "--gap" in sys.argv else 0.6
    os.makedirs(out, exist_ok=True)
    if not rs.acquire():
        sys.exit(3)
    closer = None
    log = {"state": state, "gap": gap, "values": {}, "runs": []}
    try:
        g, inp, closer = rs.open_session(state, 300)
        p = Proc.attach(g.proc.pid)
        inp.move(*flows.MOUSE_AWAY)
        g.wait(1.0)
        orig = {k: p.i32(a) for k, a in VARS.items()}
        log["values"] = orig
        print("valores:", orig, flush=True)

        def shots(name):
            capture.grab(g).save(os.path.join(out, f"{name}_a.png"))
            g.wait(gap)
            capture.grab(g).save(os.path.join(out, f"{name}_b.png"))
            log["runs"].append(name)

        try:
            shots("base")
            for k, a in VARS.items():
                p.write_i32(a, 0 if orig[k] else 1)
                g.wait(0.8)
                shots(f"{k}_{0 if orig[k] else 1}")
                p.write_i32(a, orig[k])
                g.wait(0.8)
            shots("base2")
        finally:
            for k, a in VARS.items():   # devolve tudo antes de fechar (o jogo grava o registro ao sair)
                p.write_i32(a, orig[k])
            log["restored"] = {k: p.i32(a) for k, a in VARS.items()}
    finally:
        json.dump(log, open(os.path.join(out, "log.json"), "w"), indent=1)
        if closer:
            closer()
        rs.release()


if __name__ == "__main__":
    main()
