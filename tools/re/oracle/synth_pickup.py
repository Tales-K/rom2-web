"""Pares SINTÉTICOS do pegar saco (item 9 da F2, etapa 4b-3): o corpus não pega saco nenhum (exec 0 do caso 2 da 0x50f12c e do
"#pickup all" do Cheat_CommandParser 0x4f3d68).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena
(SCENE: tique, ação, unidade, argumento) acontece:
  "items"   a unidade ganha N itens do gerador dos sacos aleatórios (0x524070(10, 500)) pela Pack_AddItem 0x529ac2 (como synth_sacks.py)
  "die"     vida −11 (+0x94) e Unit_Die 0x510a70: o saco na célula do morto
  "dropall" a ação "Drop all" do script (0x578330): a mochila num saco na célula da unidade
  "gold"    Sack_Add 0x52ab07 (contentor [[0x6044c4]+0x7c]+8; o objeto de mapa da unidade, sem mochila, N de ouro, 0)
  "pickup"  o caso 2 da máquina de ação 0x50f12c, como o exe o escreve: s = 0x553ab3([0x670e48], unidade+0x10); se s ≠ 0: 0x5539e5
            ([0x670e48], s), 0x53cbf0 (contentor, s) e Sack_PickupAll 0x5108fa (unidade, s)
  "all"     o "#pickup all" do cheat (0x4f3d68): para cada saco do contentor, 0x5539e5, 0x53cbf0 e Sack_PickupAll (herói do dono, s)
O jogo segue `--ticks` tiques com a sonda. Saída: refs/oracle/pairs/synth_m10_pickup/<addr>.jsonl. `--verify N` refaz N chamadas de cada
função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_pickup.py [--ticks 30] [--verify 10]
"""
from __future__ import annotations

import json
import os
import random
import struct
import sys
import time

from unicorn import x86_const as X

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import resume as R  # noqa: E402
from synth_spells import ALLY, EP, MAGE, MONSTER, call, units  # noqa: E402

OUT = "synth_m10_pickup"
T0 = 200
MAP_PTR = 0x670E48
UNIT_DIE, PACK_ADD, RAND_ITEM, DROP_ALL, SACK_ADD = 0x510A70, 0x529AC2, 0x524070, 0x578330, 0x52AB07
CELL_SACK, UNSET_CELL, LIST_REMOVE, PICKUP_ALL = 0x553AB3, 0x5539E5, 0x53CBF0, 0x5108FA
FNS = [CELL_SACK, UNSET_CELL, PICKUP_ALL, 0x516238]
# (tique, ação, unidade, argumento)
SCENE = [
    (1, "items", MAGE, 2), (1, "dropall", MAGE, 0),               # saco do herói com 2 itens na célula dele
    (2, "gold", MAGE, 150),                                       # + 150 de ouro no mesmo saco
    (3, "pickup", MAGE, 0),                                       # o herói pega: ouro ao dono (Cheat_CreateGold), itens na mochila
    (4, "pickup", MAGE, 0),                                       # sem saco na célula: 0x553ab3 = 0
    (5, "gold", ALLY, 70),                                        # saco só de ouro (mochila vazia nova) na célula do aliado
    (6, "pickup", ALLY, 0),                                       # o aliado o pega
    (7, "items", MONSTER, 3), (7, "die", MONSTER, 0),             # o monstro morto deixa saco
    (8, "items", MAGE, 1), (8, "dropall", MAGE, 0),               # e o herói larga outro
    (9, "all", MAGE, 0),                                          # "#pickup all": os dois de uma vez, de longe
]


def eax(o) -> int:
    return o.uc.reg_read(X.UC_X86_REG_EAX) & 0xFFFFFFFF


def container(o) -> int:
    return o.u32(o.u32(o.u32(0x6044C4) + 0x7C) + 8)


