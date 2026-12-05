import { Container, Graphics, Ticker } from "pixi.js";
import { makeText, pixelAdvance } from "./text";
import { ART_H, frameRect } from "./frame640";
import { SCREEN_W } from "../core/scene";

/**
 * Etiqueta pequena junto do cursor das telas 640×480 (cidade, loja): caixa de moldura dourada com fundo verde-escuro e texto
 * em font2 maiúsculo (medida em refs/original/town_hover_*.png). Várias linhas empilham na mesma caixa.
 * Uso: `const h = new Hint(frame); h.show(["Shop"], x, y); h.hide();` (coordenadas 640×480).
 */
/** passo entre linhas da etiqueta (load_game_hover_delete: caixa de 2 linhas = 30 px, 16 + 14) */
const PITCH = 14;
/** Atraso da etiqueta do original: some assim que o mouse se mexe e reaparece ~0,5 s depois de parar (medido em sequências de 40 ms:
 *  town_hover_inn, 12 quadros; o realce da região acende no quadro 0, sem atraso). */
export const HINT_DELAY_MS = 500;
/** cor do texto e do filete da etiqueta: a57931 nos pixels cheios do texto do original (town_hover_shop, m10_hover_cmd_*, sem nenhum ae7f33) */
const HINT_GOLD = 0xa57931;
/** ponta de cada canto (4×4 a partir de (cx − 1, cy − 1); 0 = transparente), igual nos 4 cantos das etiquetas do original */
const CORNER: number[][] = [
  [0, 0x6b4129, 0x4a2c18, 0],
  [0x9c6542, 0xce926b, 0x6b4129, 0x422810],
  [0x6b4129, 0x9c6542, 0x4a2810, 0x392410],
  [0x000400, 0x392410, 0x211408, 0],
];

/**
 * Caixa da etiqueta como no original (town_hover_shop, m10_hover_cmd_attack: L, R, T, B = 0, bw − 1, 0, bh − 1): miolo 212c21,
 * as pontas nos 4 cantos e por cima o filete a57931 com a linha 523c18 1 px à direita/abaixo de cada lado — os horizontais de L + 2 a
 * R − 1, os verticais de T + 2 a B − 1 (o resto do canto é da ponta). O desenho vai de (−1, −1) a (bw + 1, bh + 1).
 */
function drawHintBox(g: Graphics, bw: number, bh: number): void {
  const R = bw - 1, B = bh - 1;
  g.rect(1, 1, bw - 1, bh - 1).fill(0x212c21);
  for (const cx of [0, R]) for (const cy of [0, B]) {
    CORNER.forEach((row, dy) => row.forEach((c, dx) => { if (c) g.rect(cx - 1 + dx, cy - 1 + dy, 1, 1).fill(c); }));
  }
  for (const y of [0, B]) g.rect(2, y, R - 2, 1).fill(HINT_GOLD).rect(2, y + 1, R - 2, 1).fill(0x523c18);
  for (const x of [0, R]) g.rect(x, 2, 1, B - 2).fill(HINT_GOLD).rect(x + 1, 2, 1, B - 2).fill(0x523c18);
}

export class Hint extends Container {
  private readonly box = new Graphics();
  private readonly lines: ReturnType<typeof makeText>[] = [];
  private key = "";
  private bw = 0;
  private bh = 0;
  private want = false;     // há texto para mostrar (aparece depois do atraso)
  private idle = 0;         // ms desde o último movimento do ponto de ancoragem
  private ax = NaN;
  private ay = NaN;
  private readonly tick = (t: Ticker): void => {
    if (!this.want || this.visible) return;
    this.idle += t.deltaMS;
    if (this.idle >= HINT_DELAY_MS) this.visible = true;
  };

  constructor(parent: Container) {
    super();
    this.eventMode = "none";
    this.visible = false;
    this.addChild(this.box);
    parent.addChild(this);
    Ticker.shared.add(this.tick);
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    Ticker.shared.remove(this.tick);
    super.destroy(options);
  }

