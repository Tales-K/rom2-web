"""Pares SINTÉTICOS das magias que o corpus não executa (etapa 8b, lote 5): Spell_Apply 0x519db8 chamado no Unicorn com estado real.

O episódio m10_mage_s102 roda até o tique T0 sem sonda; daí a sonda de fnprobe.py (Probe) é ligada e, entre dois tiques, Spell_Apply
é chamado direto (ECX = uma magia do livro de quem lança, com +8 = id e +4 = a definição do id trocados; quem lança, alvo, x, y), com o
poder ajustado pela habilidade da esfera (unidade+0xa8+2×esfera = poder + 30 − Mind; o exe faz habilidade − 30 + Mind). Depois da
chamada a magia do livro volta ao que era (os 0x14 bytes). O jogo segue N tiques com a sonda: a lista do mundo aplica as cargas
(0x517949 → 0x51ce12 → 0x51d175 → 0x51d436 → vtable+0x58: 0x51366b no herói, 0x5118be no monstro), os efeitos descontam (0x51cc9f) e
acabam (0x51d337), as áreas andam (0x517cfe...). Por fim a varredura do poder: Spell_Apply de cada id para poder 0..255, sem tique. Na varredura quem lança
fica sem o bit 2 de +0x4c (sem a experiência do lançamento, vtable+0x70: o nível subiria); depois de cada chamada ele volta ao que era.

Cada registro é o de fnprobe (leituras/escritas com os valores, sorteios, objs): o par é coerente por construção, ainda que o estado
não seja um que o jogo alcançaria. Saída: refs/oracle/pairs/synth_m10_mage/<addr>.jsonl (o test:sim lê toda pasta de pairs/).
`--verify N` refaz N chamadas de cada função numa imagem nova só com o estado anterior do registro (fnprobe.replay);
`--verify-only N` só refaz, com os pares já gravados.

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/synth_spells.py [--ticks 400] [--verify 10]
"""
from __future__ import annotations

import json
import os
import random
import struct
import sys
import time

from unicorn import x86_const as X

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import resume as R  # noqa: E402
import fnprobe as F  # noqa: E402

EP, OUT = "m10_mage_s102", "synth_m10_mage"
SPELL_APPLY = 0x519DB8
DEF0, DEF_STRIDE = 0x29A16A0, 0x20          # definição do id k = DEF0 + k × 0x20 (a tabela de data.bin na imagem; nome +4, colunas +8, texto +0x1c)
SPHERE = {2: 1, 3: 1, 4: 1, 6: 2, 7: 2, 8: 2, 9: 2, 0xB: 3, 0xC: 3, 0xD: 3, 0xE: 3, 0xF: 3, 0x11: 4, 0x12: 4, 0x13: 4, 0x14: 5, 0x15: 5, 0x16: 5, 0x17: 5, 0x19: 5, 0x1A: 5, 0x1B: 5, 0x1C: 5, 0x1D: 5}
MAGE, ALLY, MONSTER, MONSTER2 = 1, 24608, 24611, 24612
T0 = 200
# (id, quem lança, alvo, poder): a cena aplicada e tiquetada
SCENE = [
    (4, MAGE, MAGE, 0), (8, MAGE, MAGE, 40), (0xD, MAGE, ALLY, 0), (0x13, MAGE, MONSTER, 0), (4, MAGE, MAGE, 90),
    (0x14, MAGE, MAGE, 0), (0x1C, MAGE, MAGE, 30), (0x14, MAGE, MONSTER, 0), (0x1C, MAGE, MONSTER2, 0),
    (0x15, MAGE, MAGE, 0), (0x1D, MAGE, MONSTER, 0), (0x15, MAGE, MONSTER2, 60), (0x1D, MAGE, ALLY, 10),
    (0xC, MAGE, ALLY, 0), (0xC, MAGE, MAGE, 3),
    (0x12, MAGE, MONSTER, 0), (0x12, MAGE, MAGE, 0), (0x12, MAGE, MONSTER2, 100),
    (0x1B, MAGE, MONSTER, 0),
    (6, MAGE, MONSTER, 0), (0xE, MAGE, MAGE, 0), (0xF, MAGE, MONSTER2, 0),
    (6, MAGE, MAGE, 50), (0xF, MAGE, MAGE, 20), (0xE, MAGE, MONSTER2, 0),   # veneno com proteção de água; Light × Darkness
]
# a varredura do poder (Spell_Apply só): os ids com conta própria
SWEEP = [4, 0x14, 0x15, 0x1D, 6, 0xC, 0x12, 0xE, 0xF, 0x1C, 8, 0xD, 0x13]
SWEEP_STEP = {4: 1, 0x14: 1, 0x15: 1, 6: 1, 0x12: 1}         # passo do poder (o resto de 17 em 17)
FNS = [SPELL_APPLY, 0x517949, 0x542D00, 0x51CE12, 0x51D175, 0x51D337, 0x51D436, 0x51CC9F, 0x51366B, 0x5118BE,
       0x517C1A, 0x517CFE, 0x518681, 0x518594, 0x5183A2, 0x518024, 0x55A8F8, 0x518833, 0x542D50]
