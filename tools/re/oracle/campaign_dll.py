"""Oráculo da campanha (F6): o Scenario.dll do original rodando no Unicorn, dentro da imagem de retomada do oráculo.

Toda a regra da campanha mora no Scenario.dll (notes/campaign.md): vars[1024], lista de locais disponíveis, taverna
(ScenarioEnterInn 0x1000286b / ScenarioTalkTo 0x100032c0), conclusão de missão (0x10001da5 via ScenarioLeaveLocation 0x10002806,
que devolve o evento de vídeo) e a configuração das lojas (ScenarioGetShopAssortment 0x100037e8, 4 cidades × 4 prateleiras
{min, max, count, qty, mask}). A imagem m10_start_s1_t0 tem o DLL vivo (realocado: base no meta.json); aqui só se chamam as
exportações dele, como o exe faz:
  * novo jogo: ScenarioNewGame + SetVar(0x308 mago) + SetVar(0x30d mulher) (exe 0x4896e1/0x489705);
  * cidade: EnterLocation(local) → EnterInn(lista, &n) → TalkTo(código) em cada frequentador que conversa (tipo 0) ou dá missão
    (tipo 3) → EnterInn de novo → TalkTo(código) de cada mercenário livre (tipo 1: o "Hire" do exe alterna o bit) → LeaveLocation;
  * missão: EnterLocation(local) → SetVar das variáveis que o script grava (campaign.json `scenarioVarsSet`; a 110 conforme o
    final) → LeaveLocation(&vídeo) = vitória.
O caminho é o do jogador diligente do e2e (campaign/test/e2e.ts): visita cada cidade disponível uma vez por vitória e escolhe a
missão de menor id no mapa atual (Uimoir só ao sair de Plagat; sem cidade, o 1.º local da lista, exe 0x486d45). Depois de cada
passo grava o estado do DLL: vars ≠ 0, a lista de locais (tipo, id) na ordem, o local atual, as 4×4 prateleiras e os
frequentadores. Saída: refs/oracle/campaign/<herói>_<final>.json (lido por game/src/campaign/test/dll_oracle.ts).

    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/oracle/campaign_dll.py [--image m10_start_s1]
"""
from __future__ import annotations

import argparse
import json
import os
import random
import struct
import sys

import pefile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
from resume import IMAGES, Oracle  # noqa: E402

OUT = os.path.join(ROOT, "refs", "oracle", "campaign")
CAMPAIGN = os.path.join(ROOT, "game", "public", "data", "campaign.json")
IMAGE_BASE = 0x10000000
VARS = 0x10036028          # int vars[1024]
AVAIL = 0x10035F90         # CPtrList dos locais disponíveis
SHOPS = 0x10037420         # shops[cidade][prateleira] {min, max, count, qty, mask}
CURRENT = 0x10037560       # Location* atual
ORD = {"GetVar": 1, "SetVar": 2, "TalkTo": 3, "EnterLocation": 5, "LeaveLocation": 6, "EnterInn": 9, "NewGame": 11,
       "GetAllLocations": 19}
VARIANTS = [("male_fighter", 0, 0), ("female_fighter", 0, 1), ("male_mage", 1, 0), ("female_mage", 1, 1)]


class Dll:
    def __init__(self, o: Oracle):
        self.o = o
        mod = next(m for m in o.meta["modules"] if m["name"].lower() == "scenario.dll")
        self.delta = mod["base"] - IMAGE_BASE
        pe = pefile.PE(mod["path"], fast_load=True)
        pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_EXPORT"]])
        self.exp = {e.ordinal: mod["base"] + e.address for e in pe.DIRECTORY_ENTRY_EXPORT.symbols}
        self.buf = o.heap_alloc(0x400)

    def a(self, va: int) -> int:
        return va + self.delta

    def call(self, name: str, *args: int) -> int:
        return self.o.call(self.exp[ORD[name]], args=args) & 0xFFFFFFFF

    def u32(self, va: int) -> int:
        return self.o.u32(self.a(va))

    def walk(self, lst: int) -> list[int]:
        """CPtrList (m_pNodeHead em +4; nó {next, prev, data}) → os ponteiros de Location."""
        out, node = [], self.o.u32(lst + 4)
        while node:
            out.append(self.o.u32(node + 8))
            node = self.o.u32(node)
        return out

    def loc(self, p: int) -> tuple[int, int]:
        return self.o.u32(p), self.o.u32(p + 4)               # Location +0 tipo (1 missão, 2 cidade), +4 id

    def available(self) -> list[tuple[int, int]]:
        return [self.loc(p) for p in self.walk(self.a(AVAIL))]

    def find(self, typ: int, lid: int) -> int:
        for p in self.walk(self.a(AVAIL)):
            if self.loc(p) == (typ, lid):
                return p
        raise KeyError((typ, lid))

    def vars(self) -> dict[str, int]:
        raw = self.o.read(self.a(VARS), 4096)
        vs = struct.unpack("<1024i", raw)
        return {str(i): v for i, v in enumerate(vs) if v}

    def shops(self) -> dict[str, list[list[int]]]:
        raw = self.o.read(self.a(SHOPS), 4 * 0x50)
        out = {}
        for t in range(4):
            out[str(t)] = [list(struct.unpack_from("<iiiiI", raw, t * 0x50 + s * 0x14)) for s in range(4)]
        return out

    def current(self):
        p = self.u32(CURRENT)
        return list(self.loc(p)) if p else None

    def inn(self) -> list[int]:
        n = self.buf + 0x200
        self.call("EnterInn", self.buf, n)
        cnt = self.o.u32(n)
        return [self.o.u32(self.buf + 4 * i) for i in range(cnt)]

    def leave(self) -> int:
        out = self.buf + 0x300
        self.o.set_u32(out, 0xFFFFFFFF)
        self.call("LeaveLocation", out)
        v = self.o.u32(out)
        return -1 if v == 0xFFFFFFFF else v


