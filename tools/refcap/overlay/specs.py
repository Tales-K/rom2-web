"""Regioes clicaveis por CLASSE de janela do allods2.exe (chave = vtable), lidas da memoria a cada quadro.

Cada funcao `fn(r, node, tree)` devolve uma lista de Region (coordenadas de TELA 1024x768, retangulos meio-abertos como PtInRect).
`node` = no de uitree.walk() (abs = retangulo de tela da janela). As rotinas do exe de onde saiu cada regra estao citadas.
Janelas sem funcao aqui viram uma regiao do proprio retangulo (papel em ROLE: botao, item, lista...; "inerte" = recebe o clique
do despachante 0x4d460b mas nao faz nada).
"""
from __future__ import annotations

import json
import os
import struct
from dataclasses import dataclass, field

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FRAME = (192, 144)                  # quadro 640x480 centralizado em 1024x768


@dataclass
class Region:
    id: str                          # nome estavel (tela/regiao)
    rects: list = field(default_factory=list)   # [[l,t,r,b], ...] (uniao) em coordenadas de tela
    mask: np.ndarray | None = None   # alternativa: mascara booleana...
    origin: tuple = (0, 0)           # ...posicionada em (x, y) da tela
    kind: str = "rect"               # rect | union | mask | window
    role: str = "action"             # action | hint (so dica) | inert (recebe e ignora) | container
    text: str = ""                   # dica/rotulo do original (quando conhecido)
    src: str = ""                    # de onde veio (rotina do exe / campo da memoria)
    owner: int = 0                   # endereco da janela dona
    order: int = 0                   # preenchido por regions.py: ordem de prioridade global (menor vence)

    def bool_mask(self, w=1024, h=768):
        m = np.zeros((h, w), bool)
        if self.mask is not None:
            x, y = self.origin
            mh, mw = self.mask.shape
            x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + mw, w), min(y + mh, h)
            if x1 > x0 and y1 > y0:
                m[y0:y1, x0:x1] = self.mask[y0 - y:y1 - y, x0 - x:x1 - x]
        for l, t, r, b in self.rects:
            m[max(t, 0):max(b, 0), max(l, 0):max(r, 0)] = True
        return m

    def contains(self, x, y):
        for l, t, r, b in self.rects:
            if l <= x < r and t <= y < b:
                return True
        if self.mask is not None:
            ox, oy = self.origin
            mh, mw = self.mask.shape
            if 0 <= x - ox < mw and 0 <= y - oy < mh:
                return bool(self.mask[y - oy, x - ox])
        return False


# ---------------------------------------------------------------------------------------------- utilitarios de memoria
def u32(r, a):
    return struct.unpack("<I", r.read(a, 4))[0]


def rect_at(r, a):
    return list(struct.unpack("<4i", r.read(a, 16)))


def ok_rect(rc, w=1024, h=768):
    l, t, rr, b = rc
    return -64 <= l < rr <= w + 64 and -64 <= t < b <= h + 64 and (rr - l) * (b - t) >= 4


def shift(rc, ox, oy):
    return [rc[0] + ox, rc[1] + oy, rc[2] + ox, rc[3] + oy]


def read_mask(r, bmp):
    """CBmp de 8 bits: bits = [bmp+0x10] + 8 (0x41e670); [bmp+0x10] = {largura, altura} (conferido 640x480 no menu)."""
    hdr = u32(r, bmp + 0x10)
    w, h = struct.unpack("<ii", r.read(hdr, 8))
    if not (0 < w <= 1024 and 0 < h <= 768):
        raise ValueError(f"mascara {w}x{h}?")
    return np.frombuffer(r.read(hdr + 8, w * h), np.uint8).reshape(h, w)


def mask_regions(mask, ox, oy, mapping, prefix, src, owner, texts=None):
    out = []
    for v, name in mapping.items():
        m = mask == v
        if m.any():
            out.append(Region(f"{prefix}{name}", mask=m, origin=(ox, oy), kind="mask", src=f"{src} valor {v:#x}", owner=owner,
                              text=(texts or {}).get(name, "")))
    return out


