/**
 * Comparador do TIQUE 0 do carregador de missão (etapa 9b; docs/briefings/ETAPA9B-CARREGADOR.md, notes/carregador.md).
 * Para cada missão com despejo do original (refs/oracle/load/<M>.json.gz: o carregador do exe Server_StartMap 0x4eb715 chamado no
 * Unicorn, tools/re/oracle/load_mission.py) monta a missão pelo NOSSO carregador (loader.startRun, como a MissionScene) e compara,
 * campo a campo, sem passo nenhum:
 *  - a visão plana do tickcmp (tick_compare.mts: origFields/ourFields, grupos, diplomacia), menos `rng`/`t16` (o carregador semeia o
 *    rand() pelo relógio, 0x4eb715 → Rand_SeedTimeGetTime; o nosso jogo semeia por conta própria);
 *  - o registro do exe por unidade: campos de andar (+0x1c0) e de IA (+0x1c4) pelos offsets de exe/recio.ts (+ IA+0x10/+0x20), os
 *    campos da unidade que o despejo traz (+0x43, +0x49, +0x4a, +0x50, +0x54, +0x8c, +0x94, +0x9a, +0x12c, regeneração, +0x138), o
 *    tipo (+0x20/+0x44/+0x45), o dono (+0x2c) e o livro (ids). Ponteiros viram `u<id>` (unidade), `s<id>` (magia do livro) ou `ptr`;
 *  - os bytes do MapRec ([0x670e48], 0xa4570 B): contagem por faixa (passo, máscara estática, dinâmica, resto);
 *  - os objetos de estrutura da carga 0x561422 (exe/structs.ts) na ordem da lista [[0x6044c4]+0x7c]+0: campos `est.*|s<id>`.
 * Unidades casadas por id: original = 0x6000 + id do .alm (o nosso `scriptId`); o herói pelo `hero` do despejo.
 *
 *   npm run loadcmp                       (na pasta game)  todas as missões com despejo
 *   npm run loadcmp -- 10,20              só essas          --show 10   os pares divergentes da missão 10
 *   --fields wimpy,ai.task                só esses campos   --no-map    sem o MapRec        --dump <arq>  todos os pares (JSONL)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { loadData, startRun } from "../../../game/src/sim/test/loader";
import { heroFromState, type OrigState } from "../../../game/src/sim/test/import_state";
import { AI_FIELDS, WALK_FIELDS, fieldsFromHex, type Field } from "../../../game/src/sim/exe/recio";
import type { Unit, World } from "../../../game/src/sim/world";
import { diffViews, fieldOf, unitOf, viewOrig, viewOurs, type Diff, type View } from "./tick_compare.mts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const ROOT = join(import.meta.dirname, "..", "..", "..");
const LOAD = join(ROOT, "refs", "oracle", "load");
const ID0 = 0x6000;

/** Campos da IA além dos que o importador lê (recio AI_FIELDS): alvos IA+0x10 e IA+0x20 (endereços). */
const AI_EXTRA: Field[] = [[0x10, 4, "f10"], [0x20, 4, "f20"]];
const AI_ALL = [...AI_FIELDS, ...AI_EXTRA];
/** IA+0x4c modo de recuo (0x57382c) e as magias de chance +0x7c / probabilidades +0x88 (i32[3]; 0x511959: prob × 0x147). */
const AI_ARR: Field[] = [[0x4c, 1, "f4c"], ...[0, 1, 2].map(i => [0x7c + 4 * i, 4, `f7c.${i}`] as Field), ...[0, 1, 2].map(i => [0x88 + 4 * i, 4, `f88.${i}`] as Field)];
function aiArrOurs(r: Unit["rec"]): Record<string, number> {
  const out: Record<string, number> = { "ai.f4c": r.ai.f4c };
  for (let i = 0; i < 3; i++) { out[`ai.f7c.${i}`] = r.ai.f7c[i]! >>> 0; out[`ai.f88.${i}`] = r.ai.f88[i]! >>> 0; }
  return out;
}
/** Campos de 4 bytes que guardam endereço (de unidade, de magia do livro ou outro objeto). */
const PTR_WALK = new Set(["chaseTarget", "f6c", "f90", "f98", "turning"]);
const PTR_AI = new Set(["f04", "f0c", "f10", "target", "f20", "f28", "f30", "f50", "f54", "f5c", "f60", "f94", "f98", "fac"]);

