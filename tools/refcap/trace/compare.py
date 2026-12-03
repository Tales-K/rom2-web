"""Comparador de traços de telemetria (JSONL de orig_trace.py e/ou game/src/sim/test/trace_run.ts; notes/telemetry.md).

    python tools/refcap/trace/compare.py A.jsonl B.jsonl [--tps-a 16] [--tps-b 20] [--by id|match] [--tol-pos 0] [--json out.json]

- Base de tempo: segundos desde o 1º quadro de cada traço (`sec` se houver; senão (tick − tick0)/tps). B é reamostrado nos instantes de A
  (quadro de B mais próximo no tempo).
- Unidades: `--by id` (dois traços do original: mesmos ids) ou `--by match` (padrão; original × nosso): no 1º quadro, pares por
  (tipo, jogador) e menor distância.
- Saída: primeira divergência (instante, unidade, campo, valores), e por campo: nº de amostras divergentes, média e máximo da diferença.
  Campos: célula (x,y), vida, mana, vivo, alvo (traduzido pelos pares). Código de saída 0 = idênticos dentro das tolerâncias.
"""
from __future__ import annotations

import argparse
import json
import sys


def load(path: str, tps: float) -> list[dict]:
    fr = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    if not fr:
        return fr
    t0 = fr[0].get("tick", 0)
    for f in fr:
        f["_t"] = f["sec"] - fr[0]["sec"] if "sec" in f else (f.get("tick", 0) - t0) / tps
    return fr


def alive(u: dict) -> bool:
    return u.get("hp", 0) > 0 and u.get("state") not in (0x10, "dead")


def match_units(a: list[dict], b: list[dict], by: str) -> dict[int, int]:
    if by == "id":
        ids = {u["id"] for u in b}
        return {u["id"]: u["id"] for u in a if u["id"] in ids}
    pairs, used = {}, set()
    cand = sorted(((abs(ua["x"] - ub["x"]) + abs(ua["y"] - ub["y"]), ua["id"], ub["id"])
                   for ua in a for ub in b if ua["type"] == ub["type"] and ua["player"] == ub["player"]))
    for d, ia, ib in cand:
        if ia in pairs or ib in used or d > 6:
            continue
        pairs[ia] = ib
        used.add(ib)
    return pairs


def nearest(frames: list[dict], t: float, j: int) -> tuple[dict, int]:
    while j + 1 < len(frames) and abs(frames[j + 1]["_t"] - t) <= abs(frames[j]["_t"] - t):
        j += 1
    return frames[j], j


def compare(A: list[dict], B: list[dict], by: str, tol_pos: float):
    pairs = match_units(A[0]["units"], B[0]["units"], by)
    stats = {k: {"n": 0, "sum": 0.0, "max": 0.0} for k in ("pos", "hp", "mana", "alive", "target")}
    first = None
    j = 0
    samples = 0
    for fa in A:
        fb, j = nearest(B, fa["_t"], j)
        ub_by = {u["id"]: u for u in fb["units"]}
        for ua in fa["units"]:
            ib = pairs.get(ua["id"])
            if ib is None:
                continue
            ub = ub_by.get(ib)
            samples += 1
            diffs = {}
            if ub is None:
                diffs["alive"] = 1.0 if alive(ua) else 0.0
            else:
                diffs["pos"] = max(abs(ua["x"] - ub["x"]), abs(ua["y"] - ub["y"]))
                diffs["hp"] = abs(ua["hp"] - ub["hp"])
                diffs["mana"] = abs(ua.get("mana", 0) - ub.get("mana", 0))
                diffs["alive"] = float(alive(ua) != alive(ub))
                ta, tb = ua.get("target", 0), ub.get("target", 0)
                diffs["target"] = float((pairs.get(ta, -1) if ta else 0) != (tb if tb else 0))
            for k, v in diffs.items():
                bad = v > (tol_pos if k == "pos" else 0)
                if bad:
                    s = stats[k]
                    s["n"] += 1
                    s["sum"] += v
                    s["max"] = max(s["max"], v)
                    if first is None:
                        first = {"t": round(fa["_t"], 3), "tickA": fa.get("tick"), "tickB": fb.get("tick"), "unitA": ua["id"],
                                 "unitB": ib, "type": ua["type"], "field": k, "a": ua, "b": ub}
    for s in stats.values():
        s["mean"] = s["sum"] / s["n"] if s["n"] else 0.0
    return {"pairs": len(pairs), "unitsA": len(A[0]["units"]), "unitsB": len(B[0]["units"]), "samples": samples,
            "framesA": len(A), "framesB": len(B), "first": first, "stats": stats}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("a")
    ap.add_argument("b")
    ap.add_argument("--tps-a", type=float, default=16)
    ap.add_argument("--tps-b", type=float, default=16)
    ap.add_argument("--by", choices=("id", "match"), default="match")
    ap.add_argument("--tol-pos", type=float, default=0)
    ap.add_argument("--json")
    a = ap.parse_args()
    A, B = load(a.a, a.tps_a), load(a.b, a.tps_b)
    if not A or not B:
        sys.exit("traço vazio")
    r = compare(A, B, a.by, a.tol_pos)
    print(f"quadros A={r['framesA']} B={r['framesB']}  unidades A={r['unitsA']} B={r['unitsB']} pares={r['pairs']}  amostras={r['samples']}")
    for k, s in r["stats"].items():
        print(f"  {k:7s} divergentes {s['n']:6d}  média {s['mean']:.2f}  máx {s['max']:.2f}")
    f = r["first"]
    print("  primeira divergência:", "nenhuma" if not f else
          f"t={f['t']}s tique A={f['tickA']} B={f['tickB']} unidade {f['unitA']}->{f['unitB']} (tipo {f['type']}) campo {f['field']}")
    if a.json:
        json.dump(r, open(a.json, "w", encoding="utf-8"), indent=1)
    sys.exit(0 if not f else 1)


if __name__ == "__main__":
    main()
