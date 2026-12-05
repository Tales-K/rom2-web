"""Gera (idempotente) os cenarios da LOJA (livro de magias, olho/ficha, botoes) em tools/refcap/scenarios.json (frente SHOP-FIDELIDADE, 19/10).

    python tools/refcap/shop_specs.py
    python tools/refcap/original/run_city.py --prefix shop_    # captura o ORIGINAL (estados plagat_start/plagat_mage/kaarg_mage/druids_mage)
    python tools/refcap/run_all.py --only <ids> -- --out docs/COMPARE/shop

Campos como em city_specs.py (`orig` = {state, start:"shop", post}); `hero: "mage"` = heroi mago "Gildarius" do nosso lado.
Coordenadas = pixels do cliente 1024x768 (arte 640x480 + deslocamento 192,144).
"""
from __future__ import annotations

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SC = os.path.join(HERE, "scenarios.json")
AWAY = [1000, 750]
BOOK, EYE = [686, 406], [814, 402]
HEAL, SHIELD = [367, 472], [481, 510]
BODY, FIRE, SPEED = [690, 432], [690, 560], [735, 600]
Q = [["key", "q"], ["wait", 0.7]]
EYE_CLICK = [["click", *EYE], ["wait", 0.7]]
ROI_PANEL = [656, 380, 832, 624]
ROI_BOOK = [192, 440, 832, 540]
ROI_SHOP = [192, 144, 832, 624]

TOWNS = {
    "plagat": dict(campaign=None, town=1, fighter="plagat_start", mage="plagat_mage"),
    "kaarg": dict(campaign={"done": [10, 20], "town": 2, "stage": 30}, town=2, fighter="kaarg_30", mage="kaarg_mage"),
    "druids": dict(campaign={"done": [10, 20, 30, 40, 50], "town": 3, "stage": 60}, town=3, fighter="druids_60", mage="druids_mage"),
}


def sc(id, desc, town="plagat", hero="mage", pre=None, mouse=None, press=False, post=None, roi=None, wait_ms=900):
    t = TOWNS[town]
    d = {"id": id, "desc": desc, "enter": "shop", "town": t["town"]}
    if t["campaign"]:
        d["campaign"] = t["campaign"]
    if hero == "mage":
        d["hero"] = "mage"
    d["orig"] = {"state": t["mage"] if hero == "mage" else t["fighter"], "start": "shop", **({"post": post} if post else {})}
    if pre:
        d["pre"] = pre
    d["mouse"] = mouse or AWAY
    if press:
        d["press"] = True
    d["wait_ms"] = wait_ms
    d["roi"] = roi or ROI_SHOP
    return d