STRIDE = {0x51CC9F: 5, 0x517CFE: 3}
# `--scene fire` (lote B da 8b): Fireball (2: projétil, distribuição 3, sem duração → área de modo 0, SpellArea_ApplyAll 0x518833) e Wall
# of Fire (3: distribuição 4, duração 10 → modo 1) lançadas no chão, na célula de um monstro ou de quem lança; saída à parte
FIRE_OUT = "synth_m10_fire"
FIRE_SCENE = [(2, MAGE, MONSTER, 0), (2, MAGE, MONSTER2, 60), (3, MAGE, MONSTER, 0), (2, MAGE, ALLY, 120), (2, MAGE, MAGE, 200),
              (3, MAGE, MONSTER2, 90)]
FIRE_FNS = [SPELL_APPLY, 0x518D1E, 0x518EFD, 0x517C1A, 0x517CFE, 0x518833, 0x518681, 0x51E5DB, 0x552079, 0x51E65B, 0x5183A2,
            0x518024, 0x518594, 0x55A8F8, 0x542D50, 0x51366B, 0x5118BE]

# `--scene bliz` (8b, área progressiva): Blizzard (7) e Acid Stream (9), distribuição 5 → área de modo 2 (Spell_AreaProgressive 0x51806c:
# um passo a cada 3 tiques; Blizzard 32 células sorteadas em ±2, Acid Stream 6 passos pelas tabelas na direção de quem lança), umas no
# alvo (unidade) e outras no chão; saída à parte
BLIZ_OUT = "synth_m10_bliz"
BLIZ_SCENE = [(7, MAGE, MONSTER, 0, False), (9, MAGE, MONSTER2, 60, False), (7, MAGE, ALLY, 120, True), (9, MAGE, MONSTER, 200, True),
              (7, MAGE, MONSTER2, 255, True)]
BLIZ_FNS = [SPELL_APPLY, 0x517C1A, 0x517CFE, 0x51806C, 0x54FCA8, 0x518681, 0x552079, 0x51E65B, 0x542D50, 0x51366B, 0x5118BE]
# `--scene prism`: Spell_PrismaticSpray 0x519c04 chamado direto (ECX = a magia 0xb do livro de quem lança; unidade, alvo), poder 0..255:
# os alvos (Spell_PrismaticTargets 0x579ddf: os inimigos que o grupo vê, até min(poder ÷ 20 + 2, 7)) e Spell_Apply em cada um
PRISM_OUT = "synth_m10_prism"
PRISM_SCENE = [(0xB, MAGE, MONSTER, 0), (0xB, MAGE, MONSTER2, 100), (0xB, MAGE, ALLY, 255), (0xB, MAGE, MONSTER, 140),
               (0xB, ALLY, MONSTER, 60), (0xB, ALLY, MAGE, 200)]
