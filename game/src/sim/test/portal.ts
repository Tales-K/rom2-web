/**
 * Condição de script V22 "Teleportation" (portal) [exe 0x5776fd → 0x55201a/0x55a96c; notes/script-teleportation.md]: um script sintético com a condição
 * + uma ação roda sobre o MissionHost real. Rodar em game/:   npx tsx src/sim/test/portal.ts   (faz parte de npm run test:sim)
 */
import { Grid, BLOCK_TERRAIN } from "../grid";
import { World, type Unit } from "../world";
import { genericStats } from "../stats";
import { MissionHost } from "../../mission/host";
import { ScriptRuntime, parseScript } from "../../script";

type NodeProc = { exitCode?: number };
const proc = (globalThis as unknown as { process: NodeProc }).process;

let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log(`  ok   ${msg}`); } else { failures++; console.log(`  FALHOU: ${msg}`); }
}
const TIMING = { attackTicks: 12, hitTick: 6, attackDelay: 4, dyingTicks: 14 };

function dummy(w: World, player: number, x: number, y: number, opts: { flying?: boolean } = {}): Unit {
  return w.spawn({ kind: "dummy", typeId: 70, player, x: x + 0.5, y: y + 0.5, stats: { ...genericStats("alvo"), health: 100, flying: !!opts.flying }, timing: TIMING, name: "alvo" });
}

// Valor V22 (From X/Y -> To X/Y) == 1 -> mensagem 7 (uma vez)
const K = (seq: number, value: number) => ({ seq, name: String(value), kind: 65538, params: [{ label: "Value", type: "int", value }] });
const PORTAL = (seq: number, fx: number, fy: number, tx: number, ty: number) => ({
  seq, name: "portal", kind: 22,
  params: [["From X", fx], ["From Y", fy], ["To X", tx], ["To Y", ty]].map(([label, value]) => ({ label, type: "int", value })),
});
const MSG = (seq: number, n: number) => ({ seq, name: `msg ${n}`, kind: 2, params: [{ label: "Message number", type: "int", value: n }] });

function setup(fx: number, fy: number, tx: number, ty: number) {
  const g = new Grid(40, 40);
  const w = new World(g, 3, 11);
  const messages: number[] = [];
  const host = new MissionHost(w, { message: n => messages.push(n), subobjective: () => {}, complete: () => {}, fail: () => {}, giveAll: () => {}, money: () => {} });
  const script = parseScript({
    mission: 0,
    values: [PORTAL(1, fx, fy, tx, ty), K(2, 1)],
    actions: [MSG(1, 7)],
    triggers: [{ name: "portal", conditions: [{ a: 1, b: 2, op: "==" }], actions: [1] }],
  });
  const rt = new ScriptRuntime(script, host, { cyclePeriod: 0.5 });
  return { g, w, host, rt, messages, script };
}

console.log("— V22 Teleportation: unidade na origem vai ao destino, a condição vale 1");
{
  const { w, host, rt, messages, script } = setup(5, 5, 20, 22);
  check(script.warnings.length === 0, `script sintético sem avisos (${script.warnings.join("; ")})`);
  const u = dummy(w, 2, 5, 5); // dono qualquer (aqui jogador 2): o exe não filtra
  w.events.length = 0;
  rt.update(0);
  check(u.cx === 20 && u.cy === 22, `unidade foi para (20,22) (${u.cx},${u.cy})`);
  check(Math.abs(u.x - 20.5) < 1e-9 && Math.abs(u.y - 22.5) < 1e-9, "no centro da célula (instantâneo, sem caminhar)");
  check(w.grid.occ[w.grid.idx(5, 5)] === 0 && w.grid.occ[w.grid.idx(20, 22)] === u.id, "ocupação: origem liberada, destino ocupado");
  const ev = w.events.filter(e => e.type === "teleport");
  check(ev.length === 1 && ev[0]!.type === "teleport" && ev[0]!.fromX === 5 && ev[0]!.fromY === 5 && ev[0]!.x === 20 && ev[0]!.y === 22,
    "evento 'teleport' (o mesmo da magia: efeito 54 na origem e no destino)");
  check(messages.join() === "7", "a condição valeu 1 e a ação rodou (msg 7)");
  rt.update(0.5);
  check(host.teleportation(5, 5, 20, 22) === 0, "origem agora vazia: devolve 0");
  check(u.cx === 20 && messages.length === 1, "sem nova ação nem novo salto");
}

