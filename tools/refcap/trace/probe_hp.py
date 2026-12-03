"""Experimento no ORIGINAL (etapa D): regeneração, inconsciência (vida 0), sangria (vida < 0) e morte (≤ −10), lendo o SERVIDOR.

    .venv\\Scripts\\python.exe tools/refcap/trace/probe_hp.py --set 1=40 --set 24596=10 --set 24598=0 --set 24609=-3 --secs 90 \\
        --out refs/trace/d_hp.jsonl

`--set id=vida` escreve a vida (+0x94) da unidade do servidor no início (m10_start). Grava o traço completo (orig_mem.Server.frame) a 8/s.
Trava scratch/refcap.lock; fecha o jogo no fim.
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "original"))
sys.path.insert(0, HERE)
from orig_mem import Server  # noqa: E402
from orig_trace import acquire_lock, release_lock  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", action="append", default=[])
    ap.add_argument("--secs", type=float, default=90)
    ap.add_argument("--hz", type=float, default=8)
    ap.add_argument("--state", default="m10_start")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    acquire_lock("probe_hp")
    try:
        from load_state import open_state
        with open_state(a.state, max_runtime=a.secs + 120) as (g, inp):
            srv = Server()
            srv.rescan()
            addr = {srv.p.u32(x + 4): x for x in srv.units}
            for s in a.set:
                uid, hp = (int(v) for v in s.split("="))
                srv.p.write(addr[uid] + 0x94, struct.pack("<h", hp))
            t0, t16_0 = time.perf_counter(), srv.time16()
            os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
            with open(a.out, "w", encoding="utf-8") as out:
                while time.perf_counter() - t0 < a.secs:
                    g.check_alive()
                    f = srv.frame()
                    f["t16rel"] = f["t16"] - t16_0
                    f["sec"] = f["t16rel"] / 16
                    out.write(json.dumps(f) + "\n")
                    time.sleep(1 / a.hz)
            print("ok", a.out)
    finally:
        release_lock()


if __name__ == "__main__":
    main()
