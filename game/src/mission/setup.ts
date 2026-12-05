/**
 * Carrega os dados de uma missão e monta o `World` + `ScriptRuntime`.
 * Fontes (todas opcionais exceto o mapa): docs/DATA.md. Ordem de preferência para cada informação:
 *   ids/grupos de script: maps/<n>.json units[] (MAPAS-RE) > scripts/<n>.json units[] > assets/ui/hud/missions/<n>.json (pipeline MISSÃO)
 *   diplomacia: maps players[].diplomacy > missions/<n>.json (bloco 5) > padrão
 *   atributos: map-unit-templates + unit-templates > unit-stats > tabela provisória (sim/stats.ts)
 */
import { exeDataFromTables, type ItemTablesJson } from "../sim/exe/itemdata";
import { parseScript, ScriptRuntime, type Script } from "../script";
import type { Game } from "../core/game";
import type { HeroState } from "../core/state";
import { Grid, type MapLike, type TerrainTable } from "../sim/grid";
import { heroDerived, heroStartSkillExp, skillFromExp, statsFor, type HeroAttrs, type HeroItem, type StatsTable, type TemplateJson } from "../sim/stats";
import { TICKS_PER_SEC, weaponWaitTicks, type UnitStats } from "../sim/types";
import { World, type SpellDef, type Unit, type WorldStructLoad } from "../sim/world";
import { almStructRecs, type AlmStructInput } from "../sim/exe/structs";
import { buildSpell, type BuffKind, type SpellJsonLike, type SpellTable } from "../sim/spells";
import { ANIM_BASE, timingFor, type AnimTable } from "./animTiming";
import { MissionHost, type HostCallbacks } from "./host";
import { applyAlmHealth, applyCompanionCarry, applyCreatedRec, companionCarryOf, createHeroUnit, createMapUnit, heroItem, recStats } from "./unitcreate";
import type { CompanionCarry } from "../campaign/types";
import { NO_EXE_DATA, type ItemRec, type UnitRec, type WorldRec } from "../sim/exe/types";
import { itemById, itemDelete, weaponByName } from "../sim/exe/items";
import { baseItemId, enchantOf, itemDefOf, itemFromKey } from "../sim/itemkey";
import { EFFECT_NAMES, SPELL_NAMES } from "../sim/exe/effects";
import { packDelete } from "../sim/exe/sack";

export interface MissionMeta {
  diplomacy: number[][];
  units: { id: number; npc: number }[];
}

export interface ItemDef extends HeroItem {
  id?: number; name?: string; kind?: string; usableBy?: string[]; price?: number; weight?: number; effectsText?: string;
  mods?: Record<string, number>; [k: string]: unknown;
}
export interface SpellJson {
  id?: number; name?: string; school?: string; manaCost?: number; damage?: { min: number; max: number }; range?: number;
  defensive?: boolean; description?: string; [k: string]: unknown;
}
interface ClassJson {
  label?: string; mage?: boolean; female?: boolean; attributes: HeroAttrs; skills?: Record<string, number>; startSpells?: number[];
  weaponSpell?: number | null; startItems?: { id: number; name: string; mods?: Record<string, number> }[];
}
export interface ClassesJson { classes: Record<string, ClassJson>; }

export interface MapUnitJson {
  x: number; y: number; kind: number; player: number; id?: number; group?: number | null; direction?: number; serverId?: number;
  bag?: number; quest?: { noXp?: boolean }; [k: string]: unknown;
}
export interface MapJson extends MapLike {
  name: string;
  units: MapUnitJson[];
  players: { id: number; name: string; diplomacy?: number[]; [k: string]: unknown }[];
  bags?: { unit: number; x: number; y: number; money: number; items: { item: number; wielded?: number; magic?: number }[] }[];
  signposts?: { structure: number; enabled: boolean; actionIndex: number; action?: number }[];
  music?: { x: number; y: number; radius: number; themes: number[] }[];
  musicDefault?: number[];
  heroEntry?: { x: number; y: number }[];
  groups?: { id: number; units: number[] }[];
  /** bloco 9 do .alm: armadilhas/magias de item; `p1` = magia, `p2` = poder, `entries` = pontos (x, 0x2376 << 16 | y) */
  effects?: { x: number; y: number; mode?: number; target?: number; p1: number; p2: number; entries?: [number, number][] }[];
}

export interface MissionData {
  id: number;
  map: MapJson;
  objects: Record<string, { name: string; w: number; h: number }>;
  /** `db` = as 6 colunas da linha de Buildings de data.bin (tools/export_structures.py; a carga 0x561422 as lê) */
  structures: Record<string, { name: string; w: number; h: number; tw: number; th: number; db?: number[]; usable?: number }>;
  unitsStatic: Record<string, { name: string; w: number; h: number; cx: number; cy: number }>;
  anim: AnimTable;
  terrain?: TerrainTable;
  meta?: MissionMeta;
  script?: Script;
  stats?: StatsTable;
  templates?: StatsTable;
  mapTemplates?: { serverId: number; level: number; kind: number }[];
  items?: Record<string, ItemDef>;
  spells?: Record<string, SpellJson>;
  classes?: ClassesJson;
  texts?: { sections: Record<string, { tags: Record<string, unknown>; text: string }[]> };
  terrainNames: string[];
  /** categoria de som de ambiente por id de objeto (data/object-sound.json; tools/export_object_sound.py) */
  objectSound?: Record<string, number>;
  /** as tabelas de itens do exe (data/item-tables.json; tools/data/item_tables.py): a imagem que exe/items.ts e exe/shop.ts leem */
  itemTables?: ItemTablesJson;
}

/** `game` só precisa de `data.getJson/tryJson` (o teste headless passa um leitor de arquivos, sem Pixi). */
export async function loadMissionData(game: { data: Pick<Game["data"], "getJson" | "tryJson"> }, id: number): Promise<MissionData> {
  const d = game.data;
  const [map, objects, structures, unitsStatic, anim, terrain, meta, stats, templates, mapTemplates, items, spells, classes, texts, index, objectSound, itemTables] = await Promise.all([
    d.getJson<MapJson>(`data/maps/${id}.json`),
    d.tryJson<MissionData["objects"]>("data/objects.json"),
    d.tryJson<MissionData["structures"]>("data/structures.json"),
    d.tryJson<MissionData["unitsStatic"]>("data/units.json"),
    d.tryJson<AnimTable>(`${ANIM_BASE}units.json`),
    d.tryJson<TerrainTable>("assets/ui/hud/terrain.json"),
    d.tryJson<MissionMeta>(`assets/ui/hud/missions/${id}.json`),
    d.tryJson<StatsTable>("data/unit-stats.json"),
    d.tryJson<StatsTable>("data/unit-templates.json"),
    d.tryJson<Record<string, { serverId: number; level: number; kind: number }[]>>("data/map-unit-templates.json"),
    d.tryJson<Record<string, ItemDef>>("data/items.json"),
    d.tryJson<Record<string, SpellJson>>("data/spells.json"),
    d.tryJson<ClassesJson>("data/classes.json"),
    d.tryJson<MissionData["texts"]>(`data/texts/mission${id}.json`),
    d.tryJson<{ terrain: string[] }>("data/index.json"),
    d.tryJson<Record<string, number>>("data/object-sound.json"),
    d.tryJson<ItemTablesJson>("data/item-tables.json"),
  ]);
  // estruturas 16777249 (0x1000021, missões 42 e 52): bit alto 0x1000000 + tipo 33 (Vertical Wooden Bridge); o tipo é o que vale (docs/GAPS.md)
  for (const st of map.structures) if (st.kind > 0xffff) st.kind &= 0xffff;
  let script: Script | undefined;
  const raw = (await d.tryJson<unknown>(`data/scripts/${id}.json`)) ?? (import.meta.env?.DEV ? await d.tryJson<unknown>(`src/script/test/fixtures/${id}.json`) : undefined);
  if (raw) {
    try { script = parseScript(raw); } catch (e) { console.warn("[missão] script inválido:", e); }
  }
  return {
    id, map, objects: objects ?? {}, structures: structures ?? {}, unitsStatic: unitsStatic ?? {}, anim: anim ?? {}, terrain, meta, script,
    stats, templates, mapTemplates: mapTemplates?.[String(id)], items, spells, classes, texts, terrainNames: index?.terrain ?? [], objectSound,
    itemTables: itemTables ?? undefined,
  };
}

