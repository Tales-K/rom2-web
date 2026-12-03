// Planejador (o "macaco") e sondas do fuzzer. `plan(F)` devolve uma lista de passos ABSTRATOS (ex.: clicar "no herói", "num inimigo",
// "num objeto de interface"); `resolve` os transforma em ações CONCRETAS (coordenadas, teclas, quadros) que são gravadas no log
// (actions.jsonl) e é só isto que o replay reexecuta. Toda decisão usa F.rng (semente), então mesma semente => mesma sequência.
import { TPS } from "./rules.mjs";

export const PANEL_X = 848;
export const BAR_Y = 678;

/** teclas do README (C:\GOG Games\Rage of Mages II\README.TXT, "Hotkeys") + algumas do jogo; [peso, tecla, modificadores] */
export const KEY_POOL = [
  [8, "Escape"], [3, "F2"], [3, "F3"], [2, "F10"], [1, "F1"], [4, "i"], [2, "`"], [3, "q"], [3, "b"], [4, " "], [3, "Tab"],
  [1, "Tab", ["Shift"]], [2, "p"], [1, "Backspace"], [2, "NumpadAdd"], [2, "NumpadSubtract"], [1, "="], [1, "-"], [1, "["], [1, "]"],
  [3, "m"], [2, "a"], [2, "a", ["Shift"]], [2, "g"], [2, "d"], [2, "d", ["Shift"]], [4, "c"], [2, "s"], [2, "s", ["Shift"]], [2, "t"], [2, "r"],
  [1, "l"], [2, "e"], [1, "f"], [1, "h"], [1, "Pause"],
  [1, "o", ["Control"]], [1, "h", ["Control"]], [1, "l", ["Control"]], [1, "w", ["Control"]], [1, "f", ["Control"]], [1, "n", ["Control"]], [2, "u", ["Control"]], [2, "a", ["Control"]], [1, "c", ["Control"]],
  [1, "k", ["Control"]], [1, "t", ["Control"]], [1, "w"],
  [3, "1"], [3, "2"], [2, "3"], [1, "4"], [1, "5"], [1, "6"], [1, "7"], [1, "8"], [1, "9"],
  [1, "F4"], [1, "F5"], [1, "F6"], [1, "F7"], [1, "F8"], [1, "F9"], [1, "F12"], [1, "F5", ["Control"]], [1, "F6", ["Shift"]],
  [2, "1", ["Control"]], [1, "2", ["Control"]], [1, "1", ["Shift"]], [1, "1", ["Alt"]], [1, "3", ["Control", "Shift"]],
  [3, "Enter"], [1, "ArrowLeft"], [1, "ArrowRight"], [1, "ArrowUp"], [1, "ArrowDown"], [1, "PageUp"], [1, "Home"],
];

const SCROLL_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];   // WASD não rola mais: A S D são comandos (README)

export function pickKey(rng) {
  const e = rng.weighted(KEY_POOL.map(p => [p[0], p]));
  return { k: e[1], mods: e[2] ?? [] };
}

/** passos abstratos do macaco para a cena atual */
export function plan(F) {
  const { rng } = F, s = F.last, m = s?.mission;
  const scene = s?.scene;
  if (scene === "mission" && m?.ready) return planMission(F, s, m);
  return planGeneric(F, s);
}

function planGeneric(F, s) {
  const { rng } = F;
  const r = rng.next();
  if (r < 0.52) return [{ t: "click", at: "ui", b: rng.chance(0.85) ? "left" : "right", f: rng.int(8, 40) }];
  if (r < 0.64) return [{ t: "click", at: "screen", b: "left", f: rng.int(4, 20) }];
  if (r < 0.74) return [{ t: "move", at: "screen", f: rng.int(2, 10) }];
  if (r < 0.80) return [{ t: "move", at: "ui", f: rng.int(2, 10) }];
  if (r < 0.90) { const k = pickKey(rng); return [{ t: "key", k: k.k, mods: k.mods, f: rng.int(4, 20) }]; }
  if (r < 0.94) return [{ t: "probe_esc" }];
  if (r < 0.97) return [{ t: "probe_key", k: rng.pick(["Escape", "F2", "F3", "F10"]) }];
  if (r < 0.985) return [{ t: "wait", f: rng.int(10, 120) }];
  return [{ t: "drag", from: "ui", to: "ui", f: rng.int(6, 20) }];
}

