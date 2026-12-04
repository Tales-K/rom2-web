/**
 * Prova da porta sim/exe/tasks.ts (etapa 9, lote 3: as tarefas por unidade do pensamento — 0x56fe34 → 0x5692d5 → AI_TaskDispatcher
 * 0x569321, AI_Task_StandGround 0x56a1fb com 0x569fd4 e 0x56c840, AI_Task_Guard 0x56a5fc, AI_Task_Patrol 0x569b62) contra os pares do
 * oráculo (tools/re/oracle/fnprobe.py), com o arnês de exe_recon.ts (igualdade exata em 100 % das chamadas). As chamadas que caem num
 * gancho da etapa 8b (AI_CastChosenSpell 0x56b059, AI_Autocast 0x56bc7b, AI_CasterOffensiveSpell 0x57a769) contam à parte. Rodar em game/:
 *   npx tsx src/sim/test/exe_tasks.ts            (EXE_TASKS_ONLY=0x56a1fb,... para só algumas)
 */
import {
  aiTaskDispatcher, aiTaskGuard, aiTaskPatrol, aiTaskStandGround, fn_0x56af23, fn_0x567911, fn_0x567945, fn_0x567f49, fn_0x5692d5, fn_0x569308, fn_0x5696e8, fn_0x569968,
  fn_0x569fd4, fn_0x56a73b, fn_0x56c840, fn_0x56c960, fn_0x56d5b9, fn_0x56fe34, fn_0x570c84, fn_0x569857, fn_0x56a909, fn_0x559eed, fn_0x55a10b, fn_0x56c8da,
} from "../exe/tasks";
import { fn_0x553a87 } from "../exe/wave";
import { fn_0x56d22b, fn_0x56d572, fn_0x56d638, fn_0x56da98, fn_0x56dafe, fn_0x570bde, fn_0x570cd5 } from "../exe/orders";
import { fn_0x520137, fn_0x52bfa3, fn_0x52bfe7, fn_0x52c129, fn_0x52c17c } from "../exe/structs";
import type { ThinkHooks } from "../exe/think";
import { A, EAX, M, U, groupFrom, mapObjFrom, ptrListFrom, run, runPairs, worldRec, type Check, type Ctx } from "./exe_recon";

const MAP_PTR = 0x670e48, WORLD_PTR = 0x66832c;
/** NotPorted esperado: ganchos (8b) e ramos com exec 0. */
const HOOKED = new Set(["0x56b059", "0x56bc7b", "0x57a769", "0x56a981", "0x56cb8c", "0x56ce0f"]);
const H: ThinkHooks = {};

/** O mundo: `this` = [0x66832c] (ou o endereço dado); o mapa de [0x670e48] ou mundo+0xa50. */
function world(c: Ctx, w?: number) {
  const wa = w ?? c.cm.u32(WORLD_PTR);
  const m = M(c, c.cm.has(MAP_PTR) ? c.cm.u32(MAP_PTR) : c.cm.u32(wa + 0xa50));
  return worldRec(c, wa, m);
}

/** As funções da lista das estruturas (`this` = a lista [[0x6044c4]+0x7c]+0): o mundo com o mapa [0x670e48] (quando lido) e a lista. */
function structWorld(c: Ctx, list: number) {
  const mp = c.cm.has(MAP_PTR) ? c.cm.u32(MAP_PTR) : 0;
  const w = worldRec(c, c.cm.has(WORLD_PTR) ? c.cm.u32(WORLD_PTR) : 0, M(c, mp));
  w.map.addr = mp >>> 0;
  w.structList = ptrListFrom(c.cm, list);
  return w;
}
const addrOf = (s: { addr: number } | null): number => (s ? s.addr | 0 : 0);

