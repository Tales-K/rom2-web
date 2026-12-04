/**
 * As sessões dos clientes da loja (CShop, exe/shop.ts; F2 item 12 D3b): quem entra (pacote 0x32 de Server_PacketDispatcher 0x4f515d →
 * 0x521099 → 0x5228c1) ganha uma sessão de 0xa0 B (0x52195e) com a sua vista das 4 prateleiras (ponteiros para os itens da loja, +0x4c
 * = quantas vistas os seguram; 0x5224e7) e a mesa (+0x78, uma mochila: os itens da loja têm +0x14 = 0, os do cliente o jogador dele).
 * O pacote 0x22 move itens: prateleira (5..8) ↔ mesa (4) pela 0x52112f → 0x522baf → 0x521fd1 (tirar da prateleira parte o item:
 * 0x5217a2; o que volta vai pela categoria: Shop_SellToShopkeeper 0x521d4c → 0x52151c), mochila (2) → mesa pela 0x5211d7 → 0x522af3
 * (0x529c96) e mesa → mochila pela 0x52110b → 0x522b50 (0x529fb6). 0x33 compra (0x52115f → 0x522a71 → 0x521c29: os itens da loja na
 * mesa, na ordem, enquanto houver ouro; vão para a mochila), 0x34 vende (0x52117b → 0x522ab2 → 0x521ae3: os do cliente com preço, por
 * ⌊preço × quantidade × 0,5 + 0,5⌋, para a prateleira), 0x35 devolve a mesa (0x5211bb → 0x522c75 → 0x5220d9) e 0x36 também sai
 * (0x5210c9 → 0x522936: a sessão destruída, 0x521a12; os itens esgotados que ninguém mais vê saem das prateleiras, 0x52182c).
 * Os envios ao cliente (0x521f3a: a mesa pelo 0x50338e, as vistas pelo 0x5035e4/0x503493) só deixam no servidor o +8 = 0 dos itens
 * enviados (0x5241bf); Server_Event 0x282000 o da mochila (sack.ts `serverEventPackSent`). Multijogador (fase 0x5102a3/0x5103ae):
 * NotPorted. O mesmo pacote 0x22 fora da loja (corpo 1, mochila 2, chão 3: `packetItemMove`) também está aqui.
 * Provas: tools/re/oracle/synth_townshop.py --sessions (pares synth_m10_townsess) em game/src/sim/test/exe_shop.ts.
 */
import { CListPtrIter } from "./mfc";
import { CShopShelfRec, fn_0x522d70, shopGenerate, type CShopHooks, type CShopRec } from "./shop";
import { EXE_GLOBALS, MapObjRec, PackRec, type ItemRec, type UnitRec, type WorldRec } from "./types";
import {
  cheatCreateGold, fn_0x529ae2, fn_0x529fb6, fn_0x553ab3, itemStackable, packAddItem, packDelete, packNew, sackAdd, sackCreate, serverEventPackSent,
  type SackHooks,
} from "./sack";
import { fn_0x52350b, itemDelete, itemSplitOne } from "./items";
import { fn_0x50f065, unitVt40 } from "./create";
import { unitVt48 } from "./equip";
import { vt30 } from "./vtables";
import { mapObjInit } from "./walk";
import { fn_0x510745, type CombatHooks } from "./combat";
import { mapObjCellX, mapObjCellY } from "./path";
import { NotPorted } from "./walk_action";

const s16 = (v: number) => (v << 16) >> 16;

/** vtable da sessão (0x52195e) */
export const VT_CSHOP_SESSION = 0x5d1340;

/** A sessão de um cliente (0xa0 B, vtable 0x5d1340; 0x52195e). */
export class CShopSessionRec {
  addr = 0;
  /** +0x04 4 vistas de 0x1c B (0x521467; +0x08/+0x24/+0x40/+0x5c = 1..4): ponteiros para os itens das prateleiras da loja */
  views: CShopShelfRec[] = [new CShopShelfRec(), new CShopShelfRec(), new CShopShelfRec(), new CShopShelfRec()];
  f74: UnitRec | null = null;       // +0x74 a unidade do cliente (0x52218b)
  table = new PackRec();            // +0x78 a mesa (mochila de 0x24 B dentro da sessão, 0x5299b3)
  f9c: CShopRec | null = null;      // +0x9c a loja
}

/** Ganchos de cliente das sessões (não são do servidor). */
export interface ShopSessionHooks extends CShopHooks, SackHooks, CombatHooks {
  /** 0x521f3a: a mesa (0) ou as vistas (−1 todas, k a k-ésima) enviadas ao cliente da sessão */
  clientShop?(ss: CShopSessionRec, which: number): void;
  /** Server_Log: "Invalid shop transaction - no such customer" (0x522af3/0x522b50/0x522baf/0x522c18/0x522c75) */
  log?(msg: string): void;
}

/** 0x543960 (fastcall; item): esgotado (+0x42 = 0). */
const fn_0x543960 = (it: ItemRec): boolean => s16(it.f42) === 0;

/** 0x5241bf no envio: o item vai no pacote (stub de cliente) e fica com +8 = 0. */
const sent = (it: ItemRec): void => { if ((it.f08 >>> 0) !== 0) it.f08 = 0; };

