/**
 * Condição de script V22 "Teleportation" (portal) [exe 0x5776fd → 0x55201a/0x55a96c; notes/script-teleportation.md]: um script sintético com a condição
 * + uma ação roda sobre o MissionHost real. Rodar em game/:   npx tsx src/sim/test/portal.ts   (faz parte de npm run test:sim)
 */
import { Grid, BLOCK_BORDER, BLOCK_TERRAIN } from "../grid";
import { MAP_MASK_OFF } from "../exe/types";
import { exeMaskOf } from "../exe/mapbuild";
import { fn_0x551edb } from "../exe/wave";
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
  // a ocupação do exe (Map_UnitAtCell): sai das células da origem (0x553891) e entra nas do destino (0x55020a)
  check(fn_0x551edb(w.exe, 5 * 256 + 5) === 0 && fn_0x551edb(w.exe, 22 * 256 + 20) === (u.rec.addr >>> 0), "ocupação: origem liberada, destino ocupado");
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
  const { w, host } = setup(10, 10, 20, 22);
  const u = dummy(w, 1, 10, 10);
  w.phaseOut(u);
  check(host.teleportation(10, 10, 20, 22) === 0 && u.cx === 10, "fora de fase: 0, não é teleportada");
  w.phaseIn(u);
  check(host.teleportation(10, 10, 20, 22) === 1 && u.cx === 20, "de volta à fase: 1 e teleportada");
}

console.log("— Phase in (0x5103ae): 0x510089 com raio 0 e depois 3; sem lugar, a unidade fica fora");
{
  const { w } = setup(10, 10, 20, 22);
  const u = dummy(w, 1, 12, 12);
  w.phaseOut(u);
  const all = () => w.exeWorld.lists.all.values();
  check((u.rec.f4c & 8) !== 0 && !all().includes(u.rec.addr >>> 0), "fora: bit 8 de +0x4c e fora do contentor [0x68d2dc]+4");
  // célula livre: raio 0 (Rand_Inclusive(0) não sorteia), fica na mesma célula
  const seed0 = (w.rng as unknown as { s: number }).s;
  check(w.phaseIn(u) && u.cx === 12 && u.cy === 12 && (w.rng as unknown as { s: number }).s === seed0, "célula livre: volta nela sem sorteio");
  check((u.rec.f4c & 8) === 0 && all().at(-1) === (u.rec.addr >>> 0) && w.grid.occ[w.grid.idx(12, 12)] === u.id, "bit 8 apagado, fim do contentor, célula ocupada");
  // célula tomada: o raio 0 falha e o raio 3 sorteia y e depois x em (c − 1) + Rand_Inclusive(3) (0x51010c, 0x510134)
  w.phaseOut(u);
  const b = dummy(w, 1, 12, 12);
  check(b.cx === 12 && b.cy === 12, "outra unidade tomou a célula");
  const r = new (w.rng.constructor as new (s: number) => { raw(): number })((w.rng as unknown as { s: number }).s);
  let want: { x: number; y: number } | null = null;
  for (let i = 0; i <= 5 && !want; i++) {
    const y = 11 + ((r.raw() * 4) >> 15), x = 11 + ((r.raw() * 4) >> 15);
    if (x !== 12 || y !== 12) want = { x, y };
  }
  check(want !== null && w.phaseIn(u) && u.cx === want.x && u.cy === want.y, `célula tomada: o 1.º sorteio livre do raio 3 (${want?.x},${want?.y}) = (${u.cx},${u.cy})`);
  check(Math.abs(u.x - (u.cx + 0.5)) < 1e-9 && Math.abs(u.y - (u.cy + 0.5)) < 1e-9, "no centro da célula (0x54fca8: fino 0x80)");
  // sem lugar nos sorteios nem no quadrado 3×3: "Unit can't return to map - no free…" e continua fora
  w.phaseOut(u);
  const [ux, uy] = [u.cx, u.cy];
  for (let x = ux - 1; x <= ux + 2; x++) for (let y = uy - 1; y <= uy + 2; y++) if (!w.units.some(o => o !== u && o.alive && o.cx === x && o.cy === y)) dummy(w, 1, x, y);
  check(w.grid.occ[w.grid.idx(ux, uy)] !== 0 && w.grid.occ[w.grid.idx(ux - 1, uy - 1)] !== 0 && w.grid.occ[w.grid.idx(ux + 2, uy + 2)] !== 0, "o quadrado dos sorteios e da varredura tomado");
  check(!w.phaseIn(u) && u.phased && (u.rec.f4c & 8) !== 0 && !all().includes(u.rec.addr >>> 0), "sem célula livre: 0x5103ae devolve 0, a unidade fica fora");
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

console.log("— destino intransponível (terreno, borda)");
{
  const { g, w, host } = setup(5, 5, 20, 22);
  const u = dummy(w, 1, 5, 5);
  // o exe testa a pegada na máscara do mapa (0x5513b6 nos dois modos de Unit_CanPlaceAt): o bloqueio vai ao MapRec como a carga o põe
  const block = (x: number, y: number, b: number) => { g.block[g.idx(x, y)] = b; w.exe.mem[MAP_MASK_OFF + y * 256 + x] = exeMaskOf(b); };
  block(20, 22, BLOCK_TERRAIN);
  check(host.teleportation(5, 5, 20, 22) === 1 && u.cx === 5 && u.cy === 5, "terreno bloqueado: 1, não sai do lugar");
  // a borda do mapa (máscara 0x1f) barra todos; o "fora do mapa" e o voador do motor antigo saíram: o exe só lê a máscara da célula (o mapa
  // sintético de 40 × 40 não tem a borda de 8 células dos mapas reais, e o voo é o da máscara: pares 0x5776fd em exe_script.ts)
  block(21, 22, BLOCK_BORDER);
  check(host.teleportation(5, 5, 21, 22) === 1 && u.cx === 5 && u.cy === 5, "borda do mapa: 1, não sai do lugar");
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