# `--scene bldg` (#94, o dano no prédio): Fireball, Blizzard e Acid Stream no chão, nas células de uma casa (27, Leg's House 100/100) e
# da casa dos ogros (6, 500/500) da m10 — 0x518681 no objeto do mapa da célula → 0x51e65b → 0x5201b2 (vida +0x42)
BLDG_OUT = "synth_m10_bldg"
BLDG_SCENE = [(2, 35, 37, 100), (2, 43, 68, 255), (7, 35, 37, 200), (9, 43, 68, 150), (2, 35, 37, 255)]
BLDG_FNS = [SPELL_APPLY, 0x518D1E, 0x518EFD, 0x517C1A, 0x517CFE, 0x518833, 0x518681, 0x51E65B, 0x5201B2, 0x51806C, 0x54FCA8,
            0x552079, 0x542D50]
# `--scene drain`: Drain Life (0x1a, astral, caso próprio de Spell_Apply: dano (mín. + Rand_One(faixa)) × (100 − proteção astral +0xcc) ÷ 100
# até vida + 10, a experiência vtable+0x6c, 0x56e6b8, a vida do alvo e Unit_AddHeal 0x510484 em quem lança) em monstros e num aliado
DRAIN_OUT = "synth_m10_drain"
DRAIN_SCENE = [(0x1A, ALLY, MONSTER, 0), (0x1A, ALLY, MONSTER2, 60), (0x1A, ALLY, MAGE, 120), (0x1A, ALLY, MONSTER, 255),
               (0x1A, ALLY, MONSTER2, 200), (0x1A, ALLY, ALLY, 90)]
DRAIN_FNS = [SPELL_APPLY, 0x510484, 0x56E6B8, 0x51366B, 0x5118BE]
# `--scene drainmage`: a mesma Drain Life com o MAGO lançando (a experiência pelo dano sobe o nível dentro do lançamento: 0x513128 →
# 0x5128cb → vtable+0x58 → 0x51c3e4 refaz o livro); saída à parte
DRAIN_MAGE_OUT = "synth_m10_drain_mage"
DRAIN_MAGE_SCENE = [(0x1A, MAGE, MONSTER, 0), (0x1A, MAGE, MONSTER2, 60), (0x1A, MAGE, ALLY, 120), (0x1A, MAGE, MONSTER, 255),
                    (0x1A, MAGE, MONSTER2, 200), (0x1A, MAGE, MAGE, 90)]
DRAIN_MAGE_FNS = [SPELL_APPLY, 0x510484, 0x513128, 0x5128CB, 0x51366B, 0x51C3E4]
# `--scene tele`: Teleport (0x17, astral: Unit_TeleportTo 0x55a96c para a célula do ponto) de quem lança para células em volta dele
# (livres ou ocupadas: a que não serve não move), no chão; deslocamentos (dx, dy) a partir da célula de quem lança
TELE_OUT = "synth_m10_tele"
TELE_SCENE = [(MAGE, 3, 0, 0), (MAGE, 0, 4, 60), (MAGE, -3, -2, 120), (ALLY, 2, 2, 30), (MAGE, 0, 0, 90), (ALLY, -4, 1, 200),
              (MAGE, 6, -5, 255)]
