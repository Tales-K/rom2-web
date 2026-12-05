"""Episódio SINTÉTICO da cena da F3.3 (visual das magias; notes/visual-magias.md, tools/refcap/spellvis/scene.json) no Oráculo.

A imagem m10_mage_s102_t0 (estado m10_mage, t16 21) com a semente 7 ([tiddata+0x14]), as magias de 1 a 29 que faltam no livro do herói
(+0x140: 0x401880(0x14) + 0x51906D(obj, id) + 0x51C29E(livro, id, obj); só as que faltam: dar de novo uma que ele tem deixa a +0x64
velha) e as habilidades das 5 esferas = 100 (+0xa8 + 2i). O roteiro é o da cena: andar até (23, 42) no tique 0, parar (Stand ground,
mensagem 0x18) no 150 e lançar SPELL na cobra 24597 no 160. Grava ep.json e base.json.gz (refs/golden/episodes/<id>) e o estado por
tique (dump_ticks.dump: refs/oracle/ticks/<id>.jsonl.gz) para o tick_compare (`--episode <id>`) e para o
tools/refcap/spellvis/orig_state.mts (o tique 0 como save de missão do jogo, `ours_spells.mjs --state`).

Achado da F3.3 (2026-12-05): com este episódio o ciclo do lançamento do sim é o do exe (tickcmp reancorado 100 % nos 260 tiques; na
corrida livre os projéteis nascem nos tiques 171/192/210/230/252, os mesmos, e a cobra morre no 179).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_spellvis.py [--episode m10_spellvis_s7] [--spell 1] [--ticks 260]
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_ticks as D  # noqa: E402
import original_episode as oe  # noqa: E402
import resume as R  # noqa: E402
from export_state import map_wh, read_state  # noqa: E402

SEED = 7
TARGET = 24597          # a cobra da cena (scene.json `target`)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--episode", default="m10_spellvis_s7")
    ap.add_argument("--spell", type=int, default=1)
    ap.add_argument("--ticks", type=int, default=260)
    a = ap.parse_args()
    o = R.Oracle(os.path.join(R.IMAGES, "m10_mage_s102_t0"))
    o.set_u32(o.meta["tiddata"] + 0x14, SEED)
    us = {o.u32(u + 4): u for u in R.unit_list(o, corpses=False)}
    hero = us[1]
    book = o.u32(hero + 0x140)
    have = {o.read(o.u32(o.u32(book + 8) + 4 * k) + 8, 1)[0] for k in range(o.u32(book + 0xC)) if o.u32(o.u32(book + 8) + 4 * k)}
    print("no livro:", sorted(have))
    for sid in [s for s in range(1, 30) if s not in have]:
        ob = o.call(0x401880, 0, [0x14])
        o.call(0x51906D, ob, [sid])
        o.call(0x51C29E, book, [sid, ob])
    for sph in range(1, 6):
        o.write(hero + 0xA8 + 2 * sph, struct.pack("<h", 100))
    srv = R.EmuServer(o.proc)
    rd = oe.Reader(srv)
    srv.units = R.unit_list(o)
    base = read_state(o.proc, srv, rd, 10, map_wh(10))
    base.update({"step": 0, "state": "m10_mage", "seed": SEED})
    script = [{"t": 0, "do": "move", "unit": "hero", "x": 23, "y": 42}, {"t": 150, "do": "stop", "unit": "hero"},
              {"t": 160, "do": "cast", "unit": "hero", "spell": a.spell, "target": TARGET}]
    ep = {"id": a.episode, "state": "m10_mage", "mission": 10, "seed": SEED, "ticks": a.ticks, "hero": 1, "t16_0": 21, "stalls": 0,
          "script": script}
    d = os.path.join(R.GOLD, a.episode)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "ep.json"), "w", encoding="utf-8") as fh:
        json.dump(ep, fh)
    with gzip.open(os.path.join(d, "base.json.gz"), "wt", encoding="utf-8") as fh:
        json.dump(base, fh)
    # o despejo roda a partir desta imagem já preparada (load_episode refaria a imagem do zero)
    R.load_episode = lambda eid: (o, ep)
    print(json.dumps(D.dump(a.episode, 1, a.ticks), ensure_ascii=False))


if __name__ == "__main__":
    main()
