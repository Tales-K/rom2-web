/**
 * Prova da porta sim/exe/items.ts e sim/exe/shop.ts (item 9 da F2, etapa 3: os itens e a loja do saque da morte) contra os pares
 * sintéticos de tools/re/oracle/synth_shop.py (pasta refs/oracle/pairs/synth_m10_shop; o item pelo id: synth_itemid.py, synth_m10_itemid), com o arnês de exe_recon.ts: retorno, sorteios,
 * os itens tocados e os novos (campos, bytes da classe, objeto de mapa, efeitos). As tabelas lidas pelos endereços (ExeData) vêm da
 * memória do par e, no que ele não leu, do despejo refs/oracle/item_tables.json (tools/re/oracle/dump_item_tables.py). Rodar em game/:
 *   npx tsx src/sim/test/exe_shop.ts            (EXE_SHOP_ONLY=0x5275d2,... para só algumas)
 */
import {
  VT_ARMOR, VT_ITEM, VT_SHIELD, VT_WEAPON, armorNew, fn_0x51e318, fn_0x51e41a, fn_0x51e78e, fn_0x52350b, itemById, itemFactory, itemPrice, itemSplitOne, magicItemByClass, magicItemByName, shieldNew,
  weaponNew,
} from "../exe/items";
import { itemStackable } from "../exe/sack";
import { ClientOrder, clientOrder } from "../exe/orders";
import {
  CShopRec, ShopRec, fn_0x5218c0, fn_0x522289, fn_0x522d70, shopClearShelves, shopGenerate, shopMultiplayerRegen, shopRegenerateMsg3f,
  fn_0x51f6af, fn_0x51f7d3, fn_0x52397e, fn_0x52545e, fn_0x525844, fn_0x5259af, fn_0x526ec4, fn_0x52714f, fn_0x527273,
  shopBookList, shopBuildCategoryList, shopClassMaterial, shopDelete, shopEnchantShelves, shopGen, shopInit, shopServerSortOrder,
  type QsortStack,
} from "../exe/shop";
import { CellStructRec, type ItemRec, type SpellPayloadRec, type UnitRec, type WorldRec } from "../exe/types";
import {
  CShopSessionRec, fn_0x521099, fn_0x5210c9, fn_0x52110b, fn_0x52112f, fn_0x52115f, fn_0x52117b, fn_0x5211bb, fn_0x5211d7, fn_0x52151c,
  fn_0x5217a2, fn_0x521ae3, fn_0x521c29, fn_0x521f3a, fn_0x521fd1, fn_0x5220d9, fn_0x5224e7, fn_0x52269b, fn_0x5226f5, fn_0x5228c1,
  fn_0x522470, fn_0x522936, fn_0x522a71, fn_0x522ab2, fn_0x522af3, fn_0x522b50, fn_0x522baf, fn_0x522c75, fn_0x529c96, packetDropGold, packetItemMove,
  shopSellToShopkeeper,
} from "../exe/shopsession";
import {
  A, AL, EAX, GROUP_FIELDS, M, PAIRS, PAYLOAD_FIELDS, RUN, U, WR, checkFields, worldRec, checkPack, ctx, done, eq, existsSync, finView, join, packFrom, readFileSync, runPairs, type Check, type Ctx,
  type Pair, type Rec,
} from "./exe_recon";

/** a conferência de sempre (exe_recon `done`: rand(), itens) e o retorno */
const run = (f: (c: Ctx, d: Pair, w: WorldRec) => number | null, ret?: (v: number) => number): Check => (d, cm) => {
  const c = ctx(d, cm), w = WR(c, 0);
  w.map.addr = cm.u32(MAP_PTR);   // o objeto de mapa novo (0x50d493 → 0x54fa22) guarda o mapa [0x670e48] em +8
  return done(c, f(c, d, w), ret);
};
const MAP_PTR = 0x670e48;
/** o item `this` de um método concreto da classe (o despacho virtual leu a vtable no chamador) */
const self = <T>(c: Ctx, d: Pair, w: WorldRec, vt: number, f: (it: ItemRec) => T): T => {
  const it = w.itemAt(d.this), was = it.vtbl, read = c.cm.has(d.this);
  if (!read) it.vtbl = vt;
  const r = f(it);
  if (!read) it.vtbl = was;
  return r;
};
const PRICE: Record<string, number> = { "0x527862": VT_ARMOR, "0x52823a": VT_SHIELD, "0x528e04": VT_WEAPON, "0x52340f": VT_ITEM };
const SPLIT: Record<string, number> = { "0x527bba": VT_ARMOR, "0x5283df": VT_SHIELD, "0x52959a": VT_WEAPON, "0x523839": VT_ITEM };
/** construtor thiscall: o `new` do chamador devolveu `this`; o resto do `new` da porta sai da fila do par */
const ctor = (f: (c: Ctx, d: Pair, w: WorldRec) => ItemRec): Check => run((c, d, w) => {
  const alloc = w.allocObj;
  let first = true;
  w.allocObj = (n: number) => {
    if (first) { first = false; const a = alloc(n); if (a !== (d.this >>> 0)) throw new Error(`new: 0x${a.toString(16)} ≠ this 0x${(d.this >>> 0).toString(16)}`); return a; }
    return alloc(n);
  };
  return f(c, d, w).addr;
}, EAX);
/** CString& em `a`: os caracteres lidos */
const cstr = (c: Ctx, a: number): string => {
  const p = c.cm.u32(a);
  let s = "";
  for (let i = 0; i < 0x400 && c.cm.u8(p + i) !== 0; i++) s += String.fromCharCode(c.cm.u8(p + i));
  return s;
};