TELE_FNS = [SPELL_APPLY, 0x55A96C, 0x56DBA1, 0x56DBFB]
# `--scene earth`: Wall of Earth (0x11, terra: Spell_WallObject 0x51ca4d → área de parede, só nas células sem unidade, 0x551edb) no chão,
# em volta de quem lança e na célula de um monstro; deslocamentos (dx, dy) a partir da célula de quem lança
EARTH_OUT = "synth_m10_earth"
EARTH_SCENE = [(MAGE, 3, 0, 0), (MAGE, 0, 4, 80), (ALLY, 2, -3, 160), (MAGE, -4, 1, 255), (MAGE, 0, 0, 40)]
EARTH_FNS = [SPELL_APPLY, 0x517C1A, 0x517CFE, 0x5182B6, 0x551EDB, 0x518681, 0x542D50, 0x55A8F8]
# `--scene summon`: Summon (0x19, astral: 0x51a595) de quem lança, em si, com poderes que dão os 4 níveis (+0xb2 = poder + 30 − Mind:
# nível = +0xb2 ÷ 25 + 1); o objeto novo (0x50dc2b), o modelo pelo nome (0x50e173), a colocação com raio 6 (0x510089), o grupo novo
SUMMON_OUT = "synth_m10_summon"
SUMMON_SCENE = [(MAGE, 0), (MAGE, 40), (ALLY, 90), (MAGE, 120), (MAGE, 200), (ALLY, 255), (MAGE, 70)]
SUMMON_FNS = [SPELL_APPLY, 0x510089, 0x50E173]
# `--scene animate`: Animate Dead (0x16: 0x51a91f) do mago no chão, nas células com corpos; com `--t0 1600` (corpos nos estados 2 e 3:
# (40,38) dois no 2, (35,39) e (40,37) no 3) e `--t0 2400` (estado 4 nas mesmas células, 3 em (40,36)); (30,30) sem corpo
ANIMATE_OUT = "synth_m10_animate"
ANIMATE_SCENE = [(40, 38, 60), (35, 39, 120), (40, 37, 0), (40, 38, 255), (30, 30, 90), (40, 36, 200)]
ANIMATE_FNS = [SPELL_APPLY, 0x510089, 0x50E173]
# `--scene trap`: a armadilha de magia (0x5503af → 0x4f0832/0x4f086f → 0x4f06ac, a unidade-fantasma de 0x208 bytes na lista
# [[0x6044c4]+0x7c]+0x2c, que Server_WorldTick 0x4f04cf anda com a máquina 0x50f12c e apaga com +0x136 ≠ 0): (tique, ponto, magia,
# poder, alvo) chamados entre os tiques; ponto = deslocamento (dx, dy) da célula do alvo; alvo unidade → 0x4f0832 (ação 0xd), alvo
# ("cell", unidade) → 0x4f086f (ação 0xe, na célula da unidade). Os pares de 0x50f12c ficam só os das fantasmas.
# `--scene reuse` (com `--t0 1600`): o reaproveitamento de [0x672f64] (+0x13c > 4) no Summon e no Animate Dead. Duas invocações no
# começo; no tique 1 delas Unit_Die (0x510a70: +0x148 ≠ 0 → vida −10000, o Corpse_Decay as leva ao estado 5); no tique REUSE_K, o
# Summon e o Animate Dead em (40,38) reaproveitam esses objetos (sem o `new` 0x50dc2b), e um 3.º Summon já não acha nenhum (objeto novo).
# Depois o próprio corpo: Animate Dead em (35,39) (o corpo posto no estado 4: um Ghost novo, Z, na célula), Z com vida −11 e Unit_Die (sem
# +0x148, o corpo fica: estado 2), e o Animate Dead em (35,39) de novo levanta Z, que é também o 1.º desfeito de [0x672f64] (reaproveita a si)
# `--scene cloud` (item 8 da F2): os ramos do fogo e do veneno de SpellArea_FireExtra 0x5189b5 (folha de SpellArea_MarkCells 0x5183a2),
# pela fantasma do script (0x4f086f, como o "Make spell effect" 0x5783be): Poison Cloud numa célula e, 4 tiques depois, Wall of Fire nela
# (o fogo tira a nuvem, vaga 2, e a vaga 1); Poison Cloud noutra e Fireball por cima; e Poison Cloud de novo onde a parede ainda queima
# (o veneno novo sai na hora: vaga 0 com fogo). Mesmo formato do TRAP_SCENE.
CLOUD_OUT = "synth_m10_cloud"
CLOUD_SCENE = [(0, (0, 4), 6, 100, ("cell", MONSTER2)), (4, (0, 4), 3, 100, ("cell", MONSTER2)), (6, (0, 4), 6, 100, ("cell", MONSTER)),
               (10, (0, 4), 2, 100, ("cell", MONSTER)), (14, (0, 4), 6, 100, ("cell", MONSTER2))]
