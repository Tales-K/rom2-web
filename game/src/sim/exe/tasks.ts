/**
 * Porta literal do servidor do allods2.exe: as tarefas por unidade do pensamento de 1×/s (comando 0 do grupo: 0x5700f3 → 0x56fe34)
 * (etapa 9, lote 3; notes/pensamento.md). Portadas (ordem de chamada):
 *  - 0x56fe34 → 0x5692d5 (dono humano +0x2c == 0 → AI_TaskDispatcher; IA → 0x569308 → AI_TaskDispatcher).
 *  - AI_TaskDispatcher 0x569321 (thiscall; `switch` na classe da tarefa unidade+0x50): antes, o alvo consumado (+0x54 == 0x10) das
 *    classes 3 (IA+0xc) e 8/0x11 (IA+0x10) e a chegada da classe 1 (fim do caminho dinâmico andar+0x90 com andar+0x76 = a célula) → parar
 *    0x56dbc6; 0 → ação +0x54 = 0; 1 → AI_MoveTo(IA+0xa); 3 → AI_Task_Attack(IA+0xc); 0xa → AI_Task_Patrol; 0xb → 0x569cc9 → AI_Task_Guard;
 *    0xc → AI_Task_StandGround; 0xd → AI_CastAtTarget(IA+0x28, IA+0x30); 0xe → AI_TeleportCast(IA+0x3c, IA+0x30); 0x16 → AI_FleeAction;
 *    0x1b → ação 0x1b; qualquer outra → ação 0 e AI_Idle 0 (Stand ground; a 0x17 da tecla L, 0x56d572); 8 0x5696e8; 0x11 0x569857
 *    (seguir) e 0x1a 0x56a909 (catar sacos) pelos pares sintéticos synth_m10_follow; 2 0x56c8da (pegar o saco da célula) pelos de
 *    synth_m10_pickcell; 0xf 0x56af23 (usar a estrutura IA+0x68) pelos de synth_m9x_use; 4 0x569638, 0x18 0x56f492, 0x19 0x56f71a:
 *    exec 0 no corpus, NotPorted.
 *  - 0x569857 (tarefa 0x11, seguir o líder IA+0x10): Chebyshev entre as células > alcance IA+0x70 → perseguir (0x56c960); < 2 → anda
 *    para o ponto fino de Grid_FineCoordCentroid em volta do líder (AI_MoveTo); senão AI_Idle 0.
 *  - 0x56a909 (tarefa 0x1a, a tecla P): 0x559eed(mapa, unidade, 1) — a lista mapa+0xa4510 das células com saco (0x553ad1) que a unidade
 *    alcança (0x55cd50; 0x55a10b), a própria célula primeiro, depois os anéis 1..visão +0xa5 (de cima/baixo, depois dos lados), parando no
 *    1.º achado; vazia → AI_StandGroundAt; senão IA+0xa = a cabeça e IA+8 = 0xc.
 *  - AI_Task_StandGround 0x56a1fb (tarefa 0xc): 0x569fd4 (visão da unidade recomputada (0x553681, Vision_UnitMap); a célula de quem
 *    bateu num membro de IA, IA+0x58, conta como vista por 20 pensamentos (IA+0x5a); candidatos mundo+0xa68 = as unidades de [0x68d2dc]
 *    em células vistas, inimigas (AI_EnemyFilter), de pé (0x567ddf põe as caídas em +0xa88); sem nenhuma de pé, as caídas); o alvo = o
 *    inimigo a menor AI_UnitDistance (voador conta +1 para quem não voa) ≤ alcance (AI_AttackRange), desempate pelo ângulo
 *    (AI_AngleTiebreak ≤ do anterior); sem alvo, o mesmo entre as caídas; com alvo 0x56c840 (dono humano com livro: AI_CastChosenSpell
 *    0x56b059, gancho; senão IA+8 = 6, IA+0xc = alvo, IA+0x14 = alcance), senão AI_IdleAlt; no centro da célula fora de andar+0x80 →
 *    0x55be86(0, 1).
 *  - AI_Task_Guard 0x56a5fc (tarefa 0xb): posto IA+0 (0 → a célula); longe do posto (Chebyshev ≥ visão +0xa5) → AI_MoveTo(posto);
 *    AI_EnemiesAroundPost: o 1.º inimigo nos anéis em volta do posto → AI_Task_Attack; nenhum: no posto → AI_Idle 0, senão AI_MoveTo.
 *  - AI_Task_Patrol 0x569b62 (tarefa 0xa): IA+8 = 0; IA+4 ≠ 0 → posto = a célula e IA+4 = 0; AI_Task_Guard; se ficou sem tarefa
 *    (IA+8 = 0 ou 0xb): IA+4 = 1 e, na célula do ponto IA+2, o ponto seguinte da lista IA+0xb4 (Find 0x57b020, GetNext 0x55f1f0, GetHead
 *    0x55f0d0 no fim); AI_MoveTo(ponto).
 * AI_CastChosenSpell 0x56b059 e AI_Autocast 0x56bc7b estão em think.ts (8b); fica em gancho AI_CasterOffensiveSpell 0x57a769 (exec 0).
 */
