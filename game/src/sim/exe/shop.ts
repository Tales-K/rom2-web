/**
 * Porta literal do servidor do allods2.exe: a loja que sorteia o saque da morte (item 9 da F2, etapa 3). A Unit_Die 0x510a70 monta
 * uma loja na pilha (0x52469e), Shop_Init 0x5254e7 com {min, max, 100, 1, máscara} do modelo (colunas 0x2a/0x2b/0x2c), Shop_Gen
 * 0x525f67(100, 1, min, max, saída) e sorteia 1 item da saída para a mochila.
 * O objeto da loja (0x58 bytes): +0 CArray<double> de 0x400 pesos gaussianos (0x5245d2, código morto: ninguém os lê) e +0x18, +0x20
 * CArray<item*> a prateleira, +0x34 mínimo, +0x38 máximo, +0x54 máscara (bits 0..14 materiais, 15..21 shapes, 0x400000 armas,
 * 0x800000 escudos, 0x1000000 armaduras, 0x4000000 livros e poções, 0x8000000 armas mágicas, 0x10000000 metade sem encanto,
 * 0x20000000 encantar). `ShopRec` espelha só a prateleira e os três campos; os pesos não entram.
 * Portadas: 0x52469e (construtor), 0x524768 (destrutor), 0x52545e (esvazia a prateleira), 0x5254e7 Shop_Init, 0x524bca
 * Shop_BuildCategoryList, 0x5247db Shop_ClassMaterial, 0x524e31 Shop_BookList, 0x525f67 Shop_Gen, 0x5259af (junta ou acrescenta),
 * 0x525844 + 0x583a80 (qsort do CRT, com o shortsort 0x583c30 e o swap 0x583c90), 0x52571c Shop_ServerSortOrder, 0x526b5d
 * Shop_EnchantShelves, 0x526ec4 (efeito sorteado pela tabela dos parâmetros), 0x52714f (o "castSpell" 0x29 da arma), 0x51f7d3 (o
 * poder do efeito pelo preço), 0x51f6af (vtable+0x54 do efeito: sorteia o valor), 0x52397e (o efeito entra no item), 0x527273
 * (Σ custo dos efeitos).
 * F2 item 12 D3 (o objeto da loja, CShop 0x98 B: a loja estática da cidade [0x68ff30+0x6c] e a de cada estrutura de loja): 0x522289
 * (construtor), 0x52272e Shop_ClearShelves, 0x5218c0, 0x522767 Shop_Generate (configuração do DLL ord 15 ou do dono), 0x522d70,
 * 0x522cca Shop_MultiplayerRegen (só no multijogador), 0x52106d (vtable+0x14 da estrutura) e 0x521083 (mensagem 0x3f); pares
 * sintéticos synth_m10_townshop (tools/re/oracle/synth_townshop.py). As sessões dos clientes (+0x7c, 0x5224e7/0x52195e) e a compra e
 * venda pelos pacotes 0x22/0x33/0x34 não estão portadas.
 * A pilha não inicializada: o comparador 0x52571c, quando o 2.º item não é arma/armadura/escudo (tipo ∉ {1, 2, 7}), zera o local
 * errado (local_14 em vez de local_10) e compara 0 com a palavra [ebp−0xc] que ficou na pilha. No qsort do CRT essa palavra é
 * Q−0x1c (Q = esp do qsort depois do prólogo) no comparador chamado pelo qsort e Q−0x40 no chamado pelo shortsort; quem as escreve
 * entre as comparações está modelado em `QsortStack` (o próprio comparador, o push edi do shortsort e o push ecx do 0x421310 que o
 * comparador do nível do qsort chama). O valor antes da 1.ª escrita é o resto das chamadas de antes do qsort (CRT pow/log, a ordenação
 * anterior): o exe não tem como fixá-lo; a porta usa o que ficou da ordenação anterior (`WorldRec.qsortStack`) e os testes, o valor
 * gravado pelo emulador na entrada do qsort.
 */
import { deletePayload, getI40, setI40 } from "./effects";
import {
  TBL_ARMORS, TBL_MATERIALS, TBL_PARAMS, TBL_SHAPES, TBL_SHIELDS, TBL_WEAPONS, armorNew, fn_0x51e318, fn_0x52350b, itemDelete, itemPrice, itemSplitOne,
  magicItemByClass, magicItemByName, paramRec, recCol, recStrLen, shieldNew, tblCount, tblRec, weaponNew, type ItemHooks,
} from "./items";
import { crtFtol } from "./path";
import { randInclusive, randOne } from "./rand";
import { itemStackable, packAddItem, packNew } from "./sack";
import { spellWallObject } from "./spells";
import { fn_0x53bff0 } from "./combat";
import { EXE_GLOBALS, type CellStructRec, type ItemRec, type PackRec, type SpellPayloadRec, type WorldRec } from "./types";
import { NotPorted } from "./walk_action";
import type { CShopSessionRec } from "./shopsession";

/** O objeto da loja (0x58 bytes, na pilha da Unit_Die). */
export class ShopRec {
  addr = 0;
  /** +0x20 CArray<item*> a prateleira */
  shelf: ItemRec[] = [];
  f34 = 0;   // +0x34 i32 preço mínimo
  f38 = 0;   // +0x38 i32 preço máximo
  f54 = 0;   // +0x54 u32 máscara
}

/** 0x52469e (fastcall): os dois CArray, +0x34 = +0x38 = 0 e os pesos (0x5245d2, sem uso). */
export function shopNew(): ShopRec {
  const sh = new ShopRec();
  sh.f34 = 0; sh.f38 = 0;
  return sh;
}

/** 0x524768 (fastcall): a prateleira esvaziada (0x52545e), os pesos (0x544550), +0x34 = +0x38 = 0, os CArray destruídos. */
export function shopDelete(wd: WorldRec, sh: ShopRec): void {
  fn_0x52545e(wd, sh);
  sh.f34 = 0; sh.f38 = 0;
}

