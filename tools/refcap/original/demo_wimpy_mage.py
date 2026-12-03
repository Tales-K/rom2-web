"""Demonstração no ORIGINAL: mago NPC "wimpy" que foge com Teleport (frente DEMO-PREP, 19/10).

Não existe, nas missões que a biblioteca de estados alcança (10 e 20), um mago inimigo que tenha Teleport (os templates
203/204/303/304/403/404/405 não aparecem em nenhum mapa). Por isso o script monta a cena na missão 10 (`m10_start`) com o
único mago NPC dela, **Skrakan** (unidade 32, jogador 8, template 2000 CH_Scrakan, vida 254, mana 630, livro
Lightning/Stone Curse/Heal/Shield), escrevendo na memória do allods2.exe:

1. diplomacia (matriz do servidor, objeto IA+0xa8bc: byte [D+8 + p*0x46 + q], bit 0 = aliado/paz): os monstros (jogadores 3, 5,
   6, 7) ficam em paz com o herói durante a caminhada; depois Skrakan vira inimigo do herói (opcional: --keep-monsters);
2. livro de magias (+0x140 da unidade servidor; array MFC em +8/+0xC, objeto de magia 0x14 B: vtable 0x5d1160, +4 definição,
   +8 id, +9 alcance, +0xa defensiva, +0xc mana): acrescenta Teleport (id 23) num objeto alocado com o `operator new` do
   próprio jogo (0x401880, chamado por CreateRemoteThread; assim o jogo pode liberar o objeto normalmente);
3. Wimpy (+0x1c4 → +0x44, vida absoluta) = --wimpy; vida (+0x94) = Wimpy + --hp-above (um golpe do herói o deixa wimpy).

O herói caminha (cliques na área de jogo, velocidade +4) até ficar a <= --near células do Skrakan e então recebe ordem de
ataque (clique sobre o mago). Rotina do original: 0x573713 → Wimpy 0x56cb0c (vida <= Wimpy e inimigo a <= raio de guarda + 5)
→ fuga 0x56c9bc (Teleport se o livro tiver e houver mana: 0x56bb0d(unit, 0x17)) → 0x56cb8c.

Modos:
    python demo_wimpy_mage.py --record [--out DIR] [--seconds 40]   # grava telemetria (100 ms) + quadros (250 ms) e fecha
    python demo_wimpy_mage.py --watch [--minutes 20]                # monta a cena e deixa o jogo aberto para o usuário
    python demo_wimpy_mage.py --record --mortal-hero                # sem reabastecer a vida do herói

No --watch nenhuma janela do usuário é minimizada; a janela do jogo fica em (0,0) e visível. O vigia de resolução continua
ligado e o jogo é encerrado ao fechar a janela, ao fim de --minutes ou com Ctrl+C neste terminal.
"""
from __future__ import annotations

import argparse
import ctypes
import ctypes.wintypes as wt
import json
import math
import os
import struct
import sys
import threading
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))

import capture  # noqa: E402
import flows  # noqa: E402
import states  # noqa: E402
from input import Input  # noqa: E402
from launch import Game, list_game_pids  # noqa: E402
from memory import Proc  # noqa: E402
from run_scenarios import clear_msgs, set_speed, track_and_hover  # noqa: E402
from run_steps import acquire, release  # noqa: E402

VT_SERVER_HUMAN = 0x5D0FB8       # unidade servidor de humanos (a "ficha")
SPELL_VTABLE = 0x5D1160
OPERATOR_NEW = 0x401880          # void* __stdcall-like operator new(size) (ret 4) -> serve de rotina de thread
TELEPORT = 23
HERO_STATS = [40, 25, 17, 36]    # bytes Body, Mind, Spirit, Agility da unidade cliente do guerreiro "Aldor"
SKRAKAN_HPMAX = 254
MONSTER_PLAYERS = (3, 5, 6, 7)
SELF, SKRAKAN_PL = 1, 8

kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
kernel32.CreateRemoteThread.restype = wt.HANDLE
kernel32.CreateRemoteThread.argtypes = [wt.HANDLE, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_void_p,
                                        wt.DWORD, ctypes.c_void_p]
kernel32.OpenProcess.restype = wt.HANDLE


