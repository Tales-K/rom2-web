"""Le da MEMORIA do original o estoque das lojas (frente RE-ESTOQUE, 19/10). Somente leitura; sem cliques nos itens.

    python shop_stock.py <estado> <town:plagat|kaarg|druids> <saida.json> [--reenter]

Estruturas (notes/shop-stock.md):
  servidor: CShop* = [0x68ff30 + 0x6c]; prateleira i = CPtrArray em CShop + 0x14 + i*0x1c ({vt, pData, nSize});
            item: +0x0c classe (indice na tabela), +0x1c preco, +0x40 id (mat<<12|slot<<8|shape<<5|classe), +0x42 quantidade,
            +0x44 tipo (1 arma/escudo, 2 armadura, 3..5 outros), +0x45 shape, +0x46 material.
  cliente : cena da loja (vtable Plagat 0x5cf398, acampamento 0x5cf570, Kaarg 0x5cf6b8) + 0x68 -> X; prateleira i = CPtrArray em
            X + 0x2100 + i*0x14; item do cliente: +0x06 id, +0x08 flags (ordem da grade = qsort 0x4b6790).
`--reenter`: sai da loja (plaqueta Exit) e entra de novo, e grava um 2o despejo (o estoque persiste durante a visita?).
Trava scratch/refcap.lock; nada fica rodando ao fim.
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

VT = {"plagat": 0x5cf398, "druids": 0x5cf570, "kaarg": 0x5cf6b8}
SHOP_MGR = 0x68ff30
EXIT_PLAQUE = (745, 330)   # janela 1024: plaqueta Exit da loja (640x480 centrado em +192,+144)
TIP_CLOSE_SHOP = (587, 410)


def ptr_array(p, a):
    vt, data, n = struct.unpack("<3I", p.read(a, 12))
    if n > 4096 or (n and not data):
        return []
    return list(struct.unpack("<%dI" % n, p.read(data, 4 * n))) if n else []


def server_items(p):
    shop = p.u32(SHOP_MGR + 0x6c)
    out = []
    for i in range(4):
        shelf = []
        for it in ptr_array(p, shop + 0x14 + i * 0x1c):
            b = p.read(it, 0x50)
            shelf.append({"cls": struct.unpack_from("<H", b, 0x0c)[0], "price": struct.unpack_from("<i", b, 0x1c)[0],
                          "id": struct.unpack_from("<H", b, 0x40)[0], "qty": struct.unpack_from("<H", b, 0x42)[0],
                          "kind": b[0x44], "shape": b[0x45], "mat": b[0x46], "b4d": b[0x4d]})
        out.append(shelf)
    return {"shop": hex(shop), "busy": p.i32(shop + 4), "shelves": out}


def client_items(p, town, snap=None):
    res = []
    for a in p.scan(struct.pack("<I", VT[town]), align=4, snap=snap or p.snapshot()):
        try:
            x = p.u32(a + 0x68)
            shelves = []
            for i in range(4):
                sh = []
                for it in ptr_array(p, x + 0x2100 + i * 0x14):
                    b = p.read(it, 0x24)
                    sh.append({"id": struct.unpack_from("<H", b, 6)[0], "flags": b[8], "raw": b.hex()})
                shelves.append(sh)
            res.append({"scene": hex(a), "x": hex(x), "shelves": shelves})
        except Exception as e:  # noqa: BLE001
            res.append({"scene": hex(a), "error": str(e)})
    return res


def dump(p, town):
    return {"server": server_items(p), "client": client_items(p, town)}


def main():
    state, town, out = sys.argv[1], sys.argv[2], sys.argv[3]
    if not acquire():
        sys.exit(3)
    closer = None
    res = {"state": state, "town": town}
    try:
        g, inp, closer = open_session(state, 300)
        p = Proc.attach(g.proc.pid)
        try:
            res["town_before_shop"] = server_items(p)
        except Exception as e:  # noqa: BLE001
            res["town_before_shop"] = {"error": str(e)}
        inp.click(*flows.TOWN_SPOTS[town]["shop"])
        g.wait(2.5)
        inp.click(*TIP_CLOSE_SHOP)
        g.wait(1.0)
        res["first"] = dump(p, town)
        if "--reenter" in sys.argv:
            inp.click(*EXIT_PLAQUE)
            g.wait(2.0)
            res["after_exit"] = server_items(p)
            inp.click(*flows.TOWN_SPOTS[town]["shop"])
            g.wait(2.5)
            inp.click(*TIP_CLOSE_SHOP)
            g.wait(1.0)
            res["second"] = dump(p, town)
        json.dump(res, open(out, "w"), indent=1)
        print("ok", out, flush=True)
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        json.dump(res, open(out, "w"), indent=1)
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
