"""F7: a névoa explorada volta ao carregar um save no ORIGINAL? (GAME_DIFFS: o .sav do 0x4ec732 é só do servidor.)

Cópia a2_diff (relógio virtual, oe.Session): carrega `--state` (padrão m10_start) pelo F3, anda o herói `--dx`,`--dy` células por
`--ticks` tiques, lê a névoa do cliente (mapa da vista +0x80, u16 por célula: 0x8000 explorada, 0x4000 vista agora; o mesmo
fog_rows do orig_spells), grava o jogo pelo menu Esc (Save Game; com o servidor andando tique a tique enquanto o arquivo não
aparece), copia o .sav para a biblioteca como `--name`, recarrega-o pelo F3 e lê a névoa de novo (logo depois da carga e alguns
tiques depois). Saída: refs/spellvis/fogsave.json (contagens e as linhas da névoa) e as telas fogsave_{antes,depois}.png.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/refcap/original/probe_fogsave.py [--state m10_start] [--dx 20 --dy 0]
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO, "tools", "refcap", "spellvis"))
import orig_spells as osp  # noqa: E402  (oe, orig_trace, a trava, Rig, fog_rows)
oe, orig_trace = osp.oe, osp.orig_trace
import capture  # noqa: E402
import flows  # noqa: E402
import states  # noqa: E402
from launch import GAME_DIR  # noqa: E402


def fog_counts(rows: list[str]) -> dict:
    c = {"explored": 0, "visible": 0, "visible_only": 0, "cells": 0}
    for r in rows:
        for ch in r:
            v = int(ch)
            c["cells"] += 1
            c["explored"] += v >= 2
            c["visible"] += v & 1
            c["visible_only"] += v == 1
    return c


def save_game(s, name: str, max_ticks: int = 200) -> str:
    """Esc → Save Game → nome → Enter (como states.save_state), andando o servidor até o .sav novo aparecer."""
    g, inp, vc = s.g, s.inp, s.vc
    before = {f: os.path.getmtime(os.path.join(GAME_DIR, f)) for f in os.listdir(GAME_DIR) if f.endswith(".sav")}
    inp.move(*flows.MOUSE_AWAY)
    inp.key("esc")
    g.wait(0.9)
    inp.click(507, 290)                                   # "Save Game" no menu Esc da missão
    g.wait(1.0)
    inp.type_text(name.replace("_", " "))
    inp.key("enter")
    for k in range(max_ticks):
        g.wait(0.1)
        after = {f: os.path.getmtime(os.path.join(GAME_DIR, f)) for f in os.listdir(GAME_DIR) if f.endswith(".sav")}
        new = [f for f in after if before.get(f) != after[f] and not f.startswith("game999")]
        if new:
            g.wait(0.5)
            return new[0]
        if k % 5 == 4:
            vc.step(1, alive=g.check_alive)
    raise RuntimeError("o jogo não gravou o save")


def fresh(a):
    """O save carregado num processo NOVO (pelo menu principal): a névoa explorada vem do arquivo, não da vista de antes."""
    res: dict = {"state": a.state, "fresh": True}
    orig_trace.acquire_lock("fogsave")
    try:
        with oe.Session(max_runtime=200) as s:
            rig = osp.Rig(s, {})
            s.load(a.state, a.seed)
            s.vc.time_on(oe.VTIME0)
            s.vc.wait_gate(3)
            res["rows_load0"] = osp.fog_rows(rig)
            res["load0"] = fog_counts(res["rows_load0"])
            capture.grab(s.g).save(os.path.join(a.out, "fogsave_fresh.png"))
            s.vc.step(8, alive=s.g.check_alive)
            s.vc.wait_gate(3)
            res["load8"] = fog_counts(osp.fog_rows(rig))
    finally:
        orig_trace.release_lock()
        with open(os.path.join(a.out, "fogsave_fresh.json"), "w", encoding="utf-8") as fh:
            json.dump(res, fh, indent=1)
        print({k: v for k, v in res.items() if not k.startswith("rows")}, flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", default="m10_start")
    ap.add_argument("--name", default="m10_fogsave")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--dx", type=int, default=20)
    ap.add_argument("--dy", type=int, default=0)
    ap.add_argument("--ticks", type=int, default=400)
    ap.add_argument("--out", default=os.path.join(REPO, "refs", "spellvis"))
    ap.add_argument("--fresh", action="store_true", help="só carrega --state do menu principal (processo novo) e lê a névoa")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.fresh:
        return fresh(a)
    res: dict = {"state": a.state, "name": a.name}
    orig_trace.acquire_lock("fogsave")
    try:
        with oe.Session(max_runtime=400) as s:
            rig = osp.Rig(s, {})
            s.load(a.state, a.seed)
            s.rd.rescan()
            vc = s.vc
            vc.time_on(oe.VTIME0)
            units = s.rd.units()
            hero = s.hero_id(units)
            h = next(u for u in units if u["id"] == hero)
            res["hero_start"] = [h["x"], h["y"]]
            res["load0"] = fog_counts(osp.fog_rows(rig))
            vc.command("move", [hero], x=int(h["x"]) + a.dx, y=int(h["y"]) + a.dy)
            vc.step(a.ticks, alive=s.g.check_alive)
            vc.wait_gate(3)
            h2 = next(u for u in s.rd.units() if u["id"] == hero)
            res["hero_moved"] = [h2["x"], h2["y"]]
            rows_before = osp.fog_rows(rig)
            res["before_save"] = fog_counts(rows_before)
            res["rows_before"] = rows_before
            capture.grab(s.g).save(os.path.join(a.out, "fogsave_antes.png"))
            f = save_game(s, a.name)
            res["saved_file"] = f
            res["after_save"] = fog_counts(osp.fog_rows(rig))
            shutil.copy2(os.path.join(GAME_DIR, f), os.path.join(states.SAVES, a.name + ".sav"))
            ix = states.index()
            ix[a.name] = {"file": a.name + ".sav", "desc": f"{a.state} com o herói andado {a.dx},{a.dy} em {a.ticks} tiques "
                          "(probe_fogsave.py: a névoa explorada depois de carregar)", "screen": "mission_hud", "base": a.state,
                          "date": time.strftime("%Y-%m-%d %H:%M:%S")}
            states._write_index(ix)
            s.load(a.name, a.seed)
            vc.wait_gate(3)
            rows_after = osp.fog_rows(rig)
            res["reload0"] = fog_counts(rows_after)
            res["rows_after"] = rows_after
            capture.grab(s.g).save(os.path.join(a.out, "fogsave_depois.png"))
            vc.step(8, alive=s.g.check_alive)
            vc.wait_gate(3)
            res["reload8"] = fog_counts(osp.fog_rows(rig))
            s.rd.rescan()
            res["hero_reloaded"] = [[u["x"], u["y"]] for u in s.rd.units() if u["kind"] == "hero"]
    finally:
        orig_trace.release_lock()
        with open(os.path.join(a.out, "fogsave.json"), "w", encoding="utf-8") as fh:
            json.dump(res, fh, indent=1)
        print({k: v for k, v in res.items() if not k.startswith("rows")}, flush=True)
        from launch import list_game_pids
        print("allods2 restantes:", list_game_pids(), flush=True)


if __name__ == "__main__":
    main()
