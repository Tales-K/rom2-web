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
  spellAttachToTarget, spellDamageObject, spellFireDamageObj, spellInstance, spellProjectileDist, spellRelease, unitAddHeal, fn_0x510089,
} from "../exe/spells";
import { fn_0x4f8d90 } from "../exe/ids";
import { randInclusive } from "../exe/rand";
import { scriptSpellOnTile, scriptSpellOnUnit, scriptTileSpellDuration, scriptUnitSpellDuration } from "../exe/script";
import { fn_0x4f0832, fn_0x4f06ac, fn_0x4f086f, serverWorldTick } from "../exe/trap";
import type { CombatHooks } from "../exe/combat";
import { fn_0x5131ef, unitXpOnHit } from "../exe/xp";
import { VT_DIRECT_DAMAGE, VT_POINT_EFFECT, VT_SPELL_AREA, VT_TRANSPORT, type BookSpellRec, type SpellObjRec, type UnitRec, type WorldRec } from "../exe/types";
import type { CListPtr } from "../exe/mfc";
import {
  A, AL, EAX, M, U, PAIRS, existsSync, join, readFileSync, readdirSync, unitFrom, checkFields, checkSpellWorld, ctx, done, eq, finView, itemFrom, mapObjFrom, packMapObj, payloadFrom, ptrListFrom, runPairs, RUN, runS, spellFrom, spellObjFrom,
  worldRec, CallMem, type Check, type Ctx, type Field, type Pair, type Rec, AI_FIELDS, UNIT_FIELDS, WALK_FIELDS, checkMapObj, checkPtrList,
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

/** Summon (Spell_Apply 0x19; synth_spells.py --scene summon): o objeto que o 0x50e173 com o nome devolveu, pelo estado FINAL do par
 *  dele (o 0x50e173 nomeado é a 2.ª chamada depois do Spell_Apply, seq + 2, no mesmo tique), entra pelo gancho `summonCreate` com o 2.º
 *  sorteio do rumo (0x50e2b6); o que a porta faz depois (a colocação 0x510089, as listas, o dono, +0x148, o grupo novo, o Guard) é
 *  conferido contra o estado final do Spell_Apply. O grupo novo (new 0x50, 0x5a1e92) tem o endereço do par (unidade+0x70 no fim). */
const NAMED_CREATE = new Map<string, Pair>();
for (const ep of existsSync(PAIRS) ? readdirSync(PAIRS) : []) {
  const f = join(PAIRS, ep, "0x50e173.jsonl");
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split(String.fromCharCode(10))) if (line) { const d = JSON.parse(line) as Pair; NAMED_CREATE.set(`${ep}:${d.t}:${d.seq}:${d.this}`, d); }
}
/** O 0x50e173 nomeado do Summon/Animate Dead: no objeto novo é o 2.º depois do Spell_Apply (seq + 1 é o sem nome do 0x50dc2b, no mesmo
 *  objeto); no reaproveitado de [0x672f64] (synth_m10_reuse) não há o `new` e ele é o seq + 1. */
function createAt(d: Pair, k: number): Pair | undefined {
  for (const [key, v] of NAMED_CREATE) if (key.startsWith(`${RUN.ep}:${d.t}:${d.seq + k}:`)) return v;
  return undefined;
}
function namedCreateOf(d: Pair): Pair | undefined {
  const a = createAt(d, 1), b = createAt(d, 2);
  return a && b && a.this === b.this ? b : a;
}
/** O par do Summon com o "antes" do objeto novo = o estado final do 0x50e173 nomeado (o que a porta recebe do gancho): o `checkUnit` acha
 *  os sub-registros (andar, IA) pelos ponteiros do "antes", que num objeto criado na chamada não existem. Escritas byte a byte. */
