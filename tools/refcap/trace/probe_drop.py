"""Etapa B no ORIGINAL: mata unidades pela memória do servidor (vida +0x94 = −20 → morte consumada e saque, 0x50f12c → 0x510a70) e
procura os sacos pelo bit 0x20 da célula no mapa do servidor ([0x670e48] + 0x10000 + (x | y << 8), 0x553ad1), numa janela em volta
de cada uma. Mostra também a posição (célula âncora) e o tamanho (tokenSize) para conferir onde o saco cai em unidades grandes.

    .venv\\Scripts\\python.exe tools/refcap/trace/probe_drop.py --kill 24581,24612,24589 --out refs/trace/b_drop.json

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
import capture  # noqa: E402
from orig_mem import Server  # noqa: E402
from orig_trace import acquire_lock, release_lock  # noqa: E402

MAP_PTR = 0x670E48


def sack_cells(srv: Server, cx: int, cy: int, r: int = 4) -> list[list[int]]:
    m = srv.p.u32(MAP_PTR)
    out = []
    for y in range(max(0, cy - r), cy + r + 1):
        row = srv.p.read(m + 0x10000 + (y << 8) + max(0, cx - r), 2 * r + 1)
        for i, b in enumerate(row):
            if b & 0x20:
                out.append([max(0, cx - r) + i, y])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kill", required=True)
    ap.add_argument("--state", default="m10_start")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    ids = [int(v) for v in a.kill.split(",")]
    acquire_lock("probe_drop")
    res = {"units": []}
    try:
        from load_state import open_state
        with open_state(a.state, max_runtime=200) as (g, inp):
            srv = Server()
            srv.rescan()
            addr = {srv.p.u32(x + 4): x for x in srv.units}
            before = {}
            for uid in ids:
                u = srv.read_unit(addr[uid])
                before[uid] = (u, sack_cells(srv, u["x"], u["y"]))
                srv.p.write(addr[uid] + 0x94, struct.pack("<h", -20))
            g.wait(4.0)
            for uid in ids:
                u0, s0 = before[uid]
                u1 = srv.read_unit(addr[uid])
                res["units"].append({"id": uid, "type": u0["type"], "cell": [u0["x"], u0["y"]], "fine": [u0["fx"], u0["fy"]],
                                     "stateAfter": u1["state"] if u1 else None, "hpAfter": u1["hp"] if u1 else None,
                                     "sacksBefore": s0, "sacksAfter": sack_cells(srv, u0["x"], u0["y"])})
            os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
            capture.grab(g).save(os.path.splitext(a.out)[0] + ".png")
    finally:
        json.dump(res, open(a.out, "w"), indent=1)
        release_lock()
    for u in res["units"]:
        print(u["id"], u["type"], u["cell"], "->", u["sacksAfter"], "estado", u["stateAfter"])


if __name__ == "__main__":
    main()
