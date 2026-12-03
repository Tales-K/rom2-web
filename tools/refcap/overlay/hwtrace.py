"""Rastreador dos testes de acerto do allods2.exe por BREAKPOINT DE HARDWARE (registradores DR0..DR3; nada e escrito no codigo do jogo).

O exe (build de depuracao) testa todo retangulo clicavel chamando o embrulho de CRect::PtInRect em 0x41e3d0 (thiscall: ecx = RECT*,
pilha: retorno, pt.x, pt.y). Com DR0 nesse endereco, cada teste vira um evento de depuracao: lemos o retangulo, o ponto e o endereco de
retorno (= QUAL rotina testou), marcamos RF e seguimos. Opcionalmente DR1 = 0x41e670 (CBmp::GetBits: quem pega os bits de uma mascara).

Uso (dentro de uma sessao do harness; o jogo continua rodando, cada evento custa ~0,1 ms):
    t = HitTracer(pid); t.start(); ...; ev = t.drain(); t.stop()     # stop() limpa os DRs e desanexa (DebugActiveProcessStop)
Eventos: {"t", "fn", "ret", "ecx", "rect": [l,t,r,b], "pt": [x,y]} (fn = endereco monitorado).
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import struct
import threading
import time

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
EXCEPTION_DEBUG_EVENT, CREATE_THREAD, CREATE_PROCESS, EXIT_THREAD, EXIT_PROCESS = 1, 2, 3, 4, 5
DBG_CONTINUE, DBG_EXCEPTION_NOT_HANDLED = 0x00010002, 0x80010001
CTX_I386 = 0x00010000
CTX_CONTROL, CTX_INTEGER, CTX_DEBUG = CTX_I386 | 1, CTX_I386 | 2, CTX_I386 | 0x10
THREAD_ALL = 0x1F03FF
SINGLE_STEP = (0x80000004, 0x4000001E)        # nativo / WOW64 (STATUS_WX86_SINGLE_STEP)
BREAKPOINT = (0x80000003, 0x4000001F)

PTINRECT = 0x41E3D0
GETBITS = 0x41E670
STRAT = 0x41F350          # CStringArray::operator[] (ecx = tabela; 0x622600 = textos do main.txt): o indice logo apos um acerto = texto da dica
MAINTXT = 0x622600


class EXC_REC(ctypes.Structure):
    _fields_ = [("ExceptionCode", wt.DWORD), ("ExceptionFlags", wt.DWORD), ("ExceptionRecord", ctypes.c_void_p), ("ExceptionAddress", ctypes.c_void_p),
                ("NumberParameters", wt.DWORD), ("ExceptionInformation", ctypes.c_size_t * 15)]


class EXC_INFO(ctypes.Structure):
    _fields_ = [("ExceptionRecord", EXC_REC), ("dwFirstChance", wt.DWORD)]


class CREATE_THREAD_INFO(ctypes.Structure):
    _fields_ = [("hThread", wt.HANDLE), ("lpThreadLocalBase", ctypes.c_void_p), ("lpStartAddress", ctypes.c_void_p)]


class DEBUG_EVENT_U(ctypes.Union):
    _fields_ = [("Exception", EXC_INFO), ("CreateThread", CREATE_THREAD_INFO), ("raw", ctypes.c_byte * 160)]


class DEBUG_EVENT(ctypes.Structure):
    _fields_ = [("dwDebugEventCode", wt.DWORD), ("dwProcessId", wt.DWORD), ("dwThreadId", wt.DWORD), ("u", DEBUG_EVENT_U)]


class WOW64_CONTEXT(ctypes.Structure):
    _fields_ = [("ContextFlags", wt.DWORD), ("Dr0", wt.DWORD), ("Dr1", wt.DWORD), ("Dr2", wt.DWORD), ("Dr3", wt.DWORD), ("Dr6", wt.DWORD), ("Dr7", wt.DWORD),
                ("FloatSave", ctypes.c_byte * 112), ("SegGs", wt.DWORD), ("SegFs", wt.DWORD), ("SegEs", wt.DWORD), ("SegDs", wt.DWORD),
                ("Edi", wt.DWORD), ("Esi", wt.DWORD), ("Ebx", wt.DWORD), ("Edx", wt.DWORD), ("Ecx", wt.DWORD), ("Eax", wt.DWORD),
                ("Ebp", wt.DWORD), ("Eip", wt.DWORD), ("SegCs", wt.DWORD), ("EFlags", wt.DWORD), ("Esp", wt.DWORD), ("SegSs", wt.DWORD),
                ("ExtendedRegisters", ctypes.c_byte * 512)]


class THREADENTRY32(ctypes.Structure):
    _fields_ = [("dwSize", wt.DWORD), ("cntUsage", wt.DWORD), ("th32ThreadID", wt.DWORD), ("th32OwnerProcessID", wt.DWORD),
                ("tpBasePri", ctypes.c_long), ("tpDeltaPri", ctypes.c_long), ("dwFlags", wt.DWORD)]


k32.WaitForDebugEvent.argtypes = [ctypes.POINTER(DEBUG_EVENT), wt.DWORD]
k32.ContinueDebugEvent.argtypes = [wt.DWORD, wt.DWORD, wt.DWORD]
k32.OpenThread.restype = wt.HANDLE
k32.Wow64GetThreadContext.argtypes = [wt.HANDLE, ctypes.POINTER(WOW64_CONTEXT)]
k32.Wow64SetThreadContext.argtypes = [wt.HANDLE, ctypes.POINTER(WOW64_CONTEXT)]
k32.ReadProcessMemory.argtypes = [wt.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)]
k32.OpenProcess.restype = wt.HANDLE
k32.CreateToolhelp32Snapshot.restype = wt.HANDLE


def _threads(pid: int) -> list[int]:
    snap = k32.CreateToolhelp32Snapshot(0x4, 0)
    te = THREADENTRY32()
    te.dwSize = ctypes.sizeof(te)
    out = []
    ok = k32.Thread32First(snap, ctypes.byref(te))
    while ok:
        if te.th32OwnerProcessID == pid:
            out.append(te.th32ThreadID)
        ok = k32.Thread32Next(snap, ctypes.byref(te))
    k32.CloseHandle(snap)
    return out


class HitTracer:
    def __init__(self, pid: int, addrs=(PTINRECT,), max_events=200000):
        assert 1 <= len(addrs) <= 4
        self.pid, self.addrs = pid, list(addrs)
        self.events: list[dict] = []
        self.lock = threading.Lock()
        self.stop_ev = threading.Event()
        self.ready = threading.Event()
        self.error = None
        self.max_events = max_events
        self.enabled = True
        self.hits = 0
        self.th = None
        self.hp = k32.OpenProcess(0x0010 | 0x0400, False, pid)

    # --------------------------------------------------------------------------------------------- DRs
    def _set_drs(self, tid: int, on: bool):
        h = k32.OpenThread(THREAD_ALL, False, tid)
        if not h:
            return False
        try:
            ctx = WOW64_CONTEXT()
            ctx.ContextFlags = CTX_DEBUG
            if not k32.Wow64GetThreadContext(h, ctypes.byref(ctx)):
                return False
            dr7 = 0
            for i, a in enumerate(self.addrs):
                setattr(ctx, f"Dr{i}", a if on else 0)
                if on:
                    dr7 |= 1 << (2 * i)                      # Li; RW=00 (execucao), LEN=00
            ctx.Dr7 = dr7
            ctx.Dr6 = 0
            ctx.ContextFlags = CTX_DEBUG
            return bool(k32.Wow64SetThreadContext(h, ctypes.byref(ctx)))
        finally:
            k32.CloseHandle(h)

    def _read(self, a, n):
        buf = ctypes.create_string_buffer(n)
        got = ctypes.c_size_t()
        if not k32.ReadProcessMemory(self.hp, ctypes.c_void_p(a), buf, n, ctypes.byref(got)):
            return None
        return buf.raw

    # --------------------------------------------------------------------------------------------- laco
    def _loop(self):
        if not k32.DebugActiveProcess(self.pid):
            self.error = f"DebugActiveProcess falhou ({ctypes.get_last_error()})"
            self.ready.set()
            return
        k32.DebugSetProcessKillOnExit(False)
        ev = DEBUG_EVENT()
        armed = False
        known = set()
        try:
            while True:
                if not k32.WaitForDebugEvent(ctypes.byref(ev), 100):
                    if self.stop_ev.is_set():
                        break
                    continue
                code, tid = ev.dwDebugEventCode, ev.dwThreadId
                status = DBG_CONTINUE
                if code == CREATE_THREAD or code == CREATE_PROCESS:
                    known.add(tid)
                    if armed:
                        self._set_drs(tid, True)
                elif code == EXCEPTION_DEBUG_EVENT:
                    rec = ev.u.Exception.ExceptionRecord
                    ec = rec.ExceptionCode
                    if ec in BREAKPOINT and not armed:
                        # breakpoint do anexo: todos os threads parados -> arma os DRs
                        for t in _threads(self.pid):
                            known.add(t)
                            self._set_drs(t, True)
                        armed = True
                        self.ready.set()
                    elif ec in SINGLE_STEP and (rec.ExceptionAddress or 0) in self.addrs:
                        self._on_hit(tid, rec.ExceptionAddress)
                    elif ec in BREAKPOINT:
                        pass
                    else:
                        status = DBG_EXCEPTION_NOT_HANDLED
                elif code == EXIT_PROCESS:
                    self.error = "processo encerrou"
                    k32.ContinueDebugEvent(ev.dwProcessId, tid, status)
                    return
                if self.stop_ev.is_set() and armed:
                    # parado num evento: todos os threads estao congelados -> desarma em todos antes de soltar
                    for t in _threads(self.pid):
                        self._set_drs(t, False)
                    armed = False
                    k32.ContinueDebugEvent(ev.dwProcessId, tid, status)
                    break
                k32.ContinueDebugEvent(ev.dwProcessId, tid, status)
        finally:
            if armed:
                # sem evento pendente: suspende cada thread para desarmar
                for t in _threads(self.pid):
                    h = k32.OpenThread(THREAD_ALL, False, t)
                    if h:
                        k32.SuspendThread(h)
                        self._set_drs(t, False)
                        k32.ResumeThread(h)
                        k32.CloseHandle(h)
            # drena eventos de passo unico que ficaram na fila (DR ja desligado)
            t_end = time.time() + 0.5
            while time.time() < t_end and k32.WaitForDebugEvent(ctypes.byref(ev), 50):
                k32.ContinueDebugEvent(ev.dwProcessId, ev.dwThreadId, DBG_CONTINUE)
            k32.DebugActiveProcessStop(self.pid)
            self.ready.set()

    def _on_hit(self, tid, addr):
        h = k32.OpenThread(THREAD_ALL, False, tid)
        try:
            ctx = WOW64_CONTEXT()
            ctx.ContextFlags = CTX_CONTROL | CTX_INTEGER
            if not k32.Wow64GetThreadContext(h, ctypes.byref(ctx)):
                return
            self.hits += 1
            if self.enabled and len(self.events) < self.max_events:
                st = self._read(ctx.Esp, 12)
                e = {"t": time.perf_counter(), "fn": addr, "ecx": ctx.Ecx}
                if st:
                    ret, a1, a2 = struct.unpack("<3I", st)
                    e["ret"] = ret
                    if addr == PTINRECT:
                        rc = self._read(ctx.Ecx, 16)
                        e["rect"] = list(struct.unpack("<4i", rc)) if rc else None
                        e["pt"] = [ctypes.c_int32(a1).value, ctypes.c_int32(a2).value]
                    elif addr == STRAT:
                        e["idx"] = ctypes.c_int32(a1).value
                        if ctx.Ecx == MAINTXT:
                            e["text"] = self.text(e["idx"])
                with self.lock:
                    self.events.append(e)
            ctx.EFlags |= 0x10000                                  # RF: nao dispara de novo na mesma instrucao
            ctx.ContextFlags = CTX_CONTROL
            k32.Wow64SetThreadContext(h, ctypes.byref(ctx))
        finally:
            k32.CloseHandle(h)

    def text(self, i: int) -> str | None:
        """main.txt[i] (CStringArray em 0x622600: +4 dados, +8 quantidade)."""
        hd = self._read(MAINTXT + 4, 8)
        if not hd:
            return None
        data, n = struct.unpack("<Ii", hd)
        if not (0 <= i < n):
            return None
        p = self._read(data + 4 * i, 4)
        s = self._read(struct.unpack("<I", p)[0], 96) if p else None
        return s.split(b"\0")[0].decode("latin-1") if s else None

    # --------------------------------------------------------------------------------------------- API
    def start(self, timeout=5.0):
        self.th = threading.Thread(target=self._loop, daemon=True)
        self.th.start()
        if not self.ready.wait(timeout):
            raise RuntimeError("anexo do depurador nao respondeu")
        if self.error:
            raise RuntimeError(self.error)
        self.ready.clear()
        return self

    def drain(self) -> list[dict]:
        with self.lock:
            ev, self.events = self.events, []
        return ev

    def stop(self, timeout=5.0):
        self.stop_ev.set()
        if self.th:
            self.th.join(timeout)
        if self.hp:
            k32.CloseHandle(self.hp)
            self.hp = None