/** 0x52195e (fastcall; o `new 0xa0` 0x401880): as 4 vistas (0x521467) numeradas 1..4, a mesa (0x5299b3: +0x1c = 0x7fff, +0x20 = 0),
 *  +0x74 = +0x9c = 0. */
export function fn_0x52195e(wd: WorldRec): CShopSessionRec {
  const ss = new CShopSessionRec();
  ss.addr = wd.allocObj(0xa0) >>> 0;
  ss.table.addr = (ss.addr + 0x78) >>> 0;
  ss.table.f1c = 0x7fff;
  ss.table.f20 = 0;
  ss.f74 = null;
  ss.f9c = null;
  for (let i = 0; i < 4; i++) ss.views[i]!.f04 = i + 1;
  return ss;
}

/** 0x521860 (fastcall; vista): +0x4c −1 em cada item e a vista vazia (0x543710). */
function fn_0x521860(sh: CShopShelfRec): void {
  for (let local_8 = 0; local_8 < sh.items.length; local_8++) {
    const it = sh.items[local_8]!;
    it.f4c = (it.f4c - 1) & 0xff;
  }
  sh.items = [];
}

/** vtable+4(1) da sessão (0x543730 → 0x521a12 e delete): as vistas soltas (0x521860), +0x74 = 0, a loja com um cliente a menos
 *  (+4 −1) e +0x9c = 0, a mesa destruída com os itens (0x5299dd → 0x544c20). */
export function sessionDelete(wd: WorldRec, ss: CShopSessionRec): void {
  for (let local_14 = 0; local_14 < 4; local_14++) fn_0x521860(ss.views[local_14]!);
  ss.f74 = null;
  ss.f9c!.f04 = (ss.f9c!.f04 - 1) | 0;
  ss.f9c = null;
  packDelete(wd, ss.table);
}

/** 0x52218b (thiscall; unidade): +0x74 = a unidade; devolve a de antes. */
export function fn_0x52218b(ss: CShopSessionRec, param_1: UnitRec | null): UnitRec | null {
  const uVar1 = ss.f74;
  ss.f74 = param_1;
  return uVar1;
}

/** 0x521f3a (thiscall; qual): 0 = a mesa ao cliente (0x50338e: pacote 0x76 com cada item da mesa); senão as vistas (0x5035e4: −1 as 4,
 *  k > 0 a k-ésima; 0x503493 item a item). O envio é stub; fica o +8 = 0 de cada item enviado (0x5241bf). */
export function fn_0x521f3a(wd: WorldRec, ss: CShopSessionRec, param_1: number, h: ShopSessionHooks = {}): void {
  if (param_1 === 0) {
    const it = new CListPtrIter();
    for (let a = it.first(ss.table.items); a !== 0; a = it.next()) sent(wd.itemAt(a));
  } else if (param_1 === -1) {
    for (let local_8 = 0; local_8 < 4; local_8++) for (const x of ss.views[local_8]!.items) if (x) sent(x);
  } else if (0 < param_1) {
    for (const x of ss.views[param_1 - 1]!.items) if (x) sent(x);
  }
  h.clientShop?.(ss, param_1);   // stub: cliente (0x50338e / 0x5035e4)
}

/** 0x522470 (thiscall; loja; sessão, qual): 0x521f3a(qual) em cada sessão que não é a dada. */
export function fn_0x522470(wd: WorldRec, cs: CShopRec, param_1: CShopSessionRec | null, param_2: number, h: ShopSessionHooks = {}): void {
  for (let local_8 = 0; local_8 < cs.sessions.length; local_8++) {
    const s = cs.sessions[local_8];
    if (s && s !== param_1) fn_0x521f3a(wd, s, param_2, h);
  }
}

/** 0x5224e7 (thiscall; loja; unidade): a sessão nova (new 0xa0 + 0x52195e) com +0x74 = unidade e +0x9c = a loja (+4 +1); cada vista
 *  recebe os itens não esgotados (0x543960) da prateleira, na ordem, com +0x4c +1. */
export function fn_0x5224e7(wd: WorldRec, cs: CShopRec, param_1: UnitRec): CShopSessionRec {
  const local_30 = fn_0x52195e(wd);
  local_30.f74 = param_1;
  local_30.f9c = cs;
  cs.f04 = (cs.f04 + 1) | 0;
  for (let local_14 = 0; local_14 < 4; local_14++) {
    const src = cs.shelves[local_14]!.items, dst = local_30.views[local_14]!;
    dst.items = new Array<ItemRec>(src.length);   // SetSize 0x543ef0
    let local_18 = 0;
    for (let local_1c = 0; local_1c < src.length; local_1c++) {
      if (!fn_0x543960(src[local_1c]!)) {
        dst.items[local_18] = src[local_1c]!;
        dst.items[local_18]!.f4c = (dst.items[local_18]!.f4c + 1) & 0xff;
        local_18++;
      }
    }
    dst.items.length = local_18;   // SetSize 0x543ef0
  }
  return local_30;
}

