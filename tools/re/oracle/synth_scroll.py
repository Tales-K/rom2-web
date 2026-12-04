"""Pares SINTÉTICOS dos pergaminhos e do ouro largado (F2 item 12, D3f/D3g): os pacotes do cliente 0x25 (pergaminho em unidade, `case`
0x13 de 0x4f515d), 0x26 (no chão, `case` 0x14) e 0x23 (largar ouro) têm exec 0 no corpus, e com eles o ramo do item em uso de 0x510745
e o fim da magia com o item da classe 0xe em 0x50f12c.

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada; a maga ganha pergaminhos (0x4fbf01 +
Pack_AddItem 0x529ac2), ouro (+0x3c do jogador) e a lista de efeitos +0x20 vazia e, entre os tiques, os pacotes vão pelo envio do cliente (0x50164f, como Oracle.command):
  t2    0x25 Heal na própria maga (lança; no fim o item e a magia apagados)
  t70   0x26 Fire Arrow no chão (não é de chão, 0x51941a: o item volta à posição)
  t72   0x26 Fire Ball a 3 células
  t100  0x23: 30 na célula da maga, 5 a 2 células, 5 a 5 células (na dela), 500 (mais que o ouro) e 0
  t140  0x25 Heal de novo; no 1.º tique com +0x68 e +0x64 ≠ 0 e (ação ≠ 0xd/0xe ou +0x136 ≠ 0) uma ordem de andar: 0x510745 apaga a
        magia e devolve o item. O original cai no mesmo tique (Spell_SpendMana 0x519998 lê a magia nula, EIP 0x5199ba): o cenário
        acaba aí, com os pares gravados até a queda.
Saída: refs/oracle/pairs/synth_m10_scroll/<addr>.jsonl (o 0x4f515d só com os pacotes 0x23/0x25/0x26: +"pkt", "unit", "target").
`--verify N` refaz N chamadas de cada função numa imagem nova (fnprobe.replay).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_scroll.py [--ticks 260] [--verify 10]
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
from synth_pickup import eax  # noqa: E402
from synth_spells import EP, MAGE, call, units  # noqa: E402

OUT = "synth_m10_scroll"
T0 = 200
DISPATCH, CANCEL_ITEM, MACHINE = 0x4F515D, 0x510745, 0x50F12C
BY_ID, PACK_ADD = 0x4FBF01, 0x529AC2
FNS = [DISPATCH, CANCEL_ITEM, MACHINE]
FIRE_ARROW, FIRE_BALL, HEAL = 3590, 3591, 3613


def cell(o, u: int) -> tuple[int, int]:
    m = o.u32(u + 0x10)
    return o.read(m, 1)[0], o.read(m + 1, 1)[0]


def pack_ids(o, u: int) -> list[int]:
    p = o.u32(u + 0x7C)
    out, n = [], o.u32(p + 4)
    while n:
        out.append(struct.unpack("<H", o.read(o.u32(n + 8) + 0x40, 2))[0])
        n = o.u32(n)
    return out


def order(o, typ: int, uid: int, x=0, y=0, target=0, b10=0) -> None:
    """o pacote 3 como Oracle.command, com o tipo dado e +0x10 = b10 (u16: a posição do pergaminho na mochila)"""
    body = struct.pack("<HHB", o.meta["sender"], 0, typ) + struct.pack("<HHHHB", x & 0xFFFF, y & 0xFFFF, target & 0xFFFF, b10 & 0xFFFF, 1)
    body += struct.pack("<H", uid)
    o.write(R.CMD_PKT + 5, body)
    o.call(R.SEND, ecx=R.CLIENT_NET, args=[R.CMD_PKT])


def drop_gold(o, amount: int, x: int, y: int) -> None:
    """0x41a6cd: o pacote estático 0x68f610, +9 = 0x23, +0xa a quantia, +0xe a célula"""
    o.write(R.OPT_PKT + 5, struct.pack("<HHBiI", o.meta["sender"], 0, 0x23, amount, (x & 0xFF) | ((y & 0xFF) << 8)))
    o.call(R.SEND, ecx=R.CLIENT_NET, args=[R.OPT_PKT])


def main() -> None:
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "220")), int(opt("--verify", "0"))
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None), {})
    o.uc.ctl_flush_tb()
    pr.t = T0
    pr.refresh_objects()
    us = units(o)
    hero = us[MAGE]
    player = o.u32(hero + 0x14)
    for iid in (HEAL, HEAL, FIRE_BALL, FIRE_ARROW, HEAL):
        call(o, pr, BY_ID, 0, [iid])
        it = eax(o)
        if it:
            call(o, pr, PACK_ADD, o.u32(hero + 0x7C), [it])
    o.write(player + 0x3C, struct.pack("<i", 100))
    o.write(hero + 0x24, bytes(12))                                # lista de efeitos +0x20 vazia (cabeça, cauda, contagem): a máquina
                                                                   # 0x50f12c da maga fica comparável (o laço 0x50ee14 é gancho no arnês)
    for v in pr.out.values():
        v.clear()
    meta: dict[int, dict] = {}                                      # seq da chamada do despachante → unidade/alvo
    cancel_sent = False
    for k in range(1, ticks + 1):
        us = units(o)
        if MAGE not in us:
            break
        hero = us[MAGE]
        hx, hy = cell(o, hero)
        ids = pack_ids(o, hero)
        sent = None
        if k == 2:
            order(o, 0x25, MAGE, target=MAGE, b10=ids.index(HEAL)); sent = "0x25 Heal"
        elif k == 70:
            order(o, 0x26, MAGE, x=hx + 2, y=hy, b10=ids.index(FIRE_ARROW)); sent = "0x26 FA"
        elif k == 72:
            order(o, 0x26, MAGE, x=hx + 3, y=hy, b10=ids.index(FIRE_BALL)); sent = "0x26 FB"
        elif k == 140:
            order(o, 0x25, MAGE, target=MAGE, b10=ids.index(HEAL)); sent = "0x25 Heal (cancelar)"
        elif k > 140 and not cancel_sent and o.u32(hero + 0x68) and o.u32(hero + 0x64) and (o.u32(hero + 0x54) not in (0xD, 0xE) or o.read(hero + 0x136, 1)[0] != 0):
            o.command("move", [MAGE], x=hx + 1, y=hy); cancel_sent = True; sent = "andar (0x510745)"
        elif k == 100:
            drop_gold(o, 30, hx, hy); sent = "0x23 30"
        elif k == 101:
            drop_gold(o, 5, hx + 2, hy + 1); sent = "0x23 5 a 2"
        elif k == 102:
            drop_gold(o, 5, hx + 5, hy); sent = "0x23 5 a 5"
        elif k == 103:
            drop_gold(o, 500, hx, hy); sent = "0x23 500"
        elif k == 104:
            drop_gold(o, 0, hx, hy); sent = "0x23 0"
        if sent or k % 10 == 0 or 140 <= k <= 180:
            print("t%d %s: célula %s, ação %#x, +0x50 %d, IA+8 %d, +0x44 %#x, +0x64 %#x, +0x68 %#x, +0x136 %d, mochila %s, ouro %d, vida %d" % (
                k, sent or "", (hx, hy), o.u32(hero + 0x54), o.u32(hero + 0x50), o.read(o.u32(hero + 0x1C4) + 8, 1)[0], o.u32(hero + 0x44),
                o.u32(hero + 0x64), o.u32(hero + 0x68), o.read(hero + 0x136, 1)[0], ids, struct.unpack("<i", o.read(player + 0x3C, 4))[0],
                struct.unpack("<h", o.read(hero + 0x94, 2))[0]), flush=True)
        n0 = len(pr.out.get(DISPATCH, []))
        pr.before_tick(T0 + k)
        try:
            o.tick()
        except R.OracleError as e:
            print("t%d: o original caiu (%s); fim do cenário" % (k, e), flush=True)
            pr.frames.clear()
            break
        for r in pr.out.get(DISPATCH, [])[n0:]:
            meta[id(r)] = {"unit": hero, "target": hero}   # os dois 0x25 são na própria maga
    if pr.frames:
        raise RuntimeError("chamadas sem retorno no fim: %s" % [hex(f.fn) for f in pr.frames])
    # o despachante: só os pacotes deste cenário, com o tipo (+9 lido) e as unidades; a máquina e 0x510745: só a maga
    keep = []
    for r in pr.out.get(DISPATCH, []):
        pkt = r["args"][0]
        typ = next((v for a, n, v in r["reads"] if a == pkt + 9 and n == 1), None)
        if typ in (0x23, 0x25, 0x26):
            r["pkt"] = typ
            r.update(meta.get(id(r), {}))
            keep.append(r)
    pr.out[DISPATCH] = keep
    pr.out[MACHINE] = [r for r in pr.out.get(MACHINE, []) if (r["args"] or [0])[0] == hero or r.get("this") == hero]
    pr.out[CANCEL_ITEM] = [r for r in pr.out.get(CANCEL_ITEM, []) if (r["args"] or [0])[0] == hero or r.get("this") == hero]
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
    print(json.dumps({"out": OUT, "per_fn": per, "pkts": [r["pkt"] for r in keep], "s": round(time.perf_counter() - t_start, 1)}), flush=True)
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
