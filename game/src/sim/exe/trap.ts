/**
 * Porta do conjurador das armadilhas de magia: a unidade-fantasma de 0x208 bytes que lança pela armadilha. Ela não é unidade do mapa
 * (não entra nas células nem em [0x68d2dc]): vive só na lista [[0x6044c4]+0x7c]+0x2c (`WorldRec.phantoms`), que Server_WorldTick
 * 0x4f04cf anda com a máquina de ação 0x50f12c e de onde a tira com +0x136 ≠ 0 (o fim da espera da magia). O dono +0x14 é 0: o objeto de
 * magia que ela lança perde quem lançou no 1.º passo da lista do mundo (0x52c279).
 *
 * Endereços portados aqui:
 *  - 0x4f06ac (thiscall; `this` = o registro [[0x6044c4]+0x7c]): `new` 0x208 + 0x50dc2b, +4 = 0, na lista +0x2c, objeto de mapa na
 *    célula (0x54f9b9), livro novo (0x53a600) em +0x140, a magia (0x51906d), Mind +0x88 = 30, habilidade da esfera = o poder,
 *    Unit_AddSpellToBook 0x51c29e, +0x64 = a magia, +0x134 = +0x135 = 1.
 *  - 0x4f0832 (ação 0xd: magia na unidade) e 0x4f086f (ação 0xe: magia na célula): o 0x5503af (quem pisa na armadilha) chama o 1.º;
 *    o script (0x578440/0x5783be) e 0x57a47d, os dois.
 *  - 0x50dc2b (o construtor do monstro: 0x50d493 + os sub-objetos + vtable 0x5d0eb0 + 0x50e173 sem nome; +0x40/+0x44/+0x48 = 0).
 *  - 0x50e173 (só sem nome: com nome é Human_Create 0x511959 pelo modelo, que o motor ainda faz na invocação) e Unit_Construct 0x551346.
 *  - 0x51906d + 0x51922e (a magia: +8 id, +9 = 1, +0xa = 0; a definição por 0x53e260, +0xc = coluna 1, +9 = coluna 6, +0xa = coluna
 *    0x12 = 1), 0x519466 (a esfera: coluna 2), 0x53a600 (livro vazio), Unit_AddSpellToBook 0x51c29e.
 *  - Server_WorldTick 0x4f04cf: o laço da lista +0x2c (0x53ca10 = 0x53afb0 + o destrutor virtual), 0x52c279 (exe/spells.ts) e 0x52b321
 *    (só pacotes ao cliente do servidor de rede, +0x74 ≠ 0: stub).
 */
import { fn_0x50ec60, fn_0x569003 } from "./create";
import { unitActionMachine, type MachineHooks } from "./action";
import { CListPtrIter } from "./mfc";
import { randInclusive } from "./rand";
import { fn_0x52c279 } from "./spells";
import { BookSpellRec, EXE_GLOBALS, MapObjRec, SPELL_DEF_N, SpellBookRec, UnitRec, type WorldRec } from "./types";
import { mapObjInit } from "./walk";
import { NotPorted } from "./walk_action";

/** vtable do monstro (0x50dc2b) */
const VT_MONSTER = 0x5d0eb0;

/** Unit_Construct 0x551346 (fastcall; o objeto de andar, 0xb4 bytes): memset 0, +5 = 0x41, +0xa = 0x10, +9 = 0xff, +8 = 5. */
export function unitConstruct(u: UnitRec): void {
  const w = u.walk;   // o registro novo já nasce zerado (memset)
  w.passMask = 0x41;
  w.turnRate = 0x10;
  w.f09 = 0xff;
  w.f08 = 5;
}

/** 0x50e173 (thiscall; unidade, nome do modelo): os padrões de toda unidade, o sorteio do rumo (0x50e2b6) e, com nome, Human_Create
 *  0x511959 pelo modelo. Só o caminho sem nome é porta aqui (o com nome é o da invocação, pela fábrica do motor). */