# ------------------------------------------------------------------------------------------------ memória
def server_humans(p: Proc, snap) -> list[dict]:
    out = []
    for a in p.scan(struct.pack("<I", VT_SERVER_HUMAN), 4, snap):
        if 0x5EE000 <= a < 0x6D0000:
            continue
        try:
            pl = p.u32(a + 0x14)
            out.append({"addr": a, "player": p.i16(pl + 4) if pl else -1, "hp": p.i16(a + 0x94), "hpmax": p.i16(a + 0x96)})
        except OSError:
            pass
    return out


def cell_of(p: Proc, unit: int) -> tuple[int, int]:
    mo = p.u32(unit + 0x10)
    b = p.read(mo + 2, 2)
    return b[0], b[1]


AI_GLOBAL = 0x66832C  # ponteiro global para o objeto de IA do servidor (ecx de 60 chamadas às rotinas 0x567000..0x57b000)


def find_diplomacy(p: Proc, snap=None) -> int | None:
    """Endereço da matriz 70x70 de diplomacia: [AI_GLOBAL] + 0xa8bc + 8 (0x57994d / 0x56bb53)."""
    ai = p.u32(AI_GLOBAL)
    return ai + 0xA8BC + 8 if ai else None


ATTACK_BTN = (889, 182)  # comando Attack na barra de comandos (notes/hud-reference.md)
HOSTILE_PL = 2  # "Computer" na missão 10: linha de diplomacia [1,2,1,1,1,1,1,1], nenhuma unidade


def player_objects(p: Proc, some_player: int) -> dict[int, int]:
    """Objetos de jogador (mesma vtable do jogador do herói): id (word em +4) → endereço."""
    vt = p.u32(some_player)
    out = {}
    for a in p.scan(struct.pack("<I", vt), 4):
        if 0x5EE000 <= a < 0x6D0000:
            continue
        try:
            pid = p.i16(a + 4)
        except OSError:
            continue
        if 0 <= pid < 70 and pid not in out:
            out[pid] = a
    return out


def dip_get(p, M, a, b):
    return p.u8(M + a * 0x46 + b)


def dip_set(p, M, a, b, v):
    p.write_u8(M + a * 0x46 + b, v)


def remote_new(pid: int, size: int) -> int:
    """Chama operator new(size) do jogo numa thread remota e devolve o ponteiro (0 se falhar)."""
    h = kernel32.OpenProcess(0x1F0FFF, False, pid)
    if not h:
        return 0
    try:
        th = kernel32.CreateRemoteThread(h, None, 0, OPERATOR_NEW, size, 0, None)
        if not th:
            return 0
        kernel32.WaitForSingleObject(th, 5000)
        code = wt.DWORD()
        kernel32.GetExitCodeThread(th, ctypes.byref(code))
        kernel32.CloseHandle(th)
        return code.value
    finally:
        kernel32.CloseHandle(h)


def give_teleport(p: Proc, unit: int, tp_range: int) -> dict:
    bk = p.u32(unit + 0x140)
    data, n = p.u32(bk + 8), p.i32(bk + 0xC)
    if n <= TELEPORT:
        raise RuntimeError(f"livro com {n} posições (precisa > {TELEPORT})")
    if p.u32(data + 4 * TELEPORT):
        return {"already": True}
    model = None
    for i in range(n):
        e = p.u32(data + 4 * i)
        if e and p.u32(e) == SPELL_VTABLE:
            model = (i, e)
            if i == 24:  # Heal: defensiva da mesma escola (astral)
                break
    if not model:
        raise RuntimeError("livro sem magia modelo")
    mi, me = model
    raw = bytearray(p.read(me, 0x14))
    defptr = struct.unpack_from("<I", raw, 4)[0] + (TELEPORT - mi) * 0x20  # definições de 0x20 B, indexadas pelo id
    struct.pack_into("<I", raw, 4, defptr)
    raw[8], raw[9], raw[10] = TELEPORT, tp_range & 0xFF, 1
    struct.pack_into("<h", raw, 0xC, 60)  # Teleport: 60 de mana (spells.json)
    obj = remote_new(p.pid, 0x14)
    how = "operator new do jogo"
    if not obj:
        VirtualAllocEx = kernel32.VirtualAllocEx
        VirtualAllocEx.restype = ctypes.c_void_p
        VirtualAllocEx.argtypes = [wt.HANDLE, ctypes.c_void_p, ctypes.c_size_t, wt.DWORD, wt.DWORD]
        obj = VirtualAllocEx(p.h, None, 0x1000, 0x3000, 0x04) or 0
        how = "VirtualAllocEx (não liberar)"
    if not obj:
        raise RuntimeError("não consegui alocar o objeto de magia")
    p.write(obj, bytes(raw))
    p.write(data + 4 * TELEPORT, struct.pack("<I", obj))
    return {"obj": hex(obj), "alloc": how, "model": mi, "def": hex(defptr), "range": tp_range,
            "def_head": p.read(defptr, 0x20).hex(), "model_def_head": p.read(defptr - (TELEPORT - mi) * 0x20, 0x20).hex()}