/** Herói padrão para o atalho de desenvolvimento (sem save). Atributos do "Start_MF" (classes.json). */
export function defaultHero(): HeroState {
  return {
    name: "Igles", sex: "male", heroClass: "fighter", face: 0, stats: { body: 40, mind: 25, agility: 36, spirit: 17 },
    weaponSkill: "blade", gold: 100, inventory: [{ id: "3654", count: 2 }],
    equipment: { weapon: "260", cuirass: "2067", boots: "3102", bracers: "2326", gauntlets: "2586", mail: "46863" }, spells: [], difficulty: "normal",
  };
}

const WEAPON_SPRITE: Record<string, string> = { blade: "swordsman", axe: "axeman", bludgeon: "clubman", pike: "pikeman", shooting: "archer" };

export function heroSpriteKey(h: HeroState, anim: AnimTable, items?: Record<string, ItemDef>): string {
  const w = h.equipment?.weapon ? itemDefOf(items, h.equipment.weapon) : undefined;
  const shield = !!h.equipment?.shield;
  let want: string;
  if (h.heroClass === "mage") want = w?.casterWeapon || !w ? "hero_mage_st" : "hero_mage";
  else {
    const t = w?.attackType ?? h.weaponSkill ?? "blade";
    const base = WEAPON_SPRITE[t] ?? "swordsman";
    want = `hero_${base}${shield && anim[`hero_${base}_`] ? "_" : w?.twoHanded && anim[`hero_${base}2h`] ? "2h" : ""}`;
    if (t === "shooting" && /cross/i.test(String(w?.name ?? ""))) want = "hero_xbowman";
  }
  for (const k of [want, h.heroClass === "mage" ? "hero_mage" : "hero_swordsman", "3"]) if (anim[k]) return k;
  return want;
}

function classKey(h: HeroState): string { return `${h.sex === "female" ? "female" : "male"}_${h.heroClass === "mage" ? "mage" : "fighter"}`; }

/** O cajado inicial do mago (Hero_InitSkills 0x514f59): "Wood Staff {castSpell=…}" (0x5fe448) com 0x53a5c0 = 1, o tipo +0xe 0x22/0x24 —
 *  a heroína (0x5145d1: 0x21 + mulher, + 2 no mago) —, senão "Uncommon Wood Staff {castSpell=…}" (0x5fe468): o mago homem leva o
 *  0x812d (33069; a boneca 0801113, peso 6), a maga o 0x810d (33037; peso 5). Medido na carga viva do m10_mage do original: +0x8e = 22 e
 *  o retrato com o cajado de cristal. Os dados da classe (data.bin Start_MM/FM) trazem o 33037 nos dois. */
export function heroStartStaffId(female: boolean): number { return female ? 33037 : 33069; }

/** Os modificadores do item inicial da classe (classes.json startItems[].mods) para o item vestido `id`: o do mesmo id, ou o cajado
 *  inicial (o com castSpell) em qualquer das duas formas (33037/33069: o dado da classe só tem o 33037; o save antigo também). */
export function startItemOf(cls: ClassJson | undefined, id: string | number | undefined): { id: number; name: string; mods?: Record<string, number> } | undefined {
  if (!id) return undefined;
  const s = String(id);
  return cls?.startItems?.find(si => String(si.id) === s)
    ?? (s === "33037" || s === "33069" ? cls?.startItems?.find(si => si.mods?.castSpell && (si.id === 33037 || si.id === 33069)) : undefined);
}

/** Campos extras que a cena de missão grava no herói (fora do contrato de core/state.ts; pedido em docs/REQUESTS.md). */
export type HeroExtra = HeroState & { exp?: number; skillExp?: Record<string, number> };

/** Experiência por habilidade: a do save, ou a inicial do original (`heroStartSkillExp`: 20 no alinhamento + 10 em
 *  Shooting/Astral [exe 0x514f59], pedido da MOTOR-C — dá Health 142 ao guerreiro Aldor, como na captura do original). */
export function heroSkillExp(h: HeroState, _data?: MissionData): Record<string, number> {
  const saved = (h as HeroExtra).skillExp;
  if (saved && Object.keys(saved).length) return { ...saved };
  return heroStartSkillExp(h.heroClass === "mage", heroAlignment(h));
}

export function heroAlignment(h: HeroState): string {
  return (h.heroClass === "mage" ? h.elementSkill ?? "fire" : h.weaponSkill ?? "blade");
}

function heroAttrs(h: HeroState, data: MissionData): HeroAttrs {
  const cls = data.classes?.classes[classKey(h)];
  const a: HeroAttrs = { body: h.stats.body, reaction: h.stats.agility, mind: h.stats.mind, spirit: h.stats.spirit };
  // saves antigos (atributos na escala de 1..20) caem para os atributos iniciais da classe
  return a.body < 20 && cls ? { ...cls.attributes } : a;
}

/** Atributos do herói: fórmulas [exe] (sim/stats.ts `heroDerived`) a partir de game.state.hero e do equipamento (items.json). */
export function heroStats(h: HeroState, data: MissionData): UnitStats {
  const mage = h.heroClass === "mage";
  const cls = data.classes?.classes[classKey(h)];
  const items: HeroItem[] = [];
  for (const [slot, id] of Object.entries(h.equipment ?? {})) {
    const it = id ? itemDefOf(data.items, id) : undefined;
    if (!it) continue;
    // mods dos itens iniciais (classes.json startItems[].mods), ex.: cajado com castSpell; o item encantado (a chave com os efeitos,
    // sim/itemkey.ts): os efeitos da instância
    const mods = enchantMods(id!) ?? startItemOf(cls, id)?.mods;
    items.push({ ...it, slot: it.slot ?? slot, mods: mods ?? it.mods });
  }
  // peso da mochila: conta para a sobrecarga (o texto 165 de main.txt: "peso dos itens vestidos E carregados"); só o peso,
  // sem efeitos (poções/pergaminhos na mochila não dão bônus)
  const packWeight = (h.inventory ?? []).reduce((s, e) => s + (Number(itemDefOf(data.items, e.id)?.weight) || 0) * Math.max(1, e.count ?? 1), 0);
  if (packWeight > 0) items.push({ weight: packWeight });
  const sx = heroSkillExp(h, data);
  const skills: Record<string, number> = {};
  for (const [k, v] of Object.entries(sx)) skills[k] = skillFromExp(v);
  const expTotal = Object.values(sx).reduce((a, b) => a + b, 0);
  return heroDerived(h.name, mage, h.sex === "female", heroAttrs(h, data), skills, expTotal, items);
}