const CHECKS: Record<string, Check> = {
  // usar a estrutura (o pacote 0x24, o caso 0x12 de 0x4f515d; a classe 0xf e o caso 0xf da máquina): exec 0 no corpus, pares sintéticos
  // synth_m9x_use (F2 item 12 D1)
  // a vtable+0x14 das estruturas a cada segundo (0x4f0548 → 0x52c17c; a fonte recupera 1 de vida a cada 60 s, 0x520137): F2 item 12 D2,
  // pares synth_m40_use (o corpus roda as duas sem fonte a recuperar)
  "0x52c17c": run((c, d) => { fn_0x52c17c(structWorld(c, d.this)); return null; }),
  "0x520137": run((c, d) => {
    const mp = c.cm.has(MAP_PTR) ? c.cm.u32(MAP_PTR) : 0;
    const w = worldRec(c, c.cm.has(WORLD_PTR) ? c.cm.u32(WORLD_PTR) : 0, M(c, mp));
    fn_0x520137(w.map.structAt(d.this));
    return null;
  }),
  "0x52bfa3": run((c, d) => addrOf(fn_0x52bfa3(structWorld(c, d.this), A(d, 0))), EAX),
  "0x52bfe7": run((c, d) => { const w = structWorld(c, d.this); return addrOf(fn_0x52bfe7(w, mapObjFrom(c.cm, A(d, 0)))); }, EAX),
  "0x52c129": run((c, d) => { const w = structWorld(c, d.this); return addrOf(fn_0x52c129(w, mapObjFrom(c.cm, A(d, 0)))); }, EAX),
  "0x56d22b": run((c, d) => { const w = world(c, d.this); fn_0x56d22b(w, U(c, A(d, 0)), w.map.structAt(A(d, 1))); return null; }),
  "0x56af23": run((c, d) => { world(c); fn_0x56af23(U(c, A(d, 0)), A(d, 1)); return null; }),
  "0x56fe34": run((c, d) => { const w = world(c, d.this); fn_0x56fe34(w, U(c, A(d, 0)), H); return null; }),
  "0x5692d5": run((c, d) => { const w = world(c, d.this); fn_0x5692d5(w, U(c, A(d, 0)), H); return null; }),
  "0x569308": run((c, d) => { const w = world(c, d.this); fn_0x569308(w, U(c, A(d, 0)), H); return null; }),
  "0x569321": run((c, d) => { const w = world(c, d.this); aiTaskDispatcher(w, U(c, A(d, 0)), H); return null; }),
  "0x56a1fb": run((c, d) => { const w = world(c, d.this); aiTaskStandGround(w, U(c, A(d, 0)), H); return null; }),
  "0x569fd4": run((c, d) => { const w = world(c, d.this); fn_0x569fd4(w, U(c, A(d, 0))); return null; }),
  "0x56a5fc": run((c, d) => { const w = world(c, d.this); aiTaskGuard(w, U(c, A(d, 0)), H); return null; }),
  "0x569b62": run((c, d) => { const w = world(c, d.this); aiTaskPatrol(w, U(c, A(d, 0)), H); return null; }),
  "0x56c840": run((c, d) => { const w = world(c, d.this); fn_0x56c840(w, U(c, A(d, 0)), U(c, A(d, 1)), H); return null; }),
  // classe 8, defender uma unidade (exec 0 no corpus: pares do cenário sintético m60_defend, join_pairs.py --extra com a ordem "defend")
  "0x570c84": run((c, d) => { const w = world(c, d.this); fn_0x570c84(w, groupFrom(c.cm, A(d, 0)), U(c, A(d, 1)), A(d, 2)); return null; }),
  "0x56d5b9": run((c, d) => { const w = world(c, d.this); fn_0x56d5b9(w, U(c, A(d, 0)), U(c, A(d, 1)), A(d, 2)); return null; }),
  "0x5696e8": run((c, d) => { const w = world(c, d.this); fn_0x5696e8(w, U(c, A(d, 0)), U(c, A(d, 1)), H); return null; }),
  // seguir (comando 15 do script), catar (tecla P) e parado (tecla L): exec 0 no corpus, pares sintéticos synth_m10_follow
  "0x570cd5": run((c, d) => { const w = world(c, d.this); fn_0x570cd5(w, groupFrom(c.cm, A(d, 0)), U(c, A(d, 1)), A(d, 2)); return null; }),
  "0x56d638": run((c, d) => { const w = world(c, d.this); fn_0x56d638(w, U(c, A(d, 0)), U(c, A(d, 1)), A(d, 2)); return null; }),
  "0x569857": run((c, d) => { const w = world(c, d.this); fn_0x569857(w, U(c, A(d, 0)), U(c, A(d, 1)), H); return null; }),
  "0x56dafe": run((c, d) => { const w = world(c, d.this); fn_0x56dafe(w, U(c, A(d, 0))); return null; }),
  "0x56a909": run((c, d) => { const w = world(c, d.this); fn_0x56a909(w, U(c, A(d, 0))); return null; }),
  // pegar o saco da célula (o clique 0x419d8e: pacote 0x21, `case` 0xf de 0x4f515d): exec 0 no corpus, pares sintéticos synth_m10_pickcell
  "0x553a87": run((c, d) => { const m = M(c, d.this); return fn_0x553a87(m, A(d, 0), A(d, 1)); }),
  "0x56da98": run((c, d) => { const w = world(c, d.this); fn_0x56da98(w, U(c, A(d, 0)), A(d, 1), A(d, 2)); return null; }),
  "0x56c8da": run((c, d) => { world(c); fn_0x56c8da(U(c, A(d, 0)), A(d, 1)); return null; }),
  "0x559eed": run((c, d) => { const m = M(c, d.this); fn_0x559eed(m, U(c, A(d, 0)), A(d, 1)); return null; }),
  "0x55a10b": run((c, d) => { const m = M(c, d.this); return fn_0x55a10b(m, U(c, A(d, 0)), A(d, 1) & 0xffff); }),
  "0x570bde": run((c, d) => { const w = world(c, d.this); fn_0x570bde(w, groupFrom(c.cm, A(d, 0))); return null; }),
  "0x56d572": run((c, d) => { const w = world(c, d.this); fn_0x56d572(w, U(c, A(d, 0))); return null; }),
  "0x56c960": run((c, d) => { world(c); fn_0x56c960(U(c, A(d, 0)), U(c, A(d, 1)), A(d, 2)); return null; }),
  "0x569968": run((c, d) => { const w = world(c, d.this); fn_0x569968(w, U(c, A(d, 0)), U(c, A(d, 1)), H); return null; }),
  "0x56a73b": run((c, d) => { const w = world(c, d.this); fn_0x56a73b(w, U(c, A(d, 0)), U(c, A(d, 1)), H); return null; }),
  "0x567945": run((c, d) => { const w = world(c, d.this); const l = fn_0x567945(w, U(c, A(d, 0))); c.ptrList = l; c.ptrListAddr = d.eax + 4; return null; }),
  "0x567911": run((c, d) => { const w = world(c, d.this); const l = fn_0x567911(w, U(c, A(d, 0))); c.ptrList = l; c.ptrListAddr = d.eax + 4; return null; }),
  "0x567f49": run((c, d) => { const w = world(c); const l = ptrListFrom(c.cm, A(d, 1) + 4); c.ptrList = l; c.ptrListAddr = A(d, 1) + 4; fn_0x567f49(w, U(c, A(d, 0)), l); return null; }),
};

runPairs("exe_tasks", CHECKS, HOOKED, "EXE_TASKS_ONLY");
