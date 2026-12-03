"""Despejo das tabelas de itens do exe (dados estáticos carregados na partida) para a remontagem dos testes da loja (item 9 da F2).

Tabelas (CArray de registros embutidos: +4 dados, +8 quantidade; 0x53e280/0x53e2a0/0x439e30/0x53e2c0/0x53e2e0):
  0x68f504 shapes e 0x68f4f0 materiais (passo 0x68: os doubles +0x20..+0x60), 0x68f52c armaduras, 0x68f518 escudos e 0x68f540 armas
  (passo 0x40: +4 nome, +8 CArray<int> das colunas, +0x1c u16 por shape = os materiais permitidos), 0x68f554 itens mágicos (passo
  0x44: +4 nome, +8 colunas, +0x40 o texto dos efeitos), 0x68f568 parâmetros mágicos (passo 0x1c: +4 nome, +8 colunas) e 0x68f5cc
  magias (passo 0x20).
De cada registro: os bytes do registro, os dados do CArray<int> em +8 e cada CString apontado (o CStringData inteiro: −0xc refs,
−8 tamanho, −4 capacidade, os caracteres e o NUL). Saída: refs/oracle/item_tables.json = {"m10_mage_s102": {"0x<endereço>": "<hex>"}}
(memória esparsa; o arnês usa o que o par não leu).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/dump_item_tables.py
"""
from __future__ import annotations

import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import resume as R  # noqa: E402

EP = "m10_mage_s102"
TABLES = [(0x68F504, 0x68), (0x68F4F0, 0x68), (0x68F52C, 0x40), (0x68F518, 0x40), (0x68F540, 0x40), (0x68F554, 0x44),
          (0x68F568, 0x1C), (0x68F5CC, 0x20)]
OUT = os.path.join(os.path.dirname(F.PAIRS), "item_tables.json")


def main() -> None:
    o, _ep = R.load_episode(EP)
    mem: dict[int, bytes] = {}

    def put(a: int, n: int) -> None:
        mem[a] = bytes(o.read(a, n))

    def cstring(p: int) -> None:
        """p = o ponteiro dos caracteres de um CString (CStringData em p − 0xc)."""
        if p < 0x10000:
            return
        try:
            refs, n, cap = struct.unpack("<iii", bytes(o.read(p - 0xC, 0xC)))
        except Exception:
            return
        if not (0 <= n <= cap < 0x10000) or refs == 0:
            return
        body = bytes(o.read(p, n + 1))
        if body[n] != 0:
            return
        put(p - 0xC, 0xC + n + 1)

    for tbl, stride in TABLES:
        put(tbl, 0x14)
        data, cnt = o.u32(tbl + 4), o.u32(tbl + 8)
        if not data:
            continue
        put(data, cnt * stride)
        for i in range(cnt):
            r = data + i * stride
            for off in range(0, stride, 4):
                cstring(o.u32(r + off))
            arr, n = o.u32(r + 0xC), o.u32(r + 0x10)
            if arr and 0 < n < 0x1000 and stride != 0x68:
                put(arr, n * 4)
    blob = {"0x%x" % a: b.hex() for a, b in sorted(mem.items())}
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump({EP: blob}, fh, separators=(",", ":"))
    print(json.dumps({"out": OUT, "regioes": len(blob), "bytes": sum(len(b) for b in mem.values()),
                      "tabelas": {"0x%x" % t: o.u32(t + 8) for t, _ in TABLES}}))


if __name__ == "__main__":
    main()
