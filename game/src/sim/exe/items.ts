/**
 * Porta literal do servidor do allods2.exe: os itens do jogo (item 9 da F2, etapa 3; a loja do saque da morte usa todos). As tabelas
 * vêm da data.bin carregada na partida e são lidas pelos endereços (`WorldRec.data`, ExeData): CArray de registros embutidos (+4
 * dados, +8 quantidade):
 *   0x68f504 shapes e 0x68f4f0 materiais (passo 0x68; doubles +0x30 preço, +0x38 peso, +0x40 dano, +0x48 ataque, +0x50 defesa,
 *   +0x58 absorção, +0x60 MagCap), 0x68f52c armaduras, 0x68f518 escudos, 0x68f540 armas (passo 0x40: +8 CArray<int> das colunas,
 *   +0x1c u16 por shape = os materiais permitidos), 0x68f554 itens mágicos (passo 0x44: +4 nome, +8 colunas, +0x40 texto dos efeitos),
 *   0x68f568 parâmetros mágicos (passo 0x1c: +4 nome, +8 colunas: 0 custo, 1/2 mínimo/máximo, 3 quem usa, 4.. a tabela de sorteio por
 *   slot) e 0x68f5cc magias (passo 0x20, `WorldRec.spellDefCol`).
 * Contas em x87 (FPCW 0x27f = o double do JS; ftol = crtFtol): produtos coluna × material × shape na ordem do assembly; pow 0x5845c9
 * e log 0x585d94 do CRT = Math.pow / Math.log.
 * Portadas:
 *   0x522e5c (base do item), 0x5275d2 + 0x52765b (armadura), 0x528084 + 0x52810d (escudo), 0x528a07 + 0x528a9b + 0x528c92 (arma),
 *   0x522fab (item mágico pelo nome) / 0x522ee0 (pela classe) + 0x523148, 0x523913 + 0x51e78e (os efeitos do texto), 0x544120 (o id
 *   +0x40), vtable+0x4c (preço: 0x527862 armadura, 0x52823a escudo, 0x528e04 arma, 0x52340f mágico; 0x51e318 o custo do efeito,
 *   0x51e41a (1,5^(Σ/70) + 1) × Σ × 50, 0x51f48d o preço do efeito "castSpell" 0x29), vtable+0x40 (cópia de 1 unidade: 0x527bba/0x527992,
 *   0x52959a/0x528fd8, 0x5283df/0x52836a, 0x523839/0x5232bb), 0x52350b (iguais para juntar), 0x544180/0x51cbfb (efeitos iguais).
 *   A destruição (vtable+4) é `itemDelete`: os efeitos da lista e o item saem dos mapas do mundo. Pelo id (etapa 4): 0x4fbf01 `itemById` e
 *   a fábrica pelo slot 0x4fbf99 `itemFactory`. Pelo nome (a criação das unidades, 0x511959/0x5145d1): 0x528808 arma, 0x527e23 escudo,
 *   0x5273f0 armadura, com 0x4fa6c6 (nome e "{...}"), 0x4fa437/0x4fa583 (shape e material pelo nome nas tabelas), 0x4fa7e1 ("Soft "/
 *   "Wooden ") e 0x53eb10 (a classe pelo nome).
 */
import { cstrLeft, cstrRight, cstrTrimLeft, cstrTrimRight, deletePayload, fn_0x51cb98, fn_0x51e8fa, getI40 } from "./effects";
import { crtFtol } from "./path";
import { fn_0x54feae, objBase } from "./spells";
import { ItemRec, MapObjRec, type SpellPayloadRec, type WorldRec } from "./types";
import { NotPorted } from "./walk_action";

export const TBL_SHAPES = 0x68f504, TBL_MATERIALS = 0x68f4f0, TBL_ARMORS = 0x68f52c, TBL_SHIELDS = 0x68f518, TBL_WEAPONS = 0x68f540,
  TBL_MAGIC_ITEMS = 0x68f554, TBL_PARAMS = 0x68f568;
export const VT_ITEM = 0x5d1388, VT_ARMOR = 0x5d13f8, VT_SHIELD = 0x5d1450, VT_WEAPON = 0x5d14a8;
/** tamanho do `new` de cada classe */
export const ITEM_SIZE: Record<number, number> = { [VT_ITEM]: 0x54, [VT_ARMOR]: 0x6c, [VT_SHIELD]: 0x6c, [VT_WEAPON]: 0x88 };

// ------------------------------------------------------------------------------------------------- as tabelas (ExeData)