/** CArray<item*> em `a` (+4 dados, +8 quantidade): os elementos que o par leu (os outros ficam vazios: a porta não os pode usar) */
const arrFrom = (c: Ctx, w: WorldRec, a: number): ItemRec[] => {
  const data = c.cm.u32(a + 4), n = c.cm.u32(a + 8) | 0, r: ItemRec[] = [];
  for (let i = 0; i < n; i++) if (c.cm.has(data + 4 * i)) r[i] = w.itemAt(c.cm.u32(data + 4 * i)); else r.length = i + 1;
  return r;
};
/** o CArray<item*> em `a` igual ao da porta, se o original o mudou (cabeçalho ou elementos escritos) */
const checkArr = (c: Ctx, a: number, arr: readonly ({ addr: number } | null | undefined)[], what: string): string | null => {
  const f = finView(c.cm), data = f.u32(a + 4), n = f.u32(a + 8) | 0;
  const wrote = [4, 5, 6, 7, 8, 9, 10, 11].some(i => c.cm.written.has(a + i)) || arr.some((_, i) => c.cm.written.has(data + 4 * i));
  if (!wrote) return arr.length === (c.cm.u32(a + 8) | 0) ? null : `${what}: porta mudou a contagem ${c.cm.u32(a + 8)}→${arr.length}, original não escreveu`;
  if (n !== arr.length) return `${what}.contagem: porta ${arr.length} ≠ original ${n}`;
  for (let i = 0; i < n; i++) if ((arr[i]?.addr ?? 0) !== f.u32(data + 4 * i)) return `${what}[${i}]: porta 0x${(arr[i]?.addr ?? 0).toString(16)} ≠ original 0x${f.u32(data + 4 * i).toString(16)}`;
  return null;
};
const SHOP_FIELDS = [[0x34, 4, "f34"], [0x38, 4, "f38"], [0x54, 4, "f54"]] as const;
const shopFrom = (c: Ctx, w: WorldRec, a: number): ShopRec => {
  const sh = new ShopRec();
  sh.addr = a >>> 0;
  sh.f34 = c.cm.u32(a + 0x34) | 0; sh.f38 = c.cm.u32(a + 0x38) | 0; sh.f54 = c.cm.u32(a + 0x54);
  sh.shelf = arrFrom(c, w, a + 0x20);
  return sh;
};
const checkShop = (c: Ctx, sh: ShopRec): string | null =>
  checkFields(c.cm, sh.addr, sh as unknown as Rec, SHOP_FIELDS as unknown as Parameters<typeof checkFields>[3], "loja")
  ?? checkArr(c, sh.addr + 0x20, sh.shelf, "loja.prateleira");
/** método da loja: a loja remontada do `this` e conferida no fim */
const shop = (f: (c: Ctx, d: Pair, w: WorldRec, sh: ShopRec) => number | null, ret?: (v: number) => number): Check => (d, cm) => {
  const c = ctx(d, cm), w = WR(c, 0);
  w.map.addr = cm.u32(MAP_PTR);
  const sh = shopFrom(c, w, d.this);
  return done(c, f(c, d, w, sh), ret) ?? checkShop(c, sh);
};
/** a carga devolvida (nova) conferida contra a memória final */
const checkPayload = (c: Ctx, e: SpellPayloadRec | null): string | null =>
  e === null ? null : checkFields(c.cm, e.addr, e as unknown as Rec, PAYLOAD_FIELDS, `efeito 0x${e.addr.toString(16)}`);
