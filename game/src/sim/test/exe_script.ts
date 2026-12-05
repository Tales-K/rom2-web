/**
 * Prova da porta dos valores do script (sim/exe/script.ts; F5 parte 2) contra os pares de tools/re/oracle/value_pairs.py (pastas
 * refs/oracle/pairs/m<missão>_values): o despachante 0x574955 chama o handler do tipo com `this` = o script ([0x66832c]) e o registro
 * do valor (+0 índice, +8 + 4·k os parâmetros, +0x5c a unidade, +0x60 o grupo, +0x64 o jogador, +0x68 a 2.ª unidade/jogador, +0x6c o
 * item, +0x70 a estrutura). Confere o valor escrito em this + índice × 4 + 0xc784 (ou que nada foi escrito ali), as unidades, o mapa e
 * o resto pelo `done` de exe_recon.ts. Rodar em game/:
 *   npx tsx src/sim/test/exe_script.ts            (EXE_SCRIPT_ONLY=0x577300,... para só algumas)
 */
import {
  scriptAttackTarget, scriptCenteredOnTile, scriptDiplomacy, scriptGroupCount, scriptHasItem, scriptItemToPoint, scriptNearestPlayerUnit,
  scriptPlayerStructCount, scriptPlayerUnitCount, scriptPointUnitDistance, scriptSackAt, scriptTeleportation, scriptUnitAlive,
  scriptUnitInBox, scriptUnitInCircle, scriptUnitsDistance,
} from "../exe/script";
import type { WorldRec } from "../exe/types";
import { A, M, U, ctx, done, eq, finView, groupFrom, playerFrom, runPairs, worldRec, type Check, type Ctx } from "./exe_recon";

const MAP_PTR = 0x670e48, WORLD_PTR = 0x66832c;
/** ScenarioGetVar (ordinal 1 do Scenario.dll, 0x10001cfd na base 0x10000000; o ponteiro [0x62729c]): o dword [0x10036028 + 4 × índice]
 *  com a base em que a DLL foi carregada */
const scenarioVar = (c: Ctx, i: number) => c.cm.u32(((c.cm.u32(0x62729c) - 0x10001cfd + 0x10036028) >>> 0) + 4 * i) | 0;

const world = (c: Ctx, w: number): WorldRec =>
  worldRec(c, w, M(c, c.cm.has(MAP_PTR) || !c.cm.has(w + 0xa50) ? c.cm.u32(MAP_PTR) : c.cm.u32(w + 0xa50)));
/** `f` devolve o valor que a porta escreve (null = não escreve); confere o vetor do script e o `done` */
const value = (f: (c: Ctx, w: WorldRec, r: number) => number | null): Check => (d, cm) => {
  const c = ctx(d, cm), w = world(c, d.this), r = A(d, 0);
  const v = f(c, w, r);
  const slot = (d.this + c.cm.u32(r) * 4 + 0xc784) >>> 0;
  const e = done(c, null);
  if (e) return e;
  if (v === null) return cm.written.has(slot) ? "a porta não escreve o valor, o original escreveu" : null;
  return eq("valor em +0xc784", v | 0, finView(cm).u32(slot) | 0);
};
const P = (c: Ctx, r: number, k: number) => c.cm.u32(r + 8 + 4 * k) | 0;
const unit = (c: Ctx, r: number, off = 0x5c) => U(c, c.cm.u32(r + off));
const player = (c: Ctx, r: number, off = 0x64) => {
  const p = playerFrom(c.cm, c.cm.u32(r + off));
  for (const g of p.groups.values()) groupFrom(c.cm, g);
  return p;
};
const item = (c: Ctx, r: number) => (c.cm.u16(r + 0x6c) << 16) >> 16;

const CHECKS: Record<string, Check> = {
  "0x576fc8": value((c, _w, r) => scriptGroupCount(groupFrom(c.cm, c.cm.u32(r + 0x60)))),
  "0x577030": value((c, _w, r) => scriptUnitInBox(unit(c, r), P(c, r, 0), P(c, r, 1), P(c, r, 2), P(c, r, 3))),
  "0x5770d1": value((c, _w, r) => scriptUnitInCircle(unit(c, r), P(c, r, 0), P(c, r, 1), P(c, r, 2))),
  "0x5771a8": value((c, _w, r) => (P(c, r, 0) === 6 ? (unit(c, r).f94 << 16) >> 16 : null)),
  "0x576fef": value((c, _w, r) => scriptUnitAlive(unit(c, r))),
  "0x577268": value((c, _w, r) => scriptUnitsDistance(unit(c, r), unit(c, r, 0x68))),
  "0x57714d": value((c, _w, r) => scriptPointUnitDistance(unit(c, r), P(c, r, 0), P(c, r, 1))),
  "0x5771e4": value((c, w, r) => scriptPlayerUnitCount(w, player(c, r))),
  "0x577300": value((c, w, r) => scriptAttackTarget(w, unit(c, r))),
  "0x577359": value((c, w, r) => scriptDiplomacy(w, player(c, r), player(c, r, 0x68))),
  "0x5773aa": value((c, w, r) => scriptHasItem(w, unit(c, r), item(c, r))),
  "0x5775b1": value((c, w, r) => scriptHasItem(w, unit(c, r), item(c, r))),
  "0x577406": value((c, w, r) => scriptSackAt(w, P(c, r, 0), P(c, r, 1))),
  "0x57745b": value((c, w, r) => scriptNearestPlayerUnit(w, player(c, r), P(c, r, 0), P(c, r, 1))),
  "0x577527": value((c, w, r) => scriptItemToPoint(w, unit(c, r), item(c, r), P(c, r, 0), P(c, r, 1))),
  // VIP: não escreve o valor; a unidade morta (ação 0x10) soma 1 ao +0xbe14 do script
  "0x577600": (d, cm) => {
    const c = ctx(d, cm), r = A(d, 0), u = unit(c, r);
    const was = c.cm.u32(d.this + 0xbe14) | 0, want = u.act === 0x10 ? (was + 1) | 0 : was;
    const slot = (d.this + c.cm.u32(r) * 4 + 0xc784) >>> 0;
    if (cm.written.has(slot)) return "VIP escreveu o valor";
    return done(c, null) ?? (cm.written.has(d.this + 0xbe14) || want !== was ? eq("+0xbe14", want, finView(cm).u32(d.this + 0xbe14) | 0) : null);
  },
  "0x57765c": value((c, w, r) => scriptPlayerStructCount(w, player(c, r))),
  "0x5776d7": value((c, w, r) => (w.map.structAt(c.cm.u32(r + 0x70)).hp << 16) >> 16),
  "0x5776fd": value((c, w, r) => scriptTeleportation(w, P(c, r, 0), P(c, r, 1), P(c, r, 2), P(c, r, 3))),
  "0x57777b": value((c, _w, r) => scenarioVar(c, P(c, r, 0))),
  "0x5777a4": value((c, _w, r) => scenarioVar(c, P(c, r, 0) + 0x2f0)),
  "0x5778ad": value((c, _w, r) => scriptCenteredOnTile(unit(c, r), P(c, r, 1), P(c, r, 2))),
};

runPairs("exe_script", CHECKS, new Set(), "EXE_SCRIPT_ONLY");
