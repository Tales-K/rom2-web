"""Pares SINTÉTICOS da fuga por magia (item 11 da F2): o corpus não executa 0x56cb8c (o Wimpy de AI_FleeAction 0x56c9bc com Teleport
pagável) nem AI_WithdrawAction 0x56ce0f / AI_WithdrawActionAlt 0x56cef3 (o Withdraw com Teleport): nenhum conjurador do corpus tem
Teleport (0x17) no livro.

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena (SCENE:
tique, ação, unidade, argumento) acontece, com o objeto da IA [0x66832c] como `this`:
  "book"    põe no livro (+0x140: CArray +8 dados, +0xc contagem) da unidade, nas posições 0x17 (Teleport) e 0xc (Invisibility), uma
            instância nova (cópia de 0x40 bytes da 1.ª do livro, +4 a definição do id, +8 id, +9 alcance, +0xa 1 = de apoio, +0xc custo)
  "mana"    a mana (+0x9a) = N;  "eff" o +0x144 |= N (0 apaga os bits 0xc)
  "flee"    AI_FleeAction 0x56c9bc(unidade);  "withdraw" AI_WithdrawAction 0x56ce0f(unidade)
  "wimpy"   0x56cb8c(unidade) direto;  "walt" 0x56cef3(unidade) direto — os ramos de Invisibility e do andar só se alcançam assim (os dois
            chamadores só entram com o Teleport pagável)
  "move"    a unidade anda para (x, y) pela ordem do cliente (o Oracle.command "move")
O jogo segue `--ticks` tiques com a sonda. Saída: refs/oracle/pairs/synth_m10_flee/<addr>.jsonl. `--verify N` refaz N chamadas de cada
função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_flee.py [--ticks 780] [--verify 10]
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
from synth_spells import DEF0, DEF_STRIDE, EP, MAGE, call, units  # noqa: E402

OUT = "synth_m10_flee"
T0 = 200
AI_PTR = 0x66832C
FLEE, WITHDRAW, WIMPY_TP, WITHDRAW_TP = 0x56C9BC, 0x56CE0F, 0x56CB8C, 0x56CEF3
FNS = [FLEE, WITHDRAW, WIMPY_TP, WITHDRAW_TP]
AI1, ALLY_MAGE = 24619, 24612                                       # conjurador da IA (livro só com 14) e o aliado de livro grande
# (tique, ação, unidade, argumento); de 200 a 760, a cada 20 tiques, as variações com o herói chegando aos monstros
SCENE = [
    (1, "book", MAGE, 0), (1, "book", AI1, 0), (1, "book", ALLY_MAGE, 0),
    (1, "mana", MAGE, 99), (1, "mana", AI1, 60),
    (2, "flee", MAGE, 0), (2, "withdraw", MAGE, 0),                  # o herói longe de todos: Stand ground nas duas
    (3, "flee", AI1, 0), (3, "withdraw", AI1, 0),
    (4, "flee", ALLY_MAGE, 0), (4, "withdraw", ALLY_MAGE, 0),
    (5, "move", MAGE, (25, 40)),                                     # o herói vai até os monstros de (27, 38..42)
    (60, "mana", MAGE, 25), (60, "wimpy", MAGE, 0), (60, "walt", MAGE, 0),
    (101, "wimpy", AI1, 0), (101, "walt", AI1, 0), (102, "wimpy", ALLY_MAGE, 0), (102, "walt", ALLY_MAGE, 0),
] + [x for t in range(200, 760, 20) for x in [
    (t, "mana", MAGE, 99), (t, "flee", MAGE, 0), (t + 1, "mana", MAGE, 99), (t + 1, "withdraw", MAGE, 0),
    (t + 2, "mana", MAGE, 25), (t + 2, "wimpy", MAGE, 0), (t + 3, "mana", MAGE, 25), (t + 3, "walt", MAGE, 0),   # Invisibility em si
    (t + 4, "eff", MAGE, 4 if t % 40 else 8), (t + 4, "wimpy", MAGE, 0), (t + 5, "walt", MAGE, 0),               # já invisível: anda
    (t + 6, "eff", MAGE, 0), (t + 6, "mana", MAGE, 5), (t + 6, "wimpy", MAGE, 0), (t + 7, "walt", MAGE, 0),     # sem mana: anda
    (t + 8, "mana", MAGE, 99), (t + 8, "move", MAGE, (26, 40) if t >= 400 else (25, 40)),
]]
SPELLS = {0x17: (10, 30), 0xC: (1, 20)}                              # id: (alcance, custo)


def put_book(o, u: int) -> None:
    b = o.u32(u + 0x140)
    d, n = o.u32(b + 8), o.u32(b + 0xC)
    first = next(e for e in (o.u32(d + 4 * i) for i in range(n)) if e)
    for sid, (rng, cost) in SPELLS.items():
        if o.u32(d + 4 * sid):
            continue
        e = o.heap_alloc(0x40)
        o.write(e, o.read(first, 0x40))
        o.set_u32(e + 4, DEF0 + sid * DEF_STRIDE)
        o.write(e + 8, bytes([sid, rng, 1]))
        o.write(e + 0xC, struct.pack("<h", cost))
        o.set_u32(d + 4 * sid, e)


def act(o, pr: F.Probe, us: dict, kind: str, uid: int, arg) -> None:
    u, ai = us[uid], o.u32(AI_PTR)
    if kind == "book":
        put_book(o, u)
    elif kind == "mana":
        o.write(u + 0x9A, struct.pack("<h", arg))
    elif kind == "eff":
        e = o.u32(u + 0x144) & ~0xC
        o.set_u32(u + 0x144, (e | arg) & 0xFFFFFFFF)
    elif kind in ("flee", "withdraw", "wimpy", "walt"):
        call(o, pr, {"flee": FLEE, "withdraw": WITHDRAW, "wimpy": WIMPY_TP, "walt": WITHDRAW_TP}[kind], ai, [u])
    elif kind == "move":
        o.command("move", [uid], x=arg[0], y=arg[1])


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "780")), int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    for k in range(1, ticks + 1):
        us = units(o)
        for t, kind, uid, arg in SCENE:
            if t == k and uid in us:
                act(o, pr, us, kind, uid, arg)
                u = us[uid]
                mo, ai = o.u32(u + 0x10), o.u32(u + 0x1C4)
                print("t%d %s %d (%d,%d): IA+8 %d, IA+0xa %#x, IA+0x3c %#x, IA+0x28 %#x, IA+0x60 %d" % (
                    k, kind, uid, o.read(mo, 1)[0], o.read(mo + 1, 1)[0], o.read(ai + 8, 1)[0], struct.unpack("<H", o.read(ai + 0xA, 2))[0],
                    struct.unpack("<H", o.read(ai + 0x3C, 2))[0], o.u32(ai + 0x28), o.u32(ai + 0x60)), flush=True)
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