function planMission(F, s, m) {
  const { rng } = F;
  // fala/diálogo bloqueando a simulação: o jogador de verdade fecha com Espaço/Enter/clique
  if (m.windows.dialog && rng.chance(0.75)) return [{ t: "key", k: rng.pick([" ", "Enter"]), f: rng.int(6, 20) }];
  if (m.ended) { F.endedCount = (F.endedCount ?? 0) + 1; if (F.endedCount > 2) { F.needReenter = true; } }
  else F.endedCount = 0;
  if (m.windows.modal && rng.chance(0.85)) {
    // dentro de uma janela: mexe nela (cliques na interface) ou fecha
    return rng.chance(0.55) ? [{ t: "click", at: "ui", b: "left", f: rng.int(6, 30) }] : [{ t: "key", k: rng.pick(["Escape", "Enter", "ArrowDown", "ArrowUp", " "]), f: rng.int(6, 20) }];
  }
  const kind = rng.weighted([
    [14, "spell"], [9, "engage"], [10, "uiClick"], [15, "groundClick"], [9, "unitClick"], [13, "key"], [5, "cheat"], [5, "invPlay"],
    [3, "probeEsc"], [3, "probeKey"], [1, "saveLoad"], [3, "scroll"], [3, "poke"], [4, "hover"], [4, "wait"], [3, "mode"],
  ]);
  switch (kind) {
    case "spell": return rng.chance(0.5) ? macroSpell(F, m) : macroChoose(F, m);
    case "engage": return [
      { t: "poke", o: { tele: "enemy", idx: rng.int(0, 3) }, f: 6 },
      { t: "key", k: "Home", f: 4 },
      { t: "click", at: "enemy", b: "left", f: rng.int(40, 200) },
    ];
    case "uiClick": return [{ t: "click", at: "ui", b: rng.chance(0.85) ? "left" : "right", f: rng.int(6, 40) }];
    case "groundClick": return [{ t: "click", at: "ground", b: rng.chance(0.8) ? "left" : "right", mods: rng.chance(0.1) ? [rng.pick(["Control", "Alt", "Shift"])] : [], f: rng.int(10, 90) }];
    case "unitClick": return [{ t: "click", at: rng.pick(["enemy", "enemy", "ally", "hero", "unit"]), b: rng.chance(0.85) ? "left" : "right", mods: rng.chance(0.15) ? [rng.pick(["Control", "Shift"])] : [], f: rng.int(10, 120) }];
    case "key": { const k = pickKey(rng); return [{ t: "key", k: k.k, mods: k.mods, f: rng.int(4, 40) }]; }
    case "cheat": return [{ t: "cheat", text: pickCheat(F), f: rng.int(6, 30) }];
    case "invPlay": return macroInventory(F, m);
    case "probeEsc": return [{ t: "probe_esc" }];
    case "probeKey": return [{ t: "probe_key", k: rng.pick(README_PROBES.map(p => p.id)) }];
    case "saveLoad": return [{ t: "saveload", slot: 39 }];
    case "scroll": return [{ t: "hold", k: rng.pick(SCROLL_KEYS), f: rng.int(10, 60) }];
    case "poke": return [{ t: "poke", o: rng.pick([{ hp: 1 }, { hp: 0.5 }, { hp: 0.15 }, { mana: 1 }, { mana: 0 }, { mana: 0.2 }, { hp: 1, mana: 1 }]), f: 6 }];
    case "hover": return [{ t: "move", at: rng.pick(["ground", "ui", "screen", "enemy"]), f: rng.int(2, 20) }];
    case "wait": return [{ t: "wait", f: rng.int(20, 240) }];
    case "mode": return [{ t: "key", k: rng.pick(["m", "c", "a", "s"]), mods: [], f: 4 }, { t: "click", at: rng.pick(["ground", "enemy", "hero"]), b: "left", f: rng.int(20, 100) }];
  }
  return [{ t: "wait", f: 10 }];
}

/** escolhe magia (tecla 1-9), alvo (si, aliado, inimigo, chão) e depois manda atacar: o fluxo que revelou o bug do Heal */
function macroSpell(F, m) {
  const { rng } = F;
  const known = m.spellsKnown;
  if (!known.length) return [{ t: "key", k: "c", f: 4 }];
  const idx = rng.int(0, Math.min(known.length, 9) - 1);
  const sp = known[idx];
  const steps = [];
  if (!m.windows.book) steps.push({ t: "key", k: rng.pick(["q", "b", "c"]), f: 6 });
  // escolhe a magia como o jogador: clique na célula do livro (as teclas 1..9 são grupos de seleção no original) ou o atalho F4..F12 já gravado
  if (rng.chance(0.25)) steps.push({ t: "key", k: "F" + (4 + rng.int(0, 8)), f: 6 });
  else steps.push({ t: "click", at: "spellcell", b: "left", f: 6, spellIdx: idx });
  const tgt = sp.target === "self" ? "hero" : sp.target === "friend" ? rng.pick(["hero", "hero", "ally"]) : sp.target === "point" ? "ground" : rng.pick(["enemy", "enemy", "ground"]);
  if (sp.target !== "self") steps.push({ t: "click", at: tgt, b: "left", f: rng.int(20, 60) });
  if (rng.chance(0.75)) {
    if (rng.chance(0.4)) steps.push({ t: "poke", o: { tele: "enemy", idx: rng.int(0, 2) }, f: 6 }, { t: "key", k: "Home", f: 4 });
    steps.push({ t: "click", at: "enemy", b: "left", f: rng.int(60, 240) });     // ordem de ataque com a magia ainda escolhida
  }
  return steps;
}