/** [tbl+8]: a quantidade do CArray (0x53e180, 0x53e1c0) */
export function tblCount(wd: WorldRec, tbl: number): number { return wd.data.u32(tbl + 8) | 0; }
/** [tbl+4] + i × passo (0x53e280 passo 0x68, 0x53e2a0 0x40, 0x439e30 0x44, 0x53e2c0 0x1c) */
export function tblRec(wd: WorldRec, tbl: number, i: number, stride: number): number { return (wd.data.u32(tbl + 4) + Math.imul(i, stride)) >>> 0; }
/** 0x41e7e0 no CArray<int> rec+8: [[rec+0xc] + 4k] */
export function recCol(wd: WorldRec, rec: number, k: number): number { return wd.data.u32((wd.data.u32(rec + 0xc) + 4 * k) >>> 0) | 0; }
/** os caracteres do CString em `a` (ponteiro dos caracteres) */
export function recStr(wd: WorldRec, a: number): string {
  const p = wd.data.u32(a);
  let s = "";
  for (let i = 0; i < 0x400; i++) { const ch = wd.data.u8((p + i) >>> 0); if (ch === 0) break; s += String.fromCharCode(ch); }
  return s;
}
/** 0x4029a0: o tamanho do CString em `a` (CStringData: [p − 8]) */
export function recStrLen(wd: WorldRec, a: number): number { return wd.data.u32((wd.data.u32(a) - 8) >>> 0) | 0; }
/** 0x59de4c CString::Mid(início): do índice ao fim ("" além do fim) */
const cstrMid = (s: string, n: number): string => (n < 0 ? s : n >= s.length ? "" : s.slice(n));
const shapeRec = (wd: WorldRec, i: number) => tblRec(wd, TBL_SHAPES, i & 0xff, 0x68);
const materialRec = (wd: WorldRec, i: number) => tblRec(wd, TBL_MATERIALS, i & 0xff, 0x68);
/** 0x53e200 [0x68f568]: o parâmetro mágico `i` */
export const paramRec = (wd: WorldRec, i: number) => tblRec(wd, TBL_PARAMS, i, 0x1c);
const magicRec = (wd: WorldRec, i: number) => tblRec(wd, TBL_MAGIC_ITEMS, i, 0x44);

// ------------------------------------------------------------------------------------------------- mapa dos itens

/** registra o item novo (new 0x401880 do tamanho da classe) */
function itemAlloc(wd: WorldRec, vt: number): ItemRec {
  const it = new ItemRec();
  it.addr = wd.allocObj(ITEM_SIZE[vt]!) >>> 0;
  wd.items.set(it.addr, it);
  return it;
}

/** vtable+4 (deleting destructor, 1): os efeitos da lista +0x20 são destruídos (0x50d6d6 → 0x53b120..) e o item sai. */
export function itemDelete(wd: WorldRec, it: ItemRec): void {
  for (const e of it.magic) deletePayload(wd, e.addr);
  it.magic = [];
  wd.items.delete(it.addr >>> 0);
}

/** 0x544120 (cdecl): o id +0x40 = material << 12 | slot << 8 | shape << 5 | classe. */
export function fn_0x544120(p1: number, p2: number, p3: number, p4: number): number {
  return (((p3 & 0xff) << 0xc) | ((p1 & 0xff) << 8) | ((p2 & 0xff) << 5) | (p4 & 0xff)) >>> 0;
}

/** 0x522e5c (fastcall): a base do item — 0x50d493 (+0x14 = 0, objeto de mapa novo, 0x50d6ae) e os campos do item zerados. */
function fn_0x522e5c(wd: WorldRec, it: ItemRec): void {
  objBase(wd, it);
  it.vtbl = VT_ITEM;
  it.f3c = 0; it.f40 = 0; it.f42 = 1; it.f44 = 0; it.f45 = 0; it.f46 = 0; it.f0c = 0; it.f4a = 1; it.f08 = 0; it.f4c = 0; it.f4d = 0;
  it.f50 = 0;
}

/** o item "mágico" (0x522fab/0x522ee0): os campos escritos um a um (a base 0x50d493 e os do item) */
function magicBase(wd: WorldRec, it: ItemRec): void {
  objBase(wd, it);
  it.vtbl = VT_ITEM;
  it.f3c = 0; it.f40 = 0; it.f42 = 1; it.f44 = 0; it.f45 = 0; it.f46 = 0; it.f0c = 0; it.f48 = 0; it.f4a = 1; it.f08 = 0; it.f4c = 0;
  it.f4d = 0; it.f50 = 0;
}

// ------------------------------------------------------------------------------------------------- armadura, escudo, arma

/** new 0x6c + 0x5275d2 (thiscall; shape, material, classe): a armadura. */
export function armorNew(wd: WorldRec, shape: number, material: number, cls: number, h: ItemHooks): ItemRec {
  const it = itemAlloc(wd, VT_ARMOR);
  fn_0x522e5c(wd, it);
  it.ext.fill(0, 0x56 - 0x54, 0x56 - 0x54 + 0x16);   // 0x5155c7 (+0x56, 0x16 bytes)
  it.vtbl = VT_ARMOR;
  it.f45 = shape & 0xff; it.f46 = material & 0xff; it.f0c = cls & 0xff; it.f50 = 0;
  fn_0x52765b(wd, it, h);
  return it;
}

