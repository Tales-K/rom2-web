"""Pares SINTÉTICOS das ações de item do script (item 9 da F2): o corpus não as executa (exec 0 de 0x57800b, 0x578066, 0x577f8d,
0x5780de e 0x5785cb; o despachante 0x574f3f as chama com o registro da ação: +0x5c a unidade do 1.º argumento, +0x68 a do 2.º, +0x6c o id
do item).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena
(SCENE: tique, ação, unidade, unidade 2, id) acontece:
  "items"  a unidade ganha N itens do gerador dos sacos aleatórios (0x524070(10, 500)) pela Pack_AddItem 0x529ac2 (como synth_pickup.py)
  "add"    "Add item" 0x57800b (o id; 0x0f00 não tem fábrica)
  "remove" "Remove item" 0x578066 (o id; −1 = o do 1.º item da mochila da unidade)
  "give"   "Give item" 0x577f8d (da unidade à unidade 2; id como em "remove")
  "everyb" "Remove item from everybody" 0x5780de (this = um objeto de script falso com +0xa50 = [0x670e48])
  "all"    "Give all" 0x5785cb (da unidade à unidade 2)
O jogo segue `--ticks` tiques com a sonda. Saída: refs/oracle/pairs/synth_m10_scriptitems/<addr>.jsonl. `--verify N` refaz N chamadas de
cada função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_scriptitems.py [--ticks 20] [--verify 10]
"""
from __future__ import annotations

import json
import os
import random
import sys
import time

from unicorn import x86_const as X

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import resume as R  # noqa: E402
from synth_spells import ALLY, EP, MAGE, MONSTER, MONSTER2, call, units  # noqa: E402

OUT = "synth_m10_scriptitems"
T0 = 200
MAP_PTR = 0x670E48
PACK_ADD, RAND_ITEM = 0x529AC2, 0x524070
ADD, REMOVE, GIVE, EVERYBODY, GIVE_ALL = 0x57800B, 0x578066, 0x577F8D, 0x5780DE, 0x5785CB
FNS = [ADD, REMOVE, GIVE, EVERYBODY, GIVE_ALL, 0x529F3F, 0x529EE5, 0x503236]
POTION = 0x0E46
# (tique, ação, unidade, unidade 2, id)
SCENE = [
    (1, "items", MAGE, 0, 3), (1, "items", ALLY, 0, 2), (1, "items", MONSTER, 0, 2),
    (2, "add", MAGE, 0, POTION), (2, "add", MAGE, 0, POTION), (2, "add", MAGE, 0, 0x0F00), (2, "add", MONSTER, 0, POTION),
    (3, "remove", MAGE, 0, POTION),                                   # contagem 2: parte (vtable+0x40)
    (3, "remove", MAGE, 0, POTION),                                   # contagem 1: sai da lista
    (3, "remove", MAGE, 0, POTION),                                   # sem ele
    (4, "remove", MONSTER, 0, -1),
    (5, "give", MAGE, ALLY, -1), (5, "give", MAGE, ALLY, 0x7777),     # o 2.º sem o item: só o envio da 1.ª
    (6, "add", MONSTER, 0, POTION), (6, "add", ALLY, 0, POTION), (6, "add", ALLY, 0, POTION), (6, "add", MONSTER2, 0, POTION),
    (7, "everyb", 0, 0, POTION),
    (8, "all", MAGE, ALLY, 0), (9, "all", ALLY, MONSTER, 0), (10, "all", MONSTER2, MAGE, 0),
]


def first_id(o, u: int) -> int:
    node = o.u32(o.u32(u + 0x7C) + 4)
    return o.u32(o.u32(node + 8) + 0x40) & 0xFFFF if node else 0x7777


def record(o, u: int, u2: int, iid: int) -> int:
    rec = o.heap_alloc(0x70)
    o.write(rec, bytes(0x70))
    o.set_u32(rec + 0x5C, u)
    o.set_u32(rec + 0x68, u2)
    o.set_u32(rec + 0x6C, iid & 0xFFFF)
    return rec


def act(o, pr: F.Probe, kind: str, u: int, u2: int, iid: int) -> None:
    if kind == "items":
        for _ in range(iid):
            call(o, pr, RAND_ITEM, 0, [10, 500])
            it = o.uc.reg_read(X.UC_X86_REG_EAX) & 0xFFFFFFFF
            if it:
                call(o, pr, PACK_ADD, o.u32(u + 0x7C), [it])
        return
    if iid == -1:
        iid = first_id(o, u)
    if kind == "add":
        call(o, pr, ADD, 0, [record(o, u, u2, iid)])
    elif kind == "remove":
        call(o, pr, REMOVE, 0, [record(o, u, u2, iid)])
    elif kind == "give":
        call(o, pr, GIVE, 0, [record(o, u, u2, iid)])
    elif kind == "all":
        call(o, pr, GIVE_ALL, 0, [record(o, u, u2, iid)])
    elif kind == "everyb":
        scr = o.heap_alloc(0xA60)
        o.write(scr, bytes(0xA60))
        o.set_u32(scr + 0xA50, o.u32(MAP_PTR))
        call(o, pr, EVERYBODY, scr, [record(o, 0, 0, iid)])


def pack_ids(o, u: int) -> list[str]:
    out, x = [], o.u32(o.u32(u + 0x7C) + 4)
    while x:
        it = o.u32(x + 8)
        out.append("%x×%d" % (o.u32(it + 0x40) & 0xFFFF, o.u32(it + 0x40) >> 16))
        x = o.u32(x)
    return out


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "20")), int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    us = units(o)
    for k in range(1, ticks + 1):
        for t, kind, uid, uid2, iid in SCENE:
            if t == k:
                u, u2 = us.get(uid, 0), us.get(uid2, 0)
                act(o, pr, kind, u, u2, iid)
                print("t%d %s %d→%d: %s | %s" % (k, kind, uid, uid2, pack_ids(o, u) if u else "-", pack_ids(o, u2) if u2 else "-"),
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
