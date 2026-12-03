"""Overlay AO VIVO das areas clicaveis por cima do allods2.exe (janela propria, nunca toca a janela do jogo).

    python overlay.py [--pid N] [--fps 6] [--trace] [--no-containers]      # anexa ao allods2.exe que estiver rodando; Ctrl+C sai

Janela Win32 WS_EX_LAYERED|WS_EX_TRANSPARENT|WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW|WS_EX_TOPMOST (o TOPMOST e do overlay, nao do jogo),
alinhada a area cliente do jogo, cliques atravessam. Com SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE) ela nao aparece nas capturas
BitBlt do harness (as imagens anotadas sao compostas em software: render.composite). A cada quadro: le a arvore de janelas e as tabelas
da memoria (somente leitura), calcula a regiao vencedora sob o cursor (logica do despachante) e mostra a variavel de hover do jogo.
--trace liga o rastreador de breakpoint de hardware (hwtrace.py) e desenha os retangulos que o jogo TESTOU no ultimo meio segundo.
"""
from __future__ import annotations

import argparse
import ctypes
import ctypes.wintypes as wt
import os
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402

import regions  # noqa: E402
import render  # noqa: E402
from uitree import Reader, UITree  # noqa: E402

u32 = ctypes.WinDLL("user32", use_last_error=True)
g32 = ctypes.WinDLL("gdi32", use_last_error=True)
k32 = ctypes.WinDLL("kernel32", use_last_error=True)

WS_POPUP = 0x80000000
WS_EX = 0x00080000 | 0x00000020 | 0x08000000 | 0x00000080 | 0x00000008   # LAYERED|TRANSPARENT|NOACTIVATE|TOOLWINDOW|TOPMOST
WNDPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)
u32.DefWindowProcW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
u32.DefWindowProcW.restype = ctypes.c_ssize_t
u32.CreateWindowExW.restype = wt.HWND
u32.CreateWindowExW.argtypes = [wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                wt.HWND, wt.HMENU, wt.HINSTANCE, wt.LPVOID]
g32.CreateDIBSection.restype = wt.HBITMAP
g32.CreateDIBSection.argtypes = [wt.HDC, ctypes.c_void_p, wt.UINT, ctypes.POINTER(ctypes.c_void_p), wt.HANDLE, wt.DWORD]
g32.CreateCompatibleDC.restype = wt.HDC
g32.CreateCompatibleDC.argtypes = [wt.HDC]
g32.SelectObject.argtypes = [wt.HDC, wt.HGDIOBJ]
g32.SelectObject.restype = wt.HGDIOBJ
g32.DeleteObject.argtypes = [wt.HGDIOBJ]
g32.DeleteDC.argtypes = [wt.HDC]
u32.GetDC.restype = wt.HDC
u32.GetDC.argtypes = [wt.HWND]
u32.ReleaseDC.argtypes = [wt.HWND, wt.HDC]
u32.SetWindowDisplayAffinity.argtypes = [wt.HWND, wt.DWORD]
u32.ShowWindow.argtypes = [wt.HWND, ctypes.c_int]
u32.DestroyWindow.argtypes = [wt.HWND]
u32.PeekMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT, wt.UINT]
u32.GetClientRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
u32.ClientToScreen.argtypes = [wt.HWND, ctypes.POINTER(wt.POINT)]
k32.GetModuleHandleW.restype = wt.HMODULE
k32.GetModuleHandleW.argtypes = [wt.LPCWSTR]


class WNDCLASSEXW(ctypes.Structure):
    _fields_ = [("cbSize", wt.UINT), ("style", wt.UINT), ("lpfnWndProc", WNDPROC), ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
                ("hInstance", wt.HINSTANCE), ("hIcon", wt.HICON), ("hCursor", wt.HANDLE), ("hbrBackground", wt.HBRUSH),
                ("lpszMenuName", wt.LPCWSTR), ("lpszClassName", wt.LPCWSTR), ("hIconSm", wt.HICON)]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [("biSize", wt.DWORD), ("biWidth", ctypes.c_long), ("biHeight", ctypes.c_long), ("biPlanes", wt.WORD), ("biBitCount", wt.WORD),
                ("biCompression", wt.DWORD), ("biSizeImage", wt.DWORD), ("biXPelsPerMeter", ctypes.c_long), ("biYPelsPerMeter", ctypes.c_long),
                ("biClrUsed", wt.DWORD), ("biClrImportant", wt.DWORD)]