/** Os efeitos de uma chave encantada como os `mods` de `heroDerived` (o nome da tabela 0x5f8f50 no nome do campo: "healthmax" →
 *  "healthMax", "protectionfire" → "protectionFire", "skillblade" → "skillBlade"; "castspell"/"teachspell"/"price" ficam de fora: a magia da
 *  arma é a de `heroSpells`). O valor é o +0x40 i32 do efeito. [est] Só a ficha fora da missão (herosheet) e a reserva sem o modelo cru
 *  usam esta conta; na missão o herói é o da criação portada (`createHeroRec`, os efeitos pela vtable+0x40 de cada carga). */
function enchantMods(key: string): Record<string, number> | undefined {
  const en = enchantOf(key);
  if (!en) return undefined;
  const out: Record<string, number> = {};
  for (const [t, v] of en.effects) {
    const n = EFFECT_NAMES[t];
    if (!n || n === "castspell" || n === "teachspell" || n === "price" || n.startsWith("unused")) continue;
    const k = ENCHANT_KEY[n] ?? n;
    out[k] = (out[k] ?? 0) + v;
  }
  return out;
}
const ENCHANT_KEY: Record<string, string> = {
  healthmax: "healthMax", healthregeneration: "healthRegen", manamax: "manaMax", manaregeneration: "manaRegen", tohit: "toHit",
  damagemin: "damageMin", damagemax: "damageMax", defence: "defense", absorbtion: "absorption", rotationspeed: "rotationSpeed",
  scanrange: "scanRange", protectionfire: "protectionFire", protectionwater: "protectionWater", protectionair: "protectionAir",
  protectionearth: "protectionEarth", protectionastral: "protectionAstral", skillblade: "skillBlade", skillaxe: "skillAxe",
  skillbludgeon: "skillBludgeon", skillpike: "skillPike", skillshooting: "skillShooting", skillfire: "skillFire", skillwater: "skillWater",
  skillair: "skillAir", skillearth: "skillEarth", skillastral: "skillAstral", itemlore: "itemLore", magiclore: "magicLore",
  creaturelore: "creatureLore", damagebonus: "damageBonus",
};

/** O modelo da ficha do herói (0x4ea6ab pelo byte +0x2c & 0xc0 do cabeçalho): 0 "Start_MF", 0x40 "Start_MM", 0x80 "Start_FF", 0xc0 "Start_FM". */
const HERO_START_TEMPLATE: Record<string, number> = { male_fighter: 10210, male_mage: 10212, female_fighter: 10211, female_mage: 10213 };

/** O registro do herói pela criação portada (`createHeroUnit`: 0x4ea6ab com a ficha do estado do jogo). Sem o modelo cru: null. */
export function createHeroRec(wd: WorldRec, hero: HeroState, data: MissionData): ReturnType<typeof createHeroUnit> {
  const tpl = data.templates?.[String(HERO_START_TEMPLATE[classKey(hero)])];
  if (!tpl) return null;
  const mage = hero.heroClass === "mage", cls = data.classes?.classes[classKey(hero)];
  const a = heroAttrs(hero, data), sx = heroSkillExp(hero, data), names: readonly string[] = mage ? HERO_SCHOOLS_MAGE : HERO_SCHOOLS_FIGHTER;
  // os vestidos pelo id com os efeitos (os modificadores do item inicial da classe, classes.json startItems[].mods, como o exe os guarda)
  const items = wd.data === NO_EXE_DATA ? [] : Object.entries(hero.equipment ?? {}).flatMap(([, id]) => {
    // o item encantado (a chave com os efeitos e o preço, sim/itemkey.ts): o item pelo id com as cargas, como no perfil (0x4ea6ab)
    if (id && enchantOf(id)) { const it = itemFromKey(wd, id); return it ? [it] : []; }
    const j = id ? itemDefOf(data.items as Record<string, { mods?: Record<string, number> }> | undefined, id) : undefined;
    if (!j) return [];
    const start = startItemOf(cls, id)?.mods;
    // o cajado inicial do mago (Hero_InitSkills 0x514f59, ramo do bit 0x10 de +0x4c): a arma pelo nome (0x528808) com a magia da escola
    // principal e poder 20; "Wood Staff" na heroína (tipo 0x22/0x24: 0x53a5c0 = 1), "Uncommon Wood Staff" no herói (`heroStartStaffId`)
    if (mage && start?.castSpell) return [weaponByName(wd, `${hero.sex === "female" ? "" : "Uncommon "}Wood Staff {castSpell=${HERO_STAFF_SPELLS[names.indexOf(heroAlignment(hero))] ?? HERO_STAFF_SPELLS[0]}:20}`)];
    const mods = start ?? j.mods;
    const it = heroItem(wd, Number(baseItemId(id!)), mods ? Object.entries(mods).map(([k, v]) => `${k}=${v}`).join(",") : "");
    return it ? [it] : [];
  });
  const packWeight = (hero.inventory ?? []).reduce((s, e) => s + (Number(itemDefOf(data.items, e.id)?.weight) || 0) * Math.max(1, e.count ?? 1), 0);
  // a mochila do perfil: os itens carregados pelo id (0x4fbf01; com as tabelas do exe), um por unidade da contagem (Pack_AddItem empilha)
  const pack = wd.data !== NO_EXE_DATA
    ? (hero.inventory ?? []).flatMap(e => new Array<string>(Math.max(1, e.count ?? 1)).fill(e.id)).map(id => itemFromKey(wd, id))
      .filter((it): it is ItemRec => it !== null)
    : undefined;
  const base = heroStats(hero, data);
  const c = createHeroUnit(wd, tpl, base, {
    body: a.body, reaction: a.reaction, mind: a.mind, spirit: a.spirit, face: hero.face | 0,
    main: names.indexOf(heroAlignment(hero)) + 1, skillExp: [0, ...names.map(k => (sx[k] ?? 0) | 0)], items, packWeight, pack,
  }, skillFromExp);
  // a regeneração +0x98/+0x9e do herói (100/50 nos despejos m10_start_s1 lutador e m10_hydun_x1 maga) são os padrões do 0x50ec60: o
  // leitor do modelo humano 0x514cf2 não lê as colunas de regeneração; e a visão é a do registro (+0xa4 = visão × 256 do 0x51366b,
  // `recStats`). Nada dos dados do herói (`heroStats`) por cima.
  return c;
}
const HERO_SCHOOLS_MAGE = ["fire", "water", "air", "earth", "astral"] as const;
/** a magia do cajado inicial por escola principal (Hero_InitSkills 0x514f59: textos 0x5fe400..0x5fe434) */
const HERO_STAFF_SPELLS = ["Fire_Arrow", "Ice_Missile", "Lightning", "Diamond_Dust", "Drain_Life"] as const;
const HERO_SCHOOLS_FIGHTER = ["blade", "axe", "bludgeon", "pike", "shooting"] as const;