# ---------------------------------------------------------------------------------------------- telas com mascara
# menu principal (vtable 0x5cec48): 0x4a7d0d: mascara [this+0xd0], 640 px por linha, valor 0x80+16k -> botao k (salto 0x4a80cb/0x4a80a7),
# botao sob o mouse = [this+0xec] (-1 nenhum), apertado = [this+0xf4]
# nome = botao desenhado naquela area (conferido pela area em pixels de cada valor contra menu/hit.png do nosso)
MENU_NAMES = ["new_game", "multiplayer", "cut_scenes", "credits", "load_game", "server", "hall_of_fame", "exit"]
CTX = {"main": None}               # janela principal (vtable 0x5ce0d8), preenchida por regions.collect


def menu(r, n, tree):
    m = read_mask(r, u32(r, n["addr"] + 0xD0))
    x, y = n["abs"][:2]
    return mask_regions(m, x, y, {0x80 + 16 * k: MENU_NAMES[k] for k in range(8)}, "", "0x4a7d0d [this+0xd0]", n["addr"])


def menu_hover(r, n):
    k = struct.unpack("<i", r.read(n["addr"] + 0xEC, 4))[0]
    return MENU_NAMES[k] if 0 <= k < 8 else ""


# criacao, etapa A (0x5cb998): 0x434d74 mascara [this+0x6c] (640/linha, local ao quadro). Movimento 0x434f15: 0x14/0x28/0x3c ->
# dificuldade k=0..2 (+0x20c), 0x50/0x64/0x78/0x8c -> vitral k=0..3 (+0x208). Clique 0x436d48 (salto 0x437230/0x437208): os mesmos +
# 0xa0 -> 0x437955 e 0xb4 -> 0x437829 (botoes so de clique, sem realce no movimento); demais valores -> filhos (0x4dc5ca)
CHARGEN_A = {0x14: "level_0", 0x28: "level_1", 0x3c: "level_2", 0x50: "win_0", 0x64: "win_1", 0x78: "win_2", 0x8c: "win_3",
             0xA0: "btn_a0", 0xB4: "btn_b4"}


def chargen_a(r, n, tree):
    m = read_mask(r, u32(r, n["addr"] + 0x6C))
    x, y = n["abs"][:2]
    return mask_regions(m, x, y, CHARGEN_A, "", "0x434f15/0x436d48 [this+0x6c]", n["addr"])


# criacao, etapa B, centro (0x5cb630): 0x42d1a3: PtInRect no retangulo do PAI ([this+0x5c]+8), mascara PROPRIA [this+0x64],
# indice = y*largura + x - 0xa0 (x, y locais ao pai: a mascara de 320 px comeca 160 px a direita), valor comparado com os bytes
# [this+0x104..0x107] -> coluna de arma i (0..3); realce +0x10c[i] bit 2
def chargen_b_center(r, n, tree):
    parent = u32(r, n["addr"] + 0x5C)
    m = read_mask(r, u32(r, n["addr"] + 0x64))
    vals = r.read(n["addr"] + 0x104, 4)
    pnode = next((p for p in tree if p["addr"] == parent), None)
    px, py = (pnode or n)["abs"][:2]
    return mask_regions(m, px + 0xA0, py, {v: f"weapon_{i}" for i, v in enumerate(vals)}, "", "0x42d1a3 [this+0x64]", n["addr"])


# cidades (0x5cfac8 Plagat, 0x5cfb78 acampamento, 0x5cfc28 Kaarg): vfunc +0x94 = 0x4cd8b7: [this+0x6c] mascara 640/linha; valor ->
# bit (salto 0x4cd9f1/0x4cd9c9); regiao sob o mouse (ultimo movimento) = [this+0xb4] (0x4cdbea)
TOWN_BITS = {0x90: 1, 0x80: 2, 0xC0: 4, 0xA0: 8, 0xB0: 0x10, 0x60: 0x200, 0x20: 0x400, 0x40: 0x800, 0x50: 0x1000}
TOWN_NAMES = {1: "shop", 2: "inn", 4: "trainer", 8: "gate", 0x10: "statue", 0x200: "spot_200", 0x400: "spot_400", 0x800: "spot_800",
              0x1000: "spot_1000"}


def town(r, n, tree):
    if u32(r, n["addr"] + 0x6C) == 0:
        return []
    m = read_mask(r, u32(r, n["addr"] + 0x6C))
    x, y = n["abs"][:2]
    regs = mask_regions(m, x, y, {v: TOWN_NAMES[b] for v, b in TOWN_BITS.items()}, "", "0x4cd8b7 [this+0x6c]", n["addr"])
    if n["vt"] == 0x5CFAC8:
        # Plagat: o clique 0x4cace7 so trata os bits 1..0x10; os pixels soltos de 0x20/0x40/0x50/0x60 da mascara viram 0x200.. e nao agem
        for g in regs:
            if g.id.startswith("spot_"):
                g.role = "inert"
    return regs


