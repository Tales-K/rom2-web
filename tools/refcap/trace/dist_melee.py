"""Caso isolado repetido no ORIGINAL (etapa D): o herói (Aldor, m10_start) luta com um alvo por N segundos e cada queda de vida do
alvo entre amostras (16/s) vira um golpe; a vida do alvo e a do herói são repostas pela memória do SERVIDOR (+0x94) quando caem
abaixo de um limite, para a luta não acabar. Saída: JSON com a lista de danos e o traço.

    .venv\\Scripts\\python.exe tools/refcap/trace/dist_melee.py --target 24597 --approach 25,42 --secs 120 --out refs/trace/d_melee_snake.json

Trava scratch/refcap.lock; fecha o jogo no fim (também em erro).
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
import flows  # noqa: E402
from orig_mem import Server  # noqa: E402
from orig_trace import acquire_lock, release_lock  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", type=int, required=True, help="id do servidor da unidade-alvo")
    ap.add_argument("--approach", default="25,42")
    ap.add_argument("--secs", type=float, default=120)
    ap.add_argument("--state", default="m10_start")
    ap.add_argument("--out", required=True)
    ap.add_argument("--keep", type=int, default=100000, help="repõe a vida do alvo quando ≤ este valor (padrão: depois de cada golpe)")
    a = ap.parse_args()
    ax, ay = map(int, a.approach.split(","))
    acquire_lock("dist_melee")
    res = {"target": a.target, "hits": [], "samples": 0}
    try:
        from load_state import open_state
        with open_state(a.state, max_runtime=a.secs + 180) as (g, inp):
            srv = Server()
            srv.rescan()
            addr = {srv.p.u32(x + 4): x for x in srv.units}
            hero = next(u for u in (srv.read_unit(x) for x in srv.units) if u and u["kind"] == "hero" and u["player"] == 1)
            ha, ta = addr[hero["id"]], addr[a.target]
            tmax = srv.p.i16(ta + 0x96)
            hs = flows.hero_screen(g) or (111, 362)
            inp.click(int(hs[0]), int(hs[1]))
            g.wait(0.3)
            sx, sy = flows.cell_to_screen(hs, (hero["fx"], hero["fy"]), (ax + .5, ay + .5))
            inp.click(max(10, min(840, int(sx))), max(10, min(760, int(sy))))
            t0 = time.perf_counter()
            last = srv.p.i16(ta + 0x94)
            trace = []
            while time.perf_counter() - t0 < a.secs:
                g.check_alive()
                hp = srv.p.i16(ta + 0x94)
                hhp = srv.p.i16(ha + 0x94)
                if hp < last:
                    res["hits"].append(last - hp)
                if hp < tmax and hp <= a.keep:
                    srv.p.write(ta + 0x94, struct.pack("<h", tmax))
                    hp = tmax
                if hhp < srv.p.i16(ha + 0x96) // 2:
                    srv.p.write(ha + 0x94, struct.pack("<h", srv.p.i16(ha + 0x96)))
                last = hp
                res["samples"] += 1
                if res["samples"] % 8 == 0:
                    trace.append([round(time.perf_counter() - t0, 2), srv.time16(), hp, hhp])
                time.sleep(1 / 32)
            res["trace"] = trace
            res["t16"] = srv.time16()
    finally:
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        json.dump(res, open(a.out, "w"), indent=0)
        release_lock()
    h = res["hits"]
    if h:
        print(f"golpes {len(h)}  média {sum(h) / len(h):.2f}  mín {min(h)}  máx {max(h)}")


if __name__ == "__main__":
    main()
