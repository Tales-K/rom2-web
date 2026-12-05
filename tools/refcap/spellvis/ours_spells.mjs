// F3.3 — o visual de cada magia no NOSSO jogo, tique a tique, na mesma cena do original (scene.json; notes/visual-magias.md).
//
//   node tools/refcap/spellvis/ours_spells.mjs [--spells 1,2|all] [--no-base] [--url http://127.0.0.1:5174/] [--out refs/spellvis/ours]
//                                             [--browser caminho.exe] [--headful] [--minutes 1385] [--state ARQ | --no-state]
//
// O jogo roda no servidor de desenvolvimento (Vite; `window.game`, `window.__mission`). Como em tools/refcap/ours/capture.mjs:
// Chrome/Edge sem janela, WebGL por software (SwiftShader), relógio virtual (performance.now congelado, ticker do Pixi avançado à mão):
// cada quadro avança 62,5 ms = 1 tique de 16/s, então o quadro k é o estado depois de k tiques, como no original (o cliente do exe
// anda os objetos de efeito 1 vez por tique: 0x488aa1 → 0x40d9b2 → mensagem 0x401 → 0x40bcd8 → vtable+0x3c).
// Mago do criador de personagem (como `m10_mage`), as 29 magias no livro, as 5 habilidades das esferas em `skills`, missão 10 com as
// falas fechadas; o herói anda até `hero_to`, segura a posição em `stop_at` e lança no tique `cast_at`; câmera no canto `camera`
// (células, como a vista +0x5c/+0x60 do original). Por tique: o quadro 848×768 e os efeitos que a tela desenha (mission/effects.ts:
// projéteis, efeitos de uma vez, áreas, auras: sprite, quadro, posição em px de tela).
// `--minutes`: a hora do dia no lançamento (como orig_spells.py; MapView.timeShift desloca a hora do relógio para cair nela).
// `--state` (o padrão desde 05/12: refs/spellvis/state_m10_spellvis_s7.json, se existir; `--no-state` volta à criação do herói):
// parte do MESMO estado do original (orig_state.mts: o tique 0 do episódio do oráculo, t16 21, importado como no
// tick_compare e gravado como save de missão) em vez da criação do herói e da abertura da missão 10: o mundo, o sorteio, o relógio (a
// fase do pensamento 1×/s, snapshot `clock`) e o herói são os do original, e o 1.º projétil nasce no mesmo tique (t16 192; sem ele:
// 194, e os seguintes mais).
// `shots` na cena (scene_fight.json; `--no-shots` desliga): telas inteiras 1024×768 em tiques fixos para o visualcmp, em
// refs/ours/<id>.png — o par do orig_spells.py (refs/original/<id>.png), com o mouse na mesma posição de tela (ver shot_pos lá).
// `minutes` da cena vale como `--minutes`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const require = (await import("node:module")).createRequire(path.join(ROOT, "tools/refcap/ours/package.json"));
const puppeteer = require("puppeteer-core");   // instalado em tools/refcap/ours (npm i)
const W = 1024, H = 768, VIEW_W = 848, TICK = 62.5;
/** o estado do original da cena (orig_state.mts; gitignorado): o padrão de `--state` quando existe */
const DEFAULT_STATE = (p => fs.existsSync(p) ? p : null)(path.join(ROOT, "refs/spellvis/state_m10_spellvis_s7.json"));

function args(argv) {
  const a = { spells: "all", base: true, url: "http://127.0.0.1:5174/", out: path.join(ROOT, "refs/spellvis/ours"), browser: null, headful: false,
    scene: path.join(HERE, "scene.json"), state: DEFAULT_STATE, shots: true, shotsOut: path.join(ROOT, "refs/ours") };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => argv[++i];
    if (k === "--spells") a.spells = v();
    else if (k === "--no-base") a.base = false;
    else if (k === "--url") a.url = v();
    else if (k === "--out") a.out = path.resolve(v());
    else if (k === "--browser") a.browser = v();
    else if (k === "--headful") a.headful = true;
    else if (k === "--scene") a.scene = v();
    else if (k === "--minutes") a.minutes = Number(v());
    else if (k === "--state") a.state = path.resolve(v());
    else if (k === "--no-state") a.state = null;
    else if (k === "--no-shots") a.shots = false;
    else if (k === "--shots-out") a.shotsOut = path.resolve(v());
    else throw new Error(`argumento desconhecido: ${k}`);
  }
  return a;
}