/** 0x52269b (thiscall; loja; unidade): o índice da sessão cujo cliente tem o mesmo jogador (+0x14) que a unidade, ou −1. */
export function fn_0x52269b(cs: CShopRec, param_1: UnitRec): number {
  for (let local_8 = 0; local_8 < cs.sessions.length; local_8++) {
    if (cs.sessions[local_8]!.f74!.owner === param_1.owner) return local_8;
  }
  return -1;
}

/** 0x5226f5 (thiscall; loja; unidade): a sessão do jogador da unidade (0x52269b) ou null. */
export function fn_0x5226f5(cs: CShopRec, param_1: UnitRec): CShopSessionRec | null {
  const iVar1 = fn_0x52269b(cs, param_1);
  return iVar1 === -1 ? null : cs.sessions[iVar1]!;
}

/** 0x52151c (thiscall; prateleira ou vista; &item): o item ganha +0x4d = o número da prateleira; junta (0x52350b) num igual (o novo
 *  empilhável; ou não empilhável e o da prateleira esgotado): contagem somada, o novo destruído (vtable+4) e `ref.it` = o da prateleira
 *  (1); senão entra no fim (Add; 0). */
export function fn_0x52151c(wd: WorldRec, sh: CShopShelfRec, ref: { it: ItemRec }): number {
  ref.it.f4d = sh.f04 & 0xff;
  for (let local_8 = 0; ; local_8++) {
    if (sh.items.length <= local_8) {
      sh.items.push(ref.it);
      return 0;
    }
    let merge = false;
    if (itemStackable(ref.it) !== 0 && fn_0x52350b(sh.items[local_8]!, ref.it, itemStackable) !== 0) merge = true;
    else if (itemStackable(ref.it) === 0 && s16(sh.items[local_8]!.f42) === 0 && fn_0x52350b(sh.items[local_8]!, ref.it, itemStackable) !== 0) merge = true;
    if (merge) {
      const piVar3 = sh.items[local_8]!;
      piVar3.f42 = s16(piVar3.f42 + ref.it.f42);
      itemDelete(wd, ref.it);
      ref.it = piVar3;
      return 1;
    }
  }
}

/** 0x5217a2 (thiscall; vista; posição, quantos): do item da posição (fora: null) sai uma cópia com `quantos` (no máximo a contagem):
 *  +0x42 −= quantos − 1 e a vtable+0x40 (−1 e a cópia com 1), que fica com +0x42 = quantos — o item da prateleira fica, mesmo esgotado. */
export function fn_0x5217a2(wd: WorldRec, sh: CShopShelfRec, param_1: number, param_2: number): ItemRec | null {
  if ((param_1 | 0) < sh.items.length && -1 < (param_1 | 0)) {
    const piVar2 = sh.items[param_1]!;
    if ((piVar2.f42 & 0xffff) < (param_2 | 0)) param_2 = piVar2.f42 & 0xffff;
    piVar2.f42 = s16(piVar2.f42 - ((param_2 + -1) & 0xffff));
    const iVar1 = itemSplitOne(wd, piVar2);
    iVar1.f42 = s16(param_2);
    return iVar1;
  }
  return null;
}

/** 0x52182c (thiscall; prateleira; posição): sai do CArray (RemoveAt; o item não é destruído). */
function fn_0x52182c(sh: CShopShelfRec, param_1: number): void {
  if ((param_1 | 0) < sh.items.length && -1 < (param_1 | 0)) sh.items.splice(param_1, 1);
}

/** a configuração das prateleiras (a mesma de Shop_Generate): o DLL no jogo de um jogador, senão o dono +0x70 */
function shopConfig(cs: CShopRec, h: CShopHooks): readonly number[] {
  if ((EXE_GLOBALS.f74 | 0) === 0) {
    if (!h.shopAssortment) throw new Error("0x521d4c: sem a configuração do DLL (GetShopAssortment)");
    return h.shopAssortment();
  }
  return Array.from(cs.owner!.shop!.subarray(0, 20));
}

/** 0x521d4c Shop_SellToShopkeeper (thiscall; sessão; item): a prateleira do item — a dele (+0x4d − 1) ou, sem ela, pela máscara da
 *  configuração (tipo +0x44: 3/4/5 livros 0x4000000, 2 armas 0x400000, 1 armaduras 0x1000000; o não empilhável que não é livro vai à
 *  1.ª mágica 0x20000000; senão à 1.ª da categoria não mágica, ou à 1.ª da categoria) — e o item entra nela (0x52151c); sem juntar
 *  lá, entra também na vista da sessão; juntou: +0x4c = 0 no da prateleira. 1 se juntou. */
