import { Container, Sprite, Texture } from "pixi.js";
import { SPELL_GRID, SPELL_GRID_IDS, type SpellInfo } from "../mission/hud";

/**
 * Livro de magias do herói em 12×2 células (spellbook.bmp + spellback.bmp), usado pela loja (a mesa de 5 lugares troca pelo livro,
 * refs/original/shop_mage_book.png) e pelo que mais precisar do livro fora da missão. A moldura e as magias vêm do bitmap do original;
 * as magias que o herói NÃO conhece ficam cobertas por `spellback` (36×36) em (5 + 38·col + 1, 5 + 38·lin + 1); as conhecidas ficam à
 * mostra. A dica de cada célula é a mesma da missão (`spellHintLines`: título, descrição de texts/spells.json, custo, dano, duração, alcance).
 * `mission/hud.ts` ainda tem a própria cópia privada (`spellLines`) até a frente MISSÃO migrar para este módulo.
 */
export const SPELLBOOK_W = 480, SPELLBOOK_H = 85;
const CELL = 38, PAD = 5, CELL_W = 37;

/** Dica da magia da célula `i` (medida em m10_mage_hover_* e shop_mage_book_hover_*): "Nome (tipo)", descrição, "Mana cost", "Damage",
 *  "Duration", "Range" e os efeitos ("Absorption: 5"). `texts` = linhas de data/texts/spells.json (mesma ordem da grade, "#" = quebra). */
export function spellHintLines(s: SpellInfo, i: number, texts: string[]): string[] {
  const [title, ...desc] = (texts[i] ?? s.name).split("#");
  const L = [title!, ...desc];
  if (s.mana) L.push(`Mana cost: ${s.mana}`);
  if (s.max && s.kind !== "shield") L.push(`Damage: ${s.min ?? 0}-${s.max}`);
  // duração só nas magias com efeito (a "duração" da cura não aparece no original: m10m_hover_heal)
  if (s.duration && (s.effects?.length || s.kind === "shield")) L.push(`Duration: ${(Math.round(s.duration * 10) / 10).toFixed(1)}`);
  if (s.range && s.target !== "self") L.push(`Range: ${s.range}`);
  const k = (s.power ?? 0) / 30 + 1;   // o original mostra a magnitude do efeito sem a escala do poder (Shield: 5 com poder 21)
  for (const e of s.effects ?? []) {
    const n: Record<string, string> = { absorption: "Absorption", defense: "Defense", attack: "Attack", speed: "Speed", sight: "Sight" };
    if (n[e.kind]) L.push(`${n[e.kind]}: ${Math.round(e.amount / k * 10) / 10}`);
  }
  return L;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

export class SpellGrid extends Container {
  private hints: { x: number; y: number; lines: string[] }[] = [];

  /** `book` = spellbook.png (480×85), `back` = spellback.png (36×36), `texts` = linhas de spells.json. */
  constructor(book: Texture, back: Texture, spells: SpellInfo[], texts: string[]) {
    super();
    this.eventMode = "none";
    this.addChild(new Sprite(book));
    SPELL_GRID.forEach((name, i) => {
      const x = PAD + (i % 12) * CELL, y = PAD + Math.floor(i / 12) * CELL;
      const gid = String(SPELL_GRID_IDS[i]);
      const s = spells.find(sp => sp.id === gid || norm(sp.name) === norm(name));
      if (!s) { const b = new Sprite(back); b.position.set(x + 1, y + 1); this.addChild(b); return; }
      this.hints.push({ x, y, lines: spellHintLines(s, i, texts) });
    });
  }

  /** Linhas da dica da magia conhecida sob o ponto (coordenadas locais do livro), ou []. */
  hintAt(x: number, y: number): string[] {
    const c = this.hints.find(h => x >= h.x && x < h.x + CELL_W && y >= h.y && y < h.y + CELL_W);
    return c ? c.lines : [];
  }
}