/** 0x52545e (fastcall): cada item da prateleira destruído (vtable+4) e o CArray zerado (0x543710). */
export function fn_0x52545e(wd: WorldRec, sh: ShopRec): void {
  for (let local_8 = 0; local_8 < sh.shelf.length; local_8++) {
    const it = sh.shelf[local_8];
    if (it) itemDelete(wd, it);
  }
  sh.shelf = [];
}

/** 0x5254e7 Shop_Init (thiscall; cfg = {min, max, 100, 1, máscara}). */
export function shopInit(wd: WorldRec, sh: ShopRec, cfg: readonly number[], h: ItemHooks = {}): void {
  fn_0x52545e(wd, sh);
  sh.f34 = cfg[0]! | 0;
  sh.f38 = cfg[1]! | 0;
  sh.f54 = cfg[4]! >>> 0;
  if ((sh.f54 & 0x400000) !== 0) shopBuildCategoryList(wd, sh, TBL_WEAPONS, ((sh.f54 & 0xf23fffff) | 0x400000) >>> 0, h);
  if ((sh.f54 & 0x8000000) !== 0) shopBuildCategoryList(wd, sh, TBL_WEAPONS, ((sh.f54 & 0xf23fffff) | 0x8000000) >>> 0, h);
  if ((sh.f54 & 0x1000000) !== 0) shopBuildCategoryList(wd, sh, TBL_ARMORS, ((sh.f54 & 0xf23fffff) | 0x1000000) >>> 0, h);
  if ((sh.f54 & 0x800000) !== 0) shopBuildCategoryList(wd, sh, TBL_SHIELDS, ((sh.f54 & 0xf23fffff) | 0x800000) >>> 0, h);
  if ((sh.f54 & 0x4000000) !== 0) shopBookList(wd, sh, h);
}

/** 0x524bca Shop_BuildCategoryList (thiscall; tabela, máscara): os shapes (bits 15..21) × os materiais (bits 0..14; o índice pula o
 *  13) de cada categoria pedida (0x400000 arma comum, 0x1000000 armadura, 0x800000 escudo, 0x8000000 arma mágica, só com 0x20000000). */
export function shopBuildCategoryList(wd: WorldRec, sh: ShopRec, tbl: number, p2: number, h: ItemHooks = {}): void {
  const local_2c = (p2 & 0x20000000) !== 0 ? 1 : 0;
  let local_48 = p2 & 0x7fff;
  const local_28 = p2 & 0xfc00000;
  const local_24: number[] = [], local_40: number[] = [];
  let local_50 = 0;
  for (let local_54 = (p2 & 0x3f8000) >>> 0xf; local_54 !== 0; local_54 >>>= 1) {
    if ((local_54 & 1) !== 0) local_40.push(local_50);
    local_50++;
  }
  local_50 = 0;
  for (; local_48 !== 0; local_48 >>>= 1) {
    if ((local_48 & 1) !== 0) local_24.push(local_50);
    let iVar1 = local_50 + 1;
    if (local_50 + 1 === 0xd) iVar1 = local_50 + 2;
    local_50 = iVar1;
  }
  for (let local_44 = 0; local_44 < local_40.length; local_44++) {
    for (let local_4c = 0; local_4c < local_24.length; local_4c++) {
      if ((local_28 & 0x400000) !== 0) shopClassMaterial(wd, sh, tbl, local_40[local_44]!, local_24[local_4c]!, 2, 0, h);
      if ((local_28 & 0x1000000) !== 0) shopClassMaterial(wd, sh, tbl, local_40[local_44]!, local_24[local_4c]!, 1, local_2c, h);
      if ((local_28 & 0x800000) !== 0) shopClassMaterial(wd, sh, tbl, local_40[local_44]!, local_24[local_4c]!, 7, 0, h);
      if ((local_28 & 0x8000000) !== 0 && local_2c !== 0) shopClassMaterial(wd, sh, tbl, local_40[local_44]!, local_24[local_4c]!, 8, local_2c, h);
    }
  }
}

/** 0x5247db Shop_ClassMaterial (thiscall; tabela, shape, material, tipo, mágico): cada classe 1..n−1 que aceita o material no shape
 *  (+0x1c u16 por shape) e cujo preço ftol(coluna 2 × material+0x30 × shape+0x30) cai em [+0x34, +0x38] (ou mágico) vira item: 1
 *  armadura (menos três combinações), 2 arma comum (só se a coluna 0xf tem o bit 0), 7 escudo, 8 arma mágica (só sem o bit 0); mágico
 *  e (short)+0x48 < pow(mínimo, 0,4) → destruído. */
