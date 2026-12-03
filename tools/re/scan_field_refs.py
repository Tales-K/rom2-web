"""Acha no .text do allods2.exe todo acesso a um campo de um objeto apontado por outro: `mov r, [X + <ptr>]` seguido (até 3
instruções) de `add r, <campo>`, `lea _, [r + <campo>]` ou `[r + <campo>]`. Com --global, só quando X veio de `mov _, [<global>]` nas 6
instruções antes. A desmontagem é linear e recomeça 1 byte adiante a cada byte inválido.

Uso do item 7 da F2 (a lista [[0x6044c4]+0x7c]+0x10 só é tocada pelo construtor, RemoveAll, Serialize, 0x5201b2 e 0x57a47d):
    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/scan_field_refs.py --ptr 0x7c --field 0x10
    PYTHONUTF8=1 .venv/Scripts/python.exe -X utf8 tools/re/scan_field_refs.py --ptr 0x7c --field 0x10 --global 0x6044c4
Os métodos do próprio objeto (this = o registro) não passam por +0x7c: confira-os à parte (0x4f01ce..0x4f04cf).
"""
from __future__ import annotations

import argparse

import capstone
import pefile

EXE = r"C:\Users\TALES K\Games\re_inputs\allods2.exe"


def disasm_text() -> list[tuple[int, str, str]]:
    pe = pefile.PE(EXE)
    txt = next(s for s in pe.sections if s.Name.startswith(b".text"))
    code, va0 = txt.get_data(), pe.OPTIONAL_HEADER.ImageBase + txt.VirtualAddress
    md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_32)
    out: list[tuple[int, str, str]] = []
    off = 0
    while off < len(code):
        end = off
        for a, sz, m, o in md.disasm_lite(code[off:], va0 + off):
            out.append((a, m, o))
            end = a + sz - va0
        off = end + 1 if end == off else end   # parou num byte inválido (ou não andou): pula 1
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ptr", required=True, help="deslocamento do ponteiro (ex.: 0x7c)")
    ap.add_argument("--field", required=True, help="deslocamento do campo no objeto apontado (ex.: 0x10)")
    ap.add_argument("--global", dest="glob", help="só quando a base veio deste global (ex.: 0x6044c4)")
    a = ap.parse_args()
    ptr, field = int(a.ptr, 16), int(a.field, 16)
    ins = disasm_text()
    hits = 0
    for i, (addr, m, o) in enumerate(ins):
        if m != "mov" or not o.endswith(f" + {hex(ptr)}]") or "," not in o:
            continue
        base = o[o.index("[") + 1:].split(" ")[0]
        if a.glob and not any(m2 == "mov" and o2.startswith(base + ",") and o2.endswith(f"[{a.glob.lower()}]") for _, m2, o2 in ins[max(0, i - 6):i]):
            continue
        r = o.split(",")[0].strip()
        for a3, m3, o3 in ins[i + 1:i + 4]:
            if (m3 == "add" and o3 == f"{r}, {hex(field)}") or f"[{r} + {hex(field)}]" in o3:
                print(f"{addr:#x}  {m} {o}  |  {a3:#x}  {m3} {o3}")
                hits += 1
                break
    print(f"{hits} acesso(s)")


if __name__ == "__main__":
    main()
