import type { Game } from "../core/game";
import type { HeroState } from "../core/state";
import type { HeroSheet } from "../ui/herosheet";
import type { Texts } from "./common";
import type { SpellInfo } from "../mission/hud";

/**
 * Dados do herói fora da missão (loja): ficha completa (`ui/herosheet.ts`, o mesmo painel do HUD da missão) e lista de magias conhecidas
 * (livro de `ui/spellgrid.ts`). Usa as MESMAS funções da missão (mission/setup.ts: heroStats/heroSpells), carregadas sob demanda.
 */
interface Loaded {
  setup: typeof import("../mission/setup");
  data: import("../mission/setup").MissionData;
}

async function loadData(game: Game): Promise<Loaded> {
  const [setup, items, spells, classes] = await Promise.all([
    import("../mission/setup"),
    game.data.tryJson<Record<string, unknown>>("data/items.json"),
    game.data.tryJson<Record<string, unknown>>("data/spells.json"),
    game.data.tryJson<unknown>("data/classes.json"),
  ]);
  return { setup, data: { items, spells, classes } as unknown as import("../mission/setup").MissionData };
}

/** Magias conhecidas do herói (mago novo: as iniciais da classe, Heal e Shield); guerreiro: nenhuma. */
export async function loadHeroSpells(game: Game, hero: HeroState): Promise<SpellInfo[]> {
  const { setup, data } = await loadData(game);
  return setup.heroSpells(hero, data).spells as unknown as SpellInfo[];
}

/** Ficha do herói na cidade (vida e mana cheias); rótulos de main.txt (15..46), tudo em maiúsculas pelo desenho. */
export async function loadHeroSheet(game: Game, hero: HeroState, texts: Texts): Promise<HeroSheet> {
  const { setup, data } = await loadData(game);
  const st = setup.heroStats(hero, data);
  const mage = hero.heroClass === "mage";
  const L = (i: number, fb: string) => texts.label(i, fb);
  const sx = setup.heroSkillExp(hero, data);
  const { skillFromExp } = await import("../sim/stats");
  const keys = mage ? ["fire", "water", "air", "earth", "astral"] : ["blade", "axe", "bludgeon", "pike", "shooting"];
  const { itemDefOf } = await import("../sim/itemkey");
  const weightOf = (id: string | undefined) => (id ? Number(itemDefOf(data.items as Record<string, { weight?: number }> | undefined, id)?.weight) || 0 : 0);
  const w = Object.values(hero.equipment ?? {}).reduce((a, id) => a + weightOf(id), 0)
    + (hero.inventory ?? []).reduce((a, e) => a + weightOf(e.id) * Math.max(1, e.count ?? 1), 0);
  return {
    name: hero.name,
    labels: {
      attrs: [L(15, "Body"), L(16, "Agility"), L(17, "Mind"), L(18, "Spirit")], health: L(19, "Health"), mana: L(20, "Mana"), dmg: L(23, "Dmg"), absorb: L(24, "Absorb"),
      attack: L(25, "Attack"), defense: L(26, "Defense"), skills: L(27, "Skills"), resistance: L(28, "Resistance"),
      skillNames: (mage ? [36, 37, 38, 39, 40] : [30, 31, 32, 33, 34]).map(i => L(i, "")), resistNames: [41, 42, 43, 44, 45].map(i => L(i, "")),
      weight: L(35, "Weight"), xp: L(46, "XP"), sight: L(21, "Sight"), speed: L(22, "Speed"),
    },
    attrs: [hero.stats.body, hero.stats.agility, hero.stats.mind, hero.stats.spirit],
    health: [st.health, st.health], mana: [st.mana, st.mana],
    damage: [st.damage.min, st.damage.max], absorb: st.absorption, attack: st.attack, defense: st.defense,
    skills: keys.map(k => skillFromExp(sx[k] ?? 0)),
    resists: [st.resist.fire, st.resist.water, st.resist.air, st.resist.earth, st.resist.astral],
    hideAttack: mage,
    weight: w / 10, xp: Object.values(sx).reduce((a, b) => a + b, 0), sight: st.sight, speed: Math.round(st.speed * 16),
  };
}
