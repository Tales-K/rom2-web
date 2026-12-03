"""Pares SINTÉTICOS da morte com saco (item 9 da F2): o corpus não larga saco nenhum (a m30_join tem 8 mortes, todas de mochila vazia).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena
(SCENE: tique, ação, unidade) acontece:
  "items"   a unidade ganha N itens do gerador dos sacos aleatórios (0x524070(10, 500), cdecl, o item em EAX) pela Pack_AddItem 0x529ac2
  "die"     vida −11 (+0x94) e Unit_Die 0x510a70 (fastcall), como a cena reuse do synth_spells.py
  "dropall" a ação "Drop all" do script (0x578330, cdecl): registro montado no heap com +0x5c = a unidade
O jogo segue `--ticks` tiques com a sonda. Saída: refs/oracle/pairs/synth_m10_sack/<addr>.jsonl. `--verify N` refaz N chamadas de cada
função numa imagem nova (fnprobe.replay). No replay (rodada de 03/12, `--ticks 40 --verify 10`) tudo sai igual, menos o EDX que sobra
da 0x529ae2 (lixo de registrador, fora da conferência da porta) e a Unit_Die da seq 84 (a 24581, que passa pela loja Shop_Gen: 1432
sorteios e os `new` pelo heap de Python do oráculo, que não se refaz no mesmo endereço). A 0x52a683 (saco sem mochila) não roda: as
mochilas das unidades nunca são nulas.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_sacks.py [--ticks 60] [--verify 10]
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
from synth_spells import ALLY, EP, MAGE, MONSTER, MONSTER2, call, units  # noqa: E402

OUT = "synth_m10_sack"
T0 = 200
UNIT_DIE, PACK_ADD, RAND_ITEM, DROP_ALL = 0x510A70, 0x529AC2, 0x524070, 0x578330
FNS = [UNIT_DIE, 0x5109F5, 0x52ACF6, 0x52AB07, 0x52A895, 0x529AE2, 0x52A780, 0x52A683, 0x52A71D, 0x529E5B, 0x512697, DROP_ALL]
# (tique, ação, unidade, argumento)
SCENE = [
    (1, "items", MONSTER, 2), (1, "die", MONSTER, 0),            # monstro com 2 itens: saco novo com a mochila dele (0x52a71d)
    (3, "die", MONSTER2, 0),                                      # o dragão: +0x1a0 ≠ 0, não sorteia saque nem larga saco
    (5, "die", ALLY, 0),                                          # humano: o equipamento vai para a mochila (vtable+0x4c, 0x512697)
    (7, "items", MAGE, 1), (7, "dropall", MAGE, 0),               # "Drop all" do herói com 1 item: saco novo
    (8, "items", MAGE, 3), (8, "dropall", MAGE, 0),               # de novo na mesma célula: junta no saco que já está lá (0x529e5b)
    (9, "dropall", MAGE, 0),                                      # mochila vazia: o saco da célula ganha 0 de ouro, valor igual
    (11, "items", MAGE, 2), (11, "die", MAGE, 0),                 # o herói morto deixa saco (+0x44 = 1), na célula dos outros dois
    (13, "die", 24581, 0),                                        # monstro com saque (ouro 90 %, item 40 %: Shop_Init/Shop_Gen)
    (15, "die", 24600, 0),                                        # monstro com ouro 90 %, sem item
    (17, "die", 24583, 0),                                        # monstro sem saque no modelo (−1)
]


def eax(o) -> int:
    return o.uc.reg_read(X.UC_X86_REG_EAX) & 0xFFFFFFFF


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


def sacks(o) -> list[tuple[int, int, int, int, int]]:
    """(endereço, célula x, y, ouro +0x3c, valor +0x1c) dos sacos do contentor [[0x6044c4]+0x7c]+8 (CObList: cabeça +4, nó +0 próximo,
    +8 dado)."""
    c = o.u32(o.u32(o.u32(0x6044C4) + 0x7C) + 8)
    out, x = [], (o.u32(c + 4) if c else 0)
    while x:
        s = o.u32(x + 8)
        mo = o.u32(s + 0x10)
        out.append((s, o.read(mo, 1)[0], o.read(mo + 1, 1)[0], o.u32(s + 0x3C), o.u32(s + 0x1C)))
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
    ticks, nver = int(opt("--ticks", "60")), int(opt("--verify", "0"))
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
                act(o, pr, kind, us[uid], n)
                print("t%d %s %d: sacos %s" % (k, kind, uid, [(hex(a), x, y, g, v) for a, x, y, g, v in sacks(o)]), flush=True)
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
