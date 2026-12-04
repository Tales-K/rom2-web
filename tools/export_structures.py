"""Exporta os sprites de estruturas (casas, torres, pontes...) para o visualizador web.

Fontes: graphics/structures/structures.reg (ID, DescText, File, TileWidth/Height...) e os .256 de graphics/structures/.
No mapa (.alm, bloco 4) o campo `tipo` de cada estrutura e o ID.
Saidas: web/assets/structures/st_<ID>.png (grade de tiles montada; fase 0) e web/data/structures.json ({ID: {name, w, h, tw, th}}).

Uso: .venv/Scripts/python.exe tools/export_structures.py [--extracted <pasta>]
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reg  # noqa: E402
import sprites  # noqa: E402
from PIL import Image  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")


_DB = None


def passability(sid: int):
    """Máscara de passagem da estrutura (data.bin, tabela Buildings, coluna Passability; linha = ID − 1): bit (y×sizeX + x) = 1 →
    célula bloqueada (o exe grava `| 5` no plano de passagem, 0x550be8; 0 → `& 0xfa`, livre). Conferida célula a célula nas
    missões 10 e 20 (505/505). Lê data/databin_raw.json (tools/data/databin.py)."""
    global _DB
    if _DB is None:
        p = os.path.join(ROOT, "data", "databin_raw.json")
        _DB = json.load(open(p, encoding="utf-8"))["buildings"] if os.path.exists(p) else []
    if not (0 < sid <= len(_DB)):
        return None
    v = _DB[sid - 1]["values"]
    return v[4] if len(v) > 4 and v[4] >= 0 else None


_DBH = None


def health(sid: int):
    """Vida máxima da estrutura (data.bin, tabela Buildings, coluna 3; linha = ID − 1): o exe a põe em +0x44 e em +0x42 ao criar o prédio
    (0x51ff33); 0 = indestrutível (0x5201b2 não dá dano). Lê data/databin_raw.json (tools/data/databin.py)."""
    global _DBH
    if _DBH is None:
        p = os.path.join(ROOT, "data", "databin_raw.json")
        _DBH = json.load(open(p, encoding="utf-8"))["buildings"] if os.path.exists(p) else []
    if not (0 < sid <= len(_DBH)):
        return None
    v = _DBH[sid - 1]["values"]
    return v[3] if len(v) > 3 else None


def databin_row(sid: int):
    """As 6 colunas da linha da estrutura na tabela Buildings de data.bin (linha = ID − 1): largura, altura, +0x48, vida máxima, máscara de
    bloqueio, máscara das células com registro de ocupação — 0x51ff33 as copia para +0x60, +0x61, +0x48, +0x44/+0x42, +0x64, +0x68 do
    prédio (F2 item 12 D0; sim/exe/structs.ts). Lê data/databin_raw.json (tools/data/databin.py)."""
    global _DBH
    if _DBH is None:
        p = os.path.join(ROOT, "data", "databin_raw.json")
        _DBH = json.load(open(p, encoding="utf-8"))["buildings"] if os.path.exists(p) else []
    if not (0 < sid <= len(_DBH)):
        return None
    return list(_DBH[sid - 1]["values"])


def main():
    a = sys.argv[1:]
    extracted = a[a.index("--extracted") + 1] if "--extracted" in a else r"C:\Users\TALES K\Games\allods2-extracted"
    base = os.path.join(extracted, "graphics", "structures")
    tree, _ = reg.parse(open(os.path.join(base, "structures.reg"), "rb").read())
    out_dir = os.path.join(WEB, "assets", "structures")
    os.makedirs(out_dir, exist_ok=True)
    cache, table, skipped = {}, {}, []
    for key, o in tree.items():
        if not key.startswith("Structure") or "ID" not in o:
            continue
        rel = o["File"].replace("\\", os.sep) + ".256"
        path = os.path.join(base, rel)
        try:
            if path not in cache:
                cache[path] = sprites.read_sprite(path)
            pal, frames, _ = cache[path]
        except Exception as e:  # noqa: BLE001
            skipped.append((o.get("DescText") or key, "%s: %s" % (rel, e)))
            continue
        # a estrutura e montada de tiles 32x32 em grade TileWidth x FullHeight, em ordem de linha (confirmado visualmente)
        tw, th, fh = o.get("TileWidth", 1), o.get("TileHeight", 1), o.get("FullHeight", o.get("TileHeight", 1))
        im = Image.new("RGBA", (tw * 32, fh * 32))
        for i in range(min(len(frames), tw * fh)):
            fw, fhh, rows = frames[i]
            tile = Image.new("RGBA", (fw, fhh))
            tile.putdata(sprites.to_rgba(rows, pal, False, "idx_alpha", True))
            im.alpha_composite(tile, ((i % tw) * 32, (i // tw) * 32))
        w, h = im.size
        im.save(os.path.join(out_dir, "st_%d.png" % o["ID"]))
        table[o["ID"]] = {"name": o.get("DescText") or key, "w": w, "h": h, "tw": tw, "th": th}
        pm = passability(o["ID"])
        if pm is not None:
            table[o["ID"]]["pass"] = pm
        hp = health(o["ID"])
        if hp is not None:
            table[o["ID"]]["health"] = hp
        db = databin_row(o["ID"])
        if db is not None:
            table[o["ID"]]["db"] = db
        # "Usable" do structures.reg: o cliente marca a estrutura sob o cursor como usável (0x4180c6: +0x8c da definição → bit 0x800, o
        # cursor de uso 0x626d18 e o pacote 0x24 no clique, 0x41a0b5): fontes, alavancas, placas, altares, túmulos, Saving Place, lojas, tavernas
        if o.get("Usable"):
            table[o["ID"]]["usable"] = 1
    with open(os.path.join(WEB, "data", "structures.json"), "w", encoding="utf-8") as fh:
        json.dump(table, fh, separators=(",", ":"))
    print("estruturas exportadas:", len(table), " ignorados:", skipped[:8], "...", len(skipped))


if __name__ == "__main__":
    main()
