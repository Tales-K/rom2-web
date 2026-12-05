/**
 * Frente HOTKEYS (19/10): registro único de atalhos (ui/hotkeymap.ts), grupos de seleção (mission/selection.ts), teclas de opção
 * (mission/optionkeys.ts: textos conferidos com main.txt), velocidade do jogo em 9 níveis, atalhos F4..F12, "Stand still" (L) e "pegar tudo" (P).
 * Gabarito = allods2.exe (0x40c8a0/0x484a76/0x4164cd...) e o original rodando (harness, notes/hotkeys-original.md).
 * `npx tsx src/sim/test/hotkeys.ts`
 */
import { Grid } from "../grid";
import { TICK_MS } from "../types";
import { World, type Unit, type UnitInit } from "../world";
import { fromTemplate, genericStats, heroDerived, type TemplateJson } from "../stats";
import { HOTKEYS, README_HOTKEYS, chordLabel, clickKind, matchHotkey, type KeyLike } from "../../ui/hotkeymap";
import { GroupBook, SelectionSet, centroid } from "../../mission/selection";
import { OPTION_MSG, applyOptionKey, COLORS_TEXT, type OptionSettings } from "../../mission/optionkeys";
import { SPEED_FACTORS, SPEED_INTERVAL_MS, SPEED_LEVELS, SPEED_MSG_BASE, SPEED_NORMAL, SPEED_TEXT, SPEED_TPS, migrateSpeedFactor, speedFactor, speedLevel, stepSpeed } from "../../mission/gamespeed";
import { normalizeQuick, setQuick } from "../../mission/quickkeys";

type NodeProc = { getBuiltinModule(m: string): unknown; exitCode?: number };
const proc = (globalThis as unknown as { process: NodeProc }).process;
const { readFileSync } = proc.getBuiltinModule("node:fs") as { readFileSync(p: string, enc: "utf8"): string };
const { dirname, join } = proc.getBuiltinModule("node:path") as { dirname(p: string): string; join(...p: string[]): string };
const { fileURLToPath } = proc.getBuiltinModule("node:url") as { fileURLToPath(u: string): string };
const PUB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public");
const json = <T>(rel: string): T => JSON.parse(readFileSync(join(PUB, rel), "utf8")) as T;

let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log(`  ok   ${msg}`); } else { failures++; console.log(`  FALHOU: ${msg}`); }
}

/** tecla como o navegador a entrega */
const K = (code: string, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}, key = code.replace(/^Key/, "").replace(/^Digit/, "").toLowerCase()): KeyLike =>
  ({ key, code, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, shiftKey: !!mods.shift });
const id = (e: KeyLike) => matchHotkey(e, "mission")?.id;

// ---------------------------------------------------------------------------------------------------------------- registro
console.log("\n[registro] cobertura do README do original (bloco Hotkeys)");
{
  const README = [
    "ESC - menu", "F1 - help menu", "F2 - save game", "F3 - load game (single player) / diplomacy (multiplayer)", "~ or I - open/close inventory",
    "Q or B - open/close spellbook", "W - open/close quest log (multiplayer only)", "SPACE - open/close inventory & spellbook, return to game after death (multiplayer)",
    "TAB - stats/picture mode in info panel", "CTRL+O - smoothing on/off", "CTRL+H - show health on/off", "CTRL+L - flying damage on/off",
    "CTRL+W - change retreat mode", "CTRL+F - change formation mode", "CTRL+N - day/night changes on/off", "CTRL+U - change autocasting mode",
    "CTRL+K - show player names and clans on/off (multiplayer)", "CTRL+T - network statistic on/off (multiplayer)", "CTRL+C - switch color pattern of messages (multiplayer)",
    "Keypad+, Keypad- - change game speed", "M - move", "A - attack", "G - guard", "D - defend", "C - cast", "S - swarm (move & attack)", "T - stand ground", "R - retreat",
    "P - pickup all sacks (for heroes only)", "L - stand still (do not attack anybody)", "E - select all of your mercenaries",
    "CTRL+<1..9> - save group selection", "CTRL+SHIFT+<1..9> - save group selection (multigroup mode)", "<1..9> - restore group selection",
    "ALT+<1..9> - restore group selection with screen centering", "SHIFT+<1..9> - add group to selection", "CTRL+<F4..F12> - set spell shortcut",
    "SHIFT+<F4..F12> - set inventory item shortcut", "<F4..F12> - use spell/item shortcut", "CTRL+A - select/deselect spell for autocasting",
    "ENTER - send message (multiplayer)", "BACKSPACE - clear all messages",
  ];
  const have = new Set(README_HOTKEYS);
  const missing = README.filter(l => !have.has(l));
  check(missing.length === 0, `todas as ${README.length} linhas do README têm entrada no registro${missing.length ? ` (faltam: ${missing.join(" | ")})` : ""}`);
  check(new Set(HOTKEYS.map(h => h.id)).size === HOTKEYS.length, "ids únicos");
  check(HOTKEYS.filter(h => h.mp).map(h => h.id).sort().join() === "netStats,playerNames,questLog", "só multiplayer: W, Ctrl+K, Ctrl+T");
  check(chordLabel("smoothing") === "Ctrl+O" && chordLabel("groupAdd") === "Shift+1", "rótulo do atalho");
}