const payloadRet = (f: (c: Ctx, d: Pair, w: WorldRec) => SpellPayloadRec | null): Check => (d, cm) => {
  const c = ctx(d, cm), w = WR(c, 0);
  w.map.addr = cm.u32(MAP_PTR);
  const e = f(c, d, w);
  return done(c, e?.addr ?? 0, EAX) ?? checkPayload(c, e);
};
/** As palavras da pilha que o comparador lê sem inicializar, na entrada de cada qsort (tools/re/oracle/synth_shop.py, na ordem das
 *  chamadas de 0x525844 da pasta): o exe não as fixa (ver exe/shop.ts). */
const qsortSlots = (): { t: number; q1c: number; q40: number }[] => {
  const f = join(PAIRS, RUN.ep, "qsort_stack.jsonl");
  return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l) as { t: number; q1c: number; q40: number }) : [];
};
let sortIdx = new Map<string, number>();
const slotsFor = (d: Pair, fn: string): QsortStack => {
  const k = `${RUN.ep}:${fn}`, i = sortIdx.get(k) ?? 0;
  sortIdx.set(k, i + 1);
  const s = qsortSlots()[i];
  if (!s) throw new Error("sem qsort_stack.jsonl (rode tools/re/oracle/synth_shop.py)");
  if (s.t !== d.t) throw new Error(`qsort_stack.jsonl[${i}].t = ${s.t} ≠ ${d.t}`);
  return { q1c: s.q1c, q40: s.q40 };
};