import { aiAngleTiebreak, aiEnemyFilter, aiStandGroundAt, fn_0x53a5a0, fn_0x567ddf, fn_0x56dba1, fn_0x56dbc6, fn_0x56dbfb } from "./action";
import { CListPtrIter, CListWord, type ListPos } from "./mfc";
import { bookSpellAt, fn_0x570e83 } from "./orders";
import {
  aiCastAtTarget, aiCastChosenSpell, aiEnemiesAroundPost, aiFleeAction, aiIdle, aiIdleAlt, aiMoveTo, aiTargetCost, aiTaskAttack, aiTeleportCast, gridFineCoordCentroid,
  type ThinkHooks,
} from "./think";
import { MAP_VISION_OFF, VIS_SEEN_OFF, type MapRec, type UnitRec, type UnitTypeRec, type WorldRec } from "./types";
import { fn_0x553681, visionUnitMap } from "./vision";
import { gridUnitsInRings } from "./walk_action";
import type { CListPtr } from "./mfc";
import { fn_0x55f330, gridChebyshevDist, mapObjCellOf, mapObjSubCellCenter } from "./walk";
import { aiUnitDistance, fn_0x52b22a, fn_0x5568e4, NotPorted } from "./walk_action";
import { aiAttackRange, fn_0x553ad1, fn_0x55be86, fn_0x55cd50, unitGetBookSpell } from "./wave";
import { mapObjCellX, mapObjCellY } from "./path";

const i16 = (v: number): number => (v << 16) >> 16;
const i8 = (v: number): number => (v << 24) >> 24;

/** 0x56fe34 (thiscall; mundo, unidade; comando 0 do grupo): → 0x5692d5. Antes, o gancho `legacyThink` (não é do exe): a unidade num
 *  modo cujo tratador tem exec 0 no corpus (follow/still) pensa no motor antigo e não entra no despachante. */
export function fn_0x56fe34(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  if (h.legacyThink?.(wd, param_1)) return;
  fn_0x5692d5(wd, param_1, h);
}

/** 0x5692d5 (thiscall): dono humano ([+0x14]+0x2c == 0) → AI_TaskDispatcher; jogador de IA → 0x569308. */
export function fn_0x5692d5(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  if ((param_1.owner.f2c >>> 0) === 0) aiTaskDispatcher(wd, param_1, h);
  else fn_0x569308(wd, param_1, h);
}

/** 0x569308 (thiscall): → AI_TaskDispatcher. */
export function fn_0x569308(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  aiTaskDispatcher(wd, param_1, h);
}