console.log("\n[registro] casamento de teclas e modificadores");
{
  check(id(K("KeyO", { ctrl: true })) === "smoothing", "Ctrl+O = smoothing");
  check(id(K("KeyH", { ctrl: true })) === "showHealth", "Ctrl+H = show health");
  check(id(K("KeyH")) === undefined && id(K("KeyF")) === undefined && id(K("Home", {}, "Home")) === undefined, "H, F e Home sozinhos não fazem nada (como no original)");
  check(id(K("KeyL", { ctrl: true })) === "flyingDamage" && id(K("KeyL")) === "still", "Ctrl+L = flying damage; L = stand still");
  check(id(K("KeyW", { ctrl: true })) === "retreatMode" && id(K("KeyW")) === "questLog", "Ctrl+W = retreat mode; W = quest log (só multiplayer)");
  check(id(K("KeyW", { ctrl: true, alt: true })) === "retreatMode", "Ctrl+Alt+W (alias: o Chrome reserva Ctrl+W)");
  check(id(K("KeyF", { ctrl: true })) === "formationMode", "Ctrl+F = formation mode");
  check(id(K("KeyN", { ctrl: true })) === "dayNight" && id(K("KeyU", { ctrl: true })) === "autocastMode" && id(K("KeyC", { ctrl: true })) === "messageColors", "Ctrl+N / Ctrl+U / Ctrl+C");
  check(id(K("KeyA", { ctrl: true })) === "chooseAttackSpell" && id(K("KeyA")) === "attack" && id(K("KeyA", { shift: true })) === "attack", "Ctrl+A = magia de ataque; A / Shift+A = attack");
  check(["move", "attack", "guard", "defend", "cast", "swarm", "stand", "retreat", "pickupAll", "still", "selectMercs"].join() ===
    ["KeyM", "KeyA", "KeyG", "KeyD", "KeyC", "KeyS", "KeyT", "KeyR", "KeyP", "KeyL", "KeyE"].map(c => id(K(c))).join(), "M A G D C S T R P L E");
  check(id(K("KeyE", { ctrl: true })) === "selectMercs", "Ctrl+E também seleciona todos (README: Can't Select Character in Game)");
  check(id(K("KeyK", { ctrl: true })) === "playerNames" && id(K("KeyT", { ctrl: true })) === "netStats", "Ctrl+K / Ctrl+T (só multiplayer)");
  check(id(K("KeyI")) === "inventory" && id(K("Backquote", {}, "`")) === "inventory" && id(K("Backquote", { shift: true }, "~")) === "inventory", "I e ~");
  check(id(K("KeyQ")) === "spellbook" && id(K("KeyB")) === "spellbook", "Q e B");
  check(id(K("Space", {}, " ")) === "panels" && id(K("Tab", {}, "Tab")) === "infoMode" && id(K("Pause", {}, "Pause")) === "pause", "Espaço / Tab / Pause");
  check(id(K("NumpadAdd", {}, "+")) === "speedUp" && id(K("NumpadSubtract", {}, "-")) === "speedDown", "Keypad+ / Keypad-");
  check(id(K("Equal", { shift: true }, "+")) === undefined && id(K("Minus", {}, "-")) === undefined, "+ e - da linha principal não fazem nada (só os do teclado numérico mudam a velocidade)");
  check(id(K("Backspace", {}, "Backspace")) === "clearMessages" && id(K("Enter", {}, "Enter")) === "console", "Backspace / Enter");
  check(matchHotkey(K("F1", {}, "F1"), "mission")?.id === "help" && matchHotkey(K("F2", {}, "F2"), "global")?.id === "save" && matchHotkey(K("F3", {}, "F3"), "global")?.id === "load", "F1 / F2 / F3 (globais)");
  check(matchHotkey(K("KeyO", { ctrl: true }), "global") === undefined, "escopo global não pega teclas da missão");
  // grupos
  const g = (mods: { ctrl?: boolean; alt?: boolean; shift?: boolean }) => { const h = matchHotkey(K("Digit3", mods, "3"), "mission"); return `${h?.id}:${h?.arg}`; };
  check(g({ ctrl: true }) === "groupSave:3" && g({ ctrl: true, shift: true }) === "groupSaveMulti:3" && g({}) === "groupRestore:3" && g({ alt: true }) === "groupCenter:3" && g({ shift: true }) === "groupAdd:3",
    "grupos: Ctrl+n salva, Ctrl+Shift+n multigrupo, n restaura, Alt+n centraliza, Shift+n acrescenta");
  check(g({ ctrl: true, alt: true }) === "groupSave:3", "Ctrl+Alt+n salva (alias: o Chrome reserva Ctrl+1..9)");
  check(matchHotkey(K("Numpad7", {}, "7"), "mission")?.arg === 7, "teclado numérico também faz grupos");
  // F4..F12
  const f = (n: number, mods: { ctrl?: boolean; shift?: boolean }) => { const h = matchHotkey(K(`F${n}`, mods, `F${n}`), "mission"); return `${h?.id}:${h?.arg}`; };
  check(f(4, {}) === "quickUse:0" && f(10, {}) === "quickUse:6" && f(12, {}) === "quickUse:8" && f(5, { ctrl: true }) === "quickSetSpell:1" && f(9, { shift: true }) === "quickSetItem:5", "F4..F12 (F10 incluída): usa / Ctrl define magia / Shift define item");
  check(matchHotkey(K("F3", {}, "F3"), "mission")?.id === "load", "F3 não vira atalho de magia");
  // cliques
  check(clickKind({ altKey: true }) === "forceMove" && clickKind({ ctrlKey: true }) === "forceAttack" && clickKind({ shiftKey: true }) === "toggleSelect" && clickKind({}) === "normal", "Alt/Ctrl/Shift+clique");
}

