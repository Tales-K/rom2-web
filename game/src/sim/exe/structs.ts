/**
 * Porta literal do servidor do allods2.exe: a carga dos objetos de estrutura do mapa (F2 item 12, parte D0; notes/group-levers.md).
 * O carregador do mapa 0x5606aa chama 0x561422 com o arquivo do mapa já lido (0x534ad4): cada registro do bloco 4 vira um objeto de
 * estrutura posto no mapa (0x5599df: um registro de ocupação por célula do pé) e na lista [[0x6044c4]+0x7c]+0 (`WorldRec.structList`).
 * Portadas (ordem de chamada):
 *  - 0x561422 (thiscall; servidor, arquivo do mapa): `structLoad` — a classe pelo tipo (loja, taverna, placa de uso 0x46..0x4b, prédio),
 *    os dados da loja (+0x324), da taverna (+0x338) e da placa (+0x34c: +0x6c pelas ações do script +0x40), o dono (+0x14), o id (+8) e
 *    a lista; a taverna ganha o objeto das missões da taverna (0x57e5b0 → lista 0x68d360: stub, F2 item 12 D3);
 *  - 0x51fd8c (thiscall; tipo, objeto de mapa, largura, altura): o prédio — 0x50d549 (base), 0x541de0 (+0x20), 0x5155c7 (+0x4a), vtable,
 *    +0x40/+0x3c/+0xe e 0x51ff33;
 *  - 0x51ff33 (thiscall; largura, altura): a linha de Buildings (data.bin) e as colunas, a vida, o tamanho e as máscaras; 0x5599df;
 *  - 0x5672c0 (placa: 0x51fd8c, vtable 0x5d1228, +0x6c = −1), 0x520ee6 (loja) e 0x52f635 (taverna) — as duas últimas só no estado do
 *    objeto; os sub-objetos (0x522289 da loja, os CArray 0x548530/0x5487d0/0x52b19a da taverna) não são portados [est]: nenhuma das 46
 *    missões tem loja ou taverna (o despejo não as prova);
 *  - 0x52c1be (thiscall; lista, objeto): AddTail (0x546080 → 0x545dd0: MFC `CListPtr.addTail`) e +4 = +8 + 0x6000;
 *  - 0x51680d (thiscall; lista de jogadores [0x68d2c4], id short): o jogador com +8 == id, ou 0;
 *  - 0x5599df (thiscall; mapa, estrutura): as células do pé linha a linha com o bit da máscara +0x68; para na 1.ª que 0x559890 recusa;
 *  - 0x559890 (thiscall; mapa, estrutura, célula short): a estrutura no registro de ocupação da célula (criado por 0x5508a0 e reaplicado por
 *    0x550a53 → 0x550a96; registro que já tem estrutura: 0);
 *  - 0x54c620 / 0x54c690 (o registro do bloco 4 na memória, 0x534ad4): `almStructRecs`.
 * F2 item 12 D1 (usar alavancas/placas): 0x52bfa3 (a estrutura pelo id +4, pacote 0x24), 0x52bfe7 (a 1.ª a Chebyshev < 3) e 0x52c129 (a
 * mesma a partir de (x − 1, y − 1) da unidade: o `case` 0xf da máquina 0x50f12c); pares sintéticos synth_m9x_use (exe_tasks.ts).
 * F2 item 12 D2 (fontes): 0x52c17c (a vtable+0x14 de cada estrutura da lista, a cada segundo: 0x4f0548 de Server_Tick) e 0x520137 (a
 * vtable+0x14 do prédio e da placa: a fonte, tipos 0xf/0x10, recupera 1 de vida a cada 60 s até a máxima +0x44).
 * F2 item 12 D3: a loja ganha o objeto da loja (0x522289, `cshop`); vtable+0x14 da loja 0x52106d (Shop_MultiplayerRegen: nada no jogo
 * de um jogador) e da taverna 0x534011 (as duas listas dela ficam vazias: 0x52f8e2/0x52e34c não portadas).
 * Prova: o tique 0 das 46 missões (refs/oracle/load, `npm run loadcmp`: campos `est.*` e os bytes do MapRec).
 */
