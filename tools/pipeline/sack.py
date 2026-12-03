"""Sprite do saco de saque (graphics/backpack/sprites.256 + spritesb.256) -> game/public/assets/objects/sack.png e sack_b.png.

6 quadros 32x32 lado a lado. O jogo escolhe o quadro min(int(log10(valor)), 5), valor = ouro + valor dos itens
[exe 0x4b1fa9 / 0x52a895; notes/combat-formulas.md §6]; spritesb = camada de suavização (desenhada a 50%, como as unidades).
Uso: .venv\\Scripts\\python.exe tools/pipeline/sack.py [pasta extraída]
"""
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import sprites  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EXT = sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\TALES K\Games\allods2-extracted"
OUT = os.path.join(ROOT, "game", "public", "assets", "objects")


def export(src, dst):
    pal, frames, wide = sprites.read_sprite(src)
    cw, ch = max(f[0] for f in frames), max(f[1] for f in frames)
    img = Image.new("RGBA", (cw * len(frames), ch), (0, 0, 0, 0))
    for i, (w, h, rows) in enumerate(frames):
        tile = Image.new("RGBA", (w, h))
        tile.putdata(sprites.to_rgba(rows, pal, wide, "idx_alpha", True))
        img.alpha_composite(tile, (i * cw, 0))
    img.save(dst, optimize=True)
    return len(frames), cw, ch


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    base = os.path.join(EXT, "graphics", "backpack")
    print("sack", export(os.path.join(base, "sprites.256"), os.path.join(OUT, "sack.png")))
    print("sack_b", export(os.path.join(base, "spritesb.256"), os.path.join(OUT, "sack_b.png")))