/** Magia com o poder `power` (sim/spells.ts `buildSpell`, frente MOTOR-C: todos os 29 tipos). */
export function spellDef(id: number, s: SpellJson | undefined, power: number): SpellDef {
  return buildSpell(id, s as SpellJsonLike | undefined, power);
}

export function heroSpells(h: HeroState, data: MissionData): { spells: SpellDef[]; weaponSpell: SpellDef | null } {
  const cls = data.classes?.classes[classKey(h)];
  const mind = heroAttrs(h, data).mind;
  const sx = heroSkillExp(h, data);
  const schoolSkill = (school: string) => skillFromExp(sx[school] ?? 0);
  let ids = (h.spells ?? []).map(Number).filter(n => n > 0);
  if (!ids.length && h.heroClass === "mage") ids = cls?.startSpells ?? [24, 27];
  const spells = ids.map(n => {
    const s = data.spells?.[String(n)];
    // poder da magia lançada pelo herói: habilidadeDaEscola + Mind − 30 (mín. 0) [UA]
    return spellDef(n, s, Math.max(0, schoolSkill(String(s?.school ?? "").toLowerCase()) + mind - 30));
  });
  // cajado com castSpell (Wood Staff: Fire Arrow): o ataque normal dispara a magia, sem gastar mana. O cajado inicial da classe tem
  // poder 20: Hero_InitSkills 0x514f59 o cria como "Wood Staff {castSpell=<magia>:20}" (textos 0x5fe444/0x5fe468; efeito 0x29 +0x42 = 20
  // no par de Spell_Apply 0x519db8 da m10_mage) — o ":1" dos nossos dados da classe não é o do exe
  let weaponSpell: SpellDef | null = null;
  const wid = h.equipment?.weapon;
  const w = wid ? itemDefOf(data.items, wid) : undefined;
  const start = startItemOf(cls, wid);
  const mods = start?.mods ?? (w?.mods as Record<string, number> | undefined);
  // o cajado inicial: a magia da escola principal (0x514f59, `HERO_STAFF_SPELLS`; id = o índice da tabela de nomes 0x5f9018)
  const school = h.heroClass === "mage" && start?.mods?.castSpell ? SPELL_NAMES.indexOf(HERO_STAFF_SPELLS[HERO_SCHOOLS_MAGE.indexOf(heroAlignment(h) as typeof HERO_SCHOOLS_MAGE[number])]?.toLowerCase() ?? "") : -1;
  // a arma encantada (a chave com os efeitos): o "castSpell" (0x29) dela, +0x40 a magia e +0x42 o poder (0x529986 → 0x51906d)
  const cast41 = wid ? enchantOf(wid)?.effects.find(e => e[0] === 0x29) : undefined;
  const castSpell = cast41 ? cast41[1] & 0xffff : 0 < school ? school : mods?.castSpell ?? (w?.casterWeapon ? cls?.weaponSpell ?? 1 : undefined);
  if (castSpell) {
    const power = cast41 ? (cast41[1] >>> 16) & 0xffff : start?.mods?.castSpell ? 20 : mods?.spellPower ?? 1;
    weaponSpell = { ...spellDef(castSpell, data.spells?.[String(castSpell)], power), mana: 0 };
  }
  return { spells, weaponSpell };
}

/** Multiplicadores de dificuldade [exe 0x561e20] (só unidades de IA): fácil → vida ×0,5; difícil → vida ×1,5, ataque +50, defesa +50. */
export function applyDifficulty(st: UnitStats, difficulty: string | undefined): UnitStats {
  if (difficulty === "easy") return { ...st, health: Math.max(1, Math.floor(st.health * 0.5)) };
  if (difficulty === "hard") return { ...st, health: Math.floor(st.health * 1.5), attack: st.attack + 50, defense: st.defense + 50 };
  return st;
}

export interface BuiltMission {
  world: World;
  host: MissionHost;
  runtime?: ScriptRuntime;
  hero: Unit;
  /** índice em map.units -> unidade */
  mapUnits: Unit[];
}

/** Nomes de NPC que os textos usam (os nomes de npcnames.txt para estes ids estão vazios). */
const NPC_NAMES: Record<number, string> = { 623: "Hydun the Second", 2000: "Great Mage Skrakan", 616: "Old Ogre" };