class BLENDFUNCTION(ctypes.Structure):
    _fields_ = [("BlendOp", ctypes.c_byte), ("BlendFlags", ctypes.c_byte), ("SourceConstantAlpha", ctypes.c_ubyte), ("AlphaFormat", ctypes.c_byte)]


u32.UpdateLayeredWindow.argtypes = [wt.HWND, wt.HDC, ctypes.POINTER(wt.POINT), ctypes.POINTER(wt.SIZE), wt.HDC, ctypes.POINTER(wt.POINT),
                                    wt.DWORD, ctypes.POINTER(BLENDFUNCTION), wt.DWORD]
def _wndproc(h, m, w, l):
    return u32.DefWindowProcW(h, m, w, l)


_PROC = WNDPROC(_wndproc)        # UM so thunk para o processo inteiro (a classe guarda o ponteiro; recriar = ponteiro solto)
_CLASS_OK = False


def game_client_origin(pid):
    """(x, y) de tela da area cliente da janela principal do processo"""
    sys.path.insert(0, os.path.join(HERE, "..", "original"))
    from launch import windows_of_pid
    best = None
    for h in windows_of_pid(pid):
        rc = wt.RECT()
        u32.GetClientRect(h, ctypes.byref(rc))
        if rc.right >= 640:
            p = wt.POINT(0, 0)
            u32.ClientToScreen(h, ctypes.byref(p))
            best = (p.x, p.y)
            break
    return best or (0, 0)


