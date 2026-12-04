/**
 * Prova da porta sim/exe/sack.ts (item 9 da F2: a mochila e o saco) contra os pares sintéticos de tools/re/oracle/synth_sacks.py
 * (pasta refs/oracle/pairs/synth_m10_sack) e, do pegar (o caso 2 da 0x50f12c e o "#pickup all"), de tools/re/oracle/synth_pickup.py
 * (synth_m10_pickup), com o arnês de exe_recon.ts: retorno, sorteios, as unidades tocadas, a mochila +0x7c, os
 * sacos (campos, objeto de mapa, mochila), os itens, o contentor [[0x6044c4]+0x7c]+8, o mapa de bits dos ids e o registro de ocupação
 * da célula (o saco em +0x10). Rodar em game/:
 *   npx tsx src/sim/test/exe_sacks.ts            (EXE_SACKS_ONLY=0x52ab07,... para só algumas)
 */
import {
  cheatCreateGold, fn_0x529ae2, fn_0x529e5b, fn_0x52a780, fn_0x553ab3, sackAdd, sackCreate, sackNewWithPack, sackPickupAll,
  sackUpdateValue, scriptDropAll, unitDeathLoot,
} from "../exe/sack";
import { fn_0x5539e5 } from "../exe/wave";
import { fn_0x512697 } from "../exe/equip";
import type { WorldRec } from "../exe/types";
import {
  A, EAX, M, U, ctx, done, mapObjFrom, packFrom, playerFrom, runPairs, worldRec, type Check, type Ctx, type Pair,
} from "./exe_recon";

/** Mapa do exe: [0x670e48]; mundo: [0x66832c]. */
const MAP_PTR = 0x670e48, WORLD_PTR = 0x66832c;
/** O mapa: [0x670e48]; quando o par não o leu, o do objeto de mapa (+8) que a função usa (0x54fca8 lê o mapa por this+8, a porta
 *  por wd.map: o mesmo mapa no jogo). */
const world = (c: Ctx, mo = 0): WorldRec =>
  worldRec(c, c.cm.u32(WORLD_PTR), M(c, c.cm.u32(MAP_PTR) || (mo ? c.cm.u32(mo + 8) : 0)));
/** a conferência de sempre (exe_recon `done`: unidades, rand(), mapa, sacos, mochilas, itens) e o retorno */
const run = (f: (c: Ctx, d: Pair, w: WorldRec) => number | null, ret?: (v: number) => number, mo?: (c: Ctx, d: Pair) => number): Check =>
  (d, cm) => {
  const c = ctx(d, cm), w = world(c, mo ? mo(c, d) : 0);
  return done(c, f(c, d, w), ret);
};
/** `run` das funções do mapa (thiscall: o mapa no `this`) */
const onMap = (f: (c: Ctx, d: Pair, w: WorldRec) => number | null, ret?: (v: number) => number): Check => (d, cm) => {
  const c = ctx(d, cm), w = worldRec(c, c.cm.u32(WORLD_PTR), M(c, d.this));
  return done(c, f(c, d, w), ret);
};
const packArg = (c: Ctx, w: WorldRec, a: number) => {
  if (a === 0) return null;
  const p = packFrom(c.cm, a);
  for (const x of p.items.values()) if (x !== 0) w.itemAt(x);   // nó que o par não leu: dado 0
  return p;
};