function findBrowser(explicit) {
  for (const c of [explicit, process.env.REFCAP_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].filter(Boolean)) if (fs.existsSync(c)) return c;
  throw new Error("Chrome/Edge não encontrado; use --browser");
}

const CLOCK_SCRIPT = `(() => {
  const pn = performance.now.bind(performance);
  let frozen = null, off = 0;
  performance.now = () => frozen !== null ? frozen : pn() + off;
  window.__refcapClock = {
    freeze() { if (frozen === null) frozen = pn() + off; return frozen; },
    advance(ms) { if (frozen === null) frozen = pn() + off; frozen += ms; return frozen; },
    release() { if (frozen !== null) { off = frozen - pn(); frozen = null; } },
  };
})();`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOT_AWAY = [940, 497], SHOT_TERRAIN = [60, 470];

/** a posição de tela do mouse de um tiro: a mesma conta do orig_spells.py (shot_pos) — (célula − câmera) × 32, 38 px acima do pé (o centro do retângulo de seleção, 0x4180c6) */
function shotPos(sc, f, mouse) {
  const px = (x, y) => [Math.round((x - sc.camera[0]) * 32), Math.round((y - sc.camera[1]) * 32) - 38];
  if (mouse === "hero") return px(f.hero.x, f.hero.y);
  if (mouse === "enemy") {
    const alive = f.anim.filter(a => a[1] === sc.target.type && a[10] === 0);
    const d = a => (a[2] - f.hero.x) ** 2 + (a[3] - f.hero.y) ** 2;
    const a = alive.sort((p, q) => d(p) - d(q))[0];
    return px(Math.floor(a[2]) + 0.5, Math.floor(a[3]) + 0.5);   // o centro da célula, como no orig_spells.py
  }
  if (mouse === "downed") {   // a caída (+0x184 = 1) do tipo do alvo mais perto do herói (o "downed" do orig_spells.py)
    const down = f.anim.filter(a => a[1] === sc.target.type && a[10] === 1);
    const d = a => (a[2] - f.hero.x) ** 2 + (a[3] - f.hero.y) ** 2;
    const a = down.sort((p, q) => d(p) - d(q))[0];
    return px(Math.floor(a[2]) + 0.5, Math.floor(a[3]) + 0.5);
  }
  if (mouse === "away" || mouse === undefined) return SHOT_AWAY;
  return [Number(mouse[0]), Number(mouse[1])];
}

