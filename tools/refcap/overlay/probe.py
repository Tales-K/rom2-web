"""Explorador da arvore de janelas do ORIGINAL numa sessao do harness (frente OVERLAY, 19/10).

    python probe.py <estado|new|menu> <pasta> "<passos>"

Passos = os do run_steps.py (click:x,y wait:s key:... flow:...) mais:
  tree:nome           grava <pasta>/nome.png (captura) e nome.tree.json (arvore de janelas: vtable, retangulos, filhos, 0x400 bytes)
  objs:nome,vt[|vt],n despeja n bytes de todo objeto cuja 1a palavra e a vtable (para achar tabelas de RECT)
  diff:nome,x,y;x,y;...  move o mouse (sem clicar) por cada ponto e grava os campos (i32) dos objetos-janela que mudam entre pontos
Trava scratch/refcap.lock. Somente leitura na memoria do jogo.
"""
from __future__ import annotations

import json
import os
import struct
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "original"))

from uitree import Reader, UITree  # noqa: E402
from run_steps import Runner, acquire, open_session, release  # noqa: E402

DUMP = 0x400


def dump_tree(t: UITree, path: str):
    nodes = t.walk()
    for n in nodes:
        try:
            n["i32"] = t.r.ints(n["addr"], DUMP // 4)
        except OSError:
            n["i32"] = []
    json.dump({"main": t.main, "nodes": nodes}, open(path, "w"))
    return nodes


def main():
    state, out, steps = sys.argv[1], sys.argv[2], sys.argv[3].split()
    os.makedirs(out, exist_ok=True)
    if not acquire():
        sys.exit(3)
    closer = None
    try:
        g, inp, closer = open_session(state, 400)
        run = Runner(g, inp, out)
        r = Reader(g.proc.pid)
        t = UITree(r)
        print("main", hex(t.main or 0), "root", hex(t.root() or 0), flush=True)
        for st in steps:
            cmd, _, arg = st.partition(":")
            if cmd == "tree":
                run.shot(arg)
                nodes = dump_tree(t, os.path.join(out, arg + ".tree.json"))
                print(f"[tree] {arg}: {len(nodes)} janelas", flush=True)
                for n in nodes:
                    print("  " * n["depth"], hex(n["addr"]), hex(n["vt"]), n["abs"], len(n["kids"]), flush=True)
            elif cmd == "objs":
                name, vts, n = arg.split(",")
                res = {}
                for v in vts.split("|"):
                    v = int(v, 16)
                    res[hex(v)] = [{"addr": a, "i32": r.ints(a, int(n, 0) // 4)} for a in r.scan_u32(v)]
                json.dump(res, open(os.path.join(out, name + ".objs.json"), "w"))
                print("[objs]", name, {k: len(v) for k, v in res.items()}, flush=True)
            elif cmd == "diff":
                name, pts = arg.split(",", 1)
                rows = []
                for p in pts.split(";"):
                    x, y = map(int, p.split(","))
                    inp.move(x, y)
                    g.wait(0.35)
                    snap = {n["addr"]: r.ints(n["addr"], DUMP // 4) for n in t.walk()}
                    wfp = UITree.window_from_point(t.walk(), x, y)
                    rows.append({"p": [x, y], "wfp": wfp and wfp["addr"], "snap": snap})
                json.dump(rows, open(os.path.join(out, name + ".diff.json"), "w"))
                print("[diff]", name, len(rows), flush=True)
            elif cmd == "trace":   # trace:nome,x,y;x,y;...  breakpoint de hardware em PtInRect enquanto o mouse passa pelos pontos
                from hwtrace import HitTracer, PTINRECT, GETBITS
                name, pts = arg.split(",", 1)
                tr = HitTracer(g.proc.pid, (PTINRECT, GETBITS)).start()
                rows = []
                try:
                    for p in pts.split(";"):
                        x, y = map(int, p.split(","))
                        inp.move(x, y)
                        g.wait(float(os.environ.get("TRACE_DWELL", "1.0")))
                        rows.append({"p": [x, y], "ev": [e for e in tr.drain() if e.get("ret") != 0x4D4715]})
                finally:
                    tr.stop()
                json.dump(rows, open(os.path.join(out, name + ".trace.json"), "w"))
                print("[trace]", name, [len(r["ev"]) for r in rows], "hits", tr.hits, "err", tr.error, flush=True)
            else:
                run.run([st])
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
