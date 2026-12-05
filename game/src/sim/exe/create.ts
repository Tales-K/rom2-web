/**
 * Porta literal do servidor do allods2.exe: a criação das unidades do mapa a partir do modelo cru de data.bin (etapa 9b, lote 2;
 * notes/carregador.md). O carregador 0x561bf9 cria cada unidade do .alm pelo nome do modelo:
 *  - monstro: Monster_CreateByName 0x50dd41 (vtable 0x5d0eb0) → 0x50e173 (construtor de toda unidade: 0x50ec60, o sorteio do rumo —
 *    feito em `World.spawn` — e, com nome, 0x511959) → 0x5114f3 Monster_LoadTemplate, itens (vtable+0x44 = 0x510883 → item+0x38),
 *    livro, habilidades e 0x57382c;
 *  - humano: Human_CreateByName 0x5143e4 → 0x512133 (0x50dc2b: 0x50e173 sem nome; 0x5121e1) → vtable 0x5d0fb8 → 0x5145d1 (0x514cf2, itens
 *    pela vtable+0x44 = 0x512638 → 0x512573 → item+0x38, livro, 0x513497, vtable+0x58 = 0x51366b, vida/mana cheias).
 * Portadas: 0x50ec60, 0x569003 (os campos que ficam ≠ 0), 0x5114f3, 0x511959 Monster_CreateFromTemplate (antes "Human_Create" no known_functions: é o ramo do MONSTRO),
 * 0x557a89, 0x57382c AI_SetDefaultWimpy, 0x5121e1, 0x5145d1, 0x514cf2, 0x513497, 0x5128ac (+ a tabela de 0x512824), 0x510883, 0x512638,
 * 0x512573, 0x512638, 0x5290cc (arma, item+0x38: +0x74, 0x529986/0x5298d3 a magia da arma), 0x52846b (escudo: +0x78), 0x527a13
 * (armadura: o lugar do corpo +0x208 + 4 × +0x54), 0x50f065, 0x52377e (efeitos mágicos do item: vtable+0x40 de cada carga da lista +0x20).
 * Os itens são `ItemRec` construídos pelo nome do texto do modelo (exe/items.ts: 0x528808 arma, 0x527e23 escudo, 0x5273f0 armadura, com
 * os efeitos do "{...}"); o item que volta da vtable+0x38 (o trocado; o que não serve; a armadura de quem não tem equipamento) vai para a
 * mochila +0x7c (0x510883 / 0x512638). Sem as tabelas de itens (`NO_EXE_DATA`) a criação não tem itens.
 * Não portado: o nome com "." (nível/sexo, só nos modelos de herói "Start_"/"*" de 0x5145d1) e o ramo de herói (param_2 ≠ 0),
 * F2 item 12 D2 (as fontes do caso 0xf de 0x50f12c): a vtable+0x44 pelo registro (`unitVt44`), o item mágico na vtable+0x38 (0x523613: usar
 * = beber: os efeitos da lista +0x20 na unidade e o item destruído) e a vtable+0x5c (0x51754d no humano/herói: +0x1c = soma de +0x23c[1..5]
 * × 0,01 truncada — a conta x87 que o C perdeu, do assembly; 0x5423c0 no monstro só lê +0x1c).
 */
import { fn_0x53a5a0 } from "./action";
import { fn_0x515617, fn_0x5113e7, fn_0x5127d2, fxVt40, unitRecompute, vt58 } from "./effects";
import { crtFtol } from "./path";
import { vt30, VT_HERO, VT_HUMAN, VT_MONSTER } from "./vtables";
import { fn_0x55f330 } from "./walk";
import { aiAttackRange } from "./wave";
import { fn_0x510745, fn_0x53bff0 } from "./combat";
import { DefRec, NO_EXE_DATA, PackRec, type ItemRec, type UnitRec, type WorldRec } from "./types";
import { packAddItem, packNew } from "./sack";
import { armorByName, itemDelete, recCol, shieldByName, VT_ARMOR, VT_ITEM, VT_SHIELD, VT_WEAPON, weaponByName } from "./items";
import { itemVt3c, unitVt48 } from "./equip";
import { fn_0x5238c5, payloadApply } from "./spells";
import { fn_0x51906d } from "./trap";
import type { CombatHooks } from "./combat";

const s16 = (v: number) => (v << 16) >> 16;

/** Modelo cru (unit-templates.json `raw`/`rawItems`): o CArray<int> do modelo (+0x3c → +8) e o CStringArray dos itens (+0x1c). */
/** `hero`: o chamador passa herói = 1 a Human_CreateByName 0x5143e4 (companheiros 0x4f312a, a ficha 0x4ea6ab); sem ele, o carregador:
 *  o nome tem "_Hero" (0x561bf9). */
export interface CreateTemplate { name: string; raw: number[]; rawItems: string[]; hero?: boolean }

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

// ------------------------------------------------------------------------------------------------ leitura do modelo

/** O leitor sequencial 0x4fd85f do CArray do modelo: 0x5425c0 (i16), 0x542610 (u8), 0x542660 (i32), 0x5426b0 (u16). Valor −1 = deixa
 *  o campo como está; o índice anda sempre. */
class TplReader {
  i = 0;
  constructor(private arr: number[]) {}
  private next(): number | null {
    const v = this.arr[this.i++] ?? 0;   // 0x542700: CArray::GetAt
    return v === -1 ? null : v | 0;
  }
  rd(set: (v: number) => void): void { const v = this.next(); if (v !== null) set(v); }
}

