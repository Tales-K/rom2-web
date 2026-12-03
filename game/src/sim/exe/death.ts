/**
 * Porta literal do servidor do allods2.exe: a morte consumada e o corpo (etapa 8a, lote 3; notes/maquina-de-acao.md).
 * Portadas: 0x510a70 Unit_Die (chamada pela máquina 0x50f12c quando a vida fica < −9 depois da queda, e por World_SecondTick):
 * invocada (+0x148) → vida −10000; tarefa e ação 0x10; sai das células (0x553891) e volta ao centro (0x5551d6); itens +0x78/+0x74 para a
 * mochila (vtable+0x48, exe/equip.ts; exec 0); vtable +0x4c (humanos: 0x512697, exe/equip.ts, ou o gancho `onDieHuman`); modelo com "NPC" no nome ou +0x1a0 → mochila nova vazia (gancho); monstro (modelo ≥ 0x40)
 * sem +0x1a0 → ouro (rand(100) < modelo[0x26] → modelo[0x27] + rand(modelo[0x28])) e item (rand(100) < modelo[0x29] → loja de
 * [0x2a]..[0x2b] com máscara [0x2c] (exe/shop.ts; o gancho `lootItem` é o motor antigo), 1 sorteado); mochila com itens ou ouro → saco (0x5109f5 Unit_DeathLoot: gancho) e mochila
 * nova; efeitos da lista +0x20 expiram (gancho); herói do dono (+0x38) → mortes +0xa54, evento, perfil (0x4e9e97: arquivo, stub), vida
 * −50; jogo não local com dono humano e modelo 0x21..0x3f → dono+0x40 (stub de envio); 0x5110b8 Corpse_Decay.
 * 0x5110b8 Corpse_Decay (também 1×/s em World_SecondTick para cada corpo): com vida > −10001, no segundo par ([[0x6044c4]+0]) vida −1
 * (modelos 0x21..0x24 só até −60); estado +0x13c por limiar (2 < −10, 3 < −20, 4 < −40, 5 < −600: vida −10001, id +4 liberado (0x4f8d3d
 * = stub: os ids são do motor) para +0x4a < 2); mudança de estado → Server_Event 1 (stub).
 * Os sorteios saem nos sítios 0x510cbc, 0x510cf3, 0x510d19 e 0x510ddf (o item da loja) pelo `Rng` do mundo.
 */
import { unitRemoveFromCells } from "./walk_action";
import { mapObjCenterFraction } from "./walk";
import { randInclusive } from "./rand";
import { vt4c } from "./vtables";
import { unitEffectsOnDie } from "./effects";
import type { CombatHooks } from "./combat";
import { EXE_GLOBALS, type ItemRec, type UnitRec, type WorldRec } from "./types";
import { fn_0x4f8d3d } from "./ids";
import { fn_0x512697, unitVt48 } from "./equip";
import { packAddItem, packDelete, packNew, unitDeathLoot, type SackHooks } from "./sack";
import { shopDelete, shopGen, shopInit, shopNew } from "./shop";

/** Ganchos da morte para o que vive no motor antigo (mochila, saque, loja, efeitos) e para a apresentação. Sem gancho → a porta. */
export interface DieHooks extends SackHooks {
  /** 0x493480 + 0x5299b3: a mochila é destruída e nasce vazia (NPC ou +0x1a0 — tudo o que carregava some). */
  packDrop?(u: UnitRec): void;
  /** 0x5254e7/0x525f67 Shop_Init/Shop_Gen + 0x510ddf: 1 item sorteado da loja de [min, max] com a máscara vai para a mochila (+0x42 = 1). */
  lootItem?(u: UnitRec, min: number, max: number, mask: number): void;
  /** 0x53de20: quantos itens há na mochila +0x7c. */
  packCount?(u: UnitRec): number;
  /** 0x5109f5 Unit_DeathLoot → 0x52acf6 Sack_Create: a mochila e o ouro viram um saco na célula; a mochila nasce vazia (0x5299b3). */
  sackDrop?(u: UnitRec, gold: number, heroOwner: number): void;
  /** laço dos efeitos +0x20 na morte: os com flags 0x5d07e0/0x5d07e4 (0x51cc53) expiram (+0x42 = 1, vtable+0x38, 0x542540 → tira). */
  effectsOnDie?(u: UnitRec): void;
  /** vtable +0x4c dos humanos (0x512697, exec 0): o equipamento vai para a mochila; sem gancho, a porta (exe/equip.ts). */
  onDieHuman?(u: UnitRec): void;
  /** Server_Event 0x2400000 (herói do dono morreu) e 0x4e9e97 (perfil em arquivo): stub de cliente com gancho para a apresentação. */
  heroDied?(u: UnitRec): void;
  /** depois de tudo (não é do exe): apresentação da morte consumada (evento, abates, corpo). */
  died?(u: UnitRec): void;
}