# ------------------------------------------------------------------------------------------------ jogo
def open_game(state: str, watch: bool, max_runtime: float):
    states.install(state)
    g = Game(["-window", "-1024"], max_runtime=max_runtime, hide_others=not watch)
    g.start()
    try:
        inp = Input(g)
        g.focus()
        flows.boot_to_menu(g, inp)
        scr = states.load_from_menu(g, inp, state)
        flows.close_tip(g, inp)
        if scr == "mission_hud":
            flows.dismiss_dialogs(g, inp)
        inp.move(*flows.MOUSE_AWAY)
        g.wait(0.4)
        return g, inp
    except BaseException:
        g.close()
        raise


MISSION_COMPLETED: list = []


def close_talks(g, inp, out: str | None = None, tag: str = "talk", max_n: int = 15) -> int:
    """Fecha falas modais (retrato + Ok, ex.: Skrakan "I welcome the one who dared...") clicando no Ok."""
    n, prev, same = 0, None, 0
    for _ in range(max_n):
        img = capture.grab(g)
        pos = flows.find_template(img, "btn_ok", region=(360, 360, 660, 560), thr=9)
        if not pos:
            break
        pos = (int(pos[0]), int(pos[1]))
        same = same + 1 if pos == prev else 0
        prev = pos
        if out:
            img.save(os.path.join(out, f"{tag}_{n:02d}.png"))
        if same >= 1 or pos[1] < 420:  # Ok das falas fica em y~452; "Victory!" em y~371
            # janela "Mission Completed" (Victory! / Continue): o molde do Ok casa com "Victory!"; clicar Continue (47 px abaixo)
            inp.click(pos[0], pos[1] + 47)
            MISSION_COMPLETED.append(time.time())
        else:
            inp.click(*pos)
        n += 1
        g.wait(0.6)
    if n:
        inp.move(*flows.MOUSE_AWAY)
    return n


def keep_alive(p: Proc, hero: int):
    try:
        hp, mx = p.i16(hero + 0x94), p.i16(hero + 0x96)
        if 0 < hp < mx * 0.6:
            p.write_i16(hero + 0x94, mx)
    except OSError:
        pass


class Recorder(threading.Thread):
    """Telemetria do mago a cada 100 ms (posição do cliente, célula/vida/mana/tarefa do servidor) e quadros a cada frame_dt."""

    def __init__(self, g, p, mage, mage_cu, hero, hero_cu, out, frame_dt):
        super().__init__(daemon=True)
        self.g, self.p, self.mage, self.mage_cu, self.hero, self.hero_cu = g, p, mage, mage_cu, hero, hero_cu
        self.out, self.frame_dt = out, frame_dt
        self.rows, self.events, self.jumps = [], [], []
        self.fi = 0
        self._stop_ev = threading.Event()
        self.t0 = time.time()

    def mark(self, kind, **kw):
        self.events.append({"t": round(time.time() - self.t0, 2), "kind": kind, "frame": self.fi, **kw})

    def stop(self):
        self._stop_ev.set()

    def run(self):
        p, last_f, prev = self.p, -1e9, None
        while not self._stop_ev.is_set():
            t = time.time() - self.t0
            try:
                mc = ccell(p, self.mage_cu)
                row = {"t": round(t, 2), "x": round(mc[0], 2), "y": round(mc[1], 2), "cell": cell_of(p, self.mage),
                       "hp": p.i16(self.mage + 0x94), "mana": p.i16(self.mage + 0x9a), "task": p.i32(self.mage + 0x50),
                       "hero": [round(v, 2) for v in ccell(p, self.hero_cu)], "hero_hp": p.i16(self.hero + 0x94),
                       "frame": self.fi}
            except OSError as e:
                row = {"t": round(t, 2), "err": str(e)}
            self.rows.append(row)
            if prev and "x" in row:
                dd = math.dist((row["x"], row["y"]), (prev["x"], prev["y"]))
                if dd > 2.5:
                    self.jumps.append({"t": row["t"], "from": [prev["x"], prev["y"]], "to": [row["x"], row["y"]],
                                       "cells": round(dd, 2), "hp": row["hp"], "mana_before": prev["mana"],
                                       "mana_after": row["mana"], "frame": self.fi})
                    print("SALTO:", self.jumps[-1], flush=True)
            if "x" in row:
                prev = row
            if t - last_f >= self.frame_dt:
                try:
                    capture.grab(self.g).save(os.path.join(self.out, f"f_{self.fi:03d}.png"))
                    self.fi += 1
                except Exception:  # noqa: BLE001
                    pass
                last_f = t
            time.sleep(0.1)