// ------------------------------------------------------------------------------------------------ registro do exe
interface Ctx { origAddr: Map<number, number>; origSpell: Map<number, number>; w: World; rev: Map<number, number> }

/** Valor de ponteiro normalizado: unidade → `u<id do original>`, magia do livro → `s<id>`, outro → `ptr`; 0 fica 0. */
function ptrOrig(c: Ctx, v: number): number | string {
  v >>>= 0;
  if (!v) return 0;
  const u = c.origAddr.get(v);
  if (u !== undefined) return `u${u}`;
  const s = c.origSpell.get(v);
  return s !== undefined ? `s${s}` : v < 0x10000 ? v : "ptr";
}
function ptrOurs(c: Ctx, v: number, u: Unit): number | string {
  v >>>= 0;
  if (!v) return 0;
  const t = c.w.unitByAddr(v);
  if (t) return `u${c.rev.get(t.id) ?? -t.id}`;
  const sp = u.rec.book.spells.find(s => s && (s.addr >>> 0) === v);
  return sp ? `s${sp.id}` : v < 0x10000 ? v : "ptr";
}

function exeOrig(o: Any, c: Ctx): Record<string, number | string> {
  const e = o.exe, out: Record<string, number | string> = {};
  if (!e) return out;
  const wf = fieldsFromHex(e.mv ?? "", WALK_FIELDS), af = fieldsFromHex(e.ai ?? "", AI_ALL);
  for (const [k, v] of Object.entries(wf)) out[`walk.${k}`] = PTR_WALK.has(k) ? ptrOrig(c, v) : v;
  for (const [k, v] of Object.entries(af)) out[`ai.${k}`] = PTR_AI.has(k) ? ptrOrig(c, v) : v;
  for (const [k, v] of Object.entries(fieldsFromHex(e.ai ?? "", AI_ARR))) out[`ai.${k}`] = v;
  Object.assign(out, {
    "u.f43": e.f43, "u.size": e.size, "u.kind": e.kind, "u.task": e.u50, "u.act": e.act, "u.speed": e.speed, "u.hp": e.hp, "u.mana": e.mana,
    "u.f12c": e.f12c, "t.f20": e.f20, "t.f44": e.f44, "t.f45": e.f45, "o.f2c": e.p2c, "u.f98": e.f98, "u.f9c": e.f9c, "u.f9e": e.f9e,
    "u.fa2": e.fa2, "u.fa3": e.fa3, "u.fde": e.fde, "u.fe2": e.fe2, "u.f138": e.f138, "u.f5c": ptrOrig(c, e.f5c ?? 0), "u.f64": ptrOrig(c, e.f64 ?? 0),
    "u.book": (e.book ?? []).map((b: [number, number]) => b[0]).join(","), "u.fx": (e.fx ?? []).length,
  });
  return out;
}

function exeOurs(u: Unit, c: Ctx): Record<string, number | string> {
  const r = u.rec, out: Record<string, number | string> = {};
  const w = r.walk as unknown as Record<string, number>, a = r.ai as unknown as Record<string, number>;
  for (const [, , k] of WALK_FIELDS) out[`walk.${k}`] = PTR_WALK.has(k) ? ptrOurs(c, w[k] ?? 0, u) : (w[k] ?? 0);
  for (const [, , k] of AI_ALL) out[`ai.${k}`] = PTR_AI.has(k) ? ptrOurs(c, a[k] ?? 0, u) : (a[k] ?? 0);
  Object.assign(out, aiArrOurs(r));
  Object.assign(out, {
    "u.f43": r.f43, "u.size": r.size, "u.kind": r.kind, "u.task": r.task, "u.act": r.act, "u.speed": r.speed, "u.hp": r.f94, "u.mana": r.mana,
    "u.f12c": r.attackRange, "t.f20": r.type.stats.f20, "t.f44": r.type.stats.speedByte, "t.f45": r.type.stats.f45, "o.f2c": r.owner.f2c,
    "u.f98": r.f98, "u.f9c": r.f9c, "u.f9e": r.f9e, "u.fa2": r.fa2, "u.fa3": r.fa3, "u.fde": r.fde, "u.fe2": r.fe2, "u.f138": r.f138 >>> 0,
    "u.f5c": ptrOurs(c, r.f5c, u), "u.f64": ptrOurs(c, (r as Any).f64?.addr ?? (r as Any).f64 ?? 0, u),
    "u.book": r.book.spells.filter(s => s).map(s => s!.id).join(","), "u.fx": r.fx.values().length,
  });
  return out;
}