/** 0x52765b (fastcall): a armadura pela classe +0xc (tabela 0x68f52c), o slot (coluna 4) < 0xd; senão aviso no registro (stub). */
function fn_0x52765b(wd: WorldRec, it: ItemRec, h: ItemHooks): void {
  it.set8(0x54, 0);
  it.f3c = tblRec(wd, TBL_ARMORS, it.f0c & 0xffff, 0x40);
  it.set8(0x54, recCol(wd, it.f3c, 4));
  if (it.e8(0x54) < 0xd) {
    it.f44 = 1;
    const s = shapeRec(wd, it.f45), m = materialRec(wd, it.f46), d = wd.data;
    it.set16(0x58, crtFtol(recCol(wd, it.f3c, 10) * d.f64(m + 0x58) * d.f64(s + 0x58)));
    it.set16(0x56, crtFtol(recCol(wd, it.f3c, 9) * d.f64(m + 0x50) * d.f64(s + 0x50) + 0.5));
    it.f48 = (crtFtol(d.f64(m + 0x60) * d.f64(s + 0x60)) << 16) >> 16;
    it.f4a = (crtFtol(recCol(wd, it.f3c, 3) * d.f64(m + 0x38) * d.f64(s + 0x38) + 0.5) << 16) >> 16;
    itemPrice(wd, it, h);
    it.f40 = fn_0x544120(it.e8(0x54), it.f45, it.f46, it.f0c) & 0xffff;
  }
  // senão: Server_Log (stub: registro)
}

/** new 0x6c + 0x528084 (thiscall; shape, material, classe): o escudo. */
export function shieldNew(wd: WorldRec, shape: number, material: number, cls: number, h: ItemHooks): ItemRec {
  const it = itemAlloc(wd, VT_SHIELD);
  fn_0x522e5c(wd, it);
  it.ext.fill(0, 0, 0x16);   // 0x5155c7 (+0x54, 0x16 bytes)
  it.vtbl = VT_SHIELD;
  it.f45 = shape & 0xff; it.f46 = material & 0xff; it.f0c = cls & 0xff; it.f50 = 0;
  fn_0x52810d(wd, it, h);
  return it;
}

/** 0x52810d (fastcall): o escudo pela classe +0xc (tabela 0x68f518). */
function fn_0x52810d(wd: WorldRec, it: ItemRec, h: ItemHooks): void {
  it.f3c = tblRec(wd, TBL_SHIELDS, it.f0c & 0xffff, 0x40);
  it.f44 = 1;
  const s = shapeRec(wd, it.f45), m = materialRec(wd, it.f46), d = wd.data;
  it.set16(0x56, crtFtol(recCol(wd, it.f3c, 10) * d.f64(m + 0x58) * d.f64(s + 0x58)));
  it.set16(0x54, crtFtol(recCol(wd, it.f3c, 9) * d.f64(m + 0x50) * d.f64(s + 0x50) + 0.5));
  it.f48 = (crtFtol(d.f64(m + 0x60) * d.f64(s + 0x60)) << 16) >> 16;
  it.f4a = (crtFtol(recCol(wd, it.f3c, 3) * d.f64(m + 0x38) * d.f64(s + 0x38) + 0.5) << 16) >> 16;
  itemPrice(wd, it, h);
  it.f40 = fn_0x544120(2, it.f45, it.f46, it.f0c) & 0xffff;
}

/** new 0x88 + 0x528a07 (thiscall; shape, material, classe): a arma. */
export function weaponNew(wd: WorldRec, shape: number, material: number, cls: number, h: ItemHooks): ItemRec {
  const it = itemAlloc(wd, VT_WEAPON);
  fn_0x522e5c(wd, it);
  it.ext.fill(0, 0x56 - 0x54, 0x56 - 0x54 + 0x16);   // 0x515825 → 0x51583b (o dano +0x56)
  it.ext.fill(0, 0x6e - 0x54, 0x6e - 0x54 + 0x16);   // 0x5155c7 (+0x6e, 0x16 bytes)
  it.vtbl = VT_WEAPON;
  it.f45 = shape & 0xff; it.f46 = material & 0xff; it.f0c = cls & 0xff; it.f50 = 0;
  fn_0x528a9b(wd, it, h);
  return it;
}

/** 0x528a9b (fastcall): +0x54 = 1, sem magia (+0x84); material < 0x10 e classe < [0x68f540+8]: a arma pela classe (0x528c92), o preço
 *  e o id; senão aviso "Invalid weapon" no registro (stub). */
function fn_0x528a9b(wd: WorldRec, it: ItemRec, h: ItemHooks): void {
  it.set8(0x54, 1);
  it.spell = null;
  if ((it.f46 & 0xff) < 0x10 && (it.f0c & 0xffff) < tblCount(wd, TBL_WEAPONS)) {
    it.f3c = tblRec(wd, TBL_WEAPONS, it.f0c & 0xffff, 0x40);
    it.tplF0f = recCol(wd, it.f3c, 0xf);   // não é do exe: o espelho da coluna [0xf] do registro da classe (a morte 0x510a70 a lê)
    it.f44 = 2;
    fn_0x528c92(wd, it, it.f3c);
    itemPrice(wd, it, h);
    it.f40 = fn_0x544120(1, it.f45, it.f46, it.f0c) & 0xffff;
  }
  // senão: Server_Log (stub: registro)
}