/** CTRL+A com o ponteiro sobre a célula do livro marca a magia que o ATAQUE lança (sim/spellattack.ts toggleChosenSpell); depois ataca */
function macroChoose(F, m) {
  const { rng } = F;
  if (!m.spellsKnown.length) return [{ t: "key", k: "c", f: 4 }];
  const steps = [];
  if (!m.windows.book) steps.push({ t: "key", k: "c", f: 6 });
  steps.push({ t: "move", at: "spellcell", f: 4 }, { t: "key", k: "a", mods: ["Control"], f: 6 });
  if (rng.chance(0.6)) steps.push({ t: "key", k: "Escape", f: 4 });
  if (rng.chance(0.5)) steps.push({ t: "poke", o: rng.pick([{ hp: 1 }, { hp: 0.4 }, { mana: 1 }]), f: 4 });
  if (rng.chance(0.8)) {
    if (rng.chance(0.5)) steps.push({ t: "poke", o: { tele: "enemy", idx: rng.int(0, 2) }, f: 6 }, { t: "key", k: "Home", f: 4 });
    steps.push({ t: "click", at: "enemy", b: "left", f: rng.int(80, 260) });
  }
  return steps;
}

function macroInventory(F, m) {
  const { rng } = F;
  const steps = [];
  if (!m.windows.inv) steps.push({ t: "key", k: "i", f: 6 });
  if (rng.chance(0.7) || !m.inv.pack.length) steps.push({ t: "cheat", text: pickCheat(F, "item"), f: 8 });
  const n = rng.int(1, 3);
  for (let i = 0; i < n; i++) {
    const r = rng.next();
    if (r < 0.45) steps.push({ t: "drag", from: "bar", to: rng.pick(["bar", "ground", "doll", "bar"]), f: rng.int(6, 20), conserve: true });
    else if (r < 0.7) steps.push({ t: "drag", from: "doll", to: rng.pick(["bar", "ground", "bar"]), f: rng.int(6, 20), conserve: true });
    else if (r < 0.9) steps.push({ t: "click", at: "bar", b: "right", f: rng.int(6, 20), conserve: false });   // usa/equipa (pode consumir poção)
    else steps.push({ t: "click", at: "bar", b: "left", f: rng.int(6, 20), conserve: true });
  }
  if (rng.chance(0.3)) steps.push({ t: "key", k: "i", f: 6 });
  return steps;
}

export function pickCheat(F, only) {
  const { rng } = F;
  const items = F.pool.items, mons = F.pool.units;
  const opts = [
    [3, () => `#create ${rng.pick([1, 50, 500, 5000, 99999])} Gold`],
    [only === "item" ? 20 : 4, () => `#create ${rng.pick([1, 1, 2, 5])} ${rng.pick(items) ?? "Gold"}`],
    [only ? 0 : 2, () => "#modify self +spells"],
    [only ? 0 : 3, () => `#modify self +spell ${rng.int(1, 29)}`],
    [only ? 0 : 1, () => "#modify self +god"],
    [only ? 0 : 1, () => "#modify army +god"],
    [only ? 0 : 2, () => `#summon ${rng.int(1, 3)} ${rng.pick(mons) ?? "Skeleton"}`],
    [only ? 0 : 1, () => "#show map"],
    [only ? 0 : 1, () => "#hide map"],
    [only ? 0 : 1, () => "#pickup all"],
    [only ? 0 : 0.4, () => "#kill all"],
    [only ? 0 : 0.5, () => "##Coward"],
    [only ? 0 : 1, () => "hello there"],
    [only ? 0 : 0.5, () => `#create 1 Nonexistent${rng.int(1, 9)}`],
  ].filter(o => o[0] > 0);
  return rng.weighted(opts.map(o => [o[0], o[1]]))();
}

// ------------------------------------------------------------------------------------------- resolução abstrato -> concreto
const clampXY = (x, y) => ({ x: Math.max(0, Math.min(1023, Math.round(x))), y: Math.max(0, Math.min(767, Math.round(y))) });

