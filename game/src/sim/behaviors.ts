/**
 * Liga os comportamentos automáticos e as magias a uma missão montada (mission/setup.ts `buildMission`).
 * Chamar UMA vez logo depois de `buildMission` e ANTES de aplicar um save (`restoreMission`), nas duas montagens (o snapshot
 * conta com as mesmas magias estáticas):
 *
 *   import { installMissionAi, applyAiSettings, cycleAutocast } from "../sim/behaviors";
 *   installMissionAi(built.world, { spells: data.spells, difficulty: hero.difficulty, heroSpellIds: hero.spells?.map(Number),
 *                                   settings: game.state.settings });
 *
 * O que faz: instala a tabela de magias; dá aos monstros/NPCs as magias conhecidas (template `spells`, poder = habilidade
 * mágica do template) e as magias de chance ("Spell N/Probability N", poder = "Spell Power"); remonta as magias do herói pelo id
 * (todas as 29 passam a funcionar); define a classe de IA (corpo a corpo / à distância / conjurador), Withdraw/Wimpy dos
 * templates (absolutos; fácil → Wimpy/2 [exe 0x561e93]) e, para o jogador humano, Retreat Mode/Formation/AutoCasting das opções.
 */
import { buildSpell, type SpellDef, type SpellTable } from "./spells";
import { skillFromExp } from "./stats";
import type { AiClass, Unit, World } from "./world";

export interface AiSettingsLike {
  formationMode?: "off" | "auto" | "on" | string;
  retreatMode?: "never" | "low" | "medium" | string;
  /** AutoCasting (bits do original); tem prioridade sobre as quatro opções abaixo */
  autocast?: number;
  /** Game Options: "AutoCast for units" Own/Allies/Neutral e "AutoCast mode" Minimum/Average/Maximum (ui/gameoptions.ts) */
  autoCastOwn?: boolean;
  autoCastAllies?: boolean;
  autoCastNeutral?: boolean;
  autoCastMode?: "min" | "avg" | "max" | string;
}

/**
 * Opções de AutoCast → byte AutoCasting do jogador [mensagem 0x46 sub 3, servidor 0x4f6902 → jogador+0x34+0x20]. Medido no original rodando
 * (BUG-MAGO, 19/10, scratch/magic/e14.py; clicando em Game Options e lendo o byte): Own = 1, Allies = 2, Neutral = 4; Minimum = 8,
 * Average = 0x18, Maximum = 0x38. Padrão do New Game = 0x19 (Average, só Own); CTRL+U cicla 0x19 → 0x39 → 0x09 → 0x19.
 */
export function autocastBits(s: AiSettingsLike): number {
  const mode = s.autoCastMode === "min" ? 8 : s.autoCastMode === "max" ? 0x38 : 0x18;
  return mode | (s.autoCastOwn !== false ? 1 : 0) | (s.autoCastAllies === true ? 2 : 0) | (s.autoCastNeutral === true ? 4 : 0);
}

export interface MissionAiOptions {
  spells?: SpellTable;
  /** dificuldade do herói ("easy" divide o Wimpy dos monstros por 2) */
  difficulty?: string;
  /** magias conhecidas pelo herói (HeroState.spells): a barra antiga só montava algumas */
  heroSpellIds?: number[];
  settings?: AiSettingsLike;
  /** jogador humano (padrão: o do herói) */
  humanPlayer?: number;
  /** invocação (Summon): como criar a criatura (a cena tem templates/animações) */
  summonFactory?: World["summonFactory"];
}

const FORMATION: Record<string, number> = { off: 0, auto: 1, on: 2 };
const RETREAT: Record<string, number> = { never: 0, low: 1, medium: 2 };
/** Retreat Mode → % da vida [exe 0x4f67d5]: nunca 0, vida baixa 10, vida média 30. */
const RETREAT_PCT = [0, 10, 30];

