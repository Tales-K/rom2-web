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
import {
  ShopRec, fn_0x51f6af, fn_0x51f7d3, fn_0x52397e, fn_0x52545e, fn_0x525844, fn_0x5259af, fn_0x526ec4, fn_0x52714f, fn_0x527273,
  shopBookList, shopBuildCategoryList, shopClassMaterial, shopDelete, shopEnchantShelves, shopGen, shopInit, shopServerSortOrder,
  type QsortStack,
} from "../exe/shop";
import type { ItemRec, SpellPayloadRec, WorldRec } from "../exe/types";
import {
  A, EAX, PAIRS, PAYLOAD_FIELDS, RUN, WR, checkFields, ctx, done, existsSync, finView, join, readFileSync, runPairs, type Check, type Ctx,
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
const checkArr = (c: Ctx, a: number, arr: ItemRec[], what: string): string | null => {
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
  // os efeitos
  "0x526ec4": payloadRet((_c, d, w) => fn_0x526ec4(w, A(d, 0) | 0, A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0, A(d, 4) | 0, A(d, 5) | 0, A(d, 6) | 0)),
  "0x52714f": payloadRet((_c, d, w) => fn_0x52714f(w, A(d, 0) | 0, A(d, 1) | 0, A(d, 2) | 0, A(d, 3) | 0)),
  "0x51f7d3": run((_c, d, w) => fn_0x51f7d3(w, w.payloadAt(d.this), A(d, 0) | 0, A(d, 1) | 0), EAX),
  "0x52397e": run((_c, d, w) => { fn_0x52397e(w, w.itemAt(d.this), w.payloadAt(A(d, 0))); return null; }),
  "0x527273": run((_c, d, w) => fn_0x527273(w, w.itemAt(A(d, 0))), EAX),
};
void fn_0x51f6af;

runPairs("exe_shop", CHECKS, new Set(), "EXE_SHOP_ONLY");
