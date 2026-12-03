import { Container, Graphics } from "pixi.js";

/**
 * Áreas clicáveis do painel do herói (classe 0x5cef00 do allods2.exe: livro, olho e as duas gemas) nas telas em que o nosso desenha o
 * painel mas não usa town/heropanel.ts (taverna, criação etapa B, New Character do Multiplayer). Retângulos do exe (0x4ae232/0x4aebc8,
 * notes/hitareas.md; conferidos na memória por tools/refcap/overlay) relativos ao canto da moldura (480,238 no quadro):
 * livro (0,0,28,36), olho (128,0,160,36), gema esquerda (1,205,33,237), direita (119,205,151,237).
 * O original testa essas áreas em todas essas telas; aqui elas recebem o clique (rótulos para ui/hitdebug.ts) e chamam `on` se houver.
 */
export const HERO_PANEL_AREAS: Record<"book" | "eye" | "prev_hero" | "next_hero", [number, number, number, number]> = {
  book: [0, 0, 28, 36], eye: [128, 0, 160, 36], prev_hero: [1, 205, 33, 237], next_hero: [119, 205, 151, 237],
};

export function addHeroPanelAreas(parent: Container, x0 = 480, y0 = 238,
  on: Partial<Record<keyof typeof HERO_PANEL_AREAS, () => void>> = {}): Container {
  const c = new Container();
  c.label = "hero_panel_areas";
  for (const [id, [l, t, r, b]] of Object.entries(HERO_PANEL_AREAS) as [keyof typeof HERO_PANEL_AREAS, [number, number, number, number]][]) {
    const g = new Graphics().rect(0, 0, r - l, b - t).fill({ color: 0xffffff, alpha: 0.001 });
    g.position.set(x0 + l, y0 + t);
    g.label = id;
    g.eventMode = "static"; g.cursor = "pointer";
    g.on("pointertap", () => on[id]?.());
    c.addChild(g);
  }
  parent.addChild(c);
  return c;
}