export function shopClassMaterial(wd: WorldRec, sh: ShopRec, tbl: number, p2: number, p3: number, p4: number, p5: number, h: ItemHooks = {}): void {
  const d = wd.data;
  const s = tblRec(wd, TBL_SHAPES, p2, 0x68);   // 0x53e160 (o resultado só serve à conta do preço abaixo)
  for (let local_20 = 1; local_20 < tblCount(wd, tbl); local_20++) {
    const rec = tblRec(wd, tbl, local_20, 0x40);
    const bVar4 = p3 & 0xff;
    if ((d.u16((rec + 0x1c + p2 * 2) >>> 0) & (1 << (bVar4 & 0x1f))) !== 0) {
      const m = tblRec(wd, TBL_MATERIALS, p3, 0x68);
      const lVar6 = crtFtol(recCol(wd, rec, 2) * d.f64(m + 0x30) * d.f64(s + 0x30));
      if ((sh.f34 <= lVar6 && lVar6 <= sh.f38) || p5 !== 0) {
        let local_28: ItemRec | null = null;
        switch (p4) {
          case 1:
            if ((p2 !== 0 || p3 !== 0 || local_20 !== 2) && (p2 !== 0 || p3 !== 1 || local_20 !== 2) && (p2 !== 6 || p3 !== 4 || local_20 !== 6))
              local_28 = armorNew(wd, p2 & 0xff, bVar4, local_20 & 0xff, h);
            break;
          case 2:
            local_28 = weaponNew(wd, p2 & 0xff, bVar4, local_20 & 0xff, h);
            if ((recCol(wd, local_28.f3c, 0xf) & 1) === 0) { itemDelete(wd, local_28); local_28 = null; }
            break;
          case 7:
            local_28 = shieldNew(wd, p2 & 0xff, bVar4, local_20 & 0xff, h);
            break;
          case 8:
            local_28 = weaponNew(wd, p2 & 0xff, bVar4, local_20 & 0xff, h);
            if ((recCol(wd, local_28.f3c, 0xf) & 1) !== 0) { itemDelete(wd, local_28); local_28 = null; }
            break;
        }
        // fcomp: apaga se pow(mínimo, 0,4) > (double)(short)+0x48
        if (p5 !== 0 && local_28 !== null && ((local_28.f48 << 16) >> 16) < Math.pow(sh.f34, 0.4)) { itemDelete(wd, local_28); local_28 = null; }
        if (local_28 !== null) sh.shelf.push(local_28);
      }
    }
  }
}

/** 0x524e31 Shop_BookList (fastcall): o livro de cada magia 1..29 (menos 9, 0xe, 0xf, 0x18, 0x1c, 0x1d) pela escola, com o preço da
 *  definição (coluna 0x15) em [+0x34, +0x38] e o efeito 0x2a com a magia; depois 29 pergaminhos/poções (0x522ee0 classe s+5 ou s+0x22
 *  por Rand_One(2)) com o preço na faixa. */
export function shopBookList(wd: WorldRec, sh: ShopRec, h: ItemHooks = {}): void {
  for (let local_14 = 1; local_14 < 0x1e; local_14++) {
    if (local_14 !== 9 && local_14 !== 0xf && local_14 !== 0xe && local_14 !== 0x1c && local_14 !== 0x1d && local_14 !== 0x18) {
      let local_1c: ItemRec | null = null;
      if (local_14 < 1 || 4 < local_14) {
        if (local_14 < 5 || 8 < local_14) {
          if (local_14 < 10 || 0xd < local_14) {
            if (local_14 < 0x10 || 0x13 < local_14) {
              if (0x13 < local_14 && local_14 < 0x1c) local_1c = magicItemByName(wd, "Book Astral", h);
            } else local_1c = magicItemByName(wd, "Book Earth", h);
          } else local_1c = magicItemByName(wd, "Book Air", h);
        } else local_1c = magicItemByName(wd, "Book Water", h);
      } else local_1c = magicItemByName(wd, "Book Fire", h);
      if (local_1c !== null) {
        local_1c.f1c = wd.spellDefCol(local_14, 0x15) | 0;
        if (local_1c.f1c < sh.f34 || sh.f38 < local_1c.f1c) {
          itemDelete(wd, local_1c);
          local_1c = null;
        } else {
          const local_18 = spellWallObject(wd);
          local_1c.magic.push(local_18);   // 0x53bf70 AddTail
          local_18.f3c = 0x2a;
          local_18.f40 = (local_14 << 16) >> 16;
          sh.shelf.push(local_1c);
        }
      }
    }
  }
  for (let local_14 = 1; local_14 < 0x1e; local_14++) {
    const local_20 = randOne(wd, 2, 0x525319);
    const local_24 = local_20 === 1 ? magicItemByClass(wd, 0xe, (local_14 + 5) & 0xff, h) : magicItemByClass(wd, 0xe, (local_14 + 0x22) & 0xff, h);
    itemPrice(wd, local_24, h);
    if (local_24.f1c < sh.f34 || sh.f38 < local_24.f1c) itemDelete(wd, local_24);
    else sh.shelf.push(local_24);
  }
}

const POTIONS: [string, number][] = [
  ["Potion Health Regeneration", 0x52612b], ["Potion Medium Healing", 0x5261d2], ["Potion Big Healing", 0x52627a],
  ["Potion Mana Regeneration", 0x526321], ["Potion Medium Mana", 0x5263c9], ["Potion Big Mana", 0x52647f],
];

/** 0x525f67 Shop_Gen (thiscall; quantidade, máximo da pilha, mínimo, máximo, saída): com livros (0x4000000) uma cópia de cada livro e
 *  as seis poções (50..99 cada); depois `count` sorteios da prateleira (sem livros), encantados se 0x20000000 (0x10000000: metade
 *  sem encanto) e com o preço na faixa, juntados (0x5259af); ordenados (0x525844); `out` recebe a lista (0x544680) ou uma mochila
 *  nova os recebe (devolvida). Prateleira vazia → null. `base`: o endereço dos dados do CArray local (só o sinal conta, ver o
 *  cabeçalho). */
