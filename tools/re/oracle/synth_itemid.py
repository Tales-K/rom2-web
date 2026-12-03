"""Pares SINTÉTICOS do item pelo id (item 9 da F2, etapa 4): 0x4fbf01 (thiscall; id) → 0x4fbf99 (slot, shape, material, classe) → os
construtores. O corpus não os executa (a carga dos sacos do mapa 0x564072 e o script 0x57800b não rodam nos episódios gravados).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e a cena chama o 0x4fbf01 com cada
id do game/public/data/items.json (o id do items.json é o +0x40 do exe) e com dois ids sem fábrica (slot 0 e 0xf), um tique a cada
`--per` chamadas. Os itens ficam vivos (o chamador do jogo os põe num saco ou na mochila). Saída:
refs/oracle/pairs/synth_m10_itemid/<addr>.jsonl. `--verify N` refaz N chamadas de cada função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_itemid.py [--per 64] [--verify 10]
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
from synth_spells import EP, call  # noqa: E402

OUT = "synth_m10_itemid"
T0 = 200
BY_ID = 0x4FBF01
FNS = [BY_ID, 0x4FBF99]
ITEMS = os.path.join(HERE, "..", "..", "..", "game", "public", "data", "items.json")


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    per, nver = int(opt("--per", "64")), int(opt("--verify", "0"))
    with open(ITEMS, encoding="utf-8") as fh:
        ids = sorted(int(k) for k in json.load(fh))
    ids += [0x0000, 0x0F00]
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    k = 0
    for i in range(0, len(ids), per):
        for x in ids[i:i + per]:
            call(o, pr, BY_ID, 0, [x])
        k += 1
        pr.before_tick(T0 + k)
        o.tick()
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
    print(json.dumps({"out": OUT, "ids": len(ids), "per_fn": stats, "s": round(time.perf_counter() - t_start, 1)}), flush=True)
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