/** `seed`: semente do rand() da carga (o comparador do tique 0, tools/refcap/diff/load_compare.mts, passa a do despejo do original). */
export function buildMission(data: MissionData, hero: HeroState, cb: HostCallbacks, opts: { seed?: number } = {}): BuiltMission {
  const map = data.map;
  const grid = Grid.fromMap(map, data.terrain, data.objects, data.structures);
  // semente do rand() (LCG do CRT, sim/rng.ts): o original semeia com timeGetTime() (0x51f9f8); aqui é fixa por missão para que os
  // pilotos de teste (sensíveis à sequência sorteada) sejam reprodutíveis — a telemetria do LAB grava a semente nos dois lados
  // as estruturas do .alm pela carga portada 0x561422 (exe/structs.ts): objetos na lista [[0x6044c4]+0x7c]+0 e no mapa (0x5599df)
  const db = Object.entries(data.structures).filter(([, v]) => v.db).map(([k, v]) => [Number(k), v.db!] as const);
  const mapX = map as MapJson & { shops?: AlmStructInput["shops"]; taverns?: AlmStructInput["taverns"] };
  const structs: WorldStructLoad = {
    alm: { recs: almStructRecs(map.structures), shops: mapX.shops ?? [], taverns: mapX.taverns ?? [], signposts: map.signposts ?? [],
      actionKinds: (data.script?.actionList ?? []).map(a => a.kind) },
    players: map.players.map(p => p.id), buildingDef: t => data.structures[String(t)]?.db ?? null,
    buildingCount: db.reduce((m, [k]) => Math.max(m, k), 0),
  };
  const world = new World(grid, map.players.length, opts.seed ?? 0x2a11d052 + data.id, structs);
  // missão nova: o herói entra DEPOIS das unidades do mapa na lista [0x68d2dc]+4 (pacote 4: 0x4f2c83 → 0x52b22a AddTail; m110_join,
  // herói em 259 de 260); a carga de save mantém a regra dos saves (herói à frente: despejos m10/m20) — `restoreMission`
  world.heroListFront = false;
  const dipFromMap = map.players.every(p => Array.isArray(p.diplomacy)) ? map.players.map(p => p.diplomacy!) : undefined;
  const dip = dipFromMap ?? data.meta?.diplomacy;
  // byte de diplomacia do exe (mundo+0xa8bc, como os jogadores da carga 0x561422 o deixam; 46 despejos do tique 0): consigo mesmo 0x12;
  // senão bits 0..1 do .alm (guerra/aliança) e 0x10 = visão partilhada
  const vision = map.players.map(p => (p as { vision?: boolean[] }).vision);
  for (let a = 1; a <= map.players.length; a++) for (let b = 1; b <= map.players.length; b++) {
    world.dip[a]![b] = a === b ? 0x12 : dip ? ((dip[a - 1]?.[b - 1] ?? 0) & 3) | (vision[a - 1]?.[b - 1] ? 0x10 : 0) : (a === 1 || b === 1 ? 1 : 0);
  }
  // a carga 0x561422 copia as 16 entradas de cada jogador presente, também as dos que não existem (m92: 1, 5 e 7 em guerra com o 8.º
  // no despejo do tique 0): a linha passa do nº de jogadores
  map.players.forEach((p, i) => {
    const raw = (p as { diplomacyRaw?: number[] }).diplomacyRaw, row = world.dip[i + 1];
    if (raw && row) for (let b = map.players.length + 1; b <= raw.length; b++) row[b] = raw[b - 1]! & 0x13;
  });
  for (const p of map.players) world.money[p.id] = 0;
  // as tabelas de itens do exe pelos endereços (exe/itemdata.ts): a loja do saque da morte, os itens e os preços
  if (data.itemTables) world.exeWorld.data = exeDataFromTables(data.itemTables);
  const host = new MissionHost(world, cb);
  host.spellTable = data.spells as SpellTable | undefined;
  // a tabela Spells do exe vem da data.bin no começo do servidor (0x4eb356): a carga já a lê (o preço do livro dos sacos do mapa,
  // definição[0x15] pelo 0x52340f); a IA a reinstala depois (installMissionAi)
  world.spellTable ??= data.spells as SpellTable | undefined;
  const sUnits = data.script?.units ?? [];
  const mapUnits: Unit[] = [];
  map.units.forEach((mu, i) => {
    const su = sUnits.find(s => s.index === i);
    const scriptId = mu.id ?? su?.id ?? data.meta?.units[i]?.id ?? 0;
    const npc = mu.serverId ?? data.meta?.units[i]?.npc ?? 0;
    const serverId = mu.serverId ?? data.mapTemplates?.[i]?.serverId;
    const tpl: TemplateJson | undefined = serverId != null ? data.templates?.[String(serverId)] : undefined;
    // tipo = o typeID do modelo do servidor quando difere do `kind` do .alm (m20: camponesas do modelo 2109 '2U_PeasantFemale', tipo 1,
    // gravadas com kind 14/10 no mapa; o original as cria tipo 1 — teste diferencial, export_state)
    const tplType = (tpl as { typeId?: number } | undefined)?.typeId;
    const typeId = tplType && data.anim[String(tplType)] ? tplType : mu.kind;
    // template de HERÓI posto no mapa (Dina/10230 na 40): sprite de herói como o ramo 0x5143e4 do exe (auditoria units_audit.ts)
    const kind = tpl?.kind === "hero" ? templateSpriteKey(tpl as TemplateJson & { typeId?: number }, data) : String(typeId);
    const am = data.anim[kind];
    const name = data.unitsStatic[kind]?.name ?? am?.name ?? `unit ${kind}`;
    // a criação portada (sim/exe/create.ts: 0x511959 monstro / 0x5145d1 humano) do modelo cru de data.bin dá os atributos (etapa 9b)
    const base = statsFor(typeId, name, tpl, data.stats, !!am?.Z);
    const created = createMapUnit(world.exeWorld, tpl, base);
    const hp0 = created ? applyAlmHealth(created, !!mu.human, mu.hp as number | undefined, mu.maxHp as number | undefined) : undefined;
    const stats = applyDifficulty(created?.stats ?? base, hero.difficulty);
    if (mu.quest?.noXp) stats.noXp = true;
    // espera extra de quem tem arma [exe 0x50f6ba]: peso da arma do equipamento do template e Reaction dos atributos
    const wpn = ((tpl?.equipment as { id: number }[] | undefined) ?? []).map(e => (data.items as Record<string, { slot?: string; weight?: number }> | undefined)?.[String(e.id)])
      .find(it => it?.slot === "weapon");
    const reaction = (tpl?.attributes as { reaction?: number } | undefined)?.reaction ?? 30;
    stats.reaction = reaction;
    if (wpn) { stats.weaponWait = weaponWaitTicks(wpn.weight ?? 0, reaction); stats.weaponWeight = wpn.weight ?? 0; }
    // o tipo +0xe do registro criado: o modelo de herói no mapa (Dina/10230 na 40) vira o tipo de herói 0x21..0x24 (0x5145d1)
    const u = world.spawn({ kind, typeId: tpl?.kind === "hero" && created ? created.rec.f0e : typeId, player: mu.player, x: mu.x, y: mu.y, stats, exactCell: true,
      timing: timingFor(am, stats, (tpl?.dyingTime as number | undefined)), scriptId, npc, name: NPC_NAMES[npc] ?? stats.name,
      serverId: (0x6000 + scriptId) & 0xffff });   // 0x52b281: +4 = 0x6000 + id do .alm (+8)
    if (created) { applyCreatedRec(u.rec, created.rec); u.exeBase = true; if (hp0 !== undefined && mu.hp !== 0) u.hp = hp0; }
    // a arma do modelo que lança magia ("Wood Shaman Staff {castSpell=Ice_Missile:5}": a criação 0x511959/0x5145d1 a equipa em +0x74
    // com a magia +0x84 e o poder no efeito 0x29): a máquina 0x50f12c troca o golpe por ela (ação 0xd) quando a unidade tem o bit 4 de
    // +0x4c (0x53a5a0) — m110_join T=27, o druida 24910
    const ws = ((tpl?.equipment as { id: number; mods?: Record<string, number> }[] | undefined) ?? [])
      .find(e => (data.items as Record<string, { slot?: string }> | undefined)?.[String(e.id)]?.slot === "weapon")?.mods;
    if (created && ws?.castSpell) u.weaponSpell = { ...spellDef(ws.castSpell, data.spells?.[String(ws.castSpell)], ws.spellPower ?? 1), mana: 0 };
    host.bindUnit(scriptId, u);
    // vida 0 no mapa (refém ogro da 50, druida chefe moribundo da 101): no tique 0 do original (46 despejos: m30 ×2, m50, m101) de pé na
    // célula, tarefa 11 do Guard da carga, só com a vida 0: a queda é do 1.º passo (0x50f12c, vida ≤ 0) — o `knockOut` fica para o começo
    // dele (World.knockOutAtFirstStep). Caída, não regenera (m50_join: vida 0 por 150 s com a regeneração 90) e o script a vê com 0
    // (0x5771a8) até o Heal (Unit_AddHeal 0x510484 → Unit_Revive 0x510534); saiu o acordar por proximidade do motor antigo [est antigo]
    if (mu.hp === 0) { u.helpless = true; u.hp = 0; world.knockOutAtFirstStep.push(u.id); }
    const group = mu.group ?? su?.group;
    if (group != null) host.bindGroup(group, u);
    mapUnits.push(u);
  });
  // os sacos do bloco 8 pela carga 0x564072 (um jogador; exe/sack.ts `mapBagLoad`): o item pelo id com a magia do bloco 9 (efeitos na
  // lista +0x20), na mochila da unidade dona (+0x3c) ou num saco no chão (`unit: 0`: mapas 21, 41, 42, 43, 63, 83, 92, 93, 102) com o
  // dinheiro; o dinheiro do saco com dono não é lido. [est] dono que não está no mapa: o exe leria uma unidade nula; aqui vira saco no chão
  for (const b of map.bags ?? []) {
    const u = b.unit ? mapUnits.find(x => x.scriptId === b.unit) : undefined;
    world.exeMapBag(u ?? null, Math.floor(b.x), Math.floor(b.y), b.money ?? 0, b.items ?? [], map.effects ?? []);
  }
  if (!host.groups.size) {
    for (const g of map.groups ?? data.script?.groups ?? []) for (const idx of g.units) { const u = mapUnits[idx]; if (u) host.bindGroup(g.id, u); }
  }
  // todo grupo do mapa começa em Guard sem parâmetro (tarefa 11 em todas as unidades no 1º tique: refs/trace/m110_idle*.jsonl) [exe 0x5709d9]
  for (const [g, list] of host.groups) world.initGroupGuard(g, list, 0, true);   // Guard da carga do mapa (0x570aba)
  for (const u of mapUnits) world.initLoadGuardAlone(u);   // o grupo só dela da unidade sem grupo no .alm (0x562745 → 0x570aba)
  // as alavancas para a interface; a vida (o "Health of building" do script, 0x5776d7) é a +0x42 do objeto de estrutura do exe: o uso
  // (o caso 0xf de 0x50f12c) e o dano das magias (0x51e65b → 0x5201b2: Fireball/Blizzard ligam a alavanca, 1 → 0) a escrevem lá
  for (const st of map.structures) if (st.id != null) host.bindStructure(st.id, st.kind, st.x, st.y);
  // armadilhas do bloco 9 do .alm (0x564072 → 0x55ba36): o registro de ocupação da célula com [magia, poder, ponto 1, ponto 2]; quem
  // entra na célula (0x5503af) é teleportado ao ponto 2 (magia 0x17: IA+0xb0 → Unit_TeleportTo 0x55a96c) ou leva a magia do ponto 1
  // (0x4f0832: a unidade-fantasma 0x4f06ac que lança do ponto 1; exe/trap.ts)
  world.exeAddMapTraps(map.effects ?? []);
  // "Polymorph unit": a forma polimorfada (parâmetro 2) fica nas células na carga (tique 0 do original: m31 24741, m42 24702); quem a
  // tira de cena é o próprio script, com "Phase out unit" (m31: unidade 165; m42: 126)
  // necromante dos livros (94 e 96): o "Necro to exit" do script vale como está, (134,9)/(135,9) — o oráculo (m94_use, m96_join) o
  // mede lá e o gatilho de sumiço dispara (T=102, T=86); saiu a correção do ponto para o destino do movimento (137,9) [est antigo]
  // herói no ponto de entrada
  let runtime: ScriptRuntime | undefined;
  // o script roda no pensamento do servidor (0x56fe4d → 0x57485b, 1×/s: exec 180 no corpus de 3 × 60 s) com as distâncias de Chebyshev
  // de Grid_ChebyshevDist (valores 6, 7 e 15: 0x577268, 0x57714d, 0x57745b)
  if (data.script) runtime = new ScriptRuntime(data.script, host, { external: true, distance: "chebyshev", exeStore: true });   // o vetor +0xc784 do exe (F5)
  if (runtime) {
    const rt = runtime;
    world.scriptThink = () => rt.runCycle();
    // a placa usada (o caso 0xf de 0x50f12c → 0x574f3f(script, +0x6c)): a ação n da lista +0xeab0 do script do exe, a das ações de tipo
    // < 0x10002 na ordem (a carga 0x561422 conta assim o +0x6c; exe/structs.ts)
    const instants = data.script!.actionList.filter(a => a.kind < 0x10002);
    world.onScriptAction = n => { const a = instants[n]; if (a) rt.execute(a); };
  }
  // o desfecho do servidor (0x4f856a 1×/s, sim/exe/outcome.ts; e a morte consumada 0x510a70 do herói/Igles/Dina, sim/exe/death.ts): o
  // estado +0x40 do jogador humano vira o fim da missão (saiu o `wireOutcome` [est]: herói/Igles/Dina/VIP na queda)
  world.onOutcome = (p, s) => { if (p !== world.humanPlayer) return; runtime?.noteOutcome(s); host.outcome(s); };
  const drop = map.heroEntry?.[0] ?? runtime?.dropLocation ?? { x: Math.floor(map.w / 2), y: Math.floor(map.h / 2) };
  const hkind = heroSpriteKey(hero, data.anim, data.items);
  // o herói da ficha pela criação portada (0x4ea6ab: "Start_XX" com herói = 1 e a ficha por cima): o registro é a fonte (`exeBase`)
  const created = createHeroRec(world.exeWorld, hero, data);
  const hs = created?.stats ?? heroStats(hero, data);
  const h = world.spawn({ kind: hkind, typeId: 0, player: 1, x: drop.x + 0.5, y: drop.y + 0.5, stats: hs, timing: timingFor(data.anim[hkind], hs),
    scriptId: data.script?.heroUnitId ?? 10001, npc: 21, isHero: true, name: hero.name });
  const sp = heroSpells(hero, data);
  h.spells = sp.spells;
  // o alcance segue o do item (+0x12c = alcance da arma, 0x5290cc; AI_AttackRange 0x56ac5b): o cajado não soma o da magia que lança
  // (Wood Staff 6, a Fire Arrow dele 7 — no exe a maga atira de 6: despejos da m10_mage)
  h.weaponSpell = sp.weaponSpell;
  h.dir = 8; // o herói do original começa virado para o norte (quadro parado 8)
  h.exp = 0;
  h.heroInfo = { mage: hero.heroClass === "mage", alignment: heroAlignment(hero), skillExp: heroSkillExp(hero, data), female: hero.sex === "female" };
  if (created) { applyCreatedRec(h.rec, created.rec); h.rec.f7c = created.rec.f7c; h.exeBase = true; }
  // o dinheiro do jogador do herói (+0x3c) é o da ficha: 1000 no começo do jogo, como nos despejos do original (m10_start, m10_mage,
  // m20_start: +0x3c = 1000 no tique 0); recolher, o script e o console o aumentam, largar (0x23) o tira, e a ficha o recebe no fim
  world.money[h.player] = (hero.gold ?? 0) | 0;
  world.heroRecompute = u => recomputeHero(u, hero, data, world);
  h.ai = { type: "hold" };
  host.bindUnit(h.scriptId, h);
  return { world, host, runtime, hero: h, mapUnits };
}