export function shopGen(wd: WorldRec, sh: ShopRec, p1: number, p2: number, p3: number, p4: number, out: ItemRec[] | null,
  h: ItemHooks = {}, base = 0x10000): PackRec | null {
  const local_34: ItemRec[] = [];
  let local_20 = 0;
  if (sh.shelf.length === 0) return null;
  if ((sh.f54 & 0x4000000) !== 0) {
    for (let local_1c = 0; local_1c < sh.shelf.length; local_1c++) {
      if ((sh.shelf[local_1c]!.f44 & 0xff) === 5) {
        sh.shelf[local_1c]!.f42 = 2;
        local_34.push(itemSplitOne(wd, sh.shelf[local_1c]!));
      }
    }
    for (const [name, site] of POTIONS) {
      const local_18 = magicItemByName(wd, name, h);
      local_18.f42 = ((randOne(wd, 0x32, site) + 0x32) << 16) >> 16;
      local_34.push(local_18);
    }
  }
  // 1000 < p1: MessageBox "Amount > 1000" (stub: cliente)
  let local_1c = 0;
  while (local_1c < p1 && local_20 <= Math.imul(p1, 10)) {
    let local_3c = 0, local_38 = 0;
    do {
      local_3c++;
      local_38 = randInclusive(wd, sh.shelf.length - 1, 0x526512);   // 0x544660 GetUpperBound
      if ((sh.shelf[local_38]!.f44 & 0xff) !== 5) break;
    } while (local_3c < 1000);
    if (999 < local_3c) break;
    sh.shelf[local_38]!.f42 = 2;
    let local_18: ItemRec | null = itemSplitOne(wd, sh.shelf[local_38]!);
    let add = false;
    if ((sh.f54 & 0x20000000) === 0) add = true;
    else {
      let local_40 = 0;
      if ((sh.f54 & 0x20000000) === 0 || (sh.f54 & 0x10000000) === 0) {
        if ((sh.f54 & 0x20000000) !== 0) local_40 = shopEnchantShelves(wd, sh, local_18, h);
      } else {
        const iVar1 = randInclusive(wd, 100, 0x5265d8);
        if (iVar1 < 0x33) local_40 = 1;
        else local_40 = shopEnchantShelves(wd, sh, local_18, h);
      }
      if (local_40 !== 0 && p3 <= local_18.f1c && local_18.f1c <= p4) add = true;
      else {
        local_1c--;
        local_20++;
        itemDelete(wd, local_18);
        local_18 = null;
      }
    }
    if (add && local_18 !== null) {
      if (itemStackable(local_18) === 0) local_18.f42 = 1;
      else local_18.f42 = ((randInclusive(wd, p2, 0x5266b7) + 1) << 16) >> 16;
      fn_0x5259af(wd, local_34, local_18);
    }
    local_1c++;
  }
  fn_0x525844(wd, local_34, base);
  if (out === null) {
    const local_14 = packNew(wd);
    for (let i = 0; i < local_34.length; i++) packAddItem(wd, local_14, local_34[i]!);
    return local_14;
  }
  out.length = 0;
  for (const it of local_34) out.push(it);
  return null;
}

/** 0x5259af (cdecl; lista, item): o item empilhável igual a um da lista (0x52350b) soma o contador +0x42 nele e é destruído; senão
 *  entra no fim. */
export function fn_0x5259af(wd: WorldRec, arr: ItemRec[], it: ItemRec): void {
  let local_8 = 0;
  for (;;) {
    if (arr.length <= local_8) break;
    if (itemStackable(it) !== 0 && fn_0x52350b_(arr[local_8]!, it) !== 0) {
      arr[local_8]!.f42 = ((arr[local_8]!.f42 + it.f42) << 16) >> 16;
      itemDelete(wd, it);
      return;   // LAB_00525a62 com local_8 < contagem: não acrescenta
    }
    local_8++;
  }
  if (local_8 === arr.length) arr.push(it);
}
const fn_0x52350b_ = (a: ItemRec, b: ItemRec): number => fn_0x52350b(a, b, itemStackable);

// ------------------------------------------------------------------------------------------------- a ordenação

/** As duas palavras da pilha que o comparador lê sem inicializar (ver o cabeçalho): `q1c` = Q−0x1c (o [ebp−0xc] do comparador chamado
 *  pelo qsort), `q40` = Q−0x40 (o do chamado pelo shortsort). Valores de ponteiro (positivos como int) guardados como o endereço. */
export interface QsortStack { q1c: number; q40: number; }

/** 0x525844 (cdecl; CArray): qsort 0x583a80 dos ponteiros (largura 4) com Shop_ServerSortOrder 0x52571c. */
export function fn_0x525844(wd: WorldRec, arr: ItemRec[], base: number, st: QsortStack = wd.qsortStackFeed?.() ?? wd.qsortStack): void {
  crtQsort(wd, arr, base, st);
}

/** 0x52571c Shop_ServerSortOrder (cdecl; &a, &b): arma/armadura/escudo (1, 2, 7) com o bit 0 da coluna 0xf primeiro... na ordem
 *  decrescente do bit, depois +0xc e +0x1c crescentes. `nivel` = de onde é chamado (0 qsort, 1 shortsort): a palavra [ebp−0xc] e o
 *  que o 0x41e7e0 → 0x421310 escreve na pilha (no nível do qsort, o push ecx = CArray das colunas em Q−0x40). */
export function shopServerSortOrder(wd: WorldRec, iVar1: ItemRec, iVar2: ItemRec, st: QsortStack, nivel: 0 | 1): number {
  const t1 = iVar1.f44 & 0xff, t2 = iVar2.f44 & 0xff;
  let local_14: number, local_10: number;
  if (t1 === 2 || t1 === 1 || t1 === 7) {
    if (nivel === 0) st.q40 = (iVar1.f3c + 8) >>> 0;
    local_14 = recCol(wd, iVar1.f3c, 0xf) & 1;
  } else local_14 = 0;
  if (t2 === 2 || t2 === 1 || t2 === 7) {
    if (nivel === 0) st.q40 = (iVar2.f3c + 8) >>> 0;
    local_10 = recCol(wd, iVar2.f3c, 0xf) & 1;
    if (nivel === 0) st.q1c = local_10; else st.q40 = local_10;
  } else {
    local_14 = 0;   // o original zera local_14, não local_10: local_10 é o que estava na pilha
    local_10 = nivel === 0 ? st.q1c : st.q40;
  }
  if ((local_14 | 0) < (local_10 | 0)) return 1;
  if ((local_10 | 0) < (local_14 | 0)) return -1;
  if ((iVar2.f0c & 0xffff) < (iVar1.f0c & 0xffff)) return 1;
  if ((iVar1.f0c & 0xffff) < (iVar2.f0c & 0xffff)) return -1;
  if ((iVar2.f1c | 0) < (iVar1.f1c | 0)) return 1;
  if ((iVar1.f1c | 0) < (iVar2.f1c | 0)) return -1;
  return 0;
}

