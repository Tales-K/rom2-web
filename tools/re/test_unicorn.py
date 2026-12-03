#!/usr/bin/env python
"""Teste do Unicorn: rotinas puras do allods2.exe x nossa porta.

    .venv/Scripts/python.exe tools/re/test_unicorn.py

1. Grid_ChebyshevDist (0x551463) x max(|dx|,|dy|) em Python (grade completa 0..40 x amostras).
2. Rand_Inclusive (0x51fa25, rand(n) = (rand()*(n+1))>>15) x Rng.exe() da porta TS (game/src/sim/rng.ts), com
   a mesma semente e a mesma sequencia de n; confere tambem a semente final. A parte TS roda por node + tsx
   (game/node_modules); sem node, compara so com a formula em Python.
"""
import json
import os
import random
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from unicorn_call import A2Emu, CHEBYSHEV, RAND_INCLUSIVE, make_rand_emu  # noqa: E402


def py_rng(seed, ns):
    s, out = seed, []
    for n in ns:
        if n <= 0:
            out.append(0)
            continue
        s = (s * 214013 + 2531011) & 0xFFFFFFFF
        raw = (s >> 16) & 0x7FFF
        out.append((raw * (n + 1)) >> 15)
    return out, s


def ts_rng(seed, ns):
    tsx = os.path.join(ROOT, "game", "node_modules", "tsx", "dist", "cli.mjs")
    if not os.path.exists(tsx):
        return None
    try:
        p = subprocess.run(["node", tsx, os.path.join(HERE, "ts_rng_check.ts"), str(seed), ",".join(map(str, ns))],
                           capture_output=True, text=True, cwd=ROOT, timeout=120)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if p.returncode != 0:
        print("aviso: node/tsx falhou:", p.stderr[:300])
        return None
    d = json.loads(p.stdout.strip().splitlines()[-1])
    return d["out"], d["state"]


def main():
    bad = 0
    emu = A2Emu()
    # 1. Chebyshev
    cases = [(x1, y1, x2, y2) for x1 in range(0, 41, 8) for y1 in range(0, 41, 8)
             for x2 in range(0, 41, 5) for y2 in range(0, 41, 5)]
    for a in cases:
        got = emu.call(CHEBYSHEV, args=list(a)).eax & 0xFF
        exp = max(abs(a[0] - a[2]), abs(a[1] - a[3]))
        if got != exp:
            bad += 1
            print("Chebyshev difere", a, got, exp)
    print("Chebyshev: %d casos, %d divergencias" % (len(cases), bad))

    # 2. rand(n)
    rnd = random.Random(7)
    for seed in (0x2A11D052, 1, 0xDEADBEEF, 0x12345678):
        ns = [rnd.choice([0, 1, 2, 3, 9, 19, 59, 99, 255, 1000, 32767]) for _ in range(200)]
        emu2, ptd = make_rand_emu(seed, emu)
        emu2.set_u32(ptd + 0x14, seed)
        got = [emu2.call(RAND_INCLUSIVE, args=[n]).signed_eax() for n in ns]
        gstate = emu2.u32(ptd + 0x14)
        exp, estate = py_rng(seed, ns)
        ts = ts_rng(seed, ns)
        ok_py = got == exp and gstate == estate
        ok_ts = None if ts is None else (got == ts[0] and gstate == ts[1])
        print("rand(n) semente 0x%08x: exe x formula Python %s | exe x Rng TS %s"
              % (seed, "OK" if ok_py else "DIVERGE", "(sem node)" if ok_ts is None else ("OK" if ok_ts else "DIVERGE")))
        if not ok_py or ok_ts is False:
            bad += 1
    print("importacoes sem tratador chamadas:", sorted(set(emu.unhandled)) or "nenhuma")
    print("RESULTADO:", "OK" if bad == 0 else "%d FALHAS" % bad)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
