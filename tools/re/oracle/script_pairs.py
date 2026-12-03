"""Pares do oráculo das funções do script que leem ou escrevem os efeitos de magia (item 8 da F2; porta em game/src/sim/exe/script.ts):
0x5777d3 "Spell on Tile", 0x577857 "Spell on Unit", 0x578696 "Tile Spell Duration", 0x57871f "Unit Spell Duration".

Cada missão sai do começo (join_episode.start: servidor da campanha, Server_StartMap e o pacote 4) e roda `--ticks` tiques com a sonda
de fnprobe.py nas 4 funções (sem `--verify`: as missões desde a carga não têm imagem; ver join_pairs.py); o próprio script da missão
as chama (m71 e m95: Tile Spell Duration; m93..m95: Spell on Tile; m96: Spell on Unit). Unit Spell Duration só aparece no m96, num
gatilho que nunca dispara (o "Spell duration set" espera v73 == 2 e o único incremento de v73 está num gatilho desligado com condição
v73 < 0): no m96, no tique `--synth-at`, a sonda chama 0x57871f com registros de ação montados no heap do oráculo (+8 magia, +0xc
duração, +0x5c unidade), nas estátuas 20..22 (o +4 da unidade = 0x6000 + id do .alm).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/script_pairs.py [--missions 71,93,94,95,96] [--ticks 200]

Saída: refs/oracle/pairs/m<missão>_script/<addr>.jsonl (formato de fnprobe.py). Testado por game/src/sim/test/exe_spells.ts.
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

FNS = ["0x5777d3", "0x577857", "0x578696", "0x57871f"]
UNIT_SPELL_DURATION = 0x57871F
# (estátua, magia, duração): a ação do m96 (Stone Curse 18 → 32768) e as variantes: sem o efeito, outro efeito, a 3.ª estátua
SYNTH = [(20, 18, 0x8000), (21, 18, 0x8000), (21, 27, 5), (22, 18, 7), (20, 18, 0x1234)]


def unit_by_id(o, uid: int) -> int:
    for a in R.unit_list(o):
        if o.u32(a + 4) & 0xFFFF == 0x6000 + uid:
            return a
    raise SystemExit("unidade %d não achada" % uid)


def run(mis: int, ticks: int, synth_at: int) -> dict[int, list[dict]]:
    o, _ = J.start(mis)
    pr = F.Probe(o, F.parse_fns(FNS, None))
    o.uc.ctl_flush_tb()                      # os ganchos de memória só valem nos blocos traduzidos depois deles (join_pairs.py)
    for t in range(1, ticks + 1):
        pr.before_tick(t)
        o.tick()
        if mis == 96 and t == synth_at:
            for uid, spell, dur in SYNTH:
                rec = o.heap_alloc(0x60)
                o.write(rec, bytes(0x60))
                o.write(rec + 8, struct.pack("<II", spell, dur))
                o.set_u32(rec + 0x5C, unit_by_id(o, uid))
                call(o, pr, UNIT_SPELL_DURATION, 0, [rec])
    return pr.out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--missions", default="71,93,94,95,96")
    ap.add_argument("--ticks", type=int, default=200)
    ap.add_argument("--synth-at", type=int, default=20, help="tique das chamadas sintéticas de 0x57871f no m96")
    a = ap.parse_args()
    for mis in (int(m) for m in a.missions.split(",")):
        out = run(mis, a.ticks, a.synth_at)
        d = os.path.join(F.PAIRS, "m%d_script" % mis)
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
        print(mis, {"0x%x" % fn: len(r) for fn, r in out.items()})


if __name__ == "__main__":
    main()