/** 0x583a80 qsort do CRT (VC6) sobre os índices (a largura 4 só conta nos ponteiros da pilha: `base` + 4i): partição pelo meio
 *  (swap 0x583c90 com o primeiro), pilha explícita de 30, shortsort 0x583c30 até 8 elementos. */
export function crtQsort(wd: WorldRec, arr: ItemRec[], base: number, st: QsortStack): void {
  const num = arr.length;
  if (num < 2) return;
  const swap = (a: number, b: number) => { if (a !== b) { const t = arr[a]!; arr[a] = arr[b]!; arr[b] = t; } };
  const compQ = (a: number, b: number) => shopServerSortOrder(wd, arr[a]!, arr[b]!, st, 0);
  const lostk: number[] = [], histk: number[] = [];
  let stkptr = 0;
  let lo = 0, hi = num - 1;
  for (;;) {
    const size = hi - lo + 1;
    if (size <= 8) {
      fn_0x583c30(wd, arr, lo, hi, base, st, swap);
    } else {
      const mid = lo + (size >>> 1);
      swap(mid, lo);
      let loguy = lo, higuy = hi + 1;
      for (;;) {
        do { loguy++; } while (loguy <= hi && compQ(loguy, lo) <= 0);
        do { higuy--; } while (higuy > lo && compQ(higuy, lo) >= 0);
        if (higuy < loguy) break;
        swap(loguy, higuy);
      }
      swap(lo, higuy);
      // bytes: higuy − 1 − lo ≥ hi − loguy (com sinal) ⇔ em índices higuy − lo > hi − loguy
      if (higuy - lo > hi - loguy) {
        if (lo + 1 < higuy) { lostk[stkptr] = lo; histk[stkptr] = higuy - 1; stkptr++; }
        if (loguy < hi) { lo = loguy; continue; }
      } else {
        if (loguy < hi) { lostk[stkptr] = loguy; histk[stkptr] = hi; stkptr++; }
        if (lo + 1 < higuy) { hi = higuy - 1; continue; }
      }
    }
    stkptr--;
    if (stkptr >= 0) { lo = lostk[stkptr]!; hi = histk[stkptr]!; continue; }
    return;
  }
}

/** 0x583c30 shortsort do CRT: seleção do máximo para o fim. O push edi do prólogo grava em Q−0x1c o edi do qsort (= lo). */
function fn_0x583c30(wd: WorldRec, arr: ItemRec[], lo: number, hi: number, base: number, st: QsortStack, swap: (a: number, b: number) => void): void {
  st.q1c = (base + 4 * lo) >>> 0;
  while (hi > lo) {
    let max = lo;
    for (let p = lo + 1; p <= hi; p++) if (shopServerSortOrder(wd, arr[p]!, arr[max]!, st, 1) > 0) max = p;
    swap(max, hi);
    hi--;
  }
}

// ------------------------------------------------------------------------------------------------- encantamento

/** 0x526b5d Shop_EnchantShelves (thiscall; item): a arma comum (bit 0 da coluna 0xf = 0, tipo 2) ganha o "castSpell" (0x52714f) com
 *  o preço min(2 × máximo − preço, 100 × preço); os outros, um efeito sorteado (0x526ec4) e, se não é 0x29, mais um com 50 % e outro
 *  com 25 % pela capacidade mágica que sobra; a capacidade +0x48 perde o custo dos efeitos (0x527273). 0 = nada entrou. */
export function shopEnchantShelves(wd: WorldRec, sh: ShopRec, it: ItemRec, h: ItemHooks = {}): number {
  recCol(wd, it.f3c, 5);   // lida e sem uso
  const uVar2 = (recCol(wd, it.f3c, 0xf) & 1) !== 0 ? 1 : 0;
  const uVar11 = it.f44 & 0xff;
  const uVar5 = fn_0x53bff0(it) & 0xff;
  if (uVar2 === 0 && (it.f44 & 0xff) === 2) {
    const a = (Math.imul(sh.f38, 2) - it.f1c) | 0, b = Math.imul(it.f1c, 100);
    const local_3c = a < b ? a : b;
    const piVar6 = fn_0x52714f(wd, 0, (it.f48 << 16) >> 16, local_3c, 100);
    if (piVar6 === null) return 0;
    fn_0x52397e(wd, it, piVar6);
    itemPrice(wd, it, h);
    return 1;
  }
  let piVar6 = fn_0x526ec4(wd, uVar2, uVar11, uVar5, (it.f48 << 16) >> 16, (Math.imul(sh.f38, 2) - it.f1c) | 0, it.f1c, 100);
  if (piVar6 === null) return 0;
  fn_0x52397e(wd, it, piVar6);
  itemPrice(wd, it, h);
  if ((piVar6.f3c & 0xff) === 0x29) return 1;   // o efeito pode já ter sido destruído (0x52397e): o byte +0x3c ainda está lá
  for (const [lim, site] of [[0x32, 0x526d37], [0x19, 0x526e04]] as const) {
    const iVar10 = sh.f38, iVar1 = it.f1c, iVar3 = it.f48;
    const iVar8 = fn_0x527273(wd, it);
    const iVar9 = randInclusive(wd, 100, site);
    if (iVar9 < lim) {
      piVar6 = fn_0x526ec4(wd, uVar2, uVar11, uVar5, (((iVar3 << 16) >> 16) - iVar8) | 0, (Math.imul(iVar10, 2) - iVar1) | 0, it.f1c, 100);
      if (piVar6 === null) return 1;
      if ((piVar6.f3c & 0xff) === 0x29) { deletePayload(wd, piVar6.addr); return 1; }
      fn_0x52397e(wd, it, piVar6);
      itemPrice(wd, it, h);
    }
  }
  const iVar10 = fn_0x527273(wd, it);
  it.f48 = ((((it.f48 << 16) >> 16) - iVar10) << 16) >> 16;
  return 1;
}