export function shopSellToShopkeeper(wd: WorldRec, ss: CShopSessionRec, param_1: ItemRec, h: ShopSessionHooks = {}): number {
  let local_c = 0;
  if ((param_1.f4d & 0xff) === 0) {
    const local_8 = shopConfig(ss.f9c!, h);
    const mask = (c: number) => local_8[c * 5 + 4]! >>> 0;
    let uVar2 = 0;
    const t = param_1.f44 & 0xff;
    if (t === 5 || t === 4 || t === 3) uVar2 = 0x4000000;
    else if (t === 2) uVar2 = 0x400000;
    else if (t === 1) uVar2 = 0x1000000;
    const iVar1 = itemStackable(param_1);
    if (iVar1 === 0 && t !== 5) {
      for (; (mask(local_c) & 0x20000000) === 0 && local_c < 3; local_c++);
    } else {
      for (; ((mask(local_c) & uVar2) === 0 || (mask(local_c) & 0x20000000) !== 0) && local_c < 3; local_c++);
      if ((mask(local_c) & uVar2) === 0 || (mask(local_c) & 0x20000000) !== 0) {
        for (local_c = 0; (mask(local_c) & uVar2) === 0 && local_c < 3; local_c++);
      }
    }
  } else {
    local_c = (param_1.f4d & 0xff) - 1;
  }
  const ref = { it: param_1 };
  let iVar1 = fn_0x52151c(wd, ss.f9c!.shelves[local_c]!, ref);
  if (iVar1 === 0) iVar1 = fn_0x52151c(wd, ss.views[local_c]!, ref);
  else ref.it.f4c = 0;
  return iVar1;
}

/** 0x529c96 (thiscall; mochila; posição, item): como 0x529ae2, mas junta só num de mesmo id (+0x40), empilhável e com o mesmo +0x4d
 *  (sem mexer em +0x4d); senão entra na posição (InsertBefore) ou no fim. O peso +0x20 cresce. */
export function fn_0x529c96(wd: WorldRec, p: PackRec, param_1: number, param_2: ItemRec | null): void {
  if (param_2 === null) return;
  if (itemStackable(param_2) !== 0) {
    const it = new CListPtrIter();
    for (let a = it.first(p.items); a !== 0; a = it.next()) {
      const local_10 = wd.itemAt(a);
      if (s16(local_10.f40) === s16(param_2.f40) && itemStackable(local_10) !== 0 && (param_2.f4d & 0xff) === (local_10.f4d & 0xff)) {
        p.f20 = (p.f20 + Math.imul(s16(param_2.f4a), param_2.f42 & 0xffff)) | 0;
        local_10.f42 = s16(local_10.f42 + param_2.f42);
        local_10.f08 = (local_10.f08 | param_2.f08) >>> 0;
        itemDelete(wd, param_2);
        return;
      }
    }
  }
  let local_8 = p.items.head;
  if ((param_1 | 0) < p.items.getCount()) {
    for (let local_c = 0; local_c < (param_1 | 0); local_c++) local_8 = local_8!.next;
    p.items.insertBefore(local_8, param_2.addr);
  } else {
    p.items.addTail(param_2.addr);
  }
  p.f20 = (p.f20 + Math.imul(s16(param_2.f4a), param_2.f42 & 0xffff)) | 0;
  wd.items.set(param_2.addr >>> 0, param_2);
}

/** o aviso do fim da compra/venda: o ouro ao cliente (Cheat_CreateGold com 0), a carga (0x50f065 com 0) e Server_Event 0x282000 ao dono */
function customerRefresh(wd: WorldRec, u: UnitRec, h: ShopSessionHooks): void {
  cheatCreateGold(u.owner!, 0, h);
  fn_0x50f065(wd, u, 0, h);
  serverEventPackSent(wd, u);   // Server_Event(unidade, dono, 0x282000, 0xffb): o envio é stub; o +8 = 0 da mochila enviada
}

/** 0x521ae3 (fastcall; sessão): vende — cada item do cliente na mesa (+0x14 ≠ 0) com preço +0x1c ≠ 0: o jogador ganha
 *  ⌊quantidade × preço × 0,5 + 0,5⌋ (x87, 0x5d0828 = 0,5; ftol), o item sai da mesa (0x543760: o peso da mesa fica), +0x14 = 0 e vai à
 *  prateleira (Shop_SellToShopkeeper); se algum juntou, as outras sessões recebem as vistas; a mesa e as vistas ao cliente, o aviso. */
export function fn_0x521ae3(wd: WorldRec, ss: CShopSessionRec, h: ShopSessionHooks = {}): void {
  const u = ss.f74!;
  let bVar1 = false;
  const iter = new CListPtrIter();
  for (let a = iter.first(ss.table.items); a !== 0; a = iter.next()) {
    const local_10 = wd.itemAt(a);
    if ((local_10.f14 >>> 0) !== 0 && (local_10.f1c | 0) !== 0) {
      const lVar3 = Math.trunc(Math.imul(local_10.f42 & 0xffff, local_10.f1c | 0) * 0.5 + 0.5);
      u.owner!.f3c = (u.owner!.f3c + lVar3) | 0;
      ss.table.items.remove(a);
      local_10.f14 = 0;
      if (shopSellToShopkeeper(wd, ss, local_10, h) === 1) bVar1 = true;
    }
  }
  if (bVar1) fn_0x522470(wd, ss.f9c!, ss, -1, h);
  fn_0x521f3a(wd, ss, 0, h);
  fn_0x521f3a(wd, ss, -1, h);
  customerRefresh(wd, u, h);
}

/** 0x521c29 (fastcall; sessão): compra — os itens da loja na mesa (+0x14 = 0), na ordem: sem ouro para quantidade × preço, para;
 *  senão o jogador paga, o item sai da mesa (0x543760), +0x14 = o jogador, +0x4c = 0 e entra na mochila (Pack_AddItem). A mesa ao
 *  cliente e o aviso. */
