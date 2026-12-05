import { Container, Sprite, Texture, type FederatedPointerEvent } from "pixi.js";
import type { Game } from "../core/game";
import type { RectUnion } from "../ui/hitmap";
import { drawHeroSheet, sheetHintIndex } from "../ui/herosheet";
import { SpellGrid } from "../ui/spellgrid";
import { spr, type Texts } from "./common";
import { loadHeroSheet, loadHeroSpells } from "./herosheet";
import { playSound } from "../core/sounds";

/**
 * Painel do herói das telas 640×480 de cidade (loja): moldura oval com a boneca ↔ ficha de atributos (botão "olho", Tab) e o livro de
 * magias (botão "livro", Q/B) que cobre a mesa. Medido em refs/original/shop_mage_* (19/10, herói mago Gildarius):
 *   - livro em (480,242) fechado / aberto em (480,238); olho em (608,242) com a imagem (humanmode) e "?" (textmode) com a ficha;
 *     os botões NÃO mudam ao passar o mouse nem ao apertar: só a imagem do estado e a etiqueta (main.txt 8/9 e 12/13); o clique age ao SOLTAR.
 *   - ficha = o painel de texto do HUD da missão (textbackl/textbackr + `drawHeroSheet`), no lugar da moldura oval e da boneca;
 *   - livro aberto = spellbook.bmp na altura da mesa (as magias que o herói não conhece cobertas por spellback); só o herói mago tem magias.
 * A etiqueta do mouse sobre a ficha usa os mesmos textos 155..180 da missão (`sheetHintIndex`).
 */
export interface HeroPanelOpts {
  game: Game;
  texts: Texts;
  /** humanbackl/r, textbackl/r, bookclosed, bookopened, humanmode, textmode, spellbook, spellback (assets/ui/hud/) */
  tex: Record<string, Texture>;
  hero: () => import("../core/state").HeroState;
  /** canto da moldura (x = 464, y = 238) e posição do livro de magias (0, 305) no quadro 640×480 */
  panel: { x: number; y: number };
  book: { x: number; y: number };
  /** áreas de acerto dos botões (retângulos do exe: livro 28×36 em (480,238), olho até a borda direita), em coordenadas do quadro */
  areas: { book: RectUnion; eye: RectUnion };
  /** falso = ignora cliques/teclas (janela de dica ou menu abertos) */
  enabled: () => boolean;
  /** o estado mudou (para o dono refazer etiqueta e mesa) */
  onChange: () => void;
}

export class HeroPanel {
  /** moldura oval (humanback); a boneca entra logo acima, por `addChildAt(doll, buttons)` */
  readonly picture = new Container();
  /** painel de texto com a ficha */
  readonly stats = new Container();
  /** livro de magias (sobre a mesa) */
  readonly book = new Container();
  /** botões livro e olho (acima da boneca) */
  readonly buttons = new Container();
  private readonly sheet = new Container();
  private grid?: SpellGrid;
  private bookBtn!: Sprite;
  private eyeBtn!: Sprite;
  private ticket = 0;
  statsMode = false;
  bookOpen = false;

  constructor(private readonly o: HeroPanelOpts) {
    const { tex, panel } = o;
    this.picture.addChild(spr(tex.humanbackl, panel.x, panel.y), spr(tex.humanbackr, panel.x + 16, panel.y));
    this.stats.addChild(spr(tex.textbackl, panel.x, panel.y), spr(tex.textbackr, panel.x + 16, panel.y), this.sheet);
    this.stats.visible = false;
    this.book.visible = false;
    this.bookBtn = this.button(tex.bookclosed, panel.x + 16, panel.y + 4, o.areas.book, "book", () => this.toggleBook());
    this.eyeBtn = this.button(tex.humanmode, panel.x + 144, panel.y + 4, o.areas.eye, "eye", () => this.toggleStats());
    this.buttons.addChild(this.bookBtn, this.eyeBtn);
  }