/** as magias do "castSpell" 0x29: 0x5d0800 (arma comum, 7) e 0x5d07f8 (2) */
const CAST_COMMON = [1, 10, 11, 18, 26, 5, 16], CAST_MAGIC = [18, 26];

/** 0x526ec4 (cdecl; mágico, tipo, slot, capacidade, preço, preço do item, tentativas): um efeito sorteado pela coluna (slot − 1 +
 *  (1 − mágico) × 12 + 4) dos parâmetros (faixas acumuladas, nome não vazio), até achar; arma comum (0, 2) → 0x29 com a magia sorteada;
 *  o valor pelo preço (0x51f7d3) e o sorteio dele (vtable+0x54). Sem achar em `p7` tentativas, ou valor −1 → null. */
export function fn_0x526ec4(wd: WorldRec, p1: number, p2: number, p3: number, p4: number, p5: number, p6: number, p7: number): SpellPayloadRec | null {
  if (p5 < 1 || p4 < 1) return null;
  const iVar5 = (p3 - 1 + Math.imul(1 - p1, 0xc)) | 0;
  const local_4c = spellWallObject(wd);
  let local_2c = 0, local_28 = -1, local_20 = 0;
  let skip = false;
  do {
    if (p7 <= local_2c) { skip = true; break; }
    local_28 = -1;
    local_2c++;
    const iVar2 = tblCount(wd, TBL_PARAMS) - 1;   // 0x544700
    const iVar3 = randOne(wd, recCol(wd, paramRec(wd, iVar2), iVar5 + 4), 0x526fa9);
    for (let local_24 = 1; local_24 <= iVar2; local_24++) {
      if (recStrLen(wd, paramRec(wd, local_24) + 4) !== 0) {
        const iVar6 = recCol(wd, paramRec(wd, local_24 - 1), iVar5 + 4);
        if (iVar6 < iVar3 && iVar3 <= recCol(wd, paramRec(wd, local_24), iVar5 + 4)) { local_28 = local_24; break; }
      }
    }
  } while (local_28 === -1);
  if (!skip) {
    if (p1 === 0 && p2 === 2) local_28 = 0x29;
    local_4c.f3c = local_28 & 0xff;
    if (local_28 === 0x29) {
      if (p1 === 0) local_4c.f40 = CAST_COMMON[randInclusive(wd, 6, 0x52708b)]!;
      else local_4c.f40 = CAST_MAGIC[randInclusive(wd, 1, 0x5270a6)]!;
    }
    if ((local_4c.f3c & 0xff) === 0x29) p5 = p1 === 0 ? Math.imul(p6, 100) : Math.imul(p6, 10);
    local_20 = fn_0x51f7d3(wd, local_4c, p5, p4);
  }
  if (local_2c === p7 || local_20 === -1) {
    deletePayload(wd, local_4c.addr);
    return null;
  }
  fn_0x51f6af(wd, local_4c, local_20);
  return local_4c;
}

/** 0x52714f (cdecl; mágico, capacidade, preço, tentativas): o "castSpell" 0x29 com a magia sorteada até o valor (0x51f7d3) não ser
 *  negativo; achado só na última tentativa também é destruído (local_1c < p4 falha). */
export function fn_0x52714f(wd: WorldRec, p1: number, p2: number, p3: number, p4: number): SpellPayloadRec | null {
  const local_30 = spellWallObject(wd);
  local_30.f3c = 0x29;
  let local_1c = 0, local_18 = 0;
  do {
    if (p4 <= local_1c) break;
    local_1c++;
    if (p1 === 0) local_30.f40 = CAST_COMMON[randInclusive(wd, 6, 0x5271d4)]!;
    else local_30.f40 = CAST_MAGIC[randInclusive(wd, 1, 0x5271ef)]!;
    local_18 = fn_0x51f7d3(wd, local_30, p3, p2);
  } while (local_18 < 0);
  if (local_1c < p4) {
    fn_0x51f6af(wd, local_30, local_18);
    return local_30;
  }
  deletePayload(wd, local_30.addr);
  return null;
}

/** 0x51f7d3 (thiscall; efeito; preço, capacidade): o valor máximo do efeito: capacidade / custo (coluna 0) e, no 0x29, ftol((1,2^x −
 *  1) × 30) com x = log2(preço / (definição[0x14] × 10)) (−1 se x ≤ 0), teto 100, negativo → −1; nos outros, ftol(log_1,5(preço /
 *  (capacidade × 50) − 1) × 70 / custo), abaixo da coluna 1 → −1, teto coluna 2. */
export function fn_0x51f7d3(wd: WorldRec, e: SpellPayloadRec, p1: number, p2: number): number {
  const prm = paramRec(wd, e.f3c & 0xff);
  let local_4c = Math.trunc(p2 / recCol(wd, prm, 0));
  if ((e.f3c & 0xff) === 0x29) {
    const c = wd.spellDefCol((e.f40 << 16) >> 16, 0x14);
    const dVar1 = Math.log(p1 / (c * 10.0)) / Math.log(2.0);
    let local_8: number;
    if (0.0 < dVar1) local_8 = crtFtol((Math.pow(1.2, dVar1) - 1.0) * 30.0);
    else local_8 = -1;
    let local_38 = local_4c;
    if (local_8 < local_4c) local_38 = local_8;
    let local_c = local_38;
    if (100 < local_38) local_c = 100;
    local_4c = local_c;
    if (local_c < 0) local_4c = -1;
  } else {
    const x = Math.log(p1 / (p2 * 50.0) - 1.0) / Math.log(1.5);
    const lVar4 = crtFtol((x * 70.0) / recCol(wd, prm, 0));
    if (lVar4 < local_4c) local_4c = lVar4;
    if (local_4c < recCol(wd, prm, 1)) local_4c = -1;
    else if (recCol(wd, prm, 2) < local_4c) local_4c = recCol(wd, prm, 2);
  }
  return local_4c;
}

