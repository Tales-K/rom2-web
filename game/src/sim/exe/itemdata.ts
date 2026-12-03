/**
 * A imagem sintética das tabelas de itens do exe (item 9 da F2, etapa 4): o `ExeData` que o mundo passa a exe/items.ts e exe/shop.ts,
 * montado de game/public/data/item-tables.json (tools/data/item_tables.py, da data.bin). Os cabeçalhos dos CArray ficam nos globais do exe
 * (0x68f504.. : +4 dados, +8 quantidade) e os registros num heap sintético, com os campos que o exe lê nos deslocamentos dele (conferido
 * contra o despejo refs/oracle/item_tables.json em test/exe_itemdata.ts):
 *   shape/material (passo 0x68): +4 nome (CString), +8 CArray vazio, +0x20 9 doubles (+0x30 preço, +0x38 peso, +0x40 dano, +0x48
 *   ataque, +0x50 defesa, +0x58 absorção, +0x60 MagCap);
 *   parâmetro mágico (0x1c): +4 nome, +8 CArray<int> (+0xc dados, +0x10 quantidade);
 *   armadura/escudo/arma (0x40): +4 nome, +8 colunas, +0x1c os 14 bytes (u16 por shape: os materiais permitidos);
 *   item mágico (0x44): +4 nome, +8 colunas, +0x1c o byte da data.bin (u32), +0x40 o texto dos efeitos (CString).
 * O CString aponta para os caracteres (−0xc referências, −8 tamanho, −4 capacidade; termina em NUL).
 */
import { TBL_ARMORS, TBL_MAGIC_ITEMS, TBL_MATERIALS, TBL_PARAMS, TBL_SHAPES, TBL_SHIELDS, TBL_WEAPONS } from "./items";
import type { ExeData } from "./types";

export interface ItemTablesJson {
  shapes: { name: string; doubles: number[] }[];
  materials: { name: string; doubles: number[] }[];
  parameters: { name: string; values: number[] }[];
  armors: { name: string; values: number[]; extra: number[] }[];
  shields: { name: string; values: number[]; extra: number[] }[];
  weapons: { name: string; values: number[]; extra: number[] }[];
  magicItems: { name: string; values: number[]; flag: number; effects: string }[];
}

/** base do heap sintético (fora das faixas do exe e dos endereços sintéticos dos sacos 0x30000000..) */
const HEAP = 0x60000000;
const GLOBALS = 0x68f400, GLOBALS_SIZE = 0x200;

class Image {
  private heap = new Uint8Array(0x10000);
  private top = 0;
  private glob = new Uint8Array(GLOBALS_SIZE);
  alloc(n: number): number {
    const a = (this.top + 3) & ~3;
    this.top = a + n;
    if (this.top > this.heap.length) { const h = new Uint8Array(Math.max(this.top, this.heap.length * 2)); h.set(this.heap); this.heap = h; }
    return HEAP + a;
  }
  private at(a: number, n: number): [Uint8Array, number] {
    if (a >= HEAP && a + n <= HEAP + this.top) return [this.heap, a - HEAP];
    if (a >= GLOBALS && a + n <= GLOBALS + GLOBALS_SIZE) return [this.glob, a - GLOBALS];
    throw new Error(`ExeData das tabelas de itens: 0x${(a >>> 0).toString(16)} fora da imagem`);
  }
  u8(a: number): number { const [m, o] = this.at(a, 1); return m[o]!; }
  u16(a: number): number { const [m, o] = this.at(a, 2); return m[o]! | (m[o + 1]! << 8); }
  u32(a: number): number { const [m, o] = this.at(a, 4); return (m[o]! | (m[o + 1]! << 8) | (m[o + 2]! << 16) | (m[o + 3]! << 24)) >>> 0; }
  f64(a: number): number { const [m, o] = this.at(a, 8); return new DataView(m.buffer, m.byteOffset + o, 8).getFloat64(0, true); }
  set8(a: number, v: number): void { const [m, o] = this.at(a, 1); m[o] = v & 0xff; }
  set16(a: number, v: number): void { this.set8(a, v); this.set8(a + 1, v >>> 8); }
  set32(a: number, v: number): void { for (let i = 0; i < 4; i++) this.set8(a + i, v >>> (8 * i)); }
  setF64(a: number, v: number): void { const [m, o] = this.at(a, 8); new DataView(m.buffer, m.byteOffset + o, 8).setFloat64(0, v, true); }
  /** CString: devolve o ponteiro dos caracteres (cp1252: um byte por caractere) */
  cstring(s: string): number {
    const n = s.length, p = this.alloc(0xc + n + 1) + 0xc;
    this.set32(p - 0xc, 1); this.set32(p - 8, n); this.set32(p - 4, n);
    for (let i = 0; i < n; i++) this.set8(p + i, s.charCodeAt(i));
    this.set8(p + n, 0);
    return p;
  }
  /** CArray<int> embutido em `r` (+0xc dados, +0x10 quantidade, +0x14 máximo) */
  carray(r: number, vals: number[]): void {
    const d = vals.length ? this.alloc(4 * vals.length) : 0;
    vals.forEach((v, i) => this.set32(d + 4 * i, v));
    this.set32(r + 4, d); this.set32(r + 8, vals.length); this.set32(r + 0xc, vals.length);
  }
  table<T>(tbl: number, recs: T[], stride: number, fill: (r: number, x: T) => void): void {
    const d = this.alloc(stride * recs.length);
    recs.forEach((x, i) => fill(d + stride * i, x));
    this.set32(tbl + 4, d); this.set32(tbl + 8, recs.length); this.set32(tbl + 0xc, recs.length);
  }
}

/** A imagem das tabelas a partir do item-tables.json. */
export function exeDataFromTables(t: ItemTablesJson): ExeData {
  const m = new Image();
  const shape = (r: number, x: { name: string; doubles: number[] }) => {
    m.set32(r + 4, m.cstring(x.name));
    x.doubles.forEach((v, k) => m.setF64(r + 0x20 + 8 * k, v));
  };
  const item = (r: number, x: { name: string; values: number[]; extra: number[] }) => {
    m.set32(r + 4, m.cstring(x.name));
    m.carray(r + 8, x.values);
    x.extra.forEach((b, k) => m.set8(r + 0x1c + k, b));
  };
  m.table(TBL_SHAPES, t.shapes, 0x68, shape);
  m.table(TBL_MATERIALS, t.materials, 0x68, shape);
  m.table(TBL_PARAMS, t.parameters, 0x1c, (r, x) => { m.set32(r + 4, m.cstring(x.name)); m.carray(r + 8, x.values); });
  m.table(TBL_ARMORS, t.armors, 0x40, item);
  m.table(TBL_SHIELDS, t.shields, 0x40, item);
  m.table(TBL_WEAPONS, t.weapons, 0x40, item);
  m.table(TBL_MAGIC_ITEMS, t.magicItems, 0x44, (r, x) => {
    m.set32(r + 4, m.cstring(x.name));
    m.carray(r + 8, x.values);
    m.set32(r + 0x1c, x.flag);
    m.set32(r + 0x40, m.cstring(x.effects));
  });
  return { u8: a => m.u8(a >>> 0), u16: a => m.u16(a >>> 0), u32: a => m.u32(a >>> 0), f64: a => m.f64(a >>> 0) };
}