// ------------------------------------------------------------------------------------------------ construtores

/** 0x50ec60 (fastcall): os padrões de toda unidade (chamado por 0x50e173 antes do modelo). */
export function fn_0x50ec60(u: UnitRec): void {
  u.task = 0xb;
  u.f84 = 0x1e; u.f86 = 0x1e; u.f88 = 0x14; u.f8a = 0x14;
  u.speed = 10;
  u.walk.turnRate = 8;
  u.fa5 = 5;
  u.fa4 = s16(u.fa4 & ~0xff);   // +0xa4 (byte) = 0
  u.f8e = 0; u.f90 = 0;
  u.f92 = s16(s16(u.f84) * 10);
  u.f96 = 0x1e; u.f94 = 0x1e;
  u.f98 = 100;
  u.f9c = 0; u.mana = 0;
  u.fa0 = u.f9c;
  u.f9e = 0x32;
  u.f134 = 8; u.f135 = 4;
  u.attackRange = 1;
}

/** 0x569003 (fastcall; IA, 0xb8 bytes): memset 0, +0x71 = 1, +0x16 = 0xffdc (os outros campos espelhados já nascem 0). */
export function fn_0x569003(u: UnitRec): void {
  u.ai.task = 0; u.ai.sub = 0; u.ai.f4c = 0;
  u.ai.f71 = 1;
  u.ai.f16 = s16(0xffdc);
}

/** 0x557a89 (thiscall; andar, unidade): a máscara de passagem andar+5 pelo tipo de movimento (vtable+0x20 → +0x4a). */
export function fn_0x557a89(u: UnitRec): void {
  const cVar1 = fn_0x55f330(u);
  if (cVar1 === 1) u.walk.passMask = 0x41;
  else if (cVar1 === 2) u.walk.passMask = 0x44;
  else if (cVar1 === 3) u.walk.passMask = 0x82;
}

/** 0x5114f3 Monster_LoadTemplate (thiscall; unidade, CArray do modelo). */
export function monsterLoadTemplate(u: UnitRec, arr: number[]): void {
  const r = new TplReader(arr);
  r.rd(v => { u.f84 = s16(v); });
  r.rd(v => { u.f86 = s16(v); });
  r.rd(v => { u.f88 = s16(v); });
  r.rd(v => { u.f8a = s16(v); });
  r.rd(v => { u.f96 = s16(v); });
  u.f94 = u.f96;
  r.rd(v => { u.f98 = s16(v); });
  r.rd(v => { u.f9c = s16(v); });
  u.mana = u.f9c;
  u.fa0 = u.mana;
  r.rd(v => { u.f9e = s16(v); });
  r.rd(v => { u.speed = s16(v); });
  r.rd(v => { u.walk.turnRate = v & 0xff; });
  r.rd(v => { u.fa5 = v & 0xff; });
  let local_18 = 0, local_14 = 0, local_8 = 0;
  r.rd(v => { local_14 = v; });
  r.rd(v => { local_8 = v; });
  local_8 = (local_8 - local_14) | 0;
  r.rd(v => { local_18 = v; });
  const d = u.dmg;
  if (local_18 < 1) {
    if (local_14 < 0x80 && local_8 <= local_14 + 0xff) {
      d.dmin = local_14 & 0xff;
      d.dadd = local_8 & 0xff;
    } else {
      const local_24 = Math.trunc(local_14 / 0xf) < 0x7f ? Math.trunc(local_14 / 0xf) & 0xff : 0x7f;
      d.dmin = (local_24 | 0x80) & 0xff;
      d.dadd = Math.trunc(local_8 / 0xf) < 0xff ? Math.trunc(local_8 / 0xf) & 0xff : 0xff;
    }
  } else if (local_18 === 1) {
    d.elA0 = local_14 & 0xff;
    d.elA1 = local_8 & 0xff;
  } else if (local_18 === 2) {
    d.elB0 = -local_14 & 0xff;
    d.elB1 = -local_8 & 0xff;
  } else if (local_18 === 3) {
    u.f4c = (u.f4c | 0x10) & 0xff;
    d.dmin = local_14 & 0xff;
    d.dadd = local_8 & 0xff;
  }
  r.rd(v => { d.atk = s16(v); });
  d.sk[0] = d.atk;
  r.rd(v => { u.fbe = s16(v); });
  r.rd(v => { u.fc0 = s16(v); });
  r.rd(v => { u.f134 = v & 0xff; });
  r.rd(v => { u.f135 = v & 0xff; });
  for (let local_1c = 1; local_1c < 6; local_1c++) r.rd(v => { u.prot[local_1c] = s16(v); });
  for (let local_1c = 1; local_1c < 6; local_1c++) r.rd(v => { u.resist[local_1c] = v & 0xff; });
  r.rd(v => { u.f0e = v & 0xffff; });
  r.rd(v => { u.f4b = v & 0xff; });
  r.rd(v => { u.size = v & 0xff; });
  r.rd(v => { u.kind = v & 0xff; });
  r.rd(() => { /* local_1c (duração da queda: lida de novo por vtable+0x74, modelo[0x21]) */ });
  r.rd(v => { u.ai.f40 = v | 0; });
  r.rd(v => { u.ai.f44 = v | 0; });
  r.rd(v => { u.ai.f71 = v & 0xff; });
  r.rd(v => { u.f1c = v | 0; });
}

