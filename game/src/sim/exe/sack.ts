/**
 * Porta da mochila e do saco do exe (item 9 da F2; notes/largar-synccombat.md, "Morte: mochila, item, saco e loja"):
 *   0x5299b3 mochila nova, 0x493480 mochila destruída (com os itens: 0x5299dd → 0x544c20), 0x5234c2 o item empilha?,
 *   0x529ac2 Pack_AddItem → 0x529ae2, 0x529fb6 tira um item da mochila, 0x529e5b junta uma mochila na outra,
 *   0x52a683/0x52a71d construtores do saco → 0x52a780, 0x52a7fc destrutor, 0x52a895 Sack_UpdateValue, 0x52ad3d põe o saco no mapa,
 *   0x52ab07 Sack_Add, 0x52acf6 Sack_Create, 0x5109f5 Unit_DeathLoot e a ação "Drop all" do script 0x578330; o pegar: 0x553ab3 (o saco
 *   da célula do objeto de mapa), o caso 2 da máquina de ação 0x50f12c (`unitPickupHere`), 0x5108fa Sack_PickupAll e 0x516238
 *   Cheat_CreateGold; as ações de item do script: 0x57800b "Add item", 0x578066 "Remove item", 0x577f8d "Give item", 0x5780de "Remove
 *   item from everybody" e 0x5785cb "Give all", com 0x529ee5/0x529f3f (o item pelo id na mochila) e 0x503236 (o envio da mochila: só o
 *   +8 = 0 dos itens fica no servidor).
 * A memória nova: o saco é `new 0x50` (0x401880, `WorldRec.allocObj`), a mochila `new 0x24` (0x5a1e92, `WorldRec.allocPack`).
 * Provas: tools/re/oracle/synth_sacks.py (pares synth_m10_sack) em game/src/sim/test/exe_sacks.ts.
 */
import { CListPtrIter } from "./mfc";
import { mapObjCellX, mapObjCellY } from "./path";
import { fn_0x54fca8, spellWallObject } from "./spells";
import { fn_0x4f8d3d, fn_0x4f8d90 } from "./ids";
import { EXE_GLOBALS, MapObjRec, PackRec, SackRec, type ItemRec, type UnitRec, type WorldRec } from "./types";
import { itemById, itemDelete as itemDeleteVt4, itemPrice, itemSplitOne } from "./items";
import { setI40 } from "./effects";
import { mapObjInit, mapObjSubCellCenter } from "./walk";
import { fn_0x5538c7, fn_0x5539e5, fn_0x553ad1 } from "./wave";
import { fn_0x50f065 } from "./create";
import type { CombatHooks } from "./combat";
import { vt30 } from "./vtables";
import { NotPorted } from "./walk_action";
import type { PlayerRec } from "./types";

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
  /** 0x505347 (mensagem 0x67 ao cliente: o dinheiro do jogador mudou), depois do +0x3c somado (Cheat_CreateGold) */
  clientGold?(p: PlayerRec, gold: number): void;
  /** não é do exe: o saco que Sack_PickupAll 0x5108fa vai recolher (a apresentação: o aviso "Picked up" e o ouro do motor antigo) */
  pickedUp?(u: UnitRec, s: SackRec): void;
}

/** 0x553ab3 (thiscall; mapa, objeto de mapa): o saco da célula do objeto (Obj_CellOf + 0x553ad1), ou 0. */
export function fn_0x553ab3(wd: WorldRec, param_1: MapObjRec): number {
  return fn_0x553ad1(wd.map, param_1.cell & 0xffff);
}

/** 0x516238 Cheat_CreateGold (thiscall; jogador, ouro, 2.º): o dinheiro do jogador +0x3c cresce; 0x505347 avisa o cliente (gancho). */
export function cheatCreateGold(p: PlayerRec, param_1: number, h: SackHooks = {}): void {
  p.f3c = (p.f3c + param_1) | 0;
  h.clientGold?.(p, param_1);   // stub: cliente (0x505347, mensagem 0x67)
}

/** 0x503236 (thiscall; o servidor 0x6831a8; unidade, jogador, de, até): com 0x20 < modelo +0xe < 0x40 manda os itens [de, até) da
 *  mochila (de + até = 0: todos, 0x53de20 = contagem) num pacote 0x76 pelo 0x5241bf, que zera o +8 do item, e o pacote pelo
 *  Server_SendStats (stub: cliente). O jogador (o destino do pacote) não mexe em estado do servidor. */
