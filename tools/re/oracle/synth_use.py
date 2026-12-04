"""Pares SINTÉTICOS do USAR uma estrutura (item 12 da F2, parte D1): o cursor de uso do cliente 0x41a0b5 manda o pacote 0x24 (+0xe = o
+4 da estrutura; `case` 0x12 de 0x4f515d: 0x52bfa3 a acha pelo id e 0x56d22b põe a classe 0xf na unidade); no pensamento 0x569321 a
classe 0xf é 0x56af23 (IA+8 = 0xf, IA+0x68 = a estrutura); no despachante 0x56dca2 a tarefa 0xf é 0x56ecbc (anda até ela, ação 0xf) e o
caso 0xf da máquina 0x50f12c usa a 1.ª estrutura da lista a Chebyshev ≤ 2 de (x − 1, y − 1) (0x52c129 → 0x52bfe7): alavancas/altares
alternam a vida +0x42 (0 ↔ 1), a placa chama a ação do script +0x6c (0x574f3f). Nada disso roda no corpus (exec 0).

Cada missão sai do começo (join_episode.start: servidor da campanha com o herói, Server_StartMap e o pacote 4), como script_pairs.py; a
sonda de fnprobe.py liga no tique 1 e a cena (USE) manda os pacotes "use" do herói (Oracle.command) em sequência: cada um espera a classe
+0x50 do herói deixar de ser 0xf (ou o limite) antes do próximo; a vida do herói volta à máxima antes de cada tique (os monstros junto
das alavancas o matariam no caminho). Missões 93..96: as duas alavancas (estruturas 2 e 3) duas vezes cada
(liga e desliga), um id sem estrutura (só o log) e, na 93, a alavanca 2 de novo com o herói já ao lado. Missão 10: a placa (a ação do
script +0x6c: 0x574f3f é o despachante de ações do script, fora da porta; o argumento sai no log e é conferido aqui contra o +0x6c).

Fontes (F2 item 12 D2; `--missions 30,40`): cada fonte (tipos 0xf cura / 0x10 mana) usada 4 vezes — 3 de vida e a seca; a vida do herói
fica em 40 antes de cada tique (em vez da máxima) para a Potion Big Healing bebida (0x523613 pela vtable+0x44 0x512638) aparecer.

Da máquina 0x50f12c só ficam as chamadas em que a ação +0x54 lida é 0xf (o caso do uso) e nenhuma passa pela placa (o script da ação
mexe no mundo inteiro). Saída: refs/oracle/pairs/synth_m<missão>_use/<addr>.jsonl. Testado por game/src/sim/test/exe_tasks.ts e
exe_combat.ts (0x50f12c). Sem `--verify`: as missões desde a carga não têm imagem (join_pairs.py).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_use.py [--missions 93,94,95,96,10] [--wait 700]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import fnprobe as F  # noqa: E402
import join_episode as J  # noqa: E402
import resume as R  # noqa: E402

MACHINE, SCRIPT_ACTION = 0x50F12C, 0x574F3F
FNS = [0x52BFA3, 0x56D22B, 0x56AF23, 0x56ECBC, 0x52C129, 0x52BFE7, MACHINE, SCRIPT_ACTION, 0x512638, 0x523613, 0x51754D, 0x52C17C, 0x520137]
FOUNTAIN_LOW_HP = 40
VT_HERO = 0x5D0FB8
STRUCT_LIST_REG = 0x6044C4


def hero_of(o) -> int:
    """O herói do remetente: a unidade com o id (+4) da imagem (meta "hero"; outro herói do mapa, de outro jogador, tem a mesma vtable)."""
    for a in R.unit_list(o):
        if o.u32(a + 4) & 0xFFFF == o.meta["hero"] and o.u32(a) == VT_HERO:
            return a
    raise SystemExit("sem herói")


def heal(o, h: int, low: bool = False) -> None:
    """A vida do herói (+0x94) = a máxima (+0x96) entre os tiques: os monstros junto das alavancas o matariam no caminho (a sonda grava a
    vida lida como entrada; nada mais muda). Nas fontes (`low`): 40, para a cura da poção aparecer."""
    if low:
        o.write(h + 0x94, R.struct.pack("<h", FOUNTAIN_LOW_HP))
    else:
        o.write(h + 0x94, o.read(h + 0x96, 2))


def structs(o) -> dict[int, int]:
    """id do .alm (+8) → endereço, pela lista [[0x6044c4]+0x7c]+0 (CList: +4 cabeça; nó +0 próximo, +8 dado)."""
    lst = o.u32(o.u32(o.u32(STRUCT_LIST_REG) + 0x7C))
    out, p = {}, o.u32(lst + 4)
    while p:
        s = o.u32(p + 8)
        out[o.u32(s + 8)] = s
        p = o.u32(p)
    return out


def scene(mis: int) -> list[int]:
    """Os ids do .alm a usar, em ordem (0 = um id sem estrutura: 0x6000 + 999)."""
    m = json.load(open(os.path.join(ROOT, "game", "public", "data", "maps", "%d.json" % mis), encoding="utf-8"))
    if mis == 10:
        sp = [p["structure"] for p in m.get("signposts") or [] if p.get("enabled")]
        return sp[:1]
    lev = [s["id"] for s in m["structures"] if s["kind"] in (28, 29, 76, 77)]
    if not lev:
        return [s["id"] for s in m["structures"] if s["kind"] in (15, 16) for _ in range(4)]
    out = []
    for i in lev:
        out += [i, i]
    out.append(0)
    if mis == 93:
        out += [lev[0]]
    return out


def run(mis: int, wait: int) -> tuple[dict[int, list[dict]], list[str]]:
    o, _ = J.start(mis)
    h = hero_of(o)
    hid = o.u32(h + 4) & 0xFFFF
    st = structs(o)
    pr = F.Probe(o, F.parse_fns(["0x%x" % a for a in FNS], None))
    o.uc.ctl_flush_tb()
    log: list[str] = []
    low = mis not in (93, 94, 95, 96, 10)
    t = 0
    for sid in scene(mis):
        target = (0x6000 + (sid if sid else 999)) & 0xFFFF
        o.command("use", [hid], target=target)
        s = st.get(sid)
        log.append("t%d use %d (%#x): herói %#x célula (%d,%d), +0x50 %d" % (t, sid, target, hid, o.read(o.u32(h + 0x10), 1)[0],
                                                                            o.read(o.u32(h + 0x10) + 1, 1)[0], o.u32(h + 0x50)))
        k = 0
        while True:
            t += 1
            k += 1
            heal(o, h, low)
            pr.before_tick(t)
            o.tick()
            if o.u32(h + 0x50) != 0xF or k >= wait:
                break
        mo = o.u32(h + 0x10)
        hp = [(i, R.struct.unpack("<h", o.read(a + 0x42, 2))[0]) for i, a in sorted(st.items()) if o.u32(a) != 0x5D1228]
        log.append("  t%d (%d tiques): herói em (%d,%d), +0x50 %d, ação %d; vidas %s%s" % (
            t, k, o.read(mo, 1)[0], o.read(mo + 1, 1)[0], o.u32(h + 0x50), o.u32(h + 0x54), hp,
            "; placa +0x6c = %d" % R.struct.unpack("<i", o.read(s + 0x6C, 4))[0] if s and o.u32(s) == 0x5D1228 else ""))
        for _ in range(4):                                    # a ação 0xf termina no despachante seguinte (0x56dbc6)
            t += 1
            heal(o, h, low)
            pr.before_tick(t)
            o.tick()
    if pr.frames:
        raise RuntimeError("chamadas sem retorno no fim: %s" % [hex(f.fn) for f in pr.frames])
    for r in pr.out[SCRIPT_ACTION]:
        log.append("  0x574f3f(%d) no t%d" % (r["args"][0], r["t"]))
    # a máquina: só as chamadas do caso 0xf (a ação +0x54 lida = 0xf) e sem a ação do script da placa dentro
    sa = {(r["t"]) for r in pr.out[SCRIPT_ACTION]}
    keep = []
    for r in pr.out[MACHINE]:
        act = r["this"] + 0x54
        if any(a == act and v == 0xF for a, _, v in r["reads"]) and r["t"] not in sa:
            keep.append(r)
    pr.out[MACHINE] = keep
    pr.out[SCRIPT_ACTION] = []
    return pr.out, log


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--missions", default="93,94,95,96,10")
    ap.add_argument("--wait", type=int, default=700, help="tiques no máximo por uso")
    a = ap.parse_args()
    for mis in (int(m) for m in a.missions.split(",")):
        t0 = time.perf_counter()
        out, log = run(mis, a.wait)
        print("\n".join(log), flush=True)
        d = os.path.join(F.PAIRS, "synth_m%d_use" % mis)
        os.makedirs(d, exist_ok=True)
        for fn, recs in out.items():
            p = os.path.join(d, "0x%x.jsonl" % fn)
            if not recs:
                if os.path.exists(p):
                    os.remove(p)
                continue
            with open(p, "w", encoding="utf-8") as fh:
                for r in recs:
                    fh.write(json.dumps(r, separators=(",", ":")) + "\n")
        print(mis, {"0x%x" % fn: len(r) for fn, r in out.items() if r}, "%.0f s" % (time.perf_counter() - t0), flush=True)


if __name__ == "__main__":
    main()
