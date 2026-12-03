"""Resume um cenário gravado em refs/audio/<nome>.json: por passo, os PLAYs (ordem de chegada) sem o ruído de animação.

    .venv\\Scripts\\python.exe tools/refcap/original/audio_show.py <nome> [--noise Flag,Flugel,...] [--all]
"""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
BS = chr(92)


def main():
    name = sys.argv[1]
    noise = ["ChrGen", "click01"]
    show_all = "--all" in sys.argv
    if "--noise" in sys.argv:
        noise += sys.argv[sys.argv.index("--noise") + 1].split(",")
    d = json.load(open(os.path.join(ROOT, "refs", "audio", name + ".json")))
    prev = 0.0
    for s in d:
        evs = [e for e in s["events"] if e["tag"] == 1]
        lines = []
        for e in evs:
            n = e["label"].replace(BS, "/").replace("sfx/", "").replace("SFX/", "").replace(".wav", "")
            if not show_all and any(k in n for k in noise):
                continue
            lines.append(f"   {e['t']:7.2f} {n:<34} v={e['vol']:6d} p={e['pan']:6d} l={e['loop']} pr={e['prio']:3d} {e['ret']:#x}")
        print(f"== {s['label']} (fim {s['t']:.2f}s) " + (str({k: v for k, v in s.items() if k not in ('label', 't', 'events')}) if len(s) > 3 else ""))
        print("\n".join(lines))


if __name__ == "__main__":
    main()