import { fn_0x54feae } from "./spells";
import { mapObjInit } from "./walk";
import { mapObjCellX, mapObjCellY } from "./path";
import { fn_0x5508a0, fn_0x550a53 } from "./wave";
import { fn_0x54fb7f } from "./action";
import { CListPtrIter } from "./mfc";
import { fn_0x52106d, fn_0x522289 } from "./shop";
import { NotPorted } from "./walk_action";
import { CellStructRec, EXE_GLOBALS, MapObjRec, VT_BUILDING, VT_INN, VT_SHOP, VT_SIGNPOST, type MapRec, type PlayerRec, type WorldRec } from "./types";

/** Registro de estrutura do arquivo do mapa na memória (0x14 bytes; 0x534ad4 bloco 4 → 0x54c620 / 0x54c690). */
export interface AlmStructRec {
  x: number;      // +0x00 u16 célula x (posição 24.8 >> 8)
  y: number;      // +0x02 u16 célula y (byte 1 da posição 24.8)
  type: number;   // +0x04 i16 tipo (0x21 forçado na ponte de tamanho variável)
  hp: number;     // +0x06 i16 vida do .alm (só o 0 conta: 0x561422)
  owner: number;  // +0x08 i16 jogador dono
  w: number;      // +0x0a u16 largura da ponte de tamanho variável (0 nas outras)
  h: number;      // +0x0c u16 altura
  id: number;     // +0x10 i32 id da estrutura
}

/** O que 0x561422 lê do arquivo do mapa (servidor+...: o objeto do arquivo, `param_1`). */
export interface AlmStructInput {
  /** +0x390 CArray dos registros do bloco 4 (0x561422 os consome: libera e zera cada um) */
  recs: (AlmStructRec | null)[];
  /** +0x324 lojas do bloco 11 (0x54 B: +0 estrutura, +4..+0x50 as 20 prateleiras) */
  shops: { structure: number; shelves: number[] }[];
  /** +0x338 tavernas do bloco 11 (0xc B: estrutura, flags, item de entrega) */
  taverns: { structure: number; flags: number; deliveryItem: number }[];
  /** +0x34c placas do bloco 11 (0xc B: estrutura, ligada, índice da ação) */
  signposts: { structure: number; enabled: boolean | number; actionIndex: number }[];
  /** +0x40 a lista das ações do script (bloco 7, ordem do arquivo): o tipo +0x40 de cada uma */
  actionKinds: number[];
}

/** 0x534ad4, bloco 4 (0x54c620 / 0x54c690): os registros do arquivo do mapa a partir do JSON (x, y em 24.8 ÷ 256; `extra` = largura,
 *  altura da ponte de tamanho variável, lidas quando o tipo é 0x21 ou tem o bit 0x1000000, que vira 0x21). */
export function almStructRecs(list: { x: number; y: number; kind: number; hp: number; owner: number; id: number; extra?: number[] }[]): AlmStructRec[] {
  return list.map(s => {
    const rx = Math.round(s.x * 256) >>> 0, ry = Math.round(s.y * 256) >>> 0;
    let t = s.kind >>> 0;
    const big = t === 0x21 || (t & 0x1000000) !== 0;
    if (big) t = 0x21;
    return {
      x: (rx >>> 8) & 0xffff, y: (ry >>> 8) & 0xff, type: (t << 16) >> 16, hp: (s.hp << 16) >> 16, owner: (s.owner << 16) >> 16,
      w: big ? (s.extra?.[0] ?? 0) & 0xffff : 0, h: big ? (s.extra?.[1] ?? 0) & 0xffff : 0, id: s.id | 0,
    };
  });
}

/** Ganchos do que não é estado do servidor portado aqui. */
export interface StructLoadHooks {
  /** o `new` 0x401880 do objeto (tamanho em bytes): o endereço (sintético na World) */
  alloc(size: number): number;
}

/** 0x559890 (thiscall; mapa, estrutura, célula short): a estrutura no registro de ocupação da célula. Sem registro: cria (0x5508a0), grava
 *  +0xc, SetAt e reaplica às grades (0x550a53) → 1 (0 se nem depois de criado existe). Com registro sem estrutura: grava e SetAt → 1 (sem
 *  reaplicar). Com estrutura: 0. */
