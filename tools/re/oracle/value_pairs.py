"""Pares do oráculo dos valores do script (despachante 0x574955; F5 parte 2, porta em game/src/sim/exe/script.ts):

    1 0x576fc8 grupo · 2 0x577030 caixa · 3 0x5770d1 círculo · 4 0x5771a8 parâmetro · 5 0x576fef viva · 6 0x577268 distância ·
    7 0x57714d ponto–unidade · 8 0x5771e4 unidades do jogador · 9 0x577300 alvo do ataque · 0xa 0x577359 diplomacia ·
    0xc 0x5773aa / 0x11 0x5775b1 tem o item · 0xe 0x577406 saco na célula · 0xf 0x57745b a mais perto do jogador ·
    0x10 0x577527 item até o ponto · 0x12 0x577600 VIP · 0x14 0x57765c estruturas do jogador · 0x15 0x5776d7 vida da estrutura ·
    0x16 0x5776fd Teleportation · 0x17 0x57777b / 0x18 0x5777a4 ScenarioGetVar · 0x1b 0x5778ad centrada na célula

Cada missão sai do começo (join_episode.start, como script_pairs.py) e roda `--ticks` tiques com a sonda de fnprobe.py nos
despachados; o próprio script da missão chama os tipos que usa (1 vez a cada 16 tiques). No tique `--synth-at` a sonda chama os
handlers com registros de valor montados no heap do oráculo (+0 índice 990, +4 tipo, +8.. parâmetros, +0x5c unidade, +0x64 jogador,
+0x68 a 2.ª unidade/jogador, +0x6c item, +0x70 estrutura) para cobrir o que o script não varia: o tipo 9 com a tarefa 5 posta (e
desfeita) em +0x1c4, os itens que cada unidade tem e um que não tem, as células das unidades e vizinhas (saco, centrada), todos os
pares de jogadores, o VIP vivo/morto e o Teleportation (por último: move a unidade).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/value_pairs.py [--missions 21,31,40,42,77,92,102,103] [--ticks 160]

Saída: refs/oracle/pairs/m<missão>_values/<addr>.jsonl (formato de fnprobe.py). Testado por game/src/sim/test/exe_script.ts.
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

H = {1: 0x576FC8, 2: 0x577030, 3: 0x5770D1, 4: 0x5771A8, 5: 0x576FEF, 6: 0x577268, 7: 0x57714D, 8: 0x5771E4, 9: 0x577300,
     0xA: 0x577359, 0xC: 0x5773AA, 0xE: 0x577406, 0xF: 0x57745B, 0x10: 0x577527, 0x11: 0x5775B1, 0x12: 0x577600, 0x14: 0x57765C,
     0x15: 0x5776D7, 0x16: 0x5776FD, 0x17: 0x57777B, 0x18: 0x5777A4, 0x1B: 0x5778AD}
FNS = ["0x%x" % a for a in H.values()]
WORLD_PTR = 0x66832C
SLOT = 990                                  # índice livre no vetor +0xc784 (999 posições; a 999 é o ciclo +0xd720)


def mapobj_cell(o, u: int) -> tuple[int, int]:
    m = o.u32(u + 0x10)
    b = o.read(m, 2)
    return b[0], b[1]


def pack_ids(o, u: int) -> list[int]:
    p = o.u32(u + 0x7C)
    out = []
    if not p:
        return out
    n = o.u32(p + 4)
    while n and len(out) < 64:
        it = o.u32(n + 8)
        if it:
            out.append(struct.unpack("<H", o.read(it + 0x40, 2))[0])
        n = o.u32(n)
    return out


def rec(o, kind: int, params=(), unit=0, group=0, player=0, second=0, item=0, struct_=0) -> int:
    r = o.heap_alloc(0x80)
    o.write(r, bytes(0x80))
    o.write(r, struct.pack("<II", SLOT, kind))
    for k, v in enumerate(params):
        o.set_u32(r + 8 + 4 * k, v)
    o.set_u32(r + 0x5C, unit)
    o.set_u32(r + 0x60, group)
    o.set_u32(r + 0x64, player)
    o.set_u32(r + 0x68, second)
    o.set_u32(r + 0x6C, item & 0xFFFF)
    o.set_u32(r + 0x70, struct_)
    return r


def synth(o, pr: F.Probe) -> int:
    this = o.u32(WORLD_PTR)
    us = R.unit_list(o)
    players = sorted({o.u32(u + 0x14) for u in us if o.u32(u + 0x14)})
    n = 0

    def go(kind: int, **kw) -> None:
        nonlocal n
        call(o, pr, H[kind], this, [rec(o, kind, **kw)])
        n += 1
    groups = sorted({o.u32(u + 0x70) for u in us if o.u32(u + 0x70)})
    for g in groups:
        go(1, group=g)
    for p in players:
        go(8, player=p)
        go(0xF, player=p, params=(40, 40))
        go(0x14, player=p)
        for q in players:
            go(0xA, player=p, second=q)
    for i, u in enumerate(us[:40]):
        x, y = mapobj_cell(o, u)
        go(0x12, unit=u)
        go(9, unit=u)
        ai = o.u32(u + 0x1C4)
        if ai:                                                       # tarefa 5 com um alvo (outra unidade), desfeita depois
            saved = o.read(ai + 8, 8)
            o.write(ai + 8, b"\x05")
            o.set_u32(ai + 0xC, us[(i + 1) % len(us)])
            go(9, unit=u)
            o.write(ai + 8, saved)
        go(2, unit=u, params=(x - 1, y - 1, x + 1, y + 1))
        go(2, unit=u, params=(x + 1, y + 1, x - 1, y - 1))             # cantos trocados: o exe não os troca
        go(3, unit=u, params=(x + 2, y, 1))
        go(3, unit=u, params=(x + 2, y, 2))
        go(4, unit=u, params=(6,))
        go(4, unit=u, params=(3,))
        go(6, unit=u, second=us[(i + 3) % len(us)])
        act = o.read(u + 0x54, 4)                                    # morta (ação 0x10), desfeito depois: VIP, viva, distância
        o.set_u32(u + 0x54, 0x10)
        go(0x12, unit=u)
        go(5, unit=u)
        go(6, unit=u, second=us[(i + 3) % len(us)])
        go(6, unit=us[(i + 3) % len(us)], second=u)
        go(7, unit=u, params=(x + 5, y + 1))
        o.write(u + 0x54, act)
        ids = pack_ids(o, u)
        for it in ids[:3] + [0x0E18 + 77]:
            go(0x11, unit=u, item=it)
            go(0xC, unit=u, item=it)
            go(0x10, unit=u, item=it, params=(x + 3, y - 2))
        for dx, dy in ((0, 0), (1, 0), (0, 1)):
            go(0xE, params=(x + dx, y + dy))
            go(0x1B, unit=u, params=(0, x + dx, y + dy))
    for i, u in enumerate(us[:6]):                                   # por último: move a unidade (e uma célula vazia)
        x, y = mapobj_cell(o, u)
        go(0x16, params=(x, y, (x + 2 + i) & 0xFF, y))
        go(0x16, params=(1, 1, 5, 5))
    return n


def run(mis: int, ticks: int, synth_at: int) -> dict[int, list[dict]]:
    o, _ = J.start(mis)
    pr = F.Probe(o, F.parse_fns(FNS, None))
    o.uc.ctl_flush_tb()                      # os ganchos de memória só valem nos blocos traduzidos depois deles (join_pairs.py)
    for t in range(1, ticks + 1):
        pr.before_tick(t)
        o.tick()
        if t == synth_at:
            print("  m%d: %d chamadas sintéticas no tique %d" % (mis, synth(o, pr), t), flush=True)
    return pr.out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--missions", default="21,31,40,42,77,92,102,103")
    ap.add_argument("--ticks", type=int, default=160)
    ap.add_argument("--synth-at", type=int, default=100)
    a = ap.parse_args()
    for mis in (int(m) for m in a.missions.split(",")):
        out = run(mis, a.ticks, a.synth_at)
        d = os.path.join(F.PAIRS, "m%d_values" % mis)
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
