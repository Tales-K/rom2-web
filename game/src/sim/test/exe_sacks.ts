/**
 * Prova da porta sim/exe/sack.ts (item 9 da F2: a mochila e o saco) contra os pares sintéticos de tools/re/oracle/synth_sacks.py
 * (pasta refs/oracle/pairs/synth_m10_sack) e, do pegar (o caso 2 da 0x50f12c e o "#pickup all"), de tools/re/oracle/synth_pickup.py
 * (synth_m10_pickup) e das ações de item do script, de tools/re/oracle/synth_scriptitems.py (synth_m10_scriptitems), com o arnês de exe_recon.ts: retorno, sorteios, as unidades tocadas, a mochila +0x7c, os
 * sacos (campos, objeto de mapa, mochila), os itens, o contentor [[0x6044c4]+0x7c]+8, o mapa de bits dos ids e o registro de ocupação
 * da célula (o saco em +0x10). Rodar em game/:
 *   npx tsx src/sim/test/exe_sacks.ts            (EXE_SACKS_ONLY=0x52ab07,... para só algumas)
 */
import {
  cheatCreateGold, fn_0x503236, fn_0x529ae2, fn_0x529e5b, fn_0x529ee5, fn_0x529f3f, fn_0x52a780, fn_0x553ab3, sackAdd, sackCreate,
  sackNewWithPack, sackPickupAll, sackUpdateValue, scriptAddItem, scriptDropAll, scriptGiveAll, scriptGiveItem, scriptRemoveItem,
  scriptRemoveItemEverybody, unitDeathLoot,
} from "../exe/sack";
import { fn_0x5539e5 } from "../exe/wave";
import { fn_0x512697 } from "../exe/equip";
import type { UnitRec, WorldRec } from "../exe/types";
import {
  A, EAX, M, U, ctx, done, eq, finView, mapObjFrom, packFrom, playerFrom, ptrListFrom, runPairs, worldRec, type Check, type Ctx, type Pair,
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
/** a unidade do endereço com os itens da mochila +0x7c já no espelho */
const unitArg = (c: Ctx, w: WorldRec, a: number): UnitRec => {
  const u = U(c, a);
  if (u.f7c) for (const x of u.f7c.items.values()) if (x !== 0) w.itemAt(x);
  return u;
};
/** o registro da ação do script (cdecl; 1.º argumento): +0x5c a unidade, +0x68 a 2.ª, +0x6c o id (short) */
const recUnit = (c: Ctx, w: WorldRec, d: Pair, off: number) => unitArg(c, w, c.cm.u32(A(d, 0) + off));
const recId = (c: Ctx, d: Pair) => c.cm.u16(A(d, 0) + 0x6c);
/** A mochila das unidades `us` contra a memória final sem depender da contagem +0xc (o `done` só confere a mochila com ela lida, e o
 *  0x529ee5 anda pela cabeça): o peso +0x20 e os nós a partir da cabeça +4, até o fim (ou o primeiro nó não lido). */
const packsAfter = (c: Ctx, us: UnitRec[]): string | null => {
  const f = finView(c.cm);
  for (const u of us) {
    const p = u.f7c, what = `mochila 0x${(p?.addr ?? 0).toString(16)}`;
    if (!p) continue;
    if (f.has(u.addr + 0x7c)) { const e = eq(`unidade 0x${u.addr.toString(16)}.+0x7c`, p.addr >>> 0, f.u32(u.addr + 0x7c)); if (e) return e; }
    if (f.u32(u.addr + 0x7c) !== (p.addr >>> 0)) continue;
    if (f.has(p.addr + 0x20)) { const e = eq(`${what}.+0x20 peso`, p.f20 | 0, f.u32(p.addr + 0x20) | 0); if (e) return e; }
    if (!f.has(p.addr + 4)) continue;
    const got = p.items.values();
    let n = f.u32(p.addr + 4), i = 0;
    while (n !== 0 && f.has(n + 8)) {
      const e = eq(`${what}[${i}]`, got[i] ?? -1, f.u32(n + 8));
      if (e) return e;
      i++;
      if (!f.has(n)) break;
      n = f.u32(n);
    }
    if (n === 0 && got.length !== i) return `${what}: porta ${got.length} itens ≠ original ${i}`;
  }
  return null;
};
/** `run` das ações do script: depois do `done`, as mochilas das unidades tocadas (`packsAfter`) */
const runScript = (f: (c: Ctx, d: Pair, w: WorldRec) => UnitRec[]): Check => (d, cm) => {
  const c = ctx(d, cm), w = world(c);
  const us = f(c, d, w);
  return done(c, null) ?? packsAfter(c, us);
};
/** o retorno de 0x529ee5/0x529f3f: o endereço do item (0 sem ele) */
const addrOrZero = (v: number) => v >>> 0;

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
  // 0x529ee5 (thiscall; mochila; id): o endereço do 1.º item com o id
  "0x529ee5": run((c, d, w) => fn_0x529ee5(w, packArg(c, w, d.this)!, A(d, 0)), EAX),
  // 0x529f3f (thiscall; mochila; id): o item tirado (partido com contagem ≥ 2)
  "0x529f3f": run((c, d, w) => addrOrZero(fn_0x529f3f(w, packArg(c, w, d.this)!, A(d, 0))?.addr ?? 0), EAX),
  // 0x503236 (thiscall; servidor; unidade, jogador, de, até): o +8 = 0 dos itens enviados
  "0x503236": run((c, d, w) => { fn_0x503236(w, unitArg(c, w, A(d, 0)), null, A(d, 2), A(d, 3)); return null; }),
  // as ações de item do script (cdecl; o registro da ação)
  "0x57800b": runScript((c, d, w) => { const u = recUnit(c, w, d, 0x5c); scriptAddItem(w, u, recId(c, d)); return [u]; }),
  "0x578066": runScript((c, d, w) => { const u = recUnit(c, w, d, 0x5c); scriptRemoveItem(w, u, recId(c, d)); return [u]; }),
  "0x577f8d": runScript((c, d, w) => {
    const a = recUnit(c, w, d, 0x5c), b = recUnit(c, w, d, 0x68);
    scriptGiveItem(w, a, b, recId(c, d));
    return [a, b];
  }),
  "0x5785cb": runScript((c, d, w) => { const a = recUnit(c, w, d, 0x5c), b = recUnit(c, w, d, 0x68); scriptGiveAll(w, a, b); return [a, b]; }),
  // 0x5780de (thiscall; o script: +0xa50 o mapa; o registro): as unidades do contentor [mapa+0xa456c]+4
  "0x5780de": (d, cm) => {
    const c = ctx(d, cm), map = c.cm.u32(d.this + 0xa50), w = worldRec(c, c.cm.u32(WORLD_PTR), M(c, map));
    w.lists.all = ptrListFrom(c.cm, c.cm.u32(map + 0xa456c) + 4);   // o par não lê [0x68d2dc]: a lista pelo mapa, como o exe
    if (w.lists.all.getCount() === 0) return "lista das unidades vazia";
    const us = w.lists.all.values().filter(a => a !== 0).map(a => unitArg(c, w, a));
    scriptRemoveItemEverybody(w, recId(c, d));
    return done(c, null) ?? packsAfter(c, us);
  },
};

runPairs("exe_sacks", CHECKS, new Set(), "EXE_SACKS_ONLY");