/** 0x528c92 (thiscall; registro da classe): os atributos da arma (colunas × material × shape, x87 do assembly). */
function fn_0x528c92(wd: WorldRec, it: ItemRec, cls: number): void {
  const s = shapeRec(wd, it.f45), m = materialRec(wd, it.f46), d = wd.data;
  it.set8(0x64, crtFtol(recCol(wd, cls, 6) * d.f64(m + 0x40) * d.f64(s + 0x40) + 0.5));
  it.set8(0x65, crtFtol(recCol(wd, cls, 7) * d.f64(m + 0x40) * d.f64(s + 0x40) - it.e8(0x64) + 0.5));
  it.set16(0x56, crtFtol(recCol(wd, cls, 8) * d.f64(m + 0x48) * d.f64(s + 0x48) + 0.5));
  it.set16(0x6e, crtFtol(recCol(wd, cls, 9) * d.f64(m + 0x50) * d.f64(s + 0x50) + 0.5));
  it.f48 = (crtFtol(d.f64(m + 0x60) * d.f64(s + 0x60)) << 16) >> 16;
  it.f4a = (crtFtol(recCol(wd, cls, 3) * d.f64(m + 0x38) * d.f64(s + 0x38) + 0.5) << 16) >> 16;
  it.set8(0x54, recCol(wd, cls, 0xb) === -1 ? 1 : recCol(wd, cls, 0xb));
}

// ------------------------------------------------------------------------------------------------- pelo nome (a criação)

/** 0x4fa6c6 (cdecl; saída, texto, nome): sem "{" (Find 0x5a1cf8), o nome é o texto e a saída ""; senão o nome é o texto até a "{" sem
 *  os brancos da direita (0x59e453) e a saída o que está entre a "{" e a "}" (sem "}": até o fim). Devolve [saída, nome]. */
export function fn_0x4fa6c6(param_2: string): [string, string] {
  const local_18 = param_2.indexOf("{");
  if (local_18 === -1) return ["", param_2];
  const param_3 = cstrTrimRight(cstrLeft(param_2, local_18));
  let local_14 = param_2.indexOf("}");
  if (local_14 === -1) local_14 = param_2.length;   // 0x4029a0
  return [cstrMid(cstrLeft(param_2, local_14), local_18 + 1), param_3];
}

/** 0x4fa437 (shapes, [0x68f4f0]+0x14) e 0x4fa583 (materiais, +0): do último registro ao primeiro, o 1.º nome contido no texto (Find
 *  0x59e063) dá o índice e sai do texto com o caractere seguinte (Left + Mid); nenhum: `none` (0 shape, 0xf material) e o texto igual. */
function nameTableFind(wd: WorldRec, tbl: number, param_1: string, none: number): [number, string] {
  for (let local_14 = tblCount(wd, tbl) - 1; 0 <= local_14; local_14--) {
    const rec = tblRec(wd, tbl, local_14, 0x68);
    const local_18 = param_1.indexOf(recStr(wd, rec + 4));
    if (local_18 !== -1) return [local_14 & 0xff, cstrLeft(param_1, local_18) + cstrMid(param_1, local_18 + recStrLen(wd, rec + 4) + 1)];
  }
  return [none, param_1];
}
export const fn_0x4fa437 = (wd: WorldRec, name: string): [number, string] => nameTableFind(wd, TBL_SHAPES, name, 0);
export const fn_0x4fa583 = (wd: WorldRec, name: string): [number, string] => nameTableFind(wd, TBL_MATERIALS, name, 0xf);

/** 0x4fa7e1 (thiscall; [0x68f4f0]; material, nome): material com "Leather" no nome → "Soft " + o nome sem brancos à esquerda (0x59e49c);
 *  com "Wood" → "Wooden " + ele. */
export function fn_0x4fa7e1(wd: WorldRec, param_1: number, param_2: string): string {
  const nm = recStr(wd, materialRec(wd, param_1) + 4);
  if (nm.indexOf("Leather") !== -1) return "Soft " + cstrTrimLeft(param_2);
  if (nm.indexOf("Wood") !== -1) return "Wooden " + cstrTrimLeft(param_2);
  return param_2;
}

/** 0x53eb10 (cdecl; tabela de classes, nome): do último registro ao 1.º (o 0 não), o índice do de nome igual (0x402a00); nenhum: 0. */
export function fn_0x53eb10(wd: WorldRec, tbl: number, param_2: string): number {
  for (let local_8 = tblCount(wd, tbl) - 1; 1 <= local_8; local_8--) if (recStr(wd, tblRec(wd, tbl, local_8, 0x40) + 4) === param_2) return local_8;
  return 0;
}

