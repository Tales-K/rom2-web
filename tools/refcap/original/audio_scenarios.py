"""Cenários de ÁUDIO no ORIGINAL (cópia a2_audio com anel de som; frente AUDIO-2, 20/10). Cada cenário roda o jogo, dispara ações e grava a
linha do tempo de pedidos de som em refs/audio/<cenario>.json (e imprime). Uso:

    .venv\\Scripts\\python.exe tools/refcap/original/audio_scenarios.py <cenario> [...]

Cenários: mission_warrior, mission_idle, ... (veja CENARIOS no fim do arquivo).
"""
from __future__ import annotations

import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(ROOT, "refs", "audio")

import audio_hook as ah  # noqa: E402
import capture  # noqa: E402
import flows  # noqa: E402
from memory import Proc  # noqa: E402


class Rec:
    """Acumula eventos por rótulo de passo."""

    def __init__(self, g, inp, hook, name):
        self.g, self.inp, self.hook, self.name = g, inp, hook, name
        self.steps: list[dict] = []
        self.t0 = hook.t0

    def step(self, label, wait=0.0, **info):
        """Fecha o passo atual: espera `wait` s e guarda os eventos (só os pedidos, VOL/PAN e partidas/paradas) com `label`."""
        if wait:
            self.g.wait(wait)
        time.sleep(0.05)
        ev = self.hook.take()
        self.steps.append({"label": label, "t": round(time.time() - self.t0, 2), "events": ev, **info})
        print(f"== {label} (fim em t={time.time() - self.t0:.2f}s) {info or ''}")
        for r in ev:
            if r["tag"] in (1, 2, 3) or (r["tag"] in (5, 6) and False):
                print("   ", ah.fmt(r))
        return ev

    def mark(self, text):
        print(f"-- {text} (t={time.time() - self.t0:.2f}s)")

    def shot(self, name):
        capture.grab(self.g).save(os.path.join(OUT, f"{self.name}_{name}.png"))

    def save(self):
        os.makedirs(OUT, exist_ok=True)
        slim = []
        for s in self.steps:
            slim.append({**s, "events": [{k: v for k, v in e.items() if k not in ("tsc",)} for e in s["events"]]})
        json.dump(slim, open(os.path.join(OUT, self.name + ".json"), "w"), indent=0)


def sc_mission_warrior():
    with ah.session("m10_start") as (g, inp, hook):
        R = Rec(g, inp, hook, "mission_warrior")
        p = hook.p
        units = p.client_units()
        hero = next(u["addr"] for u in units if u["stats"] == [40, 25, 17, 36])
        snake = next(u for u in units if abs(u["x"] - 27.5) < .1 and abs(u["y"] - 42.5) < .1)["addr"]
        R.step("inicio", 0.5, view=hook.view())
        hs = flows.hero_screen(g) or (111, 362)
        hx, hy = int(hs[0]), int(hs[1])
        # --- seleção
        R.step("limpa")
        inp.click(hx, hy)
        R.step("select#1 (clique no herói)", 0.3)
        inp.click(hx, hy)
        R.step("select#2 (0,4 s depois)", 0.3)
        g.wait(1.0)
        inp.click(hx, hy)
        R.step("select#3 (1,7 s depois)", 0.3)
        g.wait(0.9)
        inp.click(hx, hy)
        R.step("select#4 (2,9 s depois da 1a)", 0.3)
        # --- mover
        g.wait(3.2)
        R.step("quieto")
        inp.click(hx + 90, hy + 60)
        R.step("move#1", 0.4)
        inp.click(hx + 40, hy + 90)
        R.step("move#2 (0,6 s depois)", 0.4)
        g.wait(3.0)
        inp.click(hx + 100, hy + 20)
        R.step("move#3 (3,4 s depois)", 0.4)
        R.save()
        # --- combate: leva o herói até a cobra
        from run_scenarios import set_speed, clear_msgs, track_and_hover
        ctx = type("C", (), {"inp": inp, "g": g})()
        inp.key("1", mods=("ctrl",))
        set_speed(ctx, +4)
        t0 = time.time()
        while time.time() - t0 < 40:
            hc = (p.i32(hero + 8) / 256, p.i32(hero + 12) / 256)
            sc = (p.i32(snake + 8) / 256, p.i32(snake + 12) / 256)
            d = ((sc[0] - hc[0]) ** 2 + (sc[1] - hc[1]) ** 2) ** .5
            if d <= 7:
                break
            hs = flows.hero_screen(g)
            if hs is None:
                inp.key("1", mods=("alt",))
                g.wait(0.5)
                continue
            k = min(1.0, 6 / d)
            tx, ty = flows.cell_to_screen(hs, hc, (hc[0] + (sc[0] - hc[0]) * k, hc[1] + (sc[1] - hc[1]) * k))
            inp.click(max(10, min(840, tx)), max(10, min(760, ty)))
            g.wait(0.8)
        set_speed(ctx, -4)
        inp.key("1", mods=("alt",))
        g.wait(0.8)
        R.step("anda até a cobra")
        clear_msgs(ctx)
        pos = track_and_hover(ctx, p, hero, snake)
        R.step("hover cobra", 0.2, pos=pos)
        if pos:
            inp.click(*pos)
        R.step("ataque (clique na cobra)", 0.3)
        t1 = time.time()
        while time.time() - t1 < 45:
            g.wait(1.0)
            if p.i16(snake + 0x104) <= 0:
                break
        R.step("luta", 2.0, hero_hp=[p.i16(hero + 0x104), p.i16(hero + 0x108)], snake_hp=[p.i16(snake + 0x104), p.i16(snake + 0x108)])
        R.save()