export async function resolvePoint(F, at, kindHint) {
  const { rng } = F, s = F.last, m = s?.mission;
  const view = (x, y) => clampXY(x, y);
  const ground = () => {
    const h = m?.clickable?.find(c => c.id === m.heroId);
    if (h && rng.chance(0.6)) return view(h.sx + rng.int(-200, 200), h.sy + rng.int(-160, 160));
    return view(rng.int(10, PANEL_X - 10), rng.int(10, 740));
  };
  switch (at) {
    case "hero": { const c = m?.clickable?.find(c => c.id === m.heroId); return c ? { ...view(c.sx, c.sy), unit: c.id } : null; }
    case "enemy": { const l = (m?.clickable ?? []).filter(c => c.hostile); const c = rng.pick(l); return c ? { ...view(c.sx, c.sy), unit: c.id, hostile: true } : null; }
    case "ally": { const l = (m?.clickable ?? []).filter(c => c.own && c.id !== m.heroId); const c = rng.pick(l); return c ? { ...view(c.sx, c.sy), unit: c.id } : null; }
    case "unit": { const c = rng.pick(m?.clickable ?? []); return c ? { ...view(c.sx, c.sy), unit: c.id, hostile: c.hostile } : null; }
    case "ground": return ground();
    case "screen": return view(rng.int(0, 1023), rng.int(0, 767));
    case "spellcell": {
      const list = (await F.session.eval(() => window.__qa.targets())).filter(c => c.w === 37 && c.h === 37 && c.y >= 683 && c.x < 864);
      const c = rng.pick(list);
      return c ? view(c.x, c.y) : null;
    }
    case "bar": return view(64 + rng.int(0, 8) * 80 + rng.int(8, 72), BAR_Y + rng.int(14, 78));
    case "doll": return view(864 + rng.int(10, 150), 240 + rng.int(10, 230));
    case "ui": {
      const list = await F.session.eval(() => window.__qa.targets());
      const c = rng.pick(list);
      return c ? view(c.x + rng.int(-Math.floor(c.w / 4), Math.floor(c.w / 4)), c.y + rng.int(-Math.floor(c.h / 4), Math.floor(c.h / 4))) : null;
    }
  }
  return null;
}

/** abstrato -> concreto (ou null se não há como: ex.: nenhum inimigo na tela) */
export async function resolve(F, step) {
  const { rng } = F;
  switch (step.t) {
    case "click": {
      const p = await resolvePoint(F, step.at);
      if (!p) return null;
      const a = { t: "click", x: p.x, y: p.y, b: step.b ?? "left", mods: step.mods ?? [], f: step.f ?? 10, why: step.at };
      if (step.conserve !== undefined) a.conserve = step.conserve;
      const m = F.last?.mission;
      // expectativa para a regra HERO_ATTACK_DROPPED: clique esquerdo sem modo especial num inimigo => a unidade ativa passa a atacá-lo
      if (p.hostile && a.b === "left" && !a.mods.includes("Control") && m && !m.mode && !m.windows.modal && !m.windows.dialog && !m.windows.inv) {
        a.expect = { kind: "attack", target: p.unit, actor: m.activeId };
      }
      return a;
    }
    case "move": {
      if (step.x !== undefined) return { t: "move", x: step.x, y: step.y, f: step.f ?? 6 };
      const p = await resolvePoint(F, step.at); return p ? { t: "move", x: p.x, y: p.y, f: step.f ?? 6 } : null; }
    case "drag": {
      const a = await resolvePoint(F, step.from), b = await resolvePoint(F, step.to);
      if (!a || !b) return null;
      return { t: "drag", x0: a.x, y0: a.y, x1: b.x, y1: b.y, f: step.f ?? 10, conserve: !!step.conserve };
    }
    case "key": return { t: "key", k: step.k, mods: step.mods ?? [], f: step.f ?? 6 };
    case "hold": return { t: "hold", k: step.k, f: step.f ?? 20 };
    case "cheat": return { t: "cheat", text: step.text, f: step.f ?? 10 };
    case "poke": return { t: "poke", o: step.o, f: step.f ?? 6 };
    case "wait": return { t: "wait", f: step.f ?? 20 };
    case "probe_esc": return { t: "probe_esc" };
    case "probe_key": return { t: "probe_key", k: step.k };
    case "saveload": return { t: "saveload", slot: step.slot ?? 39 };
  }
  return null;
}

// ------------------------------------------------------------------------------------------- sondas
const mission = s => s?.mission && s.mission.ready ? s.mission : null;
/** unidade que recebe as ordens (a ativa) */
const actorOf = m => (m.activeId === m.heroId ? m.hero : m.own.find(u => u.id === m.activeId) ?? m.hero);

/**
 * Teclas do README (C:\GOG Games\Rage of Mages II\README.TXT, "Hotkeys") que valem no jogo de UM jogador, com o efeito esperado. `ok(b, a)` recebe as
 * amostras antes/depois (state completo). `custom(F, s0)` (opcional) monta a situação sozinho e devolve se a tecla teve efeito.
 * Fora da lista, de propósito: teclas SÓ de multiplayer (no original elas também não fazem nada em solo, exe 0x40d139/0x40cb7a; ver MP_ONLY_KEYS em
 * rules.mjs): W (quest log), Ctrl+K (nomes e clãs), Ctrl+T (estatísticas de rede); Alt+F4 é do sistema; Alt/Ctrl/Shift+clique são cliques (macros).
 * Atalho do rework fora do README: F10 (menu), Pause, Home, [ ] = - (velocidade/zoom).
 */