/** new 0x88 + 0x528808 (thiscall; texto): a arma pelo nome — shape, material e a classe (0x53eb10 nas armas); sem classe "Invalid weapon"
 *  no registro (stub) e o item fica sem a classe; senão 0x528a9b e os efeitos do "{...}" (0x523913). */
export function weaponByName(wd: WorldRec, param_1: string, h: ItemHooks = {}): ItemRec {
  const it = itemAlloc(wd, VT_WEAPON);
  fn_0x522e5c(wd, it);
  it.ext.fill(0, 0x56 - 0x54, 0x56 - 0x54 + 0x16);   // 0x515825 (+0x56)
  it.ext.fill(0, 0x6e - 0x54, 0x6e - 0x54 + 0x16);   // 0x5155c7 (+0x6e)
  it.vtbl = VT_WEAPON;
  it.set8(0x54, 1); it.f0c = 0; it.spell = null; it.f50 = 0;
  let [local_18, local_14] = fn_0x4fa6c6(param_1);
  [it.f45, local_14] = fn_0x4fa437(wd, local_14);
  [it.f46, local_14] = fn_0x4fa583(wd, local_14);
  it.f0c = fn_0x53eb10(wd, TBL_WEAPONS, local_14) & 0xffff;
  if ((it.f0c & 0xffff) === 0) return it;   // "Invalid weapon": Server_Log (stub: registro)
  fn_0x528a9b(wd, it, h);
  if (0 < local_18.length) fn_0x523913(wd, it, local_18, h);
  return it;
}

/** new 0x6c + 0x527e23 (thiscall; texto): o escudo pelo nome — shape, material, 0x4fa7e1, o texto até " Shield" (se houver depois do
 *  começo) e a classe igual na tabela 0x68f518; sem classe (ou material > 0xf) aviso no registro (stub); senão 0x52810d e os efeitos. */
export function shieldByName(wd: WorldRec, param_1: string, h: ItemHooks = {}): ItemRec {
  const it = itemAlloc(wd, VT_SHIELD);
  fn_0x522e5c(wd, it);
  it.ext.fill(0, 0, 0x16);   // 0x5155c7 (+0x54)
  it.vtbl = VT_SHIELD;
  it.f0c = 0; it.f50 = 0;
  let [local_20, local_14] = fn_0x4fa6c6(param_1);
  [it.f45, local_14] = fn_0x4fa437(wd, local_14);
  [it.f46, local_14] = fn_0x4fa583(wd, local_14);
  local_14 = fn_0x4fa7e1(wd, it.f46, local_14);
  const local_1c = local_14.indexOf(" Shield");
  if (0 < local_1c) local_14 = cstrLeft(local_14, local_1c);
  for (let local_18 = tblCount(wd, TBL_SHIELDS) - 1; 1 <= local_18; local_18--) {
    if (local_14 === recStr(wd, tblRec(wd, TBL_SHIELDS, local_18, 0x40) + 4)) { it.f0c = local_18 & 0xffff; break; }   // 0x402a20
  }
  if ((it.f0c & 0xffff) === 0 || 0xf < (it.f46 & 0xff)) return it;   // Server_Log (stub: registro)
  fn_0x52810d(wd, it, h);
  if (0 < local_20.length) fn_0x523913(wd, it, local_20, h);
  return it;
}

/** new 0x6c + 0x5273f0 (thiscall; texto): a armadura pelo nome — shape, material, 0x4fa7e1 e a classe (0x53eb10 nas armaduras); sem
 *  classe (ou material > 0xf) aviso no registro (stub); senão 0x52765b e os efeitos. */
export function armorByName(wd: WorldRec, param_1: string, h: ItemHooks = {}): ItemRec {
  const it = itemAlloc(wd, VT_ARMOR);
  fn_0x522e5c(wd, it);
  it.ext.fill(0, 0x56 - 0x54, 0x56 - 0x54 + 0x16);   // 0x5155c7 (+0x56)
  it.vtbl = VT_ARMOR;
  it.f0c = 0; it.set8(0x54, 0); it.f50 = 0;
  let [local_18, local_14] = fn_0x4fa6c6(param_1);
  [it.f45, local_14] = fn_0x4fa437(wd, local_14);
  [it.f46, local_14] = fn_0x4fa583(wd, local_14);
  local_14 = fn_0x4fa7e1(wd, it.f46, local_14);
  it.f0c = fn_0x53eb10(wd, TBL_ARMORS, local_14) & 0xffff;
  if ((it.f0c & 0xffff) === 0 || 0xf < (it.f46 & 0xff)) return it;   // Server_Log (stub: registro)
  fn_0x52765b(wd, it, h);
  if (0 < local_18.length) fn_0x523913(wd, it, local_18, h);
  return it;
}

// ------------------------------------------------------------------------------------------------- item mágico

/** new 0x54 + 0x522fab (thiscall; nome): o item mágico pelo nome na tabela 0x68f554 (1..n−1, igualdade de CString 0x402a00); sem
 *  classe, aviso "Invalind Item" no registro (stub); senão 0x523148(0xe). */