def sc_mission_idle():
    """Ambiente em tempo real: 90 s parado na missão 10 (guerreiro)."""
    with ah.session("m10_start") as (g, inp, hook):
        R = Rec(g, inp, hook, "mission_idle")
        R.step("inicio", 0.3, view=hook.view())
        for i in range(9):
            R.step(f"t+{(i + 1) * 10}s", 10, view=hook.view())
        R.save()


def drag(inp, a, b, steps=8):
    from input import _mouse, _send, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP
    inp.move(*a, steps=3)
    time.sleep(0.15)
    _send(_mouse(MOUSEEVENTF_LEFTDOWN))
    time.sleep(0.15)
    inp.move(*b, steps=steps, dt=0.02)
    time.sleep(0.15)
    _send(_mouse(MOUSEEVENTF_LEFTUP))
    time.sleep(0.4)


def sc_town_hover(state="plagat_start", name="town_hover"):
    """Cidade: passa o mouse sobre cada ponto quente e clica nos que não saem da cena."""
    spots = flows.TOWN_SPOTS.get({"plagat_start": "plagat", "kaarg_30": "kaarg", "druids_60": "druids"}[state], flows.TOWN_SPOT)
    with ah.session(state) as (g, inp, hook):
        R = Rec(g, inp, hook, name)
        R.step("inicio", 0.5)
        for k, (x, y) in spots.items():
            if k == "gate":
                continue
            inp.move(x, y, steps=4)
            R.step(f"hover {k}", 1.5)
            inp.move(*flows.MOUSE_AWAY, steps=4)
            R.step(f"sai de {k}", 1.0)
        # portão: só passa o mouse por cima e tira (portão abre/fecha)
        x, y = spots["gate"]
        inp.move(x, y, steps=4)
        R.step("hover gate", 2.0)
        inp.move(*flows.MOUSE_AWAY, steps=4)
        R.step("sai do gate", 2.0)
        if "trainer" in spots:
            inp.click(*spots["trainer"])
            R.step("clique escola", 1.5)
        R.save()


def sc_shop(state="plagat_start", name="shop_plagat"):
    spots = flows.TOWN_SPOTS.get({"plagat_start": "plagat", "kaarg_30": "kaarg", "druids_60": "druids"}[state], flows.TOWN_SPOT)
    with ah.session(state) as (g, inp, hook):
        R = Rec(g, inp, hook, name)
        R.step("inicio", 0.5)
        inp.click(*spots["shop"])
        R.step("entra na loja", 2.5)
        R.shot("entrada")
        inp.click(587, 410)
        R.step("fecha dica", 1.0)
        g.wait(20)
        R.step("idle 20 s (gestos do lojista)")
        for nm, pt in [("prateleira arma", (380, 300)), ("prateleira poção", (430, 205)), ("prateleira magia", (526, 215)), ("prateleira armadura", (596, 414))]:
            inp.click(*pt)
            R.step(nm, 1.2)
            inp.move(*flows.MOUSE_AWAY)
            g.wait(0.3)
        inp.click(273, 428)
        R.step("seta baixo", 0.8)
        inp.click(273, 160)
        R.step("seta cima", 0.8)
        inp.click(232, 215)
        R.step("clique item da grade", 1.0)
        R.mark("arrasta grade->mesa")
        drag(inp, (232, 215), (265, 490))
        R.step("arrasta item da grade p/ mesa", 1.0)
        R.shot("depois_arrasto")
        R.mark("clica Buy")
        inp.click(745, 235)
        R.step("Buy", 1.5)
        R.shot("depois_buy")
        # item comprado vai para a mochila; tenta vestir arrastando da faixa p/ o retrato
        drag(inp, (343, 578), (740, 460))
        R.step("arrasta item da faixa p/ retrato (vestir)", 1.5)
        drag(inp, (740, 460), (343, 578))
        R.step("arrasta do retrato p/ faixa (tirar)", 1.5)
        drag(inp, (343, 578), (265, 490))
        R.step("faixa p/ mesa (vender)", 1.0)
        inp.click(745, 285)
        R.step("Sell", 1.5)
        inp.click(745, 175)
        R.step("Undo", 1.5)
        drag(inp, (232, 215), (265, 490))
        R.step("item p/ mesa (sem dinheiro? )", 1.0)
        inp.click(745, 335)
        R.step("Exit", 2.0)
        R.save()