/** 0x5121e1 (fastcall): os padrões do humano (depois de 0x50dc2b). Os ponteiros +0x208..+0x238 (13 lugares de equipamento) e
 *  +0x23c..+0x250 ficam zerados (`f23c`). */
export function fn_0x5121e1(u: UnitRec): void {
  u.f23c.fill(0);
  u.f84 = 0x1e; u.f88 = 0x1e; u.f86 = 0x1e; u.f8a = 0x1e;
  u.f96 = 0x32; u.f94 = 0x32;
  u.speed = 0x10;
  u.walk.turnRate = 8;
  u.f134 = 8; u.f135 = 4;
  u.dmg.dmin = 1;
  u.dmg.dadd = (2 - u.dmg.dmin) & 0xff;
  fn_0x557a89(u);
}

/** 0x514cf2 (thiscall; unidade, CArray do modelo humano). O laço das habilidades (+0x116 ← +0xa8, a maior em +0x23c) vem do
 *  assembly (0x514e75..0x514ee7: o C o perdeu). */
export function fn_0x514cf2(u: UnitRec, arr: number[], tplName: string): void {
  const r = new TplReader(arr);
  r.rd(v => { u.f84 = s16(v); });
  r.rd(v => { u.f86 = s16(v); });
  r.rd(v => { u.f88 = s16(v); });
  r.rd(v => { u.f8a = s16(v); });
  r.rd(v => { u.f96 = s16(v); });
  u.f94 = u.f96;
  r.rd(v => { u.f9c = s16(v); });
  u.mana = u.f9c;
  r.rd(v => { u.speed = s16(v); });
  r.rd(v => { u.walk.turnRate = v & 0xff; });
  r.rd(v => { u.fa5 = v & 0xff; });
  r.rd(v => { u.fbe = s16(v); });
  for (let local_1c = 0; local_1c < 6; local_1c++) r.rd(v => { u.dmg.sk[local_1c] = s16(v); });
  u.dmg.atk = 0;
  let local_20 = 0, local_8 = 0;
  const local_28 = tplName.includes("_Hero") || tplName.includes("Start_") ? 1 : 0;   // CRT_strstr ≠ −1
  for (let local_10 = 1; local_10 < 6; local_10++) {
    u.skBase[local_10] = u.dmg.sk[local_10]!;
    if (local_8 < s16(u.dmg.sk[local_10]!)) { local_20 = local_10; local_8 = s16(u.dmg.sk[local_10]!); }
  }
  if (local_28 !== 0) u.f23c[0] = local_20;
  r.rd(v => { u.f0e = v & 0xffff; });
  r.rd(v => { u.f4b = v & 0xff; });
  r.rd(() => { /* local_1c (feminino: 0x5145d1 relê modelo[0x12]) */ });
  r.rd(v => { u.f134 = v & 0xff; });
  r.rd(v => { u.f135 = v & 0xff; });
  r.rd(v => { u.size = v & 0xff; });
  r.rd(v => { u.kind = v & 0xff; });
}

/** Tabela 0x6a8998 (0x512824, na partida): ftol((1,1^i − 1) × 1000), i = 0..0x95 (x87 do assembly: fsub [0x5d0858] 1,0; fmul [0x5d0860]
 *  1000,0; conferida com a memória da imagem m10_start_s1). */
const SKILL_EXP: number[] = Array.from({ length: 0x96 }, (_, i) => crtFtol((fn_0x5127d2(i) - 1) * 1000));

/** 0x5128ac (cdecl): a experiência de um valor de habilidade (teto 0x95). */
export function fn_0x5128ac(param_1: number): number {
  if (0x95 < param_1) param_1 = 0x95;
  return SKILL_EXP[param_1] ?? 0;   // índice negativo: memória antes da tabela (não ocorre nos modelos)
}

/** 0x513497 (fastcall): experiência +0x130 = soma das de cada habilidade (+0x240..), +0x118.. ← +0xaa.. */
export function fn_0x513497(u: UnitRec): void {
  u.f130 = 0;
  for (let local_c = 1; local_c < 6; local_c++) {
    u.f23c[local_c] = fn_0x5128ac(s16(u.dmg.sk[local_c]!));
    u.f130 = (u.f130 + u.f23c[local_c]!) | 0;
  }
  for (let local_8 = 1; local_8 < 6; local_8++) u.skBase[local_8] = u.dmg.sk[local_8]!;
}

// ------------------------------------------------------------------------------------------------ itens

/** 0x50f065 (thiscall; unidade, peso): carga-base +0x8e += peso; +0x90 = carga-base + mochila ÷ 2; mudou a faixa (+0x90 ÷ +0x92) →
 *  vtable+0x58. */
export function fn_0x50f065(wd: WorldRec, u: UnitRec, param_1: number, h: CombatHooks): void {
  const sVar1 = s16(u.f90);
  u.f8e = s16(u.f8e + param_1);
  u.f90 = u.f8e;
  if (u.f7c !== null) {
    if ((u.f7c.f20 | 0) < 64000) u.f90 = s16(u.f90 + Math.trunc((u.f7c.f20 | 0) / 2));
    else u.f90 = 32000;
  }
  if (Math.trunc(s16(u.f90) / s16(u.f92)) !== Math.trunc(sVar1 / s16(u.f92))) vt58(wd, u, h);
}

/** 0x52377e (thiscall; item, unidade): vtable+0x40 de cada efeito da lista +0x20 do item (carga "Effect": 0x51d175 → 0x51d436). */
export function fn_0x52377e(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): void {
  for (const e of it.magic) fxVt40(wd, e, u, h);
}