export function magicItemByName(wd: WorldRec, name: string, h: ItemHooks): ItemRec {
  const it = itemAlloc(wd, VT_ITEM);
  magicBase(wd, it);
  it.f0c = 0;
  for (let local_14 = 1; local_14 < tblCount(wd, TBL_MAGIC_ITEMS); local_14++) {
    if (recStr(wd, magicRec(wd, local_14) + 4) === name) { it.f0c = local_14 & 0xffff; break; }
  }
  if ((it.f0c & 0xffff) !== 0) fn_0x523148(wd, it, 0xe, h);
  return it;
}

/** new 0x54 + 0x522ee0 (thiscall; slot, classe): o item mágico pela classe. */
export function magicItemByClass(wd: WorldRec, slot: number, cls: number, h: ItemHooks): ItemRec {
  const it = itemAlloc(wd, VT_ITEM);
  magicBase(wd, it);
  it.f0c = cls & 0xff;
  fn_0x523148(wd, it, slot, h);
  return it;
}

// ------------------------------------------------------------------------------------------------- pelo id

/** 0x4fbf99 (thiscall; o `this` não é lido; slot, shape, material, classe): a fábrica pelo slot — 1 arma (new 0x88 + 0x528a07), 2 escudo
 *  (new 0x6c + 0x528084), 3..0xd armadura (new 0x6c + 0x5275d2), 0xe item mágico (new 0x54 + 0x522ee0(0xe, classe)); outro → 0. */
export function itemFactory(wd: WorldRec, slot: number, shape: number, material: number, cls: number, h: ItemHooks = {}): ItemRec | null {
  const param_1 = slot & 0xff;
  if (param_1 === 1) return weaponNew(wd, shape, material, cls, h);
  if (param_1 === 2) return shieldNew(wd, shape, material, cls, h);
  if (param_1 < 3 || 0xd < param_1) {
    if (param_1 === 0xe) return magicItemByClass(wd, 0xe, cls, h);
    return null;
  }
  return armorNew(wd, shape, material, cls, h);
}

/** 0x4fbf01 (thiscall; id): o item pelo id +0x40 (o id do items.json; 0x544120): slot = bits 8..11; no item mágico (slot 0xe) a classe é
 *  o byte baixo inteiro e shape/material 0, senão shape = bits 5..7, material = bits 12..15, classe = bits 0..4. Chamado pela carga dos
 *  sacos do mapa (0x564072) e pelo script (0x57800b). */
export function itemById(wd: WorldRec, id: number, h: ItemHooks = {}): ItemRec | null {
  const v = id & 0xffff, slot = (v >> 8) & 0xf;
  if (slot === 0xe) return itemFactory(wd, slot, 0, 0, v & 0xff, h);
  return itemFactory(wd, slot, (v >> 5) & 7, (v >> 0xc) & 0xf, v & 0x1f, h);
}

/** 0x523148 (thiscall; slot): o registro da classe (+0x3c), o tipo pelo começo do nome (CString::Find == 0: "Potion" 3, "Book" 5,
 *  "Scroll"/"SuperScroll" 4), o id, os efeitos do texto da tabela (+0x40, se não vazio: 0x523913) e o preço. Classe fora da tabela:
 *  aviso no registro (stub). */
function fn_0x523148(wd: WorldRec, it: ItemRec, slot: number, h: ItemHooks): void {
  if ((it.f0c & 0xffff) < tblCount(wd, TBL_MAGIC_ITEMS)) {
    it.f3c = magicRec(wd, it.f0c & 0xffff);
    const name = recStr(wd, it.f3c + 4);
    if (name.indexOf("Potion") === 0) it.f44 = 3;
    else if (name.indexOf("Book") === 0) it.f44 = 5;
    else if (name.indexOf("Scroll") === 0) it.f44 = 4;
    else if (name.indexOf("SuperScroll") === 0) it.f44 = 4;
    it.f40 = fn_0x544120(slot, it.f45, it.f46, it.f0c) & 0xffff;
    const rec = magicRec(wd, it.f0c & 0xffff);
    if (0 < recStrLen(wd, rec + 0x40)) fn_0x523913(wd, it, recStr(wd, rec + 0x40), h);
    itemPrice(wd, it, h);
  }
}

/** 0x523913 (thiscall; texto): os efeitos do texto entram na lista +0x20 (0x51e78e) e o preço é refeito. */
export function fn_0x523913(wd: WorldRec, it: ItemRec, text: string, h: ItemHooks = {}): void {
  fn_0x51e78e(wd, text, it);
  itemPrice(wd, it, h);
}

/** 0x51e78e (cdecl; texto, lista): minúsculo, sem brancos nas pontas, "," no fim; cada pedaço até a vírgula (sem brancos) vira um
 *  efeito (0x51e8fa) que entra no fim da lista. */
