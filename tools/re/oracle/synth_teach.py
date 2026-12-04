"""Pares SINTÉTICOS do efeito teachSpell (0x2a) de 0x51d436 (F2 item 14, parte C): o livro (item de classe 5; a loja 0x52469e e o saco
do mapa 0x564072 põem o efeito 0x2a com a magia em +0x40) ensina a magia — sem ela no livro +0x140, new 0x14 + 0x51906d e
Unit_AddSpellToBook 0x51c29e na posição do id. O corpus não o executa (nenhum episódio usa um livro).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e a cena faz, para cada caso, a carga
"Effect" (new 0x48 + Spell_WallObject 0x51ca4d, +0x3c = 0x2a, +0x40 = o id) e chama 0x51d436(carga; unidade, +1) na maga (com livro),
no aliado e num monstro (sem livro: só +0x150), com ids que ela já tem e que não tem (dentro e além do tamanho do CArray), um tique
depois de cada chamada. Saída: refs/oracle/pairs/synth_m10_teach/<addr>.jsonl. `--verify N` refaz N chamadas numa imagem nova.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_teach.py [--verify 10]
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

OUT = "synth_m10_teach"
T0 = 200
MODS = 0x51D436
FNS = [MODS, 0x51C29E]
NEW, WALL_OBJECT = 0x401880, 0x51CA4D
# (unidade, id da magia): a maga com ids que tem e que não tem (o 0x1d além do CArray do livro), o aliado e o monstro sem livro
SCENE = [(MAGE, 2), (MAGE, 3), (MAGE, 0x10), (MAGE, 0x1D), (MAGE, 0x10), (MAGE, 0x14), (ALLY, 2), (ALLY, 0x1A), (MONSTER, 5),
         (MAGE, 0x0B), (MAGE, 1)]


def book_ids(o, u: int) -> list[int]:
    b = o.u32(u + 0x140)
    if not b:
        return []
    data, n = o.u32(b + 8), o.u32(b + 0xC)
    return [i for i in range(n) if o.u32(data + 4 * i)]


def teach(o, pr: F.Probe, u: int, sid: int) -> None:
    call(o, pr, NEW, 0, [0x48])
    p = o.uc.reg_read(X.UC_X86_REG_EAX)
    call(o, pr, WALL_OBJECT, p, [])
    o.write(p + 0x3C, bytes([0x2A, 0]))                              # tipo teachSpell, sem bandeiras (+0x40 lido como i32)
    o.write(p + 0x40, struct.pack("<i", sid))
    call(o, pr, MODS, p, [u, 1])


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    nver = int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    us = units(o)
    for c in (MAGE, ALLY, MONSTER):
        print("unidade %d: livro %s" % (c, [hex(i) for i in book_ids(o, us[c])] if o.u32(us[c] + 0x140) else "nenhum"), flush=True)
    for k, (c, sid) in enumerate(SCENE, 1):
        teach(o, pr, us[c], sid)
        pr.before_tick(T0 + k)
        o.tick()
    print("maga depois: %s" % [hex(i) for i in book_ids(o, us[MAGE])], flush=True)
    out_dir = os.path.join(F.PAIRS, OUT)
    os.makedirs(out_dir, exist_ok=True)
    stats = {}
    for a, recs in pr.out.items():
        path = os.path.join(out_dir, "0x%x.jsonl" % a)
        if not recs:
            if os.path.exists(path):
                os.remove(path)
            continue
        with open(path, "w", encoding="utf-8") as fh:
            for r in recs:
                fh.write(json.dumps(r, separators=(",", ":")) + "\n")
        stats["0x%x" % a] = len(recs)
    print(json.dumps({"out": OUT, "casos": len(SCENE), "per_fn": stats, "s": round(time.perf_counter() - t_start, 1)}), flush=True)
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