export function fn_0x559890(m: MapRec, param_1: number, param_2: number): number {
  const key = param_2 & 0xffff;
  const r = m.occCur;
  if (!m.occ.lookup(key, r)) {
    fn_0x5508a0(m, key);
    if (!m.occ.lookup(key, r)) return 0;
    occSetU32(r.b, 0xc, param_1);   // mapa+0x54038 = occCur+0xc
    m.occ.setAt(key, r);
    fn_0x550a53(m, key);
    return 1;
  }
  if (r.u32(0xc) === 0) {
    occSetU32(r.b, 0xc, param_1);
    m.occ.setAt(key, r);
    return 1;
  }
  return 0;
}

function occSetU32(b: Uint8Array, off: number, v: number): void {
  b[off] = v & 0xff; b[off + 1] = (v >>> 8) & 0xff; b[off + 2] = (v >>> 16) & 0xff; b[off + 3] = (v >>> 24) & 0xff;
}

/** 0x5599df (thiscall; mapa, estrutura): linha a linha (+0x61), coluna a coluna (+0x60), cada célula cujo bit (contador de 1 byte, & 0x1f)
 *  está em +0x68 vai a 0x559890; a 1.ª recusada encerra com 0 (as já postas ficam). 1 no fim. */
export function fn_0x5599df(m: MapRec, s: CellStructRec): number {
  let bVar4 = 0;
  for (let local_10 = 0; local_10 < (s.height & 0xff); local_10++) {
    for (let local_18 = 0; local_18 < (s.width & 0xff); local_18++) {
      const bVar1 = mapObjCellX(s.mapObj) & 0xff;
      const bVar2 = mapObjCellY(s.mapObj) & 0xff;
      if (((s.placeMask >>> 0) & ((1 << (bVar4 & 0x1f)) >>> 0)) !== 0 &&
          fn_0x559890(m, s.addr, ((Math.imul((bVar2 + local_10) & 0xffff, 0x100) + bVar1 + local_18) & 0xffff)) === 0) return 0;
      bVar4 = (bVar4 + 1) & 0xff;
    }
  }
  return 1;
}

/** 0x51ff33 (thiscall; largura, altura): com tipo +0x40 ≠ 0 e ≤ 0x543490 (o nº de linhas de Buildings): +0xe = tipo, +0x3c = a linha,
 *  +0x48 = coluna 2, +0x44 = +0x42 = coluna 3; largura + altura == 0 → +0x60/+0x61/+0x64/+0x68 = colunas 0/1/4/5; senão a largura e a
 *  altura dadas, +0x64 = 0 (os dois ramos do exe dão 0) e +0x68 = 0xffffffff. Põe no mapa (0x5599df, [0x670e48]). */
export function fn_0x51ff33(wd: WorldRec, s: CellStructRec, param_1: number, param_2: number): void {
  if ((s.f40 & 0xff) === 0 || (s.f40 & 0xff) > wd.buildingCount) return;
  s.fe = s.f40 & 0xff;
  s.def = wd.buildingDef(s.f40 & 0xff);
  const col = (i: number): number => s.def?.[i] ?? 0;   // 0x41e7e0(def+8, i)
  s.f48 = col(2) & 0xff;
  s.hpMax = (col(3) << 16) >> 16;
  s.hp = s.hpMax;
  if ((param_1 & 0xff) + (param_2 & 0xff) === 0) {
    s.width = col(0) & 0xff;
    s.height = col(1) & 0xff;
    s.cellMask = col(4) >>> 0;
    s.placeMask = col(5) >>> 0;
  } else {
    s.width = param_1 & 0xff;
    s.height = param_2 & 0xff;
    s.cellMask = 0xffffffff;
    s.cellMask = 0;   // largura × altura < 0x21 ou não: 0 nos dois ramos
    s.placeMask = 0xffffffff;
  }
  fn_0x5599df(wd.map, s);
}