/**
 * Sprite (chave de units.json) de uma unidade criada por template: template de HERÓI (unit-templates `kind: "hero"`: Igles 10220, Dina 10230,
 * os heróis 1021x do multijogador) passa pelo ramo de herói do exe (0x5143e4, flag 1) e usa `graphics/units/heroes/<arma>` como o nosso
 * herói (`heroSpriteKey` pelo equipamento do template: Igles com espada de duas mãos → hero_swordsman2h); os demais usam o modelo
 * (typeId). Antes Igles saía como o "Human Two-Handed Swordsman" genérico (tipo 5; relato de 28/10, missão 30).
 */
export function templateSpriteKey(tpl: TemplateJson & { typeId?: number }, data: MissionData): string {
  const kind = String(tpl.typeId);
  if (tpl.kind !== "hero") return kind;
  const eq = (tpl.equipment as { id: number }[] | undefined) ?? [];
  const items = data.items as Record<string, ItemDef> | undefined;
  const weapon = eq.map(e => String(e.id)).find(id => itemDefOf(items, id)?.slot === "weapon");
  const shield = eq.map(e => String(e.id)).find(id => itemDefOf(items, id)?.slot === "shield");
  const pseudo = { heroClass: tpl.mage ? "mage" : "fighter", sex: tpl.female ? "female" : "male", equipment: { ...(weapon ? { weapon } : {}), ...(shield ? { shield } : {}) } } as unknown as HeroState;
  const key = heroSpriteKey(pseudo, data.anim, items);
  return data.anim[key] ? key : kind;
}

