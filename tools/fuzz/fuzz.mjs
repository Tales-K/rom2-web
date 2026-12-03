#!/usr/bin/env node
// FUZZER do rework web de Allods 2 / Rage of Mages II: um "macaco" com semente que joga pelo navegador (mouse e teclado reais via
// puppeteer-core + Chrome/Edge instalado, tempo virtual determinístico) e confere regras de sanidade a cada ~0,5 s de jogo.
// Zero LLM ao rodar. Ver tools/fuzz/README.md.
//
//   node tools/fuzz/fuzz.mjs [--scene mission|town|shop|inn|menu|globalmap|chargen|briefing] [--mission 10] [--hero mage]
//                            [--duration 300] [--seed 1] [--max-actions N] [--mutant nome] [--stop-on REGRA] [--no-macros] [--realtime] [--headful]
//   node tools/fuzz/fuzz.mjs --script roteiro.json [...]     (passos fixos em vez do macaco)
//   node tools/fuzz/fuzz.mjs --replay <pasta-da-run> [--until N] [--sig ASSINATURA]
//   node tools/fuzz/fuzz.mjs --minimize <pasta-da-run> [--sig ASSINATURA] [--trials 60]
//
// --hero: warrior|warrioress|mage|mageress (também guerreiro|guerreira|mago|maga). --duration em segundos de relógio real.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Session, ROOT, sleep } from "./lib/session.mjs";
import { Rng } from "./lib/rng.mjs";
import { RULES, RULE_TITLES, consoleFinding, params, TPS } from "./lib/rules.mjs";
import { plan, resolve, probeKey, probeEsc, probeSaveLoad, conservationBefore, conservationAfter } from "./lib/actions.mjs";
import { MUTANTS } from "./lib/mutants.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HEROES = { warrior: 1, guerreiro: 1, warrioress: 2, guerreira: 2, mageress: 3, maga: 3, mage: 4, mago: 4 };
const FREE_ROAM = new Set(["town", "shop", "inn", "globalmap", "menu", "chargen", "briefing", "mission", "fame"]);

function parseArgs(argv) {
  const o = { scene: "mission", mission: 10, hero: "mage", duration: 120, seed: 1, url: "http://127.0.0.1:5173/", macros: true, chunk: 15 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => argv[++i];
    switch (k) {
      case "--scene": o.scene = v(); break;
      case "--mission": o.mission = Number(v()); break;
      case "--hero": o.hero = v(); break;
      case "--duration": o.duration = Number(v()); break;
      case "--seed": o.seed = Number(v()); break;
      case "--max-actions": o.maxActions = Number(v()); break;
      case "--url": o.url = v(); break;
      case "--browser": o.browser = v(); break;
      case "--mutant": o.mutant = v(); break;
      case "--no-macros": o.macros = false; break;
      case "--realtime": o.realtime = true; break;
      case "--headful": o.headful = true; break;
      case "--chunk": o.chunk = Number(v()); break;
      case "--out": o.out = path.resolve(v()); break;
      case "--replay": o.replay = path.resolve(v()); break;
      case "--until": o.until = Number(v()); break;
      case "--inspect": o.inspect = true; break;
      case "--sig": o.sig = v(); break;
      case "--minimize": o.minimize = path.resolve(v()); break;
      case "--trials": o.trials = Number(v()); break;
      case "--quiet": o.quiet = true; break;
      case "--stop-on": o.stopOn = v(); break;
      case "--script": o.script = path.resolve(v()); break;
      case "--verbose": o.verbose = true; break;
      case "-h": case "--help": console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter(l => l.startsWith("//")).join("\n")); process.exit(0);
      default: throw new Error(`argumento desconhecido: ${k}`);
    }
  }
  if (!(o.hero in HEROES)) throw new Error(`--hero inválido: ${o.hero}`);
  return o;
}

const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

function codeStamp() {
  let n = 0, mt = 0;
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.ts$/.test(e.name)) { n++; mt = Math.max(mt, fs.statSync(p).mtimeMs); } } };
  try { walk(path.join(ROOT, "game/src")); } catch { /* sem fonte */ }
  return { files: n, newest: new Date(mt).toISOString() };
}

