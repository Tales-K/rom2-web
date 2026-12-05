/**
 * Ponte da criação portada das unidades do mapa (sim/exe/create.ts: 0x511959 monstro, 0x5145d1 humano) para o motor: o registro
 * criado do modelo cru (unit-templates.json `raw`/`rawItems`) vira os `UnitStats` (que `World.syncCombat` escreve de volta no registro a
 * cada tique) e os campos do registro que o motor não reescreve (atributos, bônus, experiência) passam à unidade criada.
 * Etapa 9b, lote 2 (notes/carregador.md); medido com `npm run loadcmp`.
 */
import type { CompanionCarry } from "../campaign/types";
import { createFromTemplate, heroCreate, type CreateTemplate, type HeroSheet } from "../sim/exe/create";
import { fn_0x51c3e4, unitRecompute } from "../sim/exe/effects";
import { fn_0x512638 } from "../sim/exe/create";
import { packAddItem, packNew } from "../sim/exe/sack";
import { itemFromKey, packEntries, unitBody } from "../sim/itemkey";
import { fn_0x523913, itemById } from "../sim/exe/items";
import { UnitRec, type ItemRec, type WorldRec } from "../sim/exe/types";
import type { TemplateJson } from "../sim/stats";
import type { UnitStats } from "../sim/types";

const WTYPE = [undefined, "blade", "axe", "bludgeon", "pike", "shooting"] as const;
const SCHOOLS = ["fire", "water", "air", "earth", "astral"] as const;
const s16 = (v: number) => (v << 16) >> 16;

export interface CreatedUnit { rec: UnitRec; stats: UnitStats }

/** O registro de uma unidade de modelo pela criação portada, e os `UnitStats` dele sobre `base` (statsFor). Sem modelo cru: null. */
export function createMapUnit(wd: WorldRec, tpl: TemplateJson | undefined, base: UnitStats): CreatedUnit | null {
  const raw = tpl?.raw as number[] | undefined, rawItems = tpl?.rawItems as string[] | undefined;
  if (!tpl || !Array.isArray(raw) || !Array.isArray(rawItems)) return null;
  const human = tpl.kind === "human" || tpl.kind === "hero";
  const t: CreateTemplate = { name: String(tpl.template ?? ""), raw, rawItems };
  const rec = new UnitRec();
  const created = createFromTemplate(wd, rec, t, human);   // os itens pelo nome dos textos do modelo (exe/items.ts)
  const st = recStats(rec, base);
  // livro: o do modelo (máscara; humanos só com mana) — as magias de chance ficam em `procSpells` (o livro espelhado as junta)
  const mask = raw[0x38]! >>> 0;
  if (human || (mask !== 0 && mask !== 0xffffffff && raw.length > 0x37)) st.spellIds = created.book;
  else delete st.spellIds;
  if (!st.spellIds?.length) delete st.spellIds;
  return { rec, stats: st };
}

/** O herói da ficha pela criação portada (0x4ea6ab: o modelo "Start_XX" com herói = 1 e a ficha por cima; sim/exe/create.ts
 *  `heroCreate`). Os `UnitStats` saem do registro sobre `base` (o livro é o do herói, fora daqui). Sem modelo cru: null. */
export function createHeroUnit(wd: WorldRec, tpl: TemplateJson | undefined, base: UnitStats, sheet: HeroSheet, skill: (exp: number) => number): CreatedUnit | null {
  const raw = tpl?.raw as number[] | undefined;
  if (!tpl || !Array.isArray(raw)) return null;
  const rec = new UnitRec();
  heroCreate(wd, rec, { name: String(tpl.template ?? ""), raw, rawItems: [] }, sheet, skill);
  // a entrada no mapa (pacote 4, 0x4f2c83) refaz o registro de andar (+0x1c0) com o Unit_Construct 0x551346: o giro +0xa volta a 0x10
  // (o original começa com giro 16 e velocidade 19: m10_start_s1; o 0x51366b só o iguala à velocidade no recálculo seguinte)
  rec.walk.turnRate = 0x10;
  return { rec, stats: recStats(rec, base) };
}

