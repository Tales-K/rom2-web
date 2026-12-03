import { Container, Graphics, Rectangle, Sprite, TilingSprite, type FederatedPointerEvent } from "pixi.js";
import type { MenuKit } from "./menukit";

/**
 * Controle de volume horizontal das janelas do original (Sound Options; medido em refs/original/town_sound_options.png):
 * botão de estrela 24×24 em cada ponta, trilho roxo entre eles (scrlbars.256, quadro 1 repetido) e o cursor dourado (quadro 4)
 * que se arrasta. Os botões movem 1/16 do curso (ou 1 posição, se o controle tem `steps` posições discretas: Game Speed). Componente ÚNICO para qualquer slider desse estilo.
 */
export const SLIDER = { btn: 24, step: 1 / 16, left: 0, right: 2, leftHot: 3, rightHot: 5, track: 7, thumb: 4 };
/** cursor: o mouse arrasta o quadro 4 por este ponto (px a partir da borda esquerda) */
const THUMB = { grab: 3 };

export class ClassicSlider extends Container {
  private v: number;
  private readonly thumb: Sprite | Graphics;
  private readonly trackW: number;
  private drag = false;
  private over = 0;
  private readonly btns: Array<Sprite | Graphics> = [];

  /** `width` = largura total (botão + trilho + botão); `value` 0..1 */
  constructor(kit: MenuKit, totalW: number, value: number, private readonly onChange: (v: number) => void, private readonly steps = 0) {
    super();
    this.v = steps > 0 ? Math.round(value * steps) / steps : value;
    const B = SLIDER.btn, width = totalW;
    this.trackW = width - 2 * B;
    const S = (n: number) => kit.scr[n];
    const mk = (n: number, x: number, d: number): Sprite | Graphics => {
      const s = kit.ok ? new Sprite(S(n)) : new Graphics().rect(0, 0, B, B).fill(0x5a2f6a).stroke({ color: 0xc8a040, width: 1 });
      s.position.set(x, 0);
      s.label = d < 0 ? "slider_minus" : "slider_plus";   // ui/hitdebug.ts
      this.btns.push(s);
      s.eventMode = "static"; s.cursor = "pointer";
      s.on("pointerdown", (e: FederatedPointerEvent) => { e.stopPropagation(); this.set(this.v + d * (this.steps > 0 ? 1 / this.steps : SLIDER.step), true); });
      if (kit.ok) {   // sob o mouse a estrela fica rosa (quadros 3 e 5)
        const hot = d < 0 ? SLIDER.leftHot : SLIDER.rightHot;
        s.on("pointerover", () => { (s as Sprite).texture = S(hot)!; });
        s.on("pointerout", () => { (s as Sprite).texture = S(n)!; });
      }
      return s;
    };
    if (kit.ok) {
      const track = new TilingSprite({ texture: S(SLIDER.track)!, width: this.trackW, height: B });
      track.position.set(B, 0);
      this.addChild(track);
    } else this.addChild(new Graphics().rect(B, 8, this.trackW, 8).fill(0x3a1f48));
    this.thumb = kit.ok ? new Sprite(S(SLIDER.thumb)) : new Graphics().rect(0, 0, 12, B).fill(0xd8a24a);
    this.addChild(mk(SLIDER.left, 0, -1), mk(SLIDER.right, width - B, 1), this.thumb);
    this.label = "slider";
    this.eventMode = "static";
    // a janela do controle no exe cobre botões + trilho (ex.: (334,250)-(524,274) na tela; memória, tools/refcap/overlay). Antes o hitArea
    // só do trilho podava o teste dos filhos e as estrelas não recebiam clique.
    this.hitArea = new Rectangle(0, 0, width, B);
    this.on("pointerdown", (e: FederatedPointerEvent) => {
      const x = this.toLocal(e.global).x;
      if (x < B || x >= width - B) return;          // estrelas tratam o próprio clique
      this.drag = true; this.fromX(x);
    });
    this.on("globalpointermove", (e: FederatedPointerEvent) => { if (this.drag) this.fromX(this.toLocal(e.global).x); });
    this.on("pointerup", () => { this.drag = false; });
    this.on("pointerupoutside", () => { this.drag = false; });
    this.place();
  }

  // curso do cursor medido no original (sondas de 31/10): curso = trilho − 4 px; o quadro 4 tem 12 px visíveis (o resto é transparente) e
  // segue o mouse com a borda esquerda 3 px antes dele. Volumes do Sound Options: borda esquerda de 24 a 162 (controle de 190 px em x 526;
  // arrastado até x 641 ⇒ borda em 638). Game Speed: de 21 a 161 (níveis 0/4/8 em x 281/351/421, controle em x 260), ver `overlapLeft`.
  private place(): void {
    this.thumb.position.set(SLIDER.btn - this.over + Math.round(this.v * (this.trackW - 4)), 0);
  }

  private fromX(x: number): void {
    this.set((x - THUMB.grab - (SLIDER.btn - this.over)) / (this.trackW - 4), true);
  }

  /** o cursor começa `px` sobre a estrela esquerda (Game Speed: 3) */
  overlapLeft(px: number): this {
    this.over = px;
    this.place();
    return this;
  }

  /** nome das áreas clicáveis (ui/hitdebug.ts): trilho `n`, botões `n_minus` / `n_plus` */
  debugName(n: string): this {
    this.label = n;
    this.btns.forEach((b, i) => { b.label = `${n}_${i === 0 ? "minus" : "plus"}`; });
    return this;
  }

  get value(): number { return this.v; }

  set(v: number, notify = false): void {
    let nv = Math.max(0, Math.min(1, v));
    if (this.steps > 0) nv = Math.round(nv * this.steps) / this.steps;   // controle de posições discretas (Game Speed: 9 níveis)
    const ch = nv !== this.v;
    this.v = nv;
    this.place();
    if (notify && ch) this.onChange(nv);
  }
}
