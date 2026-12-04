"""Pares SINTÉTICOS do objeto da loja (CShop, 0x98 B; F2 item 12 D3): nenhuma missão do corpus tem loja, e a loja do jogo de um
jogador (a estática 0x68ff30, construída por 0x520d21 no início do processo) só gera na cidade (mensagem 0x3f).

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre os tiques, a cena:
  1. constrói um objeto de loja novo (0x522289, dono = a loja estática 0x68ff30) e gera (0x522767) com cada configuração do DLL
     (o ponteiro [0x627474] = GetShopAssortment trocado por um esboço `mov eax, cfg; ret`);
  2. com clientes (+4 = 1) Shop_Generate não faz nada; com a marca +8 = 1, 0x522d70 gera e zera a marca;
  3. Shop_MultiplayerRegen 0x522cca com [0x6044c4]+0x74 = 0 (nada) e = 1 com [0x6044c4]+0 múltiplo de 180 (marca, 0x522d70 com a
     configuração do dono +0x70: os padrões de 0x520d21) — os dois campos do mundo voltam ao valor de antes;
  4. Shop_ClearShelves 0x52272e esvazia; a mensagem 0x3f (0x521083) na loja estática.
Saída: refs/oracle/pairs/synth_m10_townshop/<addr>.jsonl, dll_cfg.json (o endereço que o esboço devolve) e qsort_stack.jsonl (as palavras da pilha que o comparador 0x52571c lê sem
inicializar, na entrada de cada qsort chamado por 0x525844; ver game/src/sim/exe/shop.ts).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_townshop.py [--verify 10]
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

OUT = "synth_m10_townshop"
T0 = 200
CSHOP_CTOR, CLEAR, CLEAR_SHELF, GENERATE, REGEN_MARK, MP_REGEN, MSG3F = 0x522289, 0x52272E, 0x5218C0, 0x522767, 0x522D70, 0x522CCA, 0x521083
FNS = [CSHOP_CTOR, CLEAR, CLEAR_SHELF, GENERATE, REGEN_MARK, MP_REGEN, MSG3F]
STATIC_SHOP = 0x68FF30
DLL_SHOPS = 0x627474
WORLD = 0x6044C4
# configurações do DLL (4 × {mínimo, máximo, quantidade, pilha, máscara}): Plagat e Kaarg do New Game (campaign.json), Kaarg com a
# faixa dos estágios altos e o acampamento druida (máscaras de notes/shop-stock.md; faixa sintética)
CONFIGS = [
    [(0, 1500, 100, 2, 0x1381CC03), (0, 1500, 100, 2, 0x10418103), (0, 1500, 20, 1, 0x28018100), (0, 1500, 20, 1, 0x04000000)],
    [(0, 5000, 100, 2, 0x1383C305), (0, 5000, 20, 1, 0x2BC3C304), (0, 5000, 20, 1, 0x04000000), (0, 5000, 100, 2, 0x10438305)],
    [(12000, 1000000, 100, 2, 0x1383C305), (12000, 1000000, 20, 1, 0x2BC3C304), (12000, 1000000, 20, 1, 0x04000000),
     (12000, 1000000, 100, 2, 0x10438305)],
    [(499, 20000, 100, 2, 0x13C7D318), (499, 20000, 20, 1, 0x2BC7D318), (499, 20000, 20, 1, 0x04000000), (499, 20000, 20, 1, 0x2BC842F0)],
]


def main() -> None:
    argv = sys.argv[1:]
    nver = int(argv[argv.index("--verify") + 1]) if "--verify" in argv else 0
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()
    pr.t = T0
    pr.refresh_objects()
    slots = []

    def on_qsort(uc, address, size, ud):
        esp = uc.reg_read(X86.UC_X86_REG_ESP)
        if struct.unpack("<I", bytes(uc.mem_read(esp, 4)))[0] != 0x525865:   # só o da loja (0x525844)
            return
        q = esp - 0x110
        slots.append({"t": pr.t, "rng": o.u32(pr.td), "q1c": struct.unpack("<I", bytes(uc.mem_read(q - 0x1C, 4)))[0],
                      "q40": struct.unpack("<I", bytes(uc.mem_read(q - 0x40, 4)))[0]})
    o.uc.hook_add(UC_HOOK_CODE, on_qsort, begin=0x583A80, end=0x583A80)

    # o esboço do DLL: mov eax, cfg; ret
    cfg = o.heap_alloc(0x50)
    stub = o.stub + 0x300
    o.write(stub, b"\xB8" + struct.pack("<I", cfg) + b"\xC3")
    old_dll = o.u32(DLL_SHOPS)
    o.write(DLL_SHOPS, struct.pack("<I", stub))
    world = o.u32(WORLD)
    old_f0, old_f74 = o.u32(world), o.u32(world + 0x74)
    t = T0

    def step():
        nonlocal t
        t += 1
        pr.before_tick(t)
        o.tick()

    cs = o.heap_alloc(0x98)
    o.write(cs, bytes(0x98))
    call(o, pr, CSHOP_CTOR, cs, [STATIC_SHOP])
    for k, c in enumerate(CONFIGS):
        o.write(cfg, b"".join(struct.pack("<iiiiI", *s) for s in c))
        t0 = time.perf_counter()
        call(o, pr, GENERATE, cs, [])
        print("config %d: prateleiras %s, %.1f s" % (k, [o.u32(cs + 0x14 + i * 0x1C + 8) for i in range(4)], time.perf_counter() - t0),
              flush=True)
        step()
    # com cliente: nada; marca: 0x522d70
    o.write(cs + 4, struct.pack("<I", 1))
    call(o, pr, GENERATE, cs, [])
    call(o, pr, REGEN_MARK, cs, [])
    o.write(cs + 4, struct.pack("<I", 0))
    o.write(cs + 8, struct.pack("<I", 1))
    call(o, pr, REGEN_MARK, cs, [])
    step()
    # multijogador: +0x74 = 0 (nada) e 1 com o relógio múltiplo de 180 (a configuração do dono +0x70)
    call(o, pr, MP_REGEN, cs, [])
    o.write(world + 0x74, struct.pack("<I", 1))
    o.write(world, struct.pack("<I", 360))
    call(o, pr, MP_REGEN, cs, [])
    o.write(world, struct.pack("<I", 361))
    call(o, pr, MP_REGEN, cs, [])
    o.write(world, struct.pack("<I", old_f0))
    o.write(world + 0x74, struct.pack("<I", old_f74))
    step()
    call(o, pr, CLEAR, cs, [])
    # a mensagem 0x3f na loja estática (Plagat)
    o.write(cfg, b"".join(struct.pack("<iiiiI", *s) for s in CONFIGS[0]))
    call(o, pr, MSG3F, STATIC_SHOP, [])
    step()
    o.write(DLL_SHOPS, struct.pack("<I", old_dll))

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
    with open(os.path.join(out_dir, "dll_cfg.json"), "w", encoding="utf-8") as fh:   # onde o esboço do DLL devolve a configuração
        json.dump({"cfg": cfg, "stub": stub}, fh)
    with open(os.path.join(out_dir, "qsort_stack.jsonl"), "w", encoding="utf-8") as fh:
        for r in slots:
            fh.write(json.dumps(r, separators=(",", ":")) + "\n")
    print(json.dumps({"out": OUT, "per_fn": per, "qsorts": len(slots), "s": round(time.perf_counter() - t_start, 1)}), flush=True)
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
