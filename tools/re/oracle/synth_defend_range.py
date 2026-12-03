"""Pares sintéticos do Defend do script (comando 11 → 0x570c84 com o alcance +0xc do comando, ≠ 0): o corpus não o executa e o
cenário m60_defend só tem o Defend do cliente (pacote 0x1b, alcance 0). Re-executa no Unicorn 0x570c84 e 0x56d5b9 com a memória do par
do m60_defend (as leituras e o valor antigo das escritas), confere que o alcance 0 reproduz o par gravado e grava os pares com alcance
5, 0xff e 1 em refs/oracle/pairs/synth_defend_range (lidos por game/src/sim/test/exe_tasks.ts).
Rodar na raiz: .venv/Scripts/python.exe tools/re/oracle/synth_defend_range.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from unicorn_call import A2Emu
from unicorn import UC_HOOK_MEM_WRITE
ROOT = os.path.join(HERE, "..", "..", "..", "refs", "oracle", "pairs")
EXE = os.path.join(os.path.expanduser("~"), "Games", "re_inputs", "allods2.exe")
OUT = os.path.join(ROOT, "synth_defend_range"); os.makedirs(OUT, exist_ok=True)

def emulate(pair, rng):
    emu = A2Emu(EXE)
    first = {}
    for a, n, v in pair["reads"]:
        if a not in first: first[a] = (n, v)
    for a, n, old, _new in pair["writes"]:   # escritas sem leitura antes: o valor antigo do par gravado
        if a not in first: first[a] = (n, old)
    for a, (n, v) in first.items():
        if 0x400000 <= a < 0x400000 + emu.size: continue
        page = a & ~0xfff
        for p in {page, (a + n - 1) & ~0xfff}:
            try: emu.uc.mem_map(p, 0x1000)
            except Exception: pass
        emu.write(a, (v & ((1 << (8 * n)) - 1)).to_bytes(n, "little"))
    # globais do exe lidas (dentro da imagem) também
    for a, (n, v) in first.items():
        if 0x400000 <= a < 0x400000 + emu.size: emu.write(a, (v & ((1 << (8 * n)) - 1)).to_bytes(n, "little"))
    writes = []
    lo, hi = 0x100000, 0x300000
    def on_w(uc, access, addr, size, value, _):
        if lo <= addr < hi: return
        old = int.from_bytes(bytes(uc.mem_read(addr, size)), "little")
        writes.append([addr, size, old, value & ((1 << (8 * size)) - 1)])
    emu.uc.hook_add(UC_HOOK_MEM_WRITE, on_w)
    args = list(pair["args"]); args[-1] = rng
    emu.call(int(pair["fn"], 16), args=args, this=pair["this"], convention="thiscall")
    return writes

for fn in ("0x570c84", "0x56d5b9"):
    pair = json.loads(open(os.path.join(ROOT, "m60_defend", fn + ".jsonl"), encoding="utf8").readline())
    w0 = emulate(pair, 0)
    same = w0 == pair["writes"]
    print(fn, "alcance 0 reproduz o par gravado:", same, len(w0), len(pair["writes"]))
    if not same:
        print(" gravado", pair["writes"]); print(" emulado", w0); continue
    lines = []
    for rng in (5, 0xff, 1):
        w = emulate(pair, rng)
        diff = [(a, b) for a, b in zip(pair["writes"], w) if a != b]
        print(" alcance", rng, "diferenças:", diff)
        q = dict(pair); q["args"] = pair["args"][:-1] + [rng]; q["writes"] = w
        lines.append(json.dumps(q))
    open(os.path.join(OUT, fn + ".jsonl"), "w", encoding="utf8").write("\n".join(lines) + "\n")
