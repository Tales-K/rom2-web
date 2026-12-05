"""Pares do oráculo das ações do script (despachante 0x574f3f; F5 parte 3, porta em game/src/sim/exe/script.ts):

    1 0x57792a estágio (+0xc710, +0xd59c) · 4 0x577cb0 Mission Complete (+0xbe0c) · 5 0x577cd2 Mission Fail (+0xbe14 = causa) ·
    6 AI_GroupCommandDispatch 0x577cee (código +8: 1 Guard, 2 Swarm, 3 Stand ground, 4 Move, 5 Swarm2, 10 Attack, 11 Defend, 14 Patrol,
    15 Follow, 17 Roam, 18 Guard da carga) · 7 0x577c8d formação do jogador · 10 0x577eac diplomacia (um sentido) · 18 0x57824e
    Polymorph · 23 0x57830f dinheiro · 27 0x57857d Teleport unit · 32 0x5787f2 / 33 0x578836 grupo fora/dentro de fase

Cada missão sai do começo (join_episode.start) e roda `--ticks` tiques com a sonda de fnprobe.py nos handlers (o script da missão chama
os que usa). No último tique a sonda chama os handlers com registros de ação montados no heap do oráculo (+8.. os parâmetros, +0x5c a
unidade, +0x60 o grupo, +0x64 o jogador, +0x68 a 2.ª unidade), como value_pairs.py: os comandos em cada grupo, a formação e o dinheiro
por jogador, a diplomacia em pares de jogadores, o Teleport, o Polymorph (a 2.ª unidade fora de fase antes, 0x5102a3) e por último os
grupos fora e de volta à fase. Os contadores do fim (1, 4, 5) vão por último (o Mission Fail encerra a missão).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/action_pairs.py [--missions 10,21,31,42,50,70,92,110] [--ticks 120]

Saída: refs/oracle/pairs/m<missão>_actions/<addr>.jsonl. Testado por game/src/sim/test/exe_actions.ts.
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import join_episode as J  # noqa: E402
import resume as R  # noqa: E402
from synth_spells import call  # noqa: E402

STAGE, COMPLETE, FAIL, GROUPCMD, FORMATION, DIPLOMACY = 0x57792A, 0x577CB0, 0x577CD2, 0x577CEE, 0x577C8D, 0x577EAC
POLYMORPH, MONEY, TELEPORT, GROUP_OUT, GROUP_IN = 0x57824E, 0x57830F, 0x57857D, 0x5787F2, 0x578836
PHASE_OUT = 0x5102A3
FNS = ["0x%x" % a for a in (STAGE, COMPLETE, FAIL, GROUPCMD, FORMATION, DIPLOMACY, POLYMORPH, MONEY, TELEPORT, GROUP_OUT, GROUP_IN)]
WORLD_PTR = 0x66832C


def mapobj_cell(o, u: int) -> tuple[int, int]:
    b = o.read(o.u32(u + 0x10), 2)
    return b[0], b[1]


def rec(o, params=(), unit=0, group=0, player=0, second=0) -> int:
    r = o.heap_alloc(0x80)
    o.write(r, bytes(0x80))
    for k, v in enumerate(params):
        o.set_u32(r + 8 + 4 * k, v & 0xFFFFFFFF)
    o.set_u32(r + 0x5C, unit)
    o.set_u32(r + 0x60, group)
    o.set_u32(r + 0x64, player)
    o.set_u32(r + 0x68, second)
    return r


def synth(o, pr: F.Probe) -> int:
    this = o.u32(WORLD_PTR)
    us = R.unit_list(o)
    alive = [u for u in us if o.read(u + 0x54, 1)[0] != 0x10 and not o.read(u + 0x4C, 1)[0] & 8]
    players = sorted({o.u32(u + 0x14) for u in us if o.u32(u + 0x14)})
    groups = sorted({o.u32(u + 0x70) for u in alive if o.u32(u + 0x70)})
    n = 0

    def go(fn: int, ecx: int, r: int | None) -> None:
        nonlocal n
        call(o, pr, fn, ecx, [] if r is None else [r])
        n += 1
    # comandos de grupo: cada código num grupo diferente (alvos/pontos perto do 1.º membro)
    codes = [(1, (0,)), (1, (6,)), (2, (0, 0)), (3, ()), (4, (0, 0)), (5, (0, 0)), (10, ()), (11, (3,)), (11, (0,)), (14, (0, 0)),
             (15, (2,)), (15, (0,)), (17, ()), (18, (5,))]
    for i, g in enumerate(groups[:40]):
        code, extra = codes[i % len(codes)]
        lead = next((u for u in alive if o.u32(u + 0x70) == g), alive[0])
        x, y = mapobj_cell(o, lead)
        other = alive[(alive.index(lead) + 5) % len(alive)]
        if code in (2, 4, 5, 14):
            ps = (code, (x + 4) & 0xFF, (y + 3) & 0xFF)
        else:
            ps = (code,) + extra
        go(GROUPCMD, this, rec(o, ps, unit=other, group=g))
    for p in players:
        for f in (0, 2, 1):
            go(FORMATION, 0, rec(o, (f,), player=p))
        for m in (0, 150, -40):
            go(MONEY, 0, rec(o, (m,), player=p))
    ids = sorted({o.u32(p + 4) & 0xFFFF for p in players})                 # os números dos jogadores (+4) para a tabela
    for a in ids[:5]:
        for b in ids[:5]:
            for v in (1, 0, 2):
                go(DIPLOMACY, this, rec(o, (a, b, v)))
    for i, u in enumerate(alive[:8]):
        x, y = mapobj_cell(o, u)
        go(TELEPORT, this, rec(o, ((x + 3 + i) & 0xFF, (y + 1) & 0xFF), unit=u))
        v = alive[(i + 7) % len(alive)]
        vx, vy = mapobj_cell(o, v)
        go(TELEPORT, this, rec(o, (vx, vy), unit=u))                       # célula ocupada
    if len(alive) > 12:
        for a, b in ((alive[9], alive[10]), (alive[11], alive[12])):
            call(o, pr, PHASE_OUT, b, [])                                    # a forma de chegada fora de fase (não registrado)
            go(POLYMORPH, 0, rec(o, unit=a, second=b))
    for g in groups[:6]:
        go(GROUP_OUT, 0, rec(o, group=g))
        go(GROUP_IN, 0, rec(o, group=g))
    go(STAGE, this, None)
    go(COMPLETE, this, None)
    go(FAIL, this, rec(o, (7,)))
    return n


def run(mis: int, ticks: int) -> dict[int, list[dict]]:
    o, _ = J.start(mis)
    pr = F.Probe(o, F.parse_fns(FNS, None))
    o.uc.ctl_flush_tb()
    for t in range(1, ticks + 1):
        pr.before_tick(t)
        o.tick()
    pr.before_tick(ticks + 1)
    print("  m%d: %d chamadas sintéticas depois do tique %d" % (mis, synth(o, pr), ticks), flush=True)
    return pr.out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--missions", default="10,21,31,42,50,70,92,110")
    ap.add_argument("--ticks", type=int, default=120)
    a = ap.parse_args()
    for mis in (int(m) for m in a.missions.split(",")):
        out = run(mis, a.ticks)
        d = os.path.join(F.PAIRS, "m%d_actions" % mis)
        os.makedirs(d, exist_ok=True)
        for fn, recs in out.items():
            p = os.path.join(d, "0x%x.jsonl" % fn)
            if not recs:
                if os.path.exists(p):
                    os.remove(p)
                continue
            with open(p, "w", encoding="utf-8") as fh:
                for r in recs:
                    fh.write(json.dumps(r, separators=(",", ":")) + "\n")
        print(mis, {"0x%x" % fn: len(r) for fn, r in out.items() if r}, flush=True)


if __name__ == "__main__":
    main()