export function fn_0x50e173(wd: WorldRec, u: UnitRec, name: string): void {
  u.f40 = 0; u.f48 = 0; u.f44 = 0;
  u.tpl = null; u.f0e = 0; u.f13c = 0;
  u.size = 1; u.kind = 1; u.f4c = 0; u.f14c = 0; u.f4b = 1;
  u.effects = 0;
  unitConstruct(u);   // new 0xb4 (0x5a1e92) + Unit_Construct 0x551346 → +0x1c0
  fn_0x569003(u);     // new 0xb8 + 0x569003 → +0x1c4
  const iVar2 = randInclusive(wd, 0x80, 0x50e2b6);
  u.walk.dir = (iVar2 + 0x40) & 0xff;
  u.walk.dirTarget = u.walk.dir;
  u.task = 0; u.act = 0; u.f58 = 0;
  u.ready = 1;
  u.f5c = 0; u.f60 = 0; u.f64 = 0; u.f68 = null;
  u.book = new SpellBookRec(); u.hasBook = false;   // +0x140 = 0
  // +0x7c: new 0x24 + 0x5299b3 (o inventário, peso +0x20 = 0)
  u.f74 = null; u.f78 = null; u.f130 = 0;
  u.fa2 = 0; u.fa3 = 0;
  // +0x80 CString = "" (0x5a1960)
  u.f138 = 0; u.f148 = 0;
  // +0x194/+0x198/+0x19c = 0 (não espelhados)
  u.f1a0 = 0; u.f1a4 = 0;
  // +0x1a6 = 0, +0x204 = 0, memset(+0x154, 0, 0x40): fora do espelho
  fn_0x50ec60(u);
  if (name.length > 0) throw new NotPorted("0x511959");   // Human_Create pelo modelo
}

/** 0x50dc2b (fastcall; o objeto do `new` 0x208): a base 0x50d493 (+0x14 dono = 0, objeto de mapa novo na célula 0 com o mapa
 *  [0x670e48]), os sub-objetos (+0x20 lista de efeitos, golpe +0xa6, defesa +0xbe, +0xd4, +0x114, +0x1a8, listas +0x1c8/+0x1e4 com
 *  bloco 10), vtable 0x5d0eb0, 0x50e173 sem nome; +0x40 = 0, +0x48 = 0, +0x44 = 0. */
export function fn_0x50dc2b(wd: WorldRec, u: UnitRec): UnitRec {
  u.mapObj = new MapObjRec();
  mapObjInit(u.mapObj, 0, 0, wd.map.addr);   // 0x54fa22(0, [0x670e48])
  u.vtbl = VT_MONSTER;
  fn_0x50e173(wd, u, "");
  u.f40 = 0; u.f48 = 0; u.f44 = 0;
  return u;
}

/** 0x51922e (fastcall; a magia): id 0 → aviso no registro (Server_Log, stub); senão +4 = a definição do id (0x53e260 em [0x68f5cc]),
 *  +0xc = coluna 1 (mana), +9 = coluna 6 (alcance), +0xa = (coluna 0x12 == 1). */
export function fn_0x51922e(wd: WorldRec, s: BookSpellRec): void {
  if ((s.id & 0xff) === 0) { s.hasDef = false; return; }   // stub: Server_Log "Invalind spell"
  s.hasDef = true;
  for (let i = 0; i < SPELL_DEF_N; i++) s.def[i] = wd.spellDefCol(s.id & 0xff, i) | 0;
  s.effText = wd.spellDefText(s.id & 0xff);
  s.cost = ((s.def[1]! & 0xffff) << 16) >> 16;
  s.range = s.def[6]! & 0xff;
  s.f0a = (s.def[0x12]! | 0) === 1 ? 1 : 0;
}

/** 0x51906d (thiscall; o objeto do `new` 0x14, id): vtable 0x5d1160, +4 = 0, +0xa = 0, +9 = 1, +8 = id, 0x51922e. */
export function fn_0x51906d(wd: WorldRec, addr: number, id: number): BookSpellRec {
  const s = new BookSpellRec();
  s.addr = addr >>> 0;
  s.hasDef = false; s.f0a = 0; s.range = 1;
  s.id = id & 0xff;
  fn_0x51922e(wd, s);
  return s;
}

/** 0x519466 (fastcall; a magia): a coluna 2 da definição (a esfera, byte). */
export function fn_0x519466(s: BookSpellRec): number {
  return s.def[2]! & 0xff;
}

/** Unit_AddSpellToBook 0x51c29e (thiscall; livro, índice, magia): o índice já existe → a magia que estava lá é destruída (vtable+4);
 *  senão o CArray cresce até índice + 1 (0x53a720, novos nulos). Depois [índice] = a magia. */
export function unitAddSpellToBook(b: SpellBookRec, i: number, s: BookSpellRec): void {
  if (i < b.spells.length) {
    // a magia antiga (vtable+4(1)): só sai do CArray
  } else {
    while (b.spells.length < i + 1) b.spells.push(null);
  }
  b.spells[i] = s;
}

