/**
 * Traço de telemetria do NOSSO motor (mesmo formato do original; notes/telemetry.md). Rodar em game/:
 *   npx tsx src/sim/test/trace_run.ts --mission 10 --secs 20 --out ../refs/trace/m10_ours.jsonl [--seed 12345] [--orders orders.json]
 * `--orders`: [{"sec": s | "tick": tiqueDoOriginal, "unit": "hero" | {"type": t, "at": [x, y]}, "move": [x, y]}] — o mesmo arquivo do
 * orig_trace.py (o tique do original vira segundos por EXE_TPS = 16).
 */
import { defaultHero } from "../../mission/setup";
import { EXE_TPS } from "../spells";
import { TICKS_PER_SEC } from "../types";
import { traceFrame } from "../trace";
import { loadData, proc, run, startRun } from "./loader";

const { writeFileSync, readFileSync, mkdirSync } = proc.getBuiltinModule("node:fs") as {
  writeFileSync(p: string, d: string): void; readFileSync(p: string, e: "utf8"): string; mkdirSync(p: string, o: { recursive: boolean }): void;
};
const { dirname } = proc.getBuiltinModule("node:path") as { dirname(p: string): string };

const args = proc.argv.slice(2);
const opt = (k: string, d?: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
type Ref = "hero" | { type: number; at: [number, number] };
interface Order { sec?: number; tick?: number; t16?: number; unit: Ref; move?: [number, number]; attack?: Ref | number; ours?: { unit?: Ref; attack?: Ref }; }

async function main(): Promise<void> {
  const id = Number(opt("mission", "10"));
  const secs = Number(opt("secs", "20"));
  const out = opt("out", `../refs/trace/m${id}_ours.jsonl`)!;
  const r = startRun(await loadData(id), defaultHero());
  const w = r.b.world;
  const seed = opt("seed");
  if (seed !== undefined) w.rng.state = Number(seed);
  const orders: Order[] = opt("orders") ? JSON.parse(readFileSync(opt("orders")!, "utf8")) : [];
  const due = orders.map(o => ({ o, at: Math.round((o.sec ?? (o.t16 ?? o.tick ?? 0) / EXE_TPS) * TICKS_PER_SEC) })).sort((a, b) => a.at - b.at);
  const lines: string[] = [];
  run(r, Math.round(secs * TICKS_PER_SEC), t => {
    // unidades do original são referidas por id do servidor; aqui por "hero" ou {type, at} (bloco `ours` do pedido)
    const find = (ref: Ref | number | undefined) => ref === "hero" ? r.b.hero : ref && typeof ref === "object"
      ? w.units.filter(v => v.typeId === ref.type).sort((a, b) => Math.hypot(a.cx - ref.at[0], a.cy - ref.at[1]) - Math.hypot(b.cx - ref.at[0], b.cy - ref.at[1]))[0]
      : undefined;
    while (due.length && due[0]!.at <= t) {
      const { o } = due.shift()!;
      const u = find(o.ours?.unit ?? o.unit);
      const tgt = find(o.ours?.attack ?? o.attack);
      if (u && o.move) w.command(u, { type: "move", x: o.move[0], y: o.move[1] });
      if (u && tgt) w.command(u, { type: "attack", target: tgt.id });
    }
    lines.push(JSON.stringify(traceFrame(w)));
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, lines.join("\n") + "\n");
  console.log(`ok: ${lines.length} quadros em ${out}`);
}
void main();