GAME_PTR = 0x6044C4  # [[GAME_PTR]+4] = relógio do servidor (16 tiques/s); [[GAME_PTR]+0] = contador de 1/s


def spell_info(p: Proc, sp: int) -> dict:
    """Objeto de magia do livro (0x14 B): +8 id, +9 alcance, +0xa defensiva, +0xc mana; +4 definição (0x20 B) cuja +4 aponta um
    objeto com array em +8 (o elemento 0 é somado à espera depois do lançamento, 0x50f7f1)."""
    if not sp:
        return {}
    d = p.u32(sp + 4)
    try:
        arr = p.u32(p.u32(d + 4) + 8)
        delay = p.u8(arr) if arr else None
    except OSError:
        delay = None
    return {"id": p.u8(sp + 8), "range": p.u8(sp + 9), "def": p.u8(sp + 0xA), "mana": p.i16(sp + 0xC), "delay": delay}


class CastProbe(threading.Thread):
    """Sonda rápida (~2 ms) da máquina de ação do servidor (0x50f12c) e da IA (0x56c72b/0x56e906) do mago: grava uma linha a cada
    mudança de tarefa (+0x50), ação (+0x54: 3 golpe, 0xd magia em unidade, 0xe magia em ponto), fase (+0x58: 0 início, 5 carga, 7
    espera), contador (+0x6c), alvo (+0x5c), magia (+0x64), mana, sub-tarefa da IA (+0x1c4: +8, +0xc alvo, +0x28 alvo da magia, +0x30
    magia) e efeitos do herói (+0x144). Tempo = relógio do servidor (16/s) e relógio de parede."""

    def __init__(self, p, mage, hero, t0):
        super().__init__(daemon=True)
        self.p, self.mage, self.hero, self.t0 = p, mage, hero, t0
        self.rows: list = []
        self._stop_ev = threading.Event()

    def stop(self):
        self._stop_ev.set()

    def who(self, a):
        if not a:
            return 0
        if a == self.hero:
            return "hero"
        if a == self.mage:
            return "self"
        try:
            c = cell_of(self.p, a)
            return f"u{a:x}@{c[0]},{c[1]}"
        except OSError:
            return hex(a)

    def snap(self):
        p, m = self.p, self.mage
        g = p.u32(GAME_PTR)
        u = p.read(m, 0x140)
        ai = p.u32(m + 0x1c4)
        a = p.read(ai, 0x40)
        sp = struct.unpack_from("<I", u, 0x64)[0]
        asp = struct.unpack_from("<I", a, 0x30)[0]
        return {
            "t16": p.i32(g + 4), "task": struct.unpack_from("<i", u, 0x50)[0], "act": struct.unpack_from("<i", u, 0x54)[0],
            "ph": struct.unpack_from("<i", u, 0x58)[0], "cnt": struct.unpack_from("<b", u, 0x6c)[0],
            "tgt": self.who(struct.unpack_from("<I", u, 0x5c)[0]), "spell": p.u8(sp + 8) if sp else 0,
            "mana": struct.unpack_from("<h", u, 0x9a)[0], "hp": struct.unpack_from("<h", u, 0x94)[0],
            "cell": list(cell_of(p, m)), "ai8": a[8], "aitgt": self.who(struct.unpack_from("<I", a, 0xc)[0]),
            "aictgt": self.who(struct.unpack_from("<I", a, 0x28)[0]), "aisp": p.u8(asp + 8) if asp else 0,
            "ai78": p.u8(ai + 0x78), "ai20": self.who(struct.unpack_from("<I", a, 0x20)[0]),
            "hero_fx": hex(p.u32(self.hero + 0x144)), "hero_hp": p.i16(self.hero + 0x94),
        }

    def run(self):
        prev = None
        while not self._stop_ev.is_set():
            try:
                s = self.snap()
            except OSError:
                time.sleep(0.005)
                continue
            key = {k: v for k, v in s.items() if k != "t16"}
            if key != prev:
                s["t"] = round(time.time() - self.t0, 3)
                self.rows.append(s)
                prev = key
            time.sleep(0.002)