export function fn_0x521c29(wd: WorldRec, ss: CShopSessionRec, h: ShopSessionHooks = {}): void {
  const u = ss.f74!, p = u.owner!;
  const iter = new CListPtrIter();
  for (let a = iter.first(ss.table.items); a !== 0; a = iter.next()) {
    const local_10 = wd.itemAt(a);
    if ((local_10.f14 >>> 0) === 0) {
      const cost = Math.imul(local_10.f1c | 0, local_10.f42 & 0xffff);
      if ((p.f3c | 0) < cost) break;
      p.f3c = (p.f3c - cost) | 0;
      ss.table.items.remove(a);
      local_10.f14 = p.addr >>> 0;
      local_10.f4c = 0;
      packAddItem(wd, u.f7c!, local_10);
    }
  }
  fn_0x521f3a(wd, ss, 0, h);
  customerRefresh(wd, u, h);
}

/** 0x521fd1 (thiscall; sessão; de, posição, para, posição, quantos): de 4 (a mesa, 0x529fb6) ou de uma vista 5..8 (0x5217a2; as outras
 *  sessões recebem essa vista); nada ou esgotado: só reenvia a origem. Para 4 entra na mesa (0x529c96); senão volta à prateleira
 *  (Shop_SellToShopkeeper; juntou: as vistas às outras sessões). */
export function fn_0x521fd1(wd: WorldRec, ss: CShopSessionRec, param_1: number, param_2: number, param_3: number, param_4: number, param_5: number,
  h: ShopSessionHooks = {}): void {
  let local_c = 0;
  const iVar2 = (param_1 - 4) | 0;
  let local_8: ItemRec | null;
  if (iVar2 === 0) {
    local_8 = fn_0x529fb6(wd, ss.table, param_2, param_5);
    if (local_8 === null || fn_0x543960(local_8)) { fn_0x521f3a(wd, ss, 0, h); return; }
  } else {
    local_8 = fn_0x5217a2(wd, ss.views[param_1 - 5]!, param_2, param_5);
    if (local_8 === null || fn_0x543960(local_8)) { fn_0x521f3a(wd, ss, iVar2, h); return; }
    fn_0x522470(wd, ss.f9c!, ss, iVar2, h);
  }
  if (param_3 === 4) fn_0x529c96(wd, ss.table, param_4, local_8);
  else local_c = shopSellToShopkeeper(wd, ss, local_8, h);
  if (local_c !== 0) fn_0x522470(wd, ss.f9c!, ss, -1, h);
}

/** 0x5220d9 (fastcall; sessão): com a mesa não vazia, devolve cada item: os da loja (+0x14 = 0) à prateleira, os do cliente à mochila;
 *  a mesa esvaziada (0x543980: o peso fica), a mesa e as vistas ao cliente e às outras sessões. */
export function fn_0x5220d9(wd: WorldRec, ss: CShopSessionRec, h: ShopSessionHooks = {}): void {
  if (ss.table.items.getCount() !== 0) {
    const iter = new CListPtrIter();
    for (let a = iter.first(ss.table.items); a !== 0; a = iter.next()) {
      const local_14 = wd.itemAt(a);
      if ((local_14.f14 >>> 0) === 0) shopSellToShopkeeper(wd, ss, local_14, h);
      else packAddItem(wd, ss.f74!.f7c!, local_14);
    }
    ss.table.items.removeAll();
    fn_0x521f3a(wd, ss, 0, h);
    fn_0x521f3a(wd, ss, -1, h);
    fn_0x522470(wd, ss.f9c!, ss, -1, h);
  }
}

/** 0x5228c1 (thiscall; loja; unidade): com menos de 250 sessões, gera se a 1.ª prateleira está vazia (Shop_Generate), a sessão nova
 *  (0x5224e7) entra na lista e recebe as vistas. 1 se entrou. */
export function fn_0x5228c1(wd: WorldRec, cs: CShopRec, param_1: UnitRec, h: ShopSessionHooks = {}): number {
  if (cs.sessions.length < 0xfa) {
    if (cs.shelves[0]!.items.length === 0) shopGenerate(wd, cs, h);
    const local_8 = fn_0x5224e7(wd, cs, param_1);
    fn_0x52218b(local_8, param_1);
    cs.sessions.push(local_8);
    fn_0x521f3a(wd, local_8, -1, h);
    return 1;
  }
  return 0;
}

/** 0x522936 (thiscall; loja; unidade): a sessão do jogador sai da lista e é destruída (vtable+4: 0x521a12); os itens esgotados que
 *  nenhuma vista segura (+0x4c = 0) saem das prateleiras (0x52182c); a reposição marcada (0x522d70). Sempre 1. */
export function fn_0x522936(wd: WorldRec, cs: CShopRec, param_1: UnitRec, h: ShopSessionHooks = {}): number {
  const iVar2 = fn_0x52269b(cs, param_1);
  if (iVar2 !== -1) {
    const piVar3 = cs.sessions[iVar2]!;
    cs.sessions.splice(iVar2, 1);   // 0x543fc0 RemoveAt
    if (piVar3 !== null) sessionDelete(wd, piVar3);
    for (let local_8 = 0; local_8 < 4; local_8++) {
      const sh = cs.shelves[local_8]!;
      for (let local_c = 0; local_c < sh.items.length; local_c++) {
        if (fn_0x543960(sh.items[local_c]!) && (sh.items[local_c]!.f4c & 0xff) === 0) {
          fn_0x52182c(sh, local_c);
          local_c--;
        }
      }
    }
    fn_0x522d70(wd, cs, h);
  }
  return 1;
}

