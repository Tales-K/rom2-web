#!/usr/bin/env node
// Agrupa os achados de tools/fuzz/runs/* por assinatura (REGRA|chave) e escreve docs/BUGS.md.
//   node tools/fuzz/report.mjs [--runs tools/fuzz/runs] [--out docs/BUGS.md] [--include-mutants] [--run <pasta> ...]
// O status já escrito no BUGS.md (novo / confirmado / corrigido / falso-positivo / divergência-do-README) é preservado por assinatura.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");

const args = process.argv.slice(2);
const opt = { runs: path.join(HERE, "runs"), out: path.join(ROOT, "docs/BUGS.md"), mutants: false, only: [] };
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--runs") opt.runs = path.resolve(args[++i]);
  else if (args[i] === "--out") opt.out = path.resolve(args[++i]);
  else if (args[i] === "--include-mutants") opt.mutants = true;
  else if (args[i] === "--run") opt.only.push(path.resolve(args[++i]));
  else { console.error(`argumento desconhecido: ${args[i]}`); process.exit(2); }
}

const readJsonl = f => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : []);
const dirs = opt.only.length ? opt.only : fs.existsSync(opt.runs) ? fs.readdirSync(opt.runs).map(d => path.join(opt.runs, d)).filter(d => fs.statSync(d).isDirectory() && !d.endsWith("-replay")) : [];

// status anterior
const prevStatus = new Map();
if (fs.existsSync(opt.out)) {
  const txt = fs.readFileSync(opt.out, "utf8");
  for (const m of txt.matchAll(/<!-- sig: (.+?) -->\n[\s\S]*?\*\*Status:\*\* ([^\n]+)/g)) prevStatus.set(m[1], m[2].trim());
}

const groups = new Map();
let nRuns = 0, nActions = 0, nSec = 0, vSec = 0;
const hit = {};
for (const d of dirs) {
  const mf = path.join(d, "meta.json"), sf = path.join(d, "summary.json");
  if (!fs.existsSync(mf) || !fs.existsSync(sf)) continue;
  const meta = JSON.parse(fs.readFileSync(mf, "utf8"));
  const sum = JSON.parse(fs.readFileSync(sf, "utf8"));
  if (meta.args?.script) continue;                                 // roteiros de validação não contam como exploração
  if (meta.args?.mutant && !opt.mutants) continue;                 // mutantes de validação do fuzzer
  nRuns++; nActions += sum.actions; nSec += sum.wallSec; vSec += sum.virtualSec;
  for (const [k, v] of Object.entries(sum.ruleHits ?? {})) hit[k] = (hit[k] ?? 0) + v;
  const finds = readJsonl(path.join(d, "findings.jsonl"));
  let actions = null;
  for (const f of finds) {
    let g = groups.get(f.sig);
    if (!g) groups.set(f.sig, g = { sig: f.sig, rule: f.rule, key: f.key, title: f.title, severity: f.severity, runs: [], count: 0, best: null });
    g.count += f.count; g.runs.push({ dir: d, f });
    if (!g.best || f.firstAction < g.best.f.firstAction) {
      actions ??= readJsonl(path.join(d, "actions.jsonl"));
      g.best = { dir: d, f, meta, tail: actions.filter(a => a.i <= f.firstAction && a.i > f.firstAction - 6) };
    }
  }
}

const PRIO = { high: "P1", medium: "P2", low: "P3" };
const prioOf = g => (g.rule === "HERO_ATTACK_DROPPED" || g.rule === "HERO_IDLE_WITH_ENEMY" || g.rule === "CURSOR_COVERED" || (g.rule === "SAVE_LOAD_DIFF" && g.severity !== "low") || g.rule === "ITEM_CONSERVATION" ? "P0" : PRIO[g.severity] ?? "P3");
const sorted = [...groups.values()].sort((a, b) => prioOf(a).localeCompare(prioOf(b)) || b.count - a.count);

