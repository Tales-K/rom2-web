/**
 * Prova da porta sim/exe/spells.ts, etapa 8b lote 3 (a aplicação Spell_Apply 0x519db8 e os objetos de magia: Spell_Instance 0x5195b1,
 * Unit_AddHeal 0x510484, 0x543130, 0x5238c5, Spell_ProjectileDist 0x516aae, 0x54feae/0x54ff06, os construtores 0x51e505/0x543040/0x5178d4/
 * 0x518d1e, a lista do mundo 0x52c279 e os métodos 0x518efd/0x542d00/0x517949/0x51e65b; Spell_Release 0x519d7f) contra os pares do
 * oráculo (tools/re/oracle/fnprobe.py), com o arnês de exe_recon.ts: retorno, sorteios, unidades tocadas, os objetos de magia (campos,
 * objeto de mapa, dano) e a lista [[0x6044c4]+0x7c]+4, e a magia do livro (+9/+0xe/+0xf/+0x10). Os `case` de Spell_Apply fora da
 * porta (gancho `spellApply`: NotPorted 0x519db8) contam à parte. Lote 5: os `case` de carga "Effect" e a SpellArea (0x517c1a, 0x517cfe,
 * 0x518681, 0x5183a2, 0x518024, 0x518594, 0x55a8f8, 0x542d50) pelos pares sintéticos de tools/re/oracle/synth_spells.py (pasta
 * refs/oracle/pairs/synth_m10_mage). Rodar em game/:
 *   npx tsx src/sim/test/exe_spells.ts            (EXE_SPELLS_ONLY=0x519db8,... para só algumas)
 */
import {
  fn_0x517949, fn_0x518024, fn_0x518d1e, fn_0x518efd, fn_0x51e65b, fn_0x52c279, fn_0x5238c5, fn_0x542d50, fn_0x543130, fn_0x54feae,
  fn_0x51e65bStruct, fn_0x5201b2, fn_0x54fca8, fn_0x54ff06, fn_0x552079, fn_0x55a8f8, fn_0x579d62, spellApply, spellAreaProgressive, spellPrismaticSpray, spellPrismaticTargets, spellAreaApplyAll, spellAreaConstruct, spellAreaHitCell, spellAreaHitStructure, spellAreaMarkCells, spellAreaProcess, spellAreaUnmark,
  spellAttachToTarget, spellDamageObject, spellFireDamageObj, spellInstance, spellProjectileDist, spellRelease, unitAddHeal,
} from "../exe/spells";
import type { CombatHooks } from "../exe/combat";
import { fn_0x5131ef, unitXpOnHit } from "../exe/xp";
import { VT_DIRECT_DAMAGE, VT_POINT_EFFECT, VT_SPELL_AREA, VT_TRANSPORT, type BookSpellRec, type SpellObjRec, type UnitRec, type WorldRec } from "../exe/types";
import {
  A, AL, EAX, M, U, checkFields, checkSpellWorld, ctx, done, eq, finView, itemFrom, mapObjFrom, packMapObj, payloadFrom, ptrListFrom, runPairs, runS, spellFrom, spellObjFrom,
  worldRec, type CallMem, type Check, type Ctx, type Field, type Pair, type Rec,
} from "./exe_recon";

/** Mapa/caminho do exe: [0x670e48]; mundo: [0x66832c]. */
const MAP_PTR = 0x670e48, WORLD_PTR = 0x66832c;
/** Experiência (0x513128/0x5131ef): motor antigo, escritas fora da conferência (exe_recon.ts checkUnit). */
const H: CombatHooks = { xpOnHit: () => { /* nada */ }, xpOnCast: () => { /* nada */ } };
/** Com a experiência portada (exe/xp.ts: 0x513128 e a subida de nível 0x5128cb → vtable+0x58): a cena da Fireball (synth_m10_fire)
 *  sobe o nível do mago (+0x96 +1 em t=235). */
const HX = (w: WorldRec): CombatHooks => {
  const h: CombatHooks = { xpOnHit: (a, t, dmg, p3) => unitXpOnHit(w, a, t, dmg, p3, h), xpOnCast: (r, t, id) => fn_0x5131ef(w, r, t, id, h) };
  return h;
};
/** NotPorted esperado: os `case` de Spell_Apply fora da porta (gancho `spellApply` do motor antigo) e o dano no prédio. */
const HOOKED = new Set(["0x519db8"]);