// ------------------------------------------------------------------------- o objeto da loja (CShop; synth_m10_townshop, F2 item 12 D3)
/** a configuração que o esboço do DLL devolveu (tools/re/oracle/synth_townshop.py: dll_cfg.json) */
const dllMeta = (): { cfg: number; hero?: number } => {
  const f = join(PAIRS, RUN.ep, "dll_cfg.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) as { cfg: number; hero?: number } : { cfg: 0 };
};
const dllCfg = (): number => dllMeta().cfg;
/** o dono (estrutura da loja): +0x70..+0xc0 (as prateleiras de 0x520d21/0x561422 e o +0xc0) */
const ownerFrom = (c: Ctx, a: number): CellStructRec | null => {
  if (a === 0) return null;
  const s = new CellStructRec();
  s.addr = a >>> 0;
  s.shop = Int32Array.from({ length: (0xc4 - 0x70) / 4 }, (_, k) => c.cm.u32(a + 0x70 + 4 * k) | 0);
  return s;
};
const cshopFrom = (c: Ctx, w: WorldRec, a: number): CShopRec => {
  const cs = new CShopRec();
  cs.addr = a >>> 0;
  cs.f04 = c.cm.u32(a + 4) | 0; cs.f08 = c.cm.u32(a + 8) | 0; cs.f90 = c.cm.u32(a + 0x90) | 0;
  for (let i = 0; i < 4; i++) { cs.shelves[i]!.f04 = c.cm.u32(a + 0x10 + i * 0x1c) | 0; cs.shelves[i]!.items = arrFrom(c, w, a + 0x14 + i * 0x1c); }
  cs.owner = ownerFrom(c, c.cm.u32(a + 0x94));
  // as sessões (+0x7c CArray<sessão*>): as lidas remontadas (exe/shopsession.ts), as outras vazias
  const data = c.cm.u32(a + 0x7c + 4), n = c.cm.u32(a + 0x7c + 8) | 0;
  cs.sessions = Array.from({ length: n }, (_, i) => c.cm.has(data + 4 * i) && c.cm.u32(data + 4 * i) !== 0 ? sessionFrom(c, w, c.cm.u32(data + 4 * i), cs) : null);
  return cs;
};
/** a unidade com os itens da mochila +0x7c no espelho */
const unitArg = (c: Ctx, w: WorldRec, a: number): UnitRec => {
  const u = U(c, a);
  if (u.f7c) for (const x of u.f7c.items.values()) if (x !== 0) w.itemAt(x);
  return u;
};
const sessMemo = new WeakMap<Ctx, Map<number, CShopSessionRec>>();
/** a sessão em `a` (0xa0 B): as 4 vistas (+4 + k × 0x1c: +4 o número, +8 o CArray), +0x74 o cliente, +0x78 a mesa, +0x9c a loja */
const sessionFrom = (c: Ctx, w: WorldRec, a: number, cs: CShopRec | null): CShopSessionRec => {
  let m = sessMemo.get(c);
  if (!m) sessMemo.set(c, m = new Map());
  const was = m.get(a >>> 0);
  if (was) return was;
  const ss = new CShopSessionRec();
  m.set(a >>> 0, ss);
  ss.addr = a >>> 0;
  for (let i = 0; i < 4; i++) { ss.views[i]!.f04 = c.cm.u32(a + 8 + i * 0x1c) | 0; ss.views[i]!.items = arrFrom(c, w, a + 0xc + i * 0x1c); }
  const u = c.cm.u32(a + 0x74);
  ss.f74 = u === 0 ? null : unitArg(c, w, u);
  ss.table = packFrom(c.cm, a + 0x78);
  for (const x of ss.table.items.values()) if (x !== 0) w.itemAt(x);
  ss.f9c = cs ?? (c.cm.u32(a + 0x9c) === 0 ? null : cshopFrom(c, w, c.cm.u32(a + 0x9c)));
  return ss;
};
/** a sessão viva contra a memória final: as vistas, o cliente, a loja e a mesa */
const checkSession = (c: Ctx, ss: CShopSessionRec): string | null => {
  const f = finView(c.cm), a = ss.addr, what = `sessão 0x${a.toString(16)}`;
  for (let i = 0; i < 4; i++) {
    if (c.cm.written.has(a + 8 + i * 0x1c) && (f.u32(a + 8 + i * 0x1c) | 0) !== ss.views[i]!.f04) return `${what}.vista ${i}.+4`;
    const e = checkArr(c, a + 0xc + i * 0x1c, ss.views[i]!.items, `${what}.vista ${i}`);
    if (e) return e;
  }
  return (f.has(a + 0x74) ? eq(`${what}.+0x74`, ss.f74?.addr ?? 0, f.u32(a + 0x74)) : null)
    ?? (f.has(a + 0x9c) ? eq(`${what}.+0x9c`, ss.f9c?.addr ?? 0, f.u32(a + 0x9c)) : null)
    ?? checkPack(c.cm, ss.table, `${what}.mesa`);
};
const CSHOP_FIELDS = [[4, 4, "f04"], [8, 4, "f08"], [0x90, 4, "f90"]] as const;
const checkCShop = (c: Ctx, cs: CShopRec): string | null => {
  const e = checkFields(c.cm, cs.addr, cs as unknown as Rec, CSHOP_FIELDS as unknown as Parameters<typeof checkFields>[3], "loja");
  if (e) return e;
  const f = finView(c.cm);
  for (let i = 0; i < 4; i++) {
    const a = cs.addr + 0xc + i * 0x1c;
    if (c.cm.written.has(a + 4) && (f.u32(a + 4) | 0) !== cs.shelves[i]!.f04) return `prateleira ${i}.+4: porta ${cs.shelves[i]!.f04} ≠ original ${f.u32(a + 4) | 0}`;
    const r = checkArr(c, a + 8, cs.shelves[i]!.items, `prateleira ${i}`);
    if (r) return r;
  }
  if ((cs.owner?.addr ?? 0) !== f.u32(cs.addr + 0x94)) return `+0x94: porta 0x${(cs.owner?.addr ?? 0).toString(16)} ≠ original 0x${f.u32(cs.addr + 0x94).toString(16)}`;
  const es = checkArr(c, cs.addr + 0x7c, cs.sessions, "sessões");
  if (es) return es;
  for (const ss of cs.sessions) if (ss) { const e2 = checkSession(c, ss); if (e2) return e2; }
  return null;
};
/** método do objeto da loja: remontado do `this`, a configuração do DLL lida da memória, as palavras da pilha de cada qsort na ordem */
const cshop = (f: (c: Ctx, d: Pair, w: WorldRec, cs: CShopRec) => number | null, ret?: (v: number) => number,
  at = (_c: Ctx, d: Pair) => d.this): Check => (d, cm) => {
  const c = ctx(d, cm), w = WR(c, 0);
  w.map.addr = cm.u32(MAP_PTR);
  // o qsort da vez: o do mesmo tique com a semente do rand() igual à da porta naquele ponto (o synth grava a semente na entrada)
  const slots = qsortSlots() as { t: number; rng?: number; q1c: number; q40: number }[], used = new Set<number>();
  w.qsortStackFeed = () => {
    const i = slots.findIndex((s, k) => !used.has(k) && s.t === d.t && s.rng === w.rng.state);
    if (i < 0) throw new Error(`qsort_stack.jsonl sem o qsort de t=${d.t} rng=0x${w.rng.state.toString(16)} (rode tools/re/oracle/synth_townshop.py)`);
    used.add(i);
    return { q1c: slots[i]!.q1c, q40: slots[i]!.q40 };
  };
  const cs = cshopFrom(c, w, at(c, d));
  const r = f(c, d, w, cs);
  return done(c, r, ret) ?? checkCShop(c, cs);
};
/** método da sessão `this`: a loja dela (+0x9c) com as sessões remontadas */
const sess = (f: (c: Ctx, d: Pair, w: WorldRec, ss: CShopSessionRec) => number | null, ret?: (v: number) => number): Check =>
  cshop((c, d, w, cs) => {
    const ss = sessionFrom(c, w, d.this, cs);
    const r = f(c, d, w, ss);
    if (!cs.sessions.includes(ss)) { const e = checkSession(c, ss); if (e) throw new Error(e); }
    return r;
  }, ret, (c, d) => c.cm.u32(d.this + 0x9c));
/** a estrutura da loja: o CShop em +0x6c */
const onStatic = (f: (c: Ctx, d: Pair, w: WorldRec, cs: CShopRec) => number | null, ret?: (v: number) => number): Check =>
  cshop(f, ret, (c, d) => c.cm.u32(d.this + 0x6c));
const HOOKS_DLL = (c: Ctx) => ({ shopAssortment: () => Array.from({ length: 20 }, (_, k) => c.cm.u32(dllCfg() + 4 * k)) });

const CHECKS: Record<string, Check> = {
  "0x5275d2": ctor((_c, d, w) => armorNew(w, A(d, 0), A(d, 1), A(d, 2), {})),
  "0x528084": ctor((_c, d, w) => shieldNew(w, A(d, 0), A(d, 1), A(d, 2), {})),
  "0x528a07": ctor((_c, d, w) => weaponNew(w, A(d, 0), A(d, 1), A(d, 2), {})),
  "0x522fab": ctor((c, d, w) => magicItemByName(w, cstr(c, A(d, 0)), {})),
  "0x522ee0": ctor((_c, d, w) => magicItemByClass(w, A(d, 0), A(d, 1), {})),
  // pelo id (synth_m10_itemid: cada id do items.json e dois sem fábrica): 0x4fbf01 (id) e 0x4fbf99 (slot, shape, material, classe; os
  // bytes foram empurrados como dword com lixo nos altos)
  "0x4fbf01": run((_c, d, w) => itemById(w, A(d, 0))?.addr ?? 0, EAX),
  "0x4fbf99": run((_c, d, w) => itemFactory(w, A(d, 0) & 0xff, A(d, 1) & 0xff, A(d, 2) & 0xff, A(d, 3) & 0xff)?.addr ?? 0, EAX),
  // vtable+0x4c (fastcall; item): o preço
  ...Object.fromEntries(Object.entries(PRICE).map(([f, vt]) => [f, run((c, d, w) => self(c, d, w, vt, it => itemPrice(w, it)), EAX)])),
  // vtable+0x40 (fastcall; item): a cópia de uma unidade
  ...Object.fromEntries(Object.entries(SPLIT).map(([f, vt]) => [f, run((c, d, w) => self(c, d, w, vt, it => itemSplitOne(w, it).addr), EAX)])),
  "0x52350b": run((_c, d, w) => fn_0x52350b(w.itemAt(d.this), w.itemAt(A(d, 0)), itemStackable), EAX),
  "0x51e318": run((_c, d, w) => fn_0x51e318(w, w.payloadAt(d.this)), EAX),
  "0x51e41a": run((_c, d) => fn_0x51e41a(A(d, 0) | 0), EAX),
  // cdecl (CString& do texto, lista +0x20 do item)
  "0x51e78e": run((c, d, w) => { fn_0x51e78e(w, cstr(c, A(d, 0)), w.itemAt(A(d, 1) - 0x20)); return null; }),
  // a loja
  "0x52545e": shop((_c, _d, w, sh) => { fn_0x52545e(w, sh); return null; }),
  "0x524768": shop((_c, _d, w, sh) => { shopDelete(w, sh); return null; }),
  "0x5254e7": shop((c, d, w, sh) => { shopInit(w, sh, [0, 1, 2, 3, 4].map(i => c.cm.u32(A(d, 0) + 4 * i))); return null; }),
  "0x524bca": shop((_c, d, w, sh) => { shopBuildCategoryList(w, sh, A(d, 0), A(d, 1) >>> 0); return null; }),
  "0x5247db": shop((_c, d, w, sh) => { shopClassMaterial(w, sh, A(d, 0), A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0, A(d, 4) | 0); return null; }),
  "0x524e31": shop((_c, _d, w, sh) => { shopBookList(w, sh); return null; }),
  "0x525f67": shop((c, d, w, sh) => {
    const out = A(d, 4) === 0 ? null : arrFrom(c, w, A(d, 4));
    w.qsortStack = slotsFor(d, "0x525f67");
    const data = c.cm.u32(A(d, 4) + 4);   // os dados do CArray local só existem no original; o sinal do ponteiro é o que conta
    const p = shopGen(w, sh, A(d, 0) | 0, A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0, out, {}, data || 0x10000);
    return (out ? checkArr(c, A(d, 4), out, "saída") : null) === null ? p?.addr ?? 0 : (() => { throw new Error(checkArr(c, A(d, 4), out!, "saída")!); })();
  }, EAX),
  "0x526b5d": shop((_c, d, w, sh) => shopEnchantShelves(w, sh, w.itemAt(A(d, 0))), EAX),
  "0x5259af": run((c, d, w) => {
    const arr = arrFrom(c, w, A(d, 0));
    fn_0x5259af(w, arr, w.itemAt(A(d, 1)));
    const e = checkArr(c, A(d, 0), arr, "lista");
    if (e) throw new Error(e);
    return null;
  }),
  "0x525844": run((c, d, w) => {
    const arr = arrFrom(c, w, A(d, 0));
    fn_0x525844(w, arr, c.cm.u32(A(d, 0) + 4), slotsFor(d, "0x525844"));
    const e = checkArr(c, A(d, 0), arr, "lista");
    if (e) throw new Error(e);
    return null;
  }),
  // o comparador sozinho: só os pares em que o 2.º item é arma/armadura/escudo (senão o resultado vem da pilha não inicializada: provado
  // com a ordenação inteira, 0x525844 e 0x525f67)
  "0x52571c": run((c, d, w) => {
    const b = w.itemAt(c.cm.u32(A(d, 1)));
    if (![1, 2, 7].includes(b.f44 & 0xff)) return c.d.eax | 0;
    return shopServerSortOrder(w, w.itemAt(c.cm.u32(A(d, 0))), b, { q1c: 0, q40: 0 }, 0);
  }, EAX),
  // o objeto da loja (CShop)
  "0x522289": run((c, d) => {
    const cs = fn_0x522289(ownerFrom(c, A(d, 0)));
    cs.addr = d.this >>> 0;
    const e = checkCShop(c, cs);
    if (e) throw new Error(e);
    return cs.addr;
  }, EAX),
  "0x5218c0": run((c, d, w) => {
    const sh = { f04: c.cm.u32(d.this + 4) | 0, items: arrFrom(c, w, d.this + 8) };
    fn_0x5218c0(w, sh);
    const e = checkArr(c, d.this + 8, sh.items, "prateleira");
    if (e) throw new Error(e);
    return null;
  }),
  "0x52272e": cshop((_c, _d, w, cs) => { shopClearShelves(w, cs); return null; }),
  "0x522767": cshop((c, _d, w, cs) => shopGenerate(w, cs, HOOKS_DLL(c)), EAX),
  "0x522d70": cshop((c, _d, w, cs) => fn_0x522d70(w, cs, HOOKS_DLL(c)), EAX),
  "0x522cca": cshop((c, _d, w, cs) => { shopMultiplayerRegen(w, cs, HOOKS_DLL(c)); return null; }),
  // a estrutura da loja (this = 0x68ff30, a loja estática): o objeto em +0x6c
  "0x521083": cshop((c, _d, w, cs) => shopRegenerateMsg3f(w, cs, HOOKS_DLL(c)), EAX, (c, d) => c.cm.u32(d.this + 0x6c)),
  // as sessões (synth_m10_townsess): a loja `this` com as sessões remontadas; a unidade do cliente com a mochila
  "0x5228c1": cshop((c, d, w, cs) => fn_0x5228c1(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)), EAX),
  "0x5224e7": cshop((c, d, w, cs) => {
    const ss = fn_0x5224e7(w, cs, unitArg(c, w, A(d, 0)));
    const e = checkSession(c, ss);
    if (e) throw new Error(e);
    return ss.addr;
  }, EAX),
  "0x522936": cshop((c, d, w, cs) => fn_0x522936(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)), EAX),
  "0x522a71": cshop((c, d, w, cs) => fn_0x522a71(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)) ? 1 : 0, AL),
  "0x522ab2": cshop((c, d, w, cs) => fn_0x522ab2(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)) ? 1 : 0, AL),
  "0x522af3": cshop((c, d, w, cs) => { fn_0x522af3(w, cs, unitArg(c, w, A(d, 0)), A(d, 1) | 0, A(d, 2) === 0 ? null : w.itemAt(A(d, 2)), HOOKS_DLL(c)); return null; }),
  "0x522b50": cshop((c, d, w, cs) => fn_0x522b50(w, cs, unitArg(c, w, A(d, 0)), A(d, 1) | 0, A(d, 2) | 0, HOOKS_DLL(c))?.addr ?? 0, EAX),
  "0x522baf": cshop((c, d, w, cs) => {
    fn_0x522baf(w, cs, unitArg(c, w, A(d, 0)), A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0, A(d, 4) | 0, A(d, 5) >>> 0, HOOKS_DLL(c));
    return null;
  }),
  "0x522c75": cshop((c, d, w, cs) => { fn_0x522c75(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)); return null; }),
  "0x52269b": cshop((c, d, w, cs) => fn_0x52269b(cs, unitArg(c, w, A(d, 0))), EAX),
  "0x5226f5": cshop((c, d, w, cs) => fn_0x5226f5(cs, unitArg(c, w, A(d, 0)))?.addr ?? 0, EAX),
  "0x522470": cshop((c, d, w, cs) => { fn_0x522470(w, cs, A(d, 0) === 0 ? null : sessionFrom(c, w, A(d, 0), cs), A(d, 1) | 0); return null; }),
  // métodos da sessão (`this`): a loja dela (+0x9c) remontada com as sessões
  "0x521c29": sess((c, _d, w, ss) => { fn_0x521c29(w, ss, HOOKS_DLL(c)); return null; }),
  "0x521ae3": sess((c, _d, w, ss) => { fn_0x521ae3(w, ss, HOOKS_DLL(c)); return null; }),
  "0x5220d9": sess((c, _d, w, ss) => { fn_0x5220d9(w, ss, HOOKS_DLL(c)); return null; }),
  "0x521fd1": sess((c, d, w, ss) => { fn_0x521fd1(w, ss, A(d, 0) | 0, A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0, A(d, 4) >>> 0, HOOKS_DLL(c)); return null; }),
  "0x521f3a": sess((_c, d, w, ss) => { fn_0x521f3a(w, ss, A(d, 0) | 0); return null; }),
  "0x521d4c": sess((c, d, w, ss) => shopSellToShopkeeper(w, ss, w.itemAt(A(d, 0)), HOOKS_DLL(c)), EAX),
  // 0x52151c (thiscall; prateleira ou vista; &item): a lista e o ponteiro devolvido
  "0x52151c": run((c, d, w) => {
    const sh = { f04: c.cm.u32(d.this + 4) | 0, items: arrFrom(c, w, d.this + 8) };
    const ref = { it: w.itemAt(c.cm.u32(A(d, 0))) };
    const r = fn_0x52151c(w, sh, ref);
    const e = checkArr(c, d.this + 8, sh.items, "prateleira") ?? eq("*item", ref.it.addr, finView(c.cm).u32(A(d, 0)));
    if (e) throw new Error(e);
    return r;
  }, EAX),
  "0x5217a2": run((c, d, w) => {
    const sh = { f04: c.cm.u32(d.this + 4) | 0, items: arrFrom(c, w, d.this + 8) };
    return fn_0x5217a2(w, sh, A(d, 0) | 0, A(d, 1) >>> 0)?.addr ?? 0;
  }, EAX),
  "0x529c96": run((c, d, w) => {
    const p = packFrom(c.cm, d.this);
    for (const x of p.items.values()) if (x !== 0) w.itemAt(x);
    fn_0x529c96(w, p, A(d, 0) | 0, A(d, 1) === 0 ? null : w.itemAt(A(d, 1)));
    const e = checkPack(c.cm, p, "mochila");
    if (e) throw new Error(e);
    return null;
  }),
  // a estrutura da loja (this = 0x68ff30): o CShop em +0x6c
  "0x521099": onStatic((c, d, w, cs) => { fn_0x521099(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)); return null; }),
  "0x5210c9": onStatic((c, d, w, cs) => { fn_0x5210c9(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)); return null; }),
  "0x52110b": onStatic((c, d, w, cs) => fn_0x52110b(w, cs, unitArg(c, w, A(d, 0)), A(d, 1) | 0, A(d, 2) | 0, HOOKS_DLL(c))?.addr ?? 0, EAX),
  "0x52112f": onStatic((c, d, w, cs) => {
    fn_0x52112f(w, cs, unitArg(c, w, A(d, 0)), A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0, A(d, 4) | 0, A(d, 5) >>> 0, HOOKS_DLL(c));
    return null;
  }),
  "0x52115f": onStatic((c, d, w, cs) => { fn_0x52115f(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)); return null; }),
  "0x52117b": onStatic((c, d, w, cs) => { fn_0x52117b(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)); return null; }),
  "0x5211bb": onStatic((c, d, w, cs) => { fn_0x5211bb(w, cs, unitArg(c, w, A(d, 0)), HOOKS_DLL(c)); return null; }),
  "0x5211d7": onStatic((c, d, w, cs) => { fn_0x5211d7(w, cs, unitArg(c, w, A(d, 0)), A(d, 1) | 0, A(d, 2) === 0 ? null : w.itemAt(A(d, 2)), HOOKS_DLL(c)); return null; }),
  // o `case` 0x22 do despachante (só os pacotes 0x22 gravados): a unidade do cliente é o herói do synth (0x4f3a19 a acha pelo pacote); a
  // loja estática (0x4f3cad com +0x1a4 = 1) remontada só quando um lado é 4..8; o mapa e o mundo para o chão (Sack_Create)
  "0x4f515d": (d, cm) => {
    const c = ctx(d, cm), pkt = A(d, 0);
    const w = worldRec(c, cm.u32(0x66832c), M(c, cm.u32(MAP_PTR)));
    const ex = d as unknown as { pkt?: number; unit?: number; target?: number };
    // os pergaminhos (synth_m10_scroll: pacote 0x25 `case` 0x13 em unidade, 0x26 `case` 0x14 no chão; +0x10 = a posição na mochila) e o
    // ouro largado (0x23): a unidade e o alvo que o cenário mandou (0x4f3a19/0x52b2bd não portados: o par os lê)
    if (ex.pkt === 0x25 || ex.pkt === 0x26) {
      // o grupo novo (0x52b06f: o objeto e as duas listas embutidas são os 3 primeiros `new` do par)
      w.allocGroupAddr = () => { const a = w.allocObj(0x6c); w.allocObj(0x1c); w.allocObj(0x1c); return a; };
      const sub = ex.pkt === 0x25 ? ClientOrder.ScrollAtUnit : ClientOrder.ScrollGround;
      const g = clientOrder(w, [unitArg(c, w, ex.unit!)], sub, cm.u8(pkt + 0xa), cm.u8(pkt + 0xc), ex.pkt === 0x25 ? U(c, ex.target!) : null, 0, 0, cm.u16(pkt + 0x10));
      // o grupo novo nasce em memória recém-alocada: os dados (+0x3c) pelo ponteiro FINAL, fora da conferência geral (como 0x52b06f)
      if (g) {
        const e = checkFields(c.cm, finView(c.cm).u32(g.addr + 0x3c), g.stats as unknown as Rec, GROUP_FIELDS, "grupo novo");
        c.cm.groups.delete(g.addr);
        if (e) return e;
      }
      return done(c, null);
    }
    if (ex.pkt === 0x23) {
      packetDropGold(w, unitArg(c, w, ex.unit!), cm.u32(pkt + 0xa) | 0, cm.u32(pkt + 0xe), {});
      return done(c, null);
    }
    const src = cm.u8(pkt + 0xc), dst = cm.u8(pkt + 0xd), sp = cm.u16(pkt + 0xe), dp = cm.u16(pkt + 0x10), n = cm.u16(pkt + 0x12);
    const shopSide = (k: number) => 3 < k && k < 9;
    const hero = dllMeta().hero ?? 0;
    if (hero === 0) throw new Error("dll_cfg.json sem o herói (rode tools/re/oracle/synth_townsess.py)");
    const cs = shopSide(src) || shopSide(dst) ? cshopFrom(c, w, cm.u32(0x68ff30 + 0x6c)) : null;
    packetItemMove(w, cs, unitArg(c, w, hero), src, sp, dst, dp, n, HOOKS_DLL(c));
    return done(c, null) ?? (cs ? checkCShop(c, cs) : null);
  },
  // os efeitos
  "0x526ec4": payloadRet((_c, d, w) => fn_0x526ec4(w, A(d, 0) | 0, A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0, A(d, 4) | 0, A(d, 5) | 0, A(d, 6) | 0)),
  "0x52714f": payloadRet((_c, d, w) => fn_0x52714f(w, A(d, 0) | 0, A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0)),
  "0x51f7d3": run((_c, d, w) => fn_0x51f7d3(w, w.payloadAt(d.this), A(d, 0) | 0, A(d, 1) | 0), EAX),
  "0x52397e": run((_c, d, w) => { fn_0x52397e(w, w.itemAt(d.this), w.payloadAt(A(d, 0))); return null; }),
  "0x527273": run((_c, d, w) => fn_0x527273(w, w.itemAt(A(d, 0))), EAX),
};
void fn_0x51f6af;

runPairs("exe_shop", CHECKS, new Set(), "EXE_SHOP_ONLY");