const CHECKS: Record<string, Check> = {
  // Pack_AddItem → 0x529ae2 (thiscall; mochila; índice, item)
  "0x529ae2": run((c, d, w) => { fn_0x529ae2(w, packArg(c, w, d.this)!, A(d, 0), A(d, 1) === 0 ? null : w.itemAt(A(d, 1))); return null; }),
  // Sack_UpdateValue (fastcall; saco)
  "0x52a895": run((_c, d, w) => sackUpdateValue(w, w.sackAt(d.this)), EAX),
  // 0x52a780 (fastcall; saco em construção)
  "0x52a780": run((_c, d, w) => { fn_0x52a780(w, w.sackAt(d.this)); return null; }, undefined, (c, d) => c.cm.u32(d.this + 0x10)),
  // new 0x50 + 0x52a71d (thiscall; o objeto alocado pelo chamador; objeto de mapa, mochila): o `new` da porta devolve o `this`
  "0x52a71d": run((c, d, w) => {
    w.allocObj = () => d.this >>> 0;
    const s = sackNewWithPack(w, mapObjFrom(c.cm, A(d, 0)), packArg(c, w, A(d, 1))!);
    w.sackObjs.set(s.addr, s);
    c.sacksSeen.set(s.addr, s);
    return s.addr;
  }, EAX, (_c, d) => A(d, 0)),
  // Sack_Add (thiscall; contentor; objeto de mapa, mochila, ouro, do herói)
  "0x52ab07": run((c, d, w) => sackAdd(w, mapObjFrom(c.cm, A(d, 0)), packArg(c, w, A(d, 1)), A(d, 2) | 0, A(d, 3) | 0), EAX),
  "0x52acf6": run((c, d, w) => { sackCreate(w, mapObjFrom(c.cm, A(d, 0)), packArg(c, w, A(d, 1)), A(d, 2) | 0, A(d, 3) | 0); return null; }),
  // Unit_DeathLoot (thiscall; unidade; mochila, ouro, do herói)
  "0x5109f5": run((c, d, w) => {
    const u = U(c, d.this);
    const p = A(d, 0) === (u.f7c?.addr ?? -1) ? u.f7c : packArg(c, w, A(d, 0));
    if (p) for (const x of p.items.values()) if (x !== 0) w.itemAt(x);
    unitDeathLoot(w, u, p, A(d, 1) | 0, A(d, 2) | 0);
    return null;
  }),
  // 0x512697 (fastcall; vtable+0x4c dos humanos): os lugares do corpo 1..12 → vtable+0x48 (exe/equip.ts) → Pack_AddItem
  "0x512697": run((c, d, w) => {
    const u = U(c, d.this);
    if (u.f7c) for (const x of u.f7c.items.values()) if (x !== 0) w.itemAt(x);
    fn_0x512697(w, u, {});
    return null;
  }),
  // 0x529e5b (thiscall; mochila; a outra)
  "0x529e5b": run((c, d, w) => { fn_0x529e5b(w, packArg(c, w, d.this)!, packArg(c, w, A(d, 0))); return null; }),
  // "Drop all" do script (cdecl; o registro da ação: +0x5c a unidade)
  "0x578330": run((c, d, w) => {
    const u = U(c, c.cm.u32(A(d, 0) + 0x5c));
    if (u.f7c) for (const x of u.f7c.items.values()) if (x !== 0) w.itemAt(x);
    scriptDropAll(w, u);
    return null;
  }),
  // 0x553ab3 (thiscall; mapa; objeto de mapa): o saco da célula (0x553ad1); o mapa é o `this`
  "0x553ab3": onMap((c, d, w) => fn_0x553ab3(w, mapObjFrom(c.cm, A(d, 0))), EAX),
  // 0x5539e5 (thiscall; mapa; saco): o saco sai do registro da célula do objeto de mapa dele (+0x10); a porta recebe a célula
  "0x5539e5": onMap((_c, d, w) => fn_0x5539e5(w.map, w.sackAt(A(d, 0)).mapObj.cell & 0xffff), EAX),
  // Sack_PickupAll (thiscall; unidade; saco fora da célula e do contentor)
  "0x5108fa": run((c, d, w) => {
    const u = U(c, d.this);
    if (u.f7c) for (const x of u.f7c.items.values()) if (x !== 0) w.itemAt(x);
    const s = A(d, 0) === 0 ? null : w.sackAt(A(d, 0));
    if (s?.pack) for (const x of s.pack.items.values()) if (x !== 0) w.itemAt(x);
    sackPickupAll(w, u, s);
    return null;
  }),
  // Cheat_CreateGold (thiscall; jogador; ouro, _): +0x3c += ouro (o aviso ao cliente 0x505347 é stub)
  "0x516238": run((c, d) => { cheatCreateGold(playerFrom(c.cm, d.this), A(d, 0) | 0); return null; }),
};

runPairs("exe_sacks", CHECKS, new Set(), "EXE_SACKS_ONLY");