/** Poder das magias de uma unidade que não é herói [exe 0x519483, o mesmo do herói]: clamp(habilidade da escola (+0xa8 + 2·esfera) +
 *  Mind (+0x88) − 30, 0, 255) — Mind < 30 também desconta. Druida da 110 (100 + 58 − 30 = 128 → Blizzard 52..158, medido). */
function npcPower(u: Unit, school: string): number {
  const sk = u.stats.magicSkills?.[school] ?? 0;
  return Math.min(255, Math.max(0, sk + (u.stats.mind ?? 30) - 30));
}

/** Poder do herói: habilidade da escola + Mind − 30 (mín. 0) [UA] (o mesmo de mission/setup.ts). */
function heroPower(u: Unit, school: string): number {
  const sx = u.heroInfo?.skillExp ?? {};
  return Math.max(0, skillFromExp(sx[school] ?? 0) + (u.stats.mind ?? 0) - 30);
}

function aiClassOf(u: Unit): AiClass {
  if (u.spells.length) return 2;
  if (Math.max(u.stats.range, u.weaponSpell?.range ?? 0) > 1 && !u.flying) return 1;
  return 0;
}

export function installMissionAi(world: World, opts: MissionAiOptions = {}): void {
  const table = opts.spells ?? world.spellTable;
  world.spellTable = table;
  if (opts.summonFactory) world.summonFactory = opts.summonFactory;
  const hero = world.units.find(u => u.isHero);
  world.humanPlayer = opts.humanPlayer ?? hero?.player ?? 1;
  for (const u of world.units) {
    if (u.isHero) {
      const ids = new Set<number>(u.spells.map(s => Number(s.id)));
      for (const id of opts.heroSpellIds ?? []) if (id > 0 && id <= 29) ids.add(id);
      if (table) {
        u.spells = [...ids].sort((a, b) => a - b).map(id => {
          const j = table[String(id)];
          return buildSpell(id, j, heroPower(u, String(j?.school ?? "").toLowerCase()));
        });
      }
    } else if (table) {
      const ids = u.stats.spellIds ?? [];
      if (ids.length) {
        u.spells = ids.map(id => { const j = table[String(id)]; return buildSpell(id, j, npcPower(u, String(j?.school ?? "").toLowerCase())); });
      }
      const procs = u.stats.procSpells ?? [];
      u.procSpells = procs.map(([id, chance]) => ({ spell: buildSpell(id, table[String(id)], u.stats.procPower ?? 0, { free: true }), chance }));
    }
    u.aiClass = aiClassOf(u);
    if (u.player !== world.humanPlayer) {
      // Withdraw/Wimpy do template = vida absoluta [exe 0x5114f3 → +0x1c4+0x40/+0x44]; fácil → Wimpy/2 [exe 0x561e93]
      u.withdrawHp = u.stats.withdraw ?? 0;
      u.wimpyHp = opts.difficulty === "easy" ? Math.floor((u.stats.wimpy ?? 0) / 2) : u.stats.wimpy ?? 0;
    }
  }
  // o livro mudou (bit 4 de +0x4c, conjurador): os registros, que o passo não reescreve (F2 etapa 2)
  for (const u of world.units) world.syncCombat(u);
  applyAiSettings(world, opts.settings ?? {}, world.humanPlayer);
}

/**
 * Opções do jogo → IA do jogador humano (chamar também quando o jogador muda as opções no meio da missão):
 * Formation Mode (off/auto/on), Retreat Mode (never/low/medium) [exe 0x4f67d5: fuga com vida ≤ p% para todos; recuo de inimigos a
 * ≤ 2 células com vida ≤ 2p% (à distância) ou 3p% (conjuradores); corpo a corpo não recua], AutoCasting (bits).
 */
