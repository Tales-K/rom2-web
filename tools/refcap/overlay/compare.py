"""Coincidencia das areas clicaveis ORIGINAL x NOSSO, por tela e por regiao (quadro 640x480; a missao na tela inteira, `FULL`).

    python compare.py [tela ...]

Entradas: tools/refcap/hit_regions/<tela>.json (session.py, memoria do original) e refs/ours/hit/<tela>.hit.json (receita hitmap do nosso).
Saidas: docs/COMPARE/overlay/report.md, report.json e <tela>_diff.png (original anotado | nosso anotado | diferenca:
verde = mesma regiao, vermelho = so o original clica, azul = so o nosso clica, amarelo = os dois clicam mas regioes diferentes).

Pareamento: cada regiao do original e casada com a regiao do nosso que mais cobre seus pixels (e vice-versa); varias regioes do nosso
podem cair numa so do original (ex.: linhas de uma lista = a janela da lista). Categorias do relatorio:
 (a) clicavel no original e nao no nosso; (b) clicavel no nosso e nao no original; (c) forma/limites diferentes (IoU e deslocamento das
bordas em px); (d) prioridade: pixels onde os dois clicam mas a regiao vencedora difere (sobreposicao resolvida diferente).
Regioes so-dica do original (papel hint) sao listadas a parte: o mapa do nosso so tem clique.
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import hitcmp  # noqa: E402

OUT = os.path.join(hitcmp.ROOT, "docs", "COMPARE", "overlay")
SCREENS = ["menu", "menu_load", "menu_server", "menu_cutscenes", "menu_hall", "mp_newchar", "chargen_a", "chargen_b", "town_plagat",
           "town_kaarg", "town_druids", "town_esc", "town_esc_save", "town_esc_load", "town_esc_options", "town_esc_abort", "inn_plagat",
           "inn_kaarg", "shop_plagat", "shop_kaarg", "shop_druids", "globalmap", "menu_credits", "mp_chargen_a",
           "town_talk", "inn_talk", "town_kaarg_talk", "mission_hud"]
# telas comparadas na tela inteira (1024x768): papeis aceitos e os conteineres genericos que nao contam (o fundo de tudo)
FULL = {"mission_hud": {"roles": ("action", "container"), "skip": ("root", "right_panel")}}
MIN_PX = 4   # abaixo disso e ruido de mascara (registrado a parte)
# concordância ANTES das correções desta frente (1ª comparação, 19/10; menu_server/save contavam o campo de texto como ação)
BEFORE = {"menu": 100.0, "menu_load": 89.92, "menu_server": 39.86, "menu_cutscenes": 88.46, "menu_hall": 32.44, "mp_newchar": 23.98,
          "chargen_a": 77.87, "chargen_b": 87.28, "town_plagat": 99.55, "town_kaarg": 100.0, "town_druids": 100.0, "town_esc": 93.33,
          "town_esc_save": 78.13, "town_esc_load": 89.92, "town_esc_options": 83.61, "town_esc_abort": 93.33, "inn_plagat": 86.85,
          "inn_kaarg": 53.77, "shop_plagat": 98.33, "shop_kaarg": 98.12, "shop_druids": 97.79, "globalmap": 0.0}
NOT_VERIFIED = [
    "AÇÃO de cada área (só a área é comparada): livro/olho/gemas do painel do herói na taverna, criação B e New Character recebem o clique "
    "no nosso mas não fazem nada (no original abrem livro/ficha; não capturado); ornamentos do New Character (rolar lista?) idem.",
    "Formas internas das barras de rolagem/listas do original (0x4dade4 e linhas por aritmética): comparadas como janela inteira; o efeito do "
    "clique no trilho do nosso (página) é inferido.",
    "Campos de texto (Server, Save): no original a janela recebe o clique sem efeito visível (papel inerte); o nome da criação conta como ação.",
    "Células e setas da loja, linhas da lista de personagens e o local atual do mapa-múndi: clique CONDICIONAL (só com item/seta acesa/linha "
    "existente), fora da conta.",
    "Taverna de Kaarg: o nosso tem 4 frequentadores e o original (save derivado kaarg_30) 3 — diferença de CONTEÚDO da campanha, não de geometria.",
    "Telas não visitadas no original: menu_load_delete (confirmação), mp_chargen_b, inn_druids (save druids_60 derruba o exe na taverna), "
    "Uimoir (viagem automática), Options do menu principal (não existe). Missão: só o HUD com o herói selecionado (mission_hud, tela inteira; "
    "janelas e retângulos do 0x4ae232, sem as células do inventário/livro e a fala).",
    "Dicas (hover sem clique) do original aparecem listadas por tela, mas o nosso mapa só registra clique: as dicas do nosso não foram comparadas.",
]


def bbox(m):
    ys, xs = np.nonzero(m)
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1] if len(xs) else None


def analyse(screen):
    fu = FULL.get(screen)
    full = fu is not None
    o, on, ro, od = hitcmp.orig_map(screen, roles=fu["roles"] if fu else ("action",), full=full, skip=fu["skip"] if fu else ())
    oh, _, _, _ = hitcmp.orig_map(screen, roles=("hint", "cond"), full=full)
    a, an = hitcmp.ours_map(screen, full=full)
    if a is None:
        return None
    oc, ac = o > 0, a > 0
    # pixels de clique CONDICIONAL no original (celula com item, seta acesa, linha existente): fora da conta para os dois
    ocond, _, _, _ = hitcmp.orig_map(screen, roles=("cond",), full=full)
    ign = ocond > 0
    ac = ac & ~ign
    a = np.where(ign, 0, a)
    res_ign = int(ign.sum())
    res = {"screen": screen, "orig_px": int(oc.sum()), "ours_px": int(ac.sum()), "cond_px": res_ign}
    # pareamento por maior cobertura
    o_ids = [int(i) for i in np.unique(o) if i]
    a_ids = [int(i) for i in np.unique(a) if i and an[i]]
    o2a, a2o = {}, {}
    for i in o_ids:
        m = o == i
        vals, cnt = np.unique(a[m], return_counts=True)
        best = [(c, v) for v, c in zip(vals, cnt) if v]
        o2a[i] = max(best)[1] if best else 0
    for j in a_ids:
        m = a == j
        vals, cnt = np.unique(o[m], return_counts=True)
        best = [(c, v) for v, c in zip(vals, cnt) if v]
        a2o[j] = max(best)[1] if best else 0
    # mesma regiao por pixel: o label do nosso pertence (por a2o) a regiao vencedora do original
    a_as_o = np.zeros_like(a)
    for j, i in a2o.items():
        a_as_o[a == j] = i
    same = oc & ac & (a_as_o == o)
    conflict = oc & ac & ~same
    only_o = oc & ~ac
    only_a = ac & ~oc
    union = oc | ac
    res["agree_pct"] = round(100.0 * same.sum() / max(1, union.sum()), 2)
    res["only_orig_px"], res["only_ours_px"], res["conflict_px"] = int(only_o.sum()), int(only_a.sum()), int(conflict.sum())
    rows = []
    for i in o_ids:
        m = o == i
        n = int(m.sum())
        ours_group = [j for j, oi in a2o.items() if oi == i]
        gm = np.isin(a, ours_group) if ours_group else np.zeros_like(m)
        inter = int((m & gm).sum())
        uni = int((m | gm).sum())
        bo, bn = bbox(m), bbox(gm)
        d = [bn[k] - bo[k] for k in range(4)] if (bo and bn) else None
        rows.append({"orig": on[i], "px": n, "ours": [an[j] for j in ours_group], "ours_px": int(gm.sum()),
                     "iou": round(inter / uni, 4) if uni else 0, "only_orig": int((m & ~ac).sum()), "bbox_orig": bo, "bbox_ours": bn,
                     "edge_delta": d, "conflict": int((m & conflict).sum()), "noise": n < MIN_PX})
    res["regions"] = rows
    res["ours_unmatched"] = [{"ours": an[j], "px": int((a == j).sum()), "bbox": bbox(a == j)} for j in a_ids if a2o[j] == 0]
    res["ours_partial"] = [{"ours": an[j], "outside_px": int(((a == j) & ~oc).sum())} for j in a_ids
                           if a2o[j] and int(((a == j) & ~oc).sum()) > 0]
    # so-dica no original
    _, hn, hr, _ = hitcmp.orig_map(screen, roles=("hint", "cond"), full=full)
    res["hint_only"] = [{"orig": hn[i] + (" [condicional]" if hr[i] == "cond" else " [dica]"), "px": int((oh == i).sum()),
                         "ours_clickable_px": int(((oh == i) & ac).sum())} for i in np.unique(oh) if i]
    draw_diff(screen, o, a, oc, ac, same, conflict, only_o, only_a, full)
    return res


def draw_diff(screen, o, a, oc, ac, same, conflict, only_o, only_a, full=False):
    W, H = (1024, 768) if full else (640, 480)
    base = np.zeros((H, W, 3), np.uint8)
    raw = os.path.join(OUT, f"{screen}_raw.png")
    if os.path.exists(raw):
        im = np.asarray(Image.open(raw).convert("RGB"))
        base = ((im if full else im[144:624, 192:832]) * 0.35).astype(np.uint8)
    d = base.copy()
    d[same] = (d[same] * 0.4 + np.array([0, 150, 0]) * 0.6).astype(np.uint8)
    d[only_o] = (255, 40, 40)
    d[only_a] = (40, 120, 255)
    d[conflict] = (255, 220, 0)
    panels = []
    for p in (f"{screen}.png", f"{screen}_ours.png"):
        fp = os.path.join(OUT, p)
        if os.path.exists(fp):
            im = Image.open(fp).convert("RGB")
            if im.size == (1024, 768) and not full:
                im = im.crop((192, 144, 832, 624))
            elif im.size != (W, H):
                im = im.resize((W, H))
            panels.append(im)
        else:
            panels.append(Image.new("RGB", (W, H)))
    panels.append(Image.fromarray(d))
    out = Image.new("RGB", (3 * W, H + 20), (20, 20, 20))
    dr = ImageDraw.Draw(out)
    for k, (im, t) in enumerate(zip(panels, ("ORIGINAL (memoria)", "NOSSO (#debug=hit)", "DIFERENCA verde=igual vermelho=so original azul=so nosso amarelo=regiao diferente"))):
        out.paste(im, (W * k, 20))
        dr.text((W * k + 4, 4), t, fill=(255, 255, 255))
    out.save(os.path.join(OUT, f"{screen}_diff.png"))


def md(results, missing):
    L = ["# Áreas clicáveis: ORIGINAL (memória do allods2.exe) × NOSSO (`#debug=hit`)", "",
         "Gerado por `tools/refcap/overlay/compare.py`. Quadro 640×480 (mission_hud: a tela inteira, janelas contam como área). Concordância = pixels em que os dois clicam na MESMA região ÷ pixels em que "
         "qualquer um clica. (a) só o original clica, (b) só o nosso clica, (c) forma (IoU, deslocamento das bordas esq/topo/dir/base em px), "
         "(d) prioridade (os dois clicam, região vencedora diferente). Imagens: `<tela>_diff.png` (original | nosso | diferença).", "",
         "| tela | antes | concordância | px original | px nosso | (a) só original | (b) só nosso | (d) conflito | condicional |",
         "|---|---|---|---|---|---|---|---|---|"]
    for r in results:
        b = BEFORE.get(r["screen"])
        L.append(f"| {r['screen']} | {f'{b}%' if b is not None else '—'} | {r['agree_pct']}% | {r['orig_px']} | {r['ours_px']} | {r['only_orig_px']} | "
                 f"{r['only_ours_px']} | {r['conflict_px']} | {r['cond_px']} |")
    for r in results:
        L += ["", f"## {r['screen']}", "", "| região original | px | nossa(s) | IoU | (a) px | Δ bordas | (d) px |", "|---|---|---|---|---|---|---|"]
        for g in r["regions"]:
            flag = " (ruído)" if g["noise"] else ""
            L.append(f"| {g['orig']}{flag} | {g['px']} | {', '.join(g['ours']) or '—'} | {g['iou']} | {g['only_orig']} | {g['edge_delta'] or '—'} | {g['conflict']} |")
        if r["ours_unmatched"]:
            L.append("")
            L.append("(b) clicáveis só no nosso: " + "; ".join(f"`{u['ours']}` {u['px']} px em {u['bbox']}" for u in r["ours_unmatched"]))
        part = [p for p in r["ours_partial"] if p["outside_px"] >= MIN_PX]
        if part:
            L.append("")
            L.append("(b) partes do nosso fora da região do original: " + "; ".join(f"`{p['ours']}` {p['outside_px']} px" for p in part))
        if r["hint_only"]:
            L.append("")
            L.append("Só dica / clique condicional no original (fora da conta): " +"; ".join(f"`{h['orig']}` {h['px']} px (nosso clica em {h['ours_clickable_px']})" for h in r["hint_only"]))
    if missing:
        L += ["", "## Sem comparação", ""] + [f"- {m}" for m in missing]
    L += ["", "## Ainda NÃO verificado", ""] + [f"- {m}" for m in NOT_VERIFIED]
    return "\n".join(L) + "\n"


def main():
    screens = sys.argv[1:] or SCREENS
    results, missing = [], []
    for s in screens:
        if not os.path.exists(os.path.join(hitcmp.ORIG, f"{s}.json")):
            missing.append(f"{s}: falta o original")
            continue
        r = analyse(s)
        if r is None:
            missing.append(f"{s}: falta o mapa do nosso")
            continue
        results.append(r)
        print(f"{s}: {r['agree_pct']}%  (a) {r['only_orig_px']}  (b) {r['only_ours_px']}  (d) {r['conflict_px']}")
    os.makedirs(OUT, exist_ok=True)
    json.dump({"results": results, "missing": missing}, open(os.path.join(OUT, "report.json"), "w"), indent=1)
    open(os.path.join(OUT, "report.md"), "w", encoding="utf-8").write(md(results, missing))


if __name__ == "__main__":
    main()
