"""Pares SINTÉTICOS do pegar o saco da célula do cliente (item 12 da F2, parte C): o clique 0x419d8e (pacote 0x21, `case` 0xf de
0x4f515d: 0x553a87 o saco da célula; com ele, mochila+0x1c = o +0xe do pacote e 0x56da98) e as tarefas do servidor (classe 2: 0x56c8da no
despachante 0x569321; IA+8 = 7: 0x56ea24 no despachante de ações 0x56dca2) têm exec 0 no corpus; idem a tecla P (0x419f2a, pacote 0x13 → 0x56dafe: a classe 0x1a 0x56a909 e a tarefa 0xc 0x56eb2d).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena (SCENE:
tique, ação, unidade, argumento) acontece:
  "items"   a unidade ganha N itens do gerador dos sacos aleatórios (0x524070(10, 500)) pela Pack_AddItem 0x529ac2 (como synth_pickup.py)
  "dropall" a ação "Drop all" do script (0x578330): a mochila num saco na célula da unidade; a célula fica guardada com o nome N
  "gold"    Sack_Add 0x52ab07 (N de ouro) na célula da unidade; a célula fica guardada com o nome "g<uid>"
  "move"    a ordem de andar do cliente (pacote 0x16) para a célula da unidade deslocada de (dx, dy)
  "pickall" o pacote 0x13 do cliente (a tecla P)
  "pick"    o pacote 0x21 do cliente (Oracle.command "pick") na célula guardada com o nome dado, +0xe = o índice de inserção
O jogo segue `--ticks` tiques com a sonda. Saída: refs/oracle/pairs/synth_m10_pickcell/<addr>.jsonl. `--verify N` refaz N chamadas de cada
função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_pickcell.py [--ticks 520] [--verify 10]
"""
from __future__ import annotations

import json
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import resume as R  # noqa: E402
from vclock import CMD  # noqa: E402
from synth_pickup import act as pickup_act  # noqa: E402
from synth_spells import ALLY, EP, MAGE, units  # noqa: E402

OUT = "synth_m10_pickcell"
T0 = 200
CELL_SACK, PICK_CELL, CLASS2, TASK7 = 0x553A87, 0x56DA98, 0x56C8DA, 0x56EA24
PICK_ALL, TASK1A, TASKC = 0x56DAFE, 0x56A909, 0x56EB2D
FNS = [CELL_SACK, PICK_CELL, CLASS2, TASK7, PICK_ALL, TASK1A, TASKC]
CMD["pickall"] = 0x13                                            # a tecla P do cliente (0x419f2a)
# (tique, ação, unidade, argumento)
SCENE = [
    (1, "items", MAGE, 2), (1, "dropall", MAGE, "a"),            # saco do herói com 2 itens na célula dele
    (2, "gold", ALLY, 70),                                       # saco só de ouro na célula do aliado (o aliado não é do remetente:
    (3, "move", MAGE, (3, 1)),                                   #   o pacote 0x21 dele não acha a unidade em 0x4f3a19)
    (40, "pick", MAGE, ("a", 0)),                                # o herói volta e pega (inserção no começo da mochila)
    (41, "pick", ALLY, ("g%d" % ALLY, 0x7FFF)),
    (110, "items", MAGE, 1), (110, "dropall", MAGE, "b"),        # saco na célula do herói, que fica em cima
    (111, "pick", MAGE, ("b", 1)),                               # já na célula: IA+8 = 7 direto
    (130, "pick", MAGE, ("a", 0x7FFF)),
    (200, "pick", MAGE, ("gMAGE", 3)),                           # célula sem saco: só o log
    # a tecla P (0x419f2a: pacote 0x13 → 0x56dafe, classe 0x1a: 0x56a909 escolhe o saco, tarefa 0xc 0x56eb2d anda e pega)
    (215, "items", MAGE, 1), (215, "dropall", MAGE, "c"), (216, "move", MAGE, (2, 2)),
    (250, "items", MAGE, 2), (250, "dropall", MAGE, "d"), (251, "move", MAGE, (-1, 3)),
    (300, "pickall", MAGE, 0),
    (420, "pickall", MAGE, 0),                                   # sem sacos à vista: Stand ground
    (430, "move", MAGE, (-2, 0)), (431, "pick", MAGE, ("g%d" % ALLY, 2)),   # o saco de ouro do aliado, longe
]


def cell(o, u: int) -> tuple[int, int]:
    m = o.u32(u + 0x10)
    return o.read(m, 1)[0], o.read(m + 1, 1)[0]


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "520")), int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    cells: dict[str, tuple[int, int]] = {"gMAGE": (0, 0)}
    for k in range(1, ticks + 1):
        us = units(o)
        for t, kind, uid, arg in SCENE:
            if t != k or uid not in us:
                continue
            u = us[uid]
            if kind == "items":
                pickup_act(o, pr, "items", u, arg)
            elif kind == "dropall":
                pickup_act(o, pr, "dropall", u, 0)
                cells[arg] = cell(o, u)
            elif kind == "gold":
                pickup_act(o, pr, "gold", u, arg)
                cells["g%d" % uid] = cell(o, u)
            elif kind == "move":
                x, y = cell(o, u)
                o.command("move", [uid], x=x + arg[0], y=y + arg[1])
            elif kind == "pickall":
                o.command("pickall", [uid])
            elif kind == "pick":
                x, y = cells[arg[0]] if arg[0] != "gMAGE" else cell(o, us[MAGE])
                o.command("pick", [uid], x=x, y=y, target=arg[1])
            print("t%d %s %d: célula %s, +0x50 %d, IA+8 %d, ação %d, mochila+0x1c %#x" % (
                k, kind, uid, cell(o, u), o.u32(u + 0x50), o.read(o.u32(u + 0x1C4) + 8, 1)[0], o.u32(u + 0x54),
                o.u32(o.u32(u + 0x7C) + 0x1C)), flush=True)
        if MAGE in us and k % 5 == 0:
            u = us[MAGE]
            print("  t%d herói: célula %s, +0x50 %d, IA+8 %d, IA+9 %d, ação %d" % (k, cell(o, u), o.u32(u + 0x50), o.read(o.u32(u + 0x1C4) + 8, 1)[0],
                  o.read(o.u32(u + 0x1C4) + 9, 1)[0], o.u32(u + 0x54)), flush=True)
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
