"""Abre o editor de mapas original (ROM2 Map Editor.exe) com segurança, pela cópia de execução do harness (frente DEMO-PREP, 19/10).

    python run_editor.py                       # teste: janela 800x600, abre o mapa da missão 10, captura, fecha (~15 s)
    python run_editor.py --watch               # deixa o editor aberto para o usuário (janela 1600x1000), até fechar a janela
    python run_editor.py --map Rivers.alm      # mapa de multiplayer da pasta do jogo; --map 20 = missão 20 (scenario/20.alm)

Contenção: o executável é COPIADO de C:\\GOG Games (só leitura) para C:\\Users\\TALES K\\Games\\a2_editor (cópia sem music.res,
com o dgVoodoo2 em janela e __COMPAT_LAYER=16BITCOLOR); o mapa é copiado para a2_editor\\editor_maps\\ (o original fica intacto; salvar no editor grava só a
cópia). Um vigia a cada 100 ms confere o modo do monitor (EnumDisplaySettings) e se a janela virou tela cheia; se mudar, mata o
editor e restaura o modo. Sem TOPMOST: a janela só é posicionada e trazida para a frente. No fim (ou em erro) o processo é
encerrado (WM_CLOSE, depois taskkill). Usa a trava compartilhada scratch/refcap.lock.
O editor (MFC) grava a lista de arquivos recentes no registro do usuário (HKCU\\Software\\...\\Recent File List), como qualquer app MFC.
"""
from __future__ import annotations

import argparse
import ctypes
import ctypes.wintypes as wt
import json
import os
import shutil
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))

from launch import (GAME_DIR, GOG_DIR, _class, _title, display_mode, restore_display, user32,  # noqa: E402
                    windows_of_pid)
from run_steps import acquire, release  # noqa: E402

EXE_NAME = "ROM2 Map Editor.exe"
# Pasta própria do editor: o editor recusa rodar se existir music.res no diretório ("Piracy Check: RIP Detected", 0x418402:
# abre "mu"+"si"+"c"+".res" e, se abrir, mostra o aviso e sai de InitInstance). A versão GOG traz music.res, então o editor
# roda numa cópia SEM ele: exe + dgVoodoo2 + graphics/main/world/patch.res + .ini (copiados de a2_run, ~115 MB).
EDITOR_DIR = os.environ.get("A2_EDITOR_DIR") or r"C:\Users\TALES K\Games\a2_editor"
EDITOR = os.path.join(EDITOR_DIR, EXE_NAME)
EDITOR_FILES = ["graphics.res", "main.res", "world.res", "patch.res", "Music.ini", "Description Checks.ini",
                "Description Instants.ini", "DDraw.dll", "dgVoodoo.conf"]
EXTRACTED = r"C:\Users\TALES K\Games\allods2-extracted\scenario"  # mapas das missões extraídos de scenario.res
MAPS_DIR = os.path.join(EDITOR_DIR, "editor_maps")
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
user32.GetMenu.argtypes = [wt.HWND]
user32.GetMenu.restype = wt.HMENU
user32.GetParent.argtypes = [wt.HWND]
user32.GetParent.restype = wt.HWND
user32.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
user32.GetMenuStringW.argtypes = [wt.HMENU, wt.UINT, wt.LPWSTR, ctypes.c_int, wt.UINT]
user32.GetMenuItemCount.argtypes = [wt.HMENU]


def editor_pids() -> list[int]:
    r = subprocess.run(["tasklist", "/FI", f"IMAGENAME eq {EXE_NAME}", "/FO", "CSV", "/NH"], capture_output=True, text=True)
    out = []
    for line in r.stdout.splitlines():
        parts = [x.strip('"') for x in line.split('","')]
        if len(parts) > 1 and parts[0].lower() == EXE_NAME.lower():
            out.append(int(parts[1]))
    return out


def kill_editors():
    for pid in editor_pids():
        subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True)
    t0 = time.time()
    while editor_pids() and time.time() - t0 < 5:
        time.sleep(0.2)
    return not editor_pids()


def minimal_templates() -> bytes:
    """templates.bin mínimo. O editor lê (InitInstance 0x418e37, CFile cru, u32 little-endian):
    u32 n1; n1 × A (0x433f60: str, 25 u32, str, str) ; u32 n2; n2 × B (0x434290: str, 13 u32, str, 34 u32, str, u32, str,
    u32, str, 3 u32, str, 5 u32, str), str = u32 tamanho + bytes. Sem o arquivo (a GOG não o traz) ou com n2 = 0 o editor
    lê um ponteiro nulo em 0x4190c6 e cai (0xC0000005). Aqui: n1 = 0 e um único B zerado ("Human"): o editor abre e mostra
    mapas; listas de modelos de unidade do instrumento Units ficam vazias/genéricas."""
    import struct

    def s(t: bytes = b"") -> bytes:
        return struct.pack("<I", len(t)) + t

    def u(n: int) -> bytes:
        return b"\0\0\0\0" * n
    b = s(b"Human") + u(13) + s() + u(34) + s() + u(1) + s() + u(1) + s() + u(3) + s() + u(5) + s()
    return struct.pack("<II", 0, 1) + b