/** Igles/Dina de volta à missão seguinte (campaign/types.ts `CompanionCarry`; exe 0x4ebd5f): por cima do registro recém-criado do
 *  modelo, a experiência +0x23c, o total +0x130, as habilidades-base +0x116 (e as atuais, que o recálculo refaz delas) e os abates
 *  +0x1a8; o livro refeito pelo novo poder (0x51c3e4, como na subida de nível do 0x5128cb), o recálculo vtable+0x58 (0x51366b: vida e
 *  mana máx. pelo nível = log(+0x130 / 5000 + 1)) e vida e mana cheias (0x4ebd5f: +0x94 = +0x96, +0x9a = +0x9c). */
export function applyCompanionCarry(wd: WorldRec, rec: UnitRec, c: CompanionCarry): void {
  rec.f23c.set(c.exp);
  rec.f130 = c.total | 0;
  rec.skBase.set(c.sk);
  for (let i = 1; i < 6; i++) rec.dmg.sk[i] = rec.skBase[i]!;
  rec.kills = c.kills.map(k => k >>> 0);
  // os itens (o registro inteiro fica no exe): o modelo foi criado sem os dele (`spawnFromTemplate`), estes entram pela vtable+0x44
  // (0x512638, como a criação veste os do modelo) e a mochila nova recebe os carregados (Pack_AddItem empilha), como na ficha do herói
  if (c.body) for (const e of c.body) { const it = itemFromKey(wd, e.key); if (it !== null) fn_0x512638(wd, rec, it, {}); }
  if (c.pack) {
    rec.f7c = packNew(wd);
    for (const e of c.pack) for (let k = 0; k < Math.max(1, e.count); k++) packAddItem(wd, rec.f7c, itemFromKey(wd, e.id));
  }
  if (rec.hasBook) fn_0x51c3e4(rec);
  unitRecompute(wd, rec);
  rec.f94 = rec.f96;
  rec.mana = rec.f9c;
}

/** O que a missão deixou no registro do companheiro (o inverso de `applyCompanionCarry`). */
export function companionCarryOf(wd: WorldRec, rec: UnitRec): CompanionCarry {
  return { exp: [...rec.f23c], total: rec.f130 | 0, sk: [...rec.skBase], kills: rec.kills.map(k => k >>> 0), body: unitBody(rec), pack: packEntries(wd, rec.f7c) };
}

/** Item vestido do herói: o id (0x4fbf01) e os efeitos do texto `spec` ("castSpell=Fire_Arrow:20,…", 0x523913) — [est] o pacote do
 *  perfil (0x4ea6ab) traz o id e a lista de efeitos de cada item; aqui os do estado do jogo. null: id sem fábrica. */
export function heroItem(wd: WorldRec, id: number, spec: string): ItemRec | null {
  const it = itemById(wd, id & 0xffff);
  if (it !== null && 0 < spec.length) fn_0x523913(wd, it, spec);
  return it;
}

/** Os `UnitStats` (o que o motor e a interface leem) a partir do registro do exe, sobre `base`. */
export function recStats(rec: UnitRec, base: UnitStats): UnitStats {
  const d = rec.dmg, st: UnitStats = { ...base };
  st.health = Math.max(1, s16(rec.f96));
  st.mana = Math.max(0, s16(rec.f9c));
  st.healthRegen = s16(rec.f98); st.manaRegen = s16(rec.f9e);
  st.speed = s16(rec.speed) / 16; st.turnSpeed = rec.walk.turnRate & 0xff;
  st.sight = s16(rec.fa4) / 256;   // +0xa4 = visão × 256 (o byte +0xa5 é a parte inteira; a fração vem do 0x51366b no herói)
  st.attack = s16(d.atk);
  st.damage = { min: d.dmin & 0xff, max: (d.dmin & 0xff) + (d.dadd & 0xff) };
  st.defense = s16(rec.fbe); st.absorption = s16(rec.fc0);
  st.resist = { fire: s16(rec.prot[1]!), water: s16(rec.prot[2]!), air: s16(rec.prot[3]!), earth: s16(rec.prot[4]!), astral: s16(rec.prot[5]!) };
  st.resistPhysical = Object.fromEntries(WTYPE.slice(1).map((k, i) => [k!, rec.resist[i + 1]!]));
  st.elemental = d.elA0 || d.elA1 || d.elB0 || d.elB1 || d.elK ? { aBase: d.elA0, aRange: d.elA1, bBase: d.elB0, bRange: d.elB1, element: d.elK } : undefined;
  st.attackType = WTYPE[d.wtype & 0xff];
  st.charge = rec.f134; st.relax = rec.f135;
  st.range = Math.max(1, rec.attackRange & 0xff);
  st.alwaysHit = (rec.f4c & 0x10) !== 0;
  st.seeInvisible = rec.ai.f71; st.withdraw = rec.ai.f40; st.wimpy = rec.ai.f44;
  st.mind = s16(rec.f88); st.reaction = s16(rec.f86);
  st.magicSkills = Object.fromEntries(SCHOOLS.map((k, i) => [k, s16(d.sk[i + 1]!)]));
  return st;
}