const sel = m => m.selectedIds ?? [];
const heroMask = m => (m.groups ?? []).find(g => g[0] === m.heroId)?.[1] ?? 0;
const GROUP_PRELUDE = [{ t: "key", k: "e", f: 3 }, { t: "key", k: "1", mods: ["Control"], f: 3 }, { t: "click", x: 420, y: 560, b: "right", mods: [], f: 6 }];   // salva o grupo 1 e desseleciona (botão direito); se o clique não desselecionou, a sonda fica inconclusiva (ok)
const settingsOrAi = (b, a) => mission(a).settings !== mission(b).settings || JSON.stringify(mission(a).ai) !== JSON.stringify(mission(b).ai);
export const README_PROBES = [
  { id: "Escape", k: "Escape", scenes: ["mission", "town", "shop", "inn", "globalmap"], pre: s => cleanMission(s), ok: (b, a) => a.modalDepth > b.modalDepth, doc: "ESC - menu" },
  { id: "F1", k: "F1", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => a.modalDepth > b.modalDepth, doc: "F1 - help menu" },
  { id: "F2", k: "F2", scenes: ["mission", "town", "shop", "inn", "globalmap"], pre: s => cleanMission(s), ok: (b, a) => a.modalDepth > b.modalDepth, doc: "F2 - save game" },
  { id: "F3", k: "F3", scenes: ["mission", "town", "shop", "inn", "globalmap"], pre: s => cleanMission(s), ok: (b, a) => a.modalDepth > b.modalDepth, doc: "F3 - load game" },
  { id: "F10", k: "F10", scenes: ["mission", "town", "shop", "inn", "globalmap"], pre: s => cleanMission(s), ok: (b, a) => a.modalDepth > b.modalDepth, doc: "F10 - menu do jogo (extra do rework)" },
  { id: "i", k: "i", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => mission(a).windows.inv !== mission(b).windows.inv, doc: "~ or I - open/close inventory" },
  { id: "`", k: "`", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => mission(a).windows.inv !== mission(b).windows.inv, doc: "~ or I - open/close inventory" },
  { id: "q", k: "q", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).spellsKnown.length > 0, ok: (b, a) => mission(a).windows.book !== mission(b).windows.book, doc: "Q or B - open/close spellbook" },
  { id: "b", k: "b", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).spellsKnown.length > 0, ok: (b, a) => mission(a).windows.book !== mission(b).windows.book, doc: "Q or B - open/close spellbook" },
  { id: "space", k: " ", scenes: ["mission"], pre: s => cleanMission(s),
    ok: (b, a) => mission(a).windows.inv !== mission(b).windows.inv || mission(a).windows.book !== mission(b).windows.book, doc: "SPACE - open/close inventory & spellbook" },
  { id: "Tab", k: "Tab", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => mission(a).infoMode !== mission(b).infoMode, doc: "TAB - stats/picture mode in info panel" },
  ...["o", "h", "l", "w", "f", "n", "u", "c"].map(c => ({
    id: `Ctrl+${c.toUpperCase()}`, k: c, mods: ["Control"], scenes: ["mission"], pre: s => cleanMission(s), ok: settingsOrAi,
    doc: { o: "CTRL+O - smoothing on/off", h: "CTRL+H - show health on/off", l: "CTRL+L - flying damage on/off", w: "CTRL+W - change retreat mode", f: "CTRL+F - change formation mode", n: "CTRL+N - day/night changes on/off", u: "CTRL+U - change autocasting mode", c: "CTRL+C - switch color pattern of messages" }[c],
  })),
  { id: "NumpadAdd", k: "NumpadAdd", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).speedLevel < 8, ok: (b, a) => mission(a).speed !== mission(b).speed, doc: "Keypad+ - change game speed" },
  { id: "NumpadSubtract", k: "NumpadSubtract", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).speedLevel > 0, ok: (b, a) => mission(a).speed !== mission(b).speed, doc: "Keypad- - change game speed" },
  { id: "Backspace", k: "Backspace", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).consoleMsgs > 0, ok: (b, a) => mission(a).consoleMsgs === 0, doc: "BACKSPACE - clear all messages" },
  { id: "m", k: "m", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => mission(a).mode === "move", doc: "M - move" },
  { id: "a", k: "a", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => mission(a).mode === "attack", doc: "A - attack" },
  { id: "s", k: "s", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => mission(a).mode === "swarm", doc: "S - swarm (move & attack)" },
  { id: "c", k: "c", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).spellsKnown.length > 0, ok: (b, a) => mission(a).mode === "cast" || mission(a).windows.book, doc: "C - cast" },
  { id: "g", k: "g", scenes: ["mission"], pre: s => quietMission(s), ok: (b, a) => actorOf(mission(a)).order === "guard", doc: "G - guard" },
  { id: "d", k: "d", scenes: ["mission"], pre: s => quietMission(s) && mission(s).own.filter(u => u.alive && !u.dyn).length >= 2, ok: (b, a) => actorOf(mission(a)).order === "defend", doc: "D - defend (precisa de um aliado)" },
  { id: "t", k: "t", scenes: ["mission"], pre: s => quietMission(s), ok: (b, a) => actorOf(mission(a)).order === "hold", doc: "T - stand ground" },
  { id: "l", k: "l", scenes: ["mission"], pre: s => quietMission(s), ok: (b, a) => actorOf(mission(a)).order === "still", doc: "L - stand still (do not attack anybody)" },
  { id: "r", k: "r", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).near.some(u => u.hostile && u.active && Math.hypot(u.cx - mission(s).hero.cx, u.cy - mission(s).hero.cy) <= 6), ok: (b, a) => actorOf(mission(a)).order === "retreat" || actorOf(mission(a)).state !== "idle", doc: "R - retreat" },
  { id: "p", k: "p", scenes: ["mission"], pre: s => quietMission(s) && (mission(s).inv.ground ?? []).some(l => Math.hypot(l.x - mission(s).hero.cx, l.y - mission(s).hero.cy) <= 12 && l.x !== mission(s).hero.cx),
    ok: (b, a) => mission(a).pickupAll || actorOf(mission(a)).order === "pickup" || (mission(a).inv.ground ?? []).length < (mission(b).inv.ground ?? []).length, doc: "P - pickup all sacks (for heroes only)" },
  { id: "e", k: "e", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).own.filter(u => u.alive && !u.dyn).length >= 2, prelude: [{ t: "click", x: 420, y: 560, b: "right", mods: [], f: 6 }],
    ok: (b, a) => sel(mission(b)).length > 1 || sel(mission(a)).length > 1, doc: "E - select all of your mercenaries" },
  { id: "Ctrl+2", k: "2", mods: ["Control"], scenes: ["mission"], pre: s => cleanMission(s) && heroMask(mission(s)) !== 4, prelude: [{ t: "key", k: "e", f: 3 }], ok: (b, a) => JSON.stringify(mission(a).groups) !== JSON.stringify(mission(b).groups), doc: "CTRL+<1..9> - save group selection" },
  { id: "Ctrl+Shift+3", k: "3", mods: ["Control", "Shift"], scenes: ["mission"], pre: s => cleanMission(s) && !(heroMask(mission(s)) & 8), prelude: [{ t: "key", k: "e", f: 3 }], ok: (b, a) => (heroMask(mission(a)) & 8) !== 0, doc: "CTRL+SHIFT+<1..9> - save group selection (multigroup mode)" },
  { id: "1", k: "1", scenes: ["mission"], pre: s => cleanMission(s), prelude: GROUP_PRELUDE, ok: (b, a) => sel(mission(b)).length > 0 || sel(mission(a)).includes(mission(a).heroId), doc: "<1..9> - restore group selection" },
  { id: "Alt+1", k: "1", mods: ["Alt"], scenes: ["mission"], pre: s => cleanMission(s), prelude: GROUP_PRELUDE, ok: (b, a) => sel(mission(b)).length > 0 || sel(mission(a)).includes(mission(a).heroId), doc: "ALT+<1..9> - restore group selection with screen centering" },
  { id: "Shift+1", k: "1", mods: ["Shift"], scenes: ["mission"], pre: s => cleanMission(s), prelude: GROUP_PRELUDE, ok: (b, a) => sel(mission(b)).length > 0 || sel(mission(a)).includes(mission(a).heroId), doc: "SHIFT+<1..9> - add group to selection" },
  { id: "Ctrl+F5", k: "F5", mods: ["Control"], scenes: ["mission"], pre: s => cleanMission(s) && mission(s).spellsKnown.length > 0, doc: "CTRL+<F4..F12> - set spell shortcut",
    custom: async (F) => {
      await F.execPrimitive({ t: "key", k: "c", mods: [], f: 6 }); await F.observe(6);
      const cell = (await F.session.eval(() => window.__qa.targets())).find(c => c.w === 37 && c.h === 37 && c.y >= 683 && c.x < 864);
      if (!cell) return true;
      await F.execPrimitive({ t: "move", x: cell.x, y: cell.y, f: 4 }); await F.observe(4);
      await withMods(F, ["Control"], () => F.session.page.keyboard.press("F5")); await F.observe(6);
      return !!mission(F.last)?.quick && mission(F.last).quick.includes("spell");
    } },
  { id: "F5", k: "F5", scenes: ["mission"], pre: s => cleanMission(s) && mission(s).spellsKnown.length > 0, doc: "<F4..F12> - use spell/item shortcut", needsQuick: true,
    custom: async (F) => {
      await F.execPrimitive({ t: "key", k: "c", mods: [], f: 6 }); await F.observe(6);
      const cell = (await F.session.eval(() => window.__qa.targets())).find(c => c.w === 37 && c.h === 37 && c.y >= 683 && c.x < 864);
      if (!cell) return true;
      await F.execPrimitive({ t: "move", x: cell.x, y: cell.y, f: 4 }); await F.observe(4);
      await withMods(F, ["Control"], () => F.session.page.keyboard.press("F6")); await F.observe(6);
      await F.session.key("Escape"); await F.observe(6);                        // sai do modo de lançamento / fecha o livro
      const mid = JSON.parse(JSON.stringify(F.last));
      await F.session.page.keyboard.press("F6"); await F.observe(8);
      const m = mission(F.last), m0 = mission(mid);
      return !!m && (m.mode === "cast" || m.spell !== m0.spell || m.hero.order !== m0.hero.order || m.windows.book !== m0.windows.book);
    } },
  { id: "Enter", k: "Enter", scenes: ["mission"], pre: s => cleanMission(s), ok: (b, a) => mission(a).windows.console, doc: "ENTER - send message" },
];

