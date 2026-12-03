/**
 * Lista de mensagens do console da missão e linha de entrada (Enter) — a parte de tela de `mission/console.ts`.
 * Original: `0x4021fe(texto, cor, 5000 ms)` acrescenta a mensagem à lista `jogo+0xa28`, que some depois de ~5 s.
 * Medido no original (refs/original/console/*.png, 1024×768): lista no canto superior esquerdo, texto a partir de x=8 com o topo dos
 * glifos em y=11 e passo de 17 px, fonte pequena do jogo sem sombra; mensagens do sistema brancas (255/189/140), chat verde
 * (132,231,82), avisos ("Picked up 1000 gold") cinza-claros (214,211,214). Linha de entrada no canto inferior esquerdo, x=0, topo dos
 * glifos em y=751, branca, sem prompt; o cursor é um traço de 15×2 px na linha de base depois do texto.
 */
import { Container, Graphics } from "pixi.js";
import { makeText, type GameText } from "./text";
import { CONSOLE_MESSAGE_MS } from "../mission/console";
import { ALT_MESSAGE_COLOR } from "../mission/optionkeys";

export type ConsoleKind = "system" | "chat" | "info";
export const CONSOLE_COLORS: Record<ConsoleKind, number> = { system: 0xffffff, chat: 0x84e752, info: 0xd6d3d6 };

export interface ConsoleLogOpts { x?: number; y?: number; lineH?: number; maxLines?: number; inputX?: number; inputY?: number; }

export class ConsoleLog {
  readonly view = new Container();
  /** "Alt. message colors" (Ctrl+C / Game Options): mensagens do sistema em rosa (231,85,123 medido no original) */
  altColors = false;
  private readonly lines: { t: GameText; until: number }[] = [];
  private readonly input: GameText;
  private readonly cursor = new Graphics().rect(0, 0, 15, 2).fill(0xdedfde);
  private readonly o: Required<ConsoleLogOpts>;

  constructor(opts: ConsoleLogOpts = {}) {
    // y/inputY = canto do Text; a fonte font1 tem ~3 px de folga acima do topo dos glifos [est]
    this.o = { x: 8, y: 7, lineH: 17, maxLines: 8, inputX: 0, inputY: 748, ...opts };
    this.view.eventMode = "none";
    this.input = makeText("", { font: "font1", color: 0xffffff, shadow: false });
    this.input.position.set(this.o.inputX, this.o.inputY);
    this.cursor.visible = false;
    this.view.addChild(this.input, this.cursor);
    this.layout();
  }

  /** acrescenta uma mensagem (some depois de `ms`) */
  push(text: string, kind: ConsoleKind = "system", ms = CONSOLE_MESSAGE_MS, now = performance.now()): void {
    const t = makeText(text, { font: "font1", color: kind === "system" && this.altColors ? ALT_MESSAGE_COLOR : CONSOLE_COLORS[kind], shadow: false });
    this.view.addChild(t);
    this.lines.push({ t, until: now + ms });
    while (this.lines.length > this.o.maxLines) this.lines.shift()!.t.destroy();
    this.layout();
  }

  /** BACKSPACE: apaga todas as mensagens ("clear all messages") */
  clear(): void {
    for (const l of this.lines) l.t.destroy();
    this.lines.length = 0;
  }

  /** mensagens visíveis (testes/depuração) */
  get messages(): string[] { return this.lines.map(l => l.t.text); }

  setInput(open: boolean, text: string): void {
    this.input.text = open ? text : "";
    this.cursor.visible = open;
    this.cursor.position.set(this.o.inputX + (text ? this.input.width : 0), this.o.inputY + 13);
  }

  tick(now = performance.now()): void {
    let changed = false;
    while (this.lines.length && this.lines[0]!.until <= now) { this.lines.shift()!.t.destroy(); changed = true; }
    if (changed) this.layout();
  }

  private layout(): void {
    let y = this.o.y;
    for (const l of this.lines) { l.t.position.set(this.o.x, y); y += this.o.lineH; }
  }
}