CLOUD_FNS = [0x5183A2, 0x518024, 0x518833, SPELL_APPLY]
REUSE_OUT = "synth_m10_reuse"
REUSE_K = 60
REUSE_FNS = [SPELL_APPLY, 0x510089, 0x50E173]
TRAP_OUT = "synth_m10_trap"
TRAP_SCENE = [(0, (5, 0), 1, 70, MAGE), (0, (3, 1), 2, 80, ("cell", MONSTER)), (3, (4, 2), 5, 100, MONSTER),
              (5, (2, -2), 6, 100, ("cell", MONSTER2)), (8, (1, 1), 0xD, 50, ALLY), (20, (-3, 0), 1, 0, MAGE),
              (20, (0, 3), 2, 255, ("cell", ALLY)), (21, (2, 2), 0x13, 60, MONSTER)]
TRAP_FNS = [0x4F0832, 0x4F086F, 0x4F06AC, 0x4F04CF, 0x50F12C, SPELL_APPLY, 0x519D7F, 0x519998]
PRISM_FNS = [0x519C04, 0x579DDF, 0x579D62, 0x57B080, SPELL_APPLY, 0x518D1E, 0x518EFD, 0x51E65B, 0x51366B, 0x5118BE]


def units(o, corpses: bool = False) -> dict[int, int]:
    return {o.u32(u + 4): u for u in R.unit_list(o, corpses=corpses)}


def call(o, pr: F.Probe, fn: int, ecx: int, args: list[int]) -> None:
    """fn(ECX, args...) com retorno num trampolim (nop + parada no byte seguinte, como fnprobe.replay): o gancho de retorno da sonda
    dispara no nop."""
    tramp = o.stub + 0x200
    o.write(tramp, b"\x90")
    sp = o.stack + o.stack_size - 0x400
    o.write(sp, struct.pack("<%dI" % (1 + len(args)), tramp, *args))
    uc = o.uc
    for r in (X.UC_X86_REG_EAX, X.UC_X86_REG_EBX, X.UC_X86_REG_EDX, X.UC_X86_REG_ESI, X.UC_X86_REG_EDI, X.UC_X86_REG_EBP):
        uc.reg_write(r, 0)
    uc.reg_write(X.UC_X86_REG_ECX, ecx)
    uc.reg_write(X.UC_X86_REG_ESP, sp)
    uc.reg_write(X.UC_X86_REG_EFLAGS, 0x202)
    uc.emu_start(fn, tramp + 1)
    if pr.frames:
        raise RuntimeError("chamada sem retorno: %s" % [hex(f.fn) for f in pr.frames])


def cast(o, pr: F.Probe, sid: int, caster: int, target: int | None, power: int, x: int = 0, y: int = 0, no_xp: bool = False,
         fn: int = SPELL_APPLY) -> None:
    """Spell_Apply(magia sid) de `caster` (endereço) em `target` (endereço ou None: ponto x, y) com o poder `power`."""
    book = o.u32(caster + 0x140)
    data = o.u32(book + 8)
    inst = next(e for e in (o.u32(data + 4 * i) for i in range(o.u32(book + 0xC))) if e)   # a 1.ª magia do livro
    saved_inst = o.read(inst, 0x14)
    sph = SPHERE[sid]
    sk_a = caster + 0xA8 + 2 * sph
    saved_sk = o.read(sk_a, 2)
    mind = struct.unpack("<h", o.read(caster + 0x88, 2))[0]
    o.set_u32(inst + 4, DEF0 + sid * DEF_STRIDE)
    o.write(inst + 8, bytes([sid]))
    if target is not None:
        mo = o.u32(target + 0x10)
        x, y = o.read(mo, 1)[0], o.read(mo + 1, 1)[0]
    saved_caster = o.read(caster, 0x1D0)
    o.write(sk_a, struct.pack("<h", power + 30 - mind))
    if no_xp:                                                        # +0x4c bit 2 apagado: sem experiência (vtable+0x70)
        o.write(caster + 0x4C, bytes([o.read(caster + 0x4C, 1)[0] & ~2 & 0xFF]))
    call(o, pr, fn, inst, [caster, target or 0] if fn != SPELL_APPLY else [caster, target or 0, x, y])
    o.write(inst, saved_inst)
    o.write(caster, saved_caster)                                    # a experiência do lançamento (vtable+0x70) e o que ela refez
    o.write(sk_a, saved_sk)


