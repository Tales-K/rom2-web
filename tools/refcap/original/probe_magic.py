"""Sonda de MAGIA no ORIGINAL (frente MAGIA-RE, 19/10): lê a lista de unidades do SERVIDOR na memória e observa magias/cadáveres.

    python probe_magic.py dump  [--state m10_mage]                 # unidades do servidor, magia escolhida e livro do herói, ritmo dos tiques
    python probe_magic.py fight [--state m10_mage] [--out DIR]      # herói ataca a cobra; registra mana/vida e a decomposição do corpo

Estruturas (notes/magic-original.md): unidades vivas = CPtrList em [0x68d2dc]+4, corpos = CPtrList em [[[0x6044c4]+0x7c]+0xc]+4
(nó {next, prev, data}); tique do servidor = [[0x6044c4]+4];
unidade do servidor: +0x4 id, +0xe tipo (u16), +0x14 jogador, +0x84 Body, +0x86 Reaction, +0x88 Mind, +0x8a Spirit, +0x94 vida (i16),
+0x96 vida máx., +0x9a mana, +0x13c estado do corpo (0 vivo, 1 morrendo, 2 cadáver, 3 ossos, 4 pó, 5 sumiu), +0x140 livro de magias
(CPtrArray em +4: dados +8, tamanho +0xc), +0x148 id de quem invocou, +0x1a0 invocada, +0x1c4 IA (+0x78 magia escolhida).
Usa a trava scratch/refcap.lock; o jogo é fechado no fim (também em erro).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import capture  # noqa: E402
import flows  # noqa: E402
from memory import Proc  # noqa: E402
from run_scenarios import clear_msgs, set_speed, track_and_hover  # noqa: E402
from run_steps import acquire, open_session, release  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
HUMAN_VT = 0x5D0FB8


def _walk(p: Proc, lst: int) -> list[int]:
    out, node = [], p.u32(lst + 4) if lst else 0
    try:
        while node and len(out) < 5000:
            out.append(p.u32(node + 8))
            node = p.u32(node)
    except OSError:
        pass
    return out


def server_units(p: Proc) -> list[int]:
    """Unidades vivas (CPtrList em [0x68d2dc]+4) + corpos (CPtrList em [[[0x6044c4]+0x7c]+0xc]+4, lista que Animate Dead percorre)."""
    live = _walk(p, p.u32(0x68D2DC) + 4)
    g = p.u32(0x6044C4)
    obj = p.u32(p.u32(g + 0x7C) + 0xC) if g else 0
    dead = _walk(p, obj + 4) if obj else []
    return live + [u for u in dead if u not in live]


def tick(p: Proc) -> int:
    """Tique do servidor: [[0x6044c4]+4] (16 por segundo na velocidade normal; [[0x6044c4]] conta segundos)."""
    return p.i32(p.u32(0x6044C4) + 4)


def unit_info(p: Proc, u: int) -> dict:
    try:
        return _unit_info(p, u)
    except OSError:
        return {"addr": hex(u), "vt": "?", "id": -1, "hp": 0, "state": -1}


def _unit_info(p: Proc, u: int) -> dict:
    d = {"addr": hex(u), "vt": hex(p.u32(u)), "id": p.i32(u + 4), "type": p.read(u + 0xE, 2)[0] | p.read(u + 0xE, 2)[1] << 8,
         "hp": p.i16(u + 0x94), "hpmax": p.i16(u + 0x96), "mana": p.i16(u + 0x9A), "state": p.u8(u + 0x13C),
         "summoner": p.i32(u + 0x148), "summoned": p.i32(u + 0x1A0), "player": hex(p.u32(u + 0x14)),
         "attr": [p.i16(u + 0x84), p.i16(u + 0x86), p.i16(u + 0x88), p.i16(u + 0x8A)]}
    try:
        ai = p.u32(u + 0x1C4)
        d["sel_spell"] = p.u8(ai + 0x78) if ai else None
        d["task"] = p.u8(ai + 8) if ai else None
        book = p.u32(u + 0x140)
        if book:
            data, size = p.u32(book + 8), p.i32(book + 0xC)
            sp = []
            for i in range(max(0, min(size, 40))):
                s = p.u32(data + 4 * i)
                if s:
                    sp.append({"slot": i, "id": p.u8(s + 8), "mana": p.i16(s + 0xC), "min": p.u8(s + 0xE), "amp": p.u8(s + 0xF)})
            d["book"] = sp
    except OSError:
        pass
    return d


def dump(p: Proc) -> dict:
    us = [unit_info(p, u) for u in server_units(p)]
    t0, w0 = tick(p), time.time()
    time.sleep(2.0)
    rate = (tick(p) - t0) / (time.time() - w0)
    return {"units": us, "ticks_per_s": round(rate, 2)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["dump", "fight", "eval"])
    ap.add_argument("--code", help="eval: arquivo .py executado com p (Proc), g (jogo), inp, log, capture, flows no escopo")
    ap.add_argument("--state", default="m10_mage")
    ap.add_argument("--out", default=os.path.join(ROOT, "scratch", "magic"))
    ap.add_argument("--decay", type=float, default=75, help="segundos observando o corpo depois da morte")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if not acquire():
        sys.exit(3)
    closer = None
    log: dict = {}
    try:
        g, inp, closer = open_session(a.state, 600)
        p = Proc.attach(g.proc.pid)
        if a.mode == "eval":
            scope = {"p": p, "g": g, "inp": inp, "log": log, "capture": capture, "flows": flows, "out": a.out,
                     "server_units": server_units, "unit_info": unit_info, "tick": tick, "time": time, "os": os,
                     "set_speed": set_speed, "clear_msgs": clear_msgs, "track_and_hover": track_and_hover}
            exec(compile(open(a.code, encoding="utf-8").read(), a.code, "exec"), scope)
            return
        log["before"] = dump(p)
        hero = next((int(u["addr"], 16) for u in log["before"]["units"] if u["vt"] == hex(HUMAN_VT)), None)
        log["hero"] = hex(hero) if hero else None
        if a.mode == "fight" and hero:
            snap = p.snapshot()
            cu = p.client_units(snap)
            # unidade cliente do herói = a que tem a mesma vida máx. e mana do servidor
            hmax = p.i16(hero + 0x96)
            chero = next((u for u in cu if p.i16(u["addr"] + 0x108) == hmax and p.i16(u["addr"] + 0x14A) == p.i16(hero + 0x9C)), cu[0])
            snake = next(u for u in cu if abs(u["x"] - 27.5) < .1 and abs(u["y"] - 42.5) < .1)
            ch, cs = chero["addr"], snake["addr"]
            hs = flows.hero_screen(g) or (111, 362)
            inp.click(int(hs[0]), int(hs[1]))
            inp.key("1", mods=("ctrl",))
            set_speed(type("C", (), {"inp": inp})(), +4)
            t0 = time.time()
            while time.time() - t0 < 40:
                hc = (p.i32(ch + 8) / 256, p.i32(ch + 12) / 256)
                sc = (p.i32(cs + 8) / 256, p.i32(cs + 12) / 256)
                d = ((sc[0] - hc[0]) ** 2 + (sc[1] - hc[1]) ** 2) ** .5
                if d <= 7:
                    break
                hs = flows.hero_screen(g)
                if hs is None:
                    inp.key("1", mods=("alt",))
                    g.wait(0.5)
                    continue
                k = min(1.0, 6 / d)
                tx, ty = flows.cell_to_screen(hs, hc, (hc[0] + (sc[0] - hc[0]) * k, hc[1] + (sc[1] - hc[1]) * k))
                inp.click(max(10, min(840, tx)), max(10, min(760, ty)))
                g.wait(0.8)
            set_speed(type("C", (), {"inp": inp})(), -4)
            inp.key("1", mods=("alt",))
            g.wait(0.8)
            clear_msgs(type("C", (), {"inp": inp, "g": g})())
            # servidor: unidades vivas não-herói antes do ataque
            before = {u["id"]: u for u in (unit_info(p, x) for x in server_units(p))}
            pos = track_and_hover(type("C", (), {"inp": inp, "g": g})(), p, ch, cs)
            log["hover_pos"] = pos
            if pos:
                inp.click(*pos)
            inp.move(700, 700)
            t1 = time.time()
            trace, frames, dead_at = [], 0, None
            while time.time() - t1 < 40 + a.decay:
                now = round(time.time() - t1, 2)
                us = [unit_info(p, x) for x in server_units(p)]
                hero_i = next((u for u in us if u["addr"] == hex(hero)), {})
                changed = [{k: u[k] for k in ("id", "type", "hp", "hpmax", "state")} for u in us
                           if u["id"] in before and (u["hp"] != before[u["id"]]["hp"] or u["state"] != before[u["id"]]["state"]) and u["addr"] != hex(hero)]
                trace.append({"t": now, "tick": tick(p), "hero": {k: hero_i.get(k) for k in ("hp", "mana", "sel_spell", "task", "state")},
                              "changed": changed})
                if changed and dead_at is None and any(c["hp"] <= 0 for c in changed):
                    dead_at = now
                if frames < 24 and (dead_at is None or now - dead_at < 3):
                    capture.grab(g).crop((0, 0, 848, 768)).save(os.path.join(a.out, f"fight_{frames:02d}.png"))
                    frames += 1
                if dead_at is not None and now - dead_at > a.decay:
                    break
                if dead_at is None and now > 40:
                    break
                time.sleep(0.25 if dead_at is None or now - dead_at < 5 else 1.0)
            log["trace"] = trace
            log["dead_at"] = dead_at
        log["after"] = {"units": [unit_info(p, x) for x in server_units(p)]}
    except Exception:  # noqa: BLE001
        log["error"] = traceback.format_exc()
        traceback.print_exc()
    finally:
        with open(os.path.join(a.out, f"{a.mode}_{a.state}.json"), "w") as f:
            json.dump(log, f, indent=1)
        if closer:
            try:
                closer()
            except Exception as e:  # noqa: BLE001
                print("[aviso] fechar:", e)
        release()
        from launch import list_game_pids
        print("allods2 restantes:", list_game_pids())


if __name__ == "__main__":
    main()
