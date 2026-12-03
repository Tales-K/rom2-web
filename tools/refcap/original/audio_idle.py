"""Idle de áudio no ORIGINAL: abre `estado`, deixa `segundos` passarem e resume os pedidos de som por ponto de chamada.

    .venv\\Scripts\\python.exe tools/refcap/original/audio_idle.py <estado> <segundos> [saida.json]

Saída: para cada (arquivo, chamador do ajudante 0x438570): nº de chamadas do ajudante, quando começou/terminou; e os PLAYs efetivos.
"""
from __future__ import annotations

import collections
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import audio_hook as ah  # noqa: E402

BS = chr(92)


def short(label: str) -> str:
    return label.replace(BS, "/").replace("sfx/", "").replace(".wav", "")


def main():
    state, dur = sys.argv[1], float(sys.argv[2])
    out = sys.argv[3] if len(sys.argv) > 3 else None
    allev = []
    with ah.session(state) as (g, inp, hook):
        time.sleep(0.3)
        hook.take()
        t0 = time.time()
        while time.time() - t0 < dur:
            g.wait(2)
            allev += hook.take()
    call = collections.OrderedDict()
    plays = collections.defaultdict(list)
    for r in allev:
        if r["tag"] == 8:
            k = (short(r["label"]), hex(r["ret"]))
            v = call.setdefault(k, [0, r["t"], r["t"]])
            v[0] += 1
            v[2] = r["t"]
        if r["tag"] == 1:
            plays[short(r["label"])].append((round(r["t"], 2), r["vol"], r["pan"], hex(r["ret"])))
    print("chamadores do ajudante (arquivo, de): chamadas, 1a, ultima")
    for k, v in call.items():
        print("  ", k, v[0], round(v[1], 1), round(v[2], 1))
    print("PLAYs efetivos:")
    for k, v in plays.items():
        print("  ", k, len(v), [x[0] for x in v][:30], "vol/pan", sorted(set((x[1], x[2]) for x in v))[:4], "ret", sorted(set(x[3] for x in v)))
    if out:
        json.dump([{k: v for k, v in e.items() if k != "tsc"} for e in allev], open(out, "w"))


if __name__ == "__main__":
    main()