def cast_static(p: Proc, mage: int) -> dict:
    """Campos fixos do mago que entram no ciclo de ação (0x50f12c): +0x134 charge, +0x135 relax, +0x74 arma (+0x4a), +0x86, +0x88,
    raio de guarda da unidade (+0x1c0 +8) e o livro (magia → alcance, mana, espera da definição)."""
    bk = p.u32(mage + 0x140)
    data, n = p.u32(bk + 8), p.i32(bk + 0xC)
    book = [spell_info(p, p.u32(data + 4 * i)) for i in range(n) if p.u32(data + 4 * i)]
    wp = p.u32(mage + 0x74)
    ai = p.u32(mage + 0x1c4)
    procs = [(p.i32(ai + 0x7c + 4 * i), p.i32(ai + 0x88 + 4 * i)) for i in range(3)]  # Spell1..3 / prob×327 (0x56ad00)
    return {"procs": procs, "w4c": p.u8(mage + 0x4c),"charge": p.u8(mage + 0x134), "relax": p.u8(mage + 0x135), "w86": p.i16(mage + 0x86), "w88": p.i16(mage + 0x88),
            "weapon": hex(wp), "weapon_4a": p.i16(wp + 0x4a) if wp else None, "guard_r_unit": p.u8(p.u32(mage + 0x1c0) + 8),
            "scan": p.u8(mage + 0xa5), "range_12c": p.u8(mage + 0x12c), "ai78": p.u8(p.u32(mage + 0x1c4) + 0x78), "book": book}


class Ctx:
    def __init__(self, g, inp):
        self.g, self.inp = g, inp


def ccell(p, cu):
    return p.i32(cu + 8) / 256, p.i32(cu + 12) / 256


WAYPOINTS = [(28.5, 40.5), (40.5, 40.5), (46.5, 39.5), (51.5, 37.5), (56.5, 37.5)]  # missão 10: aldeia dos trolls → ponte