/** sem inimigo por perto (a IA converte guard/hold/defend em ataque se houver alvo) e com o herói ativo (aliados guardam a ordem como modo de IA, não em `order`) */
function quietMission(s) { const m = mission(s); return cleanMission(s) && m.activeId === m.heroId && !m.near.some(u => u.hostile && u.active); }

function cleanMission(s) {
  const m = mission(s);
  return !!m && s.modalDepth === 0 && !m.mode && !m.windows.dialog && !m.windows.console && !m.windows.dragging && !m.windows.overlay && !m.ended && m.hero.alive;
}

const withMods = async (F, mods, fn) => { for (const x of mods ?? []) await F.session.page.keyboard.down(x); try { await fn(); } finally { for (const x of mods ?? []) await F.session.page.keyboard.up(x); } };

/** Tecla do README tem efeito? Só vale a partir de um estado limpo. */
export async function probeKey(F, a) {
  const spec = README_PROBES.find(p => p.id === a.k);
  if (!spec) return;
  const s0 = F.last;
  if (!spec.scenes.includes(s0.scene)) return;
  if (s0.scene === "mission" ? !spec.pre(s0) : s0.modalDepth !== 0) return;
  if (spec.custom) {
    // a sonda monta a situação sozinha (ex.: abrir o livro e pôr o ponteiro numa célula antes de Ctrl+F5)
    let ok = true;
    try { ok = await spec.custom(F); } catch { return; }
    if (!ok) F.finding("KEY_NO_EFFECT", `${spec.id}@${s0.scene}`, `tecla "${spec.id}" (README: ${spec.doc}) sem efeito observável na cena ${s0.scene}`);
    await F.cleanup();
    return;
  }
  for (const p of spec.prelude ?? []) { await F.execPrimitive(p); await F.observe(p.f ?? 4); }
  if (spec.needsMove) {
    // afasta a câmera do herói (tenta para a direita, depois para a esquerda: pode estar na borda do mapa)
    const c0 = mission(F.last)?.cam;
    let moved = false;
    for (const k of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) {
      await F.execPrimitive({ t: "hold", k, f: 25 });
      const c1 = mission(F.last)?.cam;
      if (c0 && c1 && (Math.abs(c1.x - c0.x) > 40 || Math.abs(c1.y - c0.y) > 40)) { moved = true; break; }
    }
    if (!moved) return;
  }
  const bb = JSON.parse(JSON.stringify(F.last));
  await withMods(F, spec.mods, () => F.session.page.keyboard.press(spec.k));
  await F.observe(10);
  const after = F.last;
  let ok = true;
  try { ok = spec.ok(bb, after); } catch { return; }   // a cena mudou no meio da sonda (ex.: o clique anterior ainda carregava)
  if (!ok) F.finding("KEY_NO_EFFECT", `${spec.id}@${s0.scene}`, `tecla "${spec.id}" (README: ${spec.doc}) sem efeito observável na cena ${s0.scene}`);
  await F.cleanup();
}

