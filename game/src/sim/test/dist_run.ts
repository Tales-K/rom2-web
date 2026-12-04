/**
 * Etapa D do LAB no NOSSO motor: o mesmo caso isolado de tools/refcap/trace/dist_melee.py (herói padrão da missão 10 contra uma
 * unidade do mapa, vida do alvo reposta depois de cada golpe) — distribuição do dano por golpe e taxa de erro. Rodar em game/:
 *   npx tsx src/sim/test/dist_run.ts --mission 10 --type 75 --at 27,42 --secs 150 [--seed 7]
 */
import { defaultHero } from "../../mission/setup";
import { TICKS_PER_SEC } from "../types";
import { loadData, proc, run, startRun } from "./loader";

const args = proc.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1]! : d; };

async function main(): Promise<void> {
  const r = startRun(await loadData(Number(opt("mission", "10"))), defaultHero());
  const w = r.b.world, h = r.b.hero;
  if (args.includes("--seed")) w.rng.state = Number(opt("seed", "7"));
  const type = Number(opt("type", "75"));
  const [ax, ay] = opt("at", "27,42").split(",").map(Number) as [number, number];
  const t = w.units.filter(v => v.typeId === type).sort((a, b) => Math.hypot(a.cx - ax, a.cy - ay) - Math.hypot(b.cx - ax, b.cy - ay))[0]!;
  w.teleport(h, t.cx - 1, t.cy);
  w.command(h, { type: "attack", target: t.id });
  const hits: number[] = [];
  let swings = 0;
  // um golpe = o evento "attack" do adaptador da sub-ação 1 (World.hookStrikeBorn), no passo em que nasce
  const step = w.step.bind(w);
  w.step = () => { step(); for (const e of w.events) if (e.type === "attack" && e.unit === h.id && e.target === t.id) swings++; };
  run(r, Math.round(Number(opt("secs", "150")) * TICKS_PER_SEC), () => {
    if (t.hp < t.maxHp) { hits.push(t.maxHp - t.hp); t.hp = t.maxHp; }
    if (h.hp < h.maxHp / 2) h.hp = h.maxHp;
    if (h.order.type !== "attack") w.command(h, { type: "attack", target: t.id });
  });
  const n = hits.length, mean = n ? hits.reduce((a, b) => a + b, 0) / n : 0;
  console.log(JSON.stringify({ target: t.stats.name, hits: n, swings, misses: swings - n, hitsPerSec: Math.round(n / Number(opt("secs", "150")) * 100) / 100, mean: Math.round(mean * 100) / 100, min: Math.min(...hits), max: Math.max(...hits),
    heroDamage: h.stats.damage, heroAttack: h.stats.attack, targetDefense: t.stats.defense, targetAbsorption: t.stats.absorption,
    hist: hits.reduce((m: Record<number, number>, v) => { m[v] = (m[v] ?? 0) + 1; return m; }, {}) }));
}
void main();