function afterCreate(d: Pair, p: Pair): [Pair, CallMem] {
  const fin = new Map<number, number>();
  for (const [a, n, v] of p.reads) for (let i = 0; i < n; i++) fin.set(a + i, Math.floor(v / 2 ** (8 * i)) & 0xff);
  for (const [a, n, , af] of p.writes) for (let i = 0; i < n; i++) fin.set(a + i, Math.floor(af / 2 ** (8 * i)) & 0xff);
  // o que o construtor (0x50dc2b) escreveu e o 0x50e173 nomeado não tocou: no objeto novo e nos sub-objetos dele (objeto de mapa +0x10,
  // andar +0x1c0, IA +0x1c4, o grupo novo +0x70 e os dados dele +0x3c), "antes" = o valor final (a porta tem de chegar a ele)
  const after = new Map<number, number>();
  for (const [a, n, , af] of d.writes) for (let i = 0; i < n; i++) after.set(a + i, Math.floor(af / 2 ** (8 * i)) & 0xff);
  const u32 = (a: number) => [0, 1, 2, 3].reduce((v, i) => v | ((after.get(a + i) ?? fin.get(a + i) ?? 0) << (8 * i)), 0) >>> 0;
  const g = u32(p.this + 0x70);
  const regions: [number, number][] = [[p.this, 0x208], [u32(p.this + 0x10), 0xc], [u32(p.this + 0x1c0), 0xb4], [u32(p.this + 0x1c4), 0xb8], [g, 0x50],
    [u32(g + 0x3c), 0x60]];
  const isNew = (a: number) => regions.some(([b, n]) => b !== 0 && a >= b && a < b + n);
  const writes: Pair["writes"] = [], reads: Pair["reads"] = [...d.reads];
  // as escritas em sequência viram uma por byte (o 1.º "antes", o último "depois")
  const first = new Map<number, number>();
  for (const [a, n, b] of d.writes) for (let i = 0; i < n; i++) if (!first.has(a + i)) first.set(a + i, Math.floor(b / 2 ** (8 * i)) & 0xff);
  // o objeto reaproveitado de [0x672f64] (sem o 0x50e173 sem nome antes) existia: o que a porta lê dele antes do 0x50e173 fica no
  // "antes" verdadeiro — o +0x13c do laço do reaproveitamento e, no Animate Dead do próprio corpo, o tipo +0xe e a célula do objeto de
  // mapa (+0x10: x, y, célula) da busca do corpo
  const readFirst = new Set<number>();
  if (createAt(d, 2)?.this !== p.this) {
    const want = [p.this + 0xe, p.this + 0xf, p.this + 0x13c, ...[0, 1, 2, 3].map(i => u32(p.this + 0x10) + i)];
    for (const [a, n] of d.reads) for (let i = 0; i < n; i++) if (want.includes(a + i)) readFirst.add(a + i);
  }
  for (const [a, b] of first) {
    const ab = after.get(a)!, i = 0;
    const bb = readFirst.has(a) ? b : fin.get(a + i) ?? (isNew(a + i) ? ab : b);
    // no objeto novo, o byte que já estava no valor final antes da parte da porta não é escrita dela: vira leitura
    if (bb === ab && (fin.has(a + i) || isNew(a + i))) reads.push([a + i, 1, ab]);
    else writes.push([a + i, 1, bb, ab] as Pair["writes"][number]);
  }
  const d2 = { ...d, reads, writes } as Pair;
  return [d2, new CallMem(d2)];
}
function summonHooks(c: Ctx, w: WorldRec, d: Pair): CombatHooks {
  const h = HX(w);
  h.summonCreate = (_name, _caster, reuse) => {
    const p = namedCreateOf(d);
    if (!p) throw new Error("Summon: sem o par do 0x50e173 nomeado");
    // o objeto reaproveitado é o do 0x50e173 (sem ele, o novo: o 0x50e173 sem nome no mesmo objeto antes)
    const fresh = createAt(d, 2)?.this === p.this;
    if (fresh ? reuse !== 0 : reuse !== p.this) throw new Error(`Summon: reaproveitado ${reuse.toString(16)} × ${fresh ? "objeto novo" : p.this.toString(16)}`);
    const fin = new CallMem({ ...p, reads: [...p.reads, ...p.writes.map(([a, n, , af]) => [a, n, af] as [number, number, number])], writes: [] });
    randInclusive(w, 0x80, 0x50e2b6);
    c.memo.delete(p.this >>> 0);   // o reaproveitado: o registro refeito toma o lugar do remontado do "antes" (como no mundo)
    const u = unitFrom(fin, p.this, c.memo);
    w.map.units.set(u.addr, u);
    const ga = [0, 1, 2, 3].reduce((v, i) => v | ((c.cm.fin.get(p!.this + 0x70 + i) ?? 0) << (8 * i)), 0) >>> 0;
    w.allocGroupAddr = () => ga;
    return u;
  };
  // 0x52b246: +4 = 0x4f8d90() — o mundo o dá no `summonPlaced` (exe/ids.ts); aqui também, pelo mapa de bits [0x6c9628] remontado do par
  // (exe_recon `worldRec`; `checkSacks` confere as palavras escritas)
  h.summonPlaced = (u) => { u.f04 = fn_0x4f8d90(w); };
  return h;
}

