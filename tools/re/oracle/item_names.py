"""Os itens dos modelos pelo nome no original (item 9 da F2: a criação veste o ItemRec; game/src/sim/test/exe_itemnames.ts).

Para cada texto de item dos modelos (game/public/data/unit-templates.json `rawItems`), o construtor pelo nome que a criação usa —
0x528808 arma (new 0x88), 0x527e23 escudo (new 0x6c), 0x5273f0 armadura (new 0x6c); o humano (0x5145d1) pela posição (0 arma, 1 escudo,
o resto armadura), o monstro (0x511959) pelo texto ("Shield" → escudo, senão arma) — chamado no Unicorn sobre a imagem m10_start_s1
(as tabelas de itens do jogo carregadas). Do item: vtable, +0xc classe, +0x3c registro da classe, +0x40 id, +0x44 tipo, +0x45 shape,
+0x46 material, +0x48, +0x4a peso, +0x1c preço, os bytes da classe a partir de +0x54 (até +0x6c; arma até +0x84), +0x84 (≠ 0) e os
efeitos da lista +0x20 [(+0x3c, +0x40 u32)]. Saída: refs/oracle/load/itemnames.json {"<tipo>|<texto>": registro}.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/item_names.py
"""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import load_mission as L  # noqa: E402

OUT = os.path.join(L.OUT, "itemnames.json")
CTOR = {"weapon": (0x528808, 0x88, 0x84), "shield": (0x527E23, 0x6C, 0x6C), "armor": (0x5273F0, 0x6C, 0x6C)}


def i32(v: int) -> int:
    return v - (1 << 32) if v & 0x80000000 else v


def texts() -> list[tuple[str, str]]:
    with open(os.path.join(L.ROOT, "game", "public", "data", "unit-templates.json"), encoding="utf-8") as fh:
        d = json.load(fh)
    recs = d if isinstance(d, list) else list(d.values())
    out = set()
    for t in recs:
        if not isinstance(t, dict):
            continue
        human = t.get("kind") in ("human", "hero")
        for i, s in enumerate(t.get("rawItems") or []):
            if not s:
                continue
            if human:
                k = "weapon" if i == 0 else "shield" if i == 1 else "armor"
            else:
                if i >= 2:
                    continue
                k = "shield" if "Shield" in s else "weapon"   # 0x511959: CString::Find("Shield") ≠ −1 → 0x527e23
            out.add((k, s))
    return sorted(out)


def main() -> None:
    o, _fs = L.new_oracle("m10_start_s1")
    res = {}
    for k, s in texts():
        fn, size, ext_end = CTOR[k]
        txt = o.heap_alloc(len(s) + 1)
        o.write(txt, s.encode("latin-1") + b"\0")
        cs = o.heap_alloc(4)
        o.call(L.CSTRING_CTOR, ecx=cs, args=(txt,))
        it = o.heap_alloc(size)
        o.write(it, bytes(size))
        o.call(fn, ecx=it, args=(cs,))
        eff, x = [], o.u32(it + 0x24)
        while x:
            e = o.u32(x + 8)
            eff.append([o.read(e + 0x3C, 1)[0], o.u32(e + 0x40)])
            x = o.u32(x)
        res["%s|%s" % (k, s)] = {
            "vt": o.u32(it), "c": o.u32(it + 0xC) & 0xFFFF, "r": o.u32(it + 0x3C), "id": o.u32(it + 0x40) & 0xFFFF,
            "t": o.read(it + 0x44, 1)[0], "sh": o.read(it + 0x45, 1)[0], "m": o.read(it + 0x46, 1)[0],
            "f48": o.u32(it + 0x48) & 0xFFFF, "w": o.u32(it + 0x4A) & 0xFFFF, "p": i32(o.u32(it + 0x1C)),
            "x": o.read(it + 0x54, ext_end - 0x54).hex(), "sp": 1 if size == 0x88 and o.u32(it + 0x84) else 0, "fx": eff,
        }
    os.makedirs(L.OUT, exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(res, fh, ensure_ascii=False, indent=0)
    print("%d itens → %s" % (len(res), OUT))


if __name__ == "__main__":
    main()
