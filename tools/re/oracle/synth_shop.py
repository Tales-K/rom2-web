"""Pares SINTÉTICOS da loja da morte (item 9 da F2, etapa 3): o corpus não sorteia item de saque nenhum.

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena chama
a loja como a Unit_Die 0x510a70 a chama: a loja na pilha (0x58 bytes) construída por 0x52469e, Shop_Init 0x5254e7 com o registro
{min, max, 100, 1, máscara}, o CArray de saída (0x420970), Shop_Gen 0x525f67(100, 1, min, max, saída), o destrutor 0x524768 e o do
CArray (0x420ce0). As configurações (min, max, máscara) são as do saque dos modelos de monstro (data.bin, units: treasure.2).
Saída: refs/oracle/pairs/synth_m10_shop/<addr>.jsonl. `--verify N` refaz N chamadas de cada função numa imagem nova (fnprobe.replay).
Também qsort_stack.jsonl: na entrada de cada qsort 0x583a80 chamado por 0x525844, as duas palavras da pilha que o comparador 0x52571c
lê sem inicializar (Q−0x1c e Q−0x40, Q = esp do qsort depois do prólogo = esp da entrada − 0x110; ver game/src/sim/exe/shop.ts): o
resto das chamadas de antes, que o exe não fixa e o teste toma como entrada.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_shop.py [--only 0,3] [--verify 10]
"""
from __future__ import annotations

import json
import os
import random
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import resume as R  # noqa: E402
from synth_spells import EP, call  # noqa: E402
from unicorn import UC_HOOK_CODE  # noqa: E402
from unicorn import x86_const as X86  # noqa: E402

OUT = "synth_m10_shop"
T0 = 200
SHOP_CTOR, SHOP_INIT, SHOP_GEN, SHOP_DTOR, ARR_CTOR, ARR_DTOR = 0x52469E, 0x5254E7, 0x525F67, 0x524768, 0x420970, 0x420CE0
FNS = [SHOP_CTOR, SHOP_INIT, SHOP_GEN, SHOP_DTOR,
       0x52545E, 0x524BCA, 0x5247DB, 0x524E31,                       # Init: prateleira, categorias, classe × material, livros
       0x5275D2, 0x528084, 0x528A07, 0x522FAB, 0x522EE0,              # itens: armadura, escudo, arma, mágico (nome), mágico (classe)
       0x52765B, 0x52810D, 0x528A9B, 0x528C92, 0x523148, 0x523913,
       0x527862, 0x528E04, 0x52823A, 0x52340F,                        # vtable+0x4c (preço)
       0x527BBA, 0x52959A, 0x5283DF, 0x523839,                        # vtable+0x40 (clone)
       0x5259AF, 0x52350B, 0x525844, 0x52571C,                        # Gen: junta iguais, ordena
       0x526B5D, 0x526EC4, 0x52714F, 0x527273, 0x52397E, 0x51F7D3, 0x51E318, 0x51E41A, 0x51E78E]
# (min, max, máscara) — modelos de monstro com treasure.2 (chance, min, max, máscara)
CONFIGS = [
    (180, 540, 0x31478FFF),
    (2100, 4020, 0x31FFFFFF),
    (900, 3000, 0x2E7FFFFF),
    (300, 1500, 0x21C7FFFF),
    (1500, 4500, 0x2C0FFFFF),
    (600, 900, 0x23C7FFFF),
    (29400, 80802, 0x2E2E7FF8),
    (150, 450, 0x31FFFFFF),
]


def shop(o, pr: F.Probe, mn: int, mx: int, mask: int) -> int:
    """A sequência da Unit_Die; devolve quantos itens a saída tem."""
    sh = o.heap_alloc(0x58)
    o.write(sh, bytes(0x58))
    cfg = o.heap_alloc(0x14)
    o.write(cfg, struct.pack("<5I", mn, mx, 100, 1, mask & 0xFFFFFFFF))
    out = o.heap_alloc(0x14)
    o.write(out, bytes(0x14))
    call(o, pr, SHOP_CTOR, sh, [])
    call(o, pr, SHOP_INIT, sh, [cfg])
    call(o, pr, ARR_CTOR, out, [])
    call(o, pr, SHOP_GEN, sh, [100, 1, mn, mx, out])
    n = o.u32(out + 8)
    call(o, pr, SHOP_DTOR, sh, [])
    call(o, pr, ARR_DTOR, out, [])
    return n


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    nver = int(opt("--verify", "0"))
    only = opt("--only", None)
    idx = [int(x) for x in only.split(",")] if only else list(range(len(CONFIGS)))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    slots = []

    def on_qsort(uc, address, size, ud):
        esp = uc.reg_read(X86.UC_X86_REG_ESP)
        if struct.unpack("<I", bytes(uc.mem_read(esp, 4)))[0] != 0x525865:   # só o da loja (0x525844)
            return
        q = esp - 0x110
        slots.append({"t": pr.t, "q1c": struct.unpack("<I", bytes(uc.mem_read(q - 0x1C, 4)))[0],
                      "q40": struct.unpack("<I", bytes(uc.mem_read(q - 0x40, 4)))[0]})
    o.uc.hook_add(UC_HOOK_CODE, on_qsort, begin=0x583A80, end=0x583A80)
    for k, i in enumerate(idx):
        mn, mx, mask = CONFIGS[i]
        t0 = time.perf_counter()
        n = shop(o, pr, mn, mx, mask)
        print("config %d (%d, %d, 0x%x): saída %d itens, %.1f s" % (i, mn, mx, mask, n, time.perf_counter() - t0), flush=True)
        pr.before_tick(T0 + k + 1)
        o.tick()
    out_dir = os.path.join(F.PAIRS, OUT)
    os.makedirs(out_dir, exist_ok=True)
    per = {}
    for a, recs in pr.out.items():
        path = os.path.join(out_dir, "0x%x.jsonl" % a)
        if not recs:
            if os.path.exists(path):
                os.remove(path)
            continue
        with open(path, "w", encoding="utf-8") as fh:
            for r in recs:
                fh.write(json.dumps(r, separators=(",", ":")) + "\n")
        per["0x%x" % a] = len(recs)
    with open(os.path.join(out_dir, "qsort_stack.jsonl"), "w", encoding="utf-8") as fh:
        for r in slots:
            fh.write(json.dumps(r, separators=(",", ":")) + "\n")
    print(json.dumps({"out": OUT, "per_fn": per, "s": round(time.perf_counter() - t_start, 1)}), flush=True)
    if nver:
        verify(nver)


def verify(nver: int) -> None:
    fns = F.parse_fns(["0x%x" % a for a in FNS], None)
    out_dir = os.path.join(F.PAIRS, OUT)
    rnd = random.Random(1)
    errs, k = [], 0
    for a in FNS:
        path = os.path.join(out_dir, "0x%x.jsonl" % a)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as fh:
            recs = [json.loads(line) for line in fh if line.strip()]
        sample = rnd.sample(recs, min(nver, len(recs)))
        e = F.replay(EP, {a: fns[a]}, sample)
        print("  0x%x: %d/%d iguais" % (a, len(sample) - len(e), len(sample)), flush=True)
        k += len(sample)
        errs += e
    print("replay de %d chamadas: %s" % (k, "IDÊNTICO" if not errs else "%d diferentes: %s" % (len(errs), errs[:5])), flush=True)
    if errs:
        sys.exit(1)


if __name__ == "__main__":
    main()
