"""F7 #30: os fades do .reg dos vídeos no ORIGINAL (0x4c3ff1 lê Fading%d; 0x4c4561/0x4c4840 ligam no quadro do startframe).

Abre o jogo (a2_run, em janela), menu principal → "View Cutscenes" → a Intro (a única liberada nesta máquina) → Ok, e grava o
brilho médio do retângulo do vídeo (640×360 em (192,204), tamanho natural) o mais rápido que a captura deixa, do início até `--until`
segundos, e as telas dos últimos `--tail` segundos. O conteúdo do intro01.smk é preto nos quadros 0–5 (o fade de entrada não se vê)
e fica parado em brilho 32 nos últimos 12 quadros: com o Fading2 (quadros 767–772, 1,0 → 0) o original escurece até o preto nos
últimos ~0,4 s; sem ele, corta do 32 ao preto. Saída: refs/spellvis/video_fade.json (+ video_fade/*.png).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/refcap/original/probe_video.py [--shot-menu]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
import capture  # noqa: E402
import flows  # noqa: E402
from run_steps import acquire, release  # noqa: E402

RECT = (192, 204, 640, 360)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot-menu", action="store_true", help="só a tela do diálogo View Cutscenes (para achar os botões)")
    ap.add_argument("--row", default="512,300", help="a linha da Intro no diálogo")
    ap.add_argument("--ok", default="389,523", help="o Ok do diálogo")
    ap.add_argument("--until", type=float, default=56.0)
    ap.add_argument("--tail", type=float, default=6.0)
    ap.add_argument("--out", default=os.path.join(ROOT, "refs", "spellvis"))
    a = ap.parse_args()
    od = os.path.join(a.out, "video_fade")
    os.makedirs(od, exist_ok=True)
    if not acquire():
        sys.exit(3)
    from input import Input
    from launch import Game
    try:
        with Game(["-window", "-1024"], max_runtime=150) as g:
            inp = Input(g)
            g.focus()
            flows.boot_to_menu(g, inp)
            inp.click(*flows.MENU_BTN["cut_scenes"])
            g.wait(1.5)
            capture.grab(g).save(os.path.join(od, "menu.png"))
            if a.shot_menu:
                return
            inp.click(*map(int, a.row.split(",")))
            g.wait(0.4)
            inp.move(1000, 750)
            inp.click(*map(int, a.ok.split(",")))
            t0 = time.perf_counter()
            samples, n = [], 0
            x, y, w, h = g.client_rect()
            while (t := time.perf_counter() - t0) < a.until:
                img = capture.grab_rect(x + RECT[0], y + RECT[1], RECT[2], RECT[3])
                arr = np.asarray(img.convert("L"), dtype=np.float32)
                samples.append([round(t, 3), round(float(arr.mean()), 2)])
                if t < 3.0 or t > a.until - a.tail:
                    img.save(os.path.join(od, f"f{n:04d}_{t:06.3f}.png"))
                n += 1
                g.check_alive()
            json.dump({"rect": RECT, "samples": samples}, open(os.path.join(a.out, "video_fade.json"), "w"), indent=0)
            print("amostras:", len(samples), "último brilho > 1:", max((s for s in samples if s[1] > 1), default=None), flush=True)
    finally:
        release()
        from launch import list_game_pids
        print("allods2 restantes:", list_game_pids(), flush=True)


if __name__ == "__main__":
    main()
