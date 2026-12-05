"""Roda o ORIGINAL pelo harness, liga o overlay e grava, por tela: regioes (JSON), captura anotada e varredura de hover pela memoria.

    python session.py [--group g1,g2,...] [--sweep] [--list]

Saidas: tools/refcap/hit_regions/<tela>.json (regioes em ordem de prioridade; mascaras em corridas), docs/COMPARE/overlay/<tela>.png
(jogo + overlay, composto em software), docs/COMPARE/overlay/<tela>_sweep.json (com --sweep: SetCursorPos ponto a ponto, SEM clique, lendo
a variavel de hover do jogo e comparando com a regiao calculada; pontos de borda +-1 px). Trava scratch/refcap.lock; no fim nada fica rodando.
"""
from __future__ import annotations

import argparse
import ctypes
import json
import os
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "original"))

import numpy as np  # noqa: E402

import regions  # noqa: E402
import render  # noqa: E402
from overlay import LiveOverlay  # noqa: E402
from run_steps import Runner, acquire, open_session, release  # noqa: E402

OUT_JSON = os.path.join(HERE, "..", "hit_regions")
OUT_PNG = os.path.join(ROOT, "docs", "COMPARE", "overlay")
u32 = ctypes.WinDLL("user32")

# grupo -> (estado inicial, [(tela, passos para chegar, ponto do mouse para o destaque, passos para voltar)])
GROUPS = {
    "menu": ("menu", [
        ("menu", "", (445, 235), ""),
        ("menu_load", "click:577,243 wait:1.5", (500, 524), "esc wait:1.2"),
        ("menu_server", "click:655,333 wait:1.5", (385, 452), "esc wait:1.2"),
        ("menu_cutscenes", "click:362,434 wait:1.5", (428, 516), "esc wait:1.2"),
    ]),
    "hall": ("menu", [("menu_hall", "click:652,443 wait:2.5", (512, 384), "")]),
    "mp": ("menu", [("mp_newchar", "click:368,328 wait:2.5", (512, 384), "")]),
    "chargen": ("menu", [
        ("chargen_a_tip", "click:445,235 wait:2.5", (751, 296), "click:751,296 wait:0.6"),
        ("chargen_a", "", (345, 330), "click:780,585 wait:2.5"),
        ("chargen_b_tip", "", (583, 592), "click:583,592 wait:0.6"),
        ("chargen_b", "", (745, 209), ""),
    ]),
    "plagat": ("plagat_start", [
        ("town_plagat", "", (359, 513), ""),
        ("town_esc", "esc wait:1", (508, 351), ""),
        ("town_esc_save", "click:508,321 wait:1.5", (512, 503), "ensure:town"),
        ("town_esc_load", "esc wait:1 click:508,351 wait:1.5", (512, 524), "ensure:town"),
        ("town_esc_options", "esc wait:1 click:508,381 wait:1.5", (620, 406), "ensure:town"),
        ("town_esc_abort", "esc wait:1 click:508,411 wait:1.5", (508, 381), "ensure:town"),
        ("inn_plagat_tip", "click:359,513 wait:3", (583, 312), "click:583,312 wait:0.6"),
        ("inn_plagat", "", (745, 255), "click:745,302 wait:3"),
        ("shop_plagat_tip", "click:486,450 wait:3", (587, 410), "click:587,410 wait:0.8"),
        ("shop_plagat", "", (420, 330), ""),
    ]),
    "kaarg": ("kaarg_30", [
        ("town_kaarg", "", (539, 440), ""),
        ("inn_kaarg", "click:739,459 wait:3 click:583,312 wait:0.6", (745, 255), "click:745,302 wait:3"),
        ("shop_kaarg", "click:539,440 wait:3 click:587,410 wait:0.8", (420, 330), "esc wait:1.5"),
        ("globalmap", "click:377,441 wait:3.5", (512, 384), ""),
    ]),
    "extra_menu": ("menu", [
        # Esc no menu principal do original NAO abre nada (medido: arvore igual apos 1,2 s) e o botao Exit encerra o exe na hora
        # (codigo 0, sem confirmacao): nao ha "dialog_okcancel" no menu do original
        ("menu_credits", "click:449,522 wait:2", (512, 384), ""),
    ]),
    "mp_chargen": ("menu", [("mp_chargen_a", "click:368,328 wait:2.5 click:746,185 wait:2.5 click:751,297 wait:0.6", (345, 330), "")]),
    "talk_plagat": ("plagat_start", [
        ("town_talk", "click:393,299 wait:1.5", (512, 384), "ensure:town"),
        ("inn_talk", "click:359,513 wait:3 click:583,312 wait:0.6 click:488,592 wait:0.6 click:745,255 wait:1.5", (512, 384), ""),
    ]),
    "talk_kaarg": ("kaarg_30", [("town_kaarg_talk", "click:662,550 wait:1.5", (512, 384), "")]),
    "sweep_plagat": ("plagat_start", [("town_plagat", "", (359, 513), "")]),
    "sweep_kaarg": ("kaarg_30", [("town_kaarg", "", (539, 440), "")]),
    "sweep_druids": ("druids_60", [("town_druids", "", (658, 462), "")]),
    # HUD da missão (linha de base F0): só a árvore de janelas do original (nomes e retângulos dos elementos do HUD, para dar nome às
    # divergências do comparador); o nosso ainda não tem `debugHitAt` na MissionScene, então não há mapa nosso para comparar
    "mission": ("m10_start", [("mission_hud", "", (700, 700), "")]),
    "druids": ("druids_60", [
        ("town_druids", "", (658, 462), ""),
        ("shop_druids", "click:658,462 wait:3 click:587,410 wait:0.8", (420, 330), ""),
    ]),
}