def walk_to(g, inp, p, hero_cu, target_cu, near: float, timeout: float, hero_srv: int, log: list, out: str) -> float:
    t0 = time.time()
    d = 1e9
    wps = list(WAYPOINTS)
    still, last = 0, None
    while time.time() - t0 < timeout:
        hc, mc = ccell(p, hero_cu), ccell(p, target_cu)
        d = math.dist(hc, mc)
        while wps and (math.dist(hc, wps[0]) <= 1.6 or hc[0] > wps[0][0] + 0.5):
            wps.pop(0)
        tc = wps[0] if wps else mc
        log.append([round(time.time() - t0, 1), round(hc[0], 2), round(hc[1], 2), round(d, 2)])
        if d <= near:
            break
        still = still + 1 if last and math.dist(last, hc) < 0.3 else 0
        last = hc
        if still == 4:
            capture.grab(g).save(os.path.join(out, f"walk_stuck_{int(hc[0])}_{int(hc[1])}.png"))
        p.write_i16(hero_srv + 0x94, p.i16(hero_srv + 0x96))  # herói não morre no caminho
        if close_talks(g, inp, out, "walk_talk"):
            continue
        hs = flows.hero_screen(g)
        if hs is None or abs(hs[0] - 424) > 220 or abs(hs[1] - 384) > 220:  # câmera não acompanha: centra no grupo 1
            inp.key("1", mods=("alt",))
            g.wait(0.4)
            hs = flows.hero_screen(g)
            if hs is None:
                continue
        dt = max(math.dist(hc, tc), 0.1)
        k = min(1.0, 6 / dt)
        goal = (hc[0] + (tc[0] - hc[0]) * k, hc[1] + (tc[1] - hc[1]) * k)
        if still >= 4:  # preso: desvia 3 células para um lado e para o outro
            s = 3 if (still // 2) % 2 else -3
            goal = (goal[0] - (tc[1] - hc[1]) / dt * s, goal[1] + (tc[0] - hc[0]) / dt * s)
        tx, ty = flows.cell_to_screen(hs, hc, goal)
        inp.click(int(max(10, min(840, tx))), int(max(10, min(760, ty))))
        g.wait(0.7)
    return d


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    m = ap.add_mutually_exclusive_group(required=True)
    m.add_argument("--record", action="store_true", help="grava telemetria e quadros e fecha o jogo")
    m.add_argument("--watch", action="store_true", help="monta a cena e deixa o jogo aberto para o usuário")
    ap.add_argument("--state", default="m10_start")
    ap.add_argument("--wimpy", type=int, default=63, help="limite Wimpy (vida absoluta); padrão = 1/4 de 254")
    ap.add_argument("--hp-above", type=int, default=-10,
                    help="vida escrita no gatilho = wimpy + este valor (padrão -10: abaixo do Wimpy; o guerreiro não fere o Skrakan)")
    ap.add_argument("--delay", type=float, default=None, help="segundos entre a cena pronta e o gatilho (padrão 2; --watch 10)")
    ap.add_argument("--tp-range", type=int, default=0, help="alcance do Teleport (0 = 1 + poder/3, poder estimado do livro)")
    ap.add_argument("--near", type=float, default=2.2, help="distância (células) para dar a ordem de ataque")
    ap.add_argument("--no-attack", action="store_true", help="não dar a ordem de ataque (comando Attack + clique no mago)")
    ap.add_argument("--mortal-hero", action="store_true", help="não reabastecer a vida do herói (o Skrakan mata o guerreiro em ~7 s)")
    ap.add_argument("--keep-monsters", action="store_true", help="não pôr os monstros em paz com o herói")
    ap.add_argument("--out", default=os.path.join(ROOT, "scratch", "demo_wimpy"))
    ap.add_argument("--seconds", type=float, default=40, help="--record: duração da gravação após o gatilho")
    ap.add_argument("--frame-dt", type=float, default=0.25)
    ap.add_argument("--minutes", type=float, default=20, help="--watch: tempo máximo com o jogo aberto")
    ap.add_argument("--side", default=None, help="célula vizinha do herói em relação ao mago, 'dx,dy' (r11: -1,1); padrão: a mais perto")
    ap.add_argument("--cast-probe", action="store_true",
                    help="--record: sonda rápida da máquina de ação/IA do mago (magia escolhida, alvo, fases carga/espera, tique 16/s)")
    a = ap.parse_args()

    os.makedirs(a.out, exist_ok=True)
    if not acquire():
        print("trava do harness ocupada", file=sys.stderr)
        sys.exit(3)
    g = None
    log: dict = {"args": vars(a), "t0": time.ctime()}
    try:
        max_rt = a.minutes * 60 + 240 if a.watch else 240 + a.seconds
        g, inp = open_game(a.state, a.watch, max_rt)
        c = Ctx(g, inp)
        p = Proc.attach(g.proc.pid)
        snap = p.snapshot()
        hum = server_humans(p, snap)
        mage = next(h for h in hum if h["player"] == SKRAKAN_PL)["addr"]
        hero = next(h for h in hum if h["player"] == SELF)["addr"]
        cus = p.client_units(snap)
        hero_cu = next(u["addr"] for u in cus if u["stats"] == HERO_STATS)
        mage_cu = next(u["addr"] for u in cus if u["hpmax"] == SKRAKAN_HPMAX)
        M = find_diplomacy(p, snap)
        if not M:
            raise RuntimeError("matriz de diplomacia não encontrada")
        log["diplomacy_before"] = [[dip_get(p, M, i, j) for j in range(0, 10)] for i in range(0, 10)]
        print("diplomacia 0..9:", log["diplomacy_before"])
        enemy_v = (dip_get(p, M, 3, SELF), dip_get(p, M, SELF, 3))
        peace_v = (dip_get(p, M, SKRAKAN_PL, SELF), dip_get(p, M, SELF, SKRAKAN_PL))
        if not a.keep_monsters:
            for q in MONSTER_PLAYERS:
                dip_set(p, M, q, SELF, peace_v[0])
                dip_set(p, M, SELF, q, peace_v[1])
        print("unidades: herói", hex(hero), "Skrakan", hex(mage), "diplomacia", hex(M), "inimigo", enemy_v, "paz", peace_v)

        # caminha até o mago
        hs = flows.hero_screen(g) or (111, 362)
        inp.click(int(hs[0]), int(hs[1]))
        inp.key("1", mods=("ctrl",))
        set_speed(c, +4)
        walk: list = []
        d = walk_to(g, inp, p, hero_cu, mage_cu, a.near + 1.5, 120, hero, walk, a.out)
        log["walk"] = walk
        set_speed(c, -4)
        g.wait(0.8)
        # conversa do Skrakan (~20 falas) e janela "Mission Completed" → Continue
        nt, quiet, t1 = 0, 0, time.time()
        while quiet < 3 and time.time() - t1 < 120:
            k = close_talks(g, inp, a.out if nt < 3 else None, f"talk{nt:02d}", max_n=60)
            nt += k
            quiet = quiet + 1 if k == 0 else 0
            g.wait(0.8)
        log["talks_after_walk"] = nt
        log["mission_completed_continue"] = len(MISSION_COMPLETED)
        print("falas fechadas:", nt, "| Mission Completed → Continue:", len(MISSION_COMPLETED))
        clear_msgs(c)
        print(f"caminhada: {walk[-1][0] if walk else 0}s, distância final {d:.1f}")

        # herói numa célula vizinha (o guerreiro em "Stand ground" só bate no que está ao alcance da arma)
        mc = ccell(p, mage_cu)
        want = tuple(float(v) for v in a.side.split(",")) if a.side else None
        for _ in range(6):
            hc = ccell(p, hero_cu)
            if want is None and math.dist(hc, mc) <= 1.5:
                break
            if want is not None and math.dist(hc, (mc[0] + want[0], mc[1] + want[1])) < 0.3:
                break
            inp.key("1", mods=("alt",))
            g.wait(0.3)
            hs = flows.hero_screen(g)
            if hs is None:
                break
            side = (mc[0] + want[0], mc[1] + want[1]) if want else min(
                ((mc[0] + dx, mc[1] + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy), key=lambda cc: math.dist(cc, hc))
            tx, ty = flows.cell_to_screen(hs, hc, side)
            inp.click(int(tx), int(ty))
            g.wait(1.5)
        log["hero_adjacent"] = [round(v, 2) for v in ccell(p, hero_cu)]

        # prepara o mago (vida ainda intacta)
        book_spells = [p.u8(p.u32(p.u32(p.u32(mage + 0x140) + 8) + 4 * i) + 9)
                       for i in (10,) if p.u32(p.u32(p.u32(mage + 0x140) + 8) + 4 * i)]
        power = max(0, (book_spells[0] - 7) * 30) if book_spells else 90  # Lightning: alcance base 7 + poder div 30
        tp_range = a.tp_range or (1 + power // 3)
        log["teleport"] = give_teleport(p, mage, tp_range)
        ai = p.u32(mage + 0x1c4)
        p.write_i32(ai + 0x44, a.wimpy)
        if p.i16(mage + 0x9a) < 60:
            p.write_i16(mage + 0x9a, p.i16(mage + 0x9c))
        # Mudar a diplomacia 8<->1 dispara o gatilho "Ensure Skrakans friendship" → "Mission Failed: Your hero has annoyed
        # Skrakan himself!". Em vez disso o Skrakan passa para o jogador 2 ("Computer", sem unidades, hostil a todos).
        players = player_objects(p, p.u32(hero + 0x14))
        log["players"] = {k: hex(v) for k, v in players.items()}
        newpl = players.get(HOSTILE_PL)
        if not newpl:
            raise RuntimeError(f"jogador {HOSTILE_PL} não encontrado: {log['players']}")
        p.write(mage + 0x14, struct.pack("<I", newpl))
        log["hostile"] = {"player": HOSTILE_PL, "dip_to_self": dip_get(p, M, HOSTILE_PL, SELF),
                          "self_to": dip_get(p, M, SELF, HOSTILE_PL)}
        post = ccell(p, mage_cu)
        log["mage_setup"] = {"wimpy": p.i32(ai + 0x44), "hp": p.i16(mage + 0x94), "mana": p.i16(mage + 0x9a),
                             "guard_r": p.u8(p.u32(mage + 0x1c0) + 8), "task": p.i32(mage + 0x50), "post": post}
        print("mago:", log["mage_setup"], log["teleport"])

        rec = probe = None
        if a.record:
            rec = Recorder(g, p, mage, mage_cu, hero, hero_cu, a.out, a.frame_dt)
            rec.start()
            if a.cast_probe:
                log["cast_static"] = cast_static(p, mage)
                print("estático:", log["cast_static"])
                probe = CastProbe(p, mage, hero, rec.t0)
                probe.start()
        if not a.no_attack:
            # o cliente ainda vê o Skrakan como neutro (jogador 8): um clique simples não ataca. Comando "Attack" da barra
            # (botão 0: painel 848+16 + (8,7) + 17) e depois clique no mago = ataque forçado.
            inp.key("1", mods=("alt",))
            g.wait(0.3)
            for _ in range(3):
                inp.click(*ATTACK_BTN)
                g.wait(0.25)
                pos = track_and_hover(c, p, hero_cu, mage_cu)
                log.setdefault("attack_click", []).append(pos)
                if pos:
                    inp.click(*pos)
                g.wait(1.0)
                if p.i32(hero + 0x50) == 3:
                    break
            log["hero_task_after_order"] = p.i32(hero + 0x50)
        inp.move(*flows.MOUSE_AWAY)

        # gatilho: vida = Wimpy + hp_above (padrão: 10 abaixo do Wimpy; o guerreiro não fere o Skrakan, ver notas)
        delay = a.delay if a.delay is not None else (10.0 if a.watch else 2.0)
        if a.watch:
            print(f"Cena pronta. Em {delay:.0f} s a vida do Skrakan cai para {a.wimpy + a.hp_above} (Wimpy {a.wimpy}).")
        t_end = time.time() + delay
        while time.time() < t_end:
            g.check_alive()
            if not a.mortal_hero:
                keep_alive(p, hero)
            time.sleep(0.1)
        p.write_i16(mage + 0x94, a.wimpy + a.hp_above)
        t_trig = time.time()
        if rec:
            rec.mark("trigger", hp=a.wimpy + a.hp_above)
        print("gatilho: vida do mago =", a.wimpy + a.hp_above)

        if a.watch:
            print("O jogo fica aberto. Feche a janela do jogo (ou Ctrl+C aqui) para encerrar.")
            # a trava do harness continua presa: outra frente que abrisse o jogo mataria o allods2.exe do usuário
            try:
                while g.proc.poll() is None and time.time() - g.t_start < max_rt - 5:
                    if not a.mortal_hero:
                        keep_alive(p, hero)
                    time.sleep(0.3)
            except KeyboardInterrupt:
                pass
            return

        # gravação (thread Recorder) + falas/janelas no principal
        while time.time() - t_trig < a.seconds and rec.is_alive():
            g.check_alive()
            if not a.mortal_hero:
                keep_alive(p, hero)
            img = capture.grab(g)
            ok = flows.find_template(img, "btn_ok", region=(360, 360, 660, 560), thr=9)
            if ok:
                rec.mark("window", y=int(ok[1]))
                if ok[1] < 420:  # janela de fim de missão (Mission Failed/Completed): para a gravação
                    print("janela de fim de missão")
                    break
                close_talks(g, inp, a.out, f"talk_t{int(time.time() - t_trig):03d}")
            time.sleep(0.8)
        rec.stop()
        rec.join(3)
        if probe:
            probe.stop()
            probe.join(3)
            log["cast_probe"] = probe.rows
        log["telemetry"] = rec.rows
        log["events"] = rec.events
        log["teleports"] = rec.jumps
        tr = next((e["t"] for e in rec.events if e["kind"] == "trigger"), None)
        log["t_trigger"] = tr
        moved = next((r for r in rec.rows if "x" in r and tr is not None and r["t"] >= tr
                      and math.dist((r["x"], r["y"]), post) > 0.4), None)
        log["summary"] = {"t_trigger": tr, "first_move": moved, "teleports": rec.jumps,
                          "final": rec.rows[-1] if rec.rows else None, "frames": rec.fi}
        print("resumo:", json.dumps(log["summary"], ensure_ascii=False))
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        log["error"] = traceback.format_exc()
    finally:
        with open(os.path.join(a.out, "telemetry.json"), "w", encoding="utf-8") as f:
            json.dump(log, f, ensure_ascii=False, indent=0)
        if g is not None:
            try:
                g.close()
            except Exception as e:  # noqa: BLE001
                print("[aviso] fechar:", e)
        release()
        print("allods2 restantes:", list_game_pids())


if __name__ == "__main__":
    main()