def sacks(o) -> list[int]:
    """os sacos do contentor (CObList: cabeça +4, nó +0 próximo, +8 dado), na ordem"""
    out, x = [], o.u32(container(o) + 4)
    while x:
        out.append(o.u32(x + 8))
        x = o.u32(x)
    return out


def take(o, pr: F.Probe, u: int, s: int) -> None:
    m = o.u32(MAP_PTR)
    call(o, pr, UNSET_CELL, m, [s])
    call(o, pr, LIST_REMOVE, container(o), [s])
    call(o, pr, PICKUP_ALL, u, [s])


def act(o, pr: F.Probe, kind: str, u: int, n: int) -> None:
    if kind == "items":
        for _ in range(n):
            call(o, pr, RAND_ITEM, 0, [10, 500])
            it = eax(o)
            if it:
                call(o, pr, PACK_ADD, o.u32(u + 0x7C), [it])
    elif kind == "die":
        o.write(u + 0x94, struct.pack("<h", -11))
        call(o, pr, UNIT_DIE, u, [])
    elif kind == "dropall":
        rec = o.heap_alloc(0x60)
        o.write(rec, bytes(0x60))
        o.set_u32(rec + 0x5C, u)
        call(o, pr, DROP_ALL, 0, [rec])
    elif kind == "gold":
        call(o, pr, SACK_ADD, container(o), [o.u32(u + 0x10), 0, n, 0])
    elif kind == "pickup":
        call(o, pr, CELL_SACK, o.u32(MAP_PTR), [o.u32(u + 0x10)])
        s = eax(o)
        if s:
            take(o, pr, u, s)
    elif kind == "all":
        for s in sacks(o):
            take(o, pr, u, s)


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "30")), int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    us = units(o)
    for k in range(1, ticks + 1):
        for t, kind, uid, n in SCENE:
            if t == k:
                u = us[uid]
                act(o, pr, kind, u, n)
                print("t%d %s %d: sacos %s; dono+0x3c %d" % (k, kind, uid, [hex(s) for s in sacks(o)], o.u32(o.u32(u + 0x14) + 0x3C)),
                      flush=True)
        pr.before_tick(T0 + k)
        o.tick()
    if pr.frames:
        raise RuntimeError("chamadas sem retorno no fim: %s" % [hex(f.fn) for f in pr.frames])
    out_dir = os.path.join(F.PAIRS, OUT)
    os.makedirs(out_dir, exist_ok=True)
    per = {}
    for a, recs in pr.out.items():
        path = os.path.join(out_dir, "0x%x.jsonl" % a)
        if not recs:
            if os.path.exists(path):
                os.remove(path)
            continue
        with open(path, "w", encoding="utf-8") as fh:
            for r in recs:
                fh.write(json.dumps(r, separators=(",", ":")) + "\n")
        per["0x%x" % a] = len(recs)
    print(json.dumps({"out": OUT, "per_fn": per, "s": round(time.perf_counter() - t_start, 1)}), flush=True)
    if nver:
        verify(nver)


def verify(nver: int) -> None:
    fns = F.parse_fns(["0x%x" % a for a in FNS], None)
    out_dir = os.path.join(F.PAIRS, OUT)
    rnd = random.Random(1)
    errs, k = [], 0
    for a in FNS:
        path = os.path.join(out_dir, "0x%x.jsonl" % a)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as fh:
            recs = [json.loads(line) for line in fh if line.strip()]
        sample = rnd.sample(recs, min(nver, len(recs)))
        e = F.replay(EP, {a: fns[a]}, sample)
        print("  0x%x: %d/%d iguais" % (a, len(sample) - len(e), len(sample)), flush=True)
        k += len(sample)
        errs += e
    print("replay de %d chamadas: %s" % (k, "IDÊNTICO" if not errs else "%d diferentes: %s" % (len(errs), errs[:5])), flush=True)
    if errs:
        sys.exit(1)


if __name__ == "__main__":
    main()