def prepare(map_arg: str, ddraw: str = "system") -> str:
    os.makedirs(EDITOR_DIR, exist_ok=True)
    src = os.path.join(GOG_DIR, EXE_NAME)
    if not os.path.exists(EDITOR) or os.path.getsize(EDITOR) != os.path.getsize(src):
        shutil.copy2(src, EDITOR)  # leitura do GOG, escrita só na cópia
    for f in EDITOR_FILES:
        s, d = os.path.join(GAME_DIR, f), os.path.join(EDITOR_DIR, f)
        if f in ("DDraw.dll", "dgVoodoo.conf") and ddraw != "dgvoodoo":
            if os.path.exists(d):
                os.remove(d)  # cópia nossa (a2_editor), não o GOG
            continue
        if not os.path.exists(s):
            raise RuntimeError(f"a2_run sem {f}: rode setup_runtime.py")
        if not os.path.exists(d) or os.path.getsize(d) != os.path.getsize(s):
            shutil.copy2(s, d)
    if os.path.exists(os.path.join(EDITOR_DIR, "music.res")):
        raise RuntimeError("a pasta do editor não pode ter music.res")
    tb = os.path.join(EDITOR_DIR, "templates.bin")
    if not os.path.exists(tb):
        with open(tb, "wb") as f:
            f.write(minimal_templates())
    os.makedirs(MAPS_DIR, exist_ok=True)
    if map_arg.lower() == "none":
        return ""
    if map_arg.isdigit():
        msrc, name = os.path.join(EXTRACTED, f"{map_arg}.alm"), f"mission{map_arg}.alm"
    else:
        msrc, name = os.path.join(GAME_DIR, map_arg), os.path.basename(map_arg)
    if not os.path.exists(msrc):
        raise FileNotFoundError(msrc)
    dst = os.path.join(MAPS_DIR, name)
    shutil.copy2(msrc, dst)  # cópia nova a cada execução: o usuário pode salvar à vontade
    return dst


CHILD_CB = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
user32.EnumChildWindows.argtypes = [wt.HWND, CHILD_CB, wt.LPARAM]
user32.SendMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]


def dialog_texts(h: int) -> list[tuple[str, str, int]]:
    out = []

    def cb(c, _):
        out.append((_class(c), _title(c), c))
        return True
    user32.EnumChildWindows(h, CHILD_CB(cb), 0)
    return out


def handle_dialogs(pid: int, log: list) -> None:
    """Caixas de mensagem do editor: "Piracy Check" (aviso falso: o editor abre music.res e mostra "RIP Detected"
    quando o arquivo EXISTE; depois do Ok ele segue normalmente) é fechada com Ok; "Fatal Error" vira exceção."""
    for h in windows_of_pid(pid):
        if not user32.IsWindowVisible(h) or _class(h) != "#32770":
            continue
        title = _title(h)
        kids = dialog_texts(h)
        text = " | ".join(t for c, t, _ in kids if c == "Static")
        if title == "Fatal Error":
            raise RuntimeError(f"editor: {text}")
        if title == "Piracy Check":
            ok = next((k for c, t, k in kids if c == "Button"), None)
            if ok:
                user32.SendMessageW(ok, 0x00F5, 0, 0)  # BM_CLICK
                log.append(f"{title}: {text} -> Ok")


def main_window(pid: int) -> int | None:
    # a moldura MDI "Allods Map Editor" nasce OCULTA neste ambiente (o editor fica ocioso sem chamar ShowWindow);
    # ela é aceita mesmo invisível e o script a mostra.
    for h in windows_of_pid(pid):
        if _class(h).startswith("Afx:") and _title(h).startswith("Allods Map Editor"):
            return h
    best = None
    for h in windows_of_pid(pid):
        if user32.IsWindowVisible(h) and not user32.GetParent(h) and _class(h) != "#32770":
            r = wt.RECT()
            user32.GetWindowRect(h, ctypes.byref(r))
            area = (r.right - r.left) * (r.bottom - r.top)
            if area > 200 * 150 and (best is None or area > best[0]):
                best = (area, h)
    return best[1] if best else None


def menu_bar(hwnd: int) -> list[str]:
    m = user32.GetMenu(hwnd)
    out = []
    if m:
        for i in range(user32.GetMenuItemCount(m)):
            b = ctypes.create_unicode_buffer(128)
            user32.GetMenuStringW(m, i, b, 128, 0x400)  # MF_BYPOSITION
            out.append(b.value.replace("&", ""))
    return out


