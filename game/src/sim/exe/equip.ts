/**
 * Porta literal do servidor do allods2.exe: o item que sai da unidade (item 9 da F2; a morte o põe na mochila). O lado de vestir está em
 * create.ts (0x5290cc, 0x52846b, 0x527a13 sobre `CreateItem`); este lado age sobre o `ItemRec` (exe/items.ts) e os lugares do corpo
 * +0x208 (`UnitRec.slots`).
 * Portadas:
 *   vtable+0x48 da unidade: 0x51266e (humano/herói: item vtable+0x3c e devolve o item), 0x5108c6 (monstro: o mesmo e vtable+0x5c =
 *   0x5423c0, que só lê +0x1c);
 *   vtable+0x4c dos humanos 0x512697: para os lugares 1..12, vtable+0x48 do item do lugar e Pack_AddItem (o lugar vazio: o 0x51266e devolve
 *   0 e a Pack_AddItem não faz nada);
 *   vtable+0x3c do item (tirar): 0x527b21 armadura (só com equipamento, vtable+0x30: peso, defesa −, lugar +0x54 zerado, +0x150 |= 0xc000,
 *   efeitos), 0x528581 escudo (peso, defesa −, efeitos, +0x150 |= 0xc000, +0x78 = 0), 0x529392 arma (efeitos; o golpe − pela classe
 *   [5]; ataque −; tipo 0; vtable+0x58; alcance − (+0x54 − 1); charge 8, relax 4; peso; +0x150 |= 0x34000; a magia +0x84 é destruída
 *   (vtable+4 = 0x543010: 0x51937b é só o destrutor de CObject); +0x74 = 0), 0x523754 item mágico ("Unknown item takeoff": só o registro,
 *   stub);
 *   0x5237c9 (vtable+0x44 de cada efeito da lista +0x20 do item: `fxVt44`), 0x515746 (subtrai o bloco de defesa: 6 proteções i16, 6
 *   resistências u8, defesa, absorção).
 */
import { fn_0x50f065 } from "./create";
import { fxVt44, vt58 } from "./effects";
import { recCol, VT_ARMOR, VT_ITEM, VT_SHIELD, VT_WEAPON } from "./items";
import { packAddItem } from "./sack";
import type { CombatHooks } from "./combat";
import { DefRec, type ItemRec, type UnitRec, type WorldRec } from "./types";
import { VT_HERO, VT_HUMAN, VT_MONSTER, vt30 } from "./vtables";

const s16 = (v: number) => (v << 16) >> 16;

/** O bloco de defesa (0x16 bytes; 0x5155c7) nos bytes da classe do item a partir de +off: +0 defesa, +2 absorção, +4 proteções, +0x10
 *  resistências. */
function itemDef(it: ItemRec, off: number): DefRec {
  const d = new DefRec();
  d.def = it.e16(off);
  d.abs = it.e16(off + 2);
  for (let i = 0; i < 6; i++) d.prot[i] = it.e16(off + 4 + 2 * i);
  for (let i = 0; i < 6; i++) d.resist[i] = it.e8(off + 0x10 + i);
  return d;
}

/** 0x515746 (thiscall) sobre o bloco do bônus +0xfe. */
function fn_0x515746Bonus(d: DefRec, p: DefRec): void {
  for (let i = 0; i < 6; i++) d.prot[i] = s16(d.prot[i]! - p.prot[i]!);
  for (let i = 0; i < 6; i++) d.resist[i] = (d.resist[i]! - p.resist[i]!) & 0xff;
  d.def = s16(d.def - p.def);
  d.abs = s16(d.abs - p.abs);
}
/** 0x515746 (thiscall) sobre o bloco da unidade +0xbe (espalhado em `fbe/fc0/prot/resist`). */
function fn_0x515746Unit(u: UnitRec, p: DefRec): void {
  for (let i = 0; i < 6; i++) u.prot[i] = s16(u.prot[i]! - p.prot[i]!);
  for (let i = 0; i < 6; i++) u.resist[i] = (u.resist[i]! - p.resist[i]!) & 0xff;
  u.fbe = s16(u.fbe - p.def);
  u.fc0 = s16(u.fc0 - p.abs);
}

/** 0x5237c9 (thiscall; item, unidade): vtable+0x44 de cada efeito da lista +0x20, do começo. */
export function fn_0x5237c9(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): void {
  for (const e of it.magic) fxVt44(wd, e, u, h);
}

