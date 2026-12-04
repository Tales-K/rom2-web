"""Os sacos do tique 0 do original (item 9 da F2: a carga 0x564072 dos sacos do bloco 8, com a magia do bloco 9), para o teste
game/src/sim/test/exe_mapbags.ts.

Para cada missão com sacos no .alm, o carregador do exe (load_mission.load: Server_StartMap 0x4eb715 no Unicorn) e, depois dele, a
mochila +0x7c de cada unidade do mapa (id ≥ 0x6000) e os sacos do contentor [[0x6044c4]+0x7c]+8, item a item: [id +0x40, contagem
+0x42, preço +0x1c, efeitos da lista +0x20 [(+0x3c, +0x40 u32)]]; o saco: [x, y da célula, ouro +0x3c, valor +0x1c, itens]. A mochila
e a lista +0x20 são CObList (cabeça +4, nó +0 próximo, +8 dado). Saída: refs/oracle/load/bags.json.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/load_bags.py [missões...]   (padrão: todas as com sacos)
"""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import load_mission as L  # noqa: E402
import resume  # noqa: E402

OUT = os.path.join(L.OUT, "bags.json")


def i32(v: int) -> int:
    return v - (1 << 32) if v & 0x80000000 else v


def read(o) -> dict:
    def lst(head: int) -> list[int]:
        x, r = o.u32(head), []
        while x:
            r.append(o.u32(x + 8))
            x = o.u32(x)
        return r

    def item(it: int) -> list:
        return [o.u32(it + 0x40) & 0xFFFF, o.u32(it + 0x42) & 0xFFFF, i32(o.u32(it + 0x1C)),
                [[o.read(e + 0x3C, 1)[0], o.u32(e + 0x40)] for e in lst(it + 0x24)]]
    units = {}
    for u in resume.unit_list(o):
        uid, p = o.u32(u + 4) & 0xFFFF, o.u32(u + 0x7C)
        if p and uid >= 0x6000 and o.u32(p + 0xC):
            units[str(uid - 0x6000)] = [item(it) for it in lst(p + 4)]
    sacks = []
    for s in lst(o.u32(o.u32(o.u32(0x6044C4) + 0x7C) + 8) + 4):
        mo, p = o.u32(s + 0x10), o.u32(s + 0x40)
        sacks.append([o.read(mo, 1)[0], o.read(mo + 1, 1)[0], i32(o.u32(s + 0x3C)), i32(o.u32(s + 0x1C)),
                      [item(it) for it in lst(p + 4)] if p else None])
    return {"units": units, "sacks": sacks}


def main() -> None:
    ms = [int(a) for a in sys.argv[1:]]
    if not ms:
        d = os.path.join(L.ROOT, "game", "public", "data", "maps")
        for f in sorted(os.listdir(d)):
            if f[:-5].isdigit() and f.endswith(".json"):
                with open(os.path.join(d, f), encoding="utf-8") as fh:
                    if json.load(fh).get("bags"):
                        ms.append(int(f[:-5]))
    out = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as fh:
            out = json.load(fh)
    for m in ms:
        o, _fs, r = L.load(m)
        if r != 0:
            raise SystemExit("m%d: 0x4eb715 devolveu %d" % (m, r))
        out[str(m)] = read(o)
        print("m%d: %d unidades com mochila, %d sacos" % (m, len(out[str(m)]["units"]), len(out[str(m)]["sacks"])), flush=True)
    os.makedirs(L.OUT, exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(out, fh, separators=(",", ":"))


if __name__ == "__main__":
    main()
