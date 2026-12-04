/**
 * Porta da mochila e do saco do exe (item 9 da F2; notes/largar-synccombat.md, "Morte: mochila, item, saco e loja"):
 *   0x5299b3 mochila nova, 0x493480 mochila destruída (com os itens: 0x5299dd → 0x544c20), 0x5234c2 o item empilha?,
 *   0x529ac2 Pack_AddItem → 0x529ae2, 0x529fb6 tira um item da mochila, 0x529e5b junta uma mochila na outra,
 *   0x52a683/0x52a71d construtores do saco → 0x52a780, 0x52a7fc destrutor, 0x52a895 Sack_UpdateValue, 0x52ad3d põe o saco no mapa,
 *   0x52ab07 Sack_Add, 0x52acf6 Sack_Create, 0x5109f5 Unit_DeathLoot e a ação "Drop all" do script 0x578330.
 * A memória nova: o saco é `new 0x50` (0x401880, `WorldRec.allocObj`), a mochila `new 0x24` (0x5a1e92, `WorldRec.allocPack`).
 * Provas: tools/re/oracle/synth_sacks.py (pares synth_m10_sack) em game/src/sim/test/exe_sacks.ts.
 */
import { CListPtrIter } from "./mfc";
import { mapObjCellX, mapObjCellY } from "./path";
import { fn_0x54fca8 } from "./spells";
import { fn_0x4f8d3d, fn_0x4f8d90 } from "./ids";
import { EXE_GLOBALS, MapObjRec, PackRec, SackRec, type ItemRec, type UnitRec, type WorldRec } from "./types";
import { itemSplitOne } from "./items";
import { mapObjSubCellCenter } from "./walk";
import { fn_0x5538c7, fn_0x553ad1 } from "./wave";

const s16 = (v: number) => (v << 16) >> 16;

/** 0x5a1e92(0x24) + 0x5299b3 (fastcall): a mochila nova: CObList vazia (0x544930, bloco 10), +0x1c = 0x7fff, +0x20 = 0. */
export function packNew(wd: WorldRec): PackRec {
  const p = new PackRec();
  p.addr = wd.allocPack() >>> 0;
  p.f1c = 0x7fff;
  p.f20 = 0;
  return p;
}

/** vtable+4(1) do item (0x544900 → 0x528f43 e delete 0x401860): o item sai do espelho. */
function itemDelete(wd: WorldRec, it: ItemRec): void {
  wd.items.delete(it.addr >>> 0);
}

/** 0x493480 (thiscall; 1): a mochila destruída (0x5299dd): cada item da cabeça sai da lista e é destruído (0x544c20 → 0x544c90). */
export function packDelete(wd: WorldRec, p: PackRec): void {
  for (let a = p.items.first(); a !== 0; a = p.items.first()) {
    p.items.remove(a);
    itemDelete(wd, wd.itemAt(a));
  }
}

/** 0x5234c2 (fastcall; vtable+0x50 das classes de item): empilha (1) se o tipo +0x44 é 3 ou 4 ou se a lista de efeitos +0x20 está
 *  vazia (0x53eaf0 = m_nCount). */
export function itemStackable(it: ItemRec): number {
  if ((it.f44 & 0xff) !== 3 && (it.f44 & 0xff) !== 4 && it.magic.length !== 0) return 0;
  return 1;
}

/** o peso que a mochila ganha/perde com o item: (short)+0x4a × (ushort)+0x42 */
const itemWeight = (it: ItemRec) => Math.imul(s16(it.f4a), it.f42 & 0xffff);

/** 0x529ae2 (thiscall; índice, item): o item na mochila. Empilha num de mesmo id (+0x40) se os dois empilham (contagem +0x42 somada, bits
 *  +8 em OR, o item novo destruído); senão entra na posição `índice` (InsertBefore) ou no fim (AddTail). O peso +0x20 cresce. */