const noCustomer = (h: ShopSessionHooks, what: string) => h.log?.(`Invalid shop transaction - no such customer (${what})`);   // Server_Log

/** 0x522a71 (thiscall; loja; unidade): a compra na sessão do jogador (0x521c29). */
export function fn_0x522a71(wd: WorldRec, cs: CShopRec, param_1: UnitRec, h: ShopSessionHooks = {}): boolean {
  const this_00 = fn_0x5226f5(cs, param_1);
  if (this_00 !== null) { fn_0x52218b(this_00, param_1); fn_0x521c29(wd, this_00, h); }
  return this_00 !== null;
}
/** 0x522ab2 (thiscall; loja; unidade): a venda (0x521ae3). */
export function fn_0x522ab2(wd: WorldRec, cs: CShopRec, param_1: UnitRec, h: ShopSessionHooks = {}): boolean {
  const this_00 = fn_0x5226f5(cs, param_1);
  if (this_00 !== null) { fn_0x52218b(this_00, param_1); fn_0x521ae3(wd, this_00, h); }
  return this_00 !== null;
}
/** 0x522af3 (thiscall; loja; unidade, posição, item): o item na mesa (0x521f91 → 0x529c96). */
export function fn_0x522af3(wd: WorldRec, cs: CShopRec, param_1: UnitRec, param_2: number, param_3: ItemRec | null, h: ShopSessionHooks = {}): void {
  const this_00 = fn_0x5226f5(cs, param_1);
  if (this_00 === null) { noCustomer(h, "0x522af3"); return; }
  fn_0x52218b(this_00, param_1);
  fn_0x529c96(wd, this_00.table, param_2, param_3);
}
/** 0x522b50 (thiscall; loja; unidade, posição, quantos): o item tirado da mesa (0x521fb1 → 0x529fb6), ou null. */
export function fn_0x522b50(wd: WorldRec, cs: CShopRec, param_1: UnitRec, param_2: number, param_3: number, h: ShopSessionHooks = {}): ItemRec | null {
  const this_00 = fn_0x5226f5(cs, param_1);
  if (this_00 === null) { noCustomer(h, "0x522b50"); return null; }
  fn_0x52218b(this_00, param_1);
  return fn_0x529fb6(wd, this_00.table, param_2, param_3);
}
/** 0x522baf (thiscall; loja; unidade, de, posição, para, posição, quantos): 0x521fd1. */
export function fn_0x522baf(wd: WorldRec, cs: CShopRec, param_1: UnitRec, param_2: number, param_3: number, param_4: number, param_5: number,
  param_6: number, h: ShopSessionHooks = {}): void {
  const this_00 = fn_0x5226f5(cs, param_1);
  if (this_00 === null) { noCustomer(h, "0x522baf"); return; }
  fn_0x52218b(this_00, param_1);
  fn_0x521fd1(wd, this_00, param_2, param_3, param_4, param_5, param_6, h);
}
/** 0x522c18 (thiscall; loja; unidade, item): o item à prateleira (Shop_SellToShopkeeper). */
export function fn_0x522c18(wd: WorldRec, cs: CShopRec, param_1: UnitRec, param_2: ItemRec, h: ShopSessionHooks = {}): void {
  const this_00 = fn_0x5226f5(cs, param_1);
  if (this_00 === null) { noCustomer(h, "0x522c18"); return; }
  fn_0x52218b(this_00, param_1);
  shopSellToShopkeeper(wd, this_00, param_2, h);
}
/** 0x522c75 (thiscall; loja; unidade): a mesa devolvida (0x5220d9). */
export function fn_0x522c75(wd: WorldRec, cs: CShopRec, param_1: UnitRec, h: ShopSessionHooks = {}): void {
  const this_00 = fn_0x5226f5(cs, param_1);
  if (this_00 === null) { noCustomer(h, "0x522c75"); return; }
  fn_0x52218b(this_00, param_1);
  fn_0x5220d9(wd, this_00, h);
}

// ------------------------------------------------- a estrutura da loja (this+0x6c = o CShop; no jogo de um jogador a estática 0x68ff30)

/** 0x521099 (thiscall; estrutura; unidade): entra (0x5228c1); no multijogador a unidade sai de fase (0x5102a3: NotPorted). */
export function fn_0x521099(wd: WorldRec, cs: CShopRec, param_1: UnitRec, h: ShopSessionHooks = {}): void {
  fn_0x5228c1(wd, cs, param_1, h);
  if ((EXE_GLOBALS.f74 | 0) !== 0) throw new NotPorted("0x5102a3");
}
/** 0x5210c9 (thiscall; estrutura; unidade): sai (0x522936); multijogador: volta à fase (0x5103ae: NotPorted); a unidade ao cliente
 *  (0x503672: stub). */