def sc_shop_panel(state="plagat_mage", name="shop_panel"):
    """O livro e o olho do painel do herói na loja (#16): clique (age ao soltar) e as teclas Q, B e Tab, cada um de ida e volta."""
    spots = flows.TOWN_SPOTS.get("plagat", flows.TOWN_SPOT)
    with ah.session(state) as (g, inp, hook):
        R = Rec(g, inp, hook, name)
        R.step("inicio", 0.5)
        inp.click(*spots["shop"])
        R.step("entra na loja", 2.5)
        inp.click(587, 410)
        R.step("fecha dica", 1.0)
        for nm, act in [("clique livro (abre)", lambda: inp.click(686, 406)), ("clique livro (fecha)", lambda: inp.click(686, 406)),
                        ("clique olho (ficha)", lambda: inp.click(814, 402)), ("clique olho (imagem)", lambda: inp.click(814, 402)),
                        ("tecla Q (abre)", lambda: inp.key("q")), ("tecla Q (fecha)", lambda: inp.key("q")),
                        ("tecla B (abre)", lambda: inp.key("b")), ("tecla B (fecha)", lambda: inp.key("b")),
                        ("tecla Tab (ficha)", lambda: inp.key("tab")), ("tecla Tab (imagem)", lambda: inp.key("tab"))]:
            act()
            R.step(nm, 1.0)
            R.shot(nm.split(" (")[0].replace(" ", "_") + ("_1" if "fecha" in nm or "imagem" in nm else "_0"))
        inp.click(745, 335)
        R.step("Exit", 2.0)
        R.save()


def sc_inn(state="plagat_start", name="inn_plagat"):
    spots = flows.TOWN_SPOTS.get({"plagat_start": "plagat", "kaarg_30": "kaarg", "druids_60": "druids", "kaarg_30i": "kaarg", "druids_60m": "druids"}[state], flows.TOWN_SPOT)
    with ah.session(state) as (g, inp, hook):
        R = Rec(g, inp, hook, name)
        R.step("inicio", 0.5)
        inp.click(*spots["inn"])
        R.step("entra na taverna", 2.5)
        R.shot("entrada")
        flows.close_tip(g, inp)
        R.step("fecha dica", 0.5)
        g.wait(25)
        R.step("idle 25 s")
        for c in range(5):
            inp.click(*flows.INN["card"][c])
            R.step(f"escolhe cartao {c}", 0.8)
            R.shot(f"cartao{c}")
            R.mark(f"Talk no cartao {c}")
            inp.click(*flows.INN["talk"])
            R.step(f"Talk {c}", 1.0)
            n = flows.dismiss_dialogs(g, inp)
            R.step(f"fecha {n} falas", 0.5)
            R.mark(f"botao 1 (contratar) no cartao {c}")
            inp.click(745, 209)
            R.step(f"botao contratar/dispensar {c}", 1.5)
            n = flows.dismiss_dialogs(g, inp)
            R.step(f"fecha {n} falas (2)", 0.5)
            R.shot(f"depois{c}")
        inp.click(*flows.INN["exit"])
        R.step("Exit", 2.5)
        R.save()


