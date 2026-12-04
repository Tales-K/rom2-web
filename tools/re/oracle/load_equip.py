"""Os vestidos do tique 0 do original (item 9 da F2: a criação pelo nome nos lugares do corpo), para o teste
game/src/sim/test/exe_mapequip.ts.

Para cada missão, o carregador do exe (load_mission.load: Server_StartMap 0x4eb715 no Unicorn) e, depois dele, de cada unidade do mapa
(id ≥ 0x6000): a arma +0x74, o escudo +0x78, os 13 lugares do corpo +0x208 + 4i (só humanos; monstro: null) e a mochila +0x7c, item a item: [id +0x40, contagem
+0x42, preço +0x1c, peso +0x4a, efeitos da lista +0x20 [(+0x3c, +0x40 u32)]] ou null. A criação das unidades
(0x511959 monstro, 0x5145d1 humano) constrói os itens pelo nome (0x528808/0x527e23/0x5273f0) e os veste pela vtable+0x44 (0x510883,
0x512638 → 0x5290cc/0x52846b/0x527a13). Saída: refs/oracle/load/equip.json.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/load_equip.py [missões...]   (padrão: todas)
"""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import load_mission as L  # noqa: E402
import resume  # noqa: E402

OUT = os.path.join(L.OUT, "equip.json")


def i16(v: int) -> int:
    v &= 0xFFFF
    return v - 0x10000 if v & 0x8000 else v


def i32(v: int) -> int:
    return v - (1 << 32) if v & 0x80000000 else v


def read(o) -> dict:
    def lst(head: int) -> list[int]:
        x, r = o.u32(head), []
        while x:
            r.append(o.u32(x + 8))
            x = o.u32(x)
        return r

    def item(it: int):
        if not it:
            return None
        return [o.u32(it + 0x40) & 0xFFFF, o.u32(it + 0x42) & 0xFFFF, i32(o.u32(it + 0x1C)), i16(o.u32(it + 0x4A)),
                [[o.read(e + 0x3C, 1)[0], o.u32(e + 0x40)] for e in lst(it + 0x24)]]
    units = {}
    for u in resume.unit_list(o):
        uid = o.u32(u + 4) & 0xFFFF
        if uid < 0x6000:
            continue
        human = o.u32(u) != 0x5D0EB0                                     # o monstro (vtable 0x5d0eb0) não tem os lugares +0x208
        eq = [item(o.u32(u + 0x74)), item(o.u32(u + 0x78)), [item(o.u32(u + 0x208 + 4 * i)) for i in range(13)] if human else None]
        p = o.u32(u + 0x7C)
        pk = [item(it) for it in lst(p + 4)] if p else None
        if eq[0] or eq[1] or any(eq[2] or []) or pk:
            units[str(uid - 0x6000)] = eq + [pk]
    return units


def main() -> None:
    ms = [int(a) for a in sys.argv[1:]]
    if not ms:
        d = os.path.join(L.ROOT, "game", "public", "data", "maps")
        ms = sorted(int(f[:-5]) for f in os.listdir(d) if f[:-5].isdigit() and f.endswith(".json"))
    out = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as fh:
            out = json.load(fh)
    for m in ms:
        o, _fs, r = L.load(m)
        if r != 0:
            print("m%d: 0x4eb715 devolveu %d; pulada" % (m, r), flush=True)
            continue
        out[str(m)] = read(o)
        print("m%d: %d unidades com vestidos ou mochila" % (m, len(out[str(m)])), flush=True)
        os.makedirs(L.OUT, exist_ok=True)
        with open(OUT, "w", encoding="utf-8") as fh:
            json.dump(out, fh, separators=(",", ":"))


if __name__ == "__main__":
    main()
