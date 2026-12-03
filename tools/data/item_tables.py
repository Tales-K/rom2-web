"""As tabelas de itens do exe a partir da data.bin, para a imagem sintética que o mundo lê pelos endereços (game/src/sim/exe/itemdata.ts;
item 9 da F2, etapa 4).

O exe carrega as tabelas da data.bin na partida (CArchive; tools/data/databin.py) em CArray de registros embutidos: shapes 0x68f504 e
materiais 0x68f4f0 (nome + 9 doubles), parâmetros mágicos 0x68f568 (nome + colunas), armaduras 0x68f52c / escudos 0x68f518 / armas
0x68f540 (nome + colunas + 14 bytes = os materiais permitidos por shape) e itens mágicos 0x68f554 (nome + colunas + 1 byte + texto dos
efeitos). As de armadura em diante começam em 1: o registro 0 é vazio (não serializado). Saída: game/public/data/item-tables.json com os
registros na ordem do exe (o 0 vazio incluído onde existe).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/data/item_tables.py [data.bin]   (derive.py também o escreve)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import databin  # noqa: E402

OUT = HERE.parents[1] / "game" / "public" / "data" / "item-tables.json"
EMPTY_ITEM = {"name": "", "values": [], "extra": [0] * 14}


def build(db: dict) -> dict:
    """As tabelas na ordem do exe a partir do `databin.parse`."""
    shape = lambda r: {"name": r["name"], "doubles": r["doubles"]}            # noqa: E731
    base = lambda r: {"name": r["name"], "values": r["values"]}              # noqa: E731
    item = lambda r: {"name": r["name"], "values": r["values"], "extra": r["extra"]}   # noqa: E731
    magic = lambda r: {"name": r["name"], "values": r["values"], "flag": r["flag"], "effects": r["effects"]}  # noqa: E731
    out = {
        "shapes": [shape(r) for r in db["shapes"]],
        "materials": [shape(r) for r in db["materials"]],
        "parameters": [base(r) for r in db["parameters"]],
        "armors": [EMPTY_ITEM] + [item(r) for r in db["armors"]],
        "shields": [EMPTY_ITEM] + [item(r) for r in db["shields"]],
        "weapons": [EMPTY_ITEM] + [item(r) for r in db["weapons"]],
        "magicItems": [{"name": "", "values": [], "flag": 0, "effects": ""}] + [magic(r) for r in db["magicItems"]],
    }
    return out


def write(db: dict) -> dict:
    out = build(db)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {k: len(v) for k, v in out.items()}


def main() -> None:
    src = sys.argv[1] if len(sys.argv) > 1 else databin.DEFAULT_SRC
    print(json.dumps({"out": str(OUT), **write(databin.parse(Path(src).read_bytes()))}))


if __name__ == "__main__":
    main()
