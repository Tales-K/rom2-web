#!/usr/bin/env python
"""Chama rotinas do allods2.exe (x86 32 bits) no Unicorn, sem executar o jogo.

Carrega a imagem PE nos enderecos reais (ImageBase 0x400000 + RVA), troca cada importacao (IAT) por um
stub proprio, monta pilha/heap/TEB e deixa chamar UMA funcao por endereco com registradores, pilha e
memoria preparados. Serve para validar rotinas PURAS (formulas, tabelas, sorteios) contra a nossa porta TS.

Uso rapido (sempre com o Python do projeto):
    .venv/Scripts/python.exe tools/re/unicorn_call.py demo
    .venv/Scripts/python.exe tools/re/unicorn_call.py test      # compara com o Rng/TS (se houver node + tsx)

Como biblioteca:
    import sys; sys.path.insert(0, "tools/re")
    from unicorn_call import A2Emu
    emu = A2Emu()                                   # le C:\\GOG Games\\Rage of Mages II\\allods2.exe (somente leitura)
    r = emu.call(0x551463, args=[10, 20, 13, 3])    # Grid_ChebyshevDist (cdecl)
    r.eax & 0xff                                    # -> 17
    r = emu.call(0x516f6f, this=obj_addr, args=[...], convention="thiscall")
    emu.read(addr, n); emu.write(addr, bytes); emu.alloc(size); emu.u32(addr); emu.set_u32(addr, v)
    emu.hook(0x58a930, lambda e: ptd)               # substitui uma funcao interna (HLE); ret N com `ret_bytes`

Limitacoes: sem DirectX/GDI/Winsock (importacoes viram stubs que devolvem 0; veja emu.unhandled); sem threads,
sem interrupcoes de sistema (int 2e/syscall); FPU do Unicorn cobre o x87 comum, mas nao ha forma simples de
preencher ST(0) antes da chamada (use rotinas que carregam seus proprios operandos da memoria); codigo que
depende de estado global do jogo (objetos de unidade, mundo) precisa ter essa memoria montada por quem chama.
"""
import os
import struct
import sys
from dataclasses import dataclass, field

import pefile
from unicorn import (Uc, UC_ARCH_X86, UC_MODE_32, UC_HOOK_CODE, UC_HOOK_MEM_UNMAPPED, UcError)
from unicorn import x86_const as X

DEFAULT_EXE = r"C:\GOG Games\Rage of Mages II\allods2.exe"
STACK_BASE, STACK_SIZE = 0x00100000, 0x00200000        # pilha em 0x100000..0x300000 (abaixo da imagem em 0x400000)
HEAP_BASE, HEAP_SIZE = 0x10000000, 0x01000000          # 16 MB para alloc()
STUB_BASE, STUB_SIZE = 0x7F000000, 0x00010000          # stubs de importacao e de hooks
TEB_BASE, GDT_BASE = 0x7FFDE000, 0x7FFD0000
RET_SENTINEL = STUB_BASE + STUB_SIZE - 0x10             # endereco de retorno da chamada
M32 = 0xFFFFFFFF


@dataclass
class CallResult:
    eax: int
    edx: int
    regs: dict
    insns: int
    esp_after: int

    def signed_eax(self):
        return self.eax - (1 << 32) if self.eax & 0x80000000 else self.eax


# importacoes conhecidas: nome -> (nargs stdcall, funcao(emu, args) -> eax ou None)
def _gettick(emu, a):
    emu._tick += 16
    return emu._tick & M32


def _qpc(emu, a):
    emu.write(a[0], struct.pack("<Q", emu._tick * 1000))
    return 1


IMPORT_TABLE = {
    "GetTickCount": (0, _gettick), "timeGetTime": (0, _gettick),
    "QueryPerformanceCounter": (1, _qpc), "GetLastError": (0, None), "SetLastError": (1, None),
    "TlsGetValue": (1, None), "TlsSetValue": (2, None), "GetCurrentThreadId": (0, lambda e, a: 1),
    "EnterCriticalSection": (1, None), "LeaveCriticalSection": (1, None),
    "InitializeCriticalSection": (1, None), "DeleteCriticalSection": (1, None),
    "HeapAlloc": (3, lambda e, a: e.alloc(a[2])), "GlobalAlloc": (2, lambda e, a: e.alloc(a[1])),
    "LocalAlloc": (2, lambda e, a: e.alloc(a[1])), "VirtualAlloc": (4, lambda e, a: e.alloc(a[1])),
    "HeapFree": (3, lambda e, a: 1), "GlobalFree": (1, None), "LocalFree": (1, None),
}