export function fn_0x5210c9(wd: WorldRec, cs: CShopRec, param_1: UnitRec, h: ShopSessionHooks = {}): void {
  fn_0x522936(wd, cs, param_1, h);
  if ((EXE_GLOBALS.f74 | 0) !== 0) throw new NotPorted("0x5103ae");
  // stub: cliente (0x503672)
}
export const fn_0x52110b = fn_0x522b50;   // Statistics (nome errado do Ghidra) → 0x522b50
export const fn_0x52112f = fn_0x522baf;
export const fn_0x52115f = fn_0x522a71;
export const fn_0x52117b = fn_0x522ab2;
export const fn_0x521197 = fn_0x522c18;   // Statistics → 0x522c18 (nenhum chamador no despachante)
export const fn_0x5211bb = fn_0x522c75;
export const fn_0x5211d7 = fn_0x522af3;   // Statistics → 0x522af3

// ------------------------------------------------- os pacotes do cliente (Server_PacketDispatcher 0x4f515d), a parte da loja

/** Pacote 0x32 (entrar na loja): a magia de item em curso cancelada (0x510745), o jogador +0xa6c = a célula da unidade (x | y << 8)
 *  e 0x521099. `cs` = 0x4f3cad (a loja estática no jogo de um jogador; null: nada). */
export function packetShopEnter(wd: WorldRec, cs: CShopRec | null, u: UnitRec, h: ShopSessionHooks = {}): void {
  if (cs === null) return;
  fn_0x510745(wd, u);
  u.owner!.fa6c = ((mapObjCellY(u.mapObj) & 0xff) << 8) | (mapObjCellX(u.mapObj) & 0xff);
  fn_0x521099(wd, cs, u, h);
}
/** Pacote 0x33 (comprar): 0x52115f (o perfil do herói em arquivo 0x4e9e97 a cada 15 s: stub). */
export function packetShopBuy(wd: WorldRec, cs: CShopRec | null, u: UnitRec, h: ShopSessionHooks = {}): void {
  if (cs !== null) fn_0x52115f(wd, cs, u, h);
}
/** Pacote 0x34 (vender): 0x52117b. */
export function packetShopSell(wd: WorldRec, cs: CShopRec | null, u: UnitRec, h: ShopSessionHooks = {}): void {
  if (cs !== null) fn_0x52117b(wd, cs, u, h);
}
/** Pacote 0x35 (devolver a mesa): 0x5211bb. */
export function packetShopReturn(wd: WorldRec, cs: CShopRec | null, u: UnitRec, h: ShopSessionHooks = {}): void {
  if (cs !== null) fn_0x5211bb(wd, cs, u, h);
}
/** Pacote 0x36 (sair): 0x5211bb e 0x5210c9. */
export function packetShopLeave(wd: WorldRec, cs: CShopRec | null, u: UnitRec, h: ShopSessionHooks = {}): void {
  if (cs === null) return;
  fn_0x5211bb(wd, cs, u, h);
  fn_0x5210c9(wd, cs, u, h);
}

/** Pacote 0x22 (mover item; +0xc de, +0xd para, +0xe posição de, +0x10 posição para, +0x12 quantos; o `case` 0x22 de 0x4f515d com a
 *  unidade já achada pelo 0x4f3a19). Os dois lados em 4..8 (loja) → 0x52112f. De 3 (o chão): o saco da célula da unidade (0x553ab3; sem
 *  ele só o registro "Invalid pickup order") → mochila +0x1c = a posição de destino e a tarefa +0x50 = 2. Senão +0x150 = 0 e o item sai
 *  de 2 (a mochila, 0x529fb6; 0x282000), 4 (a mesa, 0x52110b) ou 1 (o corpo, posição + 1: 1 a arma +0x74, 2 o escudo +0x78, 3..12 o
 *  lugar +0x208 se a vtable+0x30 deixa — senão o registro "Trying to takeoff armor" — pela vtable+0x48; 0x482000); e vai para 1 (o
 *  corpo: mochila +0x1c = a posição de origem, vtable+0x40 e o que volta à mochila na posição de origem (0x529ae2), 0x50f065; 0x482000),
 *  2 (0x529ae2 e 0x50f065; 0x282000), 4 (+0x14 = o jogador e 0x5211d7; 0x82000) ou 3 (o chão: uma mochila nova (0x5299b3) com o item
 *  (Pack_AddItem 0x529ac2) e Sack_Create na célula do pacote (x = byte baixo, y = alto) se a ≤ 2 da unidade nos dois eixos, senão na
 *  da unidade; 0x50f065; 0x82000). Server_Event(unidade, 0, bits | +0x150, ...): o envio é stub; o +8 = 0 da mochila com 0x200000
 *  (`serverEventPackSent`); os outros argumentos (os lugares do corpo mexidos, a posição trocada: 0x53de20/0x53bff0) são do cliente. O
 *  perfil em arquivo (0x4e9e97 a cada 15 s) só age no multijogador. */