// ---------------------------------------------------------------------------------------------------------------- grupos de seleção
console.log("\n[grupos] máscara por unidade (exe 0x4164cd / 0x416571 / 0x41644e)");
{
  const b = new GroupBook();
  const own = [1, 2, 3, 4];
  b.save(1, [1, 2]);
  check(b.members(1).join() === "1,2" && b.maskOf(1) === 2, "Ctrl+1 com {1,2}: máscara = 1<<1");
  b.save(2, [2, 3]);
  check(b.members(1).join() === "1" && b.members(2).join() === "2,3" && b.maskOf(2) === 4, "Ctrl+2 com {2,3}: a unidade 2 passa só para o grupo 2 (máscara substituída)");
  b.save(3, [1], true);
  check(b.members(3).join() === "1" && b.maskOf(1) === (2 | 8), "Ctrl+Shift+3: a unidade 1 fica nos grupos 1 e 3 (multigrupo)");
  check(b.restore(1, own).join() === "1", "1 restaura só o grupo 1");
  check(b.restore(2, own, [4]).join() === "2,3", "n substitui a seleção atual");
  check(b.restore(2, own, [4], true).join() === "4,2,3", "Shift+n acrescenta à seleção");
  check(b.restore(9, own).length === 0, "grupo vazio: nada selecionado");
  b.save(2, []);
  check(b.members(2).length === 0, "Ctrl+2 sem seleção esvazia o grupo");
  const c = new GroupBook(); c.load(b.snapshot());
  check(JSON.stringify(c.snapshot()) === JSON.stringify(b.snapshot()), "snapshot/load");
  c.load([[5, 2 | 1], "x", [6, 0]]);
  check(c.maskOf(5) === 2 && c.maskOf(6) === 0, "load descarta lixo e o bit 0");
  const ctr = centroid([{ x: 2, y: 4 }, { x: 4, y: 8 }]);
  check(ctr?.x === 3 && ctr?.y === 6 && centroid([]) === undefined, "Alt+n: média das posições");
  const s = new SelectionSet();
  s.set([5, 6]); check(s.toggle(7) && s.list.join() === "5,6,7", "Shift+clique inclui");
  check(!s.toggle(6) && s.list.join() === "5,7", "Shift+clique retira");
  s.promote(7); check(s.primary === 7, "promote");
  s.prune(x => x !== 5); check(s.list.join() === "7", "prune");
  // (os destinos espalhados da ordem de mover a vários saíram: o cliente 0x418bc3 manda a célula clicada uma vez e o servidor 0x5703c0
  // faz a formação — sim/test/ai.ts "[formação]")
}