def main():
    argv = sys.argv[1:]

    def opt(name, default):
        if name in argv:
            i = argv.index(name)
            v = argv[i + 1]
            del argv[i:i + 2]
            return v
        return default
    ticks, nver = int(opt("--ticks", "400")), int(opt("--verify", "0"))
    only = int(opt("--verify-only", "0"))
    sc = opt("--scene", "")
    fire, bliz, prism, bldg, drain, tele, earth = (sc == "fire", sc == "bliz", sc == "prism", sc == "bldg", sc in ("drain", "drainmage"),
                                                   sc == "tele", sc == "earth")
    summon = sc == "summon"
    animate = sc == "animate"
    trap = sc == "trap"
    reuse = sc == "reuse"
    cloud = sc == "cloud"
    global T0
    T0 = int(opt("--t0", str(T0)))
    drain_mage = sc == "drainmage"
    global OUT, FNS
    if fire:
        OUT, FNS = FIRE_OUT, FIRE_FNS
    if bliz:
        OUT, FNS = BLIZ_OUT, BLIZ_FNS
    if prism:
        OUT, FNS = PRISM_OUT, PRISM_FNS
    if bldg:
        OUT, FNS = BLDG_OUT, BLDG_FNS
    if drain:
        OUT, FNS = (DRAIN_MAGE_OUT, DRAIN_MAGE_FNS) if drain_mage else (DRAIN_OUT, DRAIN_FNS)
    if tele:
        OUT, FNS = TELE_OUT, TELE_FNS
    if earth:
        OUT, FNS = EARTH_OUT, EARTH_FNS
    if summon:
        OUT, FNS = SUMMON_OUT, SUMMON_FNS
    if animate:
        OUT, FNS = "%s_t%d" % (ANIMATE_OUT, T0), ANIMATE_FNS
    if trap:
        OUT, FNS = TRAP_OUT, TRAP_FNS
    if reuse:
        OUT, FNS = REUSE_OUT, REUSE_FNS
    if cloud:
        OUT, FNS = CLOUD_OUT, CLOUD_FNS
    if only:                                                         # só o replay dos pares já gravados
        verify(only)
        return
    t_start = time.perf_counter()
    o, ep = R.load_episode(EP)
    R.play(o, ep, T0)
    fns = F.parse_fns(["0x%x" % a for a in FNS], None)
    pr = F.Probe(o, fns, STRIDE)
    o.uc.ctl_flush_tb()                                              # ganchos de memória valem nos blocos traduzidos depois deles
    pr.t = T0
    pr.refresh_objects()
    us = units(o)
    scene = (FIRE_SCENE if fire else BLIZ_SCENE if bliz else PRISM_SCENE if prism else DRAIN_MAGE_SCENE if drain_mage else DRAIN_SCENE if drain
             else SCENE)
    if bldg:                                                         # no chão, na célula do prédio
        for sid, x, y, p in BLDG_SCENE:
            cast(o, pr, sid, us[MAGE], None, p, x, y)
        scene = []
    if tele:                                                         # no chão, em volta de quem lança (a célula de agora)
        for c, dx, dy, p in TELE_SCENE:
            mo = o.u32(us[c] + 0x10)
            cast(o, pr, 0x17, us[c], None, p, (o.read(mo, 1)[0] + dx) & 0xFF, (o.read(mo + 1, 1)[0] + dy) & 0xFF)
        scene = []
    if summon:                                                       # em si (o exe põe a criatura em volta de quem lança)
        for c, p in SUMMON_SCENE:
            cast(o, pr, 0x19, us[c], us[c], p)
        scene = []
    if animate:                                                      # no chão, nas células dos corpos
        for x, y, p in ANIMATE_SCENE:
            cast(o, pr, 0x16, us[MAGE], None, p, x, y)
        scene = []
    if earth:                                                        # no chão, em volta de quem lança; e na célula de um monstro
        for c, dx, dy, p in EARTH_SCENE:
            mo = o.u32(us[c] + 0x10)
            cast(o, pr, 0x11, us[c], None, p, (o.read(mo, 1)[0] + dx) & 0xFF, (o.read(mo + 1, 1)[0] + dy) & 0xFF)
        mo = o.u32(us[MONSTER] + 0x10)
        cast(o, pr, 0x11, us[MAGE], None, 120, o.read(mo, 1)[0], o.read(mo + 1, 1)[0])
        scene = []
    if trap or cloud:                                                # as fantasmas nascem entre os tiques (trap_step)
        scene = []
    magic_l = o.u32(0x672F64) + 4                                    # a CList [0x672f64]+4 (nó: +0 próximo, +8 dado)

    def magic_objs():
        r, x = [], o.u32(magic_l + 4)
        while x:
            r.append(o.u32(x + 8))
            x = o.u32(x)
        return r
    summoned: list[int] = []
    zs: list[int] = []
    if reuse:                                                        # duas invocações (objetos novos) para morrer no tique 1
        before = set(magic_objs())
        cast(o, pr, 0x19, us[MAGE], us[MAGE], 0)
        cast(o, pr, 0x19, us[MAGE], us[MAGE], 120)
        summoned = [a for a in magic_objs() if a not in before]
        print("invocadas: %s" % [hex(a) for a in summoned], flush=True)
        scene = []

    def reuse_step(k):
        if not reuse:
            return
        if k == 1:
            for a in summoned:
                call(o, pr, 0x510A70, a, [])                         # Unit_Die (fastcall)
        if k == REUSE_K:
            print("estados +0x13c: %s" % [(hex(a), o.read(a + 0x13C, 1)[0]) for a in magic_objs()], flush=True)
            cast(o, pr, 0x19, us[MAGE], us[MAGE], 200)
            cast(o, pr, 0x16, us[MAGE], None, 60, 40, 38)
            cast(o, pr, 0x19, us[MAGE], us[MAGE], 40)
            print("depois: %s" % [(hex(a), o.read(a + 0x13C, 1)[0]) for a in magic_objs()], flush=True)
        if k == REUSE_K + 5:
            for a in R.unit_list(o, corpses=True):                   # os corpos de (35,39) no estado 4 (vida −41): o Animate Dead dá Ghost (0x45, não morto-vivo)
                mo = o.u32(a + 0x10)
                if o.read(a + 0x13C, 1)[0] in (2, 3) and o.read(mo, 2) == bytes([35, 39]):
                    o.write(a + 0x94, struct.pack("<h", -41))
                    o.write(a + 0x13C, bytes([4]))
            before = set(magic_objs())
            cast(o, pr, 0x16, us[MAGE], None, 90, 35, 39)
            zs[:] = [a for a in magic_objs() if a not in before]
            print("Z: %s" % [hex(a) for a in zs], flush=True)
        if k == REUSE_K + 6:
            for a in zs:
                o.write(a + 0x94, struct.pack("<h", -11))
                call(o, pr, 0x510A70, a, [])
        if k == REUSE_K + 40:
            print("estados +0x13c: %s; Z nos cadáveres: %s" % ([(hex(a), o.read(a + 0x13C, 1)[0]) for a in magic_objs()],
                  [hex(a) for a in R.unit_list(o, corpses=True) if a in zs]), flush=True)
            cast(o, pr, 0x16, us[MAGE], None, 30, 35, 39)
            print("depois: %s" % [(hex(a), o.read(a + 0x13C, 1)[0]) for a in magic_objs()], flush=True)
    for sid, c, t, p, *g in scene:
        if prism:
            if o.u32(us[c] + 0x140):
                cast(o, pr, sid, us[c], us[t], p, fn=0x519C04)
        elif fire or (g and g[0]):                                                     # no chão: a célula do alvo (Spell_Apply com alvo 0)
            mo = o.u32(us[t] + 0x10)
            cast(o, pr, sid, us[c], None, p, o.read(mo, 1)[0], o.read(mo + 1, 1)[0])
        else:
            cast(o, pr, sid, us[c], us.get(t), p)
    reg = o.u32(o.u32(0x6044C4) + 0x7C)
    phantoms: set[int] = set()

    def trap_step(k):
        for t, (dx, dy), sid, p, tgt in TRAP_SCENE if trap else CLOUD_SCENE if cloud else []:
            if t != k:
                continue
            cell = isinstance(tgt, tuple)
            mo = o.u32(us[tgt[1] if cell else tgt] + 0x10)
            tx, ty = o.read(mo, 1)[0], o.read(mo + 1, 1)[0]
            if cell:
                call(o, pr, 0x4F086F, reg, [(tx + dx) & 0xFF, (ty + dy) & 0xFF, tx, ty, sid, p])
            else:
                call(o, pr, 0x4F0832, reg, [(tx + dx) & 0xFF, (ty + dy) & 0xFF, us[tgt], sid, p])
            x = o.u32(reg + 0x2C + 4)
            while x:
                phantoms.add(o.u32(x + 8))
                x = o.u32(x)
    print("cena: %d lançamentos; %d tiques" % (len(scene), ticks), flush=True)
    import original_episode as oe
    hero = o.meta["hero"]
    pend = [a for a in sorted(oe.normalize_script(ep["script"]), key=lambda a: a["t"]) if a["t"] >= T0]
    for step in range(T0, T0 + ticks):
        while pend and pend[0]["t"] <= step:
            R.apply_action(o, pend.pop(0), hero)
        pr.before_tick(step)
        trap_step(step - T0)
        reuse_step(step - T0)
        o.tick()
    us = units(o, corpses=True)                                     # a maga pode ter caído na cena (o registro continua)
    pr.t = T0 + ticks
    pr.refresh_objects()
    n = 0
    for sid in ([] if drain_mage else [0x1A] if drain else [] if fire or bliz or prism or bldg or tele or earth or summon or animate or trap or reuse or cloud else SWEEP):
        for p in range(0, 256, SWEEP_STEP.get(sid, 17)):
            tgt = us[MONSTER] if sid in (0x12, 0x1D, 0x1C, 0x1A) and MONSTER in us else us[MAGE]
            cast(o, pr, sid, us[MAGE], tgt, p, no_xp=True)
            n += 1
    print("varredura: %d lançamentos" % n, flush=True)
    if trap:                                                         # a máquina só nas fantasmas
        pr.out[0x50F12C] = [r for r in pr.out[0x50F12C] if r["this"] in phantoms]
        print("fantasmas: %s" % [hex(a) for a in sorted(phantoms)], flush=True)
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
    print(json.dumps({"s": round(time.perf_counter() - t_start, 1), "per_fn": per, "out": out_dir}), flush=True)
    if nver:
        verify(nver)


def verify(nver: int) -> None:
    """Refaz até `nver` chamadas de cada função gravada numa imagem nova só com o estado anterior do registro (fnprobe.replay)."""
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
        t0 = time.perf_counter()
        e = F.replay(EP, {a: fns[a]}, sample)
        print("  0x%x: %d/%d iguais (%.1f s)" % (a, len(sample) - len(e), len(sample), time.perf_counter() - t0), flush=True)
        k += len(sample)
        errs += e
    print("replay de %d chamadas: %s" % (k, "IDÊNTICO" if not errs else "%d diferentes: %s" % (len(errs), errs[:5])), flush=True)
    if errs:
        sys.exit(1)


if __name__ == "__main__":
    main()