export function fn_0x51e78e(wd: WorldRec, text: string, it: ItemRec): void {
  let local_14 = text;
  local_14 = cstrTrimLeft(cstrTrimRight(local_14.toLowerCase()));
  local_14 += ",";
  let local_20 = local_14.indexOf(",");
  while (local_20 !== -1) {
    const local_1c = cstrTrimLeft(cstrTrimRight(cstrLeft(local_14, local_20)));
    const local_18 = fn_0x51e8fa(wd, local_1c);
    if (local_18 !== null) it.magic.push(local_18);
    local_14 = cstrTrimLeft(cstrTrimRight(cstrRight(local_14, local_14.length - local_20 - 1)));
    local_20 = local_14.indexOf(",");
  }
}

// ------------------------------------------------------------------------------------------------- preço (vtable+0x4c)

/** Ganchos dos itens (não é do exe). */
export interface ItemHooks {
  /** nada por enquanto */
}

/** vtable+0x4c do item (o preço +0x1c): 0x527862 armadura, 0x52823a escudo, 0x528e04 arma, 0x52340f mágico. */
export function itemPrice(wd: WorldRec, it: ItemRec, _h: ItemHooks = {}): number {
  switch (it.vtbl >>> 0) {
    case VT_ARMOR: case VT_SHIELD: return fn_0x527862(wd, it, false);
    case VT_WEAPON: return fn_0x527862(wd, it, true);
    case VT_ITEM: return fn_0x52340f(wd, it);
    default: throw new NotPorted(`vtable+0x4c do item 0x${(it.vtbl >>> 0).toString(16)}`);
  }
}

/** 0x527862 / 0x52823a / 0x528e04 (fastcall): preço = ftol(coluna 2 × material+0x30 × shape+0x30 + 0,5); os efeitos: um de tipo 1 dá
 *  o preço dele (+0x40) e acaba; na arma, o "castSpell" (0x29) soma o preço dele (vtable+0x4c da carga, 0x51f48d); os outros somam o
 *  custo (0x51e318) e o preço ganha (1,5^(Σ/70) + 1) × Σ × 50 (0x51e41a); teto 19 999 999. */
export function fn_0x527862(wd: WorldRec, it: ItemRec, weapon: boolean): number {
  const s = shapeRec(wd, it.f45), m = materialRec(wd, it.f46), d = wd.data;
  it.f1c = crtFtol(recCol(wd, it.f3c, 2) * d.f64(m + 0x30) * d.f64(s + 0x30) + 0.5);
  let local_14 = 0;
  for (const e of it.magic) {
    if ((e.f3c & 0xff) === 1) { it.f1c = getI40(e); return it.f1c; }
    if (weapon && (e.f3c & 0xff) === 0x29) it.f1c = (it.f1c + fn_0x51f48d(wd, e)) | 0;
    else local_14 = (local_14 + fn_0x51e318(wd, e)) | 0;
  }
  it.f1c = (it.f1c + fn_0x51e41a(local_14)) | 0;
  it.f1c = it.f1c < 19999999 ? it.f1c : 19999999;
  return it.f1c;
}

/** 0x52340f (fastcall): preço do item mágico = coluna 0; o livro (5): o preço da magia do 1.º efeito (definição[0x15]) ou 0 sem
 *  efeito; o pergaminho (4): coluna 0. */
export function fn_0x52340f(wd: WorldRec, it: ItemRec): number {
  it.f1c = recCol(wd, it.f3c, 0);
  if ((it.f44 & 0xff) === 5) {
    const e = it.magic[0];
    it.f1c = e === undefined ? 0 : wd.spellDefCol((e.f40 << 16) >> 16, 0x15);
  }
  if ((it.f44 & 0xff) === 4) it.f1c = recCol(wd, it.f3c, 0);
  return it.f1c;
}

/** 0x51e318 (fastcall; carga): o custo do efeito = coluna 0 do parâmetro × (0x29: +0x42; dano 0x2c..0x30: os dois bytes de +0x40;
 *  os outros: +0x40 i32); tipo 0 → 0. */
export function fn_0x51e318(wd: WorldRec, e: SpellPayloadRec): number {
  const k = e.f3c & 0xff;
  if (k === 0) return 0;
  const c0 = recCol(wd, paramRec(wd, k), 0);
  if (k === 0x29) return Math.imul((e.f42 << 16) >> 16, c0);
  if (k === 0x2c || k === 0x2d || k === 0x2e || k === 0x2f || k === 0x30) return Math.imul((e.f40 & 0xff) + ((e.f40 >> 8) & 0xff), c0);
  return Math.imul(getI40(e), c0);
}

/** 0x51e41a (thiscall; Σ): ftol((pow(1,5, Σ / 70) + 1) × Σ × 50) (x87: fild Σ, fdiv 70, pow, fadd 1, fimul Σ, fmul 50). */
export function fn_0x51e41a(param_1: number): number {
  return crtFtol((Math.pow(1.5, param_1 / 70.0) + 1.0) * param_1 * 50.0);
}