/** 0x529986 (fastcall; arma): com o efeito "castSpell" (0x29, 0x5238c5) na lista, a magia da arma +0x84 refeita (0x5298d3: a de antes
 *  destruída, new 0x14 + 0x51906d com o byte +0x40 do efeito). */
function fn_0x529986(wd: WorldRec, it: ItemRec): void {
  const iVar1 = fn_0x5238c5(it);
  if (iVar1 !== null) {
    // 0x5298d3: a magia de antes (vtable+4(1) = 0x543010) sai
    it.spell = fn_0x51906d(wd, wd.allocObj(0x14), iVar1.f40 & 0xff);
  }
}

/** 0x5290cc (thiscall; arma, unidade; vtable+0x38 da arma): a magia da arma (0x529986); a arma de antes (+0x74) sai pela vtable+0x3c
 *  dela e é a devolvida; arma de duas mãos (classe [0xe] = 2) com escudo: o escudo sai (vtable+0x48 da unidade) para a mochila; +0x74 =
 *  a arma; o golpe pela classe [5] (< 10 o golpe e a defesa da arma; 0xb/0xc o dano elemental; senão a habilidade +0xa8); vtable+0x58;
 *  com equipamento, charge/relax da classe [0xc]/[0xd] (≠ −1); alcance += +0x54 − 1; o peso; +0x150 |= 0x34000; os efeitos. */
export function fn_0x5290cc(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): ItemRec | null {
  let local_c: ItemRec | null = null;
  fn_0x529986(wd, it);
  if (u.f74 !== null) {
    local_c = u.f74;
    itemVt3c(wd, local_c, u, h);
  }
  if (recCol(wd, it.f3c, 0xe) === 2 && u.f78 !== null) packAddItem(wd, u.f7c!, unitVt48(wd, u, u.f78, h));
  u.f74 = it;
  const iVar2 = recCol(wd, it.f3c, 5);
  if (iVar2 < 10) {
    u.bdmg.dmin = (u.bdmg.dmin + it.e8(0x64)) & 0xff;
    u.bdmg.dadd = (u.bdmg.dadd + it.e8(0x65)) & 0xff;
    u.bdef.def = s16(u.bdef.def + it.e16(0x6e));
    u.bdmg.elB0 = it.e8(0x69);
    u.bdmg.elB1 = it.e8(0x6a);
    u.bdmg.elK = it.e8(0x6b);
    u.bdmg.atk = s16(u.bdmg.atk + it.e16(0x56));
    u.dmg.wtype = iVar2 & 0xff;
  } else {
    if (iVar2 === 0xb) {
      u.bdmg.elB0 = (u.bdmg.elB0 + it.e8(0x64)) & 0xff;
      u.bdmg.elB1 = (u.bdmg.elB1 + it.e8(0x65)) & 0xff;
      u.bdmg.elK = 1;
    } else if (iVar2 === 0xc) {
      u.bdmg.elB0 = (u.bdmg.elB0 + it.e8(0x64)) & 0xff;
      u.bdmg.elB1 = (u.bdmg.elB1 + it.e8(0x65)) & 0xff;
      u.bdmg.elK = 2;
    }
    u.bdmg.atk = s16(u.dmg.sk[0]!);   // param_1[0x2a] = +0xa8
    u.dmg.wtype = 0;
  }
  vt58(wd, u, h);
  if (vt30(u) !== 0) {
    if (recCol(wd, it.f3c, 0xc) !== -1) u.f134 = recCol(wd, it.f3c, 0xc) & 0xff;
    if (recCol(wd, it.f3c, 0xd) !== -1) u.f135 = recCol(wd, it.f3c, 0xd) & 0xff;
  }
  u.attackRange = (u.attackRange + it.e8(0x54) - 1) & 0xff;
  fn_0x50f065(wd, u, s16(it.f4a), h);
  u.f150 = (u.f150 | 0x34000) >>> 0;
  fn_0x52377e(wd, it, u, h);
  return local_c;
}

/** 0x52846b (thiscall; escudo, unidade; vtable+0x38 do escudo): sem classe, "Invalid shield" no registro (stub) e o escudo é o devolvido;
 *  senão o de antes (+0x78) sai pela vtable+0x3c e é o devolvido, a arma de duas mãos (+0x74, classe [0xe] = 2) sai para a mochila
 *  (vtable+0x48), +0x78 = o escudo, a defesa no bônus +0xfe e na unidade +0xbe, o peso, os efeitos e +0x150 |= 0xc000. */
export function fn_0x52846b(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): ItemRec | null {
  if ((it.f0c & 0xffff) === 0) return it;   // "Invalid shield": Server_Log (stub: registro)
  let local_8: ItemRec | null = null;
  if (u.f78 !== null) {
    local_8 = u.f78;
    itemVt3c(wd, local_8, u, h);
  }
  if (u.f74 !== null && recCol(wd, u.f74.f3c, 0xe) === 2) packAddItem(wd, u.f7c!, unitVt48(wd, u, u.f74, h));
  u.f78 = it;
  const d = itemDef(it, 0x54);
  defAdd(u.bdef, d);       // 0x515617 no bônus +0xfe
  fn_0x515617(u, d);       // e no bloco da unidade +0xbe
  fn_0x50f065(wd, u, s16(it.f4a), h);
  fn_0x52377e(wd, it, u, h);
  u.f150 = (u.f150 | 0xc000) >>> 0;
  return local_8;
}

