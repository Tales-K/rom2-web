"""Arvore de janelas da interface do allods2.exe lida da MEMORIA do processo (somente leitura).

Decifrado no exe (base fixa 0x400000, build de depuracao, MFC estatica):
  * classe base de janela (vtable de 30+ entradas): +0 vtable, +8 RECT (esq, topo, dir, base) RELATIVO ao pai,
    +0x1c CPtrArray dos filhos (+0x20 dados, +0x24 quantidade), +0x30 pai, +0x34 janela com captura, +0x38 foco.
  * vtable[18] (+0x48) = WindowProc(msg, wParam, lParam) (0x4d4769): mouse -> captura (+0x34) ou 0x4d460b, que percorre os
    filhos na ordem 0..n-1 e entrega ao 1o cujo retangulo contem o ponto (PtInRect = 0x41e3d0, esq/topo incluidos).
  * 0x4d3a23/0x4d3993 = retangulo -> tela: soma esq/topo de cada ancestral (o proprio retangulo nao).
  * 0x4d42e8 = WindowFromPoint: filhos do ULTIMO para o 1o, recursivo; senao a propria janela se contem o ponto.
  * vtable[5] (+0x14) = texto da dica para o ponto (chamada no OnIdle 0x4268c4 com a janela de WindowFromPoint(cursor)).
  * vtable[19] = movimento do mouse, [20] = ?, [21] = botao esquerdo apertado, [22] = solto, [11] = passo (tick).
  * raiz: [janela principal (vtable 0x5ce0d8) + 0xcc] (o OnIdle 0x4268c4 chama WindowFromPoint nela).
"""
from __future__ import annotations

import ctypes
import struct
from ctypes import wintypes

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
k32.OpenProcess.restype = wintypes.HANDLE
k32.ReadProcessMemory.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)]
k32.VirtualQueryEx.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]
k32.VirtualQueryEx.restype = ctypes.c_size_t

MAIN_VT = 0x5CE0D8
EXE_LO, EXE_HI = 0x5C0000, 0x5F0000          # faixa das vtables do exe (.rdata)


class MBI(ctypes.Structure):
    _fields_ = [("BaseAddress", ctypes.c_void_p), ("AllocationBase", ctypes.c_void_p), ("AllocationProtect", wintypes.DWORD),
                ("RegionSize", ctypes.c_size_t), ("State", wintypes.DWORD), ("Protect", wintypes.DWORD), ("Type", wintypes.DWORD)]


class Reader:
    """Leitor SOMENTE LEITURA (PROCESS_VM_READ | PROCESS_QUERY_INFORMATION)."""

    def __init__(self, pid: int):
        self.pid = pid
        self.h = k32.OpenProcess(0x0010 | 0x0400, False, pid)
        if not self.h:
            raise OSError(f"OpenProcess {pid} falhou ({ctypes.get_last_error()})")

    def close(self):
        if self.h:
            k32.CloseHandle(self.h)
            self.h = None

    def read(self, a: int, n: int) -> bytes:
        buf = ctypes.create_string_buffer(n)
        got = ctypes.c_size_t()
        if not k32.ReadProcessMemory(self.h, ctypes.c_void_p(a), buf, n, ctypes.byref(got)) or got.value != n:
            raise OSError(f"leitura {a:#x}+{n} falhou")
        return buf.raw

    def u32(self, a):
        return struct.unpack("<I", self.read(a, 4))[0]

    def i32(self, a):
        return struct.unpack("<i", self.read(a, 4))[0]

    def ints(self, a, n):
        return list(struct.unpack(f"<{n}i", self.read(a, 4 * n)))

    def cstr(self, a, n=128):
        try:
            return self.read(a, n).split(b"\0")[0].decode("latin-1")
        except OSError:
            return None

    def regions(self):
        a, m = 0, MBI()
        while a < 0x7FFF0000:
            if not k32.VirtualQueryEx(self.h, ctypes.c_void_p(a), ctypes.byref(m), ctypes.sizeof(m)):
                break
            base, size = m.BaseAddress or 0, m.RegionSize
            if m.State == 0x1000 and (m.Protect & 0xFF) in (0x04, 0x08, 0x40, 0x80) and not (m.Protect & 0x100):
                yield base, size
            a = base + size

    def scan_u32(self, v: int, max_region=256 << 20) -> list[int]:
        pat, out = struct.pack("<I", v), []
        for base, size in self.regions():
            if size > max_region:
                continue
            try:
                d = self.read(base, size)
            except OSError:
                continue
            i = d.find(pat)
            while i >= 0:
                if i % 4 == 0:
                    out.append(base + i)
                i = d.find(pat, i + 1)
        return out


