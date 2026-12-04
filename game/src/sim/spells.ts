/**
 * Magias: definição (`SpellDef`) montada a partir de `data/spells.json` (frente DADOS) + poder de quem lança.
 * Fontes: tabela Spells do data.bin (alcance, mana, dano, raio, durações, efeitos), fórmulas [UA] de docs/DATA.md
 * (dano × (poder/30 + 1), alcance + poder div 30, duração × 1,025^poder) e leitura estática do allods2.exe (notes/ai-behaviors.md):
 * Bless/Curse = chance (poder %) de dano máximo/mínimo [exe 0x516ceb]; ids das magias = índice 1-based da tabela (bits de knownSpells).
 * Sem PixiJS/DOM. As magias são as da porta (exe/spells.ts, Spell_Apply 0x519db8); estas definições servem à apresentação e à IA.
 */

/** Como a magia age (a apresentação escolhe o efeito visual por `id`/`kind`). */
export type SpellKind =
  | "bolt"      // projétil teleguiado, dano único (Fire Arrow, Ice Missile, Lightning, Stone Missile)
  | "ball"      // projétil que explode em raio (Fireball)
  | "field"     // área persistente no chão com dano/efeito periódico (Wall of Fire, Poison Cloud, Blizzard, Light, Darkness)
  | "wall"      // parede que bloqueia a passagem por um tempo (Wall of Earth)
  | "cone"      // jato/leque a partir de quem lança (Acid Stream, Prismatic Spray)
  | "heal"      // cura (Heal)
  | "drain"     // projétil que tira vida e devolve a quem lançou (Drain Life)
  | "shield"    // efeito em quem lança/aliado (Shield) — mantido com esse nome por compatibilidade
  | "buff"      // efeito benéfico temporário (Protections, Bless, Haste, Invisibility)
  | "debuff"    // efeito maléfico temporário (Curse, Slow, Stone Curse)
  | "teleport"  // leva quem lança até o ponto (Teleport)
  | "raise"     // levanta o corpo da célula-alvo como zumbi/esqueleto/fantasma de quem lança (Animate Dead; sim/necro.ts) [exe 0x51a91f]
  | "summon";   // invoca Squirrel/Turtle/Foot_Animated (Summon; sim/necro.ts) [exe 0x51a595] — template por `World.summonFactory`

/** Efeito temporário numa unidade. `amount` já escalado pelo poder. */
export type BuffKind =
  | "absorption" | "defense" | "attack" | "speed" | "sight"
  | "resist.fire" | "resist.water" | "resist.air" | "resist.earth" | "resist.astral"
  | "bless" | "curse" | "invisible" | "stone" | "poison" | "control";

export interface SpellEffect { kind: BuffKind; amount: number; }

export interface SpellDef {
  /** id da magia (1..29) em string; pergaminhos em uso usam `scroll:<item>` (a cena troca o id) */
  id: string;
  /** número da magia (1..29), preservado quando `id` é trocado (pergaminho): as regras do mundo (camadas, nuvens, "Spell on Unit") usam este */
  base?: number;
  name: string;
  /** custo de mana (0 = magia de item/arma) */
  mana: number;
  /** alcance em células (já com o bônus do poder) */
  range: number;
  kind: SpellKind | string;
  /** dano/cura mínimo e máximo já escalados pelo poder (Shield antigo: absorção) */
  min: number;
  max: number;
  /** escola: fire | water | air | earth | astral */
  element: string;
  /** nível da magia (experiência de suporte: int(nível × 0,5 + 0,5)) */
  level: number;
  /** duração dos efeitos em segundos (já × 1,025^poder) */
  duration: number;
  /** poder com que foi lançada (habilidade da escola + Mind − 30, ou o poder do item) */
  power?: number;
  /** raio (células) da área/explosão/jato */
  radius?: number;
  /** duração (s) e período (s) da área persistente */
  areaDuration?: number;
  areaFrequency?: number;
  /** efeitos aplicados (buff/debuff/field) */
  effects?: SpellEffect[];
  /** magia defensiva (lançada em aliados; a IA ofensiva não a escolhe) [exe 0x57a769: flag +0xa] */
  defensive?: boolean;
  /** alvo: unidade inimiga, unidade amiga, só quem lança ou ponto no chão */
  target?: "enemy" | "friend" | "self" | "point";
  /** velocidade do projétil (células/s) */
  speed?: number;
  /** tempo de voo fixo (s) do projétil: Lightning/Prismatic Spray chegam em 5 tiques do exe [exe 0x519b50] */
  flightTime?: number;
  /** "Distribution system" de data.bin: 1 alvo, 3 bola/campo, 4 parede, 5 progressiva (Blizzard, Acid Stream) [exe 0x51baa0] */
  distribution?: number;
}