/** A unidade-fantasma das armadilhas (0x4f06ac; synth_spells.py --scene trap, pasta synth_m10_trap): a porta cria o registro inteiro
 *  (o `new` 0x208, o livro 0x1c e a magia 0x14 com os endereços do par) e ele é conferido contra a memória final do original nos campos
 *  espelhados (unidade, andar, IA, objeto de mapa, golpe), a magia (+8/+9/+0xa/+0xc e a definição), o livro (o CArray até o id) e a
 *  lista [[0x6044c4]+0x7c]+0x2c. O que o construtor escreve fora do espelho (+0x80 CString do nome, +0x154 memset, +0x194.., as listas
 *  +0x1c8/+0x1e4 vazias, +0x1a8, +0x204) não é conferido. */
function trapCheck(run: (w: WorldRec, d: Pair) => UnitRec): Check {
  return (d: Pair, cm: CallMem) => {
    const c = ctx(d, cm), f = finView(cm);
    const w = worldRec(c, 0, M(c, cm.u32(MAP_PTR)));
    const reg = d.this >>> 0, tail = f.u32(reg + 0x2c + 8), ph = f.u32(tail + 8);
    const allocs = [ph, f.u32(ph + 0x140), f.u32(ph + 0x64)];
    w.allocObj = () => { const a = allocs.shift(); if (a === undefined) throw new Error("new: o par não alocou mais objetos"); return a; };
    w.phantoms = ptrListFrom(cm, reg + 0x2c);
    const u = run(w, d);
    if ((u.addr >>> 0) !== ph) return eq("fantasma", u.addr >>> 0, ph);
    const book = f.u32(ph + 0x140), sp = f.u32(ph + 0x64), id = f.u8(sp + 8), s = u.book.spells[id];
    return eq("rand(): sorteios", c.rng!.n, d.nrand) ?? eq("rand(): semente final", c.rng!.state, d.rng1 >>> 0)
      ?? checkFields(cm, ph, u as unknown as Rec, UNIT_FIELDS, "fantasma")
      ?? checkFields(cm, f.u32(ph + 0x1c0), u.walk as unknown as Rec, WALK_FIELDS, "andar")
      ?? checkFields(cm, f.u32(ph + 0x1c4), u.ai as unknown as Rec, AI_FIELDS, "ia")
      ?? checkMapObj(cm, f.u32(ph + 0x10), u.mapObj)
      ?? cm.checkRecord(ph + 0xa6, new Uint8Array(0x16), packDmgAll(u))
      ?? eq("dono (+0x14)", u.owner.addr >>> 0, f.u32(ph + 0x14))
      ?? eq("livro: tamanho", u.book.spells.length, f.u32(book + 0xc) | 0)
      ?? (u.book.spells.some((x, i) => (x === null) !== (f.u32(f.u32(book + 8) + 4 * i) === 0)) ? "livro: slots diferentes" : null)
      ?? (s ? checkFields(cm, sp, s as unknown as Rec, SPELL_FIELDS, "magia") ?? (spellFrom(finCm(cm), sp).def.join() === s.def.join() ? null : `magia.def: porta ${s.def.join()} ≠ original ${spellFrom(finCm(cm), sp).def.join()}`) : "magia fora do livro")
      ?? checkPtrList(cm, reg + 0x2c, w.phantoms, "lista +0x2c");
  };
}
/** os 0x16 bytes do golpe +0xa6 (o toHit, as habilidades +0xa8.. e o resto) */
function packDmgAll(u: UnitRec): Uint8Array {
  const b = new Uint8Array(0x16), d = u.dmg;
  b[0] = d.atk & 0xff; b[1] = (d.atk >> 8) & 0xff;
  for (let i = 0; i < 6; i++) { b[2 + 2 * i] = d.sk[i]! & 0xff; b[3 + 2 * i] = (d.sk[i]! >> 8) & 0xff; }
  b[0xe] = d.dmin; b[0xf] = d.dadd; b[0x10] = d.wtype; b[0x11] = d.elA0; b[0x12] = d.elA1; b[0x13] = d.elB0; b[0x14] = d.elB1; b[0x15] = d.elK;
  return b;
}
/** a memória final do par como a inicial (para remontar o que a chamada criou) */
function finCm(cm: CallMem): CallMem {
  const d = { reads: [...cm.fin].map(([a, v]) => [a, 1, v] as [number, number, number]), writes: [] } as unknown as Pair;
  return new CallMem(d);
}