/** 0x51fd8c (thiscall; tipo, objeto de mapa, largura, altura): o prédio. `s` = o bloco do `new` (endereço já dado e registrado no mapa). */
export function fn_0x51fd8c(wd: WorldRec, s: CellStructRec, param_1: number, param_2: MapObjRec, param_3: number, param_4: number): CellStructRec {
  // 0x50d549: +0x14 = 0, objeto de mapa novo cópia do dado (0x54feae), 0x50d6ae (+4, +0x18, +0x1c = 0); 0x541de0: CList +0x20 vazio
  s.owner = null;
  s.mapObj = fn_0x54feae(new MapObjRec(), param_2);
  s.f04 = 0; s.f18 = 0; s.f1c = 0;
  // 0x5155c7(+0x4a): o bloco de defesa zerado (não espelhado: nenhum leitor portado)
  s.vtbl = VT_BUILDING;
  s.f40 = param_1 & 0xff;
  s.def = null;
  s.fe = 0;
  fn_0x51ff33(wd, s, param_3, param_4);
  return s;
}

/** 0x5672c0 (thiscall): a placa de uso (tipos 0x46..0x4b) — o prédio, vtable 0x5d1228, +0x6c = −1. */
export function fn_0x5672c0(wd: WorldRec, s: CellStructRec, param_1: number, param_2: MapObjRec, param_3: number, param_4: number): CellStructRec {
  fn_0x51fd8c(wd, s, param_1, param_2, param_3, param_4);
  s.vtbl = VT_SIGNPOST;
  s.f6c = -1;
  return s;
}

/** 0x520ee6 (thiscall; tipo, objeto de mapa): a loja — o prédio sem tamanho dado, vtable 0x5d12e8, +0xc0 = 10000000, +0x6c = o objeto da
 *  loja (new 0x98 + 0x522289: `cshop`; o ponteiro +0x6c cru fica 0 no espelho). */
export function fn_0x520ee6(wd: WorldRec, s: CellStructRec, param_1: number, param_2: MapObjRec): CellStructRec {
  fn_0x51fd8c(wd, s, param_1, param_2, 0, 0);
  s.vtbl = VT_SHOP;
  s.shop = new Int32Array((0xc4 - 0x70) / 4);
  s.shop[(0xc0 - 0x70) / 4] = 10000000;
  s.cshop = fn_0x522289(s);   // new 0x98 + 0x522289
  s.f6c = 0;   // o ponteiro: o objeto é `cshop`
  return s;
}

/** 0x52f635 (thiscall; tipo, objeto de mapa): a taverna — o prédio sem tamanho dado, os contentores +0x6c/+0x88/+0xa4 (0x548530,
 *  0x5487d0, 0x52b19a: não espelhados) [est], vtable 0x5d1920, +0xc4..+0xd0 = 0, +0xd4 (i16) = 0, +0xd8 = 0. */
export function fn_0x52f635(wd: WorldRec, s: CellStructRec, param_1: number, param_2: MapObjRec): CellStructRec {
  fn_0x51fd8c(wd, s, param_1, param_2, 0, 0);
  s.vtbl = VT_INN;
  s.inn = new Int32Array((0xdc - 0xc4) / 4);
  return s;
}

/** 0x51680d (thiscall; lista de jogadores, id short): o 1.º jogador da lista com +8 == id, ou 0. */
export function fn_0x51680d(wd: WorldRec, param_1: number): PlayerRec | null {
  let local_8 = wd.players.first();
  while (true) {
    if (local_8 === 0) return null;
    const p = wd.playerAt(local_8);
    if ((p.f08 | 0) === ((param_1 << 16) >> 16)) return p;
    local_8 = wd.players.nextAfter(local_8);
  }
}

/** 0x52c1be (thiscall; lista, objeto): AddTail (0x546080 → 0x545dd0) e +4 = +8 + 0x6000. */
export function fn_0x52c1be(wd: WorldRec, s: CellStructRec): void {
  wd.structList.addTail(s.addr);
  s.f04 = (s.f08 + 0x6000) >>> 0;
}

/** 0x52bfa3 (thiscall; lista [[0x6044c4]+0x7c]+0, id short): a estrutura com +4 == id (0x53caa0 GetHead, 0x545fe0 o seguinte pelo
 *  valor), ou 0 — o pacote 0x24 do cliente (`case` 0x12 de 0x4f515d). */
export function fn_0x52bfa3(wd: WorldRec, param_1: number): CellStructRec | null {
  let local_8 = wd.structList.first();
  while (true) {
    if (local_8 === 0) return null;
    const s = wd.map.structAt(local_8);
    if ((s.f04 | 0) === ((param_1 << 16) >> 16)) return s;
    local_8 = wd.structList.nextAfter(local_8);
  }
}