def open_map(pid: int, frame: int, path: str, log: dict) -> bool:
    """File > Open (WM_COMMAND 57601) + nome no campo + Ok do diálogo comum. Passar o mapa na linha de comando derruba o
    editor (0xC000041D: Lock numa superfície DirectDraw nula em 0x42c175, a moldura ainda oculta); depois da moldura
    visível a abertura funciona."""
    user32.PostMessageW(frame, 0x0111, 57601, 0)
    dlg = None
    for _ in range(30):
        time.sleep(0.2)
        dlg = next((h for h in windows_of_pid(pid) if _class(h) == "#32770" and user32.IsWindowVisible(h)
                    and _title(h) == "Open"), None)
        if dlg:
            break
    if not dlg:
        log["open"] = "diálogo Open não apareceu"
        return False
    ed = next((k for c, t, k in dialog_texts(dlg) if c == "Edit"), None)
    buf = ctypes.create_unicode_buffer(path)
    user32.SendMessageW(ed, 0x000C, 0, ctypes.cast(buf, ctypes.c_void_p).value)  # WM_SETTEXT
    user32.PostMessageW(dlg, 0x0111, 1, 0)  # IDOK
    for _ in range(50):
        time.sleep(0.2)
        if os.path.basename(path).lower() in _title(frame).lower():
            log["open"] = _title(frame)
            return True
    log["open"] = f"título sem o mapa: {_title(frame)!r}"
    return False


def focus(hwnd: int):
    fg = user32.GetForegroundWindow()
    cur = kernel32.GetCurrentThreadId()
    fgt = user32.GetWindowThreadProcessId(fg, None) if fg else 0
    tgt = user32.GetWindowThreadProcessId(hwnd, None)
    if fgt:
        user32.AttachThreadInput(cur, fgt, True)
    user32.AttachThreadInput(cur, tgt, True)
    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
    user32.BringWindowToTop(hwnd)
    user32.SetForegroundWindow(hwnd)
    if fgt:
        user32.AttachThreadInput(cur, fgt, False)
    user32.AttachThreadInput(cur, tgt, False)


class Watchdog(threading.Thread):
    def __init__(self, proc, saved, max_runtime):
        super().__init__(daemon=True)
        self.proc, self.saved, self.max_runtime = proc, saved, max_runtime
        self.hwnd = None
        self.violation = None
        self.stop = False
        self.t0 = time.time()

    def run(self):
        sw, sh = self.saved[0], self.saved[1]
        while not self.stop and self.proc.poll() is None:
            why = None
            mode = display_mode()
            if mode != self.saved:
                why = f"modo do monitor mudou: {self.saved} -> {mode}"
            elif self.hwnd:
                r = wt.RECT()
                user32.GetWindowRect(self.hwnd, ctypes.byref(r))
                style = user32.GetWindowLongW(self.hwnd, -16)  # GWL_STYLE
                # maximizar a moldura (tem barra de título) é permitido; tela cheia = janela sem WS_CAPTION cobrindo o monitor
                if r.left <= 0 and r.top <= 0 and r.right >= sw and r.bottom >= sh and not (style & 0x00C00000):
                    why = f"janela do editor em tela cheia {r.left, r.top, r.right, r.bottom}"
            if not why and time.time() - self.t0 > self.max_runtime:
                why = f"tempo máximo ({self.max_runtime:.0f}s)"
            if why:
                self.violation = why
                try:
                    self.proc.kill()
                except Exception:  # noqa: BLE001
                    pass
                kill_editors()
                restore_display(self.saved)
                print("WATCHDOG:", why, file=sys.stderr, flush=True)
                return
            time.sleep(0.1)