def sc_map():
    """Mapa-múndi: abre pelo portão da cidade e observa os sons (rolagem, bolinhas)."""
    with ah.session("kaarg_all") as (g, inp, hook):
        R = Rec(g, inp, hook, "globalmap")
        R.step("inicio", 0.5)
        R.shot("town")
        spots = flows.TOWN_SPOTS["kaarg"]
        inp.click(*spots["gate"])
        R.step("clica o portão", 4.0)
        R.shot("mapa0")
        g.wait(15)
        R.step("mapa idle 15 s")
        for pt in [(700, 100), (100, 700), (900, 400), (100, 100), (320, 240)]:
            inp.move(*pt, steps=6)
            R.step(f"mouse em {pt}", 1.2)
        for _ in range(3):
            inp.wheel(320, 240, 1)
            R.step("roda +", 0.6)
            inp.wheel(320, 240, -1)
            R.step("roda -", 0.6)
        R.shot("mapa1")
        R.save()


def sc_map2():
    """Mapa-múndi: clica a bandeira da missão 31 (viagem com bolinhas) e observa Point1/2."""
    with ah.session("kaarg_30") as (g, inp, hook):
        R = Rec(g, inp, hook, "globalmap2")
        R.step("inicio", 0.5)
        inp.click(*flows.TOWN_SPOTS["kaarg"]["gate"])
        R.step("abre o mapa", 4.0)
        R.shot("mapa")
        pt = (635, 369)
        inp.move(*pt, steps=5)
        R.step("hover bandeira 31", 2.0)
        R.shot("hover")
        inp.click(*pt)
        R.step("clica bandeira 31", 10.0)
        R.shot("clique")
        R.save()


def sc_map3():
    """Mapa-múndi: varre o mouse em grade e registra onde sai som (ScrollUp/ScrollDn?)."""
    with ah.session("kaarg_30") as (g, inp, hook):
        R = Rec(g, inp, hook, "globalmap3")
        inp.click(*flows.TOWN_SPOTS["kaarg"]["gate"])
        g.wait(4.0)
        hook.take()
        for y in range(160, 620, 30):
            for x in range(200, 830, 30):
                inp.move(x, y, steps=2)
                g.wait(0.12)
                ev = [e for e in hook.take() if e["tag"] == 1 and "Kbird" not in e["label"] and "Kvox" not in e["label"] and "Ksteps" not in e["label"]]
                if ev:
                    print((x, y), [e["label"].split(chr(92))[-1] for e in ev])
        R.save()


def sc_mage_cast():
    """Mago (m10_mage): abre o livro e lança as 2 magias do herói, vendo os sons do lançamento/efeito."""
    with ah.session("m10_mage") as (g, inp, hook):
        R = Rec(g, inp, hook, "mage_cast")
        R.step("inicio", 0.5)
        hs = flows.hero_screen(g) or (111, 362)
        hx, hy = int(hs[0]), int(hs[1])
        inp.key("b")
        R.step("abre livro", 0.8)
        R.shot("livro")
        inp.click(482, 745)
        R.step("escolhe esfera", 0.6)
        inp.click(hx + 120, hy + 40)
        R.step("clica destino (esfera)", 3.0)
        R.shot("apos_esfera")
        inp.key("b")
        R.step("fecha livro", 0.5)
        inp.key("b")
        R.step("abre livro", 0.5)
        inp.click(368, 708)
        R.step("escolhe coração", 0.6)
        inp.click(hx, hy)
        R.step("cura no herói", 3.0)
        R.shot("apos_cura")
        R.save()


CENARIOS = {"mission_warrior": sc_mission_warrior, "mission_idle": sc_mission_idle, "town_hover": sc_town_hover,
            "town_hover_kaarg": lambda: sc_town_hover("kaarg_30", "town_hover_kaarg"), "town_hover_druids": lambda: sc_town_hover("druids_60", "town_hover_druids"),
            "inn_plagat": sc_inn, "inn_kaarg": lambda: sc_inn("kaarg_30i", "inn_kaarg"), "inn_druids": lambda: sc_inn("druids_60m", "inn_druids"), "globalmap": sc_map, "mage_cast": sc_mage_cast, "globalmap2": sc_map2, "globalmap3": sc_map3,
            "shop_plagat": sc_shop, "shop_kaarg": lambda: sc_shop("kaarg_30", "shop_kaarg"), "shop_druids": lambda: sc_shop("druids_60", "shop_druids"),
            "shop_panel": sc_shop_panel}

if __name__ == "__main__":
    for n in sys.argv[1:] or ["mission_warrior"]:
        CENARIOS[n]()