/** 0x5110b8 Corpse_Decay (fastcall). `wd`: o mapa de bits dos ids ([0x6c9628], global do exe; os pares só a passam quando têm o mundo). */
export function corpseDecay(u: UnitRec, _h: DieHooks = {}, wd?: WorldRec): void {
  if (-0x2711 < ((u.f94 << 16) >> 16)) {
    const iVar1 = u.f13c & 0xff;   // param_1[0x4f]: só o byte baixo é comparado
    const sec = EXE_GLOBALS.w6044c4 | 0;
    const uVar2 = sec >> 31;
    if ((((((sec ^ uVar2) - uVar2) | 0) & 1) ^ uVar2) === uVar2) {
      if ((u.f0e & 0xffff) < 0x21 || 0x24 < (u.f0e & 0xffff)) u.f94 = ((((u.f94 << 16) >> 16) - 1) << 16) >> 16;
      else if (-0x3d < ((u.f94 << 16) >> 16)) u.f94 = ((((u.f94 << 16) >> 16) - 1) << 16) >> 16;
    }
    if (((u.f94 << 16) >> 16) < -10) u.f13c = 2;
    if (((u.f94 << 16) >> 16) < -0x14) u.f13c = 3;
    if (((u.f94 << 16) >> 16) < -0x28) u.f13c = 4;
    if (((u.f94 << 16) >> 16) < -600) {
      u.f13c = 5;
      u.f94 = (0xd8ef << 16) >> 16;
      if (iVar1 !== (u.f13c & 0xff)) { /* stub: cliente (Server_Event 1: estado do corpo) */ }
      if ((u.f04 >>> 0) !== 0 && (u.kind & 0xff) < 2) {
        if (wd) fn_0x4f8d3d(wd, u.f04 & 0xffff);   // libera o id (u16 +4) no mapa de bits [0x6c9628]
        u.f04 = 0;
      }
    } else if (iVar1 !== (u.f13c & 0xff)) { /* stub: cliente (Server_Event 1) */ }
  }
}

