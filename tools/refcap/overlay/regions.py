"""Junta arvore de janelas (uitree) + regras por classe (specs) numa lista de regioes em ORDEM DE PRIORIDADE do despachante do exe.

Despacho do mouse (0x4d4769/0x4d460b): a raiz entrega tudo a janela com captura ([+0x34], a tela/dialogo ativo); cada janela testa os
filhos na ordem 0..n-1 e o PRIMEIRO cujo retangulo contem o ponto recebe a mensagem e encerra a busca (mesmo que nao faca nada); se
nenhum filho contem o ponto, a propria janela trata (suas tabelas/mascaras). Logo: prioridade = busca em profundidade, filhos antes do
pai, e o retangulo inteiro de cada filho "sombreia" os irmaos seguintes e o pai.
"""
from __future__ import annotations

import numpy as np

import specs
from specs import Region

W, H = 1024, 768


def wname(vt):
    return specs.NAMES.get(vt, f"w{vt:x}")


def active_root(nodes):
    """janela que recebe o mouse: segue a cadeia de captura a partir da raiz"""
    by = {n["addr"]: n for n in nodes}
    cur = nodes[0] if nodes else None
    seen = set()
    while cur and cur["capture"] and cur["capture"] in by and cur["addr"] not in seen:
        nxt = by[cur["capture"]]
        if not nxt["kids"] and cur is not nodes[0]:
            break          # botao com captura = so o mouse em cima dele (captura de hover), nao uma tela modal
        seen.add(cur["addr"])
        cur = nxt
    return cur


def collect(r, nodes, errors=None, main=None):
    """-> (regioes em ordem de prioridade, janela ativa). Erros de leitura de uma classe nao derrubam as outras."""
    if main:
        specs.CTX["main"] = main
    by = {n["addr"]: n for n in nodes}
    top = active_root(nodes)
    out: list[Region] = []

    def visit(n, path):
        l, t, rr, b = n["abs"]
        if rr <= l or b <= t:
            return
        for k in n["kids"]:
            if k in by:
                visit(by[k], path + [wname(by[k]["vt"])])
        fn = specs.SPECS.get(n["vt"])
        own = []
        if fn:
            try:
                own = fn(r, n, nodes)
            except Exception as e:  # noqa: BLE001
                if errors is not None:
                    errors.append(f"{wname(n['vt'])}: {e}")
        base = "/".join(path)
        for g in own:
            g.id = f"{base}/{g.id}"
            g.owner = n["addr"]
            out.append(g)
        role = specs.ROLE.get(n["vt"], "container")
        wid = n.get("wid")
        out.append(Region(f"{base}#{wid}" if role != "container" else base, rects=[[l, t, rr, b]], kind="window", role=role,
                          src=f"janela vt {n['vt']:#x} @{n['addr']:#x}", owner=n["addr"]))

    if top:
        visit(top, [wname(top["vt"])])
    for i, g in enumerate(out):
        g.order = i
    return out, top


def label_map(regs, w=W, h=H):
    """indice (1..n) da regiao que vence em cada pixel (0 = nada); pinta da menor para a maior prioridade"""
    lab = np.zeros((h, w), np.int16)
    for g in reversed(regs):
        lab[g.bool_mask(w, h)] = g.order + 1
    return lab


def winner(regs, x, y):
    for g in regs:
        if g.contains(x, y):
            return g
    return None


def hover_from_memory(r, nodes):
    """variavel 'regiao sob o mouse' que o proprio jogo guarda (quando a classe tem uma), na janela ativa ou filhos"""
    out = {}
    for n in nodes:
        fn = specs.HOVER.get(n["vt"])
        if fn:
            try:
                out[wname(n["vt"])] = fn(r, n)
            except Exception:  # noqa: BLE001
                pass
    return out


def to_json(regs, top, screen):
    """formato de tools/refcap/hit_regions/<tela>.json"""
    items = []
    for g in regs:
        d = {"id": g.id, "order": g.order, "kind": g.kind, "role": g.role, "src": g.src, "text": g.text}
        if g.rects:
            d["rects"] = g.rects
        if g.mask is not None:
            ys, xs = np.nonzero(g.mask)
            d["mask_bbox"] = [int(xs.min()) + g.origin[0], int(ys.min()) + g.origin[1], int(xs.max()) + 1 + g.origin[0], int(ys.max()) + 1 + g.origin[1]]
            d["mask_pixels"] = int(g.mask.sum())
            d["mask_rle"] = rle(g.mask, g.origin)
        items.append(d)
    return {"screen": screen, "coords": "tela 1024x768; retangulos [esq, topo, dir, base] meio-abertos (PtInRect); order menor vence",
            "active_window": wname(top["vt"]) if top else None, "regions": items}


def rle(mask, origin):
    """mascara como corridas por linha: [[y, x0, x1], ...] em coordenadas de tela"""
    ox, oy = origin
    out = []
    for y in range(mask.shape[0]):
        row = mask[y]
        if not row.any():
            continue
        d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
        s, e = np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]
        out += [[y + oy, int(a) + ox, int(b) + ox] for a, b in zip(s, e)]
    return out