/** 0x52c17c (fastcall; a lista [[0x6044c4]+0x7c]+0): a vtable+0x14 de cada estrutura, do começo (iterador 0x5408d0/0x5408e0/0x540930).
 *  Server_Tick 0x4f08c0 a chama pela 0x4f0548 logo depois de World_SecondTick (o tique em que o relógio de 16/s ≡ 0xc). */
export function fn_0x52c17c(wd: WorldRec, h: { clientStruct?(s: CellStructRec): void } = {}): void {
  const local_10 = new CListPtrIter();
  let local_8 = local_10.first(wd.structList);
  while (local_8 !== 0) {
    structVt14(wd, wd.map.structAt(local_8), h);
    local_8 = local_10.next();
  }
}

/** vtable+0x14 do objeto de estrutura: 0x520137 no prédio (0x5d1268) e na placa (0x5d1228), 0x52106d na loja (0x5d12e8: Shop_MultiplayerRegen,
 *  nada no jogo de um jogador) e 0x534011 na taverna (0x5d1920). */
function structVt14(wd: WorldRec, s: CellStructRec, h: { clientStruct?(s: CellStructRec): void }): void {
  switch (s.vtbl >>> 0) {
    case VT_BUILDING: case VT_SIGNPOST: fn_0x520137(s, h); return;
    case VT_SHOP: fn_0x52106d(wd, s); return;
    case VT_INN: fn_0x534011(s); return;
  }
  throw new Error(`estrutura vtable 0x${(s.vtbl >>> 0).toString(16)} sem slot +0x14 espelhado`);
}

/** 0x534011 (fastcall; vtable+0x14 da taverna): cada unidade dentro (CList +0xa8) cujo jogador saiu (+0x43 = 0) é posta para fora
 *  (0x52f8e2(unidade, −1)); o contador +0xd8 sobe e, passado de 0x78 sem ninguém dentro (0x44fc20 = contagem), cada missão do CMap +0x6c
 *  (0x549120/0x549140) é refeita (0x52e34c) e o contador volta a 0. As duas listas ficam vazias no servidor portado (ver `CellStructRec`):
 *  0x52f8e2 e 0x52e34c não portadas (NotPorted se alguma lista tiver algo). */
export function fn_0x534011(s: CellStructRec): void {
  for (let i = 0; i < s.innUnits.length; i++) throw new NotPorted("0x52f8e2");   // [0x14]+0x43 == 0 → 0x52f8e2
  const D8 = (0xd8 - 0xc4) / 4;
  s.inn![D8] = (s.inn![D8]! + 1) | 0;
  if (0x78 < (s.inn![D8]! >>> 0)) {
    if (s.innUnits.length === 0) {
      for (let i = 0; i < s.innQuests.length; i++) throw new NotPorted("0x52e34c");
      s.inn![D8] = 0;
    }
  }
}

/** 0x520137 (fastcall; vtable+0x14 do prédio): com o relógio de segundos [0x6044c4] múltiplo de 60, a fonte (+0x40 = 0xf ou 0x10) com
 *  0 ≤ vida +0x42 < máxima +0x44 recupera 1 (0x503672: cliente). */
export function fn_0x520137(param_1: CellStructRec, h: { clientStruct?(s: CellStructRec): void } = {}): void {
  const c = EXE_GLOBALS.w6044c4 >>> 0;
  const t = param_1.f40 & 0xff, hp = (param_1.hp << 16) >> 16;
  if (c % 0x3c === 0 && (t === 0xf || t === 0x10) && hp < ((param_1.hpMax << 16) >> 16) && -1 < hp) {
    param_1.hp = hp + 1;
    h.clientStruct?.(param_1);   // stub: cliente (0x503672)
  }
}

/** 0x52bfe7 (thiscall; lista, objeto de mapa): a 1.ª estrutura da lista cujo objeto de mapa (+0x10) está a Chebyshev < 3 (0x54fb7f) do
 *  objeto dado, ou 0 (o iterador 0x5408d0/0x5408e0/0x540930: `CListPtrIter`). */