/** 0x510a70 Unit_Die (fastcall). */
export function unitDie(wd: WorldRec, u: UnitRec, h: DieHooks = {}): void {
  if ((u.f148 >>> 0) !== 0) {
    u.f94 = (0xd8f0 << 16) >> 16;
    u.f148 = 0;
  }
  u.act = 0x10;
  u.task = 0x10;
  unitRemoveFromCells(wd.map, u);
  mapObjCenterFraction(u.mapObj);
  // vtable +0x48 (0x51266e/0x5108c6: o item sai da unidade pela vtable+0x3c dele, exe/equip.ts) + Pack_AddItem: o escudo +0x78 e a
  // arma +0x74 com modelo do item [0xf] ≠ 0; exec 0 no corpus (os pares synth_m10_sack: o aliado humano e o herói)
  if (u.f78 !== null) packAddItem(wd, u.f7c!, unitVt48(wd, u, u.f78, h as CombatHooks));
  if (u.f74 !== null && (u.f74.tplF0f | 0) !== 0) packAddItem(wd, u.f7c!, unitVt48(wd, u, u.f74, h as CombatHooks));
  vt4c(u, h.onDieHuman ?? (x => fn_0x512697(wd, x, h as CombatHooks)));
  const local_1c = u.tpl!.name.indexOf("NPC") !== -1 ? 1 : 0;   // CString::Find (0x59e063): −1 = não achou
  if (local_1c !== 0 || (u.f1a0 >>> 0) !== 0) {
    // a mochila destruída com os itens (0x493480) e uma nova (0x5299b3); o gancho é o motor antigo (a mochila do jogo, `u.items`)
    if (h.packDrop) h.packDrop(u);
    else { if (u.f7c !== null) packDelete(wd, u.f7c); u.f7c = packNew(wd); }
  }
  let local_14 = 0;
  if (0x3f < (u.f0e & 0xffff) && (u.f1a0 >>> 0) === 0) {
    const arr = u.tpl!.arr;
    const chance = arr[0x26]! | 0;
    let iVar3 = randInclusive(wd, 100, 0x510cbc);
    if (iVar3 < chance) {
      local_14 = randInclusive(wd, arr[0x28]! | 0, 0x510cf3);
      local_14 = ((arr[0x27]! | 0) + local_14) | 0;
    }
    const ichance = arr[0x29]! | 0;
    iVar3 = randInclusive(wd, 100, 0x510d19);
    if (iVar3 < ichance) {
      if (h.lootItem) h.lootItem(u, arr[0x2a]! | 0, arr[0x2b]! | 0, arr[0x2c]! | 0);
      else {
        // a loja na pilha (0x52469e), Init com {min [0x2a], max [0x2b], 100, 1, máscara [0x2c]} e Gen(100, 1, min, max, saída)
        // (exe/shop.ts); 1 item sorteado da saída (+0x42 = 1) vai para a mochila; o destrutor 0x524768 destrói a prateleira e o do
        // CArray 0x420ce0 só o vetor: os outros itens da saída ficam vivos sem dono (vazamento do exe, mantido em `wd.items`)
        const local_a4 = shopNew();
        const local_4c = arr[0x2a]! | 0, local_48 = arr[0x2b]! | 0;
        shopInit(wd, local_a4, [local_4c, local_48, 100, 1, arr[0x2c]! >>> 0]);
        const local_38: ItemRec[] = [];
        shopGen(wd, local_a4, 100, 1, local_4c, local_48, local_38);
        if (local_38.length !== 0) {
          const piVar2 = local_38[randInclusive(wd, local_38.length - 1, 0x510ddf)]!;
          piVar2.f42 = 1;
          packAddItem(wd, u.f7c!, piVar2);
        }
        shopDelete(wd, local_a4);
      }
    }
  }
  const iVar3 = h.packCount ? h.packCount(u) | 0 : u.f7c !== null ? u.f7c.items.getCount() : 0;   // 0x53de20 (m_nCount)
  if (0 < iVar3 || local_14 !== 0) {
    const local_d0 = (u.owner.f38 >>> 0) === 0 || (u.owner.f38 >>> 0) !== (u.addr >>> 0) ? 0 : 1;
    // Unit_DeathLoot 0x5109f5 com a mochila e a unidade fica com uma nova (0x5299b3); o gancho é o motor antigo (`World.loot`)
    if (h.sackDrop) h.sackDrop(u, local_14, local_d0);
    else { unitDeathLoot(wd, u, u.f7c, local_14, local_d0, h); u.f7c = packNew(wd); }
  }
  unitEffectsOnDie(wd, u, h as CombatHooks);   // laço dos efeitos +0x20 (exe/effects.ts): +0x42 = 1 e um tique em cada
  h.effectsOnDie?.(u);   // não é do exe: os `buffs` do motor antigo
  if ((u.owner.f38 >>> 0) !== 0 && (u.owner.f38 >>> 0) === (u.addr >>> 0)) {
    u.owner.fa54 = (u.owner.fa54 + 1) | 0;
    h.heroDied?.(u);   // stub: cliente (Server_Event 0x2400000) e perfil do herói em arquivo (0x4e9e97)
    u.f94 = (0xffce << 16) >> 16;
  }
  if ((EXE_GLOBALS.f74 | 0) === 0 && (u.owner.f2c | 0) === 0 && 0x20 < (u.f0e & 0xffff) && (u.f0e & 0xffff) < 0x40) {
    u.owner.f40 = ((u.f14c & 0xffff) - 0x13) & 0xff;
    // stub: cliente (0x505347, mensagem 0xb4)
  }
  corpseDecay(u, h, wd);
  h.died?.(u);
}