export function packetItemMove(wd: WorldRec, cs: CShopRec | null, u: UnitRec, src: number, srcPos: number, dst: number, dstPos: number,
  count: number, h: ShopSessionHooks = {}): void {
  src &= 0xff; dst &= 0xff;
  if (3 < src && src < 9 && 3 < dst && dst < 9) {
    if (cs !== null) fn_0x52112f(wd, cs, u, src, s16(srcPos), dst, s16(dstPos), count & 0xffff, h);
    return;
  }
  let local_64: ItemRec | null = null;
  if (src === 3) {
    const local_6c = fn_0x553ab3(wd, u.mapObj);
    if (local_6c === 0) {
      h.log?.("Invalid pickup order - no sack there");   // Server_Log (stub: registro)
    } else {
      u.f7c!.f1c = s16(dstPos);
      u.task = 2;
    }
    return;
  }
  let local_54 = 0;
  u.f150 = 0;
  if (src === 2) {
    local_64 = fn_0x529fb6(wd, u.f7c!, s16(srcPos), count & 0xffff);
    if (local_64 !== null) local_54 |= 0x282000;
  } else if (src === 4) {
    if (cs === null) return;
    local_64 = fn_0x52110b(wd, cs, u, s16(srcPos), count & 0xffff, h);
  } else if (src === 1) {
    const local_74 = s16(srcPos) + 1;
    if (local_74 === 1) local_64 = unitVt48(wd, u, u.f74, h);
    if (local_74 === 2) local_64 = unitVt48(wd, u, u.f78, h);
    if (2 < local_74 && local_74 < 0xd) {
      if (vt30(u) === 0) h.log?.("Error - Trying to takeoff armor from unit without equipment");   // Server_Log (stub: registro)
      else local_64 = unitVt48(wd, u, u.slots[local_74] ?? null, h);
    }
    if (local_64 !== null) local_54 |= 0x482000;
  }
  if (local_64 === null) return;
  if (dst === 1) {
    u.f7c!.f1c = s16(srcPos);
    local_64 = unitVt40(wd, u, local_64, h);
    if (local_64 !== null) fn_0x529ae2(wd, u.f7c!, s16(srcPos), local_64);
    fn_0x50f065(wd, u, 0, h);
    local_54 |= 0x482000;
  } else if (dst === 2) {
    fn_0x529ae2(wd, u.f7c!, s16(dstPos), local_64);
    fn_0x50f065(wd, u, 0, h);
    local_54 |= 0x282000;
  } else if (dst === 4) {
    local_64.f14 = u.owner!.addr >>> 0;
    if (cs === null) return;
    fn_0x5211d7(wd, cs, u, s16(dstPos), local_64, h);
    local_54 |= 0x82000;
  } else if (dst === 3) {
    const local_7c = packNew(wd);   // new 0x24 + 0x5299b3
    packAddItem(wd, local_7c, local_64);
    const x = dstPos & 0xff, y = (s16(dstPos) >> 8) & 0xff;
    if (Math.abs((mapObjCellX(u.mapObj) & 0xff) - x) < 3 && Math.abs((mapObjCellY(u.mapObj) & 0xff) - y) < 3) {
      const pos = new MapObjRec();
      mapObjInit(pos, x, y, wd.map.addr);   // 0x54f971 (local)
      sackCreate(wd, pos, local_7c, 0, 1, h);
    } else {
      sackCreate(wd, u.mapObj, local_7c, 0, 1, h);
    }
    fn_0x50f065(wd, u, 0, h);
    local_54 |= 0x82000;
  }
  if (((local_54 | u.f150) & 0x200000) !== 0) serverEventPackSent(wd, u);   // Server_Event (envio: stub de cliente)
}

/** Pacote 0x23 (largar ouro; +5 o jogador, +0xa a quantia i32, +0xe a célula x | y << 8; o `case` 0x23 de 0x4f515d). O jogador
 *  (0x5167c6; sem ele o registro "Order error: no such Player") e a 1.ª unidade da lista dele (+0x24, GetHead 0x53c9e0: `u`, o herói no
 *  jogo de um jogador [est]); sem unidade, quantia < 1 ou maior que o ouro do jogador (+0x3c), nada. Senão +0x3c −= quantia e Sack_Add
 *  (sem mochila, do herói = 1) na célula do pacote se a < 3 da unidade nos dois eixos, senão na dela. O perfil 0x4e9e97 (a cada 15 s)
 *  só age no multijogador. O cliente (0x4411a2, o OK da janela "Drop money") manda a célula da unidade +0x3f6c dele. */
export function packetDropGold(wd: WorldRec, u: UnitRec | null, amount: number, cell: number, h: SackHooks = {}): void {
  const pl = u?.owner ?? null;
  if (u === null || pl === null) return;
  const local_98 = amount | 0;
  if (local_98 < 1 || (pl.f3c | 0) < local_98) return;
  pl.f3c = (pl.f3c - local_98) | 0;
  const x = cell & 0xff, y = (cell >> 8) & 0xff;
  if (Math.abs((mapObjCellX(u.mapObj) & 0xff) - x) < 3 && Math.abs((mapObjCellY(u.mapObj) & 0xff) - y) < 3) {
    const pos = new MapObjRec();
    mapObjInit(pos, x, y, wd.map.addr);   // 0x54f971 (local)
    sackAdd(wd, pos, null, local_98, 1, h);
  } else {
    sackAdd(wd, u.mapObj, null, local_98, 1, h);
  }
}