/** Companheiros da campanha: id de script (10002 = Igles/"Knight", 10003 = Dina) -> template do data.bin (campaign.json npcs 22/23: 10220 Fighter_Hero, 10230 Mage_Hero). */
export const COMPANION_TEMPLATE: Record<number, { template: number; name: string }> = {
  10002: { template: 10220, name: "Igles" },
  10003: { template: 10230, name: "Dina" },
};

/** Cria uma unidade do jogador pelo template (serverId) do data.bin, ao lado do herói; devolve undefined se o template/sprite faltar. */
export function spawnFromTemplate(b: BuiltMission, data: MissionData, templateId: number, opts: { scriptId?: number; name?: string; exe?: boolean; carry?: CompanionCarry } = {}): Unit | undefined {
  const tpl = data.templates?.[String(templateId)] as (TemplateJson & { typeId?: number }) | undefined;
  if (!tpl?.typeId) return undefined;
  const kind = templateSpriteKey(tpl, data);
  let stats = statsFor(tpl.typeId, String(tpl.name ?? kind), tpl, data.stats, !!data.anim[kind]?.Z);
  // `exe`: a criação portada do modelo cru (sim/exe/create.ts, como as unidades do mapa): atributos do registro, tipo +0xe do herói
  // o companheiro que volta com os próprios itens nasce sem os do modelo (a criação veste rawItems; os dele entram no applyCompanionCarry)
  const created = opts.exe ? createMapUnit(b.world.exeWorld, opts.carry?.body ? { ...tpl, rawItems: [] } : tpl, stats) : null;
  // o companheiro que volta de uma missão (exe 0x4ebd5f): a experiência e as habilidades dele por cima do modelo
  if (created && opts.carry) { applyCompanionCarry(b.world.exeWorld, created.rec, opts.carry); created.stats = recStats(created.rec, created.stats); }
  if (created) stats = created.stats;
  // `npc` = id do template: retrato pela boneca do template (mission/portraitrules.ts) e auditoria (campaign/test/units_audit.ts)
  const u = b.world.spawn({ kind, typeId: created && tpl.kind === "hero" ? created.rec.f0e : tpl.typeId, player: b.hero.player, x: b.hero.cx, y: b.hero.cy + 1, stats, npc: templateId,
    timing: timingFor(data.anim[kind], stats, tpl.dyingTime as number | undefined), scriptId: opts.scriptId ?? 0, name: opts.name ?? stats.name });
  if (created) {
    applyCreatedRec(u.rec, created.rec); u.rec.kills = [...created.rec.kills]; u.exeBase = true;
    if (opts.carry?.pack) u.rec.f7c = created.rec.f7c;   // a mochila que voltou (como a do herói)
  }
  if (opts.scriptId) b.host.bindUnit(opts.scriptId, u);
  return u;
}

/** NPC do companheiro (Server_InnNpcCreate 0x4f312a: índice +0x14c; o modelo é NPC × 10 + 10000) */
const COMPANION_NPC: Record<number, number> = { 10002: 22, 10003: 23 };

/** Igles/Dina como unidades 10002/10003 do script (os scripts a partir da missão 30 testam distância/itens deles). Como o
 *  Server_InnNpcCreate 0x4f312a: Human_CreateByName 0x5143e4 → 0x5145d1 com herói = 1 (o modelo "Fighter_Hero"/"Mage_Hero", tipo
 *  0x21..0x24) pela criação portada (`createMapUnit`, atributos-base/experiência/livro no registro: `exeBase`) e +0x14c = o NPC. A
 *  variante do estágio (NPC × 10 + 9998 + estágio ÷ 10, quando há modelos NPC × 10 + 10001..10009) não está nos dados exportados. */
export function spawnCompanions(b: BuiltMission, data: MissionData, scriptIds: number[], carry: Record<string, CompanionCarry> = {}): Unit[] {
  const out: Unit[] = [];
  for (const id of scriptIds) {
    const c = COMPANION_TEMPLATE[id];
    // o registro da missão anterior (campanha: `CampaignState.companions` pelo npc) — sem ele, o do modelo (a 1.ª entrada no grupo)
    const u = c ? spawnFromTemplate(b, data, c.template, { scriptId: id, name: c.name, exe: true, carry: carry[String(COMPANION_NPC[id])] }) : undefined;
    if (u && COMPANION_NPC[id]) u.rec.f14c = COMPANION_NPC[id]! & 0xffff;
    if (u) out.push(u); else console.warn(`[missão] sem template para o companheiro ${id}`);
  }
  return out;
}

/** Na vitória, o registro de Igles/Dina (unidades 10002/10003 vivas do lado do herói, criadas pela porta) para a missão seguinte, pelo
 *  npc (`CampaignState.companions`; exe 0x4ebd5f: o modelo 0x21..0x3f fica no jogador). */
export function companionCarries(b: BuiltMission): Record<string, CompanionCarry> {
  const out: Record<string, CompanionCarry> = {};
  for (const [id, npc] of Object.entries(COMPANION_NPC)) {
    const u = b.host.units.get(Number(id));
    if (u && u.alive && u.exeBase && u.player === b.hero.player) out[String(npc)] = companionCarryOf(b.world.exeWorld, u.rec);
  }
  return out;
}

/** Fábrica de unidades de template para Summon e Animate Dead (sim/necro.ts escolhe o NOME do template pelas regras do exe: "Squirrel",
 *  "Turtle.3", "F_Zombie.1", "F_Skeleton.1", "Ghost"... — notes/magic-original.md). Nome repetido em unit-templates.json: o de menor serverId.
 *  Sem nome (chamada antiga): "Squirrel". */