class Fuzzer {
  constructor(opts, dir) {
    this.opts = opts; this.dir = dir;
    this.rng = new Rng(opts.seed);
    this.session = new Session(opts);
    this.i = 0; this.last = null; this.prev = null;
    this.found = new Map();
    this.memories = new Map();
    this.ctx = { expect: null, mouseMoved: false, wall: 0, frames: 0, simSec: 0, mem: id => this.mem(id) };
    this.pool = { items: [], units: [] };
    this.actLog = null; this.findLog = null;
    this.vframes = 0;
    this.stats = { actions: 0, byType: {}, ruleHits: {}, reenters: 0, reloads: 0 };
    this.sceneKey = "";
    this.inCleanup = false;
    this.entry = null;
  }

  mem(id) { let m = this.memories.get(id); if (!m) this.memories.set(id, m = {}); return m; }
  resetMem() { this.memories.clear(); this.ctx.expect = null; }

  openLogs() {
    fs.mkdirSync(path.join(this.dir, "shots"), { recursive: true });
    this.actLog = fs.createWriteStream(path.join(this.dir, "actions.jsonl"), { flags: "a" });
    this.findLog = fs.createWriteStream(path.join(this.dir, "findings.jsonl"), { flags: "a" });
  }
  closeLogs() { this.actLog?.end(); this.findLog?.end(); }

  // ------------------------------------------------------------------ achados
  finding(rule, key, detail, extra = {}) {
    const info = RULE_TITLES[rule] ?? { title: rule, severity: "low" };
    const sig = `${rule}|${key}`;
    this.stats.ruleHits[rule] = (this.stats.ruleHits[rule] ?? 0) + 1;
    const prevRec = this.found.get(sig);
    if (prevRec) { prevRec.count++; prevRec.lastAction = this.i; return prevRec; }
    const s = this.last, m = s?.mission;
    const rec = {
      sig, rule, key, severity: extra.severity ?? info.severity, title: info.title, detail, count: 1, firstAction: this.i, lastAction: this.i,
      scene: s?.scene, mission: m?.id ?? this.entry?.mission, hero: this.entry?.hero, tick: m?.tick, seed: this.opts.seed, mutant: this.opts.mutant ?? null,
      wallMs: Date.now() - this.t0,
      state: m?.ready ? { hero: pick(m.hero, ["hp", "maxHp", "mana", "maxMana", "cx", "cy", "state", "order", "selSpell", "range"]), mode: m.mode, spell: m.spell, windows: m.windows, cursor: m.cursor ? { ...m.cursor, above: m.cursor.above } : null } : { scene: s?.scene, modal: s?.modalDepth },
    };
    this.found.set(sig, rec);
    const file = `shots/${String(this.found.size).padStart(3, "0")}-${rule}.jpg`;
    rec.shot = file;
    this.findLog?.write(JSON.stringify(rec) + "\n");
    if (this.opts.stopOn && (rule === this.opts.stopOn || sig === this.opts.stopOn)) this.stopNow = true;
    if (!this.opts.quiet) console.log(`  [ACHADO #${this.found.size}] ${sig} @ação ${this.i} (${((Date.now() - this.t0) / 1000).toFixed(1)} s): ${detail.slice(0, 160)}`);
    if (this.dir) this.session.screenshot(path.join(this.dir, file)).catch(() => {});
    return rec;
  }

  // ------------------------------------------------------------------ observação (avança quadros e confere regras)
  async observe(frames) {
    let left = Math.max(1, Math.round(frames));
    while (left > 0) {
      const n = Math.min(this.opts.chunk, left);
      left -= n;
      let r;
      try { r = await this.session.stepState(n); }
      catch (e) {
        if (e.reloaded) throw e;
        this.finding("FREEZE", this.last?.scene ?? "?", `página sem resposta em ${n} quadros: ${String(e.message).slice(0, 160)}`);
        const err = new Error("página sem resposta"); err.fatal = true; throw err;
      }
      this.vframes += n;
      this.process(r, n);
      if (this.last.switching || this.last.pending) { await this.session.settleScene(); }
    }
  }

  process(r, n) {
    const s = r.st;
    if (!s) return;
    const m = s.mission;
    const key = `${s.scene}#${m?.inst ?? 0}`;
    if (key !== this.sceneKey) { this.sceneKey = key; this.resetMem(); }
    else if (m?.ready && this.last?.mission?.ready && m.tick < this.last.mission.tick) this.resetMem();
    this.prev = this.last; this.last = s;
    const c = this.ctx;
    c.wall = this.session.virtual ? r.wall : r.real; c.frames = n; c.simSec = m?.ready ? m.tick / TPS : this.vframes / 30;
    for (const rule of RULES) {
      let res = null;
      try { res = rule.check(s, c); } catch (e) { this.finding("PROBE_ERROR", `regra ${rule.id}`, `erro na regra ${rule.id}: ${e.stack?.split("\n").slice(0, 2).join(" ")}`); }
      if (res) this.finding(rule.id, res.key, res.detail);
    }
    for (const cl of this.session.drainConsole()) {
      const f = consoleFinding(cl);
      if (f) this.finding(f.rule, f.key, f.detail, { severity: f.severity });
    }
  }