console.log("— origem vazia: 0, nada acontece");
{
  const { w, host, rt, messages } = setup(5, 5, 20, 22);
  const o = dummy(w, 1, 9, 9);
  rt.update(0); rt.update(0.5); rt.update(0.5);
  check(messages.length === 0, "condição 0: ação não roda");
  check(o.cx === 9 && o.cy === 9, "outras unidades ficam onde estão");
  check(host.teleportation(5, 5, 20, 22) === 0 && w.events.length === 0, "teleportation() = 0 e nenhum evento");
}

console.log("— unidade morta ou fora de fase na origem não conta");
{
  const { w, host } = setup(5, 5, 20, 22);
  const u = dummy(w, 1, 5, 5);
  w.phaseOut(u);
  check(host.teleportation(5, 5, 20, 22) === 0 && u.cx === 5, "fora de fase: 0, não é teleportada");
  w.phaseIn(u);
  check(host.teleportation(5, 5, 20, 22) === 1 && u.cx === 20, "de volta à fase: 1 e teleportada");
}

console.log("— destino ocupado: sem busca de célula livre; a condição continua valendo 1");
{
  const { w, host, rt, messages } = setup(5, 5, 20, 22);
  const u = dummy(w, 1, 5, 5);
  const blocker = dummy(w, 1, 20, 22);
  w.events.length = 0;
  rt.update(0);
  check(u.cx === 5 && u.cy === 5, "unidade fica na origem (o exe testa a pegada no destino e desiste) [0x55a928]");
  check(blocker.cx === 20 && blocker.cy === 22 && !w.events.some(e => e.type === "teleport"), "quem ocupa o destino não se mexe e não há efeito");
  check(messages.join() === "7", "mesmo assim a condição vale 1 (havia unidade na origem)");
  w.kill(blocker, u);
  for (let i = 0; i < 80; i++) w.step(); // corpo some e libera a célula
  check(host.teleportation(5, 5, 20, 22) === 1 && u.cx === 20 && u.cy === 22, "destino livre depois: na chamada seguinte ela salta");
}

console.log("— destino intransponível / fora do mapa");
{
  const { g, w, host } = setup(5, 5, 20, 22);
  const u = dummy(w, 1, 5, 5);
  g.block[g.idx(20, 22)] = BLOCK_TERRAIN;
  check(host.teleportation(5, 5, 20, 22) === 1 && u.cx === 5 && u.cy === 5, "terreno bloqueado: 1, não sai do lugar");
  check(host.teleportation(5, 5, 99, 99) === 1 && u.cx === 5 && u.cy === 5, "fora do mapa: 1, não sai do lugar");
  const f = dummy(w, 1, 8, 8, { flying: true });
  g.block[g.idx(22, 22)] = BLOCK_TERRAIN;
  check(host.teleportation(8, 8, 22, 22) === 1 && f.cx === 22 && f.cy === 22, "voador pousa onde só há terreno bloqueado ao andar (só a borda barra o voo)");
}

console.log("— o herói também (qualquer unidade) e a ordem em curso é descartada");
{
  const { w, host } = setup(5, 5, 20, 22);
  const u = dummy(w, 1, 5, 5);
  w.command(u, { type: "move", x: 30, y: 30 });
  w.step();
  const c = { x: u.cx, y: u.cy };
  check(host.teleportation(c.x, c.y, 12, 12) === 1 && u.cx === 12 && u.cy === 12 && u.rec.pathDynamic.isEmpty(), "caminho zerado ao saltar");
}

console.log(`\n${passes} ok, ${failures} falha(s)`);
if (failures) proc.exitCode = 1;
