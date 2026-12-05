/**
 * Entrada e saída dos registros espelhados (não é porta): leitura dos bytes despejados pelo oráculo (tools/re/oracle/dump_ticks.py,
 * campo `exe` do estado por tique) e o formato compacto dos registros no save (sim/snapshot.ts). Os campos vão pelo offset e
 * tamanho do original, como em types.ts.
 */
import { CellStructRec, ItemRec } from "./types";
import { CListWord, type CMapAssoc, CMapShortOcc } from "./mfc";
import type { MapRec, UnitRec } from "./types";

export type Field = [off: number, size: 1 | 2 | 4, key: string, signed?: boolean];
export const WALK_FIELDS: Field[] = [
  [0x00, 1, "dir"], [0x01, 1, "dirTarget"], [0x05, 1, "passMask"], [0x06, 2, "nextCell"], [0x09, 1, "f09"], [0x0a, 1, "turnRate"],
  [0x6c, 4, "f6c"], [0x70, 2, "stepFrom"], [0x72, 2, "f72"], [0x74, 2, "dest"], [0x76, 2, "f76"], [0x78, 1, "f78"],
  [0x7c, 4, "chaseTarget"], [0x80, 2, "footCell"], [0x82, 1, "f82"], [0x83, 1, "f83"], [0x84, 1, "f84"], [0x85, 1, "f85"],
  [0x86, 1, "f86"], [0x87, 1, "f87"], [0x88, 1, "f88"], [0x89, 1, "f89"], [0x8a, 2, "f8a"], [0x8c, 2, "f8c"], [0x90, 4, "f90"],
  [0x94, 2, "f94"], [0x96, 2, "f96"], [0x98, 4, "f98"], [0x9c, 1, "f9c"], [0x9d, 1, "f9d"], [0xa0, 4, "turning"],
  [0xa4, 1, "turnTicks"], [0xa8, 2, "stepSpeed"], [0xaa, 2, "stepTicks"], [0xac, 2, "stepTick"], [0xae, 2, "stepDir"],
  [0xb0, 1, "stepDx", true], [0xb1, 1, "stepDy", true],
];
export const AI_FIELDS: Field[] = [
  [0x00, 2, "f00"], [0x02, 2, "f02"], [0x04, 4, "f04"], [0x08, 1, "task"], [0x09, 1, "sub"], [0x0a, 2, "f0a"], [0x0c, 4, "f0c"], [0x14, 1, "range"],
  [0x15, 1, "f15"], [0x16, 2, "f16", true], [0x18, 4, "target"], [0x28, 4, "f28"], [0x30, 4, "f30"], [0x3c, 2, "f3c"], [0x50, 4, "f50"], [0x54, 4, "f54"],
  [0x58, 2, "f58"], [0x5a, 1, "f5a"], [0x5c, 4, "f5c"], [0x60, 4, "f60"], [0x68, 4, "f68"], [0x70, 1, "f70"], [0x71, 1, "f71"], [0x78, 1, "spellSlot"], [0x94, 4, "f94"], [0x98, 4, "f98"],
  [0x9c, 2, "f9c"], [0xac, 4, "fac"], [0xb0, 2, "fb0"],
];

function read(b: Uint8Array, [off, size, , signed]: Field): number {
  if (off + size > b.length) return 0;
  const v = size === 1 ? b[off]! : size === 2 ? b[off]! | (b[off + 1]! << 8) : (b[off]! | (b[off + 1]! << 8) | (b[off + 2]! << 16) | (b[off + 3]! << 24)) >>> 0;
  return signed ? (size === 1 ? (v << 24) >> 24 : (v << 16) >> 16) : v;
}

const hexBytes = (h: string): Uint8Array => {
  const b = new Uint8Array(h.length >> 1);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16);
  return b;
};

/** Campos `fields` lidos dos bytes crus (hex) de um registro despejado (comparador do carregador, tools/refcap/diff/load_compare.mts). */
export function fieldsFromHex(h: string, fields: readonly Field[]): Record<string, number> {
  const b = hexBytes(h), out: Record<string, number> = {};
  for (const f of fields) out[f[2]] = read(b, f);
  return out;
}

/** Campos de andar (+0x1c0) e de IA (+0x1c4) a partir dos bytes crus despejados. */
export function recFromBytes(r: UnitRec, mv: string, ai: string): void {
  const w = r.walk as unknown as Record<string, number>, a = r.ai as unknown as Record<string, number>;
  if (mv) { const b = hexBytes(mv); for (const f of WALK_FIELDS) w[f[2]] = read(b, f); }
  if (ai) { const b = hexBytes(ai); for (const f of AI_FIELDS) a[f[2]] = read(b, f); }
}