// ---------------------------------------------------------------------------------------------------------------- opções
console.log("\n[opções] Ctrl+O/H/L/W/F/N/C: mesmos campos do Game Options, textos de main.txt");
{
  const main = json<{ lines: string[] }>("data/texts/main.json").lines;
  const st: OptionSettings = { smoothing: true, dayNight: true, showHealth: true, damagePoints: true, altColors: false, formationMode: "auto", retreatMode: "never" };
  const want = (i: number) => main[i];
  check(main[OPTION_MSG.smoothing] === "Smoothing is Off" && main[OPTION_MSG.retreat] === "Retreat mode Off" && main[OPTION_MSG.formation + 1] === "Formation set to Auto", "índices de main.txt");
  check(applyOptionKey("smoothing", st, main) === "Smoothing is Off" && !st.smoothing, "Ctrl+O (padrão ligado) → Smoothing is Off");
  check(applyOptionKey("smoothing", st, main) === "Smoothing is On" && st.smoothing, "Ctrl+O de novo → On");
  check(applyOptionKey("dayNight", st, main) === want(0x68) && !st.dayNight && applyOptionKey("dayNight", st, main) === want(0x69), "Ctrl+N: Day/Night changes are Off / On");
  check(applyOptionKey("showHealth", st, main) === "Show Health Off" && !st.showHealth && applyOptionKey("showHealth", st, main) === "Show Health On", "Ctrl+H: Show Health Off / On");
  const fd1 = applyOptionKey("flyingDamage", st, main), dp1 = st.damagePoints, fd2 = applyOptionKey("flyingDamage", st, main), dp2 = st.damagePoints;
  check(fd1 === "Flying damage is Off" && dp1 === false && fd2 === "Flying damage is On" && dp2 === true, "Ctrl+L: Flying damage = \"Display damage points\"");
  // medido no original: Ctrl+F partindo de Auto: On, Off, Auto; Ctrl+W partindo de Off: Low, High, Off
  const seqF = [1, 2, 3].map(() => applyOptionKey("formationMode", st, main));
  check(seqF.join("|") === "Formation is On|Formation is Off|Formation set to Auto" && st.formationMode === "auto", `Ctrl+F: ${seqF.join(", ")}`);
  const seqW = [1, 2, 3].map(() => applyOptionKey("retreatMode", st, main));
  check(seqW.join("|") === "Retreat mode Low|Retreat mode High|Retreat mode Off" && st.retreatMode === "never", `Ctrl+W: ${seqW.join(", ")}`);
  check(applyOptionKey("messageColors", st, main) === "Alternative message colors" && st.altColors === true && applyOptionKey("messageColors", st, main) === "Standard message colors" && COLORS_TEXT.length === 2, "Ctrl+C: Alternative / Standard message colors");
  check(applyOptionKey("retreatMode", st, undefined) === "Retreat mode Low", "sem main.txt carregado usa os textos embutidos");
}

