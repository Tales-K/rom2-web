"""Tabela das areas clicaveis/hover da LOJA do original (frente SHOP-FIDELIDADE, 19/10): gera tools/refcap/shop_hit_regions.json
(e a copia que o jogo carrega, game/public/assets/ui/shop/hit.json).

    .venv\\Scripts\\python.exe tools/refcap/shop_hit_extract.py

Fontes (ver notes/hitareas.md):
  * refs/original/shop_rects/*.json = objetos das classes de tela do allods2.exe despejados da MEMORIA do processo
    (tools/refcap/original/shop_rects.py): cena Plagat vtable 0x5cf398, Kaarg 0x5cf6b8, acampamento 0x5cf570 (prateleiras 0..3 em +0x60 + 16 i, lojista em +0xe0,
    janela da cena em +8); painel de plaquetas 0x5cf458 (plaquetas em +0x78.., celulas da mesa +0x140, da faixa +0x200, da grade +0x2c0);
    paineis da grade 0x5cf0c0 / faixa 0x5cf180 / mesa 0x5cf240 (setas em +0x20cc / +0x20dc).
  * analise estatica (read-only) do exe: acerto das plaquetas = 0x4bdbd1 (formas nao retangulares), painel do heroi = 0x4ae232 (livro, olho,
    heroi anterior/proximo), clique nas prateleiras = 0x4bbfa6 / 0x4bfdf1 / 0x4c2f57 (testa as 4 prateleiras na ordem 0..3), dica = 0x4c3036 (prateleiras
    0..3 depois o lojista). Todos os retangulos sao (esq, topo, dir, base) MEIO-ABERTOS (PtInRect) em coordenadas do quadro 640x480.
"""
from __future__ import annotations

import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
DUMP = os.path.join(ROOT, "refs", "original", "shop_rects")
OUT = os.path.join(HERE, "shop_hit_regions.json")
GAME = os.path.join(ROOT, "game", "public", "assets", "ui", "shop", "hit.json")

VT = {"plagat": "0x5cf398", "kaarg": "0x5cf6b8", "druids": "0x5cf570"}
FILES = {"plagat": "plagat_scene.json", "kaarg": "kaarg.json", "druids": "druids.json"}
SHELF_TEXT = {"plagat": 62, "kaarg": 278, "druids": 274}   # texto da dica da prateleira i = base + i (main.txt)
SHELF_KIND = {"plagat": ["armor", "weapon", "magic", "potion"], "kaarg": ["armor", "magic", "potion", "weapon"], "druids": ["armor", "magic", "potion", "elven"]}


def rect(v, off):
    i = off // 4
    return [int(x) for x in v[i:i + 4]]


def load(name, vt, k=0):
    return json.load(open(os.path.join(DUMP, name), encoding="utf-8"))[vt][k]["i32"]