/** 0x569321 AI_TaskDispatcher (thiscall; mundo, unidade): ver o cabeçalho. */
export function aiTaskDispatcher(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  const ai = param_1.ai, w = param_1.walk;
  if ((param_1.task >>> 0) === 3 && (ai.f0c >>> 0) !== 0 && (wd.map.unitAt(ai.f0c).act >>> 0) === 0x10) fn_0x56dbc6(wd, param_1);
  if (((param_1.task >>> 0) === 8 || (param_1.task >>> 0) === 0x11) && (wd.map.unitAt(ai.f10).act >>> 0) === 0x10) fn_0x56dbc6(wd, param_1);
  if ((param_1.task >>> 0) === 1 && (w.f90 >>> 0) !== 0) {
    const sVar1 = i16(w.f76), sVar2 = i16(mapObjCellOf(param_1.mapObj));
    if (sVar1 === sVar2) fn_0x56dbc6(wd, param_1);
  }
  switch (param_1.task >>> 0) {
    case 0: param_1.act = 0; break;
    case 1: aiMoveTo(param_1, ai.f0a & 0xffff); break;
    case 2: fn_0x56c8da(param_1, ai.f0a & 0xffff); break;
    case 3: aiTaskAttack(wd, param_1, wd.map.unitAt(ai.f0c), h); break;
    case 4: throw new NotPorted("0x569638");
    case 8: fn_0x5696e8(wd, param_1, wd.map.unitAt(ai.f10), h); break;
    case 0xa: aiTaskPatrol(wd, param_1, h); break;
    case 0xb: fn_0x569cc9(wd, param_1, h); break;
    case 0xc: aiTaskStandGround(wd, param_1, h); break;
    case 0xd: aiCastAtTarget(wd, param_1, (ai.f28 >>> 0) === 0 ? null : wd.map.unitAt(ai.f28), bookSpellAt(wd, ai.f30), h); break;
    case 0xe: aiTeleportCast(wd, param_1, ai.f3c & 0xffff, bookSpellAt(wd, ai.f30), h); break;
    case 0xf: fn_0x56af23(param_1, ai.f68 >>> 0); break;
    case 0x11: fn_0x569857(wd, param_1, wd.map.unitAt(ai.f10), h); break;
    case 0x16: aiFleeAction(wd, param_1, h); break;
    case 0x18: throw new NotPorted("0x56f492");
    case 0x19: throw new NotPorted("0x56f71a");
    case 0x1a: fn_0x56a909(wd, param_1); break;
    case 0x1b: param_1.act = 0x1b; break;
    default: param_1.act = 0; aiIdle(wd, param_1, 0, h); break;
  }
}

/** 0x56af23 (cdecl; unidade, estrutura): a classe 0xf (usar, 0x56d22b) no despachante — IA+8 = 0xf e IA+0x68 = a estrutura (pares
 *  sintéticos synth_m9x_use). */
export function fn_0x56af23(param_1: UnitRec, param_2: number): void {
  param_1.ai.task = 0xf;
  param_1.ai.f68 = param_2 >>> 0;
}

/** 0x569cc9 (thiscall; tarefa 0xb): → AI_Task_Guard. */
export function fn_0x569cc9(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  aiTaskGuard(wd, param_1, h);
}

/** 0x569fd4 (thiscall; mundo, unidade): os candidatos a alvo do Stand ground (ver o cabeçalho). */
export function fn_0x569fd4(wd: WorldRec, param_1: UnitRec): void {
  const m = wd.map, mem = m.mem, ai = param_1.ai;
  fn_0x553681(m);
  const uVar1 = mapObjCellOf(param_1.mapObj) & 0xffff;
  visionUnitMap(m, param_1, uVar1);
  if ((param_1.owner.f2c >>> 0) !== 0 && i16(ai.f58) !== 0) {
    const a = MAP_VISION_OFF + VIS_SEEN_OFF + (ai.f58 & 0xffff);
    mem[a] = (mem[a]! + 1) & 0xff;
    ai.f5a = (ai.f5a + 1) & 0xff;
    if (0x14 < i8(ai.f5a)) ai.f58 = 0;
  }
  const local_10 = new CListPtrIter();
  wd.cand.removeAll();
  let local_14 = local_10.first(wd.liveUnits);
  while (local_14 !== 0) {
    const uVar2 = mapObjCellOf(wd.map.unitAt(local_14).mapObj) & 0xffff;
    if (mem[MAP_VISION_OFF + VIS_SEEN_OFF + uVar2] !== 0) fn_0x52b22a(wd.cand, local_14);
    local_14 = local_10.next();
  }
  aiEnemyFilter(wd, param_1, wd.cand, 0);
  fn_0x567ddf(wd);
  if (wd.cand.getCount() === 0) {
    if (wd.dead.getCount() !== 0) {
      wd.cand.removeAll();
      local_14 = local_10.first(wd.dead);
      while (local_14 !== 0) {
        fn_0x52b22a(wd.cand, local_14);
        local_14 = local_10.next();
      }
      wd.dead.removeAll();
    }
  }
}

/** 0x56c840 (thiscall; mundo, unidade, alvo): sem livro, ou dono de IA, ou AI_CastChosenSpell 0x56b059 sem lançar → IA+8 = 6,
 *  IA+0xc = alvo, IA+0x14 = alcance. */