console.log("\n[velocidade] 9 níveis (exe 0x48bfaa: 8,10,12,14,16,20,24,28,32 tiques/s)");
{
  const main = json<{ lines: string[] }>("data/texts/main.json").lines;
  check(SPEED_LEVELS === 9 && SPEED_NORMAL === 4 && speedFactor(SPEED_NORMAL) === 1.0081, "9 níveis, normal = 4 = 1,0081 (16,13 tiques/s)");
  check(SPEED_INTERVAL_MS.join() === "125,100,83,71,62,50,41,35,31", "intervalo inteiro 1000/Hz por nível (exe 0x48bfaa: this+0x418)");
  const tps = SPEED_TPS.map(t => Math.round(t * 100) / 100);
  check(tps[4] === 16.13 && tps[6] === 24.39 && tps[8] === 32.26 && tps[0] === 8 && tps[2] === 12.05, "tiques reais/s por nível (medido no original: 16,128 / 24,32 / 32,19 / 8,00 / 12,06)");
  // nosso laço (MissionScene.update): acc += dt × fator; um tique a cada TICK_MS — 60 s a 60 fps no normal = ~968 tiques como o original
  { let acc = 0, ticks = 0; for (let i = 0; i < 3600; i++) { acc += (1000 / 60) * speedFactor(SPEED_NORMAL); while (acc >= TICK_MS) { acc -= TICK_MS; ticks++; } }
    check(Math.abs(ticks - 968) <= 2, `60 s no nível normal = ${ticks} tiques (original: 968)`); }
  check(SPEED_TEXT.every((t, i) => main[SPEED_MSG_BASE + i] === t), "textos \"Game Speed is ...\" = main.txt 0x6c..0x74");
  check(speedLevel(1.0) === 4 && speedLevel(0.5) === 0 && speedLevel(4) === 8 && speedLevel(0.1) === 0, "nível mais próximo de um fator qualquer");
  check(migrateSpeedFactor(1.5) === speedFactor(4) && migrateSpeedFactor(0.75) === speedFactor(0) && migrateSpeedFactor(3) === speedFactor(8) && migrateSpeedFactor(1.0081) === 1.0081 && migrateSpeedFactor(1.25) === 1.25,
    "valores da tabela antiga (1,5 = normal) migram para o nível equivalente; os atuais não mudam");
  const up = stepSpeed(speedFactor(4), 1), dn = stepSpeed(speedFactor(4), -1);
  check(up.level === 5 && up.changed && dn.level === 3 && SPEED_FACTORS[5]! > SPEED_FACTORS[4]! && SPEED_FACTORS[3]! < SPEED_FACTORS[4]!, "Keypad+ sobe, Keypad- desce um nível");
  check(!stepSpeed(SPEED_FACTORS[8]!, 1).changed && stepSpeed(SPEED_FACTORS[8]!, 1).level === 8 && !stepSpeed(SPEED_FACTORS[0]!, -1).changed, "nos limites não muda");
  let f = speedFactor(4); let n = 0;
  while (stepSpeed(f, 1).changed) { f = stepSpeed(f, 1).factor; n++; }
  check(n === 4 && speedLevel(f) === 8, "de Normal ao máximo são 4 passos");
}

console.log("\n[atalhos F4..F12] gravados no personagem");
{
  let q = normalizeQuick(undefined);
  check(q.length === 9 && q.every(x => x === null), "9 posições vazias");
  q = setQuick(q, 0, "spell", "24");
  q = setQuick(q, 3, "item", "potion_h");
  q = setQuick(q, 5, "spell", "24");
  check(q[0] === null && q[5]?.id === "24" && q[3]?.kind === "item", "a mesma magia só ocupa um atalho (a anterior sai)");
  check(setQuick(q, 9, "spell", "1").length === 9 && normalizeQuick([{ kind: "x", id: "1" }, { kind: "item", id: 7 }])[1]?.id === "7", "posição fora de 0..8 ignorada; lixo descartado");
}