  private button(t: Texture, x: number, y: number, area: RectUnion, label: string, tap: () => void): Sprite {
    const s = spr(t, x, y);
    s.label = label;
    // o Pixi testa `hitArea` em coordenadas locais do sprite, que muda de posição (livro aberto sobe 4 px): usa a área do exe em coordenadas do quadro
    s.hitArea = { contains: (lx: number, ly: number) => area.contains(lx + s.x, ly + s.y) };
    s.eventMode = "static";
    s.on("pointertap", (e: FederatedPointerEvent) => { if (e.button === 0 && this.o.enabled()) tap(); });
    return s;
  }

  /** Q / B abrem e fecham o livro; Tab alterna imagem e ficha. Devolve true se tratou a tecla. */
  key(e: KeyboardEvent): boolean {
    if (!this.o.enabled()) return false;
    const k = e.key.toLowerCase();
    if (k === "q" || k === "b") { this.toggleBook(); return true; }
    if (e.key === "Tab") { e.preventDefault(); this.toggleStats(); return true; }
    return false;
  }

  toggleBook(open = !this.bookOpen): void {
    if (open === this.bookOpen) return;
    this.bookOpen = open;
    playSound(this.o.game.audio, "book");
    this.bookBtn.texture = open ? this.o.tex.bookopened : this.o.tex.bookclosed;
    this.bookBtn.y = this.o.panel.y + (open ? 0 : 4);
    this.book.visible = open;
    if (open) void this.loadBook();
    this.o.onChange();
  }

  toggleStats(on = !this.statsMode): void {
    if (on === this.statsMode) return;
    this.statsMode = on;
    playSound(this.o.game.audio, "click");   // o olho (clique ou Tab): click00, prio 0xdc (0x4aea40) [medido: refs/audio/shop_panel.json]
    this.eyeBtn.texture = on ? this.o.tex.textmode : this.o.tex.humanmode;
    this.picture.visible = !on;
    this.stats.visible = on;
    if (on) void this.refresh();
    this.o.onChange();
  }

  /** Refaz a ficha (equipamento/peso mudou) e o livro (magias novas). */
  async refresh(): Promise<void> {
    const t = ++this.ticket;
    if (this.statsMode) {
      const sheet = await loadHeroSheet(this.o.game, this.o.hero(), this.o.texts);
      if (t === this.ticket && this.statsMode) drawHeroSheet(this.sheet, sheet, this.o.panel.x + 4, this.o.panel.y);
    }
    if (this.bookOpen) await this.loadBook();
  }

  private async loadBook(): Promise<void> {
    const [spells, texts] = await Promise.all([loadHeroSpells(this.o.game, this.o.hero()), this.o.game.data.tryJson<{ lines: string[] }>("data/texts/spells.json")]);
    if (!this.bookOpen) return;
    this.grid?.destroy({ children: true });
    this.grid = new SpellGrid(this.o.tex.spellbook, this.o.tex.spellback, spells, texts?.lines ?? []);
    this.grid.position.set(this.o.book.x, this.o.book.y);
    this.book.addChild(this.grid);
  }

  /** Etiqueta do ponto (x, y) do quadro 640×480: botões, magia sob o mouse (livro aberto) ou linha da ficha; `blank` = mantém as linhas vazias. */
  hintAt(x: number, y: number): { lines: string[]; blank: boolean } | undefined {
    const { panel, book, texts } = this.o;
    const tx = (i: number) => (texts.ui[i] ?? "").replace(/~~/g, "~").split("#");
    if (this.o.areas.book.contains(x, y)) return { lines: tx(this.bookOpen ? 9 : 8), blank: false };
    if (this.o.areas.eye.contains(x, y)) return { lines: tx(this.statsMode ? 12 : 13), blank: false };
    if (this.bookOpen && this.grid) {
      const l = this.grid.hintAt(x - book.x, y - book.y);
      if (l.length) return { lines: l, blank: false };
    }
    if (this.statsMode) {
      const i = sheetHintIndex(x - (panel.x + 16), y - (panel.y + 45), this.o.hero().heroClass === "mage");
      if (i !== undefined && texts.ui[i]) return { lines: tx(i), blank: true };
    }
    return undefined;
  }

  /** Ponto dentro do painel (moldura/ficha) do herói. */
  contains(x: number, y: number): boolean { return x >= this.o.panel.x && y >= this.o.panel.y; }

  destroy(): void { this.ticket++; }
}