/** 0x51f6af (vtable+0x54 do efeito; valor): Rand_One(valor) primeiro; 0x29 → +0x42 (teto 100); dano 0x2c..0x30 → +0x40 e +0x41
 *  sorteados de novo (valor ≤ 0xff, e a metade); os outros → i32 +0x40 = o sorteio, no mínimo a coluna 1. */
export function fn_0x51f6af(wd: WorldRec, e: SpellPayloadRec, p1: number): void {
  const iVar1 = randOne(wd, p1, 0x51f6c1);
  const k = e.f3c & 0xff;
  if (k === 0x29) {
    e.f42 = (iVar1 << 16) >> 16;
    if (100 < e.f42) e.f42 = 100;
  } else if (k === 0x2c || k === 0x2d || k === 0x2e || k === 0x2f || k === 0x30) {
    if (0xff < p1) p1 = 0xff;
    const lo = randOne(wd, p1, 0x51f753) & 0xff;
    e.f40 = (((e.f40 & 0xff00) | lo) << 16) >> 16;
    const hi = randOne(wd, Math.trunc(p1 / 2), 0x51f76a) & 0xff;
    e.f40 = (((e.f40 & 0xff) | (hi << 8)) << 16) >> 16;
  } else {
    const c1 = recCol(wd, paramRec(wd, k), 1);
    if (iVar1 < c1) setI40(e, c1);
    else setI40(e, iVar1);
  }
}

/** 0x52397e (thiscall; item, efeito): o efeito cujo "quem usa" (coluna 3) não é 3 só entra se todos os do item têm um bit em comum
 *  com ele (senão é destruído); um do mesmo tipo recebe o valor (i32 +0x40) e o novo é destruído; senão entra no fim da lista. */
export function fn_0x52397e(wd: WorldRec, it: ItemRec, e: SpellPayloadRec): void {
  const local_c = recCol(wd, paramRec(wd, e.f3c & 0xff), 3);
  if (local_c !== 3) {
    for (const x of it.magic) {
      if ((local_c & recCol(wd, paramRec(wd, x.f3c & 0xff), 3)) === 0) { deletePayload(wd, e.addr); return; }
    }
  }
  for (const x of it.magic) {
    if ((x.f3c & 0xff) === (e.f3c & 0xff)) {
      setI40(x, getI40(e));
      deletePayload(wd, e.addr);
      return;
    }
  }
  it.magic.push(e);   // 0x53bf70 AddTail
}

/** 0x527273 (cdecl; item): Σ 0x51e318 dos efeitos. */
export function fn_0x527273(wd: WorldRec, it: ItemRec): number {
  let local_14 = 0;
  for (const e of it.magic) local_14 = (local_14 + fn_0x51e318(wd, e)) | 0;
  return local_14;
}

// ------------------------------------------------------------------------------------------------- o objeto da loja (CShop)

/** A prateleira do objeto da loja (0x1c B; 0x521467: vtable 0x5d1328, +4 = −1): +4 o número da prateleira (1..4, 0x522289), +8 o
 *  CArray<item*> (a saída do Shop_Gen). */
export class CShopShelfRec {
  f04 = -1;                 // +4 i32 número da prateleira (copiado para o item +0x4d)
  items: ItemRec[] = [];    // +8 CArray<item*>
}

/** O objeto da loja (0x98 B, vtable 0x5d1358; 0x522289): a loja estática do jogo de um jogador ([0x68ff30+0x6c], 0x520d21) e a de
 *  cada estrutura de loja (0x520ee6). As sessões dos clientes (+0x7c: 0x52195e, 0xa0 B, uma por cliente dentro; 0x5224e7) estão em
 *  exe/shopsession.ts (pacotes 0x22/0x32..0x36). */
export class CShopRec {
  addr = 0;
  f04 = 0;                  // +0x04 i32 clientes dentro (0x5224e7 ++; Shop_Generate só com 0)
  f08 = 0;                  // +0x08 i32 marca de reposição (0x522cca a cada 180 s; 0x522d70)
  /** +0x0c 4 prateleiras de 0x1c B (+0x10/+0x2c/+0x48/+0x64 = 1..4) */
  shelves: CShopShelfRec[] = [new CShopShelfRec(), new CShopShelfRec(), new CShopShelfRec(), new CShopShelfRec()];
  sessions: (CShopSessionRec | null)[] = [];  // +0x7c CArray das sessões (exe/shopsession.ts)
  f90 = 1000;               // +0x90 i32 (o +0xc0 do dono, 0x543e40)
  owner: CellStructRec | null = null;   // +0x94 a estrutura dona (0x543e40)
}

/** 0x522289 (thiscall; dono): as 4 prateleiras (0x521467), o CArray +0x7c vazio, +4 = +8 = 0, +0x90 = 1000, depois +0x94 = dono e
 *  +0x90 = dono+0xc0 (0x543e40 → 0x543690); prateleiras numeradas 1..4. `owner` null = a loja estática do jogo de um jogador (0x68ff30,
 *  construída por 0x520d21 com +0xc0 = 10000000; o objeto estático não é espelhado [est]). */