/** Valor do script (despachante 0x574955; thiscall no mundo): o resultado vai para this + 4·(+0 do registro) + 0xc784. */
const scriptValue = (f: (c: Ctx, w: WorldRec, r: number) => number): Check => (d, cm) => {
  const c = ctx(d, cm), w = world(c, d.this), r = A(d, 0);
  const v = f(c, w, r);
  return done(c, null) ?? checkSpellWorld(c) ?? eq("valor em +0xc784", v, finView(cm).u32(d.this + cm.u32(r) * 4 + 0xc784));
};

const CHECKS: Record<string, Check> = {
  "0x4f06ac": trapCheck((w, d) => fn_0x4f06ac(w, A(d, 0) & 0xff, A(d, 1) & 0xff, A(d, 2) & 0xff, A(d, 3) & 0xffff)),
  "0x4f0832": trapCheck((w, d) => {
    const t = unitFrom(new CallMem(d), A(d, 2), new Map());
    w.map.units.set(t.addr, t);
    return fn_0x4f0832(w, A(d, 0) & 0xff, A(d, 1) & 0xff, t, A(d, 3) & 0xff, A(d, 4) & 0xffff);
  }),
  "0x4f086f": trapCheck((w, d) => fn_0x4f086f(w, A(d, 0) & 0xff, A(d, 1) & 0xff, A(d, 2) & 0xff, A(d, 3) & 0xff, A(d, 4) & 0xff, A(d, 5) & 0xffff)),
  "0x510089": runS((c, d) => fn_0x510089(world(c), U(c, d.this), A(d, 0) & 0xff, A(d, 1) & 0xff, A(d, 2) & 0xff), EAX),
  "0x543130": runS((c, d) => fn_0x543130(U(c, d.this)), AL),
  "0x5195b1": runSp((_c, d, s) => { spellInstance(s, d.args[0]! & 0xff); return null; }),
  "0x510484": runS((c, d) => { unitAddHeal(world(c), U(c, d.this), (A(d, 0) << 16) >> 16, H); return null; }),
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
  // Server_WorldTick (fastcall; ECX = o registro [[0x6044c4]+0x7c]): as fantasmas da lista +0x2c com a máquina 0x50f12c (as que acabam
  // saem e são destruídas: a memória liberada não é conferida) e os objetos de magia de +4 (0x52c279)
  "0x4f04cf": (d, cm) => {
    const c = ctx(d, cm), w = world(c), reg = d.this >>> 0;
    c.spellListAddr = c.cm.u32(reg + 4) + 4;
    w.lists.spellObjs = ptrListFrom(c.cm, c.spellListAddr);
    w.phantoms = ptrListFrom(c.cm, reg + 0x2c);
    const before = w.phantoms.values();
    serverWorldTick(w, HX(w));
    const left = new Set(w.phantoms.values());
    for (const a of before) if (!left.has(a)) c.memo.delete(a >>> 0);
    return done(c, null) ?? checkSpellWorld(c) ?? checkPtrList(c.cm, reg + 0x2c, w.phantoms, "lista +0x2c");
  },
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
  "0x519db8": (d, cm) => {
    let last: [Ctx, WorldRec] | null = null;
    const run = runSp((c, d, s) => {
      const w = world(c);
      last = [c, w];
      spellApply(w, s, bookAlias(U(c, A(d, 0)), s), T(c, A(d, 1)), A(d, 2) & 0xff, A(d, 3) & 0xff, ((s.id & 0xff) === 0x19 || (s.id & 0xff) === 0x16) ? summonHooks(c, w, d) : HX(w));
      return null;
    });
    const sid = cm.u8(d.this + 8) & 0xff, p = sid === 0x19 || sid === 0x16 ? namedCreateOf(d) : undefined;
    const e = p ? run(...afterCreate(d, p)) : run(d, cm);
    if (e || !p || !last) return e;
    // Summon/Animate Dead: as três listas do contentor [0x68d2dc] (+4 todas, +0x24 = [0x672f64]+4 criadas por magia, +0x44 cadáveres)
    // (a lista em que o original não escreveu — cabeçalho de 0x10 bytes intocado — fica igual à do "antes": o reaproveitado não volta à
    // [0x672f64])
    const [c, w] = last as [Ctx, WorldRec], uc = c.cm.u32(0x68d2dc);
    const list = (hdr: number, l: CListPtr, what: string): string | null => {
      if (Array.from({ length: 0x10 }, (_, i) => hdr + i).some(a => c.cm.written.has(a))) return checkPtrList(c.cm, hdr, l, what);
      const was = ptrListFrom(c.cm, hdr).values().join(), got = l.values().join();
      return was === got ? null : `${what}: porta [${got}] ≠ original intocada [${was}]`;
    };
    return uc === 0 ? null : list(uc + 4, w.lists.all, "contentor+4") ?? list(uc + 0x24, w.lists.magic, "[0x672f64]+4")
      ?? list(uc + 0x44, w.lists.corpses, "cadáveres +0x44");
  },
  "0x519d7f": runSp((c, d, s) => { spellRelease(world(c), s, U(c, A(d, 0)), T(c, A(d, 1)), H); return null; }),
  // o script (item 8 da F2; tools/re/oracle/script_pairs.py, pastas m<missão>_script): `this` = o mundo (+0xa50 o mapa), o argumento =
  // o registro do valor/ação (+8 + 4·k os parâmetros, +0x5c a unidade)
  "0x5777d3": scriptValue((c, w, r) => scriptSpellOnTile(w, c.cm.u32(r + 8), c.cm.u32(r + 0xc), c.cm.u32(r + 0x10))),
  "0x577857": scriptValue((c, _w, r) => scriptSpellOnUnit(U(c, c.cm.u32(r + 0x5c)), c.cm.u32(r + 8))),
  "0x578696": (d, cm) => {
    const c = ctx(d, cm), w = world(c, d.this), r = A(d, 0);
    // as vagas da célula só recebem SpellArea (0x55a8f8, chamado só por SpellArea_Process 0x517cfe): o +0x50 delas é conferido
    w.spellObjAt = (a: number) => w.spellObjs.get(a >>> 0) ?? obj(c, w, a, VT_SPELL_AREA);
    scriptTileSpellDuration(w, c.cm.u32(r + 8), c.cm.u32(r + 0xc), c.cm.u32(r + 0x10), c.cm.u16(r + 0x14));
    return done(c, null) ?? checkSpellWorld(c);
  },
  "0x57871f": (d, cm) => {
    const c = ctx(d, cm), w = world(c), r = A(d, 0);
    scriptUnitSpellDuration(w, U(c, c.cm.u32(r + 0x5c)), c.cm.u32(r + 8), c.cm.u16(r + 0xc));
    return done(c, null) ?? checkSpellWorld(c);
  },
};
void finView;

runPairs("exe_spells", CHECKS, HOOKED, "EXE_SPELLS_ONLY");