export function fn_0x56c840(wd: WorldRec, param_1: UnitRec, param_2: UnitRec, h: ThinkHooks): void {
  const bVar1 = fn_0x53a5a0(param_1) & 0xff;
  let cast = 0;
  if (bVar1 !== 0 && (param_1.owner.f2c >>> 0) === 0) {
    cast = aiCastChosenSpell(wd, param_1, param_2, h);
  }
  if (bVar1 === 0 || (param_1.owner.f2c >>> 0) !== 0 || cast === 0) {
    param_1.ai.task = 6;
    param_1.ai.f0c = param_2.addr >>> 0;
    param_1.ai.range = aiAttackRange(param_1) & 0xff;
  }
}

/** 0x56a1fb AI_Task_StandGround (thiscall; mundo, unidade): ver o cabeçalho. */
export function aiTaskStandGround(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  let local_8 = 0xff;
  const cVar2 = aiAttackRange(param_1);
  let local_20 = (cVar2 + 1) & 0xff;
  const local_18 = new CListPtrIter();
  fn_0x569fd4(wd, param_1);
  let local_30: UnitRec | null = null;
  let iVar5 = wd.cand.getCount();
  if (iVar5 !== 0) {
    let local_c = local_18.first(wd.cand);
    while (local_c !== 0) {
      const t = wd.map.unitAt(local_c);
      iVar5 = aiTargetCost(wd, param_1, t);
      if (iVar5 === 0xffffff) {
        local_c = local_18.next();
      } else {
        const uVar6 = aiUnitDistance(wd.map, param_1, t) >>> 0;
        let local_1c = uVar6 & 0xff;
        if (fn_0x55f330(t) === 3) {
          if (fn_0x55f330(param_1) !== 3) local_1c = ((uVar6 & 0xff) + 1) & 0xff;
        }
        const uVar7 = fn_0x5568e4(param_1, t);
        const uVar6b = aiAngleTiebreak(uVar7 & 0xff, param_1.walk.dir & 0xff);
        if (local_1c < local_20) {
          local_30 = t;
          local_8 = uVar6b & 0xff;
          local_20 = local_1c;
        } else if (local_1c === local_20) {
          const bVar3 = aiAttackRange(param_1) & 0xff;
          if (local_1c <= bVar3 && (uVar6b & 0xff) <= local_8) {
            local_30 = t;
            local_8 = uVar6b & 0xff;
          }
        }
        local_c = local_18.next();
      }
    }
  }
  let bVar3 = aiAttackRange(param_1) & 0xff;
  if (bVar3 < local_20) local_30 = null;
  if (local_30 === null) {
    iVar5 = wd.dead.getCount();
    if (iVar5 !== 0) {
      local_30 = null;
      local_8 = 0xff;
      local_20 = (aiAttackRange(param_1) + 1) & 0xff;
      let local_c = local_18.first(wd.dead);
      while (local_c !== 0) {
        const t = wd.map.unitAt(local_c);
        const uVar6 = aiUnitDistance(wd.map, param_1, t) >>> 0;
        const uVar7 = fn_0x5568e4(param_1, t);
        const uVar8 = aiAngleTiebreak(uVar7 & 0xff, param_1.walk.dir & 0xff);
        if ((uVar6 & 0xff) < local_20) {
          local_30 = t;
          local_8 = uVar8 & 0xff;
          local_20 = uVar6 & 0xff;
        } else if ((uVar6 & 0xff) === local_20) {
          bVar3 = aiAttackRange(param_1) & 0xff;
          if ((uVar6 & 0xff) <= bVar3 && (uVar8 & 0xff) <= local_8) {
            local_30 = t;
            local_8 = uVar8 & 0xff;
          }
        }
        local_c = local_18.next();
      }
    }
  }
  bVar3 = aiAttackRange(param_1) & 0xff;
  if (bVar3 < local_20) local_30 = null;
  if (local_30 === null) aiIdleAlt(wd, param_1, h);
  else fn_0x56c840(wd, param_1, local_30, h);
  iVar5 = mapObjSubCellCenter(param_1.mapObj);
  if (iVar5 !== 0 && i16(param_1.walk.footCell) !== 0) {
    const sVar1 = i16(param_1.walk.footCell);
    const sVar4 = i16(mapObjCellOf(param_1.mapObj));
    if (sVar1 !== sVar4) fn_0x55be86(wd.map, param_1, 0, 1);
  }
}