/** Entrada de spells.json (campos usados). */
export interface SpellJsonLike {
  id?: number; name?: string; school?: string; level?: number; manaCost?: number; range?: number;
  damage?: { min: number; max: number } | null; duration?: number; frequency?: number; radius?: number;
  areaDuration?: number; areaFrequency?: number; defensive?: boolean; effects?: string | null; effectsRaw?: string | null; castType?: string | null;
  effectSpeed?: number; [k: string]: unknown;
}
export type SpellTable = Record<string, SpellJsonLike>;

/** Tipo de cada magia por id (spells.json não traz o "Delivery System" decodificado). */
const KIND_BY_ID: Record<number, SpellKind> = {
  1: "bolt", 2: "ball", 3: "field", 4: "buff", 5: "bolt", 6: "field", 7: "field", 8: "buff", 9: "cone", 10: "bolt",
  11: "cone", 12: "buff", 13: "buff", 14: "field", 15: "field", 16: "bolt", 17: "wall", 18: "debuff", 19: "buff",
  20: "buff", 21: "buff", 22: "raise", 23: "teleport", 24: "heal", 25: "summon", 26: "drain", 27: "shield", 28: "debuff", 29: "debuff",
};

export const SPELL = {
  FireArrow: 1, Fireball: 2, WallOfFire: 3, ProtFire: 4, IceMissile: 5, PoisonCloud: 6, Blizzard: 7, ProtWater: 8,
  AcidStream: 9, Lightning: 10, PrismaticSpray: 11, Invisibility: 12, ProtAir: 13, Darkness: 14, Light: 15,
  StoneMissile: 16, WallOfEarth: 17, StoneCurse: 18, ProtEarth: 19, Bless: 20, Haste: 21, AnimateDead: 22,
  Teleport: 23, Heal: 24, Summon: 25, DrainLife: 26, Shield: 27, Curse: 28, Slow: 29,
} as const;

/**
 * Camada de efeito no terreno de cada magia de área ("Spell on Tile", parâmetro "Spell layer" das missões 93-96) [est]: o script mede 0 = fogo/gelo
 * (Wall of Fire, Blizzard) na 93, 2 = névoa (Poison Cloud) na 95 e 3 = parede de pedra (Wall of Earth) na 94; Darkness/Light ficam na camada 1.
 * O jogo guarda uma magia por camada e por célula; as camadas reais não foram decifradas do exe.
 */
export function spellLayer(id: number): number {
  switch (id) {
    case SPELL.WallOfEarth: return 3;
    case SPELL.PoisonCloud: return 2;
    case SPELL.Darkness: case SPELL.Light: return 1;
    default: return 0;
  }
}

/** Esfera da magia como o exe a guarda (definição[2]; unidade+0xa8 + 2 × esfera): 1 fogo, 2 água, 3 ar, 4 terra, 5 astral. */
export const SPHERE_INDEX: Record<string, number> = { fire: 1, water: 2, air: 3, earth: 4, astral: 5 };

/** As 22 colunas da tabela Spells de data.bin (a definição que o exe lê por 0x41e7e0: `BookSpellRec.def`) a partir da linha de
 *  spells.json (tools/data/derive.py: alcance < 0 → null, dano < 0 → sem `damage`, a coluna "item" não exportada → 0). */