export function fn_0x52bfe7(wd: WorldRec, param_1: MapObjRec): CellStructRec | null {
  const local_10 = new CListPtrIter();
  let local_8 = local_10.first(wd.structList);
  while (true) {
    if (local_8 === 0) return null;
    const s = wd.map.structAt(local_8);
    const bVar1 = fn_0x54fb7f(s.mapObj, param_1) & 0xff;
    if (bVar1 < 3) return s;
    local_8 = local_10.next();
  }
}

/** 0x52c129 (thiscall; lista, objeto de mapa da unidade): 0x52bfe7 com um objeto de mapa temporário (0x54f955 → 0x54f9b9) em
 *  (x − 1, y − 1) (bytes) e o mapa [0x670e48] em +8; devolve o EAX de 0x52bfe7 (o C do Ghidra o declara void). */
export function fn_0x52c129(wd: WorldRec, param_1: MapObjRec): CellStructRec | null {
  const local_10 = new MapObjRec();
  mapObjInit(local_10, 0, 0, 0);
  const uVar3 = wd.map.addr >>> 0;
  const bVar2 = (mapObjCellY(param_1) - 1) & 0xff;
  const cVar1 = (mapObjCellX(param_1) - 1) & 0xff;
  mapObjInit(local_10, cVar1, bVar2, uVar3);
  return fn_0x52bfe7(wd, local_10);
}

/** Os tipos de cada classe (0x561422). */
function isShopType(t: number): boolean { return t === 0x22 || t === 0x23 || t === 0x5d || t === 0x5e || t === 0x5f || t === 0x69 || t === 0x6a || t === 0x6b; }
function isInnType(t: number): boolean { return t === 0x43 || t === 0x44 || t === 0x45 || t === 99 || t === 100 || t === 0x65 || t === 0x6f || t === 0x70 || t === 0x71; }

/** O `new` 0x401880 do objeto e o registro espelhado pelo endereço (o ponteiro que OccRec+0xc e a lista guardam). */
function structNew(wd: WorldRec, h: StructLoadHooks, size: number): CellStructRec {
  const s = new CellStructRec();
  s.addr = h.alloc(size) >>> 0;
  wd.map.structs.set(s.addr, s);
  return s;
}

/**
 * 0x561422 (thiscall; servidor, arquivo do mapa): os objetos de estrutura do mapa ([0x670e48] ≠ 0). 0x52dec1(0x68d360) esvazia a lista das
 * missões da taverna (stub: D3). Cada registro de `recs` (1..N; os nulos ficam) vira o objeto da classe pelo tipo (short +4):
 *  - loja: new 0xc4 + 0x520ee6(tipo, célula); a 1.ª loja do .alm com a estrutura == id → +0x70.. (4 × 5 dwords);
 *  - taverna: new 0xec + 0x52f635; cada taverna do .alm com a estrutura == id → +0xd4/+0xc4..+0xd0 pelas flags (a última vale);
 *  - fora de 0x46..0x4b: new 0x6c + 0x51fd8c(tipo, célula, +0xa, +0xc); vida do .alm 0 → +0x42 = 0;
 *  - placa (0x46..0x4b): new 0x70 + 0x5672c0; cada placa do .alm com a estrutura == id e ligada → +0x6c = quantas das `actionIndex`
 *    primeiras ações (lista +0x40) têm tipo +0x40 < 0x10002.
 * Depois: +0x14 = 0x51680d(jogadores, +8 do registro) ("Building without owner" no log se 0), +8 = id, 0x52c1be (lista e +4); a taverna
 * (IsKindOf 0x5f91b8) ganha o objeto 0x57e5b0 na lista 0x68d360 (stub: D3). O registro é liberado (0x5a1ece) e zerado.
 */
