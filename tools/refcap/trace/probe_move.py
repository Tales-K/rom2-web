"""Prova do leitor de telemetria: move o herói por CLIQUE (como run_combat.py) e grava o traço do servidor.

    .venv\\Scripts\\python.exe tools/refcap/trace/probe_move.py --out refs/trace/m10_click.jsonl [--seed N] [--secs 20]

Trava scratch/refcap.lock (orig_trace.acquire_lock) e fecha o jogo no fim.
"""
from __future__ import annotations

import argparse
import json
import os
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
    ap.add_argument("--out", required=True)
    ap.add_argument("--seed", type=lambda s: int(s, 0))
    ap.add_argument("--secs", type=float, default=20)
    ap.add_argument("--target", default="27,42", help="célula para onde o herói anda")
    ap.add_argument("--pause", action="store_true", help="semente escrita com o jogo pausado")
    a = ap.parse_args()
    tx, ty = map(int, a.target.split(","))
    acquire_lock("probe_move")
    try:
        from load_state import open_state
        with open_state("m10_start", max_runtime=a.secs + 120) as (g, inp):
            srv = Server()
            srv.rescan()
            hero = next(u for u in (srv.read_unit(x) for x in srv.units) if u and u["kind"] == "hero" and u["player"] == 1)
            hs = flows.hero_screen(g) or (111, 362)
            inp.click(int(hs[0]), int(hs[1]))
            g.wait(0.3)
            sx, sy = flows.cell_to_screen(hs, (hero["fx"], hero["fy"]), (tx + .5, ty + .5))
            if a.pause:
                # com o jogo pausado (janela "Game paused"), semente e clique entram no MESMO tique do servidor nas duas rodadas
                inp.key("pause")
                g.wait(0.6)
            if a.seed is not None:
                for tid in srv.tiddata():
                    srv.set_seed(tid, a.seed)
            if not a.pause:
                inp.click(max(10, min(840, int(sx))), max(10, min(760, int(sy))))
            else:
                inp.key("enter")   # fecha a pausa
                g.wait(0.05)
                inp.click(max(10, min(840, int(sx))), max(10, min(760, int(sy))))
            t0, t16_0 = time.perf_counter(), srv.time16()
            os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
            with open(a.out, "w", encoding="utf-8") as out:
                while time.perf_counter() - t0 < a.secs:
                    f = srv.frame()
                    f["t16rel"] = f["t16"] - t16_0
                    f["sec"] = f["t16rel"] / 16
                    f["wall_ms"] = round((time.perf_counter() - t0) * 1000, 1)
                    f["seeds"] = {str(k): v for k, v in srv.seeds().items()}
                    out.write(json.dumps(f) + "\n")
                    time.sleep(1 / 16)
            print("ok", a.out)
    finally:
        release_lock()


if __name__ == "__main__":
    main()