export function fn_0x503236(wd: WorldRec, param_1: UnitRec, _param_2: PlayerRec | null, param_3: number, param_4: number): void {
  const uVar1 = param_1.f0e & 0xffff;
  if (0x20 < uVar1 && uVar1 < 0x40) {
    if (((param_3 + param_4) | 0) === 0) {
      param_3 = 0;
      param_4 = param_1.f7c!.items.getCount();
    }
    // stub: cliente (o cabeçalho do pacote 0x76 em 0x685298: id +4 da unidade, do jogador, de, quantos, 2 | 0x80 se parcial)
    const it = new CListPtrIter();
    let local_14 = 0;
    for (let a = it.first(param_1.f7c!.items); a !== 0; a = it.next(), local_14++) {
      if ((param_3 >>> 0) <= local_14 && local_14 < (param_4 >>> 0)) {
        const x = wd.itemAt(a);
        if ((x.f08 >>> 0) !== 0) x.f08 = 0;   // 0x5241bf: o item no pacote (stub) e +8 = 0
      }
    }
    // stub: cliente (Server_SendStats 0x50164f)
  }
}

/** 0x529ee5 (thiscall; mochila; id): o endereço do 1.º item com +0x40 (0x544160) = id; 0 sem ele. */
export function fn_0x529ee5(wd: WorldRec, p: PackRec, param_1: number): number {
  const it = new CListPtrIter();
  let local_8 = it.first(p.items);
  while (true) {
    if (local_8 === 0) return 0;
    if (s16(wd.itemAt(local_8).f40) === s16(param_1)) break;
    local_8 = it.next();
  }
  return local_8;
}

/** 0x529f3f (thiscall; mochila; id): o item pelo id (0x529ee5) sai da mochila: com contagem +0x42 < 2 sai da lista (0x543760), senão a
 *  vtable+0x40 parte uma unidade dele (`itemSplitOne`); a mochila perde o peso do devolvido. null sem ele. */
export function fn_0x529f3f(wd: WorldRec, p: PackRec, param_1: number): ItemRec | null {
  const a = fn_0x529ee5(wd, p, param_1);
  if (a === 0) return null;
  let local_8 = wd.itemAt(a);
  if ((local_8.f42 & 0xffff) < 2) p.items.remove(a);   // 0x543760: Find 0x543810 + RemoveAt 0x5437a0
  else local_8 = itemSplitOne(wd, local_8);
  p.f20 = (p.f20 - itemWeight(local_8)) | 0;
  return local_8;
}

/** 0x57800b "Add item" do script (registro da ação: +0x5c a unidade, +0x6c o id): o item pelo id (0x4fbf01) na mochila (Pack_AddItem)
 *  e o envio da mochila (0x503236 com o dono +0x14). */
export function scriptAddItem(wd: WorldRec, u: UnitRec, id: number): void {
  const piVar1 = itemById(wd, id & 0xffff);
  if (piVar1 !== null) packAddItem(wd, u.f7c!, piVar1);
  fn_0x503236(wd, u, u.owner, 0, 0);
}

/** 0x578066 "Remove item" (+0x5c a unidade, +0x6c o id): 0x529f3f e o item destruído (vtable+4(1)); o envio da mochila. */
export function scriptRemoveItem(wd: WorldRec, u: UnitRec, id: number): void {
  const piVar1 = fn_0x529f3f(wd, u.f7c!, id);
  if (piVar1 !== null) itemDeleteVt4(wd, piVar1);
  fn_0x503236(wd, u, u.owner, 0, 0);
}

/** 0x577f8d "Give item" (+0x5c de, +0x68 para, +0x6c o id): 0x529f3f na mochila de quem dá e o envio dela; achado, o item entra na
 *  mochila de quem recebe (Pack_AddItem) e o envio dela. */
export function scriptGiveItem(wd: WorldRec, from: UnitRec, to: UnitRec, id: number): void {
  const piVar1 = fn_0x529f3f(wd, from.f7c!, id);
  fn_0x503236(wd, from, from.owner, 0, 0);
  if (piVar1 !== null) {
    packAddItem(wd, to.f7c!, piVar1);
    fn_0x503236(wd, to, to.owner, 0, 0);
  }
}

/** 0x5780de "Remove item from everybody" (thiscall; o script; +0x6c o id): para cada unidade do contentor [mapa+0xa456c]+4 (os sacos
 *  não), 0x529f3f na mochila — UM item (ou uma unidade da pilha) por unidade —, destruído, e o envio da mochila. */
export function scriptRemoveItemEverybody(wd: WorldRec, id: number): void {
  const local_c = new CListPtrIter();
  let local_10 = local_c.first(wd.lists.all);
  while (local_10 !== 0) {
    const u = wd.map.unitAt(local_10);
    const piVar1 = fn_0x529f3f(wd, u.f7c!, id);
    if (piVar1 !== null) {
      itemDeleteVt4(wd, piVar1);
      fn_0x503236(wd, u, u.owner, 0, 0);
    }
    local_10 = local_c.next();
  }
}