  /** Monta caixa e linhas para `list` (refaz só quando o texto muda) e devolve true se mudou. */
  private build(list: string[]): boolean {
    const key = list.join("\n");
    if (key === this.key) return false;
    this.key = key;
    for (const t of this.lines.splice(0)) t.destroy();
    let w = 0;
    list.forEach((s, i) => {
      const up = s.toUpperCase();
      const t = makeText(up, { font: "font2", color: HINT_GOLD, shadow: true });
      t.position.set(4, 2 + i * PITCH);
      this.addChild(t); this.lines.push(t);
      w = Math.max(w, up ? pixelAdvance("font2", up) ?? Math.ceil(t.width) : 0);
    });
    // moldura de [0, bw−1]: largura do exe (0x45cb59) + 9 — SHOP 24 → 33, ATTACK <A> 59 → 68, STAND GROUND <T> 96 → 105 (town_hover_shop,
    // m10_hover_cmd_*); antes era + 12, a medida incluía as pontas que saem da moldura
    const bw = w + 9, bh = 16 + PITCH * (list.length - 1);   // 1 linha = 16 px (town_hover_shop e load_game_hover_ok)
    this.bw = bw; this.bh = bh;
    drawHintBox(this.box.clear(), bw, bh);
    return true;
  }

  /** `blank` = mantém as linhas vazias (dicas de vários parágrafos, ex.: ícones da criação: título, linha em branco, texto). */
  show(text: string | string[], x: number, y: number, blank = false): void {
    const list = (Array.isArray(text) ? text : [text]).filter(s => blank ? s !== undefined : Boolean(s));
    if (!list.length) { this.hide(); return; }
    const key = list.join("\n");
    const mx = Math.round(x), my = Math.round(y);
    if (mx !== this.ax || my !== this.ay || key !== this.key) { this.ax = mx; this.ay = my; this.idle = 0; this.visible = false; }
    this.want = true;
    this.build(list);
    const w = this.bw, h = this.bh + 1;
    const fx = frameRect().x;   // o original NÃO recolhe a etiqueta para dentro dos 640×480: ela passa para a borda preta (town_hover_trainer, chargen_b_*_hover_fire); só a tela toda limita
    // a moldura começa 1 px à direita do cursor (`x`, `y` = o ponto do mouse) e 18 px acima, como na missão: town_hover_shop 486 → 487,
    // shop_mage_hover_eye 814 → 815, chargen_b_mage_f_hover_water 449 → 450, m10_hover_cmd_attack 889 → 890
    this.position.set(Math.max(-fx, Math.min(SCREEN_W - fx - w, Math.round(x) + 1)), Math.max(0, Math.min(ART_H - h, Math.round(y) - 18 - PITCH * (this.lines.length - 1))));   // várias linhas crescem para cima
  }

  /**
   * Versão em coordenadas de TELA (1024×768) para a missão: caixa com a ponta esquerda 1 px à direita do cursor e a base 3 px acima
   * dele, crescendo para cima; encosta na borda direita quando não cabe (medido em m10_hover_cmd_*, m10_hover_portrait, m10_hover_stats).
   */
  showScreen(text: string | string[], x: number, y: number): void {
    const list = (Array.isArray(text) ? text : [text]).filter(Boolean);
    if (!list.length) { this.hide(); return; }
    const key = list.join("\n");
    const mx = Math.round(x), my = Math.round(y);
    if (mx !== this.ax || my !== this.ay || key !== this.key) { this.ax = mx; this.ay = my; this.idle = 0; this.visible = false; }
    this.want = true;
    this.build(list);
    const w = this.bw, h = this.bh + 1;
    this.position.set(Math.max(0, Math.min(SCREEN_W - 1 - w, mx + 1)), Math.max(0, Math.min(768 - h, my - 18 - PITCH * (list.length - 1))));
  }

  hide(): void { this.visible = false; this.want = false; this.key = ""; this.idle = 0; this.ax = this.ay = NaN; }
}