def snapshot(d: Dll) -> dict:
    return {"vars": d.vars(), "locs": [list(x) for x in d.available()], "cur": d.current(), "shops": d.shops()}


def playthrough(d: Dll, camp: dict, mage: int, female: int, ending: int, rnd: random.Random | None = None) -> list[dict]:
    """rnd = None: o jogador diligente; senão o descuidado (conversa com ~60 %, contrata ~50 %, missão ao acaso no mapa)."""
    steps: list[dict] = []
    pick = (lambda p: True) if rnd is None else (lambda p: rnd.random() < p)

    def rec(op: dict, **extra):
        steps.append({**op, **extra, **snapshot(d)})

    d.call("NewGame")
    d.call("SetVar", 0x308, mage)
    d.call("SetVar", 0x30D, female)
    rec({"op": "newgame", "mage": mage, "female": female})
    town = 1                      # NewGame já entrou em Plagat (0x100033be → EnterLocation)
    log: list[int] = []
    visited: set[tuple[int, int]] = set()
    uimoir = False
    for _guard in range(400):
        if town:
            visited.add((town, len(log)))
            pats = d.inn()
            rec({"op": "inn", "town": town}, patrons=pats)
            for c in pats:
                if (c >> 28) & 7 in (0, 3) and pick(0.6):
                    d.call("TalkTo", c)
                    rec({"op": "talk", "town": town, "code": c})
            pats = d.inn()
            rec({"op": "inn", "town": town}, patrons=pats)
            for c in pats:
                if (c >> 28) & 7 == 1 and not c >> 31 and pick(0.5):
                    d.call("TalkTo", c)
                    rec({"op": "talk", "town": town, "code": c})
            if town == 1 and not d.call("GetVar", 0x301):
                continue                                      # o guarda de Plagat (exe 0x4cd100): volta à taverna
            v = d.leave()
            uimoir = town == 1
            rec({"op": "leave", "town": town}, video=v)
            town = 0
        avail = d.available()
        towns = [i for (t, i) in avail if t == 2]
        need = [t for t in towns if (t, len(log)) not in visited]
        if need:
            town = need[0]
            d.call("EnterLocation", d.find(2, town))
            rec({"op": "enter", "kind": "T", "id": town})
            continue
        missions = [i for (t, i) in avail if t == 1]
        if not missions:
            break
        if uimoir or not towns:
            m = missions[0]                                   # Uimoir/sem cidade: o 1.º local da lista (exe 0x470743/0x486d45)
        elif rnd is None:
            m = min(missions)
        else:
            m = rnd.choice(missions)
        uimoir = False
        d.call("EnterLocation", d.find(1, m))
        rec({"op": "enter", "kind": "M", "id": m})
        sets = camp["missions"][str(m)].get("scenarioVarsSet") or []
        done: dict[int, int] = {}
        for s in sets:
            same = [x for x in sets if x["var"] == s["var"]]
            if len(same) > 1 and s["value"] != ending:
                continue
            done[s["var"]] = s["value"]
        for k, v in done.items():
            d.call("SetVar", k, v)
            rec({"op": "setvar", "var": k, "value": v})
        v = d.leave()
        log.append(m)
        rec({"op": "win", "id": m}, video=v)
        if d.call("GetVar", 0x300) >= 120:
            break
    return steps


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", default="m10_start_s1")
    a = ap.parse_args()
    camp = json.load(open(CAMPAIGN, encoding="utf-8"))
    os.makedirs(OUT, exist_ok=True)
    runs = [(vid, mage, female, ending, None) for (vid, mage, female) in VARIANTS for ending in (1, 0)]
    runs += [(vid, mage, female, seed % 2, seed) for (vid, mage, female) in VARIANTS for seed in (1, 2, 3)]
    for (vid, mage, female, ending, seed) in runs:
            o = Oracle(os.path.join(IMAGES, f"{a.image}_t0"))
            d = Dll(o)
            rnd = None if seed is None else random.Random(seed * 7919 + mage * 2 + female)
            steps = playthrough(d, camp, mage, female, ending, rnd)
            wins = [s["id"] for s in steps if s["op"] == "win"]
            name = f"{vid}_{ending}" if seed is None else f"{vid}_sloppy{seed}"
            path = os.path.join(OUT, name + ".json")
            json.dump({"variant": vid, "mage": mage, "female": female, "ending": ending, "seed": seed, "image": a.image, "steps": steps},
                      open(path, "w", encoding="utf-8"), separators=(",", ":"))
            print(f"{name}: {len(steps)} passos, {len(wins)} vitórias, estágio {d.call('GetVar', 0x300)}: {wins}")


if __name__ == "__main__":
    main()