/** 0x5785cb "Give all" (+0x5c de, +0x68 para): a mochila de quem dá entra na de quem recebe (0x529e5b), quem dá fica com uma mochila
 *  nova (0x5299b3) e o envio das duas. O ouro não passa. */
export function scriptGiveAll(wd: WorldRec, from: UnitRec, to: UnitRec): void {
  fn_0x529e5b(wd, to.f7c!, from.f7c);
  from.f7c = packNew(wd);
  fn_0x503236(wd, from, from.owner, 0, 0);
  fn_0x503236(wd, to, to.owner, 0, 0);
}

/** O que o Server_Event 0x502019 (unidade, jogador 0, 0x282000, 0xffb, 0, 0) do Sack_PickupAll escreve nos registros no jogo local: o
 *  envio é do cliente (stub), mas a vez do dono (o laço de [0x68d2c4] chama de novo com cada jogador de +0x43 ≠ 0 e com o dono +0x14)
 *  passa pelo 0x503236 (0x200000 e dono = jogador), que manda a mochila +0x7c inteira (0x20 < modelo +0xe < 0x40) item a item pelo
 *  0x5241bf: o item com +8 ≠ 0 vai com o bit 0x40 ("novo") e fica com +8 = 0. A máscara 0x800000db (vtable+0x30 = 0, id +4 < 0x6000 e
 *  +0x14c > 0x14) tira o 0x200000. [est] No multijogador ([0x6044c4]+0x74) a vez do dono com +0x1a4 & jogador+0x30 = 0 só acumula os
 *  bits (sem o 0x503236); o +0x18 |= jogador+0x30 do 0x50d947 fica de fora como nas outras chamadas do Server_Event (stub de cliente). */
export function serverEventPackSent(wd: WorldRec, u: UnitRec): void {
  if ((EXE_GLOBALS.f74 | 0) !== 0) return;   // [est] multijogador: não portado (acima)
  if (vt30(u) === 0 && (u.f04 & 0xffff) < 0x6000 && 0x14 < (u.f14c & 0xffff)) return;
  fn_0x503236(wd, u, u.owner, 0, 0);
}

/** 0x5108fa Sack_PickupAll (thiscall; unidade, saco): o ouro do saco +0x3c > 0 vai para o dono (Cheat_CreateGold no +0x14 da unidade);
 *  com mochila, cada item ganha +8 = 1, a mochila do saco entra na da unidade (0x529e5b), +0x40 = 0 e o peso refeito (0x50f065 com 0);
 *  o saco sai dos clientes (0x504b3a: stub) e é destruído (vtable+4: 0x52a7fc); Server_Event 0x282000 (o envio é stub; o +8 = 0 dos
 *  itens da mochila que ele faz no 0x5241bf: `serverEventPackSent`). */
export function sackPickupAll(wd: WorldRec, u: UnitRec, param_1: SackRec | null, h: SackHooks & CombatHooks = {}): void {
  if (param_1 === null) return;
  h.pickedUp?.(u, param_1);
  if (0 < (param_1.f3c | 0)) cheatCreateGold(u.owner, param_1.f3c | 0, h);
  if (param_1.pack !== null) {
    for (const a of param_1.pack.items.values()) wd.itemAt(a).f08 = 1;
    fn_0x529e5b(wd, u.f7c!, param_1.pack);
    param_1.pack = null;
    fn_0x50f065(wd, u, 0, h);
  }
  // stub: cliente (0x504b3a: o saco some para quem o vê)
  sackDelete(wd, param_1);
  serverEventPackSent(wd, u);   // Server_Event 0x282000: o envio é stub de cliente; o +8 = 0 dos itens enviados (0x503236 → 0x5241bf)
}

/** O caso 2 (pegar) da máquina de ação 0x50f12c: o saco da célula da unidade (0x553ab3) sai da célula (0x5539e5), do contentor
 *  [[0x6044c4]+0x7c]+8 (0x53cbf0) e é recolhido (Sack_PickupAll). */
