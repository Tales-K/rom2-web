"""Exporta a categoria de SOM DE AMBIENTE de cada objeto de cenário (objects.reg) para `object-sound.json` ({id: 1|2|3}).

Regra do exe (0x41b311, ambiente da missão; frente AUDIO-2, 20/10): para cada célula da área 3×3 vistas com um objeto (byte = id + 1):
  - `DeadObject` (+0x44) < 0 e `FireObject` (+0x40) == −2  -> categoria 3 (ids 640..659: árvores mortas)
  - `DeadObject` ≥ 0 e `Phases` (+0x14) ≥ 2              -> categoria 1 (ids 600..619: árvores vivas animadas)
  - `DeadObject` ≥ 0 e `Phases` < 2                      -> categoria 2 (ids 620..639: arbustos)
  - demais objetos não contam.
Campos ausentes herdam do `Parent` (carregador 0x478eb6). Validado contra o original: pan do ambiente da missão 10 = 394/190/70 (o modelo
bate nos 3 pontos; scratch/audio/pred_amb.py).

    .venv\\Scripts\\python.exe tools/export_object_sound.py
"""
from __future__ import annotations

import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def s32(v: int) -> int:
    return v - (1 << 32) if v >= 1 << 31 else v


def main():
    d = json.load(open(os.path.join(ROOT, "data", "reg", "objects.json"), encoding="utf-8"))
    res: dict[int, dict] = {}
    for k, v in d.items():
        if k.startswith("Object") and "ID" in v:
            res[v["ID"]] = dict(v)
    for i in sorted(res):
        par = res[i].get("Parent")
        if par is not None and par in res:
            for f in ("Phases", "FireObject", "DeadObject"):
                if f not in res[i] and f in res[par]:
                    res[i][f] = res[par][f]
    out: dict[str, int] = {}
    for i, v in sorted(res.items()):
        fire = s32(v.get("FireObject", 0xFFFFFFFF))
        dead = s32(v.get("DeadObject", 0xFFFFFFFF))
        ph = v.get("Phases", 1)
        if dead < 0:
            c = 3 if fire == -2 else 0
        else:
            c = 2 if ph < 2 else 1
        if c:
            out[str(i)] = c
    for dst in (os.path.join(ROOT, "game", "public", "data"), os.path.join(ROOT, "web", "data")):
        if os.path.isdir(dst):
            json.dump(out, open(os.path.join(dst, "object-sound.json"), "w"), separators=(",", ":"))
    print("objetos com som de ambiente:", len(out), {c: sum(1 for x in out.values() if x == c) for c in (1, 2, 3)})


if __name__ == "__main__":
    main()
