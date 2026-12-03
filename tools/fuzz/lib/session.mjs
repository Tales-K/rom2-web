// Sessão do navegador do fuzzer: Chrome/Edge já instalados + puppeteer-core (o mesmo de tools/refcap/ours; não baixa navegador).
// Tempo VIRTUAL por padrão: performance.now congelado e o ticker do Pixi avançado à mão (33,3 ms por quadro) => a mesma sequência de
// ações produz o mesmo jogo (a simulação usa passo fixo e RNG com semente; Math.random é semeado). `--realtime` usa o relógio real.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../../..");
const require = createRequire(path.join(ROOT, "tools/refcap/ours/package.json"));
const puppeteer = require("puppeteer-core");

export const W = 1024, H = 768;
export const FRAME_MS = 1000 / 30;
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function findBrowser(explicit) {
  const cands = [explicit, process.env.FUZZ_BROWSER, process.env.REFCAP_BROWSER,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  throw new Error("Chrome/Edge não encontrado; use --browser <caminho> ou FUZZ_BROWSER");
}

/** script injetado antes de qualquer script da página */
const initScript = (seed, virtual) => `(() => {
  let s = ${seed >>> 0};
  Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.close = () => {};
  const pn = performance.now.bind(performance);
  let frozen = null, off = 0;
  if (${virtual ? "true" : "false"}) performance.now = () => frozen !== null ? frozen : pn() + off;
  window.__fz = {
    virtual: ${virtual ? "true" : "false"},
    skip: false,
    start() {
      if (frozen !== null) return;
      frozen = pn() + off; game.app.ticker.stop();
      // só o último quadro de cada passo é desenhado (a lógica de todos roda): o desenho por software domina o tempo
      const r = game.app.renderer, orig = r.render.bind(r);
      r.render = (...a) => (window.__fz.skip ? undefined : orig(...a));
    },
    step(n, dt) {
      const t0 = Date.now();
      for (let i = 0; i < n; i++) { frozen += dt; this.skip = i < n - 1 && !this.full; game.app.ticker.update(frozen); }
      this.skip = false;
      return Date.now() - t0;
    },
    stepState(n, dt) {
      const wall = this.virtual ? this.step(n, dt) : 0;
      return { wall, st: window.__qa ? window.__qa.state() : null };
    },
  };
})();`;

export class Session {
  constructor(opts) {
    this.opts = opts;
    this.virtual = !opts.realtime;
    this.browser = null; this.ctx = null; this.page = null;
    this.consoleLog = [];      // {type, text, at}
    this.mouse = { x: 512, y: 384 };
    this.keysDown = new Set();
    this.reloaded = 0;
  }

  async launch() {
    const exe = findBrowser(this.opts.browser);
    this.exe = exe;
    this.profile = path.join(ROOT, "tools/fuzz", `.profile-${process.pid}-${Date.now() % 100000}`);
    fs.rmSync(this.profile, { recursive: true, force: true });
    this.browser = await puppeteer.launch({
      executablePath: exe, headless: !this.opts.headful, userDataDir: this.profile, protocolTimeout: this.opts.protocolTimeout ?? 30000,
      defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
      // janela visível: GPU real do Windows (com swiftshader forçado a janela do Chrome ficava toda preta, nem a interface desenhava)
      args: [...(this.opts.headful ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]), "--autoplay-policy=no-user-gesture-required", "--mute-audio",
        `--window-size=${W},${H}`, "--force-device-scale-factor=1", "--hide-scrollbars", "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--no-first-run", "--no-default-browser-check"],
    });
    this.version = await this.browser.version();
  }

  async close() {
    try { await this.browser?.close(); } catch { /* já fechou */ }
    if (this.profile) try { fs.rmSync(this.profile, { recursive: true, force: true }); } catch { /* arquivo em uso */ }
  }

  /** página nova num contexto isolado (localStorage vazio): cada execução/replay parte do zero */
  async open() {
    if (this.ctx) await this.ctx.close().catch(() => {});
    this.ctx = await this.browser.createBrowserContext();
    const page = await this.ctx.newPage();
    this.page = page;
    if (this.opts.headful) {
      // em janela visível o jogo abre numa janela nova (contexto isolado) e a janela inicial fica em branco: traz a do jogo para a frente
      // (não fechar a em branco: sem nenhuma janela aberta o Chrome recusa criar a próxima página, Target.createTarget)
      await page.bringToFront().catch(() => {});
    }
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument(initScript(this.opts.seed, this.virtual));
    page.on("pageerror", e => this.consoleLog.push({ type: "pageerror", text: String(e.stack || e.message || e).slice(0, 600) }));
    page.on("console", m => {
      const t = m.type();
      if (t === "error" || t === "warning" || t === "assert") this.consoleLog.push({ type: t, text: m.text().slice(0, 600) });
    });
    page.on("requestfailed", r => this.consoleLog.push({ type: "requestfailed", text: `${r.url().slice(0, 200)} ${r.failure()?.errorText ?? ""}` }));
    page.on("response", r => { if (r.status() >= 400) this.consoleLog.push({ type: "http" + r.status(), text: r.url().slice(0, 200) }); });
    page.on("framenavigated", f => { if (f === page.mainFrame()) this.navs = (this.navs ?? 0) + 1; });
    this.navs = 0;
    const url = `${this.opts.url}#debug=cheats`;
    await page.goto(url, { waitUntil: "load", timeout: 90000 });
    await page.waitForFunction(() => window.game && window.game.scenes && window.game.scenes.name === "boot" && window.__qa, { timeout: 90000 });
    this.bootNavs = this.navs;
    await page.evaluate(() => { game.audio.unlock?.(); });
    if (this.virtual) await page.evaluate(() => window.__fz.start());
    this.mouse = { x: 512, y: 384 };
    this.keysDown.clear();
  }

  drainConsole() { const l = this.consoleLog; this.consoleLog = []; return l; }

  async eval(fn, ...args) {
    if (this.navs !== this.bootNavs) { const e = new Error("a página recarregou (Vite HMR?)"); e.reloaded = true; throw e; }
    try { return await this.page.evaluate(fn, ...args); }
    catch (e) {
      // recarga da página pelo Vite (alguém salvou game/src) no meio da chamada: o contexto some ou o jogo ainda não existe
      if (/Execution context was destroyed|game is not defined|__qa is not defined|__fz is not defined|Cannot find context|Target closed|Navigating frame/i.test(String(e?.message ?? e))) { const r = new Error("a página recarregou (Vite HMR?)"); r.reloaded = true; throw r; }
      throw e;
    }
  }

  /** avança `n` quadros virtuais (ou espera, no modo tempo real) e devolve {wall, st} */
  async stepState(n) {
    const t0 = Date.now();
    let r;
    if (this.virtual) r = await this.eval((n, dt) => window.__fz.stepState(n, dt), n, FRAME_MS);
    else { await sleep(n * FRAME_MS); r = await this.eval(() => ({ wall: 0, st: window.__qa.state() })); }
    r.real = Date.now() - t0;
    return r;
  }

  async step(n) { if (this.virtual) return this.eval((n, dt) => window.__fz.step(n, dt), n, FRAME_MS); await sleep(n * FRAME_MS); return 0; }

  async waitScene(name, timeout = 90000) {
    const t0 = Date.now();
    for (;;) {
      const st = await this.eval(() => ({ name: game.scenes.name, switching: game.scenes.switching, pending: !!game.scenes.pending, ready: window.__mission && game.scenes.name === "mission" ? !!window.__mission.ready : true }));
      if (st.name === name && !st.switching && !st.pending && st.ready) return;
      if (Date.now() - t0 > timeout) throw new Error(`cena ${name} não ficou pronta: ${JSON.stringify(st)}`);
      await this.step(2);
      await sleep(40);
    }
  }

  /** espera qualquer troca de cena em andamento terminar (um clique pode ter chamado game.go) */
  async settleScene(timeout = 90000) {
    const t0 = Date.now();
    for (;;) {
      const st = await this.eval(() => ({ switching: game.scenes.switching, pending: !!game.scenes.pending, mission: game.scenes.name === "mission" && !!window.__mission && window.__mission.ready === false }));
      if (!st.switching && !st.pending && !st.mission) return true;
      if (Date.now() - t0 > timeout) return false;
      await this.step(1);
      await sleep(40);
    }
  }

  async go(name, params) {
    await this.eval(async (n, p) => { await game.go(n, p ?? undefined); }, name, params ?? null);
    await this.waitScene(name);
    await this.step(3);
  }

  /** cria o herói pela própria tela de criação (win 1 guerreiro, 2 guerreira, 3 mago?, 4 maga?) e devolve a descrição */
  async makeHero(win, name = "Fuzz") {
    await this.go("chargen", null);
    await this.eval((w, nm) => { const sc = game.scenes.current; sc.pickWin(w); sc.name = nm; sc.updateName(); sc.accept(); }, win, name);
    await this.waitScene("town");
    const h = await this.eval(() => { const h = game.state.hero; return h ? { cls: h.heroClass, sex: h.sex, name: h.name, gold: h.gold } : null; });
    if (!h) throw new Error("a criação de personagem não criou o herói");
    return h;
  }

  // ---------------------------------------------------------------- entrada real (mouse/teclado do navegador)
  async moveTo(x, y, steps = 2) {
    x = Math.round(Math.max(0, Math.min(W - 1, x))); y = Math.round(Math.max(0, Math.min(H - 1, y)));
    await this.page.mouse.move(x, y, { steps });
    this.mouse = { x, y };
  }
  async mods(list, down) {
    for (const m of list ?? []) { if (down) await this.page.keyboard.down(m); else await this.page.keyboard.up(m); }
  }
  async click(x, y, button = "left", mods = []) {
    await this.moveTo(x, y);
    await this.step(1);
    await this.mods(mods, true);
    await this.page.mouse.down({ button });
    await this.step(1);
    await this.page.mouse.up({ button });
    await this.mods(mods, false);
  }
  async drag(x0, y0, x1, y1, button = "left") {
    await this.moveTo(x0, y0);
    await this.step(1);
    await this.page.mouse.down({ button });
    await this.step(1);
    await this.page.mouse.move(Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2), { steps: 3 });
    await this.step(1);
    await this.moveTo(x1, y1, 4);
    await this.step(1);
    await this.page.mouse.up({ button });
  }
  async key(k, mods = []) {
    await this.mods(mods, true);
    await this.page.keyboard.press(k);
    await this.mods(mods, false);
  }
  async type(text) { await this.page.keyboard.type(text, { delay: 0 }); }

  async screenshot(file, scale = 0.5) {
    try {
      const buf = await this.page.screenshot({ type: "jpeg", quality: 45, clip: { x: 0, y: 0, width: W, height: H, scale }, captureBeyondViewport: false });
      fs.writeFileSync(file, buf);
      return true;
    } catch { return false; }
  }
}