/** Lista CList<WORD> com estes valores (na ordem). */
export function listSet(l: CListWord, vals: readonly number[]): void {
  l.removeAll();
  for (const v of vals) l.addTail(v & 0xffff);
}
export function listVals(l: CListWord): number[] {
  const out: number[] = [];
  for (let n = l.head; n; n = n.next) out.push(n.data & 0xffff);
  return out;
}

// ------------------------------------------------------------------------------------------- save

export interface UnitRecJson {
  m: [number, number, number, number]; act: number; task: number;
  /** campos escalares da unidade (todos: os que o motor antigo sincroniza e os que só a porta escreve, +0x1a4...) */
  u?: Record<string, number>; t?: [number, number, number]; o?: number;
  w: Record<string, number>; a: Record<string, number>; ps: number[]; pd: number[];
  /** pontos da patrulha ([IA+0xb4]) — ausente em saves antigos */
  pt?: number[];
  /** livro+0x18: último índice consultado (0x51c391) */
  bl?: number;
  /** +0x20: os efeitos com duração (endereços das cargas, na ordem; as cargas vão em `SpellObjsJson.p`) — ausente em saves antigos */
  fx?: number[];
  /** o bônus do golpe +0xe6 e da defesa +0xfe e as habilidades-base +0x116 (0x51d436/0x51366b) — ausente em saves antigos */
  bx?: { d: Record<string, number>; ds: number[]; e: Record<string, number>; ep: number[]; er: number[]; sb: number[] };
  /** livro: a instância de cada magia [índice, +9, +0xe, +0xf, +0x10] (Spell_Instance 0x5195b1) — ausente em saves antigos */
  bi?: [number, number, number, number, number][];
  /** +0x68 item em uso: 1 = a arma equipada (+0x74, o cajado no meio da magia dele); ausente/0 = nenhum */
  i68?: number;
  /** o golpe +0xa6.. (com as habilidades +0xa8), as proteções +0xc2.. e as resistências +0xce.. — ausente em saves antigos */
  cb?: { d: Record<string, number>; ds: number[]; p: number[]; r: number[] };
  /** experiência (exe/xp.ts): +0x23c[0..5] e os abates +0x1a8 — ausente em saves antigos */
  xp?: { e: number[]; k: number[] };
}

/** Os campos escalares que `World.syncCombat` escreve a partir do motor antigo: no restore voltam aos salvos depois dele (`unitCombatFromJson`). */
const COMBAT_SCALARS = ["fbe", "fc0", "f4c", "f04", "f0e", "vtbl", "kind", "attackRange", "f1a0", "f148", "f98", "f9e", "fde", "fe2", "f86", "f134", "f135", "effects"] as const;

export function unitRecToJson(r: UnitRec): UnitRecJson {
  const w = r.walk as unknown as Record<string, number>, a = r.ai as unknown as Record<string, number>;
  return {
    m: [r.mapObj.x, r.mapObj.y, r.mapObj.fx, r.mapObj.fy], act: r.act, task: r.task,
    u: scalarFields(r), t: [r.type.stats.f20, r.type.stats.speedByte, r.type.stats.f45], o: r.owner.f2c,
    // andar e IA: todos os campos escalares (os de WALK_FIELDS/AI_FIELDS e os que só a porta escreve: IA+0x10, +0xa4, +0xa8...)
    w: scalarFields(w), a: scalarFields(a),
    ps: listVals(r.pathStatic), pd: listVals(r.pathDynamic), pt: listVals(r.ai.patrol), bl: r.book.last,
    bi: r.book.spells.flatMap((s, i) => (s ? [[i, s.range, s.f0e, s.f0f, s.f10] as [number, number, number, number, number]] : [])),
    i68: r.f68 !== null && r.f68 === r.f74 ? 1 : 0,
    fx: r.fx.values(),
    bx: { d: scalarFields(r.bdmg), ds: [...r.bdmg.sk], e: scalarFields(r.bdef), ep: [...r.bdef.prot], er: [...r.bdef.resist], sb: [...r.skBase] },
    cb: { d: scalarFields(r.dmg), ds: [...r.dmg.sk], p: [...r.prot], r: [...r.resist] },
    xp: { e: [...r.f23c], k: [...r.kills] },
  };
}