/** 0x527a13 (thiscall; armadura, unidade; vtable+0x38 da armadura): lugar +0x54 = 0, "Illegal armor" no registro (stub); sem equipamento
 *  (vtable+0x30 = 0) nada — nos dois casos a armadura é a devolvida; senão a do lugar do corpo (+0x208 + 4 × lugar) sai pela vtable+0x3c
 *  e é a devolvida, o lugar = a armadura, a defesa no bônus +0xfe e na unidade +0xbe, o peso, +0x150 |= 0xc000 e os efeitos. */
export function fn_0x527a13(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): ItemRec | null {
  if (it.e8(0x54) === 0) return it;   // "Illegal armor": Server_Log (stub: registro)
  if (vt30(u) === 0) return it;
  let local_c: ItemRec | null = null;
  const slot = it.e8(0x54);
  if ((u.slots[slot] ?? null) !== null) {
    local_c = u.slots[slot]!;
    itemVt3c(wd, local_c, u, h);
  }
  u.slots[slot] = it;
  const d = itemDef(it, 0x56);
  defAdd(u.bdef, d);       // 0x515617 no bônus +0xfe
  fn_0x515617(u, d);       // e no bloco da unidade +0xbe
  fn_0x50f065(wd, u, s16(it.f4a), h);
  u.f150 = (u.f150 | 0xc000) >>> 0;
  fn_0x52377e(wd, it, u, h);
  return local_c;
}

/** 0x515617 (thiscall) sobre o bloco de bônus +0xfe (o de effects.ts soma no bloco da unidade +0xbe). */
function defAdd(d: DefRec, p: DefRec): void {
  for (let i = 0; i < 6; i++) d.prot[i] = s16(d.prot[i]! + p.prot[i]!);
  for (let i = 0; i < 6; i++) d.resist[i] = (d.resist[i]! + p.resist[i]!) & 0xff;
  d.def = s16(d.def + p.def);
  d.abs = s16(d.abs + p.abs);
}

/** item vtable+0x38 (vestir) pela classe: o item que volta. O item mágico (vtable 0x5d1388: 0x523613, usar/beber) só chega aqui pelas fontes
 *  (0x50f12c caso 0xf, F2 item 12 D2). */
function itemVt38(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): ItemRec | null {
  switch (it.vtbl >>> 0) {
    case VT_WEAPON: return fn_0x5290cc(wd, it, u, h);
    case VT_SHIELD: return fn_0x52846b(wd, it, u, h);
    case VT_ARMOR: return fn_0x527a13(wd, it, u, h);
    case VT_ITEM: return fn_0x523613(wd, it, u, h);
  }
  throw new NotPortedItem(it);
}
class NotPortedItem extends Error {
  constructor(it: ItemRec) { super(`vtable+0x38 do item vtable 0x${(it.vtbl >>> 0).toString(16)} na criação`); }
}

/** 0x523613 (thiscall; vtable+0x38 do item mágico; unidade): com a unidade viva (+0x94 > 0) cada efeito da lista +0x20 (do começo;
 *  0x53b110/0x53b120/0x53b170) com +0x3d = 0 ganha o bit 8 e age nela (vtable+0x3c da carga), a vtable+0x5c da unidade, e o item é
 *  destruído (vtable+4) — devolve 0; com a unidade a 0 devolve o próprio item (vai para a mochila). */
export function fn_0x523613(wd: WorldRec, it: ItemRec, u: UnitRec, h: CombatHooks): ItemRec | null {
  if (0 < s16(u.f94)) {
    for (const e of it.magic) {
      if ((e.f3d & 0xff) === 0) e.f3d = (e.f3d | 8) & 0xff;
      payloadApply(wd, e, u, h);
    }
    unitVt5c(u);
    // stub: perfil do herói em arquivo (0x4e9e97) quando o nome do registro +0x3c+4 tem "ody"/"ind"/"eaction"/"pirit" e GetTickCount −
    // dono+0xa74 > 15000 (cliente/arquivo; as poções de atributo)
    itemDelete(wd, it);   // vtable+4(1)
    return null;
  }
  return it;
}

/** vtable+0x5c da unidade: 0x51754d (humano/herói), 0x5423c0 (monstro: só devolve +0x1c). */
export function unitVt5c(u: UnitRec): number {
  if (u.vtbl === VT_HUMAN || u.vtbl === VT_HERO) return fn_0x51754d(u);
  if (u.vtbl === VT_MONSTER) return u.f1c | 0;
  throw new Error(`vtable 0x${(u.vtbl >>> 0).toString(16)} sem slot +0x5c espelhado`);
}

/** 0x51754d (fastcall; vtable+0x5c do humano/herói): +0x1c = ftol(soma de +0x23c[1..5] (i32) × 0,01 (qword 0x5d08a0)). O C perdeu a conta
 *  x87 (`CRT_ftol()` sem argumento); do assembly: fild da soma, fmul 0,01, ftol (trunca). A constante é um pouco maior que 1/100, então o
 *  produto em double trunca igual ao de 80 bits (nenhum inteiro cai entre os dois). */
export function fn_0x51754d(u: UnitRec): number {
  let local_4 = 0;
  for (let local_8 = 1; local_8 < 6; local_8++) local_4 = (local_4 + u.f23c[local_8]!) | 0;
  local_4 = Math.trunc(local_4 * 0.01) | 0;
  u.f1c = local_4;
  return local_4;
}