export function summonFactoryFor(data: MissionData): NonNullable<World["summonFactory"]> {
  let byName: Map<string, string> | undefined;
  return (caster, _x, _y, _power, template = "Squirrel", exe) => {
    if (!byName) {
      byName = new Map();
      const ids = Object.keys(data.templates ?? {}).sort((a, b) => Number(a) - Number(b));
      for (const id of ids) {
        const n = (data.templates![id] as { template?: string }).template;
        if (n && !byName.has(n)) byName.set(n, id);
      }
    }
    const tid = byName.get(template);
    const tpl = tid ? data.templates?.[tid] as (TemplateJson & { typeId?: number }) | undefined : undefined;
    if (!tpl?.typeId) return undefined;
    const kind = String(tpl.typeId);
    let stats = statsFor(tpl.typeId, String(tpl.name ?? kind), tpl, data.stats, !!data.anim[kind]?.Z);
    // `exe` (Summon portado, Spell_Apply 0x19): a criação portada do modelo pelo nome (0x50e173), como os companheiros
    const created = exe ? createMapUnit(exe, tpl, stats) : null;
    if (created) stats = created.stats;
    return { kind, typeId: tpl.typeId, player: caster.player, x: caster.cx, y: caster.cy, stats,
      timing: timingFor(data.anim[kind], stats, tpl.dyingTime as number | undefined), name: stats.name,
      ...(created ? { applyRec: (dst: UnitRec) => applyCreatedRec(dst, created.rec) } : {}) };
  };
}

/** vtable+0x58 do herói no meio da missão (0x51366b; `World.heroRecompute`: subida de nível 0x5128cb, efeito que entra ou sai
 *  0x51d436): os derivados (`heroDerived`, a mesma conta do 0x51366b) refeitos com a experiência de agora — vida/mana máximas pela
 *  experiência total (+0x130), ataque e dano pelas habilidades. A vida e a mana não sobem, só ficam presas ao novo máximo (+0x94 =
 *  min(+0x94, +0x96), mana = min(mana, +0x9c) ≥ 0), sem a proporção do `refreshHero`. */
export function recomputeHero(u: Unit, hero: HeroState, data: MissionData, world?: World): void {
  if (!u.heroInfo) return;
  // o herói da criação portada: o 0x51366b já refez o registro; a vista segue no MESMO objeto `stats` (trocá-lo faria o `syncCombat`
  // reescrever o registro com ele); a visão (+0xa4 ÷ 256) e a regeneração também são as do registro
  if (u.exeBase && world) {
    // a base do motor = o registro menos os efeitos (`buffSum` os soma por cima: Shield, Haste, Bless... da lista +0x20)
    const st = recStats(u.rec, u.stats), b = (k: BuffKind): number => world.buffSumOf(u, k);
    const res = st.resist as Record<string, number>;
    Object.assign(u.stats, {
      ...st, sight: st.sight - b("sight"), spellIds: u.stats.spellIds,
      attack: st.attack - b("attack"), defense: st.defense - b("defense"), absorption: st.absorption - b("absorption"), speed: st.speed - b("speed") / 16,
      resist: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v - b(`resist.${k}` as BuffKind)])),
    });
    return;
  }
  const st = heroStats({ ...hero, skillExp: { ...u.heroInfo.skillExp } } as HeroState, data);
  u.stats = st;
  u.maxHp = Math.max(1, st.health);
  u.maxMana = Math.max(0, st.mana);
  if (u.hp > u.maxHp) u.hp = u.maxHp;
  u.mana = Math.max(0, Math.min(u.mana, u.maxMana));
}

/**
 * Recalcula o herói já em jogo depois de mudar equipamento/mochila/atributos (inventário da missão): atributos derivados
 * (`heroDerived`), vida/mana máximas (a vida/mana atuais mantêm a proporção), magias e magia da arma. O tipo do sprite (`kind`)
 * não muda no meio da missão (as folhas de sprite são carregadas na entrada; aparece na próxima missão — docs/GAPS.md).
 * Como `stats/spells` são estáticos no snapshot (sim/snapshot.ts UNIT_STATIC) e o save guarda o herói atualizado junto, o
 * `buildMission` de um save carregado chega aos mesmos valores.
 */
export function refreshHero(u: Unit, hero: HeroState, data: MissionData, world?: World, rebuild = true): void {
  // o pacote 0x22 já mexeu no registro (inventário da missão pelo servidor portado: vtable+0x40/+0x48, 0x50f065 e a vtable+0x58): a
  // vida, a mana e as máximas são as dele; só a vista (`stats`, `recomputeHero`) e as magias (a da arma pelo equipamento lido do corpo)
  if (!rebuild && u.exeBase && world) {
    recomputeHero(u, hero, data, world);
    const sp = heroSpells(hero, data);
    u.spells = [...sp.spells, ...u.spells.filter(s => s.id.startsWith("scroll:"))];
    u.weaponSpell = sp.weaponSpell;
    return;
  }
  // o herói da criação portada (`exeBase`): o registro refeito pela ficha nova (0x4ea6ab: os vestidos pela vtable+0x44 e a mochila), com
  // a experiência de agora; a vida, a mana, a posição e os efeitos (+0x20) ficam
  const c = u.exeBase && world ? createHeroRec(world.exeWorld, { ...hero, skillExp: { ...(u.heroInfo?.skillExp ?? {}) } } as HeroState, data) : null;
  const st = c?.stats ?? heroStats(hero, data);
  if (c) {
    // os vestidos de antes saem do mundo (a ficha nova os refez: `applyCreatedRec` põe os novos)
    if (world) for (const it of [u.rec.f74, u.rec.f78, ...u.rec.slots]) if (it && world.exeWorld.items.get(it.addr >>> 0) === it) itemDelete(world.exeWorld, it);
    applyCreatedRec(u.rec, c.rec);
    // a mochila refeita pela ficha (o inventário da cena já absorveu o que a unidade pegou): a antiga é destruída com os itens (0x493480)
    if (u.rec.f7c !== null && u.rec.f7c !== c.rec.f7c && world) packDelete(world.exeWorld, u.rec.f7c);
    u.rec.f7c = c.rec.f7c;
  }
  const hpRatio = u.maxHp > 0 ? u.hp / u.maxHp : 1, mpRatio = u.maxMana > 0 ? u.mana / u.maxMana : 1;
  u.stats = st;
  u.maxHp = Math.max(1, st.health);
  u.maxMana = Math.max(0, st.mana);
  if (u.alive) u.hp = Math.max(1, Math.min(u.maxHp, Math.round(u.maxHp * hpRatio)));
  u.mana = Math.min(u.maxMana, Math.round(u.maxMana * mpRatio));
  const sp = heroSpells(hero, data);
  const temp = u.spells.filter(s => s.id.startsWith("scroll:"));
  u.spells = [...sp.spells, ...temp];
  u.weaponSpell = sp.weaponSpell;   // alcance = o do item, sem o da magia do cajado (0x5290cc; ver buildMission)
}