  async sample() { const r = await this.session.stepState(1); this.vframes += 1; this.process(r, 1); return this.last; }

  // ------------------------------------------------------------------ entrada
  async setup(entry) {
    this.entry = entry;
    const s = this.session;
    const t0 = Date.now();
    if (!s.page || entry.fresh !== false) {
      await s.open();
      if (this.opts.mutant) {
        const mu = MUTANTS[this.opts.mutant];
        if (!mu) throw new Error(`mutante desconhecido: ${this.opts.mutant}`);
        await s.page.evaluateOnNewDocument(mu);
        await s.page.evaluate(mu);   // esta página já carregou: injeta também agora
      }
    }
    this.ctx.mouseMoved = false;
    const hero = await s.makeHero(entry.win, "Fuzz");
    entry.heroInfo = hero;
    const params = entry.scene === "mission" || entry.scene === "briefing" ? { id: entry.mission } : ["shop", "inn", "town"].includes(entry.scene) ? { town: entry.town ?? 1 } : undefined;
    if (entry.scene !== "town") await s.go(entry.scene, params);
    await s.step(5);
    if (entry.scene === "mission") {
      this.pool = await s.eval(() => {
        const d = window.__mission?.data ?? {};
        const items = [...new Set(Object.values(d.items ?? {}).map(i => i && i.name).filter(n => typeof n === "string" && n && !/[#]/.test(n)))].sort();
        const units = [...new Set(Object.values(d.templates ?? {}).filter(t => t && t.health < 600).map(t => t.template).filter(n => typeof n === "string" && n && !/\./.test(n)))].sort();
        return { items, units };
      });
    }
    this.resetMem();
    this.sceneKey = "";
    await this.sample();
    await this.observe(6);
    // fala de abertura da missão: o jogador fecha com Espaço (a simulação fica parada enquanto ela está aberta)
    for (let k = 0; k < 14 && this.last?.mission?.ready && this.last.mission.windows.dialog; k++) { await s.key(" "); await this.observe(12); }
    this.setupMs = Date.now() - t0;
  }

  async reenter(reason) {
    this.stats.reenters++;
    const e = { t: "enter", ...this.entryParams(), reason, fresh: true };
    await this.runAction(e);
  }
  entryParams() { const e = this.entry; return { scene: e.scene, mission: e.mission, win: e.win, town: e.town }; }

  /** fecha janelas e cancela modos (sem acusar nada): deixa o jogo num estado limpo para a próxima sonda */
  async cleanup(force = false) {
    for (let i = 0; i < 5; i++) {
      const s = this.last;
      if (!s) return;
      if (s.modalDepth > 0 || s.mission?.mode || s.mission?.windows?.console || s.mission?.windows?.dragging) { await this.session.key("Escape"); await this.observe(8); } else break;
    }
    if (force && this.last?.modalDepth > 0) this.needReenter = "janela presa";
  }

  async execPrimitive(a) {
    const S = this.session;
    switch (a.t) {
      case "click": await S.click(a.x, a.y, a.b, a.mods); this.ctx.mouseMoved = true; break;
      case "move": await S.moveTo(a.x, a.y); this.ctx.mouseMoved = true; break;
      case "drag": await S.drag(a.x0, a.y0, a.x1, a.y1); this.ctx.mouseMoved = true; break;
      case "key": await S.key(a.k, a.mods ?? []); break;
      case "hold": await S.page.keyboard.down(a.k); try { await this.observe(a.f ?? 20); } finally { await S.page.keyboard.up(a.k); } break;
      case "cheat": await S.key("Enter"); await S.type(a.text); await S.step(1); await S.key("Enter"); break;
      case "poke": await S.eval(o => window.__qa.poke(o), a.o); break;
      case "wait": break;
    }
  }

  async runAction(a) {
    const S = this.session;
    this.i++;
    this.stats.actions++;
    this.stats.byType[a.t] = (this.stats.byType[a.t] ?? 0) + 1;
    const keepExpect = a.t === "wait" || a.t === "move";
    if (!keepExpect) this.ctx.expect = null;
    if (a.expect) this.ctx.expect = { ...a.expect, tick: this.last?.mission?.tick ?? 0 };
    const tA = Date.now();
    const cons = a.conserve ? conservationBefore(this) : null;
    const f0 = this.findingsSoFar();
    let err = null;
    try {
      switch (a.t) {
        case "enter": await this.setup({ ...a, fresh: a.fresh !== false }); break;
        case "probe_esc": await probeEsc(this); break;
        case "probe_key": await probeKey(this, a); break;
        case "saveload": await probeSaveLoad(this, a); break;
        default: await this.execPrimitive(a);
      }
      if (!["enter", "probe_esc", "probe_key", "saveload", "hold"].includes(a.t)) await this.observe(a.f ?? 10);
      if (cons) conservationAfter(this, cons);
    } catch (e) {
      err = e;
      if (e.reloaded || /Execution context was destroyed|Target closed|Session closed|detached|Navigating frame/i.test(String(e))) { this.stats.reloads++; this.needReenter = "recarga da página (HMR)"; }
      else if (e.fatal) this.needReenter = "página sem resposta";
      else { this.finding("PROBE_ERROR", `exec ${a.t}`, `erro ao executar ${a.t}: ${String(e.stack || e).split("\n").slice(0, 3).join(" ")}`); this.needReenter = `erro ${a.t}`; }
    }
    this.lastAction = a;
    const m = this.last?.mission;
    const line = { i: this.i, ms: Date.now() - tA, a, n: this.findingsSoFar() - f0, vt: Math.round(this.vframes * 100 / 3) / 100, tick: m?.tick, scene: this.last?.scene,
      hero: m?.ready ? { hp: Math.round(m.hero.hp), mana: Math.round(m.hero.mana), cx: m.hero.cx, cy: m.hero.cy, order: m.hero.order } : undefined, err: err ? String(err.message).slice(0, 120) : undefined };
    this.actLog?.write(JSON.stringify(line) + "\n");
    if (this.opts.verbose) console.log(JSON.stringify(line));
  }
  findingsSoFar() { return Object.values(this.stats.ruleHits).reduce((x, y) => x + y, 0); }

  /** o jogo saiu da cena alvo (clicou em "Exit to Main Menu", fim da missão...) ou travou: recomeça */
  shouldReenter() {
    if (this.needReenter) { const r = this.needReenter; this.needReenter = null; return r; }
    const s = this.last, e = this.entry;
    if (!s || !e) return null;
    if (e.scene === "mission") {
      if (s.scene !== "mission") return `saiu da missão (cena ${s.scene})`;
      if (s.mission?.ready && s.mission.ended && (this.endedCount ?? 0) > 2) { this.endedCount = 0; return "missão encerrada"; }
      if (s.mission?.ready && !s.mission.hero.alive && (this.deadCount = (this.deadCount ?? 0) + 1) > 12) { this.deadCount = 0; return "herói morto"; }
      return null;
    }
    if (!FREE_ROAM.has(s.scene)) return `cena ${s.scene} fora do passeio`;
    return null;
  }

  // ------------------------------------------------------------------ laço principal
  async run() {
    this.t0 = Date.now();
    this.openLogs();
    const win = HEROES[this.opts.hero];
    const meta = {
      tool: "tools/fuzz", started: new Date().toISOString(), args: this.opts, code: codeStamp(), rules: RULES.map(r => r.id), params,
    };
    await this.session.launch();
    meta.browser = this.session.version; meta.exe = this.session.exe;
    fs.writeFileSync(path.join(this.dir, "meta.json"), JSON.stringify(meta, null, 1));
    if (!this.opts.quiet) console.log(`[fuzz] ${this.session.version}; run ${path.relative(ROOT, this.dir)}; cena ${this.opts.scene}${this.opts.scene === "mission" ? " " + this.opts.mission : ""}; herói ${this.opts.hero}; semente ${this.opts.seed}${this.opts.mutant ? "; mutante " + this.opts.mutant : ""}`);
    try {
      await this.runAction({ t: "enter", scene: this.opts.scene, mission: this.opts.mission, win, town: 1, fresh: true, reason: "início" });
      if (this.opts.script) {
        // roteiro fixo (passos abstratos ou concretos em JSON): usado para validar regras e como regressão
        const steps = JSON.parse(fs.readFileSync(this.opts.script, "utf8"));
        for (const st of Array.isArray(steps) ? steps : steps.steps) { const a = await resolve(this, st); if (a) await this.runAction(a); }
      } else while (Date.now() - this.t0 < this.opts.duration * 1000 && (!this.opts.maxActions || this.i < this.opts.maxActions) && !this.stopNow) {
        const why = this.shouldReenter();
        if (why) { if (!this.opts.quiet && this.opts.verbose) console.log(`  [reentrada] ${why}`); await this.runAction({ t: "enter", ...this.entryParams(), reason: why, fresh: true }); continue; }
        const steps = this.opts.macros ? plan(this) : [plan(this)[0]];
        for (const st of steps) {
          if (Date.now() - this.t0 >= this.opts.duration * 1000 || this.stopNow) break;
          const a = await resolve(this, st);
          if (!a) continue;
          await this.runAction(a);
          if (this.needReenter || this.shouldReenterNow()) break;
        }
      }
    } finally {
      this.summary = await this.finish(meta);
    }
    return this.summary;
  }
  shouldReenterNow() { const s = this.last; return !!s && this.entry?.scene === "mission" && s.scene !== "mission"; }

  async finish(meta) {
    const wall = (Date.now() - this.t0) / 1000;
    const rec = [...this.found.values()];
    const summary = {
      wallSec: Math.round(wall), actions: this.stats.actions, actionsPerSec: Math.round(this.stats.actions / Math.max(1, wall) * 10) / 10,
      virtualSec: Math.round(this.vframes / 30), byType: this.stats.byType, reenters: this.stats.reenters, reloads: this.stats.reloads,
      ruleHits: this.stats.ruleHits, uniqueFindings: rec.length,
      findings: rec.map(r => ({ sig: r.sig, severity: r.severity, count: r.count, firstAction: r.firstAction, firstAtSec: Math.round(r.wallMs / 100) / 10 })),
    };
    fs.writeFileSync(path.join(this.dir, "summary.json"), JSON.stringify({ ...meta, finished: new Date().toISOString(), ...summary }, null, 1));
    this.closeLogs();
    await this.session.close();
    if (!this.opts.quiet) console.log(`[fuzz] fim: ${summary.actions} ações em ${summary.wallSec} s (${summary.virtualSec} s de jogo), ${rec.length} achados únicos; ${path.relative(ROOT, this.dir)}`);
    return summary;
  }
}

function pick(o, keys) { const r = {}; for (const k of keys) r[k] = o?.[k]; return r; }

// ------------------------------------------------------------------ replay / minimização
function readRun(dir) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8"));
  const actions = fs.readFileSync(path.join(dir, "actions.jsonl"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
  const findings = fs.existsSync(path.join(dir, "findings.jsonl")) ? fs.readFileSync(path.join(dir, "findings.jsonl"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  return { meta, actions, findings };
}

/** reexecuta as ações gravadas (sem o planejador); devolve os achados. `stopSig`: para assim que a assinatura aparecer. */
async function replayActions(opts, actions, outDir, stopSig, shared, keep) {
  const o = { ...opts, quiet: true };
  const F = new Fuzzer(o, outDir);
  F.t0 = Date.now();
  if (outDir) F.openLogs();
  if (shared) F.session = shared;     // reutiliza o navegador entre tentativas
  else await F.session.launch();
  F.session.opts = o;
  try {
    for (const a of actions) {
      await F.runAction(a.t === "enter" ? { ...a, fresh: true } : a);
      if (stopSig && F.found.has(stopSig)) break;
    }
  } finally {
    if (outDir) F.closeLogs();
    if (!shared && !keep) await F.session.close();
  }
  return F;
}

async function doReplay(opts) {
  const { meta, actions, findings } = readRun(opts.replay);
  const ro = { ...meta.args, ...pickDefined({ mutant: opts.mutant, browser: opts.browser, url: opts.url, quiet: false }) };
  const n = opts.until ?? actions.length;
  const list = actions.slice(0, n).map(x => x.a);
  const out = path.join(opts.replay + "-replay");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "meta.json"), JSON.stringify({ replayOf: opts.replay, until: n, ...meta }, null, 1));
  console.log(`[replay] ${list.length} ações de ${path.relative(ROOT, opts.replay)} (semente ${meta.args.seed})`);
  const F = await replayActions(ro, list, out, opts.sig, undefined, opts.inspect);
  const got = [...F.found.values()].map(r => r.sig);
  const orig = findings.filter(f => f.firstAction <= n).map(f => f.sig);
  const L = F.last, LM = L?.mission;
  console.log(`[replay] estado final: cena ${L?.scene}, modal ${L?.modalDepth}, tick ${LM?.tick}, janelas ${JSON.stringify(LM?.windows)}, pausa ${JSON.stringify(LM?.paused)}`);
  console.log(`[replay] achados na reexecução: ${got.length ? got.join(", ") : "(nenhum)"}`);
  console.log(`[replay] achados originais até a ação ${n}: ${orig.length ? orig.join(", ") : "(nenhum)"}`);
  if (opts.inspect) {
    const tg = await F.session.eval(() => window.__qa.targets().map(t => `${t.label}@${t.x},${t.y}`));
    console.log(`[inspect] alvos clicáveis: ${tg.join(" | ").slice(0, 1500)}`);
    await F.session.screenshot(path.join(out, "final.jpg"), 0.8);
    console.log(`[inspect] captura: ${path.relative(ROOT, path.join(out, "final.jpg"))}`);
    await F.session.close();
  }
  const missing = orig.filter(s => !got.includes(s));
  console.log(missing.length ? `[replay] NÃO reproduzidos: ${missing.join(", ")}` : "[replay] todos os achados originais reproduzidos");
}

const pickDefined = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

async function doMinimize(opts) {
  const { meta, actions, findings } = readRun(opts.minimize);
  const target = opts.sig ? findings.find(f => f.sig === opts.sig) : findings.find(f => f.rule !== "FREEZE") ?? findings[0];
  if (!target) { console.log("[minimize] a run não tem achados"); return; }
  const idx = target.lastAction !== undefined ? target.firstAction : target.firstAction;
  const all = actions.map(x => x.a);
  // ações 1..idx (índice 1-based no log); a primeira é o "enter" e fica fixa. Todas as 'enter' seguintes são reentradas (reiniciam o jogo).
  let lastEnter = 0;
  for (let k = 0; k < idx; k++) if (all[k].t === "enter") lastEnter = k;
  const head = [all[lastEnter]];
  let body = all.slice(lastEnter + 1, idx);
  const ro = { ...meta.args, quiet: true, ...pickDefined({ mutant: opts.mutant, browser: opts.browser, url: opts.url }) };
  const maxTrials = opts.trials ?? 60;
  const shared = new Session(ro);
  await shared.launch();
  let trials = 0;
  const test = async list => {
    trials++;
    const F = await replayActions(ro, [...head, ...list], null, target.sig, shared);
    return F.found.has(target.sig);
  };
  console.log(`[minimize] alvo ${target.sig} (ação ${idx}); ponto de partida: ${body.length} ações após a última entrada`);
  try {
    if (!(await test(body))) { console.log("[minimize] a sequência completa não reproduz o achado; nada a reduzir"); return; }
    // ddmin simplificado
    let n = 2;
    while (body.length >= 2 && trials < maxTrials) {
      const size = Math.ceil(body.length / n);
      let reduced = false;
      for (let start = 0; start < body.length && trials < maxTrials; start += size) {
        const cand = body.slice(0, start).concat(body.slice(start + size));
        if (cand.length && await test(cand)) { body = cand; n = Math.max(n - 1, 2); reduced = true; break; }
      }
      if (!reduced) { if (n >= body.length) break; n = Math.min(body.length, n * 2); }
    }
    if (trials < maxTrials && body.length === 1 || (trials < maxTrials && body.length > 0 && await test([]))) { /* vazio basta? */ }
    const outFile = path.join(opts.minimize, `minimized-${target.rule}.json`);
    fs.writeFileSync(outFile, JSON.stringify({ sig: target.sig, trials, setup: head, steps: body }, null, 1));
    console.log(`[minimize] ${body.length} ações em ${trials} tentativas -> ${path.relative(ROOT, outFile)}`);
    for (const a of body) console.log("   ", JSON.stringify(a));
  } finally { await shared.close(); }
}

// ------------------------------------------------------------------ main
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.replay) return doReplay(opts);
  if (opts.minimize) return doMinimize(opts);
  const name = `${stamp()}-${opts.seed}`;
  const dir = opts.out ?? path.join(HERE, "runs", name);
  fs.mkdirSync(dir, { recursive: true });
  const F = new Fuzzer(opts, dir);
  const summary = await F.run();
  process.exitCode = summary.uniqueFindings ? 1 : 0;
}

main().catch(e => { console.error(e); process.exit(2); });