def town_hover(r, n):
    b = struct.unpack("<i", r.read(n["addr"] + 0xB4, 4))[0]
    return TOWN_NAMES.get(b, "")


# ---------------------------------------------------------------------------------------------- tabelas de RECT
def table(r, n, off, count, stride=16, origin=None, prefix="r", role="action", src=""):
    ox, oy = origin if origin is not None else n["abs"][:2]
    out = []
    for i in range(count):
        rc = rect_at(r, n["addr"] + off + stride * i)
        if ok_rect(rc, 1024, 768):
            out.append(Region(f"{prefix}{i}", rects=[shift(rc, ox, oy)], role=role, src=f"{src} [this+{off + stride * i:#x}]", owner=n["addr"]))
    return out


def table_auto(r, n, off, count, stride=16, prefix="r", src="", names=None):
    """tabela cujo referencial (janela ou quadro) nao foi decifrado: escolhe o que poe todos os retangulos DENTRO da janela"""
    l, t, rr, b = n["abs"]
    rcs = [rect_at(r, n["addr"] + off + stride * i) for i in range(count)]
    rcs = [rc for rc in rcs if ok_rect(rc)]
    for ox, oy, tag in ((l, t, "janela"), (FRAME[0], FRAME[1], "quadro")):
        if rcs and all(l <= rc[0] + ox and rc[2] + ox <= rr and t <= rc[1] + oy and rc[3] + oy <= b for rc in rcs):
            break
    else:
        ox, oy, tag = l, t, "janela?"
    out = []
    for i, rc in enumerate(rcs):
        out.append(Region((names[i] if names and i < len(names) else f"{prefix}{i}"), rects=[shift(rc, ox, oy)],
                          src=f"{src} [this+{off + stride * i:#x}] ({tag})", owner=n["addr"]))
    return out


# botoes da coluna direita (taverna 0x5ce4f0: 0x497123; criacao B 0x5cb5b8: 0x42ab40): [this+0x90+16i], i<3, em coordenadas do QUADRO
# (o ponto e convertido antes; conferido no rastreio: (484,44,624,90) testado com o cursor em 745,255)
def right_buttons(names):
    def fn(r, n, tree):
        regs = table(r, n, 0x90, 3, origin=FRAME, prefix="", src="0x42ab40/0x497123")
        for g, nm in zip(regs, names):
            g.id = nm
        return regs
    return fn


def carray_rects(r, base):
    """CArray<RECT>: +4 dados, +8 quantidade"""
    data, cnt = struct.unpack("<Ii", r.read(base + 4, 8))
    if not (0 <= cnt <= 64) or not data:
        return []
    return [list(x) for x in struct.iter_unpack("<4i", r.read(data, 16 * cnt))]


