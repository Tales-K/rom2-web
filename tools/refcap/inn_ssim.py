"""SSIM da taverna original × nossa por região (frente MERCS, 19/10): tela inteira, cartões e painel do nome; + retratos casados.

    .venv/Scripts/python.exe -I tools/refcap/inn_ssim.py [--orig refs/original] [--ours refs/ours] [ids...]

Padrão: inn_default inn_kaarg inn_druids inn_messenger_talk. Usa `ssim_map` de compare.py (mesma métrica do relatório) e
inn_cards.py para dizer qual sprite está em cada cartão nos dois lados (o quadro do cartão escolhido varia: ele gira).
"""
from __future__ import annotations

import argparse
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from compare import gray, load_rgb, ssim_map  # noqa: E402
import inn_cards  # noqa: E402
from pathlib import Path  # noqa: E402

ROIS = {"tela": (0, 0, 1024, 768), "cartoes": (368, 496, 656, 624), "nome": (192, 150, 362, 180), "retrato": (203, 384, 363, 624)}
# innprobe_*: cartão escolhido (GAME_DIFFS #71, retrato oval do monstro); 60 = druids_60, 60m = druids_60m (troll, orc, catapulta)
DEFAULT = ["inn_default", "inn_kaarg", "inn_druids", "inn_messenger_talk",
           "innprobe_druids_60_0", "innprobe_druids_60_1", "innprobe_druids_60_2",
           "innprobe_druids_60m_0", "innprobe_druids_60m_1", "innprobe_druids_60m_2", "innprobe_druids_60m_4"]


def roi_ssim(o, n, box):
    x0, y0, x1, y1 = box
    return float(ssim_map(gray(o[y0:y1, x0:x1]), gray(n[y0:y1, x0:x1])).mean())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--orig", default=os.path.join(ROOT, "refs", "original"))
    ap.add_argument("--ours", default=os.path.join(ROOT, "refs", "ours"))
    a = ap.parse_args()
    sp = inn_cards.load_sprites()
    for sid in a.ids or DEFAULT:
        po, pn = os.path.join(a.orig, sid + ".png"), os.path.join(a.ours, sid + ".png")
        if not (os.path.exists(po) and os.path.exists(pn)):
            print(f"{sid}: falta captura"); continue
        o, _ = load_rgb(Path(po)); n, _ = load_rgb(Path(pn))
        s = " ".join(f"{k}={roi_ssim(o, n, b):.3f}" for k, b in ROIS.items())
        co = [c["sprite"] or "-" for c in inn_cards.cards(po, sp, 6)]
        cn = [c["sprite"] or "-" for c in inn_cards.cards(pn, sp, 6)]
        print(f"{sid}: {s} | cartões orig {','.join(co)} | nosso {','.join(cn)} | {'IGUAIS' if co == cn else 'DIFEREM'}")


if __name__ == "__main__":
    main()