/** Os atributos de combate salvos de volta no registro, por cima do `syncCombat` do restore (F2 etapa 2: o passo não os reescreve, o
 *  registro é que vale). Save antigo (sem `cb`): ficam os do `syncCombat`. */
export function unitCombatFromJson(r: UnitRec, j: UnitRecJson): void {
  if (!j.cb || !j.u) return;
  const o = r as unknown as Record<string, number>;
  for (const k of COMBAT_SCALARS) if (j.u[k] !== undefined) o[k] = j.u[k]!;
  Object.assign(r.dmg, j.cb.d); r.dmg.sk.set(j.cb.ds); r.prot.set(j.cb.p); r.resist.set(j.cb.r);
}

export function unitRecFromJson(r: UnitRec, j: UnitRecJson): void {
  r.fx.removeAll();
  for (const a of j.fx ?? []) r.fx.addTail(a);
  if (j.bx) {
    Object.assign(r.bdmg, j.bx.d); r.bdmg.sk.set(j.bx.ds); Object.assign(r.bdef, j.bx.e); r.bdef.prot.set(j.bx.ep); r.bdef.resist.set(j.bx.er);
    r.skBase.set(j.bx.sb);
  }
  const o = r.mapObj;
  [o.x, o.y, o.fx, o.fy] = j.m;
  o.cell = ((o.y << 8) | o.x) & 0xffff;
  r.act = j.act; r.task = j.task;
  if (j.u) Object.assign(r, j.u);
  if (j.t) [r.type.stats.f20, r.type.stats.speedByte, r.type.stats.f45] = j.t;
  if (j.o !== undefined) r.owner.f2c = j.o;
  Object.assign(r.walk, j.w); Object.assign(r.ai, j.a);
  listSet(r.pathStatic, j.ps); listSet(r.pathDynamic, j.pd); listSet(r.ai.patrol, j.pt ?? []);
  r.book.last = j.bl ?? 0;
  if (j.xp) { r.f23c.set(j.xp.e); r.kills = [...j.xp.k]; }
  r.book.keep = j.bi ?? null;
  // +0x68: a arma em uso volta como o mesmo objeto de +0x74 (a World o preenche em syncCombat); outro item em uso não é salvo [est]
  r.f68 = j.i68 === 1 ? (r.f74 ??= new ItemRec()) : null;
  bookApplyKeep(r);
}

/** Os campos da instância salvos (`SpellBookRec.keep`) nas magias do livro de mesmo índice. */
export function bookApplyKeep(r: UnitRec): void {
  for (const [i, range, f0e, f0f, f10] of r.book.keep ?? []) {
    const s = r.book.spells[i];
    if (s) { s.range = range; s.f0e = f0e; s.f0f = f0f; if (Number.isFinite(f10)) s.f10 = f10; }   // +0x10 ausente (despejo antigo): o calculado
  }
}

/** Estado do MapRec: trechos [deslocamento, hex] que diferem de `base` e a ocupação (baldes na ordem das cadeias). */
export interface MapRecJson {
  mem: [number, string][];
  occ: { n: number; count: number; null: boolean; b: Record<string, [number, string][]> };
  /** lista-rascunho de 0x54ec6a (MapRec+0x54010): unidades da última busca em anéis */
  ring?: number[];
  /** saves antigos: um +0x42 das estruturas tido como máscara (0x55b507 escreve o +0x42 dos objetos de MAGIA, não dos prédios); ignorado */
  sf?: [number, number][];
  /** a vida +0x42 dos prédios (endereço, vida) */
  sh?: [number, number][];
  /** objetos de estrutura sob um endereço que não é o deles (o estado importado do original: o endereço do original, que OccRec+0xc e a
   *  IA+0x68 da classe 0xf guardam, aponta para o objeto nosso da mesma célula; ou o registro mínimo sem par): [endereço, endereço do
   *  objeto nosso (0 = registro mínimo), x, y, largura, máscara +0x64]. Sem isto o save do estado importado voltava só com os da carga */
  sa?: [number, number, number, number, number, number][];
}

const toHex = (b: Uint8Array): string => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");