# taverna, cartoes (0x5ce568, clique 0x499367): se a lista de frequentadores do pai ([pai+0x114], CMap) nao esta vazia, o cartao k
# (k < quantidade) = [this+0x60 + 0x60*(k/6) + 16*(k%6)]; senao os mercenarios ([pai+0x124] CArray, +8 = quantidade) =
# [this+0x180 + 0x30*(k/3) + 16*(k%3)]. Retangulos no QUADRO. (Modo [principal+0x5d8]==2, rede: k < soma de [pai+0xc0]/[pai+0xe8].)
def inn_cards(r, n, tree):
    parent = u32(r, n["addr"] + 0x5C)
    mode = struct.unpack("<i", r.read(CTX["main"] + 0x5D8, 4))[0] if CTX["main"] else 0
    npat = 0
    if mode == 2:   # 0x4993c4: k < tamanho([pai+0xc0]) + tamanho([pai+0xe8]) (CArray: +8 = quantidade)
        npat = struct.unpack("<i", r.read(parent + 0xC0 + 8, 4))[0] + struct.unpack("<i", r.read(parent + 0xE8 + 8, 4))[0]
    else:
        pmap = u32(r, parent + 0x114)
        if pmap:
            npat = struct.unpack("<i", r.read(pmap + 0x10, 4))[0]      # CObList interno (+4) -> m_nCount (+0xc)
    if not (0 <= npat <= 18):
        npat = 0
    out = []
    if npat:
        for k in range(npat):
            rc = rect_at(r, n["addr"] + 0x60 + 0x60 * (k // 6) + 16 * (k % 6))
            out.append(Region(f"card_{k}", rects=[shift(rc, *FRAME)], src="0x499367 [this+0x60+0x60*(k/6)+16*(k%6)]"))
    else:
        nm = struct.unpack("<i", r.read(parent + 0x124 + 8, 4))[0]
        for k in range(max(0, min(nm, 9))):
            rc = rect_at(r, n["addr"] + 0x180 + 0x30 * (k // 3) + 16 * (k % 3))
            out.append(Region(f"merc_{k}", rects=[shift(rc, *FRAME)], src="0x499367 [this+0x180+0x30*(k/3)+16*(k%3)]"))
    return out


# taverna, faixa esquerda (0x5ce478): dica 0x495bfd testa (0,0,160,238) local (retrato do frequentador)
def inn_left(r, n, tree):
    x, y = n["abs"][:2]
    return [Region("portrait", rects=[[x, y, x + 160, y + 238]], role="hint", src="0x495bfd")]


# criacao B, ficha (0x5cb4c8; dica 0x429b01, clique 0x4296f2): rotulos dos 4 atributos [this+0x64+16i], [this+0xa4] (pontos livres),
# 3 botoes por linha i<4: [this+0xb4+0x30i], [this+0xc4+0x30i], [this+0xd4+0x30i]; locais a janela
def chargen_b_stats(r, n, tree):
    out = [setattr(g, "role", "hint") or g for g in table(r, n, 0x64, 4, prefix="attr_label", src="0x429b01")]
    out += [setattr(g, "role", "hint") or g for g in table(r, n, 0xA4, 1, prefix="points", src="0x429b01")]
    # 0x4296f2 devolve (linha<<8)|coluna; o clique 0x4299fb so age com coluna 1 (+) e 2 (-): a caixa do valor (coluna 0) e so dica
    attrs = ["body", "agility", "mind", "spirit"]
    for col, (off, nm, role) in enumerate(((0xB4, "value", "hint"), (0xC4, "plus", "action"), (0xD4, "minus", "action"))):
        for g in table(r, n, off, 4, stride=0x30, prefix="", src="0x4296f2"):
            g.id, g.role = f"{nm}_{attrs[int(g.id)]}", role
            out.append(g)
    return out


# mapa-mundi (0x5cd760). Movimento (vtable[19] 0x471679 -> 0x4716aa): o local ESCOLHIDO e o mais proximo do cursor entre TODOS os locais
# disponiveis (lista do Scenario.dll via [0x62715c]; distancia^2 minima, sem limite: 0x7fffffff), guardado em [this+0x10c]/[+0x110];
# o atual fica em [+0x104]/[+0x108]. Clique (0x471918): viaja para o escolhido. Ou seja: a janela inteira e clicavel, dividida em
# celulas de Voronoi dos locais (conferido na memoria em 6 pontos: kaarg_30). A dica 0x471017 usa outra tabela ([this+0xb8], vazia aqui).
def dll_locations(r):
    base = u32(r, 0x62729C) - 0x1CFD
    lst = base + 0x35F90                     # CPtrList: +4 cabeca, +0xc quantidade; no = {prox, ant, dado}
    head, _, cnt = struct.unpack("<IIi", r.read(lst + 4, 12))
    out, node = [], head
    for _ in range(max(0, min(cnt, 64))):
        if not node:
            break
        nxt, _, data = struct.unpack("<III", r.read(node, 12))
        t, i, x, y = struct.unpack("<4i", r.read(data, 16))
        out.append((t, i, x, y))
        node = nxt
    return out


def globalmap(r, n, tree):
    x0, y0, x1, y1 = n["abs"]
    cur = struct.unpack("<2i", r.read(n["addr"] + 0x104, 8))
    locs = [(t, i, x, y) for t, i, x, y in dll_locations(r) if 0 <= x < 640 and 0 <= y < 480]
    if not locs:
        return []
    w, h = x1 - x0, y1 - y0
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.stack([(xx - x) ** 2 + (yy - y) ** 2 for _, _, x, y in locs])
    near = d.argmin(0)                        # empate: o 1o da lista (cmp jge mantem o anterior)
    out = []
    for k, (t, i, x, y) in enumerate(locs):
        here = (x, y) == tuple(cur)
        out.append(Region(f"{'town' if t == 2 else 'mission'}_{i}" + ("_here" if here else ""), mask=near == k, origin=(x0, y0), kind="mask",
                          role="cond" if here else "action", src=f"0x4716aa Voronoi do local ({x},{y})", owner=n["addr"]))
    return out


# painel do heroi (0x5cef00, 160x242 em 672,382 nas cidades): 0x4ae232/0x4aebc8 (notes/hitareas.md): livro, olho, gemas
def hero_panel(r, n, tree):
    x, y = n["abs"][:2]
    defs = [("book", (0, 0, 28, 36), "8|9"), ("eye", (128, 0, 160, 36), "13|12"), ("prev_hero", (1, 205, 33, 237), "52"),
            ("next_hero", (119, 205, 151, 237), "53")]
    return [Region(f"panel_{k}", rects=[shift(list(rc), x, y)], src="0x4ae232", owner=n["addr"], text=t) for k, rc, t in defs]


# loja: prateleiras [cena+0x60+16i] i<4 e lojista [cena+0xe0] relativos ao QUADRO (0x4bbfa6/0x4c3036); o resto (celulas, setas,
# plaquetas) vem das tabelas ja medidas em tools/refcap/shop_hit_regions.json (notes/hitareas.md)
SHOP = json.load(open(os.path.join(HERE, "..", "shop_hit_regions.json"), encoding="utf-8"))
SHOP_SCENE_VT = {0x5cf398: "plagat", 0x5cf570: "druids", 0x5cf6b8: "kaarg"}
SHOP_GROUP_WINDOW = {"menu": 0x5cf458, "panel": 0x5cef00}


def shop_scene(r, n, tree):
    regs = table(r, n, 0x60, 4, origin=FRAME, prefix="shelf", src="0x4bbfa6")
    k = rect_at(r, n["addr"] + 0xE0)
    if ok_rect(k):
        regs.append(Region("keeper", rects=[shift(k, *FRAME)], role="hint", src="0x4c3036 [this+0xe0]", owner=n["addr"], text="61"))
    return regs


def shop_child(prefixes):
    """celulas/setas/plaquetas: retangulos do quadro (shop_hit_regions.json, por prefixo do id)"""
    def fn(r, n, tree):
        out = []
        for d in SHOP["common"]:
            if d["id"].startswith(tuple(prefixes)):
                # celulas e setas so agem com item / seta acesa (notes/hitareas.md): papel "cond" (condicional)
                cond = d["id"].startswith(("grid_", "bar_", "table_"))
                out.append(Region(d["id"], rects=[shift(rc, *FRAME) for rc in d["rects"]], kind=d["type"], src="shop_hit_regions.json",
                                  owner=n["addr"], text=str(d.get("text") or ""), role="cond" if cond else "action"))
        return out
    return fn


# ---------------------------------------------------------------------------------------------- papeis das janelas sem funcao
ROLE = {
    0x5cfe58: "action", 0x5cbed8: "action", 0x5cce78: "action", 0x5ccdf8: "action", 0x5cccf8: "action",   # botoes/itens/caixas
    # campos de texto: a janela recebe o clique, mas no Server/Save o clique nao focaliza nem move o cursor (medido: srv_field_typed,
    # town_save_*): papel "inert"; o nome da criacao (0x5cb920) fica "action" (o nosso liga a edicao no clique; nao medido no original)
    0x5cfed0: "inert", 0x5cb920: "action",
    0x5cbd38: "action", 0x5cffc8: "action", 0x5d00e8: "action",  # listas e barras de rolagem
    0x5cfd50: "inert", 0x5cfdc8: "inert",                       # rotulos / texto da janela de dica
    0x5cb540: "hint", 0x5ce478: "inert", 0x5cb730: "hint",
    0x5cbb88: "action",                                         # creditos: clique proprio 0x43bc95 na janela inteira                        # faixa so com dica / faixa esquerda da taverna
}
NAMES = {
    0x5cec48: "menu", 0x5cb998: "chargen_a", 0x5cb6a8: "chargen_b", 0x5cb4c8: "chargen_b_stats", 0x5cb540: "chargen_b_bar",
    0x5cb5b8: "chargen_b_buttons", 0x5cb630: "chargen_b_center", 0x5cef00: "hero_panel", 0x5cfac8: "town_plagat", 0x5cfb78: "town_druids",
    0x5cfc28: "town_kaarg", 0x5ce5f0: "inn_plagat", 0x5ce680: "inn_druids", 0x5ce798: "inn_kaarg", 0x5ce478: "inn_left", 0x5ce4f0: "inn_buttons",
    0x5ce568: "inn_cards", 0x5cf300: "shop", 0x5cf0c0: "shop_grid", 0x5cf180: "shop_bar", 0x5cf240: "shop_table", 0x5cf398: "shop_scene_plagat",
    0x5cf570: "shop_scene_druids", 0x5cf6b8: "shop_scene_kaarg", 0x5cf458: "shop_plaques", 0x5cd760: "globalmap", 0x5cd288: "hall_of_fame",
    0x5d0568: "tip", 0x5cfdc8: "tip_text", 0x5cfe58: "button", 0x5ccdf8: "checkbox", 0x5cbed8: "button2", 0x5cce78: "menu_item",
    0x5cccf8: "toggle", 0x5cfed0: "edit", 0x5cb920: "name_edit", 0x5cbd38: "list", 0x5cffc8: "list2", 0x5d00e8: "scrollbar", 0x5cfd50: "label",
    0x5cbdc8: "dlg_load", 0x5cbe50: "dlg_save", 0x5cbcb0: "dlg_options", 0x5cc0e8: "dlg_abort", 0x5cc060: "dlg_escmenu", 0x5cbf50: "dlg_escmenu_m",
    0x5cc8a0: "dlg_server", 0x5cd008: "dlg_cutscenes", 0x5cf620: "shop_kaarg", 0x5cf4d8: "shop_druids", 0x5cb898: "mp_newchar",
    0x5cb730: "mp_left", 0x5cb7a8: "mp_buttons", 0x5cb820: "mp_center", 0x5ce710: "inn_cards", 0x5ce828: "inn_cards",
    0x5cf768: "shop_grid", 0x5cf828: "shop_grid", 0x5cbb88: "credits", 0x5d02e8: "talk", 0x5cb088: "map_view", 0x5ced98: "right_panel", 0x5cfcd8: "root",
}

SPECS = {
    0x5cec48: menu, 0x5cb998: chargen_a, 0x5cb630: chargen_b_center,
    0x5cb5b8: right_buttons(["accept", "reset", "back"]), 0x5ce4f0: right_buttons(["hire", "talk", "exit"]),
    0x5ce568: inn_cards, 0x5ce710: inn_cards, 0x5ce828: inn_cards, 0x5ce478: inn_left, 0x5cb4c8: chargen_b_stats, 0x5cd760: globalmap,
    0x5cfac8: town, 0x5cfb78: town, 0x5cfc28: town,
    0x5cef00: hero_panel,
    0x5cf398: shop_scene, 0x5cf570: shop_scene, 0x5cf6b8: shop_scene,
    0x5cf0c0: shop_child(["grid_"]), 0x5cf768: shop_child(["grid_"]), 0x5cf828: shop_child(["grid_"]),   # grade (Plagat/Kaarg/acamp.)
    0x5cf180: shop_child(["bar_"]), 0x5cf240: shop_child(["table_"]),
    0x5cf458: shop_child(["undo", "buy", "sell", "exit"]),
    # Multiplayer / New Character: botoes da direita (0x5cb7a8, clique 0x42f9d1 -> 0x42fe09: [this+0x98+16i], i<4);
    # centro (0x5cb820, clique 0x430e1d): [this+0x90] e [this+0x80] (+ linhas da lista em 0x430f2b, nao decifradas)
    0x5cb7a8: lambda r, n, tree: table_auto(r, n, 0x98, 4, prefix="mp_btn", src="0x42fe09"),
    0x5cb820: lambda r, n, tree: (table_auto(r, n, 0x80, 2, prefix="mp_area", src="0x430e1d", names=["scroll_80", "scroll_90"]) +
                                  [setattr(g, "role", "cond") or g for g in
                                   table_auto(r, n, 0x70, 1, src="0x430f2b (linhas: altura de [this+0x60], 1a = [this+0xa0])",
                                              names=["char_list"])]),
    # hall da fama (0x5cd288): 0x45c023/0x45bf50 testam so o selo Ok = [this+0xa8] + canto da janela; apertado = +0xc4
    0x5cd288: lambda r, n, tree: [setattr(g, "id", "ok") or g for g in table(r, n, 0xA8, 1, src="0x45c023")],
}
HOVER = {0x5cec48: menu_hover, 0x5cfac8: town_hover, 0x5cfb78: town_hover, 0x5cfc28: town_hover}