/** 0x51f48d (vtable+0x4c da carga "Effect"): o "castSpell" (0x29): +0x1c = ftol(2^(log(+0x42/30 + 1) / log 1,2) × definição[0x14] ×
 *  10); os outros: 0. */
export function fn_0x51f48d(wd: WorldRec, e: SpellPayloadRec): number {
  if ((e.f3c & 0xff) === 0x29) {
    const p = Math.imul(wd.spellDefCol((e.f40 << 16) >> 16, 0x14), 10);
    const x = Math.log(((e.f42 << 16) >> 16) / 30.0 + 1.0) / Math.log(1.2);
    e.f1c = crtFtol(Math.pow(2.0, x) * p);
  } else {
    e.f1c = 0;
  }
  return e.f1c | 0;
}

// ------------------------------------------------------------------------------------------------- cópia (vtable+0x40) e igualdade

/** vtable+0x40 (fastcall): uma unidade sai do item (+0x42 − 1) numa cópia nova com +0x42 = 1 (0x527bba armadura, 0x52959a arma,
 *  0x5283df escudo, 0x523839 mágico). */
export function itemSplitOne(wd: WorldRec, src: ItemRec): ItemRec {
  src.f42 = ((src.f42 - 1) << 16) >> 16;
  const it = itemAlloc(wd, src.vtbl >>> 0);
  fn_0x5232bb(wd, it, src);
  switch (src.vtbl >>> 0) {
    case VT_ARMOR:   // 0x527992: +0x54 e os 0x16 bytes de +0x56
      it.ext.fill(0, 2, 2 + 0x16);
      it.vtbl = VT_ARMOR;
      it.set8(0x54, src.e8(0x54));
      it.ext.set(src.ext.subarray(2, 2 + 0x16), 2);
      break;
    case VT_WEAPON:   // 0x528fd8: +0x54 e os 0x2e bytes de +0x56; a magia +0x84 refeita (new 0x14 + 0x51906d)
      it.ext.fill(0, 2, 2 + 0x16);
      it.ext.fill(0, 0x1a, 0x1a + 0x16);
      it.vtbl = VT_WEAPON;
      it.set8(0x54, src.e8(0x54));
      it.ext.set(src.ext.subarray(2, 2 + 0x2e), 2);
      if (src.spell !== null) throw new NotPorted("0x51906d (cópia da arma com magia)");
      it.spell = null;
      break;
    case VT_SHIELD:   // 0x52836a: os 0x16 bytes de +0x54
      it.ext.fill(0, 0, 0x16);
      it.vtbl = VT_SHIELD;
      it.ext.set(src.ext.subarray(0, 0x16), 0);
      break;
    case VT_ITEM:
      break;
    default: throw new NotPorted(`vtable+0x40 do item 0x${(src.vtbl >>> 0).toString(16)}`);
  }
  it.f42 = 1;
  return it;
}

/** 0x5232bb (thiscall; origem): a cópia da base (0x50d772: +0xc, +0xe, +0x14, +8, +0x18, +0x1c e o objeto de mapa) e dos campos do
 *  item; cada efeito da lista copiado (new 0x48 + 0x51cb98) no fim da lista nova. */
function fn_0x5232bb(wd: WorldRec, it: ItemRec, src: ItemRec): void {
  it.f0c = src.f0c; it.f0e = src.f0e; it.f14 = src.f14; it.f08 = src.f08; it.f18 = src.f18; it.f1c = src.f1c;
  it.mapObj = fn_0x54feae(new MapObjRec(), src.mapObj);
  it.vtbl = VT_ITEM;
  it.f3c = src.f3c; it.f40 = src.f40; it.f42 = src.f42; it.f44 = src.f44; it.f45 = src.f45; it.f46 = src.f46; it.f0c = src.f0c;
  it.f48 = src.f48; it.f4a = src.f4a; it.f4c = src.f4c; it.f4d = src.f4d;
  for (const e of src.magic) it.magic.push(fn_0x51cb98(wd, e));
}

/** 0x52350b (thiscall; outro): iguais para juntar — mesmo id +0x40 e os dois empilháveis (0x5234c2); nenhum empilhável e as listas
 *  de efeitos iguais par a par (0x544180 → 0x51cbfb: tipo, +0x40 i32, bits). */
export function fn_0x52350b(a: ItemRec, b: ItemRec, stackable: (it: ItemRec) => number): number {
  if ((a.f40 & 0xffff) === (b.f40 & 0xffff)) {
    if (stackable(a) !== 0 && stackable(b) !== 0) return 1;
    if (stackable(a) === 0 && stackable(b) === 0) {
      let i = 0;
      for (; i < a.magic.length && i < b.magic.length; i++) {
        const x = a.magic[i]!, y = b.magic[i]!;
        const eq = (x.f3c & 0xff) === (y.f3c & 0xff) && getI40(x) === getI40(y) && (x.f3d & 0xff) === (y.f3d & 0xff);
        if (!eq) return 0;
      }
      return i === a.magic.length && i === b.magic.length ? 1 : 0;
    }
  }
  return 0;
}