export function mapRecToJson(m: MapRec, base: Uint8Array): MapRecJson {
  const mem: [number, string][] = [];
  for (let i = 0; i < m.mem.length; i++) {
    if (m.mem[i] === base[i]) continue;
    let e = i;
    while (e + 1 < m.mem.length && (m.mem[e + 1] !== base[e + 1] || (e + 2 < m.mem.length && m.mem[e + 2] !== base[e + 2]))) e++;
    mem.push([i, toHex(m.mem.subarray(i, e + 1))]);
    i = e;
  }
  const b: Record<string, [number, string][]> = {};
  const t = m.occ.table;
  const sa = [...m.structs].filter(([a, st]) => (st.addr >>> 0) !== (a >>> 0))
    .map(([a, st]) => [a >>> 0, m.structs.get(st.addr >>> 0) === st ? st.addr >>> 0 : 0, st.mapObj.x, st.mapObj.y, st.width, st.cellMask >>> 0] as [number, number, number, number, number, number]);
  if (t) t.forEach((a, h) => { const c: [number, string][] = []; for (let p: CMapAssoc | null = a; p; p = p.next) c.push([p.key, toHex(p.value.b)]); if (c.length) b[h] = c; });
  return { mem, occ: { n: m.occ.tableSize, count: m.occ.count, null: t === null, b }, ring: m.ringUnits.values(), sh: [...m.structs].map(([a, st]) => [a, st.hp]),
    ...(sa.length ? { sa } : {}) };
}

/** Aplica trechos de memória sobre o buffer do MapRec. */
export function applyMemRuns(m: MapRec, runs: readonly (readonly [number, string])[]): void {
  for (const [off, hex] of runs) m.mem.set(hexBytes(hex), off);
}

/** Baldes do CMap de ocupação (cadeias inteiras, na ordem do exe). `full` recria a tabela; senão troca só os baldes dados. */
export function applyOccBuckets(occ: CMapShortOcc, s: { n?: number; count?: number; null?: boolean; full?: number; b: Record<string, readonly (readonly [number, string])[]> }): void {
  if (s.full || s.n !== undefined) {
    occ.tableSize = s.n ?? occ.tableSize;
    occ.table = s.null ? null : new Array<CMapAssoc | null>(occ.tableSize).fill(null);
  }
  if (s.count !== undefined) occ.count = s.count;
  if (!occ.table && Object.keys(s.b).length) occ.table = new Array<CMapAssoc | null>(occ.tableSize).fill(null);
  for (const [h, chain] of Object.entries(s.b)) {
    let head: CMapAssoc | null = null, prev: CMapAssoc | null = null;
    for (const [key, hex] of chain) {
      const a = occ.newAssoc();
      occ.count--; // newAssoc conta; a contagem vem do despejo
      a.hash = Number(h);
      a.key = (key << 16) >> 16;
      a.value.b.set(hexBytes(hex));
      if (prev) prev.next = a; else head = a;
      prev = a;
    }
    occ.table![Number(h)] = head;
  }
}

/** A vida +0x42 dos prédios do save (`sh`; o `sf` dos saves antigos era um campo nunca escrito e fica ignorado: a vida da carga). */
export function structsFromJson(m: MapRec, j: MapRecJson): void {
  for (const [a, own, x, y, wd, mask] of j.sa ?? []) {
    const s = own ? m.structs.get(own >>> 0) : undefined;
    if (s) { s.cellMask = mask >>> 0; m.structs.set(a >>> 0, s); continue; }
    const r = new CellStructRec();
    r.mapObj.x = x; r.mapObj.y = y; r.mapObj.cell = (y << 8) | x; r.width = wd; r.cellMask = mask >>> 0;
    m.structs.set(a >>> 0, r);
  }
  if (!j.sh) return;
  const sh = new Map(j.sh);
  for (const [a, st] of m.structs) { const v = sh.get(a); if (v !== undefined) st.hp = v; }
}

export function mapRecFromJson(m: MapRec, base: Uint8Array, j: MapRecJson): void {
  m.mem.set(base);
  applyMemRuns(m, j.mem);
  m.occ = new CMapShortOcc();
  applyOccBuckets(m.occ, { ...j.occ, full: 1 });
  m.ringUnits.removeAll();
  for (const p of j.ring ?? []) m.ringUnits.addTail(p);
}

/** Jogadores e grupos espelhados do exe (unidade+0x14, unidade+0x70; dono+0x28, grupo+0x3c): os registros pelo índice (o mesmo
 *  objeto pode estar em vários mapas e há registros sem endereço), as listas na ordem e os mapas do mundo que apontam para eles. */