/** Mundo com o mapa remontado (as unidades por endereço: quem lançou +0x44/+0x3c, o alvo +0x48). */
const world = (c: Ctx, w?: number): WorldRec => {
  // o mundo [0x66832c] (ou `this`, no thiscall do mundo) e o mapa de [0x670e48] ou, sem ele no par, o do mundo +0xa50
  // (Spell_PrismaticTargets: a visão do grupo; como exe_think.ts)
  const wa = w ?? c.cm.u32(WORLD_PTR);
  return worldRec(c, wa, M(c, c.cm.has(MAP_PTR) || !c.cm.has(wa + 0xa50) ? c.cm.u32(MAP_PTR) : c.cm.u32(wa + 0xa50)));
};
const SPELL_FIELDS: Field[] = [[0x08, 1, "id"], [0x09, 1, "range"], [0x0a, 1, "f0a"], [0x0c, 2, "cost", true], [0x0e, 1, "f0e"], [0x0f, 1, "f0f"], [0x10, 2, "f10", true]];
/** `runS` + a magia do livro igual ao original. */
const runSp = (f: (c: Ctx, d: Pair, s: BookSpellRec) => number | null, ret?: (v: number) => number): Check => (d: Pair, cm: CallMem) => {
  const c = ctx(d, cm), s = spellFrom(cm, d.this);
  return done(c, f(c, d, s), ret) ?? checkSpellWorld(c) ?? checkFields(cm, s.addr, s as unknown as Rec, SPELL_FIELDS, "magia");
};
const T = (c: Ctx, a: number) => (a === 0 ? null : U(c, a));
/** A magia `this` é a do livro de quem lança (um objeto só, como no jogo): o recálculo do livro (0x51c3e4, depois de uma subida de nível
 *  dentro do lançamento) a refaz e a conferência lê a mesma (synth_m10_drain_mage: o alcance 11 → 7 do original). */
function bookAlias(u: UnitRec, s: BookSpellRec): UnitRec {
  const i = u.book.spells.findIndex(x => x !== null && (x.addr >>> 0) === (s.addr >>> 0));
  if (i >= 0) u.book.spells[i] = s;
  return u;
}
/** o objeto é um prédio (vtable 0x5d1268/0x5d1228: Map_ObjectAtCell 0x559b7f) */
const isBuilding = (c: Ctx, a: number): boolean => { const v = c.cm.u32(a) >>> 0; return v === 0x5d1268 || v === 0x5d1228; };
/** o objeto `this` de um método chamado pelo despacho virtual (a vtable foi lida pelo chamador) */
function obj(c: Ctx, w: WorldRec, a: number, vt: number): SpellObjRec {
  const o = spellObjFrom(c.cm, a, vt);
  w.spellObjs.set(o.addr, o);
  // a área da Fireball (+0xc = 2): a cópia 0x51e5db de SpellArea_HitCell não lê a vtable da carga +0x48, que é Effect_DirectDamage
  // (Spell_Apply: dano com distribuição 3), e o arnês não leria o dano dela
  if (vt === VT_SPELL_AREA && (o.fc & 0xffff) === 2 && o.f48 !== 0 && !c.cm.has(o.f48)) w.payloads.set(o.f48 >>> 0, payloadFrom(c.cm, o.f48, VT_DIRECT_DAMAGE));
  return o;
}

