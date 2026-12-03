import { Container, Graphics, type Container as PContainer } from "pixi.js";
import { CLASSIC, ItemColumn, classicMenuItem, loadMenuKit, menuKitNow, openWindow, type MenuWindow } from "./menukit";
import { LIST } from "./classiclist";
import { makeText } from "./text";
import { applyThemeCursor, setThemeCursor } from "./cursor";
import type { Application } from "pixi.js";

/**
 * Diálogo do botão "Server" do menu principal (refs/original/menu_server_dialog.png, 19/10): "Retrieving server list from web page", "Enter URL:",
 * campo com a URL do servidor de listas e botões Ok / Cancel. Ok segue para a tela "New Character" do Multiplayer (original: refs/original/srv_after_ok; a lista não é baixada, sem rede), Cancel fecha.
 */
export function openServerDialog(parent: PContainer, opts: { app?: Application; onClose?: () => void; onOk?: () => void } = {}): MenuWindow {
  const W = 576, H = 224;
  const cols = new ItemColumn(new Container());   // o foco fica no último botão visitado (original: srv_idle)
  // teclado (original, srv_tab*/srv_enter/srv_esc): Tab percorre campo → Ok → Cancel (sem foco inicial); no campo digita-se a partir do
  // início da URL; Enter sem botão em foco = Ok; Esc fecha. O clique no campo NÃO o focaliza (srv_field_typed).
  let fieldFocus = false, text = "http://www.rageofmages.com/r2servers/text.asp", caret = 0;
  let paintUrl = () => {};
  const ok = () => { win.close(); opts.onOk?.(); };
  const cycle = (d: number) => {
    if (cols.focus >= 0) fieldFocus = false;
    const cur = fieldFocus ? 0 : cols.focus >= 0 ? cols.focus + 1 : -1;
    const n = cur < 0 ? (d > 0 ? 0 : 2) : (cur + d + 3) % 3;
    fieldFocus = n === 0;
    cols.setFocus(n === 0 ? -1 : n - 1);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Tab") { e.preventDefault(); cycle(e.shiftKey ? -1 : 1); return; }
    if (cols.focus >= 0) fieldFocus = false;
    if (fieldFocus) {
      const k = e.key;
      if (k === "Enter") { ok(); return; }
      if (k === "Backspace") { if (caret > 0) { text = text.slice(0, caret - 1) + text.slice(caret); caret--; } }
      else if (k === "Delete") text = text.slice(0, caret) + text.slice(caret + 1);
      else if (k === "ArrowLeft") caret = Math.max(0, caret - 1);
      else if (k === "ArrowRight") caret = Math.min(text.length, caret + 1);
      else if (k === "Home") caret = 0;
      else if (k === "End") caret = text.length;
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && text.length < 120) { text = text.slice(0, caret) + k + text.slice(caret); caret++; }
      else return;
      e.preventDefault(); paintUrl();
      return;
    }
    if (e.key === "Enter" && cols.focus < 0) { ok(); return; }
    cols.key(e);
  };
  // no original o cursor sobre o diálogo é a seta dourada ("default"), não a mão do menu (srv_hover_cancel)
  const restoreCursor = opts.app ? applyThemeCursor(opts.app, "default") : undefined;
  const win = openWindow(parent, menuKitNow() ?? { ok: false, lm: [], scr: [], radio: [] }, { w: W, h: H, dim: 0.28, artScale: 1, offset: -4, onKey, onClose: () => { restoreCursor?.(); if (opts.app) setThemeCursor(opts.app, "select"); opts.onClose?.(); } });
  void loadMenuKit().then(() => {
    if (win.closed) return;
    const b = win.body;
    const t = makeText("Retrieving server list from web page", { font: "font1", color: CLASSIC.text });
    t.anchor.set(0.5, 0); t.position.set(W / 2 + 4, 31);
    const p = makeText("Enter URL:", { font: "font1", color: CLASSIC.text });
    p.position.set(40, 59);
    const fw = 503, fh = 25;
    const f = new Graphics().rect(0, 0, fw, fh).fill({ color: 0xffffff, alpha: 0.001 }).rect(0, 0, fw, 1).fill(LIST.dark).rect(0, 0, 1, fh).fill(LIST.dark)
      .rect(1, fh - 1, fw - 1, 1).fill(LIST.light).rect(fw - 1, 1, 1, fh - 1).fill(LIST.light);
    f.position.set(40, 80);
    const url = makeText(text, { font: "font1", color: CLASSIC.text });
    url.position.set(44, 83);
    paintUrl = () => { if (!url.destroyed) url.text = text; };
    b.addChild(t, p, f, url);
    const mk = (label: string, x: number, w: number, fn: () => void) => {
      const it = cols.add(classicMenuItem(label, fn, { width: w, height: 24, edge: 2, textY: 2, pressRelief: true }));
      it.position.set(x, 172);
    };
    mk("Ok", 83, 167, ok);
    mk("Cancel", 333, 167, () => win.close());
    b.addChild(cols.view);
  });
  return win;
}