def mouse_to(x, y):
    u32.SetCursorPos(int(x), int(y))
    u32.mouse_event(0x0001, 0, 0, 0, 0)          # movimento nulo -> WM_MOUSEMOVE


def sweep(pid, regs, pts, settle=0.035):
    """move o cursor (sem clique) e le a variavel de hover do jogo; devolve linhas [x, y, calculado, memoria].
    Divergencia e relida com espera maior (o jogo pode nao ter processado o WM_MOUSEMOVE ainda)."""
    from uitree import Reader, UITree
    r = Reader(pid)
    nodes = UITree(r).walk()
    rows = []

    def mem_now():
        return "|".join(f"{v}" for v in regions.hover_from_memory(r, nodes).values())

    for x, y in pts:
        mouse_to(x, y)
        time.sleep(settle)
        g = regions.winner(regs, x, y)
        calc = g.id.split("/")[-1] if g and g.role == "action" else ""
        m = mem_now()
        if m != calc:
            time.sleep(0.15)
            m = mem_now()
        rows.append([x, y, calc, m])
    r.close()
    return rows


def border_points(regs, step=3):
    pts = set()
    for g in regs:
        if g.role != "action" or g.kind == "window":
            continue
        x0, y0, m = render.bbox_mask(g)
        e = render.edges(m)
        ys, xs = np.nonzero(e)
        for i in range(0, len(xs), step):
            x, y = int(xs[i]) + x0, int(ys[i]) + y0
            pts.add((x, y))
            # vizinho de fora mais proximo
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                xx, yy = x + dx, y + dy
                if 0 <= yy - y0 < m.shape[0] and 0 <= xx - x0 < m.shape[1] and m[yy - y0, xx - x0]:
                    continue
                pts.add((xx, yy))
    return sorted(pts)