/** Esc deve abrir o menu e fechar cada janela aberta, uma por vez */
export async function probeEsc(F) {
  let s = F.last;
  if (s.scene === "mission") {
    const m = mission(s);
    if (!m || m.windows.dialog || m.windows.console || m.windows.dragging || m.windows.overlay || m.ended || m.mode) { if (s.modalDepth === 0) return; }
  }
  if (s.modalDepth === 0 && !["mission", "town", "shop", "inn", "globalmap"].includes(s.scene)) return;
  if (s.modalDepth === 0) {
    await F.session.key("Escape");
    await F.observe(12);
    s = F.last;
    if (s.modalDepth === 0) {
      // o 1º Esc pode ter fechado uma conversa/dica/modo (inn, loja, missão): o 2º deve abrir o menu
      await F.session.key("Escape"); await F.observe(12); s = F.last;
    }
    if (s.modalDepth === 0) { if (s.scene === "mission" && (mission(s)?.mode || mission(s)?.windows.inv)) return; F.finding("KEY_NO_EFFECT", `Escape@${s.scene}`, `Esc não abriu o menu na cena ${s.scene}`); return; }
  }
  for (let i = 0; i < 6 && F.last.modalDepth > 0; i++) {
    const d = F.last.modalDepth;
    await F.session.key("Escape");
    await F.observe(12);
    if (F.last.modalDepth >= d) {
      await F.observe(30);
      if (F.last.modalDepth >= d) { F.finding("ESC_NOT_CLOSING", `${F.last.scene}:depth${d}`, `Esc não fechou a janela do topo (profundidade ${d}) na cena ${F.last.scene}${F.lastAction ? `; ação anterior ${JSON.stringify(F.lastAction).slice(0, 160)}` : ""}`); await F.cleanup(true); return; }
    }
  }
}

