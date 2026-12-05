/**
 * Prova da porta das ações do script (sim/exe/script.ts; F5 parte 3) contra os pares de tools/re/oracle/action_pairs.py (pastas
 * refs/oracle/pairs/m<missão>_actions): o despachante 0x574f3f chama o handler com o registro da ação (+8 + 4·k os parâmetros, +0x5c a
 * unidade, +0x60 o grupo, +0x64 o jogador, +0x68 a 2.ª unidade). Confere as unidades, os grupos, os jogadores, o mapa e o mundo pelo
 * `done` de exe_recon.ts e os contadores do script no próprio objeto. Rodar em game/:
 *   npx tsx src/sim/test/exe_actions.ts            (EXE_ACTIONS_ONLY=0x577cee,... para só algumas)
 */
import {
  scriptChangeDiplomacy, scriptGiveMoney, scriptGroupCommand, scriptPhaseIn, scriptPhaseOut, scriptPolymorph, scriptSetFormation,
  scriptTeleportUnit,
} from "../exe/script";
import type { WorldRec } from "../exe/types";
import { A, M, U, ctx, done, eq, finView, groupFrom, playerFrom, runPairs, worldRec, type Check, type Ctx } from "./exe_recon";

const MAP_PTR = 0x670e48, WORLD_PTR = 0x66832c;
const world = (c: Ctx, w: number): WorldRec =>
  worldRec(c, w, M(c, c.cm.has(MAP_PTR) || !c.cm.has(w + 0xa50) ? c.cm.u32(MAP_PTR) : c.cm.u32(w + 0xa50)));
/** o mundo: `this` nas thiscall, [0x66832c] nas cdecl */
const thisOf = (c: Ctx, w: number) => (w !== 0 ? w : c.cm.u32(WORLD_PTR));
const P = (c: Ctx, r: number, k: number) => c.cm.u32(r + 8 + 4 * k) | 0;
const unit = (c: Ctx, r: number, off = 0x5c) => U(c, c.cm.u32(r + off));
const player = (c: Ctx, r: number) => playerFrom(c.cm, c.cm.u32(r + 0x64));
const group = (c: Ctx, r: number) => groupFrom(c.cm, c.cm.u32(r + 0x60));
/** `all`: confere também o contentor das unidades [0x68d2dc]+4 (fora/dentro de fase) */
const act = (f: (c: Ctx, w: WorldRec, r: number) => void, all = false): Check => (d, cm) => {
  const c = ctx(d, cm), w = world(c, thisOf(c, d.this)), r = A(d, 0);
  f(c, w, r);
  if (all) { c.ptrList = w.lists.all; c.ptrListAddr = (cm.u32(0x68d2dc) + 4) >>> 0; }
  return done(c, null);
};
/** os contadores do script no objeto do mundo: `want(antes)` em cada deslocamento */
const counters = (offs: number[], want: (c: Ctx, off: number, was: number) => number): Check => (d, cm) => {
  const c = ctx(d, cm);
  for (const off of offs) {
    const a = (d.this + off) >>> 0, was = cm.u32(a) | 0;
    const e = eq(`+0x${off.toString(16)}`, want(c, off, was) | 0, cm.written.has(a) ? finView(cm).u32(a) | 0 : was);
    if (e) return e;
  }
  return null;
};

const CHECKS: Record<string, Check> = {
  "0x57792a": counters([0xc710, 0xd59c], (_c, _o, was) => was + 1),
  "0x577cb0": counters([0xbe0c], (_c, _o, was) => was + 1),
  "0x577cd2": counters([0xbe14], (c) => P(c, A(c.d, 0), 0)),
  "0x577cee": act((c, w, r) => {
    const u = c.cm.u32(r + 0x5c) ? unit(c, r) : undefined;
    scriptGroupCommand(w, group(c, r), P(c, r, 0), P(c, r, 1), P(c, r, 2), u);
  }),
  "0x577c8d": act((c, _w, r) => scriptSetFormation(player(c, r), P(c, r, 0))),
  "0x577eac": act((c, w, r) => scriptChangeDiplomacy(w, P(c, r, 0), P(c, r, 1), P(c, r, 2))),
  "0x57824e": act((c, w, r) => { scriptPolymorph(w, unit(c, r), unit(c, r, 0x68)); }, true),
  "0x57830f": act((c, _w, r) => scriptGiveMoney(player(c, r), P(c, r, 0))),
  "0x57857d": act((c, w, r) => scriptTeleportUnit(w, unit(c, r), P(c, r, 0), P(c, r, 1))),
  "0x5787f2": act((c, w, r) => { const g = group(c, r); for (const a of g.members.values()) scriptPhaseOut(w, U(c, a)); }, true),
  "0x578836": act((c, w, r) => { const g = group(c, r); for (const a of g.members.values()) scriptPhaseIn(w, U(c, a)); }, true),
};

runPairs("exe_actions", CHECKS, new Set(), "EXE_ACTIONS_ONLY");