class LiveOverlay:
    def __init__(self, pid: int, origin=(0, 0), fps=6.0, trace=False, show_containers=True):
        self.pid, self.origin, self.fps = pid, origin, fps
        self.trace_on, self.show_containers = trace, show_containers
        self.stop_ev = threading.Event()
        self.lock = threading.Lock()
        self.state = None          # (regs, top, hover_region, mem_hover, cursor, img)
        self.errors: list[str] = []
        self.th = None
        self.tracer = None
        self.recent = []           # eventos do rastreador (t, rect, ret)
        self.paused = False        # varreduras pausam o desenho (o desenho disputa o GIL)

    # ------------------------------------------------------------------------------------------ quadro
    def compute(self, r, tree, cursor):
        nodes = tree.walk()
        errs = []
        regs, top = regions.collect(r, nodes, errs, tree.main)
        cx, cy = cursor
        hov = regions.winner(regs, cx, cy) if (0 <= cx < 1024 and 0 <= cy < 768) else None
        mem = regions.hover_from_memory(r, nodes)
        lines = [f"cursor {cx},{cy}  janela ativa: {regions.wname(top['vt']) if top else '-'}",
                 f"sob o mouse (logica do exe): {hov.id if hov else '-'}" + (f"  [{hov.role}]" if hov else "")]
        for k, v in mem.items():
            lines.append(f"memoria {k}: {v or '(nenhuma)'}")
        if errs:
            lines.append("erros: " + "; ".join(errs)[:120])
            self.last_errs = errs
        trace_regs = []
        if self.tracer:
            now = time.perf_counter()
            for e in self.tracer.drain():
                if e.get("rect") and e.get("ret") != 0x4D4715:
                    self.recent.append((e["t"], tuple(e["rect"]), e["ret"]))
            self.recent = [x for x in self.recent if now - x[0] < 0.6]
            seen = set()
            for t, rc, ret in self.recent:
                if (rc, ret) not in seen:
                    seen.add((rc, ret))
                    trace_regs.append(regions.Region(f"t{ret:x}", rects=[list(rc)], role="hint", src="hwtrace"))
            lines.append(f"rastreio: {len(trace_regs)} retangulos testados (0,6 s)")
        img = render.draw(regs + trace_regs, hover=hov, info_lines=lines, show_containers=self.show_containers)
        return regs, top, hov, mem, (cx, cy), img

    # ------------------------------------------------------------------------------------------ janela
    def _run(self):
        global _CLASS_OK
        hinst = k32.GetModuleHandleW(None)
        if not _CLASS_OK:
            wc = WNDCLASSEXW()
            wc.cbSize = ctypes.sizeof(wc)
            wc.lpfnWndProc = _PROC
            wc.hInstance = hinst
            wc.lpszClassName = "A2HitOverlay"
            u32.RegisterClassExW(ctypes.byref(wc))
            _CLASS_OK = True
        ox, oy = self.origin
        hwnd = u32.CreateWindowExW(WS_EX, "A2HitOverlay", "a2 hit overlay", WS_POPUP, ox, oy, 1024, 768, None, None, hinst, None)
        self.hwnd = hwnd
        u32.SetWindowDisplayAffinity(hwnd, 0x11)        # WDA_EXCLUDEFROMCAPTURE: fora das capturas BitBlt
        u32.ShowWindow(hwnd, 4)                         # SW_SHOWNOACTIVATE
        sdc = u32.GetDC(None)
        mdc = g32.CreateCompatibleDC(sdc)
        bi = BITMAPINFOHEADER()
        bi.biSize = ctypes.sizeof(bi)
        bi.biWidth, bi.biHeight, bi.biPlanes, bi.biBitCount = 1024, -768, 1, 32
        bits = ctypes.c_void_p()
        hbmp = g32.CreateDIBSection(mdc, ctypes.byref(bi), 0, ctypes.byref(bits), None, 0)
        g32.SelectObject(mdc, hbmp)
        r = Reader(self.pid)
        tree = UITree(r)
        if self.trace_on:
            from hwtrace import HitTracer, PTINRECT
            self.tracer = HitTracer(self.pid, (PTINRECT,)).start()
        msg = wt.MSG()
        try:
            while not self.stop_ev.is_set():
                t0 = time.time()
                if self.paused:
                    time.sleep(0.1)
                    continue
                while u32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):
                    u32.TranslateMessage(ctypes.byref(msg))
                    u32.DispatchMessageW(ctypes.byref(msg))
                p = wt.POINT()
                u32.GetCursorPos(ctypes.byref(p))
                try:
                    st = self.compute(r, tree, (p.x - ox, p.y - oy))
                except Exception as e:  # noqa: BLE001  (jogo trocando de tela: tenta no proximo quadro)
                    self.errors.append(str(e))
                    time.sleep(0.2)
                    continue
                with self.lock:
                    self.state = st
                a = np.asarray(st[5], np.uint8).astype(np.uint16)
                pm = np.empty((768, 1024, 4), np.uint8)              # BGRA pre-multiplicado
                al = a[..., 3]
                pm[..., 0] = (a[..., 2] * al // 255)
                pm[..., 1] = (a[..., 1] * al // 255)
                pm[..., 2] = (a[..., 0] * al // 255)
                pm[..., 3] = al
                ctypes.memmove(bits, pm.ctypes.data, pm.nbytes)
                bf = BLENDFUNCTION(0, 0, 255, 1)
                size = wt.SIZE(1024, 768)
                src = wt.POINT(0, 0)
                dst = wt.POINT(ox, oy)
                u32.UpdateLayeredWindow(hwnd, sdc, ctypes.byref(dst), ctypes.byref(size), mdc, ctypes.byref(src), 0, ctypes.byref(bf), 2)
                time.sleep(max(0.0, 1.0 / self.fps - (time.time() - t0)))
        finally:
            if self.tracer:
                self.tracer.stop()
            g32.DeleteObject(hbmp)
            g32.DeleteDC(mdc)
            u32.ReleaseDC(None, sdc)
            u32.DestroyWindow(hwnd)
            r.close()

    def start(self):
        self.th = threading.Thread(target=self._run, daemon=True)
        self.th.start()
        for _ in range(200):
            if self.state is not None:
                break
            if not self.th.is_alive():
                raise RuntimeError("overlay terminou ao iniciar")
            time.sleep(0.05)
        return self

    def snapshot(self):
        with self.lock:
            return self.state

    def stop(self):
        self.stop_ev.set()
        if self.th:
            self.th.join(5)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pid", type=int)
    ap.add_argument("--fps", type=float, default=6)
    ap.add_argument("--trace", action="store_true")
    ap.add_argument("--no-containers", action="store_true")
    a = ap.parse_args()
    pid = a.pid
    if pid is None:
        sys.path.insert(0, os.path.join(HERE, "..", "original"))
        from launch import list_game_pids
        pids = list_game_pids()
        if not pids:
            sys.exit("allods2.exe nao esta rodando")
        pid = pids[0]
    ov = LiveOverlay(pid, game_client_origin(pid), a.fps, a.trace, not a.no_containers).start()
    print("overlay ativo (Ctrl+C sai)")
    try:
        while ov.th.is_alive():
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    ov.stop()


if __name__ == "__main__":
    main()