def capture_screen(g, inp, ov, name, hover_pt, do_sweep):
    import capture
    if hover_pt:
        inp.move(*hover_pt)
        time.sleep(0.8)
    st = None
    for _ in range(40):
        st = ov.snapshot()
        if st and (not hover_pt or st[4] == tuple(hover_pt)):
            break
        time.sleep(0.05)
    regs, top, hov, mem, cur, img = st
    shot = capture.grab(g)
    os.makedirs(OUT_PNG, exist_ok=True)
    render.composite(shot, img).save(os.path.join(OUT_PNG, f"{name}.png"))
    shot.save(os.path.join(OUT_PNG, f"{name}_raw.png"))
    os.makedirs(OUT_JSON, exist_ok=True)
    d = regions.to_json(regs, top, name)
    d["hover_check"] = {"cursor": list(cur), "computed": hov.id if hov else "", "memory": mem}
    d["errors"] = getattr(ov, "last_errs", [])
    ov.last_errs = []
    import specs
    if do_sweep and mem and top and top["vt"] in specs.HOVER:   # so quando a janela ATIVA e a dona da variavel de hover
        pts = border_points(regs, 7) + [(x, y) for y in range(148, 624, 24) for x in range(196, 832, 24)]
        ov.paused = True
        try:
            rows = sweep(g.proc.pid, regs, pts)
        finally:
            ov.paused = False
        d["sweep"] = {"points": len(rows), "mismatch": [r for r in rows if r[2] != r[3]][:200],
                      "agree": sum(1 for r in rows if r[2] == r[3])}
        print(f"  [sweep] {name}: {d['sweep']['agree']}/{len(rows)} iguais", flush=True)
    json.dump(d, open(os.path.join(OUT_JSON, f"{name}.json"), "w"), indent=0)
    print(f"  [tela] {name}: {len(regs)} regioes, ativa {d['active_window']}, hover calc={d['hover_check']['computed']} mem={mem}", flush=True)


def active_name(pid):
    from uitree import Reader, UITree
    r = Reader(pid)
    try:
        top = regions.active_root(UITree(r).walk())
        return regions.wname(top["vt"]) if top else ""
    finally:
        r.close()


def run_steps(g, inp, run, steps):
    """passos do run_steps + `ensure:<janela ativa>` (aperta Esc ate a janela ativa ser essa, no maximo 4 vezes)"""
    for st in steps.split():
        if st.startswith("ensure:"):
            want = st.split(":", 1)[1]
            for _ in range(4):
                if active_name(g.proc.pid).startswith(want):
                    break
                inp.key("esc")
                g.wait(1.0)
            else:
                print(f"  [aviso] nao cheguei em {want} (ativa: {active_name(g.proc.pid)})", flush=True)
        else:
            run.run([st])


def run_group(gname, do_sweep):
    state, screens = GROUPS[gname]
    closer = None
    ov = None
    try:
        g, inp, closer = open_session(state, 600)
        run = Runner(g, inp, os.path.join(ROOT, "scratch", "overlay_steps"))
        ov = LiveOverlay(g.proc.pid, (0, 0), fps=8).start()
        for name, pre, hover_pt, post in screens:
            try:
                if pre:
                    run_steps(g, inp, run, pre)
                run.run(["away"])
                time.sleep(0.5)
                capture_screen(g, inp, ov, name, hover_pt, do_sweep)
                if post:
                    run_steps(g, inp, run, post)
            except Exception:  # noqa: BLE001
                traceback.print_exc()
        if ov.errors:
            print("  erros do overlay:", ov.errors[:5])
    finally:
        if ov:
            ov.stop()
        if closer:
            try:
                closer()
            except Exception as e:  # noqa: BLE001
                print("[aviso] fechar:", e)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", default=",".join(GROUPS))
    ap.add_argument("--sweep", action="store_true")
    a = ap.parse_args()
    if not acquire():
        sys.exit(3)
    try:
        for gname in a.group.split(","):
            print("== grupo", gname, flush=True)
            try:
                run_group(gname, a.sweep)
            except Exception:  # noqa: BLE001
                traceback.print_exc()
    finally:
        release()
        from launch import list_game_pids
        print("allods2 restantes:", list_game_pids())


if __name__ == "__main__":
    main()