export function spellDefColumns(j: SpellJsonLike): number[] {
  const n = (v: unknown, d = 0) => (typeof v === "number" ? v | 0 : d);
  const dmg = j.damage;
  return [
    n(j.level), n(j.manaCost), SPHERE_INDEX[String(j.school ?? "").toLowerCase()] ?? 0, 0, n(j.target), n(j.delivery), j.range == null ? -1 : n(j.range),
    n(j.effectSpeed), n(j.distribution), n(j.radius), n(j.areaAffect), n(j.areaDuration), n(j.areaFrequency), n(j.applyMethod), n(j.duration),
    n(j.frequency), dmg ? n(dmg.min) : -1, dmg ? n(dmg.max) : -1, j.defensive ? 1 : 0, n(j.skillOffset), n(j.scrollCost), n(j.bookCost),
  ];
}

/** Escala do poder [exe 0x5195b1]: k = poder/30 + 1. */
export function powerScale(power: number): number { return Math.max(0, power) / 30 + 1; }

/** Tiques do servidor do original por segundo: o exe monta as durações como `segundos × 16` [exe 0x5195b1/0x51bcbc] e o contador de tempo
 *  anda ~16/s (notes/combat-formulas.md). Converte durações do exe para segundos. */
export const EXE_TPS = 16;

/** Magnitude do efeito de cada magia pelo poder `p` (0..255) [exe 0x519db8, notes/combat-formulas.md §3]. */
export function spellMagnitude(id: number, p: number): number | undefined {
  switch (id) {
    case SPELL.ProtFire: case SPELL.ProtWater: case SPELL.ProtAir: case SPELL.ProtEarth: return Math.trunc(p / 2);   // 0x51b3fa
    case SPELL.Shield: return Math.trunc(p / 10) + 3;                                                                      // 0x51b4f9
    case SPELL.Haste: return Math.trunc(p / 15) + 1;                                                                       // 0x51b5fe
    case SPELL.Slow: return -(Math.trunc(p / 15) + 1);                                                                     // 0x51b61e
    case SPELL.Bless: case SPELL.Curse: return 20 + Math.trunc(4 * p / 5);                                                 // 0x51b894
    case SPELL.Light: return Math.trunc(p / 30) + 1;                                                                       // 0x51b2ae
    case SPELL.Darkness: return -1 - Math.trunc(p / 30);                                                                   // 0x51b353
    case SPELL.PoisonCloud: return Math.trunc(2 * (p / 45 + 1));                                                           // 0x51a27c (|health=-2| × k2)
    default: return undefined;
  }
}

/** Duração da Stone Curse em segundos [exe 0x51b723]: rand(int(p×15×16×m/100) × (100 − protTerra) div 100) tiques, m = 2 (lançada) ou 1 (item). */
export function stoneCurseTicksMax(p: number, earthProt: number, fromItem = false): number {
  const raw = Math.trunc(p * 15 * 16 * (fromItem ? 1 : 2) / 100) & 0xffff;
  return Math.trunc(raw * (100 - earthProt) / 100);
}

/** Alvos do Prismatic Spray [exe 0x519c04]: min(p div 20 + 2, 7). */
export function prismaticRays(p: number): number { return Math.min(Math.trunc(p / 20) + 2, 7); }

/** Lê "speed=+2: duration 30", "absorbtion=+5:duration 8,defence=-20:duration 8", "protectionFire=+30" → efeitos. */
export function parseEffects(text: string | null | undefined): { stat: string; value: number }[] {
  if (!text) return [];
  const out: { stat: string; value: number }[] = [];
  for (const m of String(text).matchAll(/([A-Za-z]+)\s*=\s*([+-]?\d+)/g)) out.push({ stat: m[1]!.toLowerCase(), value: Number(m[2]) });
  return out;
}

const STAT_TO_BUFF: Record<string, BuffKind> = {
  absorbtion: "absorption", absorption: "absorption", defence: "defense", defense: "defense", tohit: "attack", speed: "speed",
  scanrange: "sight", protectionfire: "resist.fire", protectionwater: "resist.water", protectionair: "resist.air",
  protectionearth: "resist.earth", protectionastral: "resist.astral",
};