export function applyAiSettings(world: World, s: AiSettingsLike, player = world.humanPlayer): void {
  const pa = world.playerAi[player];
  if (!pa) return;
  // Formation Mode: o valor do cliente (0x41f040: 0 Off, 1 Auto, 2 On) pelo pacote 0x46 sub 2 → o byte do `PlayerRec` (0x5737ba)
  if (s.formationMode !== undefined) world.setFormation(player, FORMATION[s.formationMode] ?? 1, true);
  if (s.retreatMode !== undefined) pa.retreat = RETREAT[s.retreatMode] ?? 0;
  if (s.autocast !== undefined) pa.autocast = s.autocast;
  else if (s.autoCastOwn !== undefined || s.autoCastAllies !== undefined || s.autoCastNeutral !== undefined || s.autoCastMode !== undefined) pa.autocast = autocastBits(s);
  const p = RETREAT_PCT[pa.retreat] ?? 0;
  for (const u of world.units) {
    if (u.player !== player) continue;
    u.wimpyHp = Math.floor(u.maxHp * p / 100);
    u.withdrawHp = Math.floor(u.maxHp * (u.aiClass === 2 ? 3 * p : u.aiClass === 1 ? 2 * p : 0) / 100);
  }
}

/** CTRL+U: cicla o nível do AutoCasting 1 → 2 → 3 → 1 (bits 8 → 0x18 → 0x38) [exe 0x41a54a]. Devolve o nível (1..3). */
export function cycleAutocast(world: World, player = world.humanPlayer): number {
  const pa = world.playerAi[player];
  if (!pa) return 0;
  const lvl = pa.autocast & 0x38;
  const next = lvl === 8 ? 0x18 : lvl === 0x18 ? 0x38 : 8;
  pa.autocast = (pa.autocast & 7) | next;
  return autocastLevel(world, player);
}

/** Desliga/liga o AutoCasting (sem mexer nos bits de alvo). */
export function setAutocastLevel(world: World, level: 0 | 1 | 2 | 3, player = world.humanPlayer): void {
  const pa = world.playerAi[player];
  if (!pa) return;
  pa.autocast = (pa.autocast & 7) | [0, 8, 0x18, 0x38][level]!;
}

export function autocastLevel(world: World, player = world.humanPlayer): number {
  const v = (world.playerAi[player]?.autocast ?? 0) & 0x38;
  return v === 0x38 ? 3 : v === 0x18 ? 2 : v === 8 ? 1 : 0;
}

/**
 * O grupo do herói no começo da missão, como o exe o deixa: Igles/Dina (Server_InnNpcCreate 0x4f312a) e os mercenários
 * (Server_InnNpcTemplate 0x4f36c0) num grupo próprio cada, com AI_NewGroupStandGround 0x570f2b (comando 3). Medido no original (m30 de
 * um save de Kaarg, herói + Igles + arqueira): os três em grupos de 1 com o comando 3, só o herói selecionado, e Igles e a arqueira
 * PARADOS nos 10 s em que o herói anda 5 células. O lado humano já nasce assim no mundo (`exeGroupSync`: grupo novo + 0x570b8b); o
 * `AiMode` "hold" é a vista disso (o "guard" padrão viraria o Guard do script no grupo deles).
 */
export function partyStandGround(world: World, units: Unit[]): void {
  for (const u of units) world.newGroupStandGround(u);
}

/**
 * Põe `units` (mercenários/aliados do jogador) para defender `leader`: o jogador seleciona-os e clica Defend no líder (o original não
 * faz isto sozinho: ver `partyStandGround`) — a ordem do cliente do pacote 0x1b (0x570c84 com alcance 0 → 3, a classe 8 do exe:
 * persegue o líder além do alcance, ataca quem está em volta dele, cura com o livro).
 */
export function attachFollowers(world: World, leader: Unit, units: Unit[], range = 4): void {
  units.forEach((u, i) => {
    u.ai = { type: "defend", unit: leader.id, range };
    u.suspended = false;
    world.command(u, { type: "defend", unit: leader.id, range }, true);
  });
}

/** Magia (do herói ou de quem for) pelo id. */
export function spellOf(u: Unit, id: number | string): SpellDef | undefined { return u.spells.find(s => s.id === String(id)); }