export interface ExeGroupsJson {
  /** jogadores: campos escalares e os endereços dos grupos (dono+0x28) */
  p: { f: Record<string, number>; g: number[] }[];
  /** grupos: endereço, membros na ordem, dados +0x3c, dono (índice em `p`, −1 nenhum) */
  g: { a: number; m: number[]; s: Record<string, number>; o: number }[];
  /** id da unidade → [grupo (índice em `g`; −1 = EMPTY_GROUP de 0x52b06f), dono (índice em `p`)] */
  u: [number, number, number][];
  /** mapas: grupo do motor → grupo, jogador → jogador, endereço → registro (índices) */
  eg: [number, number][]; ep: [number, number][]; bg: [number, number][]; bp: [number, number][];
  /** lista de jogadores do mundo (endereços, na ordem) */
  pl: number[];
  /** comando de grupo já aplicado por endereço do grupo (assinatura `World.exeGroupCmdKey`) e o próximo endereço de grupo */
  ap: [number, string][]; next: number;
  /** Guard do script já aplicado ao grupo de cada unidade do lado humano (por id; ausente nos saves antigos) */
  hs?: [number, string][];
}

/** Objetos de magia do mundo (etapa 8b, lote 3): a lista [[0x6044c4]+0x7c]+4 (endereços na ordem), os registros `SpellObjRec` e as
 *  cargas `SpellPayloadRec` (campos escalares, objeto de mapa, dano) e o próximo endereço sintético. */
export interface SpellObjsJson {
  l: number[]; next: number;
  o: { f: Record<string, number>; m: Record<string, number> }[];
  p: { f: Record<string, number>; m: Record<string, number>; d: Record<string, number>; sk: number[] }[];
  /** as unidades-fantasma das armadilhas ([[0x6044c4]+0x7c]+0x2c, exe/trap.ts), na ordem da lista: registro, andar, IA, objeto de mapa,
   *  habilidades e a magia do livro (id, endereço e a instância +9/+0xe/+0xf/+0x10; a definição volta da tabela) */
  ph?: PhantomJson[];
  /** as fantasmas já destruídas (0x53ca10) que ficam no espelho das unidades (memória liberada do exe [est]), no mesmo formato; fora da
   *  lista +0x2c. A ação do script (0x578440/0x5783be) cria uma por lançamento, então um save depois de um lançamento as tem. */
  pd?: PhantomJson[];
}
/** Os itens do mundo (item 9 da F2): todo `ItemRec` de `WorldRec.items` (campos escalares, objeto de mapa, os bytes da classe +0x54..,
 *  os endereços das cargas dos efeitos +0x20 — guardadas em `SpellObjsJson.p` — e a magia da arma +0x84 [endereço, id, +9, +0xe, +0xf,
 *  +0x10]), a mochila +0x7c de cada unidade [id da unidade, endereço, +0x1c, +0x20, endereços dos itens na ordem] e o próximo endereço
 *  sintético de mochila; os sacos no chão. */
export interface ItemsJson {
  next: number;
  it: { f: Record<string, number>; m: Record<string, number>; x: string; mg: number[]; sp?: number[];
    /** a magia +0x84 inteira (campos, definição, texto do efeito, +4 ≠ 0); ausente em saves antigos */
    spf?: { f: Record<string, number>; d: number[]; t: string; h: number } }[];
  pk: [number, number, number, number, number[]][];
  /** os sacos (`WorldRec.sackObjs`: campos, objeto de mapa, mochila [endereço, +0x1c, +0x20, itens] ou null) e a ordem do contentor
   *  [[0x6044c4]+0x7c]+8; ausentes em saves de antes do saco do exe (vêm de `WorldSnapshot.loot`) */
  sk?: { f: Record<string, number>; m: Record<string, number>; pk: [number, number, number, number[]] | null }[];
  sl?: number[];
  /** os vestidos da unidade (id, +0x74 arma, +0x78 escudo, +0x208.. lugares do corpo; endereço de item do mundo ou 0); ausente em saves
   *  de antes da criação pelo nome */
  eq?: [number, number, number, number[]][];
}
export interface PhantomJson { u: Record<string, number>; w: Record<string, number>; a: Record<string, number>; m: Record<string, number>; sk: number[]; s: number[] }

/** Os campos numéricos próprios de um registro (dados do grupo, jogador). */
export function scalarFields(o: object): Record<string, number> {
  const f: Record<string, number> = {};
  for (const [k, v] of Object.entries(o)) if (typeof v === "number") f[k] = v;
  return f;
}