/** estado dos efeitos que a tela desenha (mission/effects.ts), em px de TELA (vista da missão) */
const FX_DUMP = () => {
  const m = __mission, fx = m.view.effects, cam = m.cam, z = m.zoom;
  const scr = s => { const p = s.getGlobalPosition(); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; };
  const fr = s => { const t = s.texture, f = t?.frame; return f ? { x: f.x, y: f.y, w: f.width, h: f.height } : null; };
  const img = d => d?.image ?? null;
  const out = { cam: [cam.x, cam.y], zoom: z, tick: m.world.tick, flying: [], shots: [], rays: [], areas: [], auras: [], layer: fx.layer.parent?.label ?? null };
  for (const [id, f] of fx.flying) {
    const s = f.g ?? f.sprite;
    out.flying.push({ id, image: img(f.def), pos: scr(s), frame: f.g ? null : fr(f.sprite), flip: s.scale.x < 0, visible: s.visible, spell: f.spell ?? null });
  }
  for (const r of fx.rays ?? []) out.rays.push({ image: `pr_${r.id}.webp`, frame: r.frame, color: r.color, n: r.pts.length, first: r.pts[0] ?? null, last: r.pts[r.pts.length - 1] ?? null, pos: r.sprites[0] ? scr(r.sprites[0]) : null, visible: !!r.sprites[0]?.visible });
  for (const s of fx.shots) out.shots.push({ image: img(s.def), pos: scr(s.sprite), frame: fr(s.sprite), visible: s.sprite.visible });
  for (const [id, a] of fx.areas) out.areas.push({ id, image: img(a.def), n: a.sprites.length, cells: a.sprites.map(s => [s.cx, s.cy]),
    frames: a.sprites.slice(0, 4).map(s => fr(s.s)) });
  // partículas presas às unidades (mission/unitfx.ts): a lista +0x130 e as partículas do tique (x, y, z, sprite, quadro)
  for (const [id, a] of fx.unitFx ?? []) out.auras.push({ unit: id, image: `pr_${a.parts[0]?.sprite ?? a.list[0]?.type}.webp`, list: a.list.map(e => [e.type, e.cnt]), n: a.parts.length, parts: a.parts.map(p => [p.x, p.y, p.z, p.sprite, p.frame]) });
  // aparência (unitLook: Stone Curse cinza no quadro parado, Invisibility meio transparente ou oculta), os ids dos efeitos do exe (+0x20), a direção e o estado
  out.looks = [];
  for (const [id, v] of m.view.views ?? []) {
    const w = m.world.get(id), fxIds = [];
    if (w?.rec?.fx) { for (let n = w.rec.fx.head; n; n = n.next) { const e = m.world.exeWorld.payloadAt(n.data); fxIds.push(e.fc); } }
    if (v.sprite.filters?.length || v.sprite.alpha < 1 || fxIds.length) out.looks.push({ unit: id, filters: v.sprite.filters?.length ?? 0, alpha: v.sprite.alpha, fx: fxIds, dir: w?.dir, state: w?.state, visible: v.root.visible });
  }
  const u = m.hero;
  out.flags = { paused: m.paused, menu: m.menuPaused, user: m.userPaused, dialog: m.hud.dialogOpen, ended: m.ended, acc: m.acc, speed: m.gameSpeed, ready: m.ready, scene: game.scenes.name };
  out.hero = { id: u.id, x: u.x, y: u.y, hp: u.hp, mana: u.mana, state: u.state, buffs: u.buffs.map(b => b.spell ?? b.kind) };
  // o bloco do servidor que a ficha copia (o hero_srv do orig_spells: defesa +0xbe, absorção +0xc0, dano +0xb4/+0xb5, ataque +0xa6)
  if (u.rec) out.hero.srv = [u.rec.fbe, u.rec.fc0 & 0xff, u.rec.dmg.dmin & 0xff, u.rec.dmg.dadd & 0xff, u.rec.dmg.atk];
  // o quadro da folha desenhado (view.ts UnitView.drawn: índice, espelhado) do herói e do alvo
  out.hero.frame = m.view.views?.get(u.id)?.drawn;
  // a unidade do cliente de cada unidade viva (mission/clientunit.ts; como o "anim" do orig_spells.py): [id, tipo, x, y, +0x8c, +0x78,
  // +0xa8, +0x9c, +0x74, +0x70, +0x184]
  // x, y = onde a unidade é desenhada (o +8/+0xc do cliente no original: MapView.drawPos)
  out.anim = [...(m.view.client ?? [])].map(([id, c]) => { const w = m.world.get(id), p = w ? m.view.drawPos?.(w) ?? [w.x, w.y] : []; return [id, w?.typeId, p[0], p[1], c.st, c.cur, c.a8, c.c9c, c.c74, c.c70, c.c184]; });
  return out;
};