/** Nº de passos do LCG do CRT de `a` até `b` (até 100 000), null se não chega. */
function lcgSteps(a: number, b: number): number | null {
  let s = a >>> 0;
  for (let n = 0; n <= 100000; n++) { if (s === (b >>> 0)) return n; s = (Math.imul(s, 214013) + 2531011) >>> 0; }
  return null;
}

// ------------------------------------------------------------------------------------------------ MapRec
const MAP_BANDS: [string, number, number][] = [["map.passo", 0, 0x10000], ["map.mascara", 0x10000, 0x20000], ["map.dinamica", 0x20000, 0x30000], ["map.resto", 0x30000, 0xa4570]];
/** Bytes do MapRec fora da comparação, por motivo (construtor 0x54d2d9 e callees): ponteiros (vtables, heap, globais, o próprio mapa) que
 *  o nosso modelo não tem como endereço; os 4 cronômetros de perfil 0x55f290 (QueryPerformanceFrequency do arnês: não é estado de jogo);
 *  o OccRec corrente +0x5402c (rascunho: cópia da última consulta de ocupação, refeita antes de cada uso — a última da carga do original
 *  é a de uma unidade do mapa, a nossa a do nosso herói); a contagem do CMap de ocupação (+0x54090) vai à parte, pelo nosso objeto. */
const MAP_MASKED: [string, number, number][] = [
  ["ptr", 0x5400c, 8],            // 0x52b19a: vtable do objeto do anel e do CList dele
  ["rascunho", 0x5402c, 0x3c],    // OccRec corrente (0x54f84c)
  ["ptr", 0x54068, 4],            // 0x5420f0: vtable
  ["ptr", 0x54084, 8],            // 0x55f360: vtable, tabela de baldes
  ["mfc", 0x54090, 4],            // m_nCount (comparado pelo nosso CMap)
  ["ptr", 0x54094, 8],            // m_pFreeList, m_pBlocks
  ["ptr", 0x5859c, 12],           // 0x567300: &globais 0x6ca2b8/bc/c0
  ["ptr", 0x58d80, 4],            // mundo
  ["perfil", 0x58dc8, 0xc0],      // 0x55f290 × 4
  ["ptr", 0x92ec8, 4],            // visão +0x3a008: o mapa
  ["ptr", 0x944dc, 4],            // 0x553d51: o arquivo do mapa
  ["ptr", 0xa44f4, 4],            // 0x55f7f0: vtable
  ["ptr", 0xa4510, 4],            // 0x5420f0: vtable
  ["ptr", 0xa456c, 4],            // ponteiro do arquivo do mapa
];
const MASKED = new Set<number>();
for (const [, a, n] of MAP_MASKED) for (let i = 0; i < n; i++) MASKED.add(a + i);
function mapDiff(st: Any, w: World, hero: Unit): Diff[] {
  const run = st.exe?.mem?.[0];
  if (!run || run[0] !== 0) return [];
  const hex: string = run[1], mem = w.exe.mem, out: Diff[] = [];
  // o nosso herói (o despejo da carga não tem herói): a célula dele nas máscaras e o registro de ocupação que ela ganhou
  const hc = hero.alive ? (hero.cy << 8) | hero.cx : -1;
  const heroCells = new Set(hc >= 0 ? [0x10000 + hc, 0x20000 + hc] : []);
  for (const [name, a, b] of MAP_BANDS) {
    let n = 0, first = -1;
    for (let i = a; i < b && i * 2 < hex.length; i++) {
      if (MASKED.has(i) || heroCells.has(i)) continue;
      if (parseInt(hex.substr(i * 2, 2), 16) !== mem[i]) { n++; if (first < 0) first = i; }
    }
    if (n) out.push({ key: `${name}|${first.toString(16)}`, orig: `${n} B`, ours: `1.º +0x${first.toString(16)}` });
  }
  const oc = w.exe.occ.count - (hc >= 0 && (parseInt(hex.substr((0x10000 + hc) * 2, 2), 16) & 0x20) === 0 && (mem[0x10000 + hc]! & 0x20) !== 0 ? 1 : 0);
  const ocO = (st.exe?.occ?.count as number | undefined) ?? new DataView(Buffer.from(hex.substr(0x54090 * 2, 8), "hex").buffer).getInt32(0, true);
  if (oc !== ocO) out.push({ key: "map.ocupacao|count", orig: ocO, ours: oc });
  return out;
}