/** 0x527b21 (thiscall; armadura, unidade; vtable+0x3c da armadura). */
export function fn_0x527b21(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): void {
  if (vt30(u) !== 0) {
    fn_0x50f065(wd, u, -it.f4a, h);
    const d = itemDef(it, 0x56);
    fn_0x515746Bonus(u.bdef, d);
    fn_0x515746Unit(u, d);
    u.slots[it.e8(0x54)] = null;
    u.f150 = (u.f150 | 0xc000) >>> 0;
    fn_0x5237c9(wd, it, u, h);
  }
}

/** 0x528581 (thiscall; escudo, unidade; vtable+0x3c do escudo). */
export function fn_0x528581(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): void {
  fn_0x50f065(wd, u, -it.f4a, h);
  const d = itemDef(it, 0x54);
  fn_0x515746Bonus(u.bdef, d);
  fn_0x515746Unit(u, d);
  fn_0x5237c9(wd, it, u, h);
  u.f150 = (u.f150 | 0xc000) >>> 0;
  u.f78 = null;
}

/** 0x529392 (thiscall; arma, unidade; vtable+0x3c da arma). */
export function fn_0x529392(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): void {
  fn_0x5237c9(wd, it, u, h);
  const iVar1 = recCol(wd, it.f3c, 5);
  if (iVar1 < 10) {
    u.bdmg.dmin = (u.bdmg.dmin - it.e8(0x64)) & 0xff;
    u.bdmg.dadd = (u.bdmg.dadd - it.e8(0x65)) & 0xff;
    u.bdef.def = s16(u.bdef.def - it.e16(0x6e));
    u.bdmg.elK = 0;
    u.bdmg.elB0 = 0;
    u.bdmg.elB1 = 0;
  } else if (iVar1 === 0xb || iVar1 === 0xc) {
    u.bdmg.elB0 = (u.bdmg.elB0 - it.e8(0x64)) & 0xff;
    u.bdmg.elB1 = (u.bdmg.elB1 - it.e8(0x65)) & 0xff;
    u.bdmg.elK = 0;
  }
  u.bdmg.atk = s16(u.bdmg.atk - it.e16(0x56));
  u.dmg.wtype = 0;
  vt58(wd, u, h);
  u.attackRange = (u.attackRange - (it.e8(0x54) - 1)) & 0xff;
  u.f134 = 8;
  u.f135 = 4;
  fn_0x50f065(wd, u, -it.f4a, h);
  u.f150 = (u.f150 | 0x34000) >>> 0;
  if (it.spell !== null) it.spell = null;   // vtable+4(1) = 0x543010: só libera a magia (0x51937b → destrutor de CObject)
  u.f74 = null;
}

/** item vtable+0x3c (tirar) pela classe; 0x523754 (item mágico): "Unknown item takeoff" no registro (stub: Server_Log). */
export function itemVt3c(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): void {
  switch (it.vtbl) {
    case VT_ARMOR: fn_0x527b21(wd, it, u, h); return;
    case VT_SHIELD: fn_0x528581(wd, it, u, h); return;
    case VT_WEAPON: fn_0x529392(wd, it, u, h); return;
    case VT_ITEM: return;   // 0x523754: stub (Server_Log)
  }
  throw new Error(`item 0x${it.addr.toString(16)} vtable 0x${it.vtbl.toString(16)} sem slot +0x3c espelhado`);
}

/** vtable+0x48 da unidade: 0x51266e (humano/herói) e 0x5108c6 (monstro; vtable+0x5c = 0x5423c0 só lê +0x1c). Devolve o item. */
export function unitVt48(wd: WorldRec, u: UnitRec, it: ItemRec | null, h: CombatHooks): ItemRec | null {
  switch (u.vtbl) {
    case VT_HUMAN: case VT_HERO: case VT_MONSTER:
      if (it === null) return null;
      itemVt3c(wd, it, u, h);
      return it;
  }
  throw new Error(`vtable 0x${u.vtbl.toString(16)} sem slot +0x48 espelhado`);
}

/** 0x512697 (fastcall; vtable+0x4c dos humanos): cada lugar 1..12 sai pela vtable+0x48 e vai para a mochila +0x7c. */
export function fn_0x512697(wd: WorldRec, u: UnitRec, h: CombatHooks): void {
  for (let local_8 = 1; local_8 < 0xd; local_8++) {
    const piVar1 = unitVt48(wd, u, u.slots[local_8] ?? null, h);
    packAddItem(wd, u.f7c!, piVar1);
  }
}