/** vtable+0x44 da unidade pelo registro: 0x510883 (monstro), 0x512638 (humano/herói). */
export function unitVt44(wd: WorldRec, u: UnitRec, it: ItemRec, h: CombatHooks): void {
  if (u.vtbl === VT_MONSTER) fn_0x510883(wd, u, it, h);
  else if (u.vtbl === VT_HUMAN || u.vtbl === VT_HERO) fn_0x512638(wd, u, it, h);
  else throw new Error(`vtable 0x${(u.vtbl >>> 0).toString(16)} sem slot +0x44 espelhado`);
}

/** 0x510883 (thiscall; vtable+0x44 do monstro): item+0x38; o que volta vai para a mochila e a vtable+0x5c (0x5423c0: só lê +0x1c). */
function fn_0x510883(wd: WorldRec, u: UnitRec, it: ItemRec, h: CombatHooks): void {
  const piVar1 = itemVt38(wd, it, u, h);
  if (piVar1 !== null) packAddItem(wd, u.f7c!, piVar1);
}

/** 0x512573 (thiscall; vtable+0x40 do humano): arma/escudo/armadura que serve (classe [0xf]: bit 1 lutador, bit 2 mago; 0x53a5a0 =
 *  conjurador) → item+0x38 e o que ela devolve; o que não serve é o devolvido. */
function fn_0x512573(wd: WorldRec, u: UnitRec, it: ItemRec, h: CombatHooks): ItemRec | null {
  const vt = it.vtbl >>> 0;
  const kind = vt === VT_WEAPON || vt === VT_SHIELD || vt === VT_ARMOR;   // 0x5a1edf: 0x5f9158 / 0x5f9188 / 0x5f9170
  if (!kind || (((recCol(wd, it.f3c, 0xf) & 1) !== 0 || fn_0x53a5a0(u) !== 0) && ((recCol(wd, it.f3c, 0xf) & 2) !== 0 || fn_0x53a5a0(u) === 0))) {
    return itemVt38(wd, it, u, h);
  }
  return it;
}

/** vtable+0x40 da unidade pelo registro: 0x512573 (humano/herói); a do monstro (0x510854) não está portada (o pacote 0x22 do cliente só
 *  move itens das unidades dele: o herói). */
export function unitVt40(wd: WorldRec, u: UnitRec, it: ItemRec, h: CombatHooks): ItemRec | null {
  if (u.vtbl === VT_HUMAN || u.vtbl === VT_HERO) return fn_0x512573(wd, u, it, h);
  throw new NotPortedVt(u.vtbl, 0x40);
}
class NotPortedVt extends Error {
  constructor(vt: number, slot: number) { super(`vtable 0x${(vt >>> 0).toString(16)} sem slot +0x${slot.toString(16)} espelhado`); }
}

/** 0x512638 (thiscall; vtable+0x44 do humano/herói): vtable+0x40 (0x512573) e o que volta vai para a mochila. */
export function fn_0x512638(wd: WorldRec, u: UnitRec, it: ItemRec, h: CombatHooks): void {
  const piVar1 = fn_0x512573(wd, u, it, h);
  if (piVar1 !== null) packAddItem(wd, u.f7c!, piVar1);
}

// ------------------------------------------------------------------------------------------------ criação

/** 0x57382c AI_SetDefaultWimpy (thiscall; IA [0x66832c], unidade). Na criação do monstro a vtable é a 0x5d0eb0: vtable+0x30 = 0 → nada. */
export function aiSetDefaultWimpy(u: UnitRec): void {
  if (vt30(u) === 0) return;
  if (!u.hasBook) {
    const bVar1 = aiAttackRange(u) & 0xff;
    if (bVar1 < 2 || fn_0x55f330(u) === 3) { u.ai.f4c = 0; u.ai.f40 = 0; u.ai.f44 = 0; }
    else { u.ai.f4c = 1; u.ai.f40 = Math.trunc(s16(u.f96) / 2); u.ai.f44 = 0; }
  } else {
    u.ai.f4c = 2;
    u.ai.f40 = s16(u.f96);
    u.ai.f44 = Math.trunc(s16(u.f96) / 4);
  }
}

/** Resultado da criação além do registro: as magias do livro na ordem de Unit_AddSpellToBook (0x51906d + 0x51c29e; o livro espelhado é
 *  refeito pelo motor antigo das magias da unidade) e as magias de chance (IA+0x7c/+0x88). */
export interface Created { book: number[] }

/** 0x511959 (thiscall; unidade com vtable de monstro, nome do modelo): o modelo já achado pelo nome na lista [0x68f57c] (o índice +0xc
 *  e o ponteiro +0x3c são do chamador). Os itens: os dois primeiros textos do modelo (CStringArray +0x1c), pelo nome. */