export function unitPickupHere(wd: WorldRec, u: UnitRec, h: SackHooks & CombatHooks = {}): void {
  const local_38 = fn_0x553ab3(wd, u.mapObj) >>> 0;
  if (local_38 !== 0) {
    const s = wd.sackAt(local_38);
    fn_0x5539e5(wd.map, s.mapObj.cell & 0xffff);
    wd.sacks.remove(local_38);
    sackPickupAll(wd, u, s, h);
  }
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

/** Registro do bloco 9 do .alm (o leitor 0x534ad4, caso 9: new 0x2e + 0x536ea3; versão ≥ 0x3de): +0 o 1.º u32 do arquivo, +8 x, +0xc y,
 *  +0x10 modo (u16), +0x12 alvo (u32), +0x16 p1, +0x18 p2 (u16), +0x1a CArray das entradas (u16 tipo, i32 valor). O +4 o leitor do bloco 8
 *  escreve (0x535ff9): o saco que cita o registro por um item (e +0 = o item); um registro de magia de item citado tem +4 ≠ 0. */
export interface MapEffectRec { x: number; y: number; mode?: number; target?: number; p1: number; p2: number; entries?: readonly (readonly number[])[] }
/** Item de um saco do bloco 8: id (+0x40 do exe), "vestido" (u16; o CArray +0x28 do saco) e a magia (1-based no bloco 9; 0 = nenhuma). */
export interface MapBagItem { item: number; wielded?: number; magic?: number }

/** 0x564072, a parte dos sacos (só no jogo de um jogador, [0x6044c4]+0x74 = 0): para o saco do bloco 8, sem dono (+0x3c = 0) uma mochila
 *  nova (new 0x24 + 0x5299b3); cada item pelo id (0x4fbf01; sem fábrica: nada). Com magia: o registro do bloco 9 de x ou y ≠ 0 (ou +4 = 0)
 *  larga o item (vivo, sem dono: fica em `wd.items` como no exe); senão, na ordem, cada efeito é uma carga "Effect" (new 0x48 + 0x51ca4d)
 *  no fim da lista +0x20 do item seguida do preço (vtable+0x4c): modo ≠ 0 → +0x3c = modo + 0x2b, +0x40/+0x41 = os bytes 0 e 2 do alvo;
 *  p1 ≠ 0 → +0x3c = 0x2a (item de classe +0x44 = 5) ou 0x29, +0x40 = p1, +0x42 = p2; cada entrada → +0x3c = 0x31 (tipo 0x29) ou o byte
 *  baixo do tipo, +0x40 = o valor. O item vai para a mochila nova, para a da unidade dona (Pack_AddItem em [+0x7c]) ou, vestido (u16 ≠ 0),
 *  pela vtable+0x44 da dona (NotPorted: nenhum dos 46 itens dos sacos dos mapas). No fim, o saco sem dono com mochila: Sack_Add na célula
 *  (+0x40 >> 8, +0x44 >> 8) com o dinheiro +0x48 (o do saco com dono não é lido). */
export function mapBagLoad(wd: WorldRec, owner: UnitRec | null, x: number, y: number, money: number, items: readonly MapBagItem[],
  effects: readonly MapEffectRec[], h: SackHooks = {}): void {
  let local_28: PackRec | null = null;
  if (owner === null) local_28 = packNew(wd);
  for (const b of items) {
    const local_54 = itemById(wd, b.item & 0xffff);
    if (local_54 === null) continue;
    const mg = (b.magic ?? 0) | 0;
    if (mg !== 0) {
      const local_24 = effects[mg - 1];
      if (local_24 === undefined) throw new Error(`saco do mapa: magia ${b.magic} fora do bloco 9`);
      if ((local_24.x | 0) !== 0 || (local_24.y | 0) !== 0) continue;   // +4 ≠ 0 (o saco que o cita: 0x535ff9)
      const mode = (local_24.mode ?? 0) & 0xffff, target = (local_24.target ?? 0) >>> 0;
      if (mode !== 0) {
        const e = spellWallObject(wd);
        e.f3c = (mode + 0x2b) & 0xff;
        e.f40 = (((target & 0xff) | (((target >>> 16) & 0xff) << 8)) << 16) >> 16;   // bytes +0x40/+0x41
        local_54.magic.push(e);   // 0x53bf70 AddTail
        itemPrice(wd, local_54);
      }
      if ((local_24.p1 & 0xffff) !== 0) {
        const e = spellWallObject(wd);
        e.f3c = (local_54.f44 & 0xff) === 5 ? 0x2a : 0x29;
        e.f40 = (local_24.p1 << 16) >> 16;
        e.f42 = local_24.p2 & 0xffff;
        local_54.magic.push(e);
        itemPrice(wd, local_54);
      }
      for (const en of local_24.entries ?? []) {
        const e = spellWallObject(wd);
        const t = en[0]! & 0xffff;
        e.f3c = t === 0x29 ? 0x31 : t & 0xff;
        setI40(e, en[1]! | 0);
        local_54.magic.push(e);
        itemPrice(wd, local_54);
      }
    }
    if (owner === null) packAddItem(wd, local_28!, local_54);
    else if (((b.wielded ?? 0) & 0xffff) === 0) packAddItem(wd, owner.f7c!, local_54);
    else throw new NotPorted("0x564072 item vestido (vtable+0x44)");
  }
  if (owner === null && local_28 !== null) {
    const mo = new MapObjRec();
    mapObjInit(mo, x & 0xff, y & 0xff, wd.map.addr);   // 0x54f971
    sackAdd(wd, mo, local_28, money | 0, 0, h);
  }
}