def close_editor(proc, hwnd):
    if proc.poll() is None and hwnd:
        user32.PostMessageW(hwnd, 0x0010, 0, 0)  # WM_CLOSE
        try:
            proc.wait(4)
        except subprocess.TimeoutExpired:
            pass
    if proc.poll() is None:
        proc.kill()
    kill_editors()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--map", default="10", help="número da missão (scenario/<n>.alm extraído) ou .alm da pasta do jogo")
    ap.add_argument("--ddraw", choices=["system", "dgvoodoo"], default="dgvoodoo",
                    help="DirectDraw do editor: dgvoodoo (padrão, cores certas) ou system (DirectDraw do Windows: cores trocadas)")
    ap.add_argument("--watch", action="store_true", help="deixa o editor aberto para o usuário até ele fechar a janela")
    ap.add_argument("--minutes", type=float, default=60, help="--watch: tempo máximo")
    ap.add_argument("--pos", default="60,60")
    ap.add_argument("--size", default=None, help="LxA da janela (padrão 800x600 no teste, 1600x1000 no --watch)")
    ap.add_argument("--hold", type=float, default=6, help="teste: segundos com o editor aberto antes de fechar")
    ap.add_argument("--shot", default=os.path.join(ROOT, "scratch", "editor", "editor.png"))
    a = ap.parse_args()

    if not acquire():
        print("trava do harness ocupada", file=sys.stderr)
        sys.exit(3)
    proc = wd = None
    hwnd = None
    info: dict = {}
    try:
        kill_editors()
        mp = prepare(a.map, a.ddraw)
        saved = display_mode()
        info["display_before"] = saved
        env = dict(os.environ)
        # O editor exige desktop "Hi-Color" (16 bpp): sem isto, "DirectDraw can't start". A camada de compatibilidade do
        # Windows emula 16 bpp só para o processo (o monitor continua em 32 bpp; conferido pelo vigia).
        env["__COMPAT_LAYER"] = "16BITCOLOR"
        proc = subprocess.Popen([EDITOR], cwd=EDITOR_DIR, env=env)  # mapa só depois (ver open_map)
        wd = Watchdog(proc, saved, a.minutes * 60 if a.watch else 60 + a.hold)
        wd.start()
        t0 = time.time()
        info["dialogs_closed"] = []
        while time.time() - t0 < 30 and proc.poll() is None and not hwnd:
            handle_dialogs(proc.pid, info["dialogs_closed"])
            hwnd = main_window(proc.pid)
            time.sleep(0.2)
        # a 1ª janela "Allods Map Editor" é provisória (destruída logo depois); espera a moldura definitiva
        t1 = time.time()
        while time.time() - t1 < 15 and proc.poll() is None:
            time.sleep(1.0)
            handle_dialogs(proc.pid, info["dialogs_closed"])
            h2 = main_window(proc.pid)
            if h2 and h2 == hwnd and user32.IsWindow(h2):
                break
            hwnd = h2 or hwnd
        if not hwnd:
            raise RuntimeError(f"janela do editor não apareceu (código {proc.poll()}, janelas "
                               f"{[(_class(h), _title(h)) for h in windows_of_pid(proc.pid)]})")
        wd.hwnd = hwnd
        x, y = (int(v) for v in a.pos.split(","))
        w, h = (int(v) for v in (a.size or ("1600x1000" if a.watch else "800x600")).split("x"))
        time.sleep(1.0)
        info["visible_at_start"] = bool(user32.IsWindowVisible(hwnd))
        user32.ShowWindow(hwnd, 1)  # SW_SHOWNORMAL
        time.sleep(1.0)
        user32.SetWindowPos(hwnd, 0, x, y, w, h, 0x0004 | 0x0040)  # SWP_NOZORDER | SWP_SHOWWINDOW (sem TOPMOST)
        focus(hwnd)
        time.sleep(1.5)
        if mp:
            open_map(proc.pid, hwnd, mp, info)
            time.sleep(1.0)
            handle_dialogs(proc.pid, info["dialogs_closed"])
        info["rc_after_pos"] = proc.poll()
        info.update(title=_title(hwnd), cls=_class(hwnd), menus=menu_bar(hwnd),
                    dialogs=[(_class(h2), _title(h2)) for h2 in windows_of_pid(proc.pid)
                             if h2 != hwnd and user32.IsWindowVisible(h2)])
        r = wt.RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(r))
        info["rect"] = (r.left, r.top, r.right, r.bottom)
        print(json.dumps(info, ensure_ascii=False))
        if a.watch:
            print("Editor aberto em", mp, "- feche a janela do editor (ou Ctrl+C aqui) para encerrar.", flush=True)
            try:
                while proc.poll() is None and not wd.violation:
                    time.sleep(0.5)
            except KeyboardInterrupt:
                pass
        else:
            time.sleep(a.hold)
            os.makedirs(os.path.dirname(a.shot), exist_ok=True)
            from PIL import ImageGrab
            focus(hwnd)
            time.sleep(0.5)
            user32.GetWindowRect(hwnd, ctypes.byref(r))
            ImageGrab.grab(bbox=(r.left, r.top, r.right, r.bottom)).save(a.shot)
            print("captura:", a.shot)
        info["display_after"] = display_mode()
        info["violation"] = wd.violation
    except Exception as e:  # noqa: BLE001
        print("ERRO:", e, file=sys.stderr)
        info["error"] = str(e)
    finally:
        if wd:
            wd.stop = True
        if proc:
            close_editor(proc, hwnd)
        if "display_before" in info:
            restore_display(tuple(info["display_before"]))
        release()
        print("editor restante:", editor_pids(), "| monitor:", display_mode(), "| violação:", info.get("violation"))


if __name__ == "__main__":
    main()
