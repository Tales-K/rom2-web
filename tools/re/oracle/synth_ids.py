"""Casos do mapa de bits dos ids das unidades ([0x6c9628], 0xc00 bytes; game/src/sim/exe/ids.ts): re-executa no Unicorn 0x4f8d90 (o
menor id livre, marcado), 0x4f8cec (marca) e 0x4f8d3d (libera) sobre mapas de bits variados — vazios, cheios até uma palavra, bits
soltos, ids perto de 0x6000 e acima — e grava cada caso (as palavras não nulas antes, o argumento, o eax e as palavras não nulas
depois) em refs/oracle/synth_ids/cases.jsonl (lido por game/src/sim/test/exe_ids.ts).
Rodar na raiz: .venv/Scripts/python.exe tools/re/oracle/synth_ids.py"""
import json, os, random, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from unicorn_call import A2Emu
ROOT = os.path.join(HERE, "..", "..", "..", "refs", "oracle", "pairs")
EXE = os.path.join(os.path.expanduser("~"), "Games", "re_inputs", "allods2.exe")
OUT = os.path.join(ROOT, "..", "synth_ids"); os.makedirs(OUT, exist_ok=True)   # fora de pairs/: não é par do fnprobe
BITS, WORDS = 0x6C9628, 0x300

emu = A2Emu(EXE)
def put(words):
    emu.write(BITS, struct.pack("<%dI" % WORDS, *words))
def get():
    return list(struct.unpack("<%dI" % WORDS, bytes(emu.read(BITS, WORDS * 4))))
def sparse(words):
    return [[i, w] for i, w in enumerate(words) if w]

rnd = random.Random(7)
states = [[0] * WORDS, [1] + [0] * (WORDS - 1)]
for full in (1, 2, 5, 40):                       # palavras cheias no começo e uma parcial depois
    w = [0xFFFFFFFF] * full + [0] * (WORDS - full); w[full] = rnd.getrandbits(32) & 0x7FFFFFFF; states.append(w)
for _ in range(30):                              # bits soltos
    w = [0] * WORDS
    for _ in range(rnd.randint(1, 60)):
        i = rnd.randint(0, 0x5FFF); w[i >> 5] |= 1 << (i & 31)
    w[0] |= 1; states.append(w)
w = [0] * WORDS; w[0] = 0xFFFFFFFF; w[1] = 0x7FFFFFFF; states.append(w)   # o bit 31 de uma palavra
lines = []
for st in states:
    put(st); r = emu.call(0x4F8D90, convention="cdecl")
    lines.append(json.dumps({"fn": "0x4f8d90", "before": sparse(st), "arg": None, "eax": r.eax & 0xFFFF, "after": sparse(get())}))
    for arg in (0, 1, 31, 32, 33, 0x5FFF, 0x6000, 0x6001, 0xFFFF, rnd.randint(0, 0x5FFF), rnd.randint(0, 0x5FFF)):
        for fn in (0x4F8CEC, 0x4F8D3D):
            put(st); emu.call(fn, args=[arg], convention="cdecl")
            lines.append(json.dumps({"fn": "0x%x" % fn, "before": sparse(st), "arg": arg, "eax": None, "after": sparse(get())}))
with open(os.path.join(OUT, "cases.jsonl"), "w", encoding="utf8") as fh:
    fh.write("\n".join(lines) + "\n")
print(json.dumps({"cases": len(lines), "out": OUT}))
