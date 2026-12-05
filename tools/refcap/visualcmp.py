"""Linha de base visual: original x nosso, com as divergencias ordenadas por gravidade e agrupadas por ELEMENTO da tela.

    npm run visualcmp [-- opcoes]                (em game/; chama este script com o Python do projeto)
    python tools/refcap/visualcmp.py [--capture] [--url http://127.0.0.1:5173/] [--only id,id] [--no-compare] [--no-overlay]
                                     [--fresh-since AAAA-MM-DD] [--notes notes/visual-baseline-AAAA-MM.md]

Passos:
  1. `run_all.py` (captura o nosso so com --capture; senao compara refs/ours como esta) -> docs/COMPARE/report.json (compare.py:
     regioes divergentes por cenario com categoria e gravidade = % da tela x intensidade x peso da categoria);
  2. `overlay/compare.py` (areas clicaveis original x nosso, telas de tools/refcap/hit_regions com mapa nosso) -> docs/COMPARE/overlay;
  3. cada regiao divergente ganha o nome do ELEMENTO do original que a cobre: a regiao de tools/refcap/hit_regions/<tela>.json (arvore
     de janelas lida da memoria do exe por overlay/session.py) com maior cobertura da caixa; o mapa da tela sai do id do cenario
     (`screen_of`). Sem mapa (missao, briefing, videos): zonas fixas (painel direito, barra de baixo, topo, mundo);
  4. grava docs/COMPARE/visualcmp.md: elementos por gravidade somada, cenarios por SSIM, familias de tela (SSIM medio), concordancia
     das areas clicaveis, referencias do original mais velhas que --fresh-since e cenarios sem par. --notes grava a lista por elemento
     (para o caderno da linha de base).
Somente numpy/Pillow (os mesmos do compare.py).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "docs" / "COMPARE"
HIT = HERE / "hit_regions"

# familia de tela pelo prefixo do id (a 1a que casar)
FAMILIES = [("shop_", "loja"), ("inn", "taverna"), ("town_", "cidade"), ("globalmap", "mapa-mundi"), ("gm_", "mapa-mundi"),
            ("chargen_", "criacao"), ("mp_chargen", "criacao"), ("mp", "multijogador"), ("srv_", "multijogador"), ("menu", "menu"),
            ("load_", "menu"), ("hall", "menu"), ("credits", "menu"), ("vid", "videos"), ("briefing", "briefing"), ("dr_", "missao"),
            ("m10", "missao"), ("m20", "missao"), ("mission", "missao"),
            ("mfix", "missao")]


def family(sid: str) -> str:
    for p, f in FAMILIES:
        if sid.startswith(p):
            return f
    return "outros"


def screen_of(sid: str) -> str | None:
    """o mapa de tools/refcap/hit_regions que descreve a tela do cenario (None = sem mapa)"""
    s = sid
    k = "kaarg" in s
    d = "druid" in s
    if s.startswith("shop_"):
        return "shop_kaarg" if k else "shop_druids" if d else ("shop_plagat_tip" if "tip" in s else "shop_plagat")
    if s.startswith("inn"):
        return "inn_talk" if "talk" in s else "inn_kaarg" if k else ("inn_plagat_tip" if "tip" in s else "inn_plagat")
    if s.startswith("town_"):
        if "esc" in s:
            for w in ("save", "load", "options", "abort"):
                if w in s:
                    return f"town_esc_{w}"
            return "town_esc"
        if "talk" in s:
            return "town_kaarg_talk" if k else "town_talk"
        return "town_kaarg" if k else "town_druids" if d else "town_plagat"
    if s.startswith(("globalmap", "gm_")):
        return "globalmap"
    if s.startswith("mp_chargen_a"):
        return "mp_chargen_a"
    if s.startswith("chargen_a"):
        return "chargen_a_tip" if "tip" in s else "chargen_a"
    if s.startswith("chargen_b"):
        return "chargen_b_tip" if "tip" in s else "chargen_b"
    if s.startswith("mp"):
        return "mp_newchar"
    if s.startswith(("menu_load", "load_")):
        return "menu_load"
    if s.startswith(("menu_server", "srv_")):
        return "menu_server"
    if s.startswith(("menu_cut", "vid")):
        return "menu_cutscenes"
    if "hall" in s:
        return "menu_hall"
    if "credits" in s:
        return "menu_credits"
    if s.startswith("menu"):
        return "menu"
    if family(s) == "missao":
        return "mission_hud"
    return None


_maps: dict[str, list[dict] | None] = {}


def hit_map(screen: str | None) -> list[dict] | None:
    if not screen:
        return None
    if screen not in _maps:
        p = HIT / f"{screen}.json"
        _maps[screen] = json.loads(p.read_text(encoding="utf8"))["regions"] if p.exists() else None
    return _maps[screen]


def inter(a, b) -> int:
    return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))


def rects_of(g: dict) -> list:
    if g.get("rects"):
        return g["rects"]
    if g.get("bbox"):
        return [g["bbox"]]
    return []


def short(gid: str) -> str:
    """'shop/shop_grid/grid_0_1' -> 'shop_grid/grid' (o tipo da folha, sem os indices)"""
    parts = gid.split("/")
    leaf = re.sub(r"(_\d+)+$", "", parts[-1])
    return "/".join(parts[1:-1] + [leaf]) if len(parts) > 2 else (parts[-1] if len(parts) == 2 else leaf)


def mission_zone(bb) -> str:
    x0, y0, x1, y1 = bb
    if x0 >= 844:
        return "HUD: painel direito"
    if x1 > 856:
        return "HUD: borda do painel"
    if y0 >= 600:
        return "HUD: barra/caixa de baixo"
    if y1 <= 24:
        return "HUD: linha do topo"
    return "mundo (terreno, unidades, efeitos)"


def element(sid: str, bb) -> str:
    regs = hit_map(screen_of(sid))
    if regs is None:
        return mission_zone(bb) if family(sid) == "missao" else "(tela inteira)"
    area = max(1, (bb[2] - bb[0]) * (bb[3] - bb[1]))
    best, bsc = None, 0.0
    for pass_roles in (("action", "hint", "inert", "cond"), ("container",)):
        for g in regs:
            if g.get("role") not in pass_roles:
                continue
            rs = rects_of(g)
            if not rs:
                continue
            cov = sum(inter(bb, r) for r in rs) / area
            ea = sum((r[2] - r[0]) * (r[3] - r[1]) for r in rs)
            sc = cov - ea * 1e-9
            if cov >= 0.25 and sc > bsc:
                best, bsc = g, sc
        if best:
            break
    return short(best["id"]) if best else "(fundo da tela)"


def load_json(p: Path):
    return json.loads(p.read_text(encoding="utf8")) if p.exists() else None


def run(cmd: list[str]) -> int:
    print("[visualcmp] " + " ".join(cmd), flush=True)
    return subprocess.call(cmd, cwd=str(ROOT))


def git_head() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=str(ROOT), text=True).strip()
    except Exception:  # noqa: BLE001
        return "?"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--capture", action="store_true", help="captura o nosso antes de comparar (run_all.py sem --skip-capture)")
    ap.add_argument("--url", default="http://127.0.0.1:5173/")
    ap.add_argument("--only", default=None)
    ap.add_argument("--no-compare", action="store_true", help="so ordena (usa docs/COMPARE/report.json como esta)")
    ap.add_argument("--no-overlay", action="store_true")
    ap.add_argument("--fresh-since", default=None, help="AAAA-MM-DD: lista as referencias do original mais velhas que isso")
    ap.add_argument("--notes", default=None, help="grava a lista por elemento neste .md (caderno da linha de base)")
    ap.add_argument("--top", type=int, default=60)
    a = ap.parse_args(argv)
    py = sys.executable
    if not a.no_compare:
        cmd = [py, str(HERE / "run_all.py"), "--url", a.url] + (["--only", a.only] if a.only else []) + ([] if a.capture else ["--skip-capture"])
        run(cmd)
    if not a.no_overlay:
        run([py, str(HERE / "overlay" / "compare.py")])
    rep = load_json(OUT / "report.json") or []
    ov = load_json(OUT / "overlay" / "report.json")

    done = [r for r in rep if r["status"] == "ok"]
    rows = []                                   # (gravidade, familia, elemento, cenario, regiao)
    for r in done:
        for g in r["regions"]:
            rows.append((g["severity"], family(r["id"]), element(r["id"], g["bbox"]), r["id"], g))
    agg: dict[tuple[str, str], dict] = {}
    for sev, fam, el, sid, g in rows:
        e = agg.setdefault((fam, el), {"sum": 0.0, "max": 0.0, "scen": set(), "cats": defaultdict(float), "worst": None, "hints": set()})
        e["sum"] += sev
        e["scen"].add(sid)
        e["cats"][g["category"]] += sev
        if g.get("hint"):
            e["hints"].add(g["hint"].split(" ")[0])
        if sev > e["max"]:
            e["max"], e["worst"] = sev, (sid, g)
    ranked = sorted(agg.items(), key=lambda kv: -kv[1]["sum"])

    fams: dict[str, list[dict]] = defaultdict(list)
    for r in done:
        fams[family(r["id"])].append(r)

    now = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    L = [f"# Linha de base visual (original x nosso) — {now}", "",
         f"Gerado por `tools/refcap/visualcmp.py` (`npm run visualcmp`) sobre `docs/COMPARE/report.json` (compare.py) no commit `{git_head()}`. "
         f"Cenarios comparados: {len(done)}/{len(rep)}. Gravidade de uma regiao = % da tela x intensidade x peso da categoria (compare.py); "
         "por elemento = soma nos cenarios (o elemento que aparece em mais telas pesa mais). Elemento = a regiao da arvore de janelas do "
         "original (tools/refcap/hit_regions, overlay/session.py) que mais cobre a caixa; sem mapa, zonas fixas.", ""]
    L += ["## Familias de tela", "", "| familia | cenarios | SSIM medio | SSIM da interface (roi) | pior cenario |", "|---|---|---|---|---|"]
    for f, rs in sorted(fams.items(), key=lambda kv: sum(x["ssim"] for x in kv[1]) / len(kv[1])):
        roi = [x["ssim_roi"] for x in rs if x.get("ssim_roi") is not None]
        w = min(rs, key=lambda x: x["ssim"])
        L.append(f"| {f} | {len(rs)} | {sum(x['ssim'] for x in rs) / len(rs):.3f} | {(sum(roi) / len(roi)) if roi else float('nan'):.3f} ({len(roi)}) | `{w['id']}` {w['ssim']:.3f} |")
    L += ["", "## Elementos por gravidade (a lista de trabalho)", "",
          "| # | familia | elemento | gravidade somada | maior | cenarios | categoria principal | pior caso (cenario, caixa) | codigo provavel |",
          "|---|---|---|---|---|---|---|---|---|"]
    for i, ((fam, el), e) in enumerate(ranked[: a.top], 1):
        cat = max(e["cats"].items(), key=lambda kv: kv[1])[0]
        sid, g = e["worst"]
        L.append(f"| {i} | {fam} | {el} | {e['sum']:.2f} | {e['max']:.2f} | {len(e['scen'])} | {cat} | `{sid}` {tuple(g['bbox'])} | {', '.join(sorted(e['hints']))[:90]} |")
    if len(ranked) > a.top:
        L.append(f"\n_{len(ranked) - a.top} elementos menores omitidos._")
    L += ["", "## Cenarios pelo SSIM (os 40 piores)", "", "| cenario | familia | SSIM | roi | % divergente | regioes |", "|---|---|---|---|---|---|"]
    for r in sorted(done, key=lambda x: x["ssim"])[:40]:
        roi = "" if r.get("ssim_roi") is None else f"{r['ssim_roi']:.3f}"
        L.append(f"| `{r['id']}` | {family(r['id'])} | {r['ssim']:.3f} | {roi} | {r['diverge_pct']:.1f} | {len(r['regions'])} |")
    if ov:
        res_ov = ov.get("results", []) if isinstance(ov, dict) else []
        L += ["", "## Areas clicaveis (overlay/compare.py)", "", "| tela | concordancia % | so o original clica (px) | so o nosso clica (px) | regiao vencedora diferente (px) |",
              "|---|---|---|---|---|"]
        for s in sorted(res_ov, key=lambda x: x.get("agree_pct", 100)):
            L.append(f"| {s.get('screen', '?')} | {s.get('agree_pct', '?')} | {s.get('only_orig_px', '?')} | {s.get('only_ours_px', '?')} | {s.get('conflict_px', '?')} |")
        if isinstance(ov, dict) and ov.get("missing"):
            L += ["", "Sem comparacao: " + "; ".join(ov["missing"])]
        L += ["", "Missao: o original tem a arvore do HUD (`hit_regions/mission_hud.json`, quando capturada por overlay/session.py --group "
              "mission), mas a MissionScene ainda nao implementa `debugHitAt` (game/src/ui/hitdebug.ts): sem mapa nosso, a missao entra so pelo "
              "comparador de pixels, com os nomes do original nos elementos."]
    miss_o = [r["id"] for r in rep if r["status"] == "sem-original"]
    miss_n = [r["id"] for r in rep if r["status"] not in ("ok", "sem-original")]
    if a.fresh_since:
        t0 = dt.datetime.fromisoformat(a.fresh_since).timestamp()
        old = []
        for r in done:
            p = ROOT / "refs" / "original" / f"{r['id']}.png"
            if not p.exists():
                p = ROOT / "refs" / "original" / f"{r['id']}_000.png"
            if p.exists() and p.stat().st_mtime < t0:
                old.append(r["id"])
        L += ["", f"## Referencias do original anteriores a {a.fresh_since} ({len(old)})", "", ", ".join(f"`{x}`" for x in old) or "_(nenhuma)_"]
    L += ["", f"## Sem par ({len(miss_o)} sem original, {len(miss_n)} sem o nosso)", "",
          ("Sem original: " + ", ".join(f"`{x}`" for x in miss_o)) if miss_o else "", ("Sem o nosso: " + ", ".join(f"`{x}`" for x in miss_n)) if miss_n else ""]
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "visualcmp.md").write_text("\n".join(L) + "\n", encoding="utf8")
    (OUT / "visualcmp.json").write_text(json.dumps([{"familia": f, "elemento": el, "soma": round(e["sum"], 4), "maior": round(e["max"], 4),
                                                    "cenarios": sorted(e["scen"]), "categorias": {k: round(v, 4) for k, v in e["cats"].items()},
                                                    "pior": {"cenario": e["worst"][0], "bbox": e["worst"][1]["bbox"]}, "codigo": sorted(e["hints"])}
                                                   for (f, el), e in ranked], indent=1, ensure_ascii=False), encoding="utf8")
    print(f"[visualcmp] {OUT / 'visualcmp.md'}: {len(ranked)} elementos, {len(rows)} regioes, {len(done)} cenarios", flush=True)
    if a.notes:
        N = [f"| # | familia | elemento | gravidade somada | cenarios | categoria principal | pior caso |", "|---|---|---|---|---|---|---|"]
        for i, ((fam, el), e) in enumerate(ranked[: a.top], 1):
            cat = max(e["cats"].items(), key=lambda kv: kv[1])[0]
            N.append(f"| {i} | {fam} | {el} | {e['sum']:.2f} | {len(e['scen'])} | {cat} | `{e['worst'][0]}` |")
        Path(a.notes).write_text("\n".join(N) + "\n", encoding="utf8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