def build():
    regions = []   # {id, type, rects, priority, text, group}
    pri = 0

    def add(id, rects, text=None, group="", note=""):
        nonlocal pri
        pri += 1
        regions.append({"id": id, "type": "rect" if len(rects) == 1 else "union", "rects": rects, "priority": pri, **({"text": text} if text is not None else {}),
                        "group": group, **({"note": note} if note else {})})

    cells = load("plagat_cells.json", "0x5cf458", 1)
    panels = json.load(open(os.path.join(DUMP, "plagat_panels.json"), encoding="utf-8"))
    grid, bar, table = panels["0x5cf0c0"][0]["i32"], panels["0x5cf180"][0]["i32"], panels["0x5cf240"][0]["i32"]
    menu = load("plagat_cells.json", "0x5cf458", 1)
    # --- painel do heroi (480,238,640,480): 0x4ae232 (rotulos 8/9 livro, 13/12 olho, 52/53 heroi anterior/proximo)
    x0, y0 = 480, 238
    panel = [("book", [x0, y0, x0 + 0x1c, y0 + 0x24], "8|9", "livro de magias (texto 8 fechado / 9 aberto)"),
             ("eye", [x0 + 0x80, y0, 640, y0 + 0x24], "13|12", "olho = imagem/ficha (13 na imagem, 12 na ficha)"),
             ("prev_hero", [x0 + 1, y0 + 0xcd, x0 + 0x21, y0 + 0xed], 52, "gema esquerda"),
             ("next_hero", [x0 + 0x77, y0 + 0xcd, x0 + 0x97, y0 + 0xed], 53, "gema direita")]
    for id, r, t, note in panel:
        add(id, [r], t, "panel", note)
    # --- plaquetas (0x4bdbd1): id 0/3 so valem dentro de (B u C) / (D u E)
    q = [rect(menu, 0x78 + 16 * i) for i in range(4)] + [rect(menu, 0xb8), rect(menu, 0xc8), rect(menu, 0xd8), rect(menu, 0xe8)]
    main0, main1, main2, main3, B, C, D, E = q

    def inter(a, b):
        l, t, r, bt = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
        return [l, t, r, bt] if l < r and t < bt else None
    undo = [x for x in (inter(main0, B), inter(main0, C)) if x]
    exit_ = [x for x in (inter(main3, D), inter(main3, E)) if x]
    add("undo", undo, 68, "menu", "plaqueta 0: so dentro de B(+0xb8) u C(+0xc8) (cantos chanfrados)")
    add("buy", [main1], 66, "menu")
    add("sell", [main2], 67, "menu")
    add("exit", exit_, 69, "menu", "plaqueta 3: so dentro de D(+0xd8) u E(+0xe8)")
    # --- setas (antes das celulas: o teste das setas vem primeiro nos tres paineis)
    add("grid_up", [rect(grid, 0x20cc)], 56, "arrow")
    add("grid_down", [rect(grid, 0x20dc)], 57, "arrow")
    add("bar_left", [rect(bar, 0x20cc)], 54, "arrow")
    add("bar_right", [rect(bar, 0x20dc)], 55, "arrow")
    add("table_left", [rect(table, 0x20cc)], None, "arrow", "sem funcao/etiqueta conhecida")
    add("table_right", [rect(table, 0x20dc)], None, "arrow", "sem funcao/etiqueta conhecida")
    # --- celulas (objeto do painel 0x5cf458, matrizes de RECT de 16 bytes)
    for r in range(3):
        for c in range(2):
            add(f"grid_{r}_{c}", [rect(cells, 0x2c0 + 16 * (r * 2 + c))], 60, "cell", "texto 60 se vazia, senao nome/atributos do item")
    for i in range(5):
        add(f"table_{i}", [rect(cells, 0x140 + 16 * i)], 59, "cell", "texto 59 se vazia")
    for i in range(5):
        add(f"bar_{i}", [rect(cells, 0x200 + 16 * i)], 58, "cell", "texto 58 se vazia (a 1a celula = dinheiro tambem mostra 58)")
    common = regions

    towns = {}
    for t in ("plagat", "kaarg", "druids"):
        v = load(FILES[t], VT[t])
        win = [int(x) for x in v[2:6]]
        shelves = [rect(v, 0x60 + 16 * i) for i in range(4)]
        keeper = rect(v, 0xe0)
        sc = []
        for i, r in enumerate(shelves):
            sc.append({"id": f"shelf{i}", "type": "rect", "rects": [r], "priority": i + 1, "text": SHELF_TEXT[t] + i, "kind": SHELF_KIND[t][i], "group": "scene"})
        sc.append({"id": "keeper", "type": "rect", "rects": [keeper], "priority": 5, "text": 61, "group": "scene", "note": "so dica (sem clique)"})
        towns[t] = {"scene_window": win, "scene": sc}
    return {"frame": [640, 480], "convention": "rects = [left, top, right, bottom] half-open; 'union' = qualquer um; menor priority vence; areas FORA de toda regiao deixam passar (nada)",
            "common": common, "towns": towns}


def render(data, town):
    """mapa de ids 640x480 (prioridade) para conferir sobreposicoes"""
    ids = {}
    m = np.zeros((480, 640), np.int16)
    allr = data["towns"][town]["scene"] + data["common"]
    for k, r in enumerate(sorted(allr, key=lambda r: -r["priority"]), 1):   # pinta a de menor prioridade por ultimo
        ids[k] = r["id"]
        for l, t, rr, b in r["rects"]:
            m[t:b, l:rr] = k
    return m, ids


def main():
    data = build()
    json.dump(data, open(OUT, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    os.makedirs(os.path.dirname(GAME), exist_ok=True)
    json.dump(data, open(GAME, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
    for t in data["towns"]:
        total, over = 0, 0
        allr = data["towns"][t]["scene"] + data["common"]
        cnt = np.zeros((480, 640), np.int8)
        for r in allr:
            mm = np.zeros((480, 640), bool)
            for l, tp, rr, b in r["rects"]:
                mm[tp:b, l:rr] = True
            cnt += mm
        print(t, "pixels cobertos", int((cnt > 0).sum()), "com sobreposicao", int((cnt > 1).sum()))
    print("gravado", OUT)


if __name__ == "__main__":
    main()
