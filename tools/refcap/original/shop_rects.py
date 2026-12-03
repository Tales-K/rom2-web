"""Despeja da MEMORIA do original as tabelas de retangulos de acerto da loja (frente SHOP-FIDELIDADE, 19/10).

    python shop_rects.py <estado> <town:plagat|kaarg|druids> <saida.json> [vtable,...]

Entra na loja, acha na memoria os objetos cuja 1a palavra e a vtable da classe da cena (Plagat 0x5cf398, acampamento 0x5cf570, Kaarg
0x5cf6b8) e de outras classes pedidas, e grava os 0x300 primeiros bytes como inteiros de 32 bits. As tabelas de retangulos (RECT =
left,top,right,bottom) ficam em +0x60.. (prateleiras 0..3), +0xe0 (lojista), +0x78.. (plaquetas) etc. Somente leitura. Trava scratch/refcap.lock.
"""
from __future__ import annotations

import json
import os
import struct
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import flows  # noqa: E402
from memory import Proc  # noqa: E402
from run_steps import acquire, open_session, release  # noqa: E402

DUMP = int(os.environ.get("SHOP_DUMP", "0x400"), 16)
VT = {"plagat": 0x5cf398, "druids": 0x5cf570, "kaarg": 0x5cf6b8}


def main():
    state, town, out = sys.argv[1], sys.argv[2], sys.argv[3]
    extra = [int(v, 16) for v in sys.argv[4].split(",")] if len(sys.argv) > 4 and not sys.argv[4].startswith("--") else []
    if not acquire():
        sys.exit(3)
    closer = None
    try:
        g, inp, closer = open_session(state, 300)
        inp.click(*flows.TOWN_SPOTS[town]["shop"])
        g.wait(2.5)
        inp.click(587, 410)
        g.wait(1.0)
        p = Proc.attach(g.proc.pid)
        snap = p.snapshot()
        res = {}
        if "--catalog" in sys.argv:   # todos os objetos com vtable do exe (0x5c0000..0x5f0000) e retangulo de janela (+8) dentro de 640x480
            import numpy as np
            cat = []
            for base, blob in snap:
                n = len(blob) // 4
                w = np.frombuffer(blob[: n * 4], dtype="<u4")
                idx = np.nonzero((w >= 0x5c0000) & (w < 0x5f0000))[0]
                for i in idx:
                    if i + 6 >= n:
                        continue
                    r = w[i + 2:i + 6].astype(np.int64)
                    r = np.where(r > 2**31, r - 2**32, r)
                    if 0 <= r[0] < r[2] <= 640 and 0 <= r[1] < r[3] <= 480 and (r[2] - r[0]) * (r[3] - r[1]) > 100:
                        cat.append({"addr": base + int(i) * 4, "vt": hex(int(w[i])), "win": [int(x) for x in r]})
            json.dump(cat, open(out, "w"))
            print(len(cat), "objetos")
            return
        for vt in [VT[town]] + extra:
            hits = p.scan(struct.pack("<I", vt), align=4, snap=snap)
            objs = []
            for a in hits:
                try:
                    d = p.read(a, DUMP)
                except Exception:  # noqa: BLE001
                    continue
                objs.append({"addr": a, "i32": list(struct.unpack("<%di" % (DUMP // 4), d))})
            res[hex(vt)] = objs
            print(hex(vt), len(objs), "objetos", flush=True)
        json.dump(res, open(out, "w"))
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
