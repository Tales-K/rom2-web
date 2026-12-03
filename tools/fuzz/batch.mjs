#!/usr/bin/env node
// Roda várias execuções do fuzzer em sequência (processos separados) e resume. Uso:
//   node tools/fuzz/batch.mjs --duration 300 --matrix 10:mage,10:warrior,20:mageress [--seed0 100] [--parallel 1] [--extra "--mutant x"]
// `--matrix` = lista missao:heroi (o herói aceita warrior|warrioress|mage|mageress). A semente de cada execução é seed0 + posição.
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2);
const o = { duration: 300, matrix: "10:mage", seed0: 100, parallel: 1, extra: "", scene: "mission" };
for (let i = 0; i < a.length; i++) { const k = a[i].replace(/^--/, ""); if (k in o) o[k] = typeof o[k] === "number" ? Number(a[++i]) : a[++i]; else throw new Error(`argumento desconhecido: ${a[i]}`); }
const jobs = o.matrix.split(",").map((m, i) => { const [mission, hero] = m.split(":"); return { mission, hero, seed: o.seed0 + i }; });
const results = [];
async function run(j) {
  const dir = path.join(HERE, "runs", `batch-${Date.now() % 1e7}-${j.seed}`);
  const args = [path.join(HERE, "fuzz.mjs"), "--scene", o.scene, "--mission", j.mission, "--hero", j.hero, "--seed", String(j.seed), "--duration", String(o.duration), "--out", dir, "--quiet", ...o.extra.split(" ").filter(Boolean)];
  await new Promise(res => { const p = spawn(process.execPath, args, { stdio: ["ignore", "inherit", "inherit"] }); p.on("exit", res); });
  const sf = path.join(dir, "summary.json");
  const s = fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf, "utf8")) : null;
  results.push({ ...j, dir, s });
  console.log(`[batch] missão ${j.mission} ${j.hero} semente ${j.seed}: ${s ? `${s.actions} ações, ${s.virtualSec} s de jogo, ${s.uniqueFindings} achados (${Object.entries(s.ruleHits).map(([k, v]) => k + "=" + v).join(" ")})` : "sem resumo (falhou)"}`);
}
const queue = [...jobs];
await Promise.all(Array.from({ length: Math.max(1, o.parallel) }, async () => { for (let j; (j = queue.shift());) await run(j); }));
console.log(`[batch] total: ${results.reduce((x, r) => x + (r.s?.actions ?? 0), 0)} ações, ${results.reduce((x, r) => x + (r.s?.virtualSec ?? 0), 0)} s de jogo`);
