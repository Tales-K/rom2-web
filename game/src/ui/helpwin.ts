/**
 * F1 = "help menu": a janela "Hotkeys:" do original (refs/original: capturada no harness, 19/10; texto = main.res text/help.txt), com a lista de
 * atalhos rolável (botões de estrela e trilho à direita, roda do mouse, setas, PgUp/PgDn, Home/End) e o botão Ok. Janela 480×352 no centro da tela,
 * texto em font1 alinhado à esquerda a partir de x=44.
 */
import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent } from "pixi.js";
import type { Game } from "../core/game";
import { CLASSIC, ItemColumn, classicMenuItem, loadMenuKit, menuKitNow, openWindow, type MenuWindow } from "./menukit";
import { SLIDER } from "./classicslider";
import { makeText } from "./text";
import { README_HOTKEYS } from "./hotkeymap";

const W = 480, H = 352;
const TEXT = { x: 49, y: 56, w: 382, h: 204, pitch: 17 };

/** Texto da ajuda: as linhas de text/help.txt (data/texts/help.json); sem o arquivo, a lista do README do registro de atalhos. */
export async function helpLines(game: Game): Promise<string[]> {
  const j = await game.data.tryJson<{ kind?: string; lines?: string[] }>("data/texts/help.json");
  if (j?.kind === "lines" && j.lines?.length) return j.lines.map(l => l.replace(/~~/g, "~"));   // "~~" = "~" nos textos do jogo
  return ["Hotkeys:", "", ...README_HOTKEYS];
}

export function openHotkeyHelp(game: Game, parent: Container, opts: { onClose?: () => void } = {}): MenuWindow {
  const col = new ItemColumn(new Container(), true);
  let scroll = 0, max = 0;
  let relayout: () => void = () => {};
  const win = openWindow(parent, menuKitNow() ?? { ok: false, lm: [], scr: [], radio: [] }, {
    w: W, h: H, dim: 0, artScale: 1, offset: -4, onClose: opts.onClose,
    onKey: e => {
      const page = TEXT.h - TEXT.pitch;
      if (e.key === "Enter") win.close();
      else if (e.key === "ArrowDown") by(TEXT.pitch);
      else if (e.key === "ArrowUp") by(-TEXT.pitch);
      else if (e.key === "PageDown") by(page);
      else if (e.key === "PageUp") by(-page);
      else if (e.key === "Home") by(-1e9);
      else if (e.key === "End") by(1e9);
    },
  });
  const by = (d: number): void => { scroll = Math.max(0, Math.min(max, scroll + d)); relayout(); };
  void Promise.all([loadMenuKit(), helpLines(game)]).then(([kit, lines]) => {
    if (win.closed) return;
    const b = win.body;
    const clip = new Graphics().rect(TEXT.x, TEXT.y, TEXT.w, TEXT.h).fill(0xffffff);
    const list = new Container();
    let y = 0;
    for (const ln of lines) {
      if (!ln.trim()) { y += Math.round(TEXT.pitch / 2); continue; }
      // texto corrido (espaçamento natural da fonte, quebra de linha em 382 px), 17 px por linha
      const t = makeText(ln, { font: "font1", color: CLASSIC.text, wrap: TEXT.w });
      (t.style as { lineHeight?: number }).lineHeight = TEXT.pitch;
      t.position.set(TEXT.x, TEXT.y + y);
      list.addChild(t);
      y += Math.max(1, Math.round(t.height / TEXT.pitch)) * TEXT.pitch;
    }
    list.mask = clip;
    max = Math.max(0, y - TEXT.h);
    b.addChild(clip, list);
    // barra de rolagem: estrelas nas pontas, trilho e cursor dourado (a mesma arte do controle de volume, ui/classicslider.ts)
    const B = SLIDER.btn, bx = 417, top = TEXT.y + 4, trackH = TEXT.h - 2 * B + 8;
    const track = new Graphics().rect(bx + B / 2 - 2, top + B, 4, trackH).fill(kit.ok ? 0x6a2f7a : 0x3a1f48);
    const mk = (n: number, hot: number, py: number, d: number): Sprite | Graphics => {
      const s = kit.ok ? new Sprite(kit.scr[n]) : new Graphics().rect(0, 0, B, B).fill(0x5a2f6a).stroke({ color: 0xc8a040, width: 1 });
      s.position.set(bx, py); s.eventMode = "static"; s.cursor = "pointer";
      s.on("pointerdown", (e: FederatedPointerEvent) => { e.stopPropagation(); by(d * TEXT.pitch); });
      if (kit.ok) { s.on("pointerover", () => { (s as Sprite).texture = kit.scr[hot]!; }); s.on("pointerout", () => { (s as Sprite).texture = kit.scr[n]!; }); }
      return s;
    };
    const thumb = kit.ok ? new Sprite(kit.scr[SLIDER.thumb]) : new Graphics().rect(0, 0, 12, B).fill(0xd8a24a);
    thumb.eventMode = "static"; thumb.cursor = "pointer";
    const thumbRange = trackH - (thumb.height || B);
    const place = (): void => { thumb.position.set(bx + (B - (thumb.width || B)) / 2, top + B + (max ? Math.round(scroll / max * thumbRange) : 0)); thumb.visible = max > 0; };
    relayout = () => { list.y = -scroll; place(); };
    let drag: number | null = null;
    thumb.on("pointerdown", (e: FederatedPointerEvent) => { e.stopPropagation(); drag = b.toLocal(e.global).y - thumb.y; });
    const move = (e: FederatedPointerEvent): void => { if (drag !== null && max) { const t = b.toLocal(e.global).y - drag - (top + B); scroll = Math.max(0, Math.min(max, Math.round(t / thumbRange * max))); relayout(); } };
    const up = (): void => { drag = null; };
    win.root.eventMode = "static"; win.root.on("globalpointermove", move); win.root.on("pointerup", up); win.root.on("pointerupoutside", up);
    // roda do mouse sobre a janela
    win.root.on("wheel", (e: { deltaY: number }) => by(Math.sign(e.deltaY) * TEXT.pitch * 3));
    const hit = new Graphics().rect(0, 0, W, H).fill({ color: 0, alpha: 0.001 });
    hit.hitArea = new Rectangle(0, 0, W, H); hit.eventMode = "static"; hit.on("wheel", (e: { deltaY: number }) => by(Math.sign(e.deltaY) * TEXT.pitch * 3));
    b.addChildAt(hit, 0);
    b.addChild(track, mk(SLIDER.left, SLIDER.leftHot, top, -1), mk(SLIDER.right, SLIDER.rightHot, top + B + trackH, 1), thumb);
    relayout();
    const ok = col.add(classicMenuItem("Ok", () => win.close(), { width: 97, height: 24, edge: 2, textY: 2, pressRelief: true }));
    ok.position.set(Math.round((W - 97) / 2), H - 56);
    b.addChild(col.view);
  });
  return win;
}