export function monsterCreate(wd: WorldRec, u: UnitRec, t: CreateTemplate, h: CombatHooks = {}): Created {
  const arr = t.raw, out: Created = { book: [] };
  monsterLoadTemplate(u, arr);
  if (arr.length > 0x36) u.f14c = arr[0x37]! & 0xffff;
  for (let local_18 = 0; local_18 < 2; local_18++) {
    const local_1c = t.rawItems[local_18] ?? "";
    if (0 < local_1c.length && wd.data !== NO_EXE_DATA) {
      // CString::Find("Shield") = −1 → new 0x88 + 0x528808, senão new 0x6c + 0x527e23; vtable+0x44 = 0x510883
      const it = local_1c.indexOf("Shield") === -1 ? weaponByName(wd, local_1c) : shieldByName(wd, local_1c);
      fn_0x510883(wd, u, it, h);
    }
  }
  if (s16(u.f0e) === 0) return out;   // "Invalid unit" (Server_Log)
  if (0 < (arr[0x30]! | 0)) { u.f4c = (u.f4c | 2) & 0xff; u.hasBook = true; }
  for (let local_14 = 0; local_14 < 3; local_14++) {
    const local_20 = arr[local_14 * 2 + 0x30]! | 0, local_24 = arr[local_14 * 2 + 0x31]! | 0;
    if (0 < local_20) {
      out.book.push(local_20);
      u.ai.f7c[local_14] = local_20;
      u.ai.f88[local_14] = Math.imul(local_24, 0x147);
    }
  }
  for (let local_28 = 1; local_28 < 6; local_28++) u.dmg.sk[local_28] = s16(arr[0x36]!);
  if (0x37 < arr.length) {
    const local_2c = arr[0x38]! >>> 0;
    if (local_2c !== 0 && local_2c !== 0xffffffff) {
      u.f4c = (u.f4c | 6) & 0xff;
      u.hasBook = true;
      out.book.length = 0;   // livro novo (0x53a600): o das magias de chance fica para trás
      for (let local_30 = 1; local_30 < 0x1e; local_30++) if ((local_2c & (1 << (local_30 & 0x1f))) !== 0) out.book.push(local_30);
      for (let i = 1; i < 6; i++) u.dmg.sk[i] = s16(arr[0x38 + i]!);
    }
  }
  fn_0x5113e7(u);
  // vtable+0x5c do monstro: 0x5423c0 devolve +0x1c (nada)
  if (0 < (arr[0x25]! | 0)) u.f1c = arr[0x25]! | 0;
  fn_0x557a89(u);
  aiSetDefaultWimpy(u);
  return out;
}

/** 0x5145d1 (thiscall; unidade humana, nome do modelo, param_2 herói, param_3 sem itens): o ramo dos modelos do mapa — nome sem "." nem
 *  o prefixo do herói (local_14 = −1, local_1c = 1, local_20 = 1). */
export function humanCreate(wd: WorldRec, u: UnitRec, t: CreateTemplate, h: CombatHooks = {}): Created {
  const arr = t.raw, out: Created = { book: [] };
  let local_1c = 1;
  // o carregador passa param_2 = o nome tem "_Hero" depois do 1.º caractere (0x561bf9: strstr > 0)
  const local_14 = -1, param_2 = t.hero || t.name.indexOf("_Hero") > 0 ? 1 : 0;
  fn_0x514cf2(u, arr, t.name);
  if ((arr[0x12]! | 0) !== -1) local_1c = arr[0x12]! | 0;
  if (0x17 < arr.length) {
    u.f14c = arr[0x18]! & 0xffff;
    if (10000 < u.f14c) u.f14c = Math.trunc(u.f14c / 10) % 1000 & 0xffff;
  }
  if (0 < s16(u.f9c)) u.f4c = (u.f4c | 6) & 0xff;
  for (let local_28 = 0; local_28 < 10; local_28++) {
    const local_2c = t.rawItems[local_28] ?? "";
    if (0 < local_2c.length && wd.data !== NO_EXE_DATA) {
      // 0 arma (new 0x88 + 0x528808), 1 escudo (new 0x6c + 0x527e23), o resto armadura (new 0x6c + 0x5273f0); vtable+0x44 = 0x512638
      const it = local_28 === 0 ? weaponByName(wd, local_2c) : local_28 === 1 ? shieldByName(wd, local_2c) : armorByName(wd, local_2c);
      fn_0x512638(wd, u, it, h);
    }
  }
  if (0 < s16(u.f9c)) {
    u.f4c = (u.f4c | 6) & 0xff;
    u.hasBook = true;
    const local_34 = arr[0x19]! >>> 0;
    for (let local_30 = 1; local_30 < 0x1e; local_30++) if ((local_34 & (1 << (local_30 & 0x1f))) !== 0) out.book.push(local_30);
  }
  if (0 < local_14) u.f4b = local_14 & 0xff;
  if (param_2 === 0) u.f4b = (u.f4b | ((local_1c << 7) & 0xff)) & 0xff;
  else u.f0e = (fn_0x53a5a0(u) === 0 ? local_1c + 0x21 : local_1c + 0x23) & 0xffff;
  fn_0x513497(u);
  unitRecompute(wd, u);   // vtable+0x58 (0x51366b)
  u.f94 = u.f96;
  u.mana = u.f9c;
  unitVt5c(u);   // vtable+0x5c (0x51754d)
  return out;
}

/** Os padrões que 0x50e173/0x569003 deixam antes do modelo (as duas vias de criação), e a mochila +0x7c (0x50e173: new 0x24 + 0x5299b3;
 *  os itens da criação que voltam entram nela). */
export function unitBaseDefaults(wd: WorldRec, u: UnitRec): void {
  fn_0x569003(u);
  u.f4c = 0; u.f14c = 0; u.f130 = 0; u.effects = 0; u.f148 = 0;
  if (u.f7c === null) u.f7c = packNew(wd);
  fn_0x50ec60(u);
}