// ---------------------------------------------------------------------------------------------------------------- sim: stand still e pegar tudo
const templates = json<Record<string, TemplateJson & { template?: string }>>("data/unit-templates.json");
const TIMING = { attackTicks: 12, hitTick: 6, attackDelay: 4, dyingTicks: 14 };
function initOf(tid: string, player: number, x: number, y: number): UnitInit {
  const t = templates[tid]!;
  return { kind: String(t.typeId), typeId: Number(t.typeId), player, x, y, stats: fromTemplate(t, genericStats(String(t.name)), false), timing: TIMING, name: String(t.name) };
}
function makeWorld(): World {
  const g = new Grid(48, 48);
  for (let x = 0; x < 48; x++) { g.block[x] = 8; g.block[47 * 48 + x] = 8; g.block[x * 48] = 8; g.block[x * 48 + 47] = 8; }
  const w = new World(g, 3, 5);
  w.dip[1]![2] = 1; w.dip[2]![1] = 1;
  return w;
}
function hero(w: World, x: number, y: number): Unit {
  const st = heroDerived("Maga", true, true, { body: 19, reaction: 23, mind: 30, spirit: 42 }, { fire: 20, astral: 30 }, 7000, []);
  return w.spawn({ kind: "hero_mage", typeId: 0, player: 1, x, y, stats: st, timing: TIMING, isHero: true, name: "Maga" });
}
function blowsOf(order: { type: "none" } | { type: "hold" } | { type: "still" }): number {
  const w = makeWorld();
  const h = hero(w, 10, 10);
  const e = w.spawn(initOf("608", 2, 11, 10));   // o mago do teste tem alcance 1 (corpo a corpo)
  e.hp = e.maxHp = 5000; e.ai = { type: "hold" }; e.suspended = true;
  w.command(h, order);
  let blows = 0;
  for (let i = 0; i < 100; i++) { w.step(); for (const ev of w.events) if (ev.type === "attack" && ev.unit === h.id) blows++; w.events.length = 0; }
  return blows;
}
console.log("\n[L] Stand still: não ataca ninguém (tarefa 0x17); T/ocioso atacam ao alcance");
{
  const none = blowsOf({ type: "none" }), hold = blowsOf({ type: "hold" }), still = blowsOf({ type: "still" });
  check(none > 0 && hold > 0, `ocioso (${none}) e Stand ground (${hold}) golpeiam o inimigo ao alcance`);
  check(still === 0, `Stand still não golpeia (${still})`);
}

console.log("\n[P] Pegar todos os sacos: a ordem \"pickupAll\" do exe (0x419f2a: pacote 0x13 → 0x56dafe, classe 0x1a)");
{
  // [exe] o servidor escolhe: 0x56a909 toma a cabeça da lista de 0x559eed (a célula da unidade e os anéis 1..visão +0xa5 em volta dela,
  // só os sacos que ela alcança) a cada pensamento, e 0x56eb2d anda até ele e o pega (pares synth_m10_follow e synth_m10_pickcell);
  // sem saco à vista, Stand ground (a fila do vizinho mais próximo da cena, PickupAllQueue, era [est] e saiu)
  const w = makeWorld();
  const h = hero(w, 10, 10);
  w.addLoot(14, 10, 50, []); w.addLoot(10, 16, 30, []); w.addLoot(30, 30, 99, []); w.addLoot(12, 10, 20, []);
  w.command(h, { type: "pickupAll" }, true);
  const order: string[] = [];
  let i = 0;
  for (; i < 900 && (i < 2 || h.order.type === "pickupAll"); i++) {
    w.step();
    for (const ev of w.events) if (ev.type === "pickup") order.push(String(ev.gold));
    w.events.length = 0;
  }
  console.log(`  info: ordem ${order.join(",")} em ${i} tiques; ordem final ${h.order.type}, classe ${h.rec.task}`);
  check(order.length === 3 && h.gold === 100 && w.loot.length === 1, `os 3 sacos à vista, ouro 100, sobra o distante (${order.join(",")}; ${w.loot.length})`);
  check(h.order.type === "none" && (h.rec.task & 0xff) !== 0x1a, `sem mais sacos à vista a ordem acaba (Stand ground: classe ${h.rec.task})`);
  // outra ordem do jogador a substitui
  const w2 = makeWorld(); const h2 = hero(w2, 10, 10);
  w2.addLoot(20, 10, 5, []); w2.addLoot(22, 10, 5, []);
  w2.command(h2, { type: "pickupAll" }, true);
  for (let k = 0; k < 10; k++) w2.step();
  w2.command(h2, { type: "move", x: 10, y: 20 }, true);
  for (let k = 0; k < 5; k++) w2.step();
  check(h2.order.type === "move" && (h2.rec.task & 0xff) !== 0x1a, `uma ordem de mover do jogador substitui o "pegar tudo" (${h2.order.type}, classe ${h2.rec.task})`);
  const w3 = makeWorld(); const h3 = hero(w3, 5, 5);
  w3.command(h3, { type: "pickupAll" }, true);
  for (let k = 0; k < 40; k++) w3.step();
  check(h3.order.type === "none", `sem sacos: nada (${h3.order.type}, classe ${h3.rec.task})`);
}

console.log(`\n${passes} ok, ${failures} falhas`);
if (failures) proc.exitCode = 1;