class A2Emu:
    def __init__(self, exe_path=DEFAULT_EXE, strict_imports=False):
        self.pe = pefile.PE(exe_path, fast_load=False)
        self.base = self.pe.OPTIONAL_HEADER.ImageBase
        self.size = (self.pe.OPTIONAL_HEADER.SizeOfImage + 0xFFF) & ~0xFFF
        self.uc = Uc(UC_ARCH_X86, UC_MODE_32)
        self.strict = strict_imports
        self.unhandled = []          # (dll, nome) de importacoes chamadas sem tratador
        self.trace_calls = False
        self._tick = 100000
        self._heap_ptr = HEAP_BASE
        self._stub_ptr = STUB_BASE
        self._stub_info = {}         # endereco do stub -> (dll, nome, nargs, handler)
        self.insn_count = 0
        self._map()
        self._setup_fs()
        self.uc.hook_add(UC_HOOK_CODE, self._on_code, begin=STUB_BASE, end=STUB_BASE + STUB_SIZE)
        self.uc.hook_add(UC_HOOK_MEM_UNMAPPED, self._on_unmapped)

    # ------------------------------------------------------------------ mapeamento
    def _map(self):
        uc = self.uc
        uc.mem_map(self.base, self.size)
        uc.mem_write(self.base, bytes(self.pe.get_memory_mapped_image()))
        uc.mem_map(STACK_BASE, STACK_SIZE)
        uc.mem_map(HEAP_BASE, HEAP_SIZE)
        uc.mem_map(STUB_BASE, STUB_SIZE)
        uc.mem_map(TEB_BASE, 0x1000)
        uc.mem_map(GDT_BASE, 0x1000)
        # IAT -> stubs
        if hasattr(self.pe, "DIRECTORY_ENTRY_IMPORT"):
            for imp in self.pe.DIRECTORY_ENTRY_IMPORT:
                dll = imp.dll.decode("latin1").lower()
                for e in imp.imports:
                    name = e.name.decode("latin1") if e.name else "ord%d" % e.ordinal
                    nargs, h = IMPORT_TABLE.get(name, (0, None))
                    stub = self._new_stub(nargs * 4, (dll, name, nargs, h))
                    self.uc.mem_write(e.address, struct.pack("<I", stub))   # e.address = VA do slot da IAT

    def _new_stub(self, ret_bytes, info=None):
        a = self._stub_ptr
        self._stub_ptr += 16
        code = b"\xC3" if ret_bytes == 0 else b"\xC2" + struct.pack("<H", ret_bytes)
        self.uc.mem_write(a, code)
        if info:
            self._stub_info[a] = info
        return a

    def _setup_fs(self):
        uc = self.uc
        # TEB minima: +0 cadeia SEH (-1), +4 topo da pilha, +8 base da pilha, +0x18 auto-ponteiro
        uc.mem_write(TEB_BASE, struct.pack("<IIII", 0xFFFFFFFF, STACK_BASE + STACK_SIZE, STACK_BASE, 0))
        uc.mem_write(TEB_BASE + 0x18, struct.pack("<I", TEB_BASE))
        # GDT (anel 0, como o Unicorn inicia): [1] dados planos 32 bits, [2] codigo plano, [3] dados com base = TEB (FS).
        # DS/ES/GS/SS precisam ser recarregados: ao trocar o GDTR sem isso o SS fica "16 bits" e o push/ret falha.
        def entry(base, limit, access, flags):
            return struct.pack("<HHBBBB", limit & 0xFFFF, base & 0xFFFF, (base >> 16) & 0xFF, access,
                               ((flags & 0xF) << 4) | ((limit >> 16) & 0xF), (base >> 24) & 0xFF)
        gdt = (entry(0, 0, 0, 0) + entry(0, 0xFFFFF, 0x93, 0xC) + entry(0, 0xFFFFF, 0x9B, 0xC)
               + entry(TEB_BASE, 0xFFF, 0x93, 0x4))
        uc.mem_write(GDT_BASE, gdt)
        uc.reg_write(X.UC_X86_REG_GDTR, (0, GDT_BASE, len(gdt) - 1, 0))
        for r in (X.UC_X86_REG_DS, X.UC_X86_REG_ES, X.UC_X86_REG_GS, X.UC_X86_REG_SS):
            uc.reg_write(r, 1 << 3)
        uc.reg_write(X.UC_X86_REG_FS, 3 << 3)

    # ------------------------------------------------------------------ acesso a memoria
    def read(self, addr, n):
        return bytes(self.uc.mem_read(addr, n))

    def write(self, addr, data):
        self.uc.mem_write(addr, bytes(data))

    def u32(self, addr):
        return struct.unpack("<I", self.read(addr, 4))[0]

    def set_u32(self, addr, v):
        self.write(addr, struct.pack("<I", v & M32))

    def u16(self, addr):
        return struct.unpack("<H", self.read(addr, 2))[0]

    def alloc(self, size, fill=0):
        """Aloca `size` bytes zerados no heap simulado (alinhado a 16)."""
        a = self._heap_ptr
        self._heap_ptr += (size + 15) & ~15
        if self._heap_ptr > HEAP_BASE + HEAP_SIZE:
            raise MemoryError("heap simulado esgotado")
        if fill:
            self.write(a, bytes([fill]) * size)
        return a

    def cstr(self, addr, maxlen=256):
        b = self.read(addr, maxlen)
        return b.split(b"\0")[0].decode("latin1")

    # ------------------------------------------------------------------ hooks
    def hook(self, addr, fn, ret_bytes=0):
        """Troca a funcao em `addr` por `fn(emu) -> eax` (HLE). `ret_bytes` = bytes que o `ret` limpa
        (stdcall/thiscall: 4*nargs; cdecl: 0). Escreve um `jmp` no inicio da funcao."""
        stub = self._new_stub(ret_bytes, ("hook", "0x%x" % addr, ret_bytes // 4, lambda e, a, f=fn: f(e)))
        self.write(addr, b"\xE9" + struct.pack("<i", stub - (addr + 5)))

    def _on_code(self, uc, address, size, _):
        info = self._stub_info.get(address)
        if info is None:
            return
        dll, name, nargs, handler = info
        esp = uc.reg_read(X.UC_X86_REG_ESP)
        args = [struct.unpack("<I", bytes(uc.mem_read(esp + 4 + 4 * i, 4)))[0] for i in range(nargs)]
        if self.trace_calls:
            print("  [stub] %s!%s(%s)" % (dll, name, ", ".join("0x%x" % a for a in args)))
        if handler is None:
            if dll != "hook":
                self.unhandled.append((dll, name))
                if self.strict:
                    raise RuntimeError("importacao sem tratador: %s!%s" % (dll, name))
            uc.reg_write(X.UC_X86_REG_EAX, 0)
        else:
            ret = handler(self, args)
            uc.reg_write(X.UC_X86_REG_EAX, (ret or 0) & M32)

    def _on_unmapped(self, uc, access, address, size, value, _):
        self.last_fault = "acesso a memoria nao mapeada 0x%x (tipo %d, %d bytes) em EIP=0x%x" % (
            address, access, size, uc.reg_read(X.UC_X86_REG_EIP))
        return False

    # ------------------------------------------------------------------ chamada
    def call(self, addr, args=(), regs=None, this=None, convention="cdecl", max_insns=5_000_000,
             mem=None):
        """Executa a funcao em `addr` ate retornar.
        args       : argumentos de pilha (empilhados da direita para a esquerda); em fastcall os 2 primeiros vao a ECX/EDX.
        this       : valor de ECX em thiscall.
        regs       : {'eax': v, 'esi': v, ...} registradores extras antes da chamada.
        mem        : {endereco: bytes} gravados antes da chamada.
        convention : 'cdecl' | 'stdcall' | 'thiscall' | 'fastcall' (so muda onde vao os argumentos; o `ret N` da
                     funcao limpa a pilha por conta propria, o esp final e reposto de qualquer forma)."""
        uc = self.uc
        if mem:
            for a, b in mem.items():
                self.write(a, b)
        for r in ("eax", "ebx", "ecx", "edx", "esi", "edi", "ebp"):
            uc.reg_write(getattr(X, "UC_X86_REG_" + r.upper()), 0)
        args = [a & M32 for a in args]
        if convention == "thiscall":
            uc.reg_write(X.UC_X86_REG_ECX, (this or 0) & M32)
        elif convention == "fastcall":
            if len(args) > 0:
                uc.reg_write(X.UC_X86_REG_ECX, args[0])
            if len(args) > 1:
                uc.reg_write(X.UC_X86_REG_EDX, args[1])
            args = args[2:]
        sp = STACK_BASE + STACK_SIZE - 0x1000
        for a in reversed(args):
            sp -= 4
            self.set_u32(sp, a)
        sp -= 4
        self.set_u32(sp, RET_SENTINEL)
        uc.reg_write(X.UC_X86_REG_ESP, sp)
        uc.reg_write(X.UC_X86_REG_EBP, sp)
        for r, v in (regs or {}).items():
            uc.reg_write(getattr(X, "UC_X86_REG_" + r.upper()), v & M32)
        n = [0]

        def count(uc_, address, size, _):
            n[0] += 1

        h = uc.hook_add(UC_HOOK_CODE, count, begin=self.base, end=self.base + self.size)
        try:
            uc.emu_start(addr, RET_SENTINEL, count=max_insns)
        except UcError as e:
            raise RuntimeError("falha do Unicorn em 0x%x: %s (EIP=0x%x) %s" % (
                addr, e, uc.reg_read(X.UC_X86_REG_EIP), getattr(self, "last_fault", "")))
        finally:
            uc.hook_del(h)
        self.insn_count += n[0]
        names = ("eax", "ebx", "ecx", "edx", "esi", "edi", "ebp", "esp")
        rg = {r: uc.reg_read(getattr(X, "UC_X86_REG_" + r.upper())) for r in names}
        return CallResult(rg["eax"], rg["edx"], rg, n[0], rg["esp"])


# ====================================================================== exemplos
CHEBYSHEV = 0x551463      # Grid_ChebyshevDist(x1, y1, x2, y2) cdecl -> AL = max(|dx|,|dy|)
RAND_INCLUSIVE = 0x51FA25  # Rand_Inclusive(n) cdecl -> 0..n  = (rand()*(n+1))>>15
GETPTD = 0x58A930          # _getptd(): bloco por-thread do CRT; seed de rand() em +0x14


def make_rand_emu(seed, emu=None):
    """Emulador com _getptd substituido por um bloco proprio onde a semente fica em +0x14."""
    emu = emu or A2Emu()
    ptd = emu.alloc(0x100)
    emu.hook(GETPTD, lambda e: ptd)
    emu.set_u32(ptd + 0x14, seed)
    return emu, ptd


def demo():
    emu = A2Emu()
    print("imagem 0x%x..0x%x, importacoes viradas em stubs: %d" % (emu.base, emu.base + emu.size, len(emu._stub_info)))
    r = emu.call(CHEBYSHEV, args=[10, 20, 13, 3])
    print("Grid_ChebyshevDist(10,20,13,3) = %d  (esperado max(3,17)=17, %d instrucoes)" % (r.eax & 0xFF, r.insns))
    emu, ptd = make_rand_emu(0x2A11D052, emu)
    out = []
    for n in (99, 99, 9, 59):
        r = emu.call(RAND_INCLUSIVE, args=[n])
        out.append(r.eax)
    print("Rand_Inclusive com semente 0x2a11d052, n=99,99,9,59 ->", out, "| semente final 0x%08x" % emu.u32(ptd + 0x14))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "demo"
    if cmd == "demo":
        demo()
    elif cmd == "test":
        import test_unicorn
        sys.exit(test_unicorn.main())
    else:
        print(__doc__)