/** 0x56a5fc AI_Task_Guard (thiscall; mundo, unidade): ver o cabeçalho. */
export function aiTaskGuard(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  const ai = param_1.ai;
  if (i16(ai.f00) === 0) ai.f00 = mapObjCellOf(param_1.mapObj) & 0xffff;
  const uVar9 = (ai.f00 & 0xffff) >> 8;
  const uVar10 = ai.f00 & 0xff;
  const uVar5 = mapObjCellY(param_1.mapObj) & 0xff;
  const uVar1 = mapObjCellX(param_1.mapObj) & 0xff;
  const bVar2 = gridChebyshevDist(uVar1, uVar5, uVar10, uVar9) & 0xff;
  if ((param_1.fa5 & 0xff) <= bVar2) aiMoveTo(param_1, ai.f00 & 0xffff);
  const iVar6 = aiEnemiesAroundPost(wd, param_1, ai.f00 & 0xffff);
  const iVar7 = iVar6.getCount();
  if (iVar7 === 0) {
    const sVar4 = i16(mapObjCellOf(param_1.mapObj));
    if (sVar4 === i16(ai.f00)) aiIdle(wd, param_1, 0, h);
    else aiMoveTo(param_1, ai.f00 & 0xffff);
  } else {
    aiTaskAttack(wd, param_1, wd.map.unitAt(iVar6.first()), h);
  }
}

/** 0x569b62 AI_Task_Patrol (thiscall; mundo, unidade): ver o cabeçalho. */
export function aiTaskPatrol(wd: WorldRec, param_1: UnitRec, h: ThinkHooks): void {
  const ai = param_1.ai;
  ai.task = 0;
  if ((ai.f04 >>> 0) !== 0) {
    ai.f00 = mapObjCellOf(param_1.mapObj) & 0xffff;
    ai.f04 = 0;
  }
  aiTaskGuard(wd, param_1, h);
  if ((ai.task & 0xff) === 0 || (ai.task & 0xff) === 0xb) {
    ai.f04 = 1;
    let local_8 = ai.f02 & 0xffff;
    const uVar2 = mapObjCellOf(param_1.mapObj) & 0xffff;
    if (uVar2 === local_8) {
      const local_c: ListPos = { p: ai.patrol.find(local_8, null) };
      local_8 = CListWord.getNext(local_c);
      if (local_c.p === null) local_8 = ai.patrol.getHead() & 0xffff;
      else local_8 = CListWord.getNext(local_c);
    }
    ai.f02 = local_8 & 0xffff;
    aiMoveTo(param_1, local_8 & 0xffff);
  }
}

// ------------------------------------------------------------------------------------------------ classe 8: defender uma unidade

/** 0x570c84 (thiscall; grupo, alvo, alcance): defender a unidade — 0x570e83 e 0x56d5b9 em cada membro (comando 11 do script, case 10 de 0x577cee,
 *  pacote 0x1b do cliente 0x4f515d). */
export function fn_0x570c84(wd: WorldRec, param_1: UnitTypeRec, param_2: UnitRec, param_3: number): void {
  fn_0x570e83(wd, param_1);
  for (let local_8 = param_1.members.first(); local_8 !== 0; local_8 = param_1.members.nextAfter(local_8)) fn_0x56d5b9(wd, wd.map.unitAt(local_8), param_2, param_3);
}

/** 0x56d5b9 (thiscall; unidade, alvo, alcance): 0x56dbfb; a própria unidade como alvo → parar e Stand ground (0x56dba1); senão classe
 *  +0x50 = 8, IA+0x10 = alvo, IA+8 = 0 e o alcance IA+0x70 = o parâmetro (0 → 3). */
export function fn_0x56d5b9(wd: WorldRec, param_1: UnitRec, param_2: UnitRec, param_3: number): void {
  fn_0x56dbfb(wd, param_1);
  if (param_1 === param_2) {
    fn_0x56dba1(wd, param_1);
  } else {
    param_1.task = 8;
    param_1.ai.f10 = param_2.addr >>> 0;
    param_1.ai.task = 0;
    if ((param_3 & 0xff) === 0) param_1.ai.f70 = 3;
    else param_1.ai.f70 = param_3 & 0xff;
  }
}

/** 0x5696e8 (thiscall; mundo, unidade, alvo IA+0x10): a classe 8 no despachante de tarefas (0x569321). Alvo além do alcance IA+0x70
 *  (Chebyshev entre as células) → perseguir (0x56c960); senão sem livro 0x56a73b, com livro 0x569968, e — salvo a tarefa IA+8 em 5, 6,
 *  8 ou 9 — a menos de 2 células do alvo anda para o ponto fino de Grid_FineCoordCentroid 0x558b92 (AI_MoveTo). */