async function main() {
  const a = args(process.argv.slice(2));
  const sc = JSON.parse(fs.readFileSync(a.scene, "utf8"));
  if (a.minutes === undefined && sc.minutes != null) a.minutes = Number(sc.minutes);
  const ids = a.spells === "all" ? Array.from({ length: 29 }, (_, i) => i + 1) : a.spells === "none" ? [] : a.spells.split(",").map(Number);
  const runs = [...(a.base ? [null] : []), ...ids];
  const profile = path.join(HERE, ".profile");
  fs.rmSync(profile, { recursive: true, force: true });
  const browser = await puppeteer.launch({
    executablePath: findBrowser(a.browser), headless: !a.headful, userDataDir: profile,
    defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio",
      `--window-size=${W},${H}`, "--force-device-scale-factor=1", "--hide-scrollbars", "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--no-first-run", "--no-default-browser-check"],
  });
  const summary = {};
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument(CLOCK_SCRIPT);
    const errors = [];
    page.on("pageerror", e => errors.push(String(e.message)));
    await page.goto(a.url, { waitUntil: "load", timeout: 90000 });
    await page.waitForFunction(() => window.game?.scenes?.name === "boot", { timeout: 90000 });
    await page.evaluate(() => game.audio.unlock?.());
    // herói mago pela criação (como o m10_mage do original: o mago padrão "Gildarius")
    await page.evaluate(async () => { await game.go("chargen"); });
    await page.waitForFunction(() => game.scenes.name === "chargen" && !game.scenes.switching, { timeout: 60000 });
    await sleep(700);
    await page.evaluate(() => { const s = game.scenes.current; s.pickWin(4); if (!s.name?.trim()) { s.name = "Gildarius"; s.updateName(); } s.accept(); });
    await page.waitForFunction(() => game.scenes.name === "town" && !game.scenes.switching, { timeout: 60000 });
    const save = await page.evaluate(() => JSON.stringify({ hero: game.state.hero, progress: game.state.progress }));
    const orig = a.state ? fs.readFileSync(a.state, "utf8") : null;

    for (const sid of runs) {
      const key = sid === null ? "base" : `s${String(sid).padStart(2, "0")}`;
      const dir = path.join(a.out, key);
      fs.mkdirSync(dir, { recursive: true });
      try {
        await page.evaluate((s, o, nm) => {
          const d = JSON.parse(s);
          d.hero.spells = Array.from({ length: 29 }, (_, i) => String(i + 1));
          game.state.hero = d.hero; game.state.progress = d.progress;
          if ("pendingMission" in game.state) game.state.pendingMission = undefined;
          // o estado do original: o herói e o save de missão (MissionScene.applyResume)
          // (o nome do herói não vem no estado: o da criação, "Gildarius", como o m10_mage do original; `hero_name` da cena troca:
          // o guerreiro do m10_start é o "Aldor")
          if (o) { const st = JSON.parse(o); game.state.hero = { ...st.hero, name: nm ?? d.hero.name }; game.state.pendingMission = st.mission; }
        }, save, orig, sc.hero_name ?? null);
        // o estado do original tem de começar no tique 0 dele: entre a missão pronta e o relógio parado ainda podem passar tiques em tempo
        // real (1–2) — então a carga é refeita
        for (let tries = 0; ; tries++) {
          await page.evaluate(async ([o, mid]) => {   // `mission` da cena (o padrão 10)
            if (o) game.state.pendingMission = JSON.parse(o).mission;
            game.app.ticker.start(); __refcapClock.release(); await game.go("mission", { id: mid });
          }, [orig, sc.mission ?? 10]);
          await page.waitForFunction(() => window.__mission && window.__mission === game.scenes.current && window.__mission.ready && !game.scenes.current.loading, { timeout: 120000 });
          if (!orig) break;
          const t = await page.evaluate(() => { game.app.ticker.stop(); __refcapClock.freeze(); return __mission.world.tick; });
          if (t === 0) break;
          if (tries >= 8) throw new Error(`o estado do original não parou no tique 0 (${t})`);
        }
        // o relógio para já na carga; as falas da abertura são fechadas sem passar tempo (o servidor do original também para com fala
        // aberta) e o mundo anda tique a tique até o t16 do estado do original (`t16_start`: o m10_mage é gravado no t16 21, com o herói
        // ainda no Shield da abertura). Antes o tique 0 caía no 34 (as falas fechadas em tempo real) e o herói chegava 1 célula atrás.
        await page.evaluate(() => { game.app.ticker.stop(); __refcapClock.freeze(); });
        const closeDialogs = () => page.evaluate(() => { const h = __mission.hud; let n = 0;
          while ((h.overlayOpen || h.dialogOpen) && n < 50) { if (h.overlayOpen) { h.closeOverlay(); __mission.paused = false; } else h.nextLine(); n++; } return n; });
        const start = orig ? 0 : Number(sc.t16_start ?? 0);   // o estado do original já é o t16 21 (o tique 0 dele)
        for (let i = 0; i < 400; i++) {
          await closeDialogs();
          const t = await page.evaluate(() => __mission.world.tick);
          if (t >= start) break;
          await page.evaluate((ms) => { const m = __mission; m.acc = 0; m.gameSpeed = 1; m.userPaused = false; game.app.ticker.update(__refcapClock.advance(ms)); }, TICK);
        }
        await closeDialogs();
        const t0 = await page.evaluate((sk, cam) => {
          const m = __mission, h = m.hero;
          for (let i = 1; i <= 5; i++) h.rec.dmg.sk[i] = sk;              // habilidades das esferas (+0xa8 + 2i), como no original
          m.acc = 0; m.gameSpeed = 1; m.userPaused = false;
          m.cam.x = cam[0] * 32; m.cam.y = cam[1] * 32;
          return m.world.tick;
        }, Number(sc.skills), sc.camera);
        // 1 tique por chamada; fala aberta (o servidor para nos dois jogos) é fechada e o tique refeito
        const stepTick = async () => page.evaluate((ms) => {
          const m = __mission, h = m.hud, t0 = m.world.tick;
          for (let i = 0; i < 20 && m.world.tick === t0; i++) {
            while (h.overlayOpen || h.dialogOpen) { if (h.overlayOpen) { h.closeOverlay(); m.paused = false; } else h.nextLine(); }
            game.app.ticker.update(__refcapClock.advance(ms));
          }
          return m.world.tick; }, TICK);
        const order = async (o) => page.evaluate((o) => { const m = __mission; m.giveOrder(o, m.hero); }, o);
        const heroAt = () => page.evaluate(() => { const h = __mission.hero; return { t: __mission.world.tick, x: h.x, y: h.y, speed: h.stats.speed, state: h.state, order: h.order?.type, task: h.rec.task, aitask: h.rec.ai.task }; });
        const walk = [await heroAt()];   // o caminho do herói (diagnóstico da cena: o original parte de (11, 41) no t16 21)
        // a cena de golpe (scene_melee.json): o herói ataca o alvo; senão anda até hero_to
        if (sc.attack) {   // o id do alvo é o do original: o nosso é achado pelo tipo e pela célula, como no lançamento abaixo
          const tid = await page.evaluate((sc) => { const m = __mission;
            const t = m.world.units.find(u => u.typeId === sc.target.type && u.cx === sc.target.cell[0] && u.cy === sc.target.cell[1])
              ?? m.world.units.filter(u => u.typeId === sc.target.type && u.alive).sort((p, q) => Math.hypot(p.x - sc.target.cell[0], p.y - sc.target.cell[1]) - Math.hypot(q.x - sc.target.cell[0], q.y - sc.target.cell[1]))[0];
            return t.id; }, sc);
          await order({ type: "attack", target: tid });
        }
        else await order({ type: "move", x: sc.hero_to[0], y: sc.hero_to[1] });
        let step = 0;
        while (step < sc.cast_at) {
          await stepTick(); step++;
          if (step === sc.stop_at) await order({ type: "hold" });
          if (step % 10 === 0 || step === sc.stop_at) walk.push(await heroAt());
        }
        await page.evaluate((cam) => { const m = __mission; m.cam.x = cam[0] * 32; m.cam.y = cam[1] * 32; }, sc.camera);
        const light = a.minutes === undefined ? null : await page.evaluate((min) => {
          const m = __mission;
          game.state.settings.dayNight = true;
          // a hora = 6:00 + relógio de 16/s >> 4 (mission/daynight.ts); o arnês desloca a hora da vista para cair nos minutos pedidos
          const cur = (Math.floor(m.world.absClock16() / 16) + 360) % 1440;
          m.view.timeShift = min - cur;
          m.view.updateTerrainLight(true);
          return { shift: m.view.timeShift, minutes: min };
        }, a.minutes);
        const meta = { spell: sid, tick0: t0, castTick: await page.evaluate(() => __mission.world.tick), light, walk };
        if (sid !== null) {
          const spec = sc.spells[String(sid)];
          // as magias fora da tabela do cliente (0x5f8120: o índice que o botão manda; sem 9, 14, 15, 28, 29) o original não tem como
          // mandar por ordem: orig_spells.py chama Spell_Apply 0x519db8 direto, sem lançamento — aqui também (exe/spells.ts spellApply)
          meta.how = await page.evaluate(async (sp, spec, sc) => {
            const m = __mission, h = m.hero;
            if (sc.mana !== false) { h.maxMana = 2000; h.mana = 2000; }
            if (spec.hurt) h.hp = Math.max(1, Math.floor(h.maxHp / 3));
            const tgt = m.world.units.find(u => u.typeId === sc.target.type && u.cx === sc.target.cell[0] && u.cy === sc.target.cell[1])
              ?? m.world.units.filter(u => u.typeId === sc.target.type && u.alive).sort((p, q) => Math.hypot(p.x - sc.target.cell[0], p.y - sc.target.cell[1]) - Math.hypot(q.x - sc.target.cell[0], q.y - sc.target.cell[1]))[0];
            const o = spec.to === "unit" ? { type: "cast", spell: String(sp), target: tgt.id } : spec.to === "self" ? { type: "cast", spell: String(sp), target: h.id }
              : { type: "cast", spell: String(sp), x: sc.point[0], y: sc.point[1] };
            if (![1, 2, 3, 4, 24, 20, 21, 26, 13, 12, 11, 10, 5, 6, 7, 8, 25, 22, 23, 27, 19, 18, 17, 16].includes(sp)) {
              const { spellApply } = await import("/src/sim/exe/spells.ts");
              const w = m.world, s = h.rec.book.spells.find(e => e && (e.id & 0xff) === sp);
              if (!s) throw new Error(`magia ${sp} fora do livro`);
              const t = spec.to === "unit" ? tgt : spec.to === "self" ? h : null;
              const [x, y] = t ? [t.cx, t.cy] : sc.point;
              spellApply(w.exeWorld, s, h.rec, t ? t.rec : null, x & 0xff, y & 0xff, w.exeHooks);
              return "Spell_Apply";
            }
            m.giveOrder(o, h);
            return "order";
          }, sid, spec, sc);
        }
        const frames = [];
        const shots = new Map();
        for (const sh of a.shots ? sc.shots ?? [] : []) shots.set(Number(sh.k), [...(shots.get(Number(sh.k)) ?? []), sh]);
        // desenha sem passar tempo (o relógio não anda: nenhum tique) e espera o quadro
        // (o ticker do Pixi só emite com o relógio à frente: 1 µs, que não completa tique — stepTick anda até o tique mudar)
        const redraw = async () => { for (let i = 0; i < 2; i++) { await page.evaluate(() => game.app.ticker.update(__refcapClock.advance(0.001)));
          await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))); } };
        await page.mouse.move(1000, 750);   // onde o original deixa o mouse (flows.MOUSE_AWAY)
        for (let k = 0; k <= sc.ticks; k++) {
          if (k) await stepTick();
          await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
          const buf = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: VIEW_W, height: H } });
          fs.writeFileSync(path.join(dir, `t${String(k).padStart(3, "0")}.png`), buf);
          frames.push({ k, ...(await page.evaluate(FX_DUMP)) });
          for (const sh of shots.get(k) ?? []) {
            const f = frames[frames.length - 1], pos = shotPos(sc, f, sh.mouse ?? "away");
            // botão direito no terreno (tira a seleção) e clique esquerdo na unidade (o select_unit do orig_spells.py)
            const selectUnit = async target => {
              await page.mouse.click(SHOT_TERRAIN[0], SHOT_TERRAIN[1], { button: "right" });
              await redraw();
              const q = shotPos(sc, f, target);
              await page.mouse.move(q[0], q[1]);
              await redraw();
              await page.mouse.click(q[0], q[1]);
              await redraw();
            };
            if (sh.select) {
              await selectUnit(sh.select);
              for (let i = 0; i < Number(sh.step ?? 0); i++) await stepTick();   // como no original (o servidor anda)
            }
            await page.mouse.move(pos[0], pos[1]);
            await redraw();
            fs.mkdirSync(a.shotsOut, { recursive: true });
            fs.writeFileSync(path.join(a.shotsOut, `${sh.id}.png`), await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: W, height: H } }));
            const meta = { id: sh.id, k, tick: f.tick, mouse: pos, select: sh.select ?? null, hero: f.hero, by: "tools/refcap/spellvis/ours_spells.mjs (shots)",
              selected: await page.evaluate(() => __mission.selected?.id ?? null),
              // a névoa como os bits do cliente (o 2 × 2 de 0x460b76 sobre as células vistas/exploradas; igual ao "fog" do orig_spells)
              fog: await page.evaluate(() => { const g = __mission.fog, W = g.w, H = g.h;
                const at = (a, x, y) => x >= 0 && y >= 0 && x < W && y < H && a[y * W + x] !== 0;
                const blk = (a, x, y) => at(a, x, y) || at(a, x - 1, y) || at(a, x, y - 1) || at(a, x - 1, y - 1);
                const rows = [];
                for (let y = 0; y < H; y++) { let r = ""; for (let x = 0; x < W; x++) r += blk(g.visible, x, y) ? "3" : blk(g.explored, x, y) ? "2" : "0"; rows.push(r); }
                return rows; }) };
            fs.writeFileSync(path.join(a.shotsOut, `${sh.id}.json`), JSON.stringify(meta, null, 1));
            (f.shots ??= []).push(meta);
            if (sh.reselect) await selectUnit(sh.reselect);   // devolve a seleção (ex.: o herói) para os tiros seguintes
            await page.mouse.move(1000, 750);
            await redraw();
          }
        }
        meta.frames = frames;
        meta.errors = errors.splice(0);
        fs.writeFileSync(path.join(dir, "log.json"), JSON.stringify(meta, null, 1));
        const kinds = new Set(frames.flatMap(f => [...f.flying.map(x => x.image), ...f.shots.map(x => x.image), ...(f.rays ?? []).map(x => x.image), ...f.areas.map(x => x.image), ...f.auras.map(x => x.image)]));
        summary[key] = { images: [...kinds], errors: meta.errors.length };
        console.log(key, JSON.stringify(summary[key]));
      } catch (e) {
        summary[key] = { error: String(e?.stack ?? e) };
        console.error(key, e);
      }
    }
  } finally {
    fs.mkdirSync(a.out, { recursive: true });
    fs.writeFileSync(path.join(a.out, "summary.json"), JSON.stringify(summary, null, 1));
    await browser.close();
  }
}

main().catch(e => { console.error(e); process.exit(1); });
