"""Pares SINTÉTICOS das sessões da loja (CShop, F2 item 12 D3b): o herói (a maga de m10_mage_s102) entra na loja estática do jogo de um
jogador (0x68ff30; [0x6044c4]+0x1a4 = 1 só durante a cena, para 0x4f3cad devolvê-la), move itens entre as prateleiras, a mesa e a
mochila, compra, vende, devolve a mesa e sai — pelos pacotes do cliente chamados no despachante do servidor 0x4f515d (0x32 entrar,
0x22 mover, 0x33 comprar, 0x34 vender, 0x35 devolver, 0x36 sair). A configuração das prateleiras vem do esboço do DLL (como em
synth_townshop.py: Plagat do New Game). Entre os blocos, tiques normais (com +0x1a4 de volta).
Saída: refs/oracle/pairs/synth_m10_townsess/<addr>.jsonl, dll_cfg.json e qsort_stack.jsonl.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_townsess.py [--verify 10]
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
from synth_spells import EP, MAGE, call, units  # noqa: E402
from synth_townshop import CONFIGS, DLL_SHOPS, STATIC_SHOP, WORLD  # noqa: E402
from unicorn import UC_HOOK_CODE  # noqa: E402
from unicorn import x86_const as X86  # noqa: E402

OUT = "synth_m10_townsess"
T0 = 200
DISPATCH = 0x4F515D
FNS = [0x521099, 0x5210C9, 0x52110B, 0x52112F, 0x52115F, 0x52117B, 0x5211BB, 0x5211D7,
       0x5228C1, 0x5224E7, 0x522936, 0x522A71, 0x522AB2, 0x522AF3, 0x522B50, 0x522BAF, 0x522C75,
       0x521C29, 0x521AE3, 0x521FD1, 0x5220D9, 0x521D4C, 0x52151C, 0x5217A2, 0x529C96, 0x521F3A, 0x522470, 0x52269B, 0x5226F5, DISPATCH]
VT_ARMOR, VT_SHIELD, VT_WEAPON = 0x5D13F8, 0x5D1450, 0x5D14A8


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
        if struct.unpack("<I", bytes(uc.mem_read(esp, 4)))[0] != 0x525865:
            return
        q = esp - 0x110
        slots.append({"t": pr.t, "rng": o.u32(pr.td), "q1c": struct.unpack("<I", bytes(uc.mem_read(q - 0x1C, 4)))[0],
                      "q40": struct.unpack("<I", bytes(uc.mem_read(q - 0x40, 4)))[0]})
    o.uc.hook_add(UC_HOOK_CODE, on_qsort, begin=0x583A80, end=0x583A80)

    cfg = o.heap_alloc(0x50)
    stub = o.stub + 0x300
    o.write(stub, b"\xB8" + struct.pack("<I", cfg) + b"\xC3")
    o.write(cfg, b"".join(struct.pack("<iiiiI", *s) for s in CONFIGS[0]))
    old_dll = o.u32(DLL_SHOPS)
    o.write(DLL_SHOPS, struct.pack("<I", stub))
    server = o.u32(WORLD)
    old_1a4 = o.u32(server + 0x1A4)
    hero = units(o)[MAGE]
    player = o.u32(hero + 0x14)
    pid, uid = o.u32(player + 4) & 0xFFFF, o.u32(hero + 4) & 0xFFFF
    o.write(player + 0x3C, struct.pack("<i", 6000))   # ouro para comprar
    pkt = o.heap_alloc(0x40)
    t = T0
    log = []

    def step(n=1):
        nonlocal t
        o.write(server + 0x1A4, struct.pack("<I", old_1a4))
        for _ in range(n):
            t += 1
            pr.before_tick(t)
            o.tick()
        o.write(server + 0x1A4, struct.pack("<I", 1))

    def send(typ, body=b""):
        o.write(pkt, bytes(0x40))
        o.write(pkt + 5, struct.pack("<HHB", pid, 0, typ) + struct.pack("<H", uid) + body)
        n0 = len(pr.out.get(DISPATCH, []))
        call(o, pr, DISPATCH, server, [pkt])
        for r in pr.out.get(DISPATCH, [])[n0:]:
            r["pkt"] = typ                       # só os do pacote 0x22 ficam (o despachante: a cola do `case` 0x22)

    def pack_items():
        p = o.u32(hero + 0x7C)
        out, n = [], o.u32(p + 4)
        while n:
            out.append(o.u32(n + 8))
            n = o.u32(n)
        return out

    def move(src, spos, dst, dpos, n=1):
        send(0x22, struct.pack("<BBhhH", src, dst, spos, dpos, n))

    def shelves():
        cs = o.u32(STATIC_SHOP + 0x6C)
        return [o.u32(cs + 0x14 + i * 0x1C + 8) for i in range(4)]

    def table():
        cs = o.u32(STATIC_SHOP + 0x6C)
        n = o.u32(cs + 0x7C + 8)
        if n == 0:
            return None
        ss = o.u32(o.u32(cs + 0x7C + 4))
        return o.u32(ss + 0x78 + 0xC)

    o.write(server + 0x1A4, struct.pack("<I", 1))
    send(0x32)                                   # entra: gera (prateleira 1 vazia) e a sessão
    log.append(("entrou", shelves(), table()))
    move(5, 0, 4, 0)                             # prateleira 1 → mesa
    move(6, 2, 4, 0, 3)                          # 3 de uma pilha da prateleira 2
    move(7, 0, 4, 9, 1)                          # o 1.º da prateleira 3 (mágica)
    move(8, 1, 4, 9, 2)                          # 2 da prateleira 4
    move(5, 999, 4, 0)                           # posição fora: nada (só reenvia)
    log.append(("mesa", table()))
    step()
    move(4, 1, 6, 0, 1)                          # 1 volta da mesa para a prateleira
    move(2, 0, 4, 99, 1)                         # o 1.º item da mochila na mesa
    move(4, 0, 2, 0, 1)                          # e o 1.º da mesa para a mochila
    move(4, 0, 4, 2, 1)                          # mesa → mesa
    log.append(("antes da compra", table(), o.u32(player + 0x3C)))
    send(0x33)                                   # compra
    log.append(("comprou", table(), o.u32(player + 0x3C)))
    step()
    # vender: dois da mochila na mesa, um da loja; ouro curto para a compra parar no 1.º
    move(2, 0, 4, 0, 1)
    move(2, 1, 4, 99, 1)
    move(5, 1, 4, 99, 1)
    move(7, 0, 4, 99, 1)
    o.write(player + 0x3C, struct.pack("<i", 1))
    send(0x33)                                   # sem ouro: para no 1.º da loja
    log.append(("sem ouro", table(), o.u32(player + 0x3C)))
    send(0x34)                                   # vende os do herói
    log.append(("vendeu", table(), o.u32(player + 0x3C)))
    step()
    move(2, 0, 4, 0, 1)
    send(0x35)                                   # devolve a mesa (o da loja à prateleira, o do herói à mochila)
    log.append(("devolveu", table(), shelves()))
    send(0x36)                                   # sai
    log.append(("saiu", table(), shelves()))
    step()
    send(0x32)                                   # entra de novo (sem gerar)
    move(5, 0, 4, 0, 1)
    send(0x36)                                   # sai com um da loja na mesa (devolvido)
    send(0x33)                                   # sem sessão: nada
    move(5, 0, 4, 0, 1)                          # sem sessão: o log
    step()
    # fora da loja (F2 item 12 D3c): corpo (1) ↔ mochila (2), corpo ↔ corpo, mochila/corpo → chão (3), a ordem de pegar (3 → 2)
    mo = o.u32(hero + 0x10)
    cx, cy = o.read(mo, 1)[0], o.read(mo + 1, 1)[0]
    move(3, 0, 2, 4)                             # pegar sem saco na célula: só o registro
    move(1, 0, 2, 0)                             # tira a arma para o começo da mochila
    move(2, 0, 1, 0)                             # e a veste de novo (vtable+0x40)
    move(1, 0, 1, 0)                             # corpo → corpo
    move(1, 1, 2, 0)                             # o escudo (talvez nenhum: nada)
    for pos in range(2, 12):                     # os lugares de armadura 3..12 (os vazios: nada)
        move(1, pos, 2, 99)
    log.append(("despiu", [hex(a) for a in pack_items()]))
    step()
    for k, a in list(enumerate(pack_items()))[:12]:   # veste o que for arma/escudo/armadura (serve ou volta à mochila)
        if o.u32(a) in (VT_ARMOR, VT_SHIELD, VT_WEAPON):
            idx = pack_items().index(a) if a in pack_items() else -1
            if idx >= 0:
                move(2, idx, 1, 0)
    log.append(("vestiu", [hex(a) for a in pack_items()]))
    step()
    move(2, 0, 3, cx | (cy << 8))                # à célula da unidade
    move(2, 0, 3, (cx + 2) | ((cy + 1) << 8))    # a 2: na célula do pacote
    move(2, 0, 3, (cx + 9) | (cy << 8))          # longe: na da unidade
    move(1, 0, 3, cx | ((cy - 2) << 8))          # a arma vestida para o chão
    move(3, 0, 2, 7)                             # pegar: mochila +0x1c = 7, tarefa 2
    log.append(("chão", hex(o.u32(hero + 0x50)), [hex(a) for a in pack_items()]))
    step(3)
    o.write(server + 0x1A4, struct.pack("<I", old_1a4))
    o.write(DLL_SHOPS, struct.pack("<I", old_dll))
    for row in log:
        print(row, flush=True)

    out_dir = os.path.join(F.PAIRS, OUT)
    os.makedirs(out_dir, exist_ok=True)
    per = {}
    pr.out[DISPATCH] = [r for r in pr.out.get(DISPATCH, []) if r.get("pkt") == 0x22]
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
    with open(os.path.join(out_dir, "dll_cfg.json"), "w", encoding="utf-8") as fh:
        json.dump({"cfg": cfg, "stub": stub, "hero": hero}, fh)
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
