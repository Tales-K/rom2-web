"""F3.3 — o visual de cada magia no ORIGINAL, tique a tique (notes/visual-magias.md).

Cópia `a2_diff` (a `a2_lab` — rand() do cliente constante — mais o relógio virtual: o servidor só anda quando o arnês manda;
make_diff_runtime.py). O jogo abre uma vez; cada corrida recarrega `m10_mage` pelo F3 com a semente fixa da cena (scene.json),
dá as 29 magias ao herói (Unit_AddSpellToBook, como o `#modify self +spell n`), põe as 5 habilidades das esferas em `skills`, anda
o herói até `hero_to`, para, e no tique `cast_at` lança a magia pela ordem do cliente (pacote 0x1e/0x1f, o mesmo dos cliques) —
salvo as 5 sem índice na tabela do cliente 0x5f8120 (9, 14, 15, 28, 29), lançadas por Spell_Apply 0x519db8 direto (caixa de
correio, thread principal, entre dois tiques). Depois anda 1 tique por vez e, a cada tique, grava:
  - o quadro da vista da missão (848×768 da área cliente; o cliente desenha entre dois tiques do GATE);
  - os objetos de efeito do CLIENTE: CMap da vista+0x9ec (vtable 0x5cd6f0; criados pelos pacotes 0x86/0x8b/0x8c em 0x40d9b2;
    tique 0x46c1d0 e desenho 0x46cb7b): tipo +0x24 (projectiles.reg), posição +8/+0xc (1/256 de célula), z +0x10, tela +0x54/+0x58,
    altura +0x6c, direção +0x70, quadro +0x74, contador +0x9c, passos restantes +0xa8;
  - os efeitos presos às unidades do cliente (CArray +0x130: tipo << 16 | contador; desenho de partículas 0x4676de);
  - a câmera da vista (+0x5c/+0x60, em células).
A corrida "base" (sem magia) dá o fundo: a diferença quadro a quadro isola o efeito (spell_visual_compare.py).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/refcap/spellvis/orig_spells.py [--spells 1,2,...|all] [--no-base]
        [--out refs/spellvis/orig] [--minutes 1385]

`--minutes`: a hora do dia no lançamento (F3.3 L2: luz de noite e de dia; Rig.set_time).
`shots` na cena (scene_fight.json; `--no-shots` desliga): telas INTEIRAS (1024×768, com o HUD e o cursor desenhado pelo jogo) em
tiques fixos, para o visualcmp — refs/original/<id>.png (o par do ours_spells.mjs em refs/ours/<id>.png). O mouse vai a `mouse`
("hero", "enemy" = a unidade do tipo do alvo viva mais perto do herói, "away" = (940,497) no painel, ou [x, y]), com a mesma conta
de tela nos dois lados (célula − câmera) × 32, 38 px acima do pé (o centro do retângulo de seleção); `select` (mesmos valores) antes da tela: botão direito no terreno
(60,470), que tira a seleção, e clique esquerdo na unidade — a seleção fica para o resto da corrida; `step` tiques depois do clique;
`reselect` (mesmos valores) depois da tela: a mesma seleção, para os tiros seguintes
(a seleção do original só aparece com o servidor andando), nos dois lados.

Trava ABSOLUTA da pasta principal (scratch/refcap.lock da cópia de trabalho principal, também a partir de um worktree); o jogo fecha
no fim, também em erro. Nada de tela cheia: o arnês em janela (launch.Game, dgVoodoo em janela, vigia do modo do monitor).
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import subprocess
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO, "tools", "refcap", "diff"))
import original_episode as oe  # noqa: E402  (define A2_RUN_DIR = a2_diff)
import orig_trace  # noqa: E402
import capture  # noqa: E402
import flows  # noqa: E402
from vclock import SPELL_INDEX  # noqa: E402


def main_checkout() -> str:
    """Pasta da cópia de trabalho PRINCIPAL (a trava e o `scratch/` são dela, mesmo rodando de um worktree)."""
    try:
        common = subprocess.check_output(["git", "-C", REPO, "rev-parse", "--path-format=absolute", "--git-common-dir"],
                                         text=True).strip()
        return os.path.dirname(common)
    except Exception:  # noqa: BLE001
        return REPO


MAIN = main_checkout()
orig_trace.LOCK = os.path.join(MAIN, "scratch", "refcap.lock")

GET_APP = 0x401C60
SPELL_APPLY = 0x519DB8
FX_VT = 0x5CD6F0
CUNIT_VT = 0x5CD5D0
VIEW_W, VIEW_H = 848, 768
DAYNIGHT = 0x622770                                       # opção "Day/Night changes"


def cmap_values(p, m: int) -> list[tuple[int, int]]:
    """(chave, valor) de um CMap<short, ptr> do MFC: +4 tabela, +8 tamanho; CAssoc {próximo, hash, chave, valor}."""
    out = []
    table, size = p.u32(m + 4), p.u32(m + 8)
    if not table or size > 4096:
        return out
    heads = struct.unpack(f"<{size}I", p.read(table, 4 * size))
    for h in heads:
        a, n = h, 0
        while a and n < 4096:
            nxt, _hv, key, val = struct.unpack("<IIII", p.read(a, 16))
            out.append((key & 0xFFFF, val))
            a, n = nxt, n + 1
    return out


def carray(p, a: int, n_max: int = 64) -> list[int]:
    data, size = p.u32(a + 4), p.i32(a + 8)
    if not data or size <= 0:
        return []
    size = min(size, n_max)
    return list(struct.unpack(f"<{size}I", p.read(data, 4 * size)))


def read_fx(p, fx: int) -> dict:
    b = p.read(fx, 0x158)
    i = lambda o: struct.unpack_from("<i", b, o)[0]  # noqa: E731
    d = {"addr": hex(fx), "vt": hex(i(0)), "type": i(0x24), "x": i(8) / 256, "y": i(0xC) / 256, "z": i(0x10),
         "sx": i(0x54), "sy": i(0x58), "alt": i(0x6C), "dir": i(0x70), "frame": i(0x74), "count": i(0x9C), "left": i(0xA8),
         "tx": i(0x90) / 256, "ty": i(0x94) / 256, "tunit": struct.unpack_from("<h", b, 0x8E)[0], "mode": b[0x8C]}
    trail = carray(p, fx + 0x144, 16)
    if trail:
        d["trail"] = [[(t & 0xFFFF) / 256, (t >> 16) / 256] for t in trail]
    return d


class Rig:
    def __init__(self, s: oe.Session, scene: dict):
        self.s, self.p, self.vc, self.sc = s, s.p, s.vc, scene

    def view(self) -> int:
        return self.p.u32(self.vc.call(GET_APP) + 0xD0)

    def camera(self, view: int) -> list[int]:
        return [self.p.i32(view + 0x5C), self.p.i32(view + 0x60)]

    def set_camera(self, view: int, cx: int, cy: int):
        """Rola a vista pelas mesmas rotinas da borda da tela (0x403f4f x, 0x403fc5 y; thiscall(view, ±1))."""
        stuck = 0
        for _ in range(400):
            x, y = self.camera(view)
            if (x, y) == (cx, cy):
                return
            if x != cx:
                self.vc.call(0x403F4F, view, [1 if cx > x else 0xFFFFFFFF])
            if y != cy:
                self.vc.call(0x403FC5, view, [1 if cy > y else 0xFFFFFFFF])
            if self.camera(view) == [x, y]:
                # a rolagem anda uma vez por quadro desenhado (ou parou na borda): espera um quadro antes de desistir
                stuck += 1
                if stuck > 4:
                    break
                self.vc.wait_gate(1)
            else:
                stuck = 0
        print("   [aviso] câmera em", self.camera(view), "pedida", (cx, cy), flush=True)

    def effects(self, view: int) -> list[dict]:
        out = []
        for key, val in cmap_values(self.p, view + 0x9EC):
            try:
                d = read_fx(self.p, val)
            except OSError:
                continue
            d["key"] = key
            out.append(d)
        return sorted(out, key=lambda d: d["key"])

    def unit_fx(self, view: int) -> list[dict]:
        out = []
        for key, cu in cmap_values(self.p, view + 0x9D0):
            try:
                lst = carray(self.p, cu + 0x130)
                if lst:
                    out.append({"unit": key, "x": self.p.i32(cu + 8) / 256, "y": self.p.i32(cu + 0xC) / 256,
                                "fx": [[v >> 16, v & 0xFFFF] for v in lst]})
            except OSError:
                continue
        return out

    def set_time(self, view: int, minutes: int):
        """Hora do dia como o recálculo forçado 0x41d3b9(vista, 1) — 0x474d98(minutos), 0x4a5dd2(mapa, 1, 1, 0, 0), 0x404910(vista),
        0x47e345(), vista +0xdc = +0x74 = 1, mensagem 0x404 —, mas com os minutos pedidos e não os do relógio (app+0x408 >> 4) + 0x168. A opção
        "Day/Night changes" (DAT_00622770) fica ligada só durante a chamada e desligada na corrida (o recálculo periódico de 20 em 20
        minutos voltaria a hora do relógio); `run` devolve o valor no fim."""
        p, vc = self.p, self.vc
        old = p.u32(DAYNIGHT)
        p.write(DAYNIGHT, struct.pack("<I", 1))
        try:
            vc.call(0x474D98, 0, [minutes])
            vc.call(0x4A5DD2, p.u32(view + 0x80), [1, 1, 0, 0])
            vc.call(0x404910, view)
            vc.call(0x47E345)
            p.write(view + 0xDC, struct.pack("<I", 1))
            p.write(view + 0x74, struct.pack("<I", 1))
            frame = p.u32(vc.call(GET_APP) + 0xD8)           # e a mensagem 0x404 da janela (vtable+0x48), como o fim de 0x41d3b9
            vc.call(p.u32(p.u32(frame) + 0x48), frame, [0x404, 0, 0])
        finally:
            p.write(DAYNIGHT, struct.pack("<I", 0))           # desligada na corrida: o recálculo periódico não volta a hora
        return {"c4": p.u32(0x6226C4), "c8": p.u32(0x6226C8), "daynight_opt": old}

    def client_anim(self, view: int) -> list[list]:
        """A animação de cada unidade do cliente (CMap vista+0x9D0; 0x46617c/0x4632a1, F3.2): [id, tipo +0x24, x, y, +0x8c estado do
        pacote, +0x78 desenhado, +0xa8 tiques, +0x9c contador, +0x74 índice, +0x70 direção, +0x184]"""
        out = []
        for key, cu in cmap_values(self.p, view + 0x9D0):
            try:
                b = self.p.read(cu, 0x188)
            except OSError:
                continue
            i = lambda o: struct.unpack_from("<i", b, o)[0]
            out.append([key, i(0x24), i(8) / 256, i(0xC) / 256, b[0x8C], i(0x78), i(0xA8), i(0x9C), i(0x74), i(0x70), b[0x184]])
        return sorted(out)

    def damage_numbers(self, view: int) -> list[list]:
        """Os números de dano do cliente (CArray vista +0x3f54: dados +4, quantos +8, 0x24 bytes cada; 0x45c4ea): [valor +4, dx +0xc,
        dy +0x10, nascido +0x14 (timeGetTime), lado +0x18 (1 = outro jogador), selo +0x20 e, da unidade +0x1c,
        unidade +0x64, +0x68, +0x6c, +0x7c] — a unidade como no desenho 0x45c6cd."""
        out = []
        n = self.p.i32(view + 0x3F54 + 8)
        data = self.p.u32(view + 0x3F54 + 4)
        for i in range(max(0, min(n, 32))):
            b = self.p.read(data + 0x24 * i, 0x24)
            v = struct.unpack_from("<9i", b, 0)
            cu = v[7] & 0xFFFFFFFF
            try:
                u = struct.unpack("<4i", self.p.read(cu + 0x64, 16)) + (self.p.i32(cu + 0x7C),)
            except OSError:
                u = ()
            out.append([v[1], v[3], v[4], v[5] & 0xFFFFFFFF, v[6], v[8]] + list(u))
        return out

    def client_unit(self, view: int, uid: int) -> dict | None:
        for key, cu in cmap_values(self.p, view + 0x9D0):
            if key == uid:
                return {"x": self.p.i32(cu + 8) / 256, "y": self.p.i32(cu + 0xC) / 256, "hp": self.p.i16(cu + 0x104),
                        "w10e": self.p.i16(cu + 0x10E),   # o peso da ficha (0x46aa1d: +0x10e / 10 e % 10)
                        "mana": [self.p.i16(cu + 0x148), self.p.i16(cu + 0x14A)]}   # a mana da ficha (0x4699d2: +0x9a, +0x9c)
        return None


SHOT_AWAY = (940, 497)                                   # o painel em branco (M10["hud_blank"] do run_scenarios.py)
SHOT_TERRAIN = (60, 470)


def shot_pos(sc: dict, f: dict, mouse) -> tuple[int, int]:
    """A posição de tela do mouse de um tiro (a mesma conta no ours_spells.mjs)."""
    def px(x: float, y: float) -> tuple[int, int]:
        cx, cy = sc["camera"]
        return int(round((x - cx) * 32)), int(round((y - cy) * 32)) - 38   # o centro do retângulo de seleção (herói [288,341,320,383] com o pé em 400; 0x4180c6)
    if mouse == "hero":
        return px(f["hero"]["x"], f["hero"]["y"])
    if mouse == "enemy":
        h = f["hero"]
        alive = [a for a in f["anim"] if a[1] == sc["target"]["type"] and a[10] == 0]
        a = min(alive, key=lambda a: (a[2] - h["x"]) ** 2 + (a[3] - h["y"]) ** 2)
        # o centro da CÉLULA da unidade (a cobra andando em x 25,996 com o mouse na célula 26: o original não a acha sob o cursor)
        return px(int(a[2]) + 0.5, int(a[3]) + 0.5)
    if mouse == "downed":                                 # a caída (+0x184 = 1) do tipo do alvo mais perto do herói
        h = f["hero"]
        down = [a for a in f["anim"] if a[1] == sc["target"]["type"] and a[10] == 1]
        a = min(down, key=lambda a: (a[2] - h["x"]) ** 2 + (a[3] - h["y"]) ** 2)
        return px(int(a[2]) + 0.5, int(a[3]) + 0.5)
    if mouse == "away":
        return SHOT_AWAY
    return int(mouse[0]), int(mouse[1])


def fog_rows(rig: Rig) -> list[str]:
    """Os bits da névoa do cliente (mapa da vista +0x80: dados em +0xc, largura vista +0x84, altura +0x88; u16 por célula, 0x8000
    explorada, 0x4000 vista agora — 0x460b76 marca 0xc000 em 2 × 2): uma linha por y, um dígito por célula = bits >> 14."""
    p = rig.p
    view = rig.view()
    w, h = p.u32(view + 0x84), p.u32(view + 0x88)
    raw = p.read(p.u32(p.u32(view + 0x80) + 0xC), w * h * 2)
    v = struct.unpack(f"<{w * h}H", raw)
    return ["".join(str(v[y * w + x] >> 14) for x in range(w)) for y in range(h)]


def select_unit(rig: Rig, f: dict, target) -> dict:
    """Botão direito no terreno (tira a seleção) e clique esquerdo na unidade `target` (valores do shot_pos). No cliente o clique é a
    seleção do retângulo 0x417986 (chamada pelo soltar do botão, 0x4175c7, sem seleção ou fora do cursor de ação): sem Shift tira a
    seleção e marca a ÚLTIMA desenhada cujo retângulo (vista +0x10c) cruza o do clique, de qualquer dono, se não é estrutura (0x5cd398)
    — no próprio quadro, sem o servidor. Devolve [quantas +0x140, a 1.ª +0x138, a sob o mouse +0x994] em cada passo."""
    s, vc = rig.s, rig.vc
    sel = lambda: [rig.p.i32(rig.view() + 0x140), rig.p.u32(rig.view() + 0x138), rig.p.u32(rig.view() + 0x994)]
    dbg = {"before": sel()}
    s.inp.click(*SHOT_TERRAIN, button="right")
    vc.wait_gate(2)
    dbg["right"] = sel()
    # o cliente acha a unidade sob o mouse ao desenhar (vista +0x994): um quadro com o mouse em cima antes do clique
    q = shot_pos(rig.sc, f, target)
    s.inp.move(*q)
    vc.wait_gate(3)
    dbg["pos"], dbg["moved"] = list(q), sel()
    s.inp.click(*q)
    vc.wait_gate(2)
    dbg["left"] = sel()
    return dbg


def take_shot(rig: Rig, sh: dict, f: dict, out: str) -> dict:
    s, vc = rig.s, rig.vc
    seldbg = None
    if sh.get("select"):
        seldbg = select_unit(rig, f, sh["select"])
        # `step` tiques aqui e no nosso — os quadros seguintes ficam `step` tiques à frente nos dois lados
        for _ in range(int(sh.get("step", 0))):
            vc.step(1, alive=s.g.check_alive)
        vc.wait_gate(2)
    pos = shot_pos(rig.sc, f, sh.get("mouse", "away"))
    s.inp.move(*pos)
    vc.wait_gate(4)
    os.makedirs(out, exist_ok=True)
    capture.grab(s.g).save(os.path.join(out, f"{sh['id']}.png"))
    meta = {"id": sh["id"], "k": f["k"], "t16": f["t16"], "mouse": list(pos), "select": sh.get("select"), "hero": f["hero"],
            "by": "tools/refcap/spellvis/orig_spells.py (shots)"}
    meta["fog"] = fog_rows(rig)
    if seldbg is not None:
        meta["select_dbg"] = seldbg
    app = rig.vc.call(GET_APP)
    meta["app404"] = rig.p.u32(app + 0x404)                 # estado da aplicação: == 1 liga o mouse da vista (0x40b2b8) e o hover 0x4180c6
    meta["hover"] = rig.p.u32(rig.view() + 0x994)           # unidade sob o cursor (0x4180c6)
    view = rig.view()
    meta["mouse_app"] = [rig.p.i32(0x604510), rig.p.i32(0x604514)]   # o mouse da aplicação (0x604500 +0x10/+0x14)
    n = rig.p.i32(view + 0x134)                                       # retângulos de seleção desenhados (+0x10c, ids +0x120)
    rd, ids = rig.p.u32(view + 0x10C + 4), rig.p.u32(view + 0x120 + 4)
    meta["sel_rects"] = [[rig.p.i16(ids + 2 * i)] + list(struct.unpack("<4i", rig.p.read(rd + 16 * i, 16))) for i in range(max(0, min(n, 64)))]
    if sh.get("reselect"):                                   # devolve a seleção (ex.: o herói) para os tiros seguintes
        meta["reselect_dbg"] = select_unit(rig, f, sh["reselect"])
    with open(os.path.join(out, f"{sh['id']}.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, indent=1)
    s.inp.move(*flows.MOUSE_AWAY)
    vc.wait_gate(2)
    return meta


def run(rig: Rig, sid: int | None, out_dir: str, log_all: dict, shots_out: str | None = None):
    s, p, vc, sc = rig.s, rig.p, rig.vc, rig.sc
    seed = int(sc["seed"])
    s.load(sc["state"], seed)
    s.rd.rescan()
    s.rd.set_seed(seed)
    vc.time_on(oe.VTIME0)
    units = s.rd.units()
    hero = s.hero_id(units)
    ha0 = s.unit_addr(hero)
    srv0 = [p.i16(ha0 + 0xBE), p.read(ha0 + 0xC0, 1)[0], p.read(ha0 + 0xB4, 1)[0], p.read(ha0 + 0xB5, 1)[0], p.i16(ha0 + 0xA6), p.i16(ha0 + 0x8E), p.i16(ha0 + 0x90)]   # antes do setup
    ha = s.setup({"spells": list(range(1, 30)) if sc.get("spells") else []}, hero)["hero_addr"]   # o guerreiro (scene_melee) não tem livro
    srv1 = [p.i16(ha + 0xBE), p.read(ha + 0xC0, 1)[0], p.read(ha + 0xB4, 1)[0], p.read(ha + 0xB5, 1)[0], p.i16(ha + 0xA6), p.i16(ha + 0x8E), p.i16(ha + 0x90)]   # depois
    for sph in range(1, 6):                               # habilidades das esferas (+0xa8 + 2i): poder alto e igual nas corridas
        p.write(ha + 0xA8 + 2 * sph, struct.pack("<h", int(sc["skills"])))
    tgt = int(sc["target"]["id"])
    view = rig.view()
    rig.set_camera(view, *sc["camera"])
    if sc.get("attack"):                                    # a cena de golpe (scene_melee.json): o herói ataca o alvo (pacote 0x19)
        vc.command("attack", [hero], target=int(sc["target"]["id"]))
    else:
        vc.command("move", [hero], x=sc["hero_to"][0], y=sc["hero_to"][1])
    step, stop = 0, sc.get("stop_at")                       # stop_at null (ou depois do cast_at): o herói segue andando
    while step < sc["cast_at"]:
        n = (min(stop, sc["cast_at"]) if stop is not None and step < stop else sc["cast_at"]) - step
        vc.step(n, alive=s.g.check_alive)
        step += n
        if step == stop:
            vc.command("stop", [hero])
    s.rd.rescan()
    rig.set_camera(view, *sc["camera"])
    light = rig.set_time(view, int(sc["minutes"])) if sc.get("minutes") is not None else         {"c4": p.u32(0x6226C4), "c8": p.u32(0x6226C8), "daynight_opt": p.u32(DAYNIGHT)}
    if sc.get("minutes") is not None:
        # a vista guarda o chão desenhado: a hora nova só aparece no que for redesenhado (a área nova, o fogo...). Rolar uma tela
        # inteira para longe, desenhar e voltar redesenha tudo.
        cx, cy = sc["camera"]
        rig.set_camera(view, cx + 20, cy)
        vc.wait_gate(3)
        rig.set_camera(view, cx, cy)
        vc.wait_gate(3)
    meta = {"spell": sid, "light": light, "hero": hero, "hero_addr": hex(ha), "t16": s.srv.time16(), "units": s.rd.units(), "hero_srv_load": srv0, "hero_srv_setup": srv1}
    if sid is not None:
        spec = sc["spells"][str(sid)]
        if sc.get("mana", True):                              # (a cena das telas inteiras não: a barra de mana do original sai
            p.write(ha + 0x9A, struct.pack("<hh", 2000, 2000))   # 20× mais longa com mana > máxima) mana (a máxima volta no próximo recálculo; o gasto vem antes)
        if spec.get("hurt"):
            hpmax = p.i16(ha + 0x96)
            p.write(ha + 0x94, struct.pack("<h", max(1, hpmax // 3)))
        to = spec["to"]
        tx, ty = sc["target"]["cell"] if to == "unit" else sc["point"] if to == "point" else (None, None)
        meta["how"] = "order" if sid in SPELL_INDEX else "Spell_Apply"
        if sid in SPELL_INDEX:
            if to == "unit":
                vc.command("cast_unit", [hero], target=tgt, spell=sid)
            elif to == "self":
                vc.command("cast_unit", [hero], target=hero, spell=sid)
            else:
                vc.command("cast_point", [hero], x=tx, y=ty, spell=sid)
        else:
            book = p.u32(ha + 0x140)
            data, size = p.u32(book + 8), p.i32(book + 0xC)
            inst = next((e for e in (p.u32(data + 4 * k) for k in range(size)) if e and p.u8(e + 8) == sid), 0)
            if not inst:
                raise RuntimeError(f"magia {sid} fora do livro")
            ta = s.unit_addr(tgt) if to == "unit" else ha if to == "self" else 0
            if ta:
                mo = p.u32(ta + 0x10)
                tx, ty = p.u8(mo), p.u8(mo + 1)
            vc.call(SPELL_APPLY, inst, [ha, ta or 0, tx & 0xFF, ty & 0xFF])
    os.makedirs(out_dir, exist_ok=True)
    frames = []
    shots: dict[int, list[dict]] = {}
    for sh in (sc.get("shots") or []) if shots_out else []:
        shots.setdefault(int(sh["k"]), []).append(sh)
    for k in range(int(sc["ticks"]) + 1):
        if k:
            vc.step(1, alive=s.g.check_alive)
        vc.wait_gate(3)                                    # 2 quadros desenhados depois do tique
        img = capture.grab(s.g).crop((0, 0, VIEW_W, VIEW_H))
        img.save(os.path.join(out_dir, f"t{k:03d}.png"))
        f = {"k": k, "t16": s.srv.time16(), "camera": rig.camera(view), "fx": rig.effects(view), "ufx": rig.unit_fx(view),
             "hero": rig.client_unit(view, hero), "target": rig.client_unit(view, tgt), "anim": rig.client_anim(view)}
        try:
            f["nums"] = rig.damage_numbers(view)
        except OSError:
            f["nums"] = None
        # o bloco do herói no servidor que a ficha do cliente copia (0x4699d2): defesa +0xbe, absorção +0xc0, dano +0xb4/+0xb5, ataque +0xa6; e a carga +0x8e (itens) e +0x90 (o peso da ficha, 0x46aa1d)
        f["hero_srv"] = [p.i16(ha + 0xBE), p.read(ha + 0xC0, 1)[0], p.read(ha + 0xB4, 1)[0], p.read(ha + 0xB5, 1)[0], p.i16(ha + 0xA6), p.i16(ha + 0x8E), p.i16(ha + 0x90), p.i16(ha + 0x9A), p.i16(ha + 0x9C)]
        frames.append(f)
        for sh in shots.get(k, []):
            f.setdefault("shots", []).append(take_shot(rig, sh, f, shots_out))
    if sc.get("minutes") is not None:
        p.write(DAYNIGHT, struct.pack("<I", light["daynight_opt"]))
    meta["frames"] = frames
    with open(os.path.join(out_dir, "log.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, indent=1)
    n_fx = max((len(f["fx"]) for f in frames), default=0)
    log_all[str(sid) if sid is not None else "base"] = {"max_fx": n_fx, "types": sorted({e["type"] for f in frames for e in f["fx"]}),
                                                       "ufx": sorted({x[0] for f in frames for u in f["ufx"] for x in u["fx"]})}
    print(f"   {sid if sid is not None else 'base'}: {log_all[str(sid) if sid is not None else 'base']}", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spells", default="all")
    ap.add_argument("--no-base", action="store_true")
    ap.add_argument("--scene", default=os.path.join(HERE, "scene.json"))
    ap.add_argument("--out", default=os.path.join(REPO, "refs", "spellvis", "orig"))
    ap.add_argument("--minutes", type=int, default=None, help="hora do dia (minutos desde 0h) no lançamento; omitido = a do jogo")
    ap.add_argument("--no-shots", action="store_true", help="sem as telas inteiras de `shots` da cena")
    ap.add_argument("--shots-out", default=os.path.join(REPO, "refs", "original"))
    a = ap.parse_args()
    sc = json.load(open(a.scene, encoding="utf-8"))
    if a.minutes is not None:
        sc["minutes"] = a.minutes
    ids = list(range(1, 30)) if a.spells == "all" else [] if a.spells == "none" else [int(x) for x in a.spells.split(",")]
    runs: list[int | None] = ([] if a.no_base else [None]) + ids
    log_all: dict = {}
    orig_trace.acquire_lock("spellvis")
    try:
        with oe.Session(max_runtime=60 + 40 * len(runs)) as s:
            rig = Rig(s, sc)
            for sid in runs:
                d = os.path.join(a.out, "base" if sid is None else f"s{sid:02d}")
                try:
                    run(rig, sid, d, log_all, None if a.no_shots else a.shots_out)
                except Exception:  # noqa: BLE001
                    log_all[str(sid)] = {"error": traceback.format_exc()}
                    traceback.print_exc()
                    s.g.check_alive()
    finally:
        orig_trace.release_lock()
        os.makedirs(a.out, exist_ok=True)
        with open(os.path.join(a.out, "summary.json"), "w", encoding="utf-8") as fh:
            json.dump(log_all, fh, indent=1)
        from launch import list_game_pids
        print("allods2 restantes:", list_game_pids(), flush=True)


if __name__ == "__main__":
    main()