/**
 * Monta a magia `id` com o poder `power`. Alcance = range + poder div 30 (Teleport: + poder div 3) [UA];
 * dano/cura = int(min × k)..int(max × k), k = poder/30 + 1 [UA]; duração = 1,025^poder × duration [UA];
 * área: duração = areaDuration + poder × 0,1 [UA], período = areaFrequency (mín. 0,5 s).
 * Magnitudes por poder [exe 0x519db8] em `spellMagnitude` (proteções, Shield, Haste/Slow, Bless/Curse, Light/Darkness, Poison Cloud);
 * os demais efeitos do texto de data.bin (Stone Curse: absorção/defesa) continuam × k [est]. Ver notes/combat-formulas.md.
 */
export function buildSpell(id: number, s: SpellJsonLike | undefined, power: number, opts: { free?: boolean } = {}): SpellDef {
  const p = Math.max(0, Math.round(power));
  const k = powerScale(p);
  const name = s?.name ?? `Spell ${id}`;
  const kind: SpellKind = KIND_BY_ID[id] ?? (s?.defensive ? "buff" : "bolt");
  const element = String(s?.school ?? "fire").toLowerCase();
  const dmg = s?.damage ?? (kind === "heal" ? { min: 8, max: 16 } : null);
  const baseRange = Number(s?.range ?? 6);
  // alcance [exe 0x5195db]: Teleport + p div 3; os outros + p div 30 só se o alcance de data.bin ≠ 0 (Shield/Summon ficam em 0)
  const range = kind === "teleport" ? Math.max(1, baseRange) + Math.floor(p / 3)
    : kind === "shield" || kind === "summon" || baseRange <= 0 ? 0
    : baseRange + Math.floor(p / 30);
  // poder do exe é um byte (0..255); acima disso (script: Stone Curse "permanente" com 32768) só a duração usa o valor cheio
  const pb = Math.min(255, p);
  const effects: SpellEffect[] = [];
  for (const e of parseEffects(s?.effects as string | undefined)) {
    const b = STAT_TO_BUFF[e.stat];
    if (!b) continue;
    let amount = e.value * k;
    if (b.startsWith("resist.")) amount = Math.min(100, amount);
    effects.push({ kind: b, amount: Math.round(amount * 100) / 100 });
  }
  // magnitudes REAIS por poder [exe 0x519db8] (substituem o valor do texto de data.bin, que o exe sobrescreve)
  const mag = spellMagnitude(id, pb);
  if (mag !== undefined) {
    const kindOf: Record<number, BuffKind> = {
      [SPELL.ProtFire]: "resist.fire", [SPELL.ProtWater]: "resist.water", [SPELL.ProtAir]: "resist.air", [SPELL.ProtEarth]: "resist.earth",
      [SPELL.Shield]: "absorption", [SPELL.Haste]: "speed", [SPELL.Slow]: "speed", [SPELL.Bless]: "bless", [SPELL.Curse]: "curse",
      [SPELL.Light]: "sight", [SPELL.Darkness]: "sight", [SPELL.PoisonCloud]: "poison",
    };
    effects.splice(0, effects.length, { kind: kindOf[id]!, amount: mag });
  }
  // Invisibility: quem tem "See invisible" × 10 ≥ poder ainda vê [est]
  if (id === SPELL.Invisibility) effects.push({ kind: "invisible", amount: Math.max(1, p) });
  if (id === SPELL.StoneCurse) effects.push({ kind: "stone", amount: 1 });
  if (id === SPELL.Shield && !effects.length) effects.push({ kind: "absorption", amount: Math.trunc(pb / 10) + 3 });
  const shieldAmount = effects.find(e => e.kind === "absorption")?.amount ?? 3;
  const defensive = !!s?.defensive;
  const target: SpellDef["target"] =
    kind === "shield" || kind === "summon" ? "self"
    : kind === "teleport" || kind === "field" || kind === "wall" || kind === "raise" ? "point"
    : kind === "heal" || (kind === "buff" && defensive) ? "friend"
    : "enemy";
  const areaDur = Number(s?.areaDuration ?? 0);
  // dano [exe 0x519635]: dmin = int(min × k) (byte), delta = int(max × k − dmin) (byte) → dmax = dmin + delta
  const kb = powerScale(pb);
  const dmin = dmg && dmg.min > 0 ? Math.trunc(dmg.min * kb) & 0xff : 0;
  const dmax = dmg ? dmin + (dmg.max > 0 ? Math.trunc(dmg.max * kb - dmin) & 0xff : 0) : 0;
  // duração [exe 0x5196d3]: Invisibility p s; Stone Curse sorteada na aplicação (aqui o máximo sem proteção); demais 1,025^p × dur;
  // sem "Spell Duration": área = areaDuration + int(p × 16/10)/16 s. Teto de 10 h para o poder do script (Stone Curse 32768, missão 96).
  const sd = Number(s?.duration || 0);
  const duration = id === SPELL.Invisibility ? pb
    : id === SPELL.StoneCurse ? (p > 255 ? 36000 : stoneCurseTicksMax(pb, 0) / EXE_TPS)
    : sd > 0 ? Math.min(36000, Math.trunc(Math.pow(1.025, p) * sd * EXE_TPS) / EXE_TPS)
    : Math.min(36000, Math.pow(1.025, p) * 10);
  const speedRaw = Number(s?.effectSpeed ?? 0);
  return {
    id: String(id), base: id, name, mana: opts.free ? 0 : Number(s?.manaCost ?? 5), range: Math.max(0, range), kind,
    min: kind === "shield" ? shieldAmount : dmin,
    max: kind === "shield" ? shieldAmount : dmax,
    element, level: Number(s?.level ?? 1),
    duration,
    power: p,
    radius: Number(s?.radius ?? 0),
    areaDuration: areaDur > 0 ? (areaDur * EXE_TPS + Math.trunc(pb * EXE_TPS / 10)) / EXE_TPS : 0,
    areaFrequency: 1, // [exe 0x517d6c]: área persistente age a cada 16 tiques (1 s); a coluna Area Effect Frequency não é lida
    effects, defensive, target,
    // velocidade do projétil = Spell Effect Speed/16 células/s (1/256 de célula por tique, 16 tiques/s) [exe 0x519b2c]
    speed: speedRaw > 0 ? speedRaw / EXE_TPS : kind === "ball" ? 24 : 12.5,
    flightTime: id === SPELL.Lightning || id === SPELL.PrismaticSpray ? 5 / EXE_TPS : undefined,
    distribution: Number(s?.distribution ?? 0) || undefined,
  };
}

/** Chave da magia nas regras do mundo (efeitos, áreas): o número real mesmo quando o id é `scroll:<item>`. */
export const spellKey = (s: SpellDef): string => String(s.base ?? s.id);

/** Magia usável como ataque (a IA ofensiva sorteia entre estas) [exe 0x57a769: magias conhecidas, mana suficiente, não defensivas]. */
export function isOffensive(s: SpellDef): boolean {
  if (s.defensive) return false;
  // Summon e Animate Dead também entram no sorteio (não defensivas): a criatura nasce perto de quem lança; o corpo levantado é o que estiver
  // na célula do alvo [exe 0x57a769 → 0x56c72b → 0x519db8]. Wall of Earth (17) também entraria, mas fica de fora [est, docs/GAPS.md].
  return s.kind === "bolt" || s.kind === "ball" || s.kind === "cone" || s.kind === "drain" || s.kind === "debuff" ||
    s.kind === "summon" || s.kind === "raise" ||
    (s.kind === "field" && (s.max > 0 || !!s.effects?.some(e => e.kind === "poison" || e.kind === "sight" && e.amount < 0)));
}

/** Escola → chave de proteção. */
export function resistKey(element: string): BuffKind { return `resist.${element}` as BuffKind; }