export function structLoad(wd: WorldRec, param_1: AlmStructInput, h: StructLoadHooks): void {
  if (!wd.map) return;   // DAT_00670e48 == 0
  // stub: 0x52dec1(0x68d360) — a lista das missões da taverna (F2 item 12 D3)
  for (let local_18 = 1; local_18 <= param_1.recs.length; local_18++) {
    const local_1c = param_1.recs[local_18 - 1];
    if (!local_1c) continue;
    const t = (local_1c.type << 16) >> 16;
    const pos = new MapObjRec();
    mapObjInit(pos, local_1c.x & 0xff, local_1c.y & 0xff, wd.map.addr);   // 0x54f971(x, y, [0x670e48])
    let local_14: CellStructRec;
    if (isShopType(t)) {
      local_14 = fn_0x520ee6(wd, structNew(wd, h, 0xc4), t & 0xff, pos);
      for (let local_20 = 0; local_20 < param_1.shops.length; local_20++) {
        const sh = param_1.shops[local_20]!;
        if ((sh.structure | 0) !== (local_1c.id | 0)) continue;
        const d = (off: number): number => (sh.shelves[(off - 4) / 4] ?? 0) | 0;   // o registro da loja: +4.. as 20 prateleiras
        for (let local_24 = 0; local_24 < 4; local_24++) {
          local_14.shop![local_24 * 5 + 0] = d(0x14 + local_24 * 4);   // +0x70 + i × 0x14 = dwords 0x1c + i × 5
          local_14.shop![local_24 * 5 + 1] = d(0x24 + local_24 * 4);
          local_14.shop![local_24 * 5 + 3] = d(0x44 + local_24 * 4);
          local_14.shop![local_24 * 5 + 2] = d(0x34 + local_24 * 4);
          local_14.shop![local_24 * 5 + 4] = d(4 + local_24 * 4);
        }
        break;   // a 1.ª loja que casa encerra o laço (goto LAB_00561ab3)
      }
    } else if (isInnType(t)) {
      local_14 = fn_0x52f635(wd, structNew(wd, h, 0xec), t & 0xff, pos);
      for (let local_2c = 0; local_2c < param_1.taverns.length; local_2c++) {
        const tv = param_1.taverns[local_2c]!;
        if ((tv.structure | 0) !== (local_1c.id | 0)) continue;
        for (let local_30 = 0; local_30 < 4; local_30++) {
          const fl = tv.flags >>> 0;
          local_14.inn![(0xd4 - 0xc4) / 4] = (fl & 2) === 0 ? 0 : (((tv.deliveryItem | 0) << 16) >> 16);   // +0xd4 i16
          local_14.inn![0] = (fl & 0x10) !== 0 ? 1 : 0;   // +0xc4
          local_14.inn![1] = (fl & 0x20) !== 0 ? 1 : 0;   // +0xc8
          local_14.inn![2] = (fl & 0x40) !== 0 ? 1 : 0;   // +0xcc
          local_14.inn![3] = (fl & 4) !== 0 ? 1 : 0;      // +0xd0
        }
      }
    } else if (t < 0x46 || t > 0x4b) {
      local_14 = fn_0x51fd8c(wd, structNew(wd, h, 0x6c), t & 0xff, pos, local_1c.w & 0xff, local_1c.h & 0xff);
      if (((local_1c.hp << 16) >> 16) === 0) local_14.hp = 0;
    } else {
      local_14 = fn_0x5672c0(wd, structNew(wd, h, 0x70), t & 0xff, pos, local_1c.w & 0xff, local_1c.h & 0xff);
      for (let local_38 = 0; local_38 < param_1.signposts.length; local_38++) {
        const sp = param_1.signposts[local_38]!;
        if ((sp.structure | 0) !== (local_1c.id | 0)) continue;
        if (Number(sp.enabled) !== 0) {
          let local_44 = 0;
          for (let local_40 = 0; local_40 < (sp.actionIndex | 0); local_40++) {
            const k = param_1.actionKinds[local_40];
            if (k === undefined) throw new Error(`0x561422: placa ${local_1c.id} com a ação ${sp.actionIndex} fora da lista (${param_1.actionKinds.length})`);
            if ((k | 0) < 0x10002) local_44++;
          }
          local_14.f6c = local_44;
        }
      }
    }
    local_14.owner = fn_0x51680d(wd, local_1c.owner);
    // stub: log "Warning : Building without owner" (Server_Log) quando +0x14 == 0
    local_14.f08 = local_1c.id >>> 0;
    fn_0x52c1be(wd, local_14);
    // stub: taverna (IsKindOf 0x5f91b8) → new 0x40 + 0x57e5b0(+4, +0x10, [0x66832c], 4) na lista 0x68d360 (F2 item 12 D3)
    param_1.recs[local_18 - 1] = null;   // 0x5a1ece e o elemento zerado
  }
}
