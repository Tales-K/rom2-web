"""Pares SINTÉTICOS dos comandos de grupo do cliente e do script sem par no corpus (item 12 da F2): AI_GroupCmd_Guard 0x5709d9 (o botão
3 do cliente, 0x418a02 → 0x418e51: pacote 0x17, `case` 5 de 0x4f515d, raio 0; o comando 1 "Guard" do script com o raio), AI_GuardLoad
0x570aba, o recuo 0x570c31 (o botão 8: 0x419e72, pacote 0x14, `case` 2 → 0x56da4f por membro: tarefa 0x16), a patrulha 0x570d26 (o
clique 0x4190be, pacote 0x1d, `case` 0xb; o comando 14 do script) e o vagar 0x5708ff (o comando 17 do script), com os tratadores por
unidade 0x56d4ba, 0x56da4f, 0x56d6b7 e 0x57026e.

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena
(SCENE: tique, ação, unidade, argumento) acontece, com o objeto da IA [0x66832c] como `this` e o grupo +0x70 da unidade:
  "guard" 0x5709d9(grupo, raio);  "gload" 0x570aba(grupo, raio);  "retreat" 0x570c31(grupo);  "patrol" 0x570d26(grupo, x, y);
  "roam" 0x5708ff(grupo);  "move" a unidade anda para (x, y) pela ordem do cliente (o Oracle.command "move")
O jogo segue `--ticks` tiques com a sonda. Saída: refs/oracle/pairs/synth_m10_groupcmds/<addr>.jsonl. `--verify N` refaz N chamadas de
cada função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_groupcmds.py [--ticks 400] [--verify 10]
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
from synth_spells import ALLY, EP, MAGE, MONSTER, MONSTER2, call, units  # noqa: E402

OUT = "synth_m10_groupcmds"
T0 = 200
AI_PTR = 0x66832C
GUARD, GLOAD, RETREAT, PATROL, ROAM = 0x5709D9, 0x570ABA, 0x570C31, 0x570D26, 0x5708FF
FNS = [GUARD, GLOAD, RETREAT, PATROL, ROAM, 0x56D4BA, 0x56DA4F, 0x56D6B7, 0x57026E]
# (tique, ação, unidade, argumento)
SCENE = [
    (1, "guard", MAGE, 0),                 # o botão Guard: raio 0 → MinimalGuardRange
    (2, "move", MAGE, (14, 42)),
    (4, "guard", MAGE, 0),                 # a meio passo: o posto é a próxima célula (andar+6)
    (6, "move", MAGE, (16, 40)),
    (9, "guard", MAGE, 12),                # o Guard do script com raio
    (12, "retreat", MAGE, 0),
    (20, "guard", ALLY, 3),                # raio abaixo da geometria: fica o da geometria
    (22, "gload", ALLY, 0),
    (24, "gload", ALLY, 30),
    (26, "retreat", ALLY, 0),
    (30, "patrol", MAGE, (20, 40)),
    (32, "patrol", ALLY, (60, 30)),
    (40, "roam", MONSTER, 0),
    (42, "guard", MONSTER, 0),
    (44, "gload", MONSTER2, 0),
    (46, "retreat", MONSTER, 0),
    (50, "patrol", MONSTER2, (60, 60)),
    (60, "move", MAGE, (25, 40)),          # o herói vai aos monstros de (27, 38..42)
    (300, "retreat", MAGE, 0),             # recuar com inimigos perto: a tarefa 0x16 foge (AI_FleeAction no despachante)
    (340, "guard", MAGE, 0),
    (360, "roam", MAGE, 0),
    (380, "patrol", MAGE, (10, 46)),
]


def act(o, pr: F.Probe, us: dict, kind: str, uid: int, arg) -> None:
    u, ai = us[uid], o.u32(AI_PTR)
    g = o.u32(u + 0x70)
    if kind == "guard":
        call(o, pr, GUARD, ai, [g, arg])
    elif kind == "gload":
        call(o, pr, GLOAD, ai, [g, arg])
    elif kind == "retreat":
        call(o, pr, RETREAT, ai, [g])
    elif kind == "patrol":
        call(o, pr, PATROL, ai, [g, arg[0], arg[1]])
    elif kind == "roam":
        call(o, pr, ROAM, ai, [g])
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
    ticks, nver = int(opt("--ticks", "400")), int(opt("--verify", "0"))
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
                mo = o.u32(u + 0x10)
                g = o.u32(o.u32(u + 0x70) + 0x3C)
                print("t%d %s %d (%d,%d): tarefa +0x50 %d, IA+0 %#x, grupo +0x20 %d +0x2d %d +0x38 %d" % (k, kind, uid, o.read(mo, 1)[0], o.read(mo + 1, 1)[0],
                      o.u32(u + 0x50), o.read(o.u32(u + 0x1C4), 2)[0] | o.read(o.u32(u + 0x1C4) + 1, 1)[0] << 8, o.read(g + 0x20, 1)[0],
                      o.read(g + 0x2D, 1)[0], o.read(g + 0x38, 1)[0]), flush=True)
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