/** 0x4f06ac (thiscall; registro [[0x6044c4]+0x7c], x, y, id da magia, poder u16): a unidade-fantasma (ver o cabeçalho). */
export function fn_0x4f06ac(wd: WorldRec, param_1: number, param_2: number, param_3: number, param_4: number): UnitRec {
  const local_38 = new UnitRec();
  local_38.addr = wd.allocObj(0x208) >>> 0;
  fn_0x50dc2b(wd, local_38);
  local_38.f04 = 0;
  wd.phantoms.addTail(local_38.addr);   // 0x53d840(+0x2c)
  wd.map.units.set(local_38.addr, local_38);
  mapObjInit(local_38.mapObj, param_1 & 0xff, param_2 & 0xff, wd.map.addr);   // 0x54f9b9(x, y, [0x670e48])
  wd.allocObj(0x1c);                    // new 0x1c + 0x53a600: o livro vazio
  local_38.book = new SpellBookRec();
  local_38.hasBook = true;
  const local_40 = fn_0x51906d(wd, wd.allocObj(0x14), param_3 & 0xff);
  local_38.f88 = 0x1e;
  const bVar1 = fn_0x519466(local_40);
  local_38.dmg.sk[bVar1] = ((param_4 & 0xffff) << 16) >> 16;   // +0xa8 + esfera × 2
  unitAddSpellToBook(local_38.book, param_3 | 0, local_40);
  local_38.f64 = local_40.addr >>> 0;
  local_38.f134 = 1;
  local_38.f135 = 1;
  return local_38;
}

/** 0x4f0832 (thiscall; registro, x, y, unidade, id da magia, poder): a fantasma com a ação 0xd (magia na unidade) e +0x5c = a unidade. */
export function fn_0x4f0832(wd: WorldRec, param_1: number, param_2: number, param_3: UnitRec, param_4: number, param_5: number): UnitRec {
  const puVar1 = fn_0x4f06ac(wd, param_1, param_2, param_4, param_5);
  puVar1.act = 0xd;
  puVar1.f5c = param_3.addr >>> 0;
  return puVar1;
}

/** 0x4f086f (thiscall; registro, x, y, x e y do alvo, id da magia, poder): a fantasma com a ação 0xe (magia na célula +0x60/+0x61). */
export function fn_0x4f086f(wd: WorldRec, param_1: number, param_2: number, param_3: number, param_4: number, param_5: number, param_6: number): UnitRec {
  const puVar1 = fn_0x4f06ac(wd, param_1, param_2, param_5, param_6);
  puVar1.act = 0xe;
  puVar1.f60 = (puVar1.f60 & ~0xffff) | ((param_4 & 0xff) << 8) | (param_3 & 0xff);
  return puVar1;
}

/** 0x53ca10 (thiscall; lista +0x2c, fantasma): 0x53afb0 (sai da lista) e o destrutor virtual vtable+4(1). O registro fica no espelho
 *  das unidades por endereço (memória liberada do exe: quem ainda guardar o ponteiro lê o último estado) [est]. */
export function fn_0x53ca10(wd: WorldRec, u: UnitRec): void {
  wd.phantoms.remove(u.addr);
}

/** 0x52b321 (fastcall; contentor das unidades + 0x40): os pacotes de visão aos clientes novos na máscara +0x1a4 e +0x1a6 = +0x1a4, só
 *  no servidor de rede ([0x6044c4]+0x74 ≠ 0). Stub: cliente. */
export function fn_0x52b321(_wd: WorldRec): void {
  if ((EXE_GLOBALS.f74 | 0) !== 0) throw new NotPorted("0x52b321");
}

/** Server_WorldTick 0x4f04cf (fastcall; o registro): a máquina de ação (vtable+0x18 = 0x50f12c) de cada fantasma da lista +0x2c, a que
 *  terminou (+0x136 ≠ 0) sai (0x53ca10); depois os objetos de magia (0x52c279) e 0x52b321. */
export function serverWorldTick(wd: WorldRec, h: MachineHooks): void {
  const local_10 = new CListPtrIter();
  let local_8 = local_10.first(wd.phantoms);
  while (local_8 !== 0) {
    const u = wd.map.unitAt(local_8);
    unitActionMachine(wd, u, h);
    if ((u.ready & 0xff) !== 0) fn_0x53ca10(wd, u);
    local_8 = local_10.next();
  }
  fn_0x52c279(wd, h);
  fn_0x52b321(wd);
}