def is_vt(v: int) -> bool:
    return EXE_LO <= v < EXE_HI


class UITree:
    def __init__(self, r: Reader):
        self.r = r
        self.main = None
        self.find_main()

    def find_main(self):
        for a in self.r.scan_u32(MAIN_VT):
            try:
                root = self.r.u32(a + 0xCC)
                if root and is_vt(self.r.u32(root)):
                    self.main = a
                    return a
            except OSError:
                pass
        return None

    def root(self) -> int | None:
        if self.main is None and self.find_main() is None:
            return None
        try:
            if self.r.u32(self.main) != MAIN_VT:
                self.main = None
                return None
            return self.r.u32(self.main + 0xCC) or None
        except OSError:
            self.main = None
            return None

    def node(self, a: int) -> dict | None:
        try:
            d = self.r.read(a, 0x40)
        except OSError:
            return None
        vt, = struct.unpack_from("<I", d, 0)
        if not is_vt(vt):
            return None
        l, t, rr, b = struct.unpack_from("<4i", d, 8)
        data, n = struct.unpack_from("<Ii", d, 0x20)
        parent, capture, focus = struct.unpack_from("<III", d, 0x30)
        kids = []
        if 0 < n < 512 and data:
            try:
                kids = list(struct.unpack(f"<{n}I", self.r.read(data, 4 * n)))
            except OSError:
                kids = []
        wid, = struct.unpack_from("<i", d, 4)
        flags, = struct.unpack_from("<i", d, 0x18)
        return {"addr": a, "vt": vt, "rel": [l, t, rr, b], "kids": kids, "parent": parent, "capture": capture, "focus": focus,
                "wid": wid, "flags": flags}

    def walk(self, root: int | None = None, max_nodes=2000) -> list[dict]:
        """Lista em pre-ordem; cada no ganha `abs` (retangulo de tela 1024x768), `depth`, `index` (ordem entre irmaos), `path`."""
        root = root or self.root()
        out = []
        if not root:
            return out

        def rec(a, ox, oy, depth, idx, path):
            if len(out) >= max_nodes or depth > 16:
                return
            nd = self.node(a)
            if nd is None:
                return
            l, t, rr, b = nd["rel"]
            nd.update({"abs": [l + ox, t + oy, rr + ox, b + oy], "depth": depth, "index": idx, "path": path})
            out.append(nd)
            for i, k in enumerate(nd["kids"]):
                rec(k, ox + l, oy + t, depth + 1, i, path + [i])

        rec(root, 0, 0, 0, 0, [])
        return out

    @staticmethod
    def window_from_point(nodes: list[dict], x: int, y: int) -> dict | None:
        """0x4d42e8 sobre a lista de walk(): filhos do ultimo para o primeiro, recursivo; senao o proprio no."""
        by = {n["addr"]: n for n in nodes}

        def rec(n):
            for k in reversed(n["kids"]):
                c = by.get(k)
                if c is not None:
                    hit = rec(c)
                    if hit is not None:
                        return hit
            l, t, rr, b = n["abs"]
            return n if (l <= x < rr and t <= y < b) else None

        return rec(nodes[0]) if nodes else None
