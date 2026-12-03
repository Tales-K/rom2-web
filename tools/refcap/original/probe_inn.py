"""Frequentadores da taverna no ORIGINAL: npc -> sprite de retrato (frente MERCS, 19/10).

    python -X utf8 probe_inn.py [--only kaarg_30i,druids_60i,druids_60m] [--no-derive]

1. Deriva (só arquivos) estados com as variáveis de mercenários que o Scenario.dll gravaria (kaarg_30 / druids_60 derivados
   não as têm: por isso o original mostrava 3 frequentadores em Kaarg e 0 no acampamento — GAME_DIFFS #17):
     kaarg_30i   Kaarg, estágio 30, arqueira (vitória na 20) e espadachim (conversa npc22talk30) livres em Kaarg
     druids_60i  acampamento, estágio 60, druida (vitória na 50) livre no acampamento (+ 1 e 2 em Kaarg, 771 = 1)
     druids_60m  acampamento, estágio 60, mercenários 3..7 TODOS no acampamento (sintético: retratos de 4..7)
     kaarg_50d   Kaarg, estágio 50: Dina (npc23talk49), npc 2 (merc e oferta 51), 2019; mercenários 1, 2, 6
     plagat_start  (biblioteca, sem derivar)
     kaarg_30 / druids_60  RE-DERIVA os saves da biblioteca com as vars de mercenário (correção do GAME_DIFFS #17)
2. Abre cada estado, entra na taverna e lê da memória as unidades do cliente (vtable 0x5cd5d0): id (+0x1dc = npc), tipo (+0x24 =
   N de inn\\Unit%d, exe 0x49987b/0x4999b7), flags (+0x1b8: bit 0 = herói/grupo -> inn\\HeroFighter|HeroMage, bit 1 = mago).
3. Clica cada cartão (frequentadores 392+48k, 592) e grava a tela: refs/original/innprobe_<estado>_<k>.png e a tela inicial
   refs/original/inn_<estado>.png; resumo em scratch/innprobe.json.
Nada fica rodando: o Game encerra o processo no fim (finally) e a trava scratch/refcap.lock é liberada.
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import capture  # noqa: E402
import flows  # noqa: E402
import states  # noqa: E402
from launch import display_mode, list_game_pids  # noqa: E402
from memory import KNOWN, Proc  # noqa: E402
from run_steps import acquire, open_session, release  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(ROOT, "refs", "original")

KAARG_LOCS = [(2, 2, 370, 305), (30, 1, 331, 395), (31, 1, 443, 225)]
DRUID_LOCS = [(3, 2, 194, 225), (2, 2, 370, 305), (60, 1, 511, 301), (70, 1, 86, 193)]
DONE_10_20 = {906: 1, 916: 1}
DONE_10_50 = {906: 1, 916: 1, 926: 1, 936: 1, 946: 1}


def merc(n, state, town):
    """vars do mercenário n (índice n-1): [532+i] estado, [552+i] cidade."""
    return {532 + n - 1: state, 552 + n - 1: town}


DERIVED = {
    "kaarg_30i": ("plagat_start", 30, KAARG_LOCS, {**DONE_10_20, **merc(1, 1, 2), **merc(2, 1, 2)},
                  "Kaarg, estágio 30, arqueira e espadachim livres em Kaarg (vars de mercenário que o DLL grava)", "kaarg"),
    "druids_60i": ("plagat_start", 60, DRUID_LOCS, {**DONE_10_50, 771: 1, **merc(1, 1, 2), **merc(2, 1, 2), **merc(3, 1, 3)},
                   "Acampamento druida, estágio 60, druida livre no acampamento (1 e 2 em Kaarg)", "druids"),
    "druids_60m": ("plagat_start", 60, DRUID_LOCS, {**DONE_10_50, 771: 1, **{k: v for n in range(3, 8) for k, v in merc(n, 1, 3).items()}},
                   "Acampamento druida, estágio 60, mercenários 3..7 todos no acampamento (sintético)", "druids"),
    "kaarg_50d": ("plagat_start", 50, KAARG_LOCS, {**DONE_10_20, 926: 1, 936: 1, 773: 23, **merc(1, 1, 2), **merc(2, 1, 2), **merc(6, 1, 2)},
                  "Kaarg, estágio 50 (Dina conversa: npc23talk49), mercenários 1, 2 e 6 em Kaarg (6 sintético)", "kaarg"),
    "plagat_start": (None, 10, None, None, "estado da biblioteca (sem derivar)", "plagat"),
    # correção da BIBLIOTECA (GAME_DIFFS #17): kaarg_30/druids_60 passam a ter as vars de mercenário que o DLL grava ao vencer 20/50
    # (e a conversa npc22talk30 antes da 30); o resto (estágio, concluídas, locais) igual ao derivado de 18/10
    "kaarg_30": ("plagat_start", 30, KAARG_LOCS, {**DONE_10_20, **merc(1, 1, 2)},
                 "Kaarg, estágio 30: locais [Kaarg, missão 30, missão 31], 10 e 20 concluídas, arqueira livre em Kaarg "
                 "(vars 532/552 da vitória na 20; save derivado de plagat_start)", "kaarg"),
    "druids_60": ("plagat_start", 60, DRUID_LOCS, {**DONE_10_50, 771: 1, **merc(1, 1, 2), **merc(2, 1, 2), **merc(3, 1, 3)},
                  "Acampamento druida, estágio 60: locais [druidas, Kaarg, missão 60, missão 70], 10..50 concluídas, mercenários "
                  "1/2 em Kaarg e 3 no acampamento, 771 = 1 (derivado)", "druids"),
}


def derive(name):
    base, stage, locs, vs, desc, _ = DERIVED[name]
    if base is None:
        return
    states.derive_save(base, name, desc, stage, [list(x) for x in locs], cur=0, set_vars={str(k): v for k, v in vs.items()})


def inn_units(p: Proc):
    """Unidades do cliente com id de NPC (+0x1dc), tipo (+0x24), flags (+0x1b8)."""
    out = []
    vt = KNOWN["exe.client_unit_vtable"]
    for base, data in p.snapshot():
        import numpy as np
        a = np.frombuffer(data[: len(data) // 4 * 4], dtype="<u4")
        for i in np.nonzero(a == vt)[0]:
            o = base + 4 * int(i)
            if 0x5EE000 <= o < 0x6D0000:
                continue
            try:
                b = p.read(o, 0x1e0)
            except OSError:
                continue
            out.append({"addr": hex(o), "npc": struct.unpack_from("<H", b, 0x1dc)[0], "type": struct.unpack_from("<i", b, 0x24)[0],
                        "f28": struct.unpack_from("<i", b, 0x28)[0], "flags": hex(struct.unpack_from("<I", b, 0x1b8)[0])})
    return out


def run(name, res):
    town = DERIVED[name][5]
    g, inp, closer = open_session(name, 240)
    try:
        p = Proc.attach(g.proc.pid)
        inp.click(*flows.TOWN_SPOTS[town]["inn"])
        g.wait(2.5)
        flows.close_tip(g, inp)
        inp.move(*flows.MOUSE_AWAY)
        g.wait(0.8)
        capture.grab(g).save(os.path.join(OUT, f"inn_{name}.png"))
        units = inn_units(p)
        info = {"stage": p.var(768), "vars": {k: p.var(k) for k in list(range(512, 519)) + list(range(532, 539)) + list(range(552, 559))},
                "units": units, "cards": []}
        for k in range(8):
            x, y = 392 + 48 * k, 592
            inp.click(x, y)
            g.wait(0.6)
            inp.move(*flows.MOUSE_AWAY)
            g.wait(0.2)
            fn = f"innprobe_{name}_{k}.png"
            capture.grab(g).save(os.path.join(OUT, fn))
            info["cards"].append(fn)
        res[name] = info
        print(name, json.dumps({k: v for k, v in info.items() if k != "cards"}, ensure_ascii=False)[:3000], flush=True)
    finally:
        closer()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--no-derive", action="store_true")
    a = ap.parse_args()
    names = [n for n in DERIVED if not a.only or n in a.only.split(",")]
    if not a.no_derive:
        for n in names:
            derive(n)
    if not acquire():
        print("[trava] nao consegui a trava")
        sys.exit(3)
    m0 = display_mode()
    res = {}
    try:
        for n in names:
            try:
                run(n, res)
            except Exception as e:  # noqa: BLE001
                import traceback
                traceback.print_exc()
                res[n] = {"error": str(e)}
    finally:
        release()
        json.dump(res, open(os.path.join(ROOT, "scratch", "innprobe.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
        print("allods2 restantes:", list_game_pids(), "modo:", display_mode(), "(antes", m0, ")")


if __name__ == "__main__":
    main()