const CHECKS: Record<string, Check> = {
  "0x543130": runS((c, d) => fn_0x543130(U(c, d.this)), AL),
  "0x5195b1": runSp((_c, d, s) => { spellInstance(s, d.args[0]! & 0xff); return null; }),
  "0x510484": runS((c, d) => { unitAddHeal(U(c, d.this), (A(d, 0) << 16) >> 16, H); return null; }),
  "0x5238c5": (d, cm) => {
    const c = ctx(d, cm), e = fn_0x5238c5(itemFrom(cm, d.this)!);
    return done(c, null) ?? eq("achou", e ? 1 : 0, d.eax ? 1 : 0) ?? (e ? eq("+0x42", e.f42, (cm.u16(d.eax + 0x42) << 16) >> 16) : null);
  },
  "0x516aae": runS((c, d) => spellProjectileDist(mapObjFrom(c.cm, A(d, 0)), mapObjFrom(c.cm, A(d, 1))), EAX),
  "0x54feae": (d, cm) => {
    const c = ctx(d, cm), o = mapObjFrom(cm, d.this), before = packMapObj(o);
    const r = fn_0x54feae(o, mapObjFrom(cm, A(d, 0)));
    return done(c, null) ?? cm.checkRecord(d.this, before, packMapObj(r)) ?? eq("retorno", d.this, d.eax >>> 0);
  },
  "0x54ff06": (d, cm) => {
    const c = ctx(d, cm), o = mapObjFrom(cm, d.this), before = packMapObj(o);
    fn_0x54ff06(o, mapObjFrom(cm, A(d, 0)));
    return done(c, null) ?? cm.checkRecord(d.this, before, packMapObj(o));
  },
  "0x51e505": runS((c, d) => { const w = world(c); return spellDamageObject(w).addr; }, (v) => v >>> 0),
  "0x543040": runS((c, d) => { const w = world(c); spellFireDamageObj(w.payloadAt(d.this), A(d, 0), A(d, 1)); return null; }),
  "0x5178d4": runS((c, d) => { const w = world(c); return spellAttachToTarget(w, w.payloadAt(A(d, 0)), U(c, A(d, 1))).addr; }, (v) => v >>> 0),
  "0x518d1e": runS((c, d) => { const w = world(c); return fn_0x518d1e(w, w.spellObjAt(A(d, 0)), mapObjFrom(c.cm, A(d, 1)), A(d, 2)).addr; }, (v) => v >>> 0),
  "0x518efd": runS((c, d) => { const w = world(c); fn_0x518efd(w, obj(c, w, d.this, VT_TRANSPORT)); return null; }),
  "0x542d00": runS((c, d) => { const w = world(c); fn_0x517949(w, obj(c, w, d.this, VT_POINT_EFFECT), H); return null; }),
  "0x517949": runS((c, d) => { const w = world(c); fn_0x517949(w, obj(c, w, d.this, VT_POINT_EFFECT), H); return null; }),
  "0x51e65b": runS((c, d) => {
    const w = world(c), p = payloadFrom(c.cm, d.this, VT_DIRECT_DAMAGE);
    w.payloads.set(p.addr, p);
    if (isBuilding(c, A(d, 0))) fn_0x51e65bStruct(w, p, w.map.structAt(A(d, 0)), HX(w));   // o prédio da ocupação +0xc (0x5201b2)
    else fn_0x51e65b(w, p, U(c, A(d, 0)), HX(w));
    return null;
  }),
  "0x52c279": runS((c, d) => {
    // `this` = o contentor [[0x6044c4]+0x7c]+4 (lista em +4), passado pelo chamador
    const w = world(c);
    c.spellListAddr = d.this + 4;
    w.lists.spellObjs = ptrListFrom(c.cm, c.spellListAddr);
    fn_0x52c279(w, H);
    return null;
  }),
  // lote 5: SpellArea (pares sintéticos: tools/re/oracle/synth_spells.py)
  "0x517c1a": runS((c, d) => { const w = world(c); return spellAreaConstruct(w, w.payloadAt(A(d, 0)), mapObjFrom(c.cm, A(d, 1)), A(d, 2) & 0xff).addr; }, (v) => v >>> 0),
  "0x517cfe": runS((c, d) => { const w = world(c); spellAreaProcess(w, obj(c, w, d.this, VT_SPELL_AREA), H); return null; }),
  "0x518681": runS((c, d) => {
    const w = world(c), o = obj(c, w, d.this, VT_SPELL_AREA);
    if (A(d, 0) !== 0 && isBuilding(c, A(d, 0))) spellAreaHitStructure(w, o, w.map.structAt(A(d, 0)), HX(w));
    else spellAreaHitCell(w, o, T(c, A(d, 0)), HX(w));
    return null;
  }),
  "0x5183a2": runS((c, d) => { const w = world(c); spellAreaMarkCells(w, obj(c, w, d.this, VT_SPELL_AREA), H); return null; }),
  "0x518024": runS((c, d) => { const w = world(c); fn_0x518024(w, obj(c, w, d.this, VT_SPELL_AREA), H); return null; }),
  "0x518594": runS((c, d) => { const w = world(c); spellAreaUnmark(w, obj(c, w, d.this, VT_SPELL_AREA), H); return null; }),
  "0x55a8f8": runS((c, d) => { const w = worldRec(c, c.cm.u32(WORLD_PTR), M(c, d.this)); return fn_0x55a8f8(w.map, obj(c, w, A(d, 0), VT_SPELL_AREA), A(d, 1) & 0xffff, A(d, 2)); }, (v) => v >>> 0),
  // lote B: a explosão da Fireball (pares sintéticos: synth_spells.py --scene fire, pasta synth_m10_fire); 0x51e5db (a cópia na pilha)
  // conta dentro de 0x518681
  "0x518833": runS((c, d) => { const w = world(c); spellAreaApplyAll(w, obj(c, w, d.this, VT_SPELL_AREA), HX(w)); return null; }),
  "0x552079": runS((c, d) => { const w = worldRec(c, c.cm.u32(WORLD_PTR), M(c, d.this)); return fn_0x552079(w.map, A(d, 0) & 0xffff); }, (v) => v >>> 0),
  "0x542d50": runS((c, d) => { const w = world(c); fn_0x542d50(w, obj(c, w, d.this, VT_SPELL_AREA)); return null; }),
  // área progressiva (Blizzard/Acid Stream; pares sintéticos: synth_spells.py --scene bliz, pasta synth_m10_bliz)
  "0x51806c": runS((c, d) => {
    // o 0x54fca8 lê o mapa do objeto da carga (+0x48 → +0x10 → +8); quando todas as células batem na borda, o [0x670e48] nem é lido
    const p = c.cm.u32(d.this + 0x48), mo = p && c.cm.has(p + 0x10) ? c.cm.u32(p + 0x10) : 0;
    const w = c.cm.has(MAP_PTR) || !mo || !c.cm.has(mo + 8) ? world(c) : worldRec(c, c.cm.u32(WORLD_PTR), M(c, c.cm.u32(mo + 8)));
    spellAreaProgressive(w, obj(c, w, d.this, VT_SPELL_AREA), HX(w));
    return null;
  }),
  "0x54fca8": (d, cm) => {
    // o mapa é o do objeto (+8), não o [0x670e48] (o par não o lê)
    const c = ctx(d, cm), o = mapObjFrom(cm, d.this), before = packMapObj(o);
    const w = worldRec(c, 0, M(c, cm.u32(d.this + 8)));
    const r = fn_0x54fca8(w, o, A(d, 0) & 0xff, A(d, 1) & 0xff) ? 1 : 0;
    return done(c, null) ?? cm.checkRecord(d.this, before, packMapObj(o)) ?? eq("retorno", r, d.eax & 0xff);
  },
  // Prismatic Spray (pares do m110_join: tools/re/oracle/join_pairs.py, pasta m110_prism; e synth_spells.py --scene prism)
  "0x519c04": runSp((c, d, s) => { const w = world(c); spellPrismaticSpray(w, s, U(c, A(d, 0)), T(c, A(d, 1)), HX(w)); return null; }),
  "0x579ddf": runS((c, d) => {
    // a lista `param_3` é local de 0x519c04 (0x53c410: CList na pilha); o par confere as escritas nela pelos nós
    const w = world(c, d.this), l = ptrListFrom(c.cm, A(d, 2));
    spellPrismaticTargets(w, U(c, A(d, 0)), T(c, A(d, 1)), l, A(d, 3) & 0xff, A(d, 4) & 0xff);
    return null;
  }),
  "0x579d62": runS((c, d) => fn_0x579d62(world(c, d.this), U(c, A(d, 0)), U(c, A(d, 1))), (v) => v & 0xffff),
  // o dano no prédio (#94; synth_spells.py --scene bldg, pasta synth_m10_bldg): `this` = o prédio, o dano = a carga +0x48
  "0x5201b2": runS((c, d) => {
    const w = world(c), s = w.map.structAt(d.this);
    return fn_0x5201b2(w, s, A(d, 0) === 0 ? null : payloadFrom(c.cm, A(d, 0) - 0x48, VT_DIRECT_DAMAGE).dmg);
  }, EAX),
  "0x519db8": runSp((c, d, s) => { const w = world(c); spellApply(w, s, bookAlias(U(c, A(d, 0)), s), T(c, A(d, 1)), A(d, 2) & 0xff, A(d, 3) & 0xff, HX(w)); return null; }),
  "0x519d7f": runSp((c, d, s) => { spellRelease(world(c), s, U(c, A(d, 0)), T(c, A(d, 1)), H); return null; }),
};
void finView;

runPairs("exe_spells", CHECKS, HOOKED, "EXE_SPELLS_ONLY");