export function fn_0x529ae2(wd: WorldRec, p: PackRec, param_1: number, param_2: ItemRec | null): void {
  if (param_2 === null) return;
  param_2.f4d = 0;
  if (itemStackable(param_2) !== 0) {
    const it = new CListPtrIter();
    for (let a = it.first(p.items); a !== 0; a = it.next()) {
      const local_10 = wd.itemAt(a);
      if (s16(local_10.f40) === s16(param_2.f40) && itemStackable(local_10) !== 0) {
        p.f20 = (p.f20 + itemWeight(param_2)) | 0;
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
  p.f20 = (p.f20 + itemWeight(param_2)) | 0;
  wd.items.set(param_2.addr >>> 0, param_2);
}

/** 0x529ac2 Pack_AddItem (thiscall; item): 0x529ae2 no índice +0x1c. */
export function packAddItem(wd: WorldRec, p: PackRec, item: ItemRec | null): void {
  fn_0x529ae2(wd, p, p.f1c, item);
}

/** 0x529fb6 (thiscall; índice, quantos): tira o item da posição `índice` (a mochila perde o peso dele) e o devolve; 0 sem ele. Com
 *  menos do que a contagem dele, o exe parte o item: +0x42 −= quantos − 1 e a vtable+0x40 (`itemSplitOne`: −1 e a cópia com 1) dá a
 *  cópia, que fica com +0x42 = quantos e é a devolvida (o peso tirado é o dela). */
export function fn_0x529fb6(wd: WorldRec, p: PackRec, param_1: number, param_2: number): ItemRec | null {
  if ((param_1 | 0) <= p.items.getCount()) {
    const it = new CListPtrIter();
    let local_8 = 0;
    for (let a = it.first(p.items); a !== 0; a = it.next(), local_8++) {
      if (local_8 === (param_1 | 0)) {
        const local_c = wd.itemAt(a);
        let out = local_c;
        if ((param_2 | 0) < (local_c.f42 & 0xffff)) {
          local_c.f42 = ((local_c.f42 - ((param_2 + -1) & 0xffff)) << 16) >> 16;
          out = itemSplitOne(wd, local_c);
          out.f42 = (param_2 << 16) >> 16;
        } else {
          p.items.remove(a);   // 0x543760: Find 0x543810 + RemoveAt 0x5437a0
        }
        p.f20 = (p.f20 - itemWeight(out)) | 0;
        return out;
      }
    }
  }
  return null;
}

/** 0x529e5b (thiscall; mochila): os itens da outra, um a um do começo (0x529fb6(0, 1)), entram nesta pela Pack_AddItem (se esta tem
 *  menos de 0x400); a outra é esvaziada (0x543980) e destruída (0x493480). */
export function fn_0x529e5b(wd: WorldRec, p: PackRec, param_1: PackRec | null): void {
  if (param_1 !== null && p.items.getCount() < 0x400) {
    for (let local_8 = fn_0x529fb6(wd, param_1, 0, 1); local_8 !== null; local_8 = fn_0x529fb6(wd, param_1, 0, 1)) {
      wd.items.delete(local_8.addr >>> 0);   // fora da mochila de origem; a Pack_AddItem o devolve ao espelho
      packAddItem(wd, p, local_8);
    }
    param_1.items.removeAll();
    packDelete(wd, param_1);
  }
}

/** 0x52a895 Sack_UpdateValue (fastcall): +0x1c = ouro +0x3c + Σ +0x1c dos itens da mochila. */
export function sackUpdateValue(wd: WorldRec, s: SackRec): number {
  s.f1c = s.f3c | 0;
  const it = new CListPtrIter();
  for (let a = it.first(s.pack!.items); a !== 0; a = it.next()) s.f1c = (s.f1c + wd.itemAt(a).f1c) | 0;
  return s.f1c;
}

/** 0x52a780 (fastcall): ouro 0, +0x44 = 0, id novo (0x4f8d90), o objeto de mapa no centro da célula (0x54fca8, que também o tira das
 *  bordas) se não está, +0x48/+0x4a = 0 e +0x4c = 0xffff. */
export function fn_0x52a780(wd: WorldRec, s: SackRec): void {
  s.f3c = 0;
  s.f44 = 0;
  s.f04 = fn_0x4f8d90(wd) & 0xffff;
  if (mapObjSubCellCenter(s.mapObj) === 0) fn_0x54fca8(wd, s.mapObj, mapObjCellX(s.mapObj), mapObjCellY(s.mapObj));
  s.f48 = 0;
  s.f4a = 0;
  s.f4c = 0xffff;
}

/** 0x50d549 (thiscall; objeto de mapa): a base do saco: +0x14 = 0, o objeto de mapa novo cópia do dado (0x54feae), 0x50d6ae (+0x18,
 *  +0x1c, +4 = 0). */
function sackBase(wd: WorldRec, pos: MapObjRec): SackRec {
  const s = new SackRec();
  s.addr = wd.allocObj(0x50) >>> 0;
  s.f14 = 0;
  const m = new MapObjRec();
  m.x = pos.x; m.y = pos.y; m.cell = pos.cell; m.fx = pos.fx; m.fy = pos.fy; m.owner = pos.owner;
  s.mapObj = m;
  s.f18 = 0; s.f1c = 0; s.f04 = 0;
  return s;
}

/** new 0x50 + 0x52a683 (thiscall; objeto de mapa): o saco com uma mochila nova vazia. */
export function sackNewEmpty(wd: WorldRec, pos: MapObjRec): SackRec {
  const s = sackBase(wd, pos);
  s.pack = packNew(wd);
  fn_0x52a780(wd, s);
  return s;
}

/** new 0x50 + 0x52a71d (thiscall; objeto de mapa, mochila): o saco com a mochila dada. */
export function sackNewWithPack(wd: WorldRec, pos: MapObjRec, pack: PackRec): SackRec {
  const s = sackBase(wd, pos);
  s.pack = pack;
  fn_0x52a780(wd, s);
  return s;
}

/** vtable+4(1) do saco: 0x52a7fc (o id volta ao mapa de bits, a mochila é destruída) e a base 0x50d6d6. */
export function sackDelete(wd: WorldRec, s: SackRec): void {
  fn_0x4f8d3d(wd, s.f04 & 0xffff);
  if (s.pack !== null) { packDelete(wd, s.pack); s.pack = null; }
  wd.sackObjs.delete(s.addr >>> 0);
}

/** 0x52ad3d (thiscall; contentor, saco): o saco na célula (0x5538c7); se ela já tem saco ou não aceita, o saco é destruído e 0; senão
 *  entra no fim do contentor (0x544ed0) e 1. */
export function fn_0x52ad3d(wd: WorldRec, s: SackRec): number {
  if (fn_0x5538c7(wd.map, s.addr, s.mapObj.cell & 0xffff) === 0) {
    sackDelete(wd, s);
    return 0;
  }
  wd.sacks.addTail(s.addr);
  wd.sackObjs.set(s.addr >>> 0, s);
  return 1;
}

/** 0x584de4 log10 do CRT (a conta da Sack_Add em x87, double) */
const log10 = (v: number) => Math.log10(v);

/** 0x52ab07 Sack_Add (thiscall; contentor, objeto de mapa, mochila, ouro, do herói): um saco por célula (0x553ab3 → 0x553ad1). Sem saco,
 *  um novo (com a mochila dada ou uma vazia) posto no mapa (0x52ad3d; não coube: 0). Com saco e mochila, o saco vai ao fim do contentor
 *  (0x53cbf0 + 0x544ed0) e a mochila entra na dele (0x529e5b). Depois: ouro +=, +0x44 = +0x44 || do herói, o valor refeito; se
 *  ⌊log10(valor antigo)⌋ (−1 com valor ≤ 0) ≠ log10(valor novo), o cliente é avisado (0x503672) ou, no multijogador ([0x6044c4]+0x74),
 *  +0x4c = 0xffff. */
export function sackAdd(wd: WorldRec, param_1: MapObjRec, param_2: PackRec | null, param_3: number, param_4: number,
  h: SackHooks = {}): number {
  let local_18 = fn_0x553ad1(wd.map, param_1.cell & 0xffff) >>> 0;
  let s: SackRec;
  if (local_18 === 0) {
    s = param_2 === null ? sackNewEmpty(wd, param_1) : sackNewWithPack(wd, param_1, param_2);
    if (fn_0x52ad3d(wd, s) === 0) return 0;
    local_18 = s.addr;
  } else {
    s = wd.sackAt(local_18);
    if (param_2 !== null) {
      wd.sacks.remove(s.addr);
      wd.sacks.addTail(s.addr);
      fn_0x529e5b(wd, s.pack!, param_2);
    }
  }
  s.f3c = (s.f3c + param_3) | 0;
  s.f44 = s.f44 === 0 && param_4 === 0 ? 0 : 1;
  const local_3c = (s.f1c | 0) > 0 ? log10(s.f1c | 0) : -1.0;
  const lVar4 = Math.trunc(local_3c);   // CRT_ftol
  sackUpdateValue(wd, s);
  if (lVar4 !== log10(s.f1c | 0)) {
    if (EXE_GLOBALS.f74 === 0) h.clientSack?.(s);   // stub: cliente (0x503672)
    else s.f4c = 0xffff;
  }
  return 1;
}

/** Ganchos de cliente do saco (não são do servidor). */
export interface SackHooks {
  /** 0x503672 (o saco ao cliente): o saco mudou (Sack_Add/Sack_Create) */
  clientSack?(s: SackRec): void;
}

/** 0x52acf6 Sack_Create (thiscall; contentor, objeto de mapa, mochila, ouro, do herói): Sack_Add e, se pôs, o saco da célula ao cliente
 *  (0x553ab3 + 0x503672). */
export function sackCreate(wd: WorldRec, param_1: MapObjRec, param_2: PackRec | null, param_3: number, param_4: number, h: SackHooks = {}): void {
  if (sackAdd(wd, param_1, param_2, param_3, param_4, h) !== 0) {
    const a = fn_0x553ad1(wd.map, param_1.cell & 0xffff) >>> 0;
    if (a !== 0) h.clientSack?.(wd.sackAt(a));   // stub: cliente (0x503672)
  }
}

/** 0x5109f5 Unit_DeathLoot (thiscall; unidade, mochila, ouro, do herói): Sack_Create na célula do objeto de mapa da unidade (+0x10). */
export function unitDeathLoot(wd: WorldRec, u: UnitRec, param_1: PackRec | null, param_2: number, param_3: number, h: SackHooks = {}): void {
  sackCreate(wd, u.mapObj, param_1, param_2, param_3, h);
}

/** 0x578330 (cdecl; ação 0x14 "Drop all" do script): Unit_DeathLoot com a mochila da unidade (+0x5c do registro), ouro 0 e não do herói,
 *  SEMPRE (mesmo vazia: o saco de valor 0); a unidade fica com uma mochila nova. */
export function scriptDropAll(wd: WorldRec, u: UnitRec, h: SackHooks = {}): void {
  unitDeathLoot(wd, u, u.f7c, 0, 0, h);
  u.f7c = packNew(wd);
}