/** --show: os trechos do MapRec que diferem (deslocamento, bytes do original, nossos). */
function mapRuns(st: Any, w: World, max = 40): string[] {
  const hex: string = st.exe?.mem?.[0]?.[1] ?? "", mem = w.exe.mem, out: string[] = [];
  for (let i = 0; i < mem.length && i * 2 < hex.length && out.length < max; i++) {
    if (parseInt(hex.substr(i * 2, 2), 16) === mem[i]) continue;
    let e = i;
    while (e + 1 < mem.length && e - i < 15 && parseInt(hex.substr((e + 1) * 2, 2), 16) !== mem[e + 1]) e++;
    out.push(`+0x${i.toString(16)}: o=${hex.substr(i * 2, (e - i + 1) * 2)} n=${Buffer.from(mem.subarray(i, e + 1)).toString("hex")}`);
    i = e;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ estruturas (F2 item 12 D0)
/** Os objetos de estrutura da carga 0x561422 (exe/structs.ts) na ordem da lista [[0x6044c4]+0x7c]+0, campo a campo: chave
 *  `est.<campo>|s<id>` (id = +8, o do .alm). Ponteiros: o dono +0x14 pelo id do jogador, a linha de Buildings +0x3c só presente/ausente. */
function structsOrig(st: Any): Map<string, number | string> {
  const out = new Map<string, number | string>(), list: Any[] = st.exe?.struct_objs ?? [];
  out.set("est.count|", list.length);
  list.forEach((o, i) => {
    const b = Buffer.from(o.b, "hex"), mo = Buffer.from(o.mo ?? "", "hex"), id = b.readUInt32LE(8), k = `|s${id}`;
    const f: Record<string, number | string> = {
      ord: i, vt: b.readUInt32LE(0), f04: b.readUInt32LE(4), fe: b.readUInt16LE(0xe), pl: o.pl ?? 0, f18: b.readUInt16LE(0x18), f1c: b.readUInt32LE(0x1c),
      def: b.readUInt32LE(0x3c) ? 1 : 0, f40: b[0x40]!, hp: b.readInt16LE(0x42), hpMax: b.readInt16LE(0x44), f48: b[0x48]!, w: b[0x60]!, h: b[0x61]!,
      f64: b.readUInt32LE(0x64), f68: b.readUInt32LE(0x68),
      "mo.x": mo[0] ?? -1, "mo.y": mo[1] ?? -1, "mo.cell": mo.length >= 4 ? mo.readUInt16LE(2) : -1, "mo.fx": mo[4] ?? -1, "mo.fy": mo[5] ?? -1,
    };
    if (b.length >= 0x70) f.f6c = b.readInt32LE(0x6c);
    if (b.length >= 0xc4) for (let j = 0x70; j < 0xc4; j += 4) f[`shop${j.toString(16)}`] = b.readInt32LE(j);
    if (b.length >= 0xec) { for (let j = 0xc4; j < 0xd4; j += 4) f[`inn${j.toString(16)}`] = b.readInt32LE(j); f.innd4 = b.readInt16LE(0xd4); f.innd8 = b.readInt32LE(0xd8); }
    for (const [n, v] of Object.entries(f)) out.set(`est.${n}${k}`, v);
  });
  return out;
}
function structsOurs(w: World): Map<string, number | string> {
  const out = new Map<string, number | string>(), list = w.exeWorld.structList.values();
  out.set("est.count|", list.length);
  list.forEach((a, i) => {
    const s = w.exe.structs.get(a >>> 0);
    if (!s) { out.set(`est.ord|a${a}`, i); return; }
    const k = `|s${s.f08 >>> 0}`, mo = s.mapObj;
    const f: Record<string, number | string> = {
      ord: i, vt: s.vtbl >>> 0, f04: s.f04 >>> 0, fe: s.fe & 0xffff, pl: s.owner ? (s.owner.f04 << 16) >> 16 : 0, f18: s.f18 & 0xffff, f1c: s.f1c >>> 0,
      def: s.def ? 1 : 0, f40: s.f40 & 0xff, hp: (s.hp << 16) >> 16, hpMax: (s.hpMax << 16) >> 16, f48: s.f48 & 0xff, w: s.width & 0xff, h: s.height & 0xff,
      f64: s.cellMask >>> 0, f68: s.placeMask >>> 0, "mo.x": mo.x, "mo.y": mo.y, "mo.cell": mo.cell, "mo.fx": mo.fx, "mo.fy": mo.fy,
    };
    if (s.vtbl !== 0x5d1268) f.f6c = s.f6c | 0;
    if (s.shop) for (let j = 0x70; j < 0xc4; j += 4) f[`shop${j.toString(16)}`] = s.shop[(j - 0x70) / 4]!;
    if (s.inn) { for (let j = 0xc4; j < 0xd4; j += 4) f[`inn${j.toString(16)}`] = s.inn[(j - 0xc4) / 4]!; f.innd4 = s.inn[4]!; f.innd8 = s.inn[5]!; }
    for (const [n, v] of Object.entries(f)) out.set(`est.${n}${k}`, v);
  });
  return out;
}

// ------------------------------------------------------------------------------------------------ uma missão
interface Result { m: number; pairs: number; diffs: Diff[]; units: number; matched: number }

async function one(m: number, opt: Opts): Promise<Result> {
  const st = JSON.parse(gunzipSync(readFileSync(join(LOAD, `${m}.json.gz`))).toString("utf8")) as Any;
  for (const u of st.units) { u.range = u.attack_range; u.book = (u.exe?.book ?? []).map((b: [number, number]) => ({ id: b[0], mana: 0 })); }
  const data = await loadData(m);
  // a semente da carga do original (o rand() antes do 1.º sorteio de 0x4eb715): o nosso carregador tem de sortear a mesma sequência
  const lr = st.load_rand as { seed0: number | null; draws: number } | undefined;
  const r = startRun(data, heroFromState(st as OrigState), undefined, { seed: lr?.seed0 ?? undefined });
  const w = r.b.world;
  // os campos do registro que o motor sincroniza no começo de cada passo (World.step: exeSyncWorld + syncCombat — livro, IA+0x7c/+0x88,
  // dono, listas): o estado que o 1.º passo vê
  w.syncRecs();
  // casamento por id: 0x6000 + id do .alm. O despejo da carga não tem herói (o cliente o junta depois de 0x4eb715): o `hero` dele é uma
  // unidade do mapa (a que read_state escolhe) e casa como as outras
  const idmap = new Map<number, number>();
  const byScript = new Map<number, Unit>();
  for (const u of w.units) if (u !== r.b.hero && u.scriptId) byScript.set(u.scriptId, u);
  for (const o of st.units as Any[]) {
    const u = o.id >= ID0 ? byScript.get(o.id - ID0) : undefined;
    if (u) idmap.set(o.id, u.id);
  }
  const rev = new Map<number, number>([...idmap].map(([o, n]) => [n, o]));
  const c: Ctx = { w, rev, origAddr: new Map(), origSpell: new Map() };
  for (const o of st.units as Any[]) if (o.exe) { c.origAddr.set(o.exe.a >>> 0, o.id); for (const [id, a] of o.exe.book ?? []) c.origSpell.set(a >>> 0, id); }
  // visão plana do tickcmp + registro do exe
  const vo: View = viewOrig(st, idmap, w), vn: View = viewOurs(w, st, st, idmap, rev);
  for (const k of ["rng|", "t16|"]) { vo.delete(k); vn.delete(k); }
  for (const o of st.units as Any[]) {
    const n = idmap.get(o.id), u = n !== undefined ? w.get(n) : undefined;
    if (!u || !o.exe) continue;
    for (const [k, v] of Object.entries(exeOrig(o, c))) vo.set(`${k}|${o.id}`, v);
    for (const [k, v] of Object.entries(exeOurs(u, c))) vn.set(`${k}|${o.id}`, v);
  }
  // os objetos de estrutura (despejos com `struct_objs`; F2 item 12 D0)
  if (st.exe?.struct_objs) { for (const [k, v] of structsOrig(st)) vo.set(k, v); for (const [k, v] of structsOurs(w)) vn.set(k, v); }
  // o herói não é do carregador: o servidor novo de 0x48ab76 não o tem (o cliente o junta depois de 0x4eb715) — o nosso fica fora
  vn.delete(`alive|n${r.b.hero.id}`);
  // sorteios da carga: os do original (load_mission.py conta) × os nossos até o fim do startRun, menos o do nosso herói (1, World.spawn),
  // que o original sorteia só quando o cliente o junta, depois de 0x4eb715
  if (lr?.seed0 != null) { vo.set("rng|carga", lr.draws); vn.set("rng|carga", (lcgSteps(lr.seed0, w.rng.state) ?? -1) - 1); }
  const diffs = diffViews(vo, vn, null, opt.fields);
  if (opt.map) diffs.push(...mapDiff(st, w, r.b.hero).filter(d => !opt.fields || opt.fields.has(fieldOf(d.key))));
  if (opt.show === m && opt.map) for (const l of mapRuns(st, w)) console.log(`    MapRec ${l}`);
  return { m, pairs: new Set([...vo.keys(), ...vn.keys()]).size, diffs, units: st.units.length, matched: idmap.size };
}

// ------------------------------------------------------------------------------------------------ relatório
interface Opts { fields: Set<string> | null; map: boolean; show: number | null; dump?: string }

function missions(sel: string | undefined): number[] {
  if (sel) return sel.split(",").map(Number);
  if (!existsSync(LOAD)) return [];
  return readdirSync(LOAD).filter(f => /^\d+\.json\.gz$/.test(f)).map(f => parseInt(f)).sort((a, b) => a - b);
}

async function main(): Promise<void> {
  const a = process.argv.slice(2);
  const arg = (k: string): string | undefined => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const opt: Opts = { fields: arg("--fields") ? new Set(arg("--fields")!.split(",")) : null, map: !a.includes("--no-map"),
    show: arg("--show") !== undefined ? Number(arg("--show")) : null, dump: arg("--dump") };
  const sel = a.find(x => /^\d+(,\d+)*$/.test(x) && a[a.indexOf(x) - 1] !== "--show");
  const ms = missions(sel);
  if (!ms.length) { console.log(`sem despejos em ${LOAD}: rode tools/re/oracle/load_mission.py --all`); process.exitCode = 1; return; }
  if (opt.dump) writeFileSync(opt.dump, "");
  const byField = new Map<string, { miss: Set<number>; n: number; ex: string }>();
  let exact = 0, pairs = 0, bad = 0;
  console.log("missão  unidades  casadas   pares  divergentes  1.º campo");
  for (const m of ms) {
    const res = await one(m, opt);
    pairs += res.pairs; bad += res.diffs.length;
    if (!res.diffs.length) exact++;
    const fc = new Map<string, number>();
    for (const d of res.diffs) {
      const f = fieldOf(d.key);
      fc.set(f, (fc.get(f) ?? 0) + 1);
      const e = byField.get(f) ?? { miss: new Set<number>(), n: 0, ex: `m${m} ${unitOf(d.key)}: o=${d.orig} n=${d.ours}` };
      e.miss.add(m); e.n++; byField.set(f, e);
      if (opt.dump) appendFileSync(opt.dump, JSON.stringify({ m, k: d.key, o: d.orig, n: d.ours }) + "\n");
    }
    const top = [...fc].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([f, n]) => `${f}×${n}`).join(" ");
    console.log(`${String(m).padStart(6)}  ${String(res.units).padStart(8)}  ${String(res.matched).padStart(7)}  ${String(res.pairs).padStart(6)}  ${String(res.diffs.length).padStart(11)}  ${top}`);
    if (opt.show === m) for (const d of res.diffs.slice(0, 400)) console.log(`    ${fieldOf(d.key).padEnd(18)} ${unitOf(d.key).padEnd(16)} o=${String(d.orig).slice(0, 40).padEnd(24)} n=${String(d.ours).slice(0, 40)}`);
  }
  console.log(`\nTIQUE 0 EXATO: ${exact} de ${ms.length} missões; pares idênticos ${(100 * (pairs - bad) / Math.max(1, pairs)).toFixed(2)} % (${pairs - bad}/${pairs})`);
  console.log("campos que mais divergem (missões, pares, exemplo):");
  for (const [f, e] of [...byField].sort((x, y) => y[1].miss.size - x[1].miss.size || y[1].n - x[1].n).slice(0, 40)) {
    console.log(`  ${f.padEnd(18)} ${String(e.miss.size).padStart(3)} ${String(e.n).padStart(6)}   ${e.ex}`);
  }
}

void main();