export function fn_0x522289(owner: CellStructRec | null): CShopRec {
  const cs = new CShopRec();
  cs.f04 = 0; cs.f08 = 0;
  cs.sessions = [];   // 0x5439f0
  cs.f90 = 1000;
  cs.owner = owner;   // 0x543e40
  cs.f90 = owner === null ? 10000000 : owner.shop![(0xc0 - 0x70) / 4]! | 0;   // 0x543e70: dono+0xc0
  cs.shelves[0]!.f04 = 1; cs.shelves[1]!.f04 = 2; cs.shelves[2]!.f04 = 3; cs.shelves[3]!.f04 = 4;
  return cs;
}

/** 0x5218c0 (fastcall; prateleira): cada item do CArray +8 destruído (vtable+4), a posição zerada e o CArray esvaziado (0x543710). */
export function fn_0x5218c0(wd: WorldRec, sh: CShopShelfRec): void {
  for (let local_8 = 0; local_8 < sh.items.length; local_8++) {
    const it = sh.items[local_8];
    if (it) itemDelete(wd, it);
  }
  sh.items = [];
}

/** 0x52272e Shop_ClearShelves (fastcall): as 4 prateleiras (0x5218c0). */
export function shopClearShelves(wd: WorldRec, cs: CShopRec): void {
  for (let local_8 = 0; local_8 < 4; local_8++) fn_0x5218c0(wd, cs.shelves[local_8]!);
}

/** Quem dá a configuração das prateleiras no jogo de um jogador: o DLL do cenário (ordinal 15, `GetShopAssortment`, ponteiro
 *  [0x627474]) — 4 × {mínimo, máximo, quantidade, pilha, máscara} da cidade corrente. */
export interface CShopHooks extends ItemHooks {
  /** stub: DLL (Scenario.dll ord 15): os 20 dwords da configuração */
  shopAssortment?(): readonly number[];
}

/** 0x522767 Shop_Generate (fastcall): só sem clientes (+4 < 1): a loja da pilha (0x52469e), as prateleiras esvaziadas (0x52272e), a
 *  configuração (jogo de um jogador, [0x6044c4]+0x74 = 0: o DLL; senão a do dono +0x70..), por prateleira Shop_Init + Shop_Gen(quantidade,
 *  pilha, mínimo, máximo, CArray da prateleira) e o número da prateleira no +0x4d de cada item; o destrutor da loja (0x524768). 1 se
 *  gerou. */
export function shopGenerate(wd: WorldRec, cs: CShopRec, h: CShopHooks = {}): number {
  if (cs.f04 < 1) {
    const local_70 = shopNew();
    shopClearShelves(wd, cs);
    let local_14: readonly number[];
    if ((EXE_GLOBALS.f74 | 0) === 0) {
      if (!h.shopAssortment) throw new Error("0x522767: sem a configuração do DLL (GetShopAssortment)");
      local_14 = h.shopAssortment();
    } else local_14 = Array.from(cs.owner!.shop!.subarray(0, 20));   // dono+0x70
    for (let local_18 = 0; local_18 < 4; local_18++) {
      const piVar2 = local_14.slice(local_18 * 5, local_18 * 5 + 5);
      shopInit(wd, local_70, piVar2, h);
      shopGen(wd, local_70, piVar2[2]! | 0, piVar2[3]! | 0, piVar2[0]! | 0, piVar2[1]! | 0, cs.shelves[local_18]!.items, h);
      for (let local_7c = 0; local_7c < cs.shelves[local_18]!.items.length; local_7c++) {
        cs.shelves[local_18]!.items[local_7c]!.f4d = cs.shelves[local_18]!.f04 & 0xff;
      }
    }
    shopDelete(wd, local_70);
    return 1;
  }
  return 0;
}

/** 0x522d70 (fastcall): com a marca +8 ≥ 1 e ninguém dentro, Shop_Generate e a marca zerada (1); senão 0. */
export function fn_0x522d70(wd: WorldRec, cs: CShopRec, h: CShopHooks = {}): number {
  if (cs.f08 < 1 || cs.f04 !== 0) return 0;
  shopGenerate(wd, cs, h);
  cs.f08 = 0;
  return 1;
}

/** 0x522cca Shop_MultiplayerRegen (fastcall): só no multijogador ([0x6044c4]+0x74 ≠ 0): a cada 180 s ([0x6044c4]+0 % 0xb4) a marca +8
 *  sobe e 0x522d70; depois cada sessão cujo jogador saiu (+0x43 = 0) é posta para fora (0x5210c9: não portada; a lista é sempre vazia). */
export function shopMultiplayerRegen(wd: WorldRec, cs: CShopRec, h: CShopHooks = {}): void {
  if ((EXE_GLOBALS.f74 | 0) !== 0) {
    if (((EXE_GLOBALS.w6044c4 | 0) % 0xb4) === 0) {
      cs.f08 = (cs.f08 + 1) | 0;
      fn_0x522d70(wd, cs, h);
    }
    for (let local_8 = 0; local_8 < cs.sessions.length; local_8++) throw new NotPorted("0x5210c9");
  }
}

/** 0x52106d (fastcall; a estrutura da loja, vtable+0x14): Shop_MultiplayerRegen do objeto +0x6c. */
export function fn_0x52106d(wd: WorldRec, s: CellStructRec, h: CShopHooks = {}): void {
  shopMultiplayerRegen(wd, s.cshop!, h);
}

/** 0x521083 Shop_RegenerateMsg3f (fastcall; a estrutura da loja): Shop_Generate do objeto +0x6c — a mensagem 0x3f do jogo de um
 *  jogador (0x4f674e: só com [servidor]+0x74 = 0) na loja estática 0x68ff30, enviada na chegada à cidade (0x487ef0) e no início/carga
 *  (0x48dc63). */
export function shopRegenerateMsg3f(wd: WorldRec, cs: CShopRec, h: CShopHooks = {}): number {
  return shopGenerate(wd, cs, h);
}
