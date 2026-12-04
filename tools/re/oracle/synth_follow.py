"""Pares SINTÉTICOS do seguir e do parado (item 11 da F2): o corpus não executa a tarefa 0x11 (0x569857) nem a 0x1a (0x56a909), nem
os que as põem: o comando 15 "Follow" do script (AI_GroupCommandDispatch 0x577cee, case 0xe → 0x570cd5 → 0x56d638 em cada membro),
a tecla P do cliente (0x419f2a, pacote 0x13 → Server_PacketDispatcher 0x4f515d → 0x56dafe: a tarefa 0x1a cata os sacos à vista) e a
tecla L (0x419ffd, pacote 0x12 → 0x570bde → 0x56d572: a tarefa 0x17, parado no posto).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena
(SCENE: tique, ação, unidade, argumento, alcance) acontece, com o objeto da IA [0x66832c] como `this`:
  "follow"  0x570cd5(grupo +0x70 da unidade, o líder, alcance): o grupo segue o líder (líder = a própria unidade: Stand ground)
  "pickup"  0x56dafe(unidade): a tarefa 0x1a ("pickup0": antes, 0x570e83 no grupo — o comando 0, como o regrupamento do pacote 0x13)
  "stand"   0x570bde(grupo +0x70 da unidade): a tarefa 0x17 em cada membro
  "gold"    Sack_Add 0x52ab07 (contentor [[0x6044c4]+0x7c]+8; o objeto de mapa da unidade, sem mochila, N de ouro, 0): um saco na célula
  "move"    a unidade anda para (x, y) pela ordem do cliente (o Oracle.command "move"): o líder se afasta
  "anchor"  guarda a célula da unidade; "rel" anda para âncora + (dx, dy) — dois sacos no mesmo anel em volta de quem recebe o P
O jogo segue `--ticks` tiques com a sonda. Saída: refs/oracle/pairs/synth_m10_follow/<addr>.jsonl. `--verify N` refaz N chamadas de
cada função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_follow.py [--ticks 640] [--verify 10]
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

OUT = "synth_m10_follow"
T0 = 200
AI_PTR = 0x66832C
GROUP_FOLLOW, UNIT_FOLLOW, TASK_FOLLOW, UNIT_PICKUP, TASK_PICKUP = 0x570CD5, 0x56D638, 0x569857, 0x56DAFE, 0x56A909
GROUP_STAND, UNIT_STAND, SACK_ADD = 0x570BDE, 0x56D572, 0x52AB07
FNS = [GROUP_FOLLOW, UNIT_FOLLOW, TASK_FOLLOW, UNIT_PICKUP, TASK_PICKUP, 0x559EED, 0x55A10B, GROUP_STAND, UNIT_STAND]
# (tique, ação, unidade, argumento, alcance)
SCENE = [
    (1, "follow", ALLY, MAGE, 0),          # o aliado segue o herói (alcance 0 → 3)
    (2, "move", MAGE, (40, 30), 0),        # o herói se afasta: o aliado vai atrás
    (40, "move", MAGE, (30, 40), 0),
    (80, "follow", ALLY, MAGE, 6),         # alcance 6
    (82, "move", MAGE, (45, 45), 0),
    (120, "follow", ALLY, ALLY, 0),        # seguir a si mesmo: Stand ground
    (122, "pickup", ALLY, 0, 0),            # parado
    (124, "pickup", MAGE, 0, 0),
    (150, "follow", MONSTER, MONSTER2, 2),
    (152, "pickup", MONSTER2, 0, 0),
    (160, "move", ALLY, (35, 35), 0),
    (164, "pickup", ALLY, 0, 0),
    (170, "pickup", MONSTER, 0, 0),
    (180, "move", MONSTER2, (20, 20), 0),
    (183, "pickup", MONSTER2, 0, 0),
    (190, "follow", ALLY, MAGE, 1),
    (200, "gold", ALLY, 30, 0),            # um saco na célula do aliado e o P: o ramo da lista não vazia
    (201, "pickup", ALLY, 0, 0),
    (210, "stand", ALLY, 0, 0),            # L: parado no posto
    (212, "stand", MONSTER, 0, 0),
    (230, "move", MAGE, (38, 38), 0),
    (232, "stand", MAGE, 0, 0),
    (240, "anchor", MAGE, 0, 0),           # o herói (obedece ao "move" do cliente): sacos acima e abaixo, ele no meio
    (241, "rel", MAGE, (0, 1), 0),
    (300, "gold", MAGE, 11, 0),
    (301, "rel", MAGE, (0, -1), 0),
    (400, "gold", MAGE, 12, 0),
    (401, "rel", MAGE, (0, 0), 0),
    (580, "pickup0", MAGE, 0, 0),          # o P como o pacote 0x13 o deixa: o grupo com o comando 0 (0x570e83) e 0x56dafe
]
ANCHOR: dict[int, tuple[int, int]] = {}


def act(o, pr: F.Probe, us: dict, kind: str, uid: int, arg, rng: int) -> None:
    u, ai = us[uid], o.u32(AI_PTR)
    if kind == "follow":
        call(o, pr, GROUP_FOLLOW, ai, [o.u32(u + 0x70), us[arg], rng])
    elif kind == "pickup":
        call(o, pr, UNIT_PICKUP, ai, [u])
    elif kind == "pickup0":
        call(o, pr, 0x570E83, ai, [o.u32(u + 0x70)])
        call(o, pr, UNIT_PICKUP, ai, [u])
    elif kind == "stand":
        call(o, pr, GROUP_STAND, ai, [o.u32(u + 0x70)])
    elif kind == "gold":
        call(o, pr, SACK_ADD, o.u32(o.u32(o.u32(0x6044C4) + 0x7C) + 8), [o.u32(u + 0x10), 0, arg, 0])
    elif kind == "move":
        o.command("move", [uid], x=arg[0], y=arg[1])
    elif kind == "anchor":
        mo = o.u32(u + 0x10)
        ANCHOR[uid] = (o.read(mo, 1)[0], o.read(mo + 1, 1)[0])
    elif kind == "rel":
        ax, ay = ANCHOR[uid]
        o.command("move", [uid], x=ax + arg[0], y=ay + arg[1])


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "640")), int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    for k in range(1, ticks + 1):
        us = units(o)
        for t, kind, uid, arg, rng in SCENE:
            if t == k and uid in us and (kind != "follow" or arg in us):
                act(o, pr, us, kind, uid, arg, rng)
                u = us[uid]
                mo = o.u32(u + 0x10)
                print("t%d %s %d (%d,%d): tarefa +0x50 %d, IA+0x10 %#x, IA+0x70 %d" % (k, kind, uid, o.read(mo, 1)[0], o.read(mo + 1, 1)[0], o.u32(u + 0x50),
                      o.u32(o.u32(u + 0x1C4) + 0x10), o.read(o.u32(u + 0x1C4) + 0x70, 1)[0]), flush=True)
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
