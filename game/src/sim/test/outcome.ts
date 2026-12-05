/**
 * O desfecho da missão pelo servidor (F5; sim/exe/outcome.ts, 0x4f856a/0x4f8922/0x4f8967): o "Mission Complete"/"Mission Fail" do
 * script só mexe nos contadores do mundo (+0xbe0c, +0xbe14) e o estado +0x40 do jogador humano sai 1×/s, no tique em que o relógio de
 * 16/s fica ≡ 0xf (oráculo m30: Complete no relógio 7 → +0x40 = 1 no 15; +0xbe14 = 7 no 31 → +0x40 = 7 no 47, por cima do Complete).
 * A morte consumada do herói/Igles/Dina (Unit_Die 0x510a70) escreve o +0x40 na hora (2/3/4); o herói só caído (+0x13c ≠ 0) dá 2 no
 * próximo ≡ 0xf. Uso: npx tsx src/sim/test/outcome.ts
 */
import { defaultHero } from "../../mission/setup";
import { TICK_MS } from "../types";
import { loadData, proc, run, startRun, type Run } from "./loader";

let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log(`  ok   ${msg}`); } else { failures++; console.log(`  FALHOU: ${msg}`); }
}

const data = await loadData(30);
const start = (): Run => startRun(data, defaultHero(), undefined, { companions: [10002] });
const player = (r: Run) => r.b.world.exePlayer(r.b.world.humanPlayer);
const clock = (r: Run): number => ((r.b.world.absClock16() % 16) + 16) % 16;
/** avança até o +0x40 do jogador mudar (no máx. n tiques); devolve o relógio de 16/s do tique em que mudou */
function untilState(r: Run, n = 200): number | undefined {
  const p = player(r), s0 = p.f40 & 0xff;
  for (let i = 0; i < n; i++) {
    r.b.world.step(); r.b.runtime?.update(TICK_MS / 1000); r.b.world.events.length = 0; r.ticks++;
    if ((p.f40 & 0xff) !== s0) return clock(r);
  }
  return undefined;
}

console.log("\n=== Desfecho da missão (0x4f856a) ===");
{
  const r = start();
  run(r, 10);
  check((player(r).f41 & 0xff) === 1 && (player(r).f40 & 0xff) === 0, "jogador humano: +0x41 = 1, +0x40 = 0 em jogo");
  r.b.host.missionComplete();
  check(r.b.world.exeWorld.fbe0c === 1 && !r.outcome, "Mission Complete do script: só +0xbe0c = 1 (0x577cb0), sem desfecho na hora");
  const c = untilState(r);
  check(c === 15 && (player(r).f40 & 0xff) === 1 && r.outcome?.ok === true, `Complete resolvido no relógio ≡ 0xf (${c}), +0x40 = 1`);
  check(r.b.runtime?.outcome?.result === "complete", "o runtime anota o Complete do servidor");
  r.b.host.missionFail(7);
  const c2 = untilState(r);
  check(c2 === 15 && (player(r).f40 & 0xff) === 7, `Fail depois do Complete: +0xbe14 = 7 vence no ≡ 0xf seguinte (${c2}, +0x40 = ${player(r).f40})`);
  const o = r.b.runtime?.outcome;
  check(o?.result === "fail" && o.cause === 7, `o runtime anota a falha 7 (${JSON.stringify(o)})`);
  r.b.host.missionFail(9);
  check(untilState(r, 40) === undefined && (player(r).f40 & 0xff) === 7, "com +0x40 ≥ 2 o servidor não muda mais");
}
{
  const r = start();
  run(r, 10);
  const igles = r.b.host.units.get(10002)!;
  r.b.world.kill(igles, r.b.hero);
  check((player(r).f40 & 0xff) === 3 && r.outcome?.ok === false && r.outcome.cause === 3, `Igles morto: +0x40 = 3 na morte consumada (0x510a70; ${JSON.stringify(r.outcome)})`);
}
{
  const r = start();
  run(r, 10);
  r.b.world.kill(r.b.hero);
  check((player(r).f40 & 0xff) === 2 && r.outcome?.cause === 2, `herói morto: +0x40 = 2 na morte consumada (${JSON.stringify(r.outcome)})`);
}
{
  const r = start();
  run(r, 10);
  const h = r.b.hero;
  r.b.world.damage(undefined, h, h.hp + 3);
  check(!r.outcome, "golpe que derruba o herói: sem desfecho na hora");
  const c = untilState(r, 40);
  check(c === 15 && (h.rec.f13c & 0xff) !== 0 && h.rec.act !== 0x10 && (player(r).f40 & 0xff) === 2 && r.outcome?.cause === 2,
    `herói caído (+0x13c = ${h.rec.f13c & 0xff}, sem a morte consumada): +0x40 = 2 no ≡ 0xf (${c}; ${JSON.stringify(r.outcome)})`);
}

console.log(`\n${passes} ok, ${failures} falha(s)`);
if (failures) proc.exitCode = 1;