def build():
    out = []
    # ---- Plagat, herói mago (o único com magias): botões livro/olho, livro aberto, ficha
    out.append(sc("shop_mage_default", "Loja de Plagat, mago: estado inicial (livro fechado, imagem)"))
    out.append(sc("shop_mage_hover_book", "Plagat/mago: mouse sobre o livro (etiqueta Open Spellbook)", mouse=BOOK))
    out.append(sc("shop_mage_hover_eye", "Plagat/mago: mouse sobre o olho (etiqueta Switch to Stats)", mouse=EYE))
    out.append(sc("shop_mage_press_book", "Plagat/mago: botao esquerdo APERTADO sobre o livro (sem soltar)", mouse=BOOK, press=True))
    out.append(sc("shop_mage_press_eye", "Plagat/mago: botao esquerdo APERTADO sobre o olho (sem soltar)", mouse=EYE, press=True))
    out.append(sc("shop_mage_book", "Plagat/mago: livro de magias aberto (tecla Q), mouse no canto", pre=Q, post=Q, roi=ROI_BOOK))
    out.append(sc("shop_mage_book_hover_book", "Plagat/mago: livro aberto, mouse sobre o botao (Close Spellbook)", pre=Q, mouse=BOOK, post=Q))
    out.append(sc("shop_mage_book_hover_heal", "Plagat/mago: livro aberto, mouse sobre Heal", pre=Q, mouse=HEAL, post=Q))
    out.append(sc("shop_mage_book_hover_shield", "Plagat/mago: livro aberto, mouse sobre Shield", pre=Q, mouse=SHIELD, post=Q))
    out.append(sc("shop_mage_stats", "Plagat/mago: ficha do heroi (clique no olho), mouse no canto", pre=EYE_CLICK, post=EYE_CLICK, roi=ROI_PANEL))
    out.append(sc("shop_mage_stats_hover_eye", "Plagat/mago: ficha aberta, mouse sobre o olho (Switch to Picture)", pre=EYE_CLICK, mouse=EYE, post=EYE_CLICK))
    out.append(sc("shop_mage_stats_hover_body", "Plagat/mago: ficha aberta, mouse sobre BODY", pre=EYE_CLICK, mouse=BODY, post=EYE_CLICK))
    out.append(sc("shop_mage_stats_hover_fire", "Plagat/mago: ficha aberta, mouse sobre a habilidade Fire", pre=EYE_CLICK, mouse=FIRE, post=EYE_CLICK))
    out.append(sc("shop_mage_stats_hover_speed", "Plagat/mago: ficha aberta, mouse sobre SPEED", pre=EYE_CLICK, mouse=SPEED, post=EYE_CLICK))
    out.append(sc("shop_mage_stats_book", "Plagat/mago: ficha e livro abertos ao mesmo tempo", pre=EYE_CLICK + Q, post=Q + EYE_CLICK))
    out.append(sc("shop_mage_key_tab", "Plagat/mago: tecla Tab alterna para a ficha", pre=[["key", "tab"], ["wait", 0.7]], post=[["key", "tab"], ["wait", 0.7]], roi=ROI_PANEL))
    # ---- guerreiro: o livro abre vazio? a ficha tem outra grade
    out.append(sc("shop_fighter_book", "Plagat/guerreiro: livro aberto (Q): sem magias", hero="fighter", pre=Q, post=Q, roi=ROI_BOOK))
    out.append(sc("shop_fighter_stats", "Plagat/guerreiro: ficha (clique no olho)", hero="fighter", pre=EYE_CLICK, post=EYE_CLICK, roi=ROI_PANEL))
    # ---- Kaarg e acampamento druida, mago
    for town in ("kaarg", "druids"):
        out.append(sc(f"shop_mage_{town}", f"{town}/mago: loja, estado inicial", town=town))
        out.append(sc(f"shop_mage_{town}_book", f"{town}/mago: livro aberto (Q)", town=town, pre=Q, post=Q, roi=ROI_BOOK))
        out.append(sc(f"shop_mage_{town}_stats", f"{town}/mago: ficha (clique no olho)", town=town, pre=EYE_CLICK, post=EYE_CLICK, roi=ROI_PANEL))
    # ---- Kaarg: prateleira 3 (armas, ao lado da forja) escolhida: o fogo sobe ao laço 12..17 e o exe desenha o conjunto fire/select
    # (0x4c2a2c/0x4c2df2); o post volta à prateleira 0 e espera a rampa descer
    out.append(sc("shop_mage_kaarg_shelf3", "kaarg/mago: prateleira 3 (armas) escolhida, fogo realçado (fire/select)", town="kaarg",
                  pre=[["click", 600, 279], ["wait", 3.0]], post=[["click", 391, 250], ["wait", 3.0]]))
    # ---- etiqueta de item (F4 parte 5, #15): o estoque do original é sorteado a cada entrada, então compara-se o FORMATO das linhas
    # (célula 0,0 da grade = (233,215); prateleiras de Plagat: 0 armaduras (592,344), 1 armas (413,344), 3 livros/pergaminhos/poções (432,199))
    out.append(sc("shop_hover_grid0", "Plagat/guerreiro: mouse sobre a 1a celula da grade (escudo): etiqueta do item", hero="fighter", mouse=[233, 215]))
    out.append(sc("shop_hover_weapon", "Plagat/guerreiro: prateleira 1 (armas), mouse sobre a 1a celula: etiqueta com dano", hero="fighter",
                  pre=[["click", 413, 344], ["wait", 1.5]], mouse=[233, 215], post=[["click", 592, 344], ["wait", 1.5]]))
    out.append(sc("shop_mage_shelf3", "Plagat/mago: prateleira 3 (livros, pergaminhos, pocoes): precos nas plaquetas, mouse na 1a celula",
                  pre=[["click", 432, 199], ["wait", 1.5]], mouse=[233, 215], post=[["click", 592, 344], ["wait", 1.5]]))
    out.append(sc("shop_mage_shelf3_cell3", "Plagat/mago: prateleira 3, mouse sobre a celula (1,1)",
                  pre=[["click", 432, 199], ["wait", 1.5]], mouse=[313, 295], post=[["click", 592, 344], ["wait", 1.5]]))
    # ---- prateleira mágica de Plagat (2, cajados encantados por 0x526b5d; clique em 576,199): a etiqueta com os efeitos do encantamento
    for k, (mx, my) in enumerate([(233, 215), (313, 215), (233, 295)]):
        out.append(sc(f"shop_mage_shelf2_cell{k}", f"Plagat/mago: prateleira 2 (magica), mouse na celula {k}: etiqueta do item encantado",
                      pre=[["click", 576, 199], ["wait", 1.5]], mouse=[mx, my], post=[["click", 592, 344], ["wait", 1.5]]))
    # ---- clique × arrastar (#14): a 1a célula da grade (233,215), a 1a da mesa (264,487); o post desfaz (Undo em 744,194)
    UNDO = [["click", 744, 194], ["wait", 1.0]]
    out.append(sc("shop_click_grid", "Plagat/guerreiro: um clique na 1a celula da grade (vai para a mesa?)", hero="fighter",
                  pre=[["click", 233, 215], ["wait", 1.0]], post=UNDO))
    out.append(sc("shop_dblclick_grid", "Plagat/guerreiro: duplo clique na 1a celula da grade", hero="fighter",
                  pre=[["dblclick", 233, 215], ["wait", 1.0]], post=UNDO))
    out.append(sc("shop_click_table", "Plagat/guerreiro: arrasta a 1a celula da grade para a mesa e da um clique nela (volta?)", hero="fighter",
                  pre=[["drag", 233, 215, 264, 487], ["wait", 1.0], ["click", 264, 487], ["wait", 1.0]], post=UNDO))
    # ---- mapas de acerto do NOSSO (recipes.mjs shopHitDump); sem `orig`: o original vem de shop_hit_extract.py
    for t in ("plagat", "kaarg", "druids"):
        out.append({"id": f"shop_hit_{t}", "desc": f"mapa de acerto da loja de {t} (nome da regiao em cada pixel 640x480): refs/ours/shop_hit_{t}.hit.json"})
    return out


def main():
    d = json.load(open(SC, encoding="utf-8"))
    new = build()
    ids = {s["id"] for s in new}
    d["scenarios"] = [s for s in d["scenarios"] if s["id"] not in ids] + new
    json.dump(d, open(SC, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"{len(new)} cenarios gerados; total {len(d['scenarios'])}")


if __name__ == "__main__":
    main()