/** Unidade do mapa do modelo cru: monstro (vtable 0x5d0eb0) ou humano (0x5d0fb8), como o carregador 0x561bf9 escolhe pelo bit 0x10
 *  do .alm (aqui: o modelo é da tabela Humans). */
export function createFromTemplate(wd: WorldRec, u: UnitRec, t: CreateTemplate, human: boolean, h: CombatHooks = {}): Created {
  unitBaseDefaults(wd, u);
  if (!human) { u.vtbl = 0x5d0eb0; return monsterCreate(wd, u, t, h); }
  u.vtbl = 0x5d0f40;
  fn_0x5121e1(u);   // 0x512133 (vtable 0x5d0f40), depois 0x5d0fb8 em 0x5143e4
  u.vtbl = 0x5d0fb8;
  return humanCreate(wd, u, t, h);
}

// ------------------------------------------------------------------------------------------------ herói da ficha

/** A ficha do herói como o 0x4ea6ab a lê do pacote (0x4ee7cb): aqui do estado do jogo. `skillExp[1..5]` na ordem das habilidades do
 *  herói (mago: esferas; lutador: armas de +0xb6); `items` os vestidos, na ordem da ficha. */
export interface HeroSheet {
  body: number; reaction: number; mind: number; spirit: number; face: number;
  /** +0x23c[0]: a habilidade principal (byte +0x2e do cabeçalho da ficha) */
  main: number;
  skillExp: number[];
  /** os vestidos (`ItemRec`: o pacote do perfil traz id e efeitos), pela vtable+0x44 na ordem da ficha */
  items: ItemRec[];
  /** o peso da mochila (Pack_AddItem dos itens carregados: [+0x7c]+0x20) quando os itens não vêm (`pack` ausente: sem as tabelas) */
  packWeight: number;
  /** os itens carregados (a mochila do perfil): cada um pela Pack_AddItem (0x529ac2) na mochila nova; o peso +0x20 sai deles */
  pack?: ItemRec[];
}

/** 0x5105e6 (fastcall): larga a magia de item (0x510745), solta o item consumível em +0x68 sem pedido pronto e zera a ação: +0x64,
 *  +0x58, +0x54, +0x50 = 0, +0x136 = 1. */
export function fn_0x5105e6(wd: WorldRec, u: UnitRec): void {
  fn_0x510745(wd, u);
  if ((u.ready & 0xff) === 0 && u.f68 !== null && (fn_0x53bff0(u.f68) & 0xff) === 0xe) { u.f68 = null; u.f64 = 0; }
  u.f64 = 0;
  u.f58 = 0;
  u.ready = 1;
  u.act = 0;
  u.task = 0;
}

/** 0x4ea6ab (o herói da ficha): Human_CreateByName("Start_MF"/"Start_MM"/"Start_FF"/"Start_FM", herói = 1) → 0x5145d1 sem itens; a
 *  ficha por cima — Body/Reaction/Mind/Spirit (+0x84..+0x8a), rosto +0x4b, +0x23c[0] e a experiência das habilidades +0x23c[1..5],
 *  habilidades +0xa8/+0x116 pela experiência (0x512870 = `skill`), total +0x130; vtable+0x58; com mana, +0x4c |= 6 e o livro (o motor o
 *  espelha das magias); a mochila nova (+0x7c) com o peso dos carregados; os vestidos pela vtable+0x44 (0x512638 → 0x512573); 0x5105e6;
 *  vida e mana cheias, +0x13c = 0, vtable+0x58 e +0x4c &= ~8. Não portados (sem efeito no registro do servidor): nome, ouro, o mapa
 *  de visão (+0x44 do jogador) e os registros novos de andar/IA/objeto de mapa (o mundo os põe no `spawn`). */
export function heroCreate(wd: WorldRec, u: UnitRec, t: CreateTemplate, sheet: HeroSheet, skill: (exp: number) => number, h: CombatHooks = {}): Created {
  const out = createFromTemplate(wd, u, { ...t, rawItems: [], hero: true }, true, h);
  u.f84 = s16(sheet.body); u.f86 = s16(sheet.reaction); u.f88 = s16(sheet.mind); u.f8a = s16(sheet.spirit);
  u.f4b = sheet.face & 0xff;
  u.f23c[0] = sheet.main | 0;
  for (let i = 1; i < 6; i++) u.f23c[i] = (sheet.skillExp[i] ?? 0) | 0;
  for (let i = 1; i < 6; i++) u.dmg.sk[i] = s16(skill(u.f23c[i]!));
  for (let i = 1; i < 6; i++) u.skBase[i] = u.dmg.sk[i]!;
  u.f130 = 0;
  for (let i = 1; i < 6; i++) u.f130 = (u.f130 + u.f23c[i]!) | 0;
  unitRecompute(wd, u);   // vtable+0x58
  if (0 < s16(u.f9c)) { u.f4c = (u.f4c | 6) & 0xff; u.hasBook = true; }
  if (sheet.pack) {
    u.f7c = packNew(wd);
    for (const it of sheet.pack) packAddItem(wd, u.f7c, it);
  } else {
    u.f7c = new PackRec();
    u.f7c.f20 = sheet.packWeight | 0;
  }
  for (const it of sheet.items) fn_0x512638(wd, u, it, h);
  fn_0x5105e6(wd, u);
  u.f94 = u.f96;
  u.mana = u.f9c;
  u.f13c = 0;
  unitRecompute(wd, u);   // vtable+0x58
  u.f4c = u.f4c & 0xf7;
  return out;
}