const rel = p => path.relative(ROOT, p).replace(/\\/g, "/");
const lines = [];
lines.push("# BUGS achados pelo fuzzer (tools/fuzz)", "");
lines.push(`Gerado por \`node tools/fuzz/report.mjs\` em ${new Date().toISOString().slice(0, 16).replace("T", " ")}. ${nRuns} execuções, ${nActions} ações, ${nSec} s reais (${vSec} s de jogo), ${sorted.length} achados únicos.`);
lines.push("Os bugs NÃO são corrigidos pelo fuzzer: só reportados. Prioridade: P0 = quebra a jogabilidade/dados, P1 = erro grave, P2 = médio, P3 = baixo/divergência de documentação. `Status` é preservado ao regerar (edite à mão: novo, confirmado, corrigido, falso-positivo, divergência-do-README).", "");
lines.push("As linhas `KEY_NO_EFFECT` listam teclas do README (jogo de um jogador) sem o efeito esperado; teclas só de multiplayer (W, Ctrl+K, Ctrl+T) não são sondadas (`MP_ONLY_KEYS`, lib/rules.mjs). Em 19/10 (frente HOTKEYS) as 12 teclas achadas nas primeiras rodadas foram implementadas (status `corrigido`). `HERO_ATTACK_DROPPED`/`HERO_IDLE_WITH_ENEMY` com Heal escolhida e ninguém ferido são o comportamento FIEL do original (o mago fica parado, exe 0x56b059): status `falso-positivo`, e as regras agora ignoram esse caso. `SAVE_LOAD_DIFF|fog` é só a contagem de células exploradas (a névoa é recalculada ao carregar).", "");
lines.push("Como reproduzir: `node tools/fuzz/fuzz.mjs --replay <pasta-da-run> --until <ação>` (mesmas ações gravadas) ou refazer a run com a mesma semente (`--seed S --mission M --hero H --max-actions N`; o jogo roda em tempo virtual determinístico). Reduzir: `--minimize <pasta-da-run> --sig <ASSINATURA>`.", "");
lines.push("| Prio | Assinatura | Regra | Ocorrências | Status |", "|---|---|---|---|---|");
for (const g of sorted) lines.push(`| ${prioOf(g)} | \`${g.sig}\` | ${g.title} | ${g.count} (${g.runs.length} run${g.runs.length > 1 ? "s" : ""}) | ${prevStatus.get(g.sig) ?? "novo"} |`);
lines.push("");

let n = 0;
for (const g of sorted) {
  n++;
  const b = g.best, f = b.f, a = b.meta.args;
  lines.push(`## ${n}. [${prioOf(g)}] ${g.title} — \`${g.key}\``, "");
  lines.push(`<!-- sig: ${g.sig} -->`);
  lines.push(`- **Regra violada:** \`${g.rule}\` (${g.title}).`);
  lines.push(`- **Detalhe:** ${f.detail.replace(/\n/g, " ").slice(0, 400)}`);
  lines.push(`- **Cena/herói:** ${f.scene}${f.mission ? ` (missão ${f.mission})` : ""}, herói \`${a.hero}\`${f.tick !== undefined ? `, tique ${f.tick}` : ""}.`);
  lines.push(`- **Passos mínimos para reproduzir:** semente \`${a.seed}\`, ação nº ${f.firstAction} (achado aos ${(f.wallMs / 1000).toFixed(1)} s reais).`);
  lines.push(`  - \`node tools/fuzz/fuzz.mjs --replay ${rel(b.dir)} --until ${f.firstAction}\``);
  lines.push(`  - ou \`node tools/fuzz/fuzz.mjs --scene ${a.scene} --mission ${a.mission} --hero ${a.hero} --seed ${a.seed} --max-actions ${f.firstAction}\``);
  const mini = path.join(b.dir, `minimized-${g.rule}.json`);
  if (fs.existsSync(mini)) {
    const mj = JSON.parse(fs.readFileSync(mini, "utf8"));
    lines.push(`  - sequência mínima (${mj.steps.length} ações, \`${rel(mini)}\`): ${mj.steps.map(s => s.t === "click" ? `click ${s.why ?? ""}@${s.x},${s.y}` : s.t === "key" ? `key ${[...(s.mods ?? []), s.k].join("+")}` : s.t).join(" → ")}`);
  }
  lines.push("- **Trecho do log (últimas ações até o achado):**", "  ```");
  for (const t of b.tail) lines.push(`  #${t.i} ${JSON.stringify(t.a).slice(0, 150)} → ${t.scene ?? ""}${t.hero ? ` hero hp${t.hero.hp} mana${t.hero.mana} (${t.hero.cx},${t.hero.cy}) ${t.hero.order}` : ""}`);
  lines.push("  ```");
  if (f.shot) lines.push(`- **Captura (baixa resolução):** \`${rel(path.join(b.dir, f.shot))}\``);
  if (f.state) lines.push(`- **Estado no achado:** \`${JSON.stringify(f.state).slice(0, 300)}\``);
  lines.push(`- **Status:** ${prevStatus.get(g.sig) ?? "novo"}`, "");
}

fs.mkdirSync(path.dirname(opt.out), { recursive: true });
// a seção "Diverge do original" é do teste diferencial (tools/refcap/diff/run_pair.py): preservada entre os marcadores
const prevText = fs.existsSync(opt.out) ? fs.readFileSync(opt.out, "utf8") : "";
const diffBlock = prevText.match(/<!-- DIFF-FUZZ:BEGIN -->[\s\S]*<!-- DIFF-FUZZ:END -->/);
if (diffBlock) lines.push("", diffBlock[0]);
fs.writeFileSync(opt.out, lines.join("\n"));
console.log(`[report] ${rel(opt.out)}: ${sorted.length} achados únicos de ${nRuns} runs (${nActions} ações, ${nSec} s)`);
const top = Object.entries(hit).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${k}=${v}`).join(", ");
console.log(`[report] regras que mais dispararam (ocorrências brutas): ${top}`);
console.log(`[report] por regra (únicos): ` + Object.entries(sorted.reduce((o, g) => (o[g.rule] = (o[g.rule] ?? 0) + 1, o), {})).map(([k, v]) => `${k}=${v}`).join(", "));