export function fn_0x5696e8(wd: WorldRec, param_1: UnitRec, param_2: UnitRec, h: ThinkHooks): void {
  const bVar1 = param_1.ai.f70 & 0xff;
  const uVar5 = mapObjCellY(param_2.mapObj) & 0xff;
  const uVar6 = mapObjCellX(param_2.mapObj) & 0xff;
  const uVar7 = mapObjCellY(param_1.mapObj) & 0xff;
  const uVar2 = mapObjCellX(param_1.mapObj) & 0xff;
  let bVar3 = gridChebyshevDist(uVar2, uVar7, uVar6, uVar5) & 0xff;
  if (bVar1 < bVar3) {
    fn_0x56c960(param_1, param_2, bVar1);
  } else {
    if (!param_1.hasBook) fn_0x56a73b(wd, param_1, param_2, h);
    else fn_0x569968(wd, param_1, param_2, h);
    switch (param_1.ai.task & 0xff) {
      case 5: case 6: case 8: case 9:
        break;
      default:
        if (bVar3 < 2) {
          bVar3 = mapObjCellY(param_2.mapObj) & 0xff;
          const bVar4 = mapObjCellX(param_2.mapObj) & 0xff;
          const iVar8 = gridFineCoordCentroid(wd.map, param_1, (Math.imul(bVar3 * 0x10000 + bVar4, 0x100)) >>> 0, bVar1);
          aiMoveTo(param_1, iVar8 & 0xffff);
        }
    }
  }
}

/** 0x569857 (thiscall; tarefa 0x11: unidade, o líder IA+0x10): seguir — Chebyshev entre as células maior que o alcance IA+0x70 →
 *  perseguir (0x56c960); a menos de 2 células → anda para o ponto fino de Grid_FineCoordCentroid 0x558b92 em volta do líder; senão
 *  AI_Idle 0 (o comando 15 "Follow" do script: 0x577cee → 0x570cd5 → 0x56d638). */
export function fn_0x569857(wd: WorldRec, param_1: UnitRec, param_2: UnitRec, h: ThinkHooks): void {
  const bVar1 = param_1.ai.f70 & 0xff;
  const uVar5 = mapObjCellY(param_2.mapObj) & 0xff;
  const uVar6 = mapObjCellX(param_2.mapObj) & 0xff;
  const uVar7 = mapObjCellY(param_1.mapObj) & 0xff;
  const uVar2 = mapObjCellX(param_1.mapObj) & 0xff;
  let bVar3 = gridChebyshevDist(uVar2, uVar7, uVar6, uVar5) & 0xff;
  if (bVar1 < bVar3) {
    fn_0x56c960(param_1, param_2, bVar1);
  } else if (bVar3 < 2) {
    bVar3 = mapObjCellY(param_2.mapObj) & 0xff;
    const bVar4 = mapObjCellX(param_2.mapObj) & 0xff;
    const iVar8 = gridFineCoordCentroid(wd.map, param_1, (Math.imul(bVar3 * 0x10000 + bVar4, 0x100)) >>> 0, bVar1);
    aiMoveTo(param_1, iVar8 & 0xffff);
  } else {
    aiIdle(wd, param_1, 0, h);
  }
}

/** 0x55a10b (thiscall; mapa, unidade, célula): há saco na célula (0x553ad1) e a unidade a alcança (0x55cd50). */
export function fn_0x55a10b(m: MapRec, param_1: UnitRec, param_2: number): number {
  if (fn_0x553ad1(m, param_2 & 0xffff) !== 0 && fn_0x55cd50(m, param_1, param_2 & 0xffff) !== 0) return 1;
  return 0;
}

/** 0x559eed (thiscall; mapa, unidade, parar no 1.º): a lista mapa+0xa4510 (RemoveAll 0x5421b0, AddHead 0x55f170: o último achado é a cabeça) das células com saco
 *  que a unidade alcança: a própria célula (só o saco, 0x553ad1) e, sem ela ou sem `param_2`, os anéis 1..visão +0xa5 — em cada anel,
 *  para cada deslocamento −r..r, a linha de baixo (+r) e a de cima (−r) e, fora dos cantos (|d| ≠ r), as colunas +r e −r; com
 *  `param_2`, acaba no fim do deslocamento em que a lista deixou de ser vazia. */