/** Os campos do registro criado que o motor não reescreve a partir dos `UnitStats` (atributos, bônus de itens, experiência, modelo). */
export function applyCreatedRec(dst: UnitRec, src: UnitRec): void {
  dst.f84 = src.f84; dst.f88 = src.f88; dst.f8a = src.f8a;
  dst.f8e = src.f8e; dst.f90 = src.f90; dst.f92 = src.f92;
  dst.skBase.set(src.skBase); dst.f130 = src.f130; dst.f1c = src.f1c; dst.f4b = src.f4b; dst.f0c = src.f0c; dst.f14c = src.f14c;
  dst.f23c.set(src.f23c);
  dst.fd4 = src.fd4; dst.fd5 = src.fd5; dst.fd6 = src.fd6; dst.fd7 = src.fd7; dst.fd8 = src.fd8; dst.fda = src.fda; dst.fdc = src.fdc;
  dst.fde = src.fde; dst.fe0 = src.fe0; dst.fe2 = src.fe2; dst.fe4 = src.fe4;
  dst.fa4 = src.fa4;   // visão × 256 (0x51366b no herói: a fração que o `World` só reescreve no byte alto +0xa5)
  Object.assign(dst.bdmg, { ...src.bdmg, sk: dst.bdmg.sk }); dst.bdmg.sk.set(src.bdmg.sk);
  Object.assign(dst.bdef, { ...src.bdef, prot: dst.bdef.prot, resist: dst.bdef.resist }); dst.bdef.prot.set(src.bdef.prot); dst.bdef.resist.set(src.bdef.resist);
  dst.ai.f4c = src.ai.f4c;
  dst.ai.f7c.set(src.ai.f7c); dst.ai.f88.set(src.ai.f88);
  // os vestidos (+0x74 arma, +0x78 escudo, +0x208.. os lugares do corpo) da criação nova; o item em uso +0x68 que era a arma passa à nova
  if (dst.f68 !== null && dst.f68 === dst.f74) dst.f68 = src.f74;
  dst.f74 = src.f74; dst.f78 = src.f78; dst.slots = [...src.slots];
  dst.vtbl = src.vtbl;   // monstro 0x5d0eb0 × humano 0x5d0fb8 pelo bit 0x10 do modelo (a catapulta, modelo 26, é monstro)
}

/** O carregador 0x561bf9 depois da criação (e da vtable+0x58): vida máx. (+0x22 da unidade do .alm) e vida (+0x20), −1 (ausente no
 *  JSON) = as do modelo; numa unidade humana (bit 0x10) com as duas iguais valem as do modelo. Devolve a vida inicial. */
export function applyAlmHealth(c: CreatedUnit, human: boolean, hp: number | undefined, maxHp: number | undefined): number {
  let h = hp ?? -1, mh = maxHp ?? -1;
  if (human && mh !== -1 && mh === h) { h = -1; mh = -1; }
  if (mh !== -1) c.rec.f96 = s16(mh);
  c.rec.f94 = h === -1 ? c.rec.f96 : s16(h);
  c.stats.health = Math.max(1, s16(c.rec.f96));
  return s16(c.rec.f94);
}
