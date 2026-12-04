"""Pares SINTÉTICOS da magia no chão do cliente (item 12 da F2, parte B): o clique 0x41918e (pacote 0x1f, `case` 0xd de 0x4f515d:
0x51941a sobre a última magia achada na seleção e 0x57033d) e o tratador por unidade 0x56d446 (tarefa 0xe: AI_TeleportCast no
despachante) têm exec 0 no corpus.

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena (SCENE:
tique, ação, unidade, argumento) acontece, com o objeto da IA [0x66832c] como `this` e o grupo +0x70 da unidade:
  "book"   põe no livro (+0x140) da unidade as magias de chão de GROUND que faltam (instância nova, cópia de 0x40 bytes da 1.ª do livro,
           +4 a definição do id, +8 id, +9 alcance, +0xc custo; como synth_flee.py)
  "kind"   0x51941a(magia) (fastcall) em cada magia do livro da unidade
  "sel"    unidade+0x44 = a magia N do livro (0 = nenhuma)
  "cast"   0x57033d(grupo, x, y)
  "mana"   a mana (+0x9a) = N;  "move" a unidade anda para (x, y) pela ordem do cliente (o Oracle.command "move")
O jogo segue `--ticks` tiques com a sonda (a tarefa 0xe lança no ponto). Saída: refs/oracle/pairs/synth_m10_groundcast/<addr>.jsonl.
`--verify N` refaz N chamadas de cada função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_groundcast.py [--ticks 200] [--verify 10]
"""
from __future__ import annotations

import json
import os
import random
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import resume as R  # noqa: E402
from synth_spells import ALLY, DEF0, DEF_STRIDE, EP, MAGE, MONSTER, call, units  # noqa: E402

OUT = "synth_m10_groundcast"
T0 = 200
AI_PTR = 0x66832C
KIND, CAST, UNIT_CAST = 0x51941A, 0x57033D, 0x56D446
FNS = [KIND, CAST, UNIT_CAST]
ALLY_MAGE = 24612


def col(o, sid: int, k: int) -> int:
    d = o.u32(DEF0 + sid * DEF_STRIDE + 8 + 4)                       # o CArray<int> +8 (dados +4; o registro 0 é vazio)
    return struct.unpack("<i", o.read(d + 4 * k, 4))[0] if d else 0


def book(o, u: int) -> list[int]:
    b = o.u32(u + 0x140)
    d, n = o.u32(b + 8), o.u32(b + 0xC)
    return [(i, o.u32(d + 4 * i)) for i in range(n) if o.u32(d + 4 * i)]


def put_book(o, u: int, ground: list[int]) -> None:
    b = o.u32(u + 0x140)
    d, n = o.u32(b + 8), o.u32(b + 0xC)
    first = next(e for e in (o.u32(d + 4 * i) for i in range(n)) if e)
    for sid in ground:
        if sid >= n or o.u32(d + 4 * sid):
            continue
        e = o.heap_alloc(0x40)
        o.write(e, o.read(first, 0x40))
        o.set_u32(e + 4, DEF0 + sid * DEF_STRIDE)
        o.write(e + 8, bytes([sid, max(1, col(o, sid, 6)), 0]))
        o.write(e + 0xC, struct.pack("<h", col(o, sid, 1)))
        o.set_u32(d + 4 * sid, e)


# (tique, ação, unidade, argumento); "sel" pega a k-ésima magia de chão (−1 = a 1.ª que não é de chão, None = nenhuma)
SCENE = [
    (1, "book", MAGE, 0), (1, "book", ALLY_MAGE, 0), (1, "mana", MAGE, 99),
    (2, "kind", MAGE, 0), (2, "kind", ALLY_MAGE, 0),
    (3, "sel", MAGE, 0), (3, "cast", MAGE, (14, 42)),
    (20, "sel", MAGE, None), (20, "cast", MAGE, (15, 41)),           # sem magia escolhida: 0x56dba1
    (22, "sel", MAGE, 1), (22, "cast", MAGE, (30, 39)),              # longe: anda até o alcance
    (60, "sel", ALLY_MAGE, 0), (60, "cast", ALLY_MAGE, (26, 40)),
    (80, "move", MAGE, (25, 40)),
    (140, "mana", MAGE, 99), (140, "sel", MAGE, 2), (140, "cast", MAGE, (27, 40)),
    (170, "mana", MAGE, 0), (170, "sel", MAGE, 0), (170, "cast", MAGE, (27, 39)),   # sem mana
]


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "200")), int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    ground = [s for s in range(1, 0x23) if col(o, s, 4) == 2]
    print("magias de chão (coluna 4 == 2):", ground, flush=True)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    for k in range(1, ticks + 1):
        us = units(o)
        for t, kind, uid, arg in SCENE:
            if t != k or uid not in us:
                continue
            u, ai = us[uid], o.u32(AI_PTR)
            if kind == "book":
                put_book(o, u, ground)
            elif kind == "mana":
                o.write(u + 0x9A, struct.pack("<h", arg))
            elif kind == "kind":
                for _, e in book(o, u):
                    call(o, pr, KIND, e, [])
            elif kind == "sel":
                bk = book(o, u)
                gs = [e for i, e in bk if i in ground]
                if arg is None:
                    e = 0
                elif arg < 0:
                    e = next(e for i, e in bk if i not in ground)
                else:
                    e = gs[arg % len(gs)]
                o.set_u32(u + 0x44, e)
            elif kind == "cast":
                call(o, pr, CAST, ai, [o.u32(u + 0x70), arg[0], arg[1]])
            elif kind == "move":
                o.command("move", [uid], x=arg[0], y=arg[1])
            print("t%d %s %d: tarefa +0x50 %d, +0x44 %#x" % (k, kind, uid, o.u32(u + 0x50), o.u32(u + 0x44)), flush=True)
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