export function fn_0x559eed(m: MapRec, param_1: UnitRec, param_2: number): void {
  const uVar2 = mapObjCellOf(param_1.mapObj) & 0xffff;
  const bVar1 = param_1.fa5 & 0xff;
  const l = m.pickupCells;
  l.removeAll();
  let iVar3 = fn_0x553ad1(m, uVar2);
  if (iVar3 === 0 || (l.addHead(uVar2), param_2 === 0)) {
    let local_10 = 1;
    while (local_10 < bVar1 + 1) {
      for (let local_18 = -local_10; local_18 < local_10 + 1; local_18++) {
        const uVar5 = (Math.imul(local_10, 0x100) + local_18 + uVar2) & 0xffff;
        iVar3 = fn_0x55a10b(m, param_1, uVar5);
        if (iVar3 !== 0) l.addHead(uVar5);
        let local_c = (uVar2 + Math.imul(local_10, -0x100) + local_18) & 0xffff;
        iVar3 = fn_0x55a10b(m, param_1, local_c);
        if (iVar3 !== 0) l.addHead(local_c);
        const uVar4 = Math.abs(local_18);   // 0x582c40 abs
        if (uVar4 !== local_10) {
          local_c = (uVar2 + Math.imul(local_18, 0x100) + local_10) & 0xffff;
          iVar3 = fn_0x55a10b(m, param_1, local_c);
          if (iVar3 !== 0) l.addHead(local_c);
          local_c = (uVar2 + Math.imul(local_18, 0x100) - local_10) & 0xffff;
          iVar3 = fn_0x55a10b(m, param_1, local_c);
          if (iVar3 !== 0) l.addHead(local_c);
        }
        if (param_2 !== 0 && l.getCount() !== 0) return;
      }
      local_10 = (local_10 + 1) & 0xff;
    }
  }
}

/** 0x56a909 (thiscall; tarefa 0x1a, a tecla P: 0x56dafe): catar — 0x559eed(mapa, unidade, 1); sem célula → AI_StandGroundAt 0x56d52b;
 *  senão IA+0xa = a cabeça (GetHead 0x55f0d0: a última célula achada) e IA+8 = 0xc. */
export function fn_0x56a909(wd: WorldRec, param_1: UnitRec): void {
  fn_0x559eed(wd.map, param_1, 1);
  const iVar1 = wd.map.pickupCells.getCount();
  if (iVar1 === 0) {
    aiStandGroundAt(wd, param_1);
  } else {
    param_1.ai.f0a = wd.map.pickupCells.getHead() & 0xffff;
    param_1.ai.task = 0xc;
  }
}

/** 0x56c8da (cdecl; unidade, célula): a classe 2 (pegar o saco da célula, 0x56da98): na célula → IA+8 = 7 (0x56ea24: a ação 2) e
 *  IA+0xa = célula; senão AI_MoveTo até ela (pares sintéticos synth_m10_pickcell). */
export function fn_0x56c8da(param_1: UnitRec, param_2: number): void {
  const sVar1 = i16(mapObjCellOf(param_1.mapObj));
  if (i16(param_2) === sVar1) {
    param_1.ai.task = 7;
    param_1.ai.f0a = param_2 & 0xffff;
  } else {
    aiMoveTo(param_1, param_2 & 0xffff);
  }
}

/** 0x56c960 (cdecl; unidade, alvo, alcance): perseguir — IA+8 = 4, IA+0x18 = alvo, IA+0x14 = o alcance (0 → a visão +0xa5). */
export function fn_0x56c960(param_1: UnitRec, param_2: UnitRec, param_3: number): void {
  param_1.ai.task = 4;
  param_1.ai.target = param_2.addr >>> 0;
  if ((param_3 & 0xff) === 0) param_1.ai.range = param_1.fa5 & 0xff;
  else param_1.ai.range = param_3 & 0xff;
}

/** 0x569968 (thiscall; mundo, unidade com livro, alvo): Heal (0x18) no alvo ferido — com +0xa0 = 0, se a vida dele < máx.; senão se
 *  +0xa0 < mana máx. +0x9c + 3 e a vida < máx. ÷ 2 — se o livro a tem e a mana +0x9a paga o custo: IA+0x60 = 1 e AI_CastAtTarget;
 *  senão 0x56a73b. */