const multiset = s => {
  const m = mission(s);
  const out = [];
  for (const [id, n] of m.inv.pack) for (let i = 0; i < n; i++) out.push(String(id));
  for (const id of Object.values(m.inv.equip)) if (id) out.push(String(id));
  for (const l of m.inv.ground) for (const id of l.items) out.push(String(id));
  return out.sort();
};
export const totalGold = s => { const m = mission(s); return m.inv.heldGold + m.inv.unitGold + m.inv.ground.reduce((a, l) => a + l.gold, 0); };

export function diffMultiset(a, b) {
  const cnt = new Map();
  for (const x of a) cnt.set(x, (cnt.get(x) ?? 0) + 1);
  for (const x of b) cnt.set(x, (cnt.get(x) ?? 0) - 1);
  return [...cnt].filter(([, n]) => n !== 0).map(([id, n]) => `${n > 0 ? "perdido" : "ganho"} ${id}${Math.abs(n) > 1 ? ` x${Math.abs(n)}` : ""}`);
}

/** conservação de itens/ouro em torno de uma ação de arrastar/clicar na mochila */
export function conservationBefore(F) { const s = F.last; return mission(s) ? { items: multiset(s), gold: totalGold(s), dragging: mission(s).windows.dragging } : null; }
export function conservationAfter(F, before) {
  const s = F.last;
  if (!before || !mission(s) || before.dragging || mission(s).windows.dragging || mission(s).ended) return;
  const d = diffMultiset(before.items, multiset(s));
  const g = totalGold(s) - before.gold;
  if (d.length || g !== 0) F.finding("ITEM_CONSERVATION", d.length ? d[0].split(" ")[0] : "ouro", `itens: ${d.slice(0, 4).join(", ") || "iguais"}; ouro ${g >= 0 ? "+" : ""}${g} (mochila+equipamento+chão)`);
}

/** salvar e carregar não pode mudar o estado do jogo */
export async function probeSaveLoad(F, a) {
  const s0 = F.last, m0 = mission(s0);
  if (!m0 || s0.modalDepth > 0 || m0.windows.dialog || m0.windows.dragging || m0.ended) return;
  const slot = a.slot ?? 39;
  const saved = await F.session.eval(sl => window.__qa.saveSlot(sl), slot);
  if (!saved || !saved.ok) { F.finding("PROBE_ERROR", "saveSlot", `saveToSlot falhou: ${JSON.stringify(saved)}`); return; }
  await F.session.eval(sl => { window.__qa.freezeNext = true; return window.__qa.loadSlot(sl); }, slot);
  await F.session.settleScene();
  await F.session.waitScene("mission");
  await F.session.step(2);
  const after = await F.session.eval(() => window.__qa.summary());
  await F.session.eval(() => window.__qa.freeze(false));
  F.resetMem();
  const diffs = [];
  const A = saved.summary, B = after;
  if (!B) { F.finding("SAVE_LOAD_DIFF", "sem-resumo", "depois de carregar a cena não devolveu resumo"); return; }
  for (const k of Object.keys(A)) {
    if (JSON.stringify(A[k]) === JSON.stringify(B[k])) continue;
    if (Array.isArray(A[k]) && Array.isArray(B[k])) {
      const sa = new Set(A[k]), sb = new Set(B[k]);
      const only = [...sa].filter(x => !sb.has(x)).slice(0, 3).concat([...sb].filter(x => !sa.has(x)).slice(0, 3));
      diffs.push(`${k}: ${only.join(" | ")}`);
    } else diffs.push(`${k}: ${JSON.stringify(A[k]).slice(0, 80)} -> ${JSON.stringify(B[k]).slice(0, 80)}`);
  }
  if (diffs.length) {
    const keys = diffs.map(d => d.split(":")[0]);
    F.finding("SAVE_LOAD_DIFF", keys.join("+"), `salvar+carregar mudou: ${diffs.slice(0, 5).join(" ;; ")}`, keys.every(k => k === "fog") ? { severity: "low" } : {});
  }
}

export { TPS };