export function fn_0x569968(wd: WorldRec, param_1: UnitRec, param_2: UnitRec, h: ThinkHooks): void {
  let local_8 = 0;
  let bVar1 = false;
  if (i16(param_1.fa0) === 0) {
    if (i16(param_2.f94) < i16(param_2.f96)) local_8 = 0x18;
  } else if (i16(param_1.fa0) < i16(param_1.f9c) + 3 && i16(param_2.f94) < (i16(param_2.f96) >> 1)) {
    local_8 = 0x18;
  }
  if (local_8 !== 0 && unitGetBookSpell(param_1.book, local_8) !== null
    && i16(unitGetBookSpell(param_1.book, local_8)!.cost) <= i16(param_1.mana)) {
    param_1.ai.f60 = 1;
    const iVar2 = unitGetBookSpell(param_1.book, local_8)!;
    aiCastAtTarget(wd, param_1, param_2, iVar2, h);
    bVar1 = true;
  }
  if (!bVar1) fn_0x56a73b(wd, param_1, param_2, h);
}

/** 0x56a73b (thiscall; mundo, unidade, alvo defendido): os inimigos em volta do alvo (0x567945); nenhum → AI_Idle(0); senão ataca
 *  (AI_Task_Attack) o mais perto da unidade entre os de 0x55f330 = 3, ou, sem eles, o mais perto de todos (desempate: o primeiro). */
export function fn_0x56a73b(wd: WorldRec, param_1: UnitRec, param_2: UnitRec, h: ThinkHooks): void {
  const local_14 = new CListPtrIter();
  let local_1c: UnitRec | null = null;
  let local_20: UnitRec | null = null;
  let local_c = 0;
  const local_8 = fn_0x567945(wd, param_2);
  if (local_8.getCount() === 0) {
    aiIdle(wd, param_1, 0, h);
    return;
  }
  for (let a = local_14.first(local_8); a !== 0; a = local_14.next()) {
    const x = wd.map.unitAt(a);
    if (fn_0x55f330(x) === 3) {
      if (local_1c === null) {
        local_1c = x;
        local_c = aiUnitDistance(wd.map, param_1, x) & 0xff;
      } else {
        const uVar3 = aiUnitDistance(wd.map, param_1, x) >>> 0;
        if ((uVar3 & 0xff) < (local_c & 0xff)) {
          local_1c = x;
          local_c = aiUnitDistance(wd.map, param_1, x) & 0xff;
        }
      }
    }
  }
  if (local_1c === null) {
    local_c = 0xff;
    for (let a = local_14.first(local_8); a !== 0; a = local_14.next()) {
      const x = wd.map.unitAt(a);
      const uVar3 = aiUnitDistance(wd.map, param_1, x) >>> 0;
      if ((uVar3 & 0xff) < (local_c & 0xff)) {
        local_20 = x;
        local_c = aiUnitDistance(wd.map, param_1, x) & 0xff;
      }
    }
    if (local_20 !== null) aiTaskAttack(wd, param_1, local_20, h);
  } else {
    aiTaskAttack(wd, param_1, local_1c, h);
  }
}

/** 0x567945 (fastcall; mundo, unidade): as inimigas dela nos anéis em volta (0x567911, AI_EnemyFilter com 0), sem as de 0x55f330 = 3
 *  quando ela é de corpo a corpo (0x567f49). Devolve a lista. */
export function fn_0x567945(wd: WorldRec, param_3: UnitRec): CListPtr {
  const iVar1 = fn_0x567911(wd, param_3);
  aiEnemyFilter(wd, param_3, iVar1, 0);
  fn_0x567f49(wd, param_3, iVar1);
  return iVar1;
}

/** 0x567911 (fastcall; mundo, unidade): Grid_UnitsInRings em volta da célula dela até o raio andar+8. */
export function fn_0x567911(wd: WorldRec, param_3: UnitRec): CListPtr {
  const uVar2 = param_3.walk.f08 & 0xff;
  const uVar1 = mapObjCellOf(param_3.mapObj) & 0xffff;
  return gridUnitsInRings(wd.map, uVar1, uVar2);
}

/** 0x567f49 (cdecl; unidade, lista): com AI_AttackRange < 2, tira da lista as de 0x55f330 = 3. (`wd`: o mapa das unidades da lista.) */
export function fn_0x567f49(wd: WorldRec, param_1: UnitRec, param_2: CListPtr): void {
  const local_c = new CListPtrIter();
  let local_10 = local_c.first(param_2);
  while (local_10 !== 0) {
    let local_14 = 0;
    const bVar1 = aiAttackRange(param_1) & 0xff;
    if (bVar1 < 2 && fn_0x55f330(wd.map.unitAt(local_10)) === 3) local_14 = local_10;
    local_10 = local_c.next();
    if (local_14 !== 0) param_2.remove(local_14);
  }
}
