/**
 * REGISTRO ÚNICO de atalhos de teclado do jogo (sem PixiJS: testável em Node). Fonte: "Hotkeys" do README.TXT do original e o texto da
 * janela F1 (main.res text/help.txt), conferidos no allods2.exe (tratadores de WM_KEYDOWN 0x484a76 = janela principal e 0x40c8a0 = vista do
 * jogo; tabelas de salto em 0x40d297/0x40d32b/0x40d36b/0x484f96) e no original rodando (harness, 19/10; notes/hotkeys-original.md).
 *
 * Cada entrada diz QUAL tecla (por `KeyboardEvent.code`, independe do layout, ou pelo `key` quando o `code` não vem) com QUAIS modificadores
 * (true = exigido, false = proibido, ausente = indiferente, como as flags 0x6227d8 Ctrl / 0x6227dc Shift / 0x6227e0 Alt do exe) e qual `id`
 * de ação ela dispara. As cenas só traduzem o `id` em efeito (MissionScene.runHotkey; ui/hotkeys.ts para F2/F3/F10). Para acrescentar
 * uma tecla: uma linha em HOTKEYS (e, se for do README, em README_HOTKEYS).
 *
 * Aliases do navegador: Ctrl+W/N/T e Ctrl+1..9 são reservados pelo Chrome (a página não os recebe). Como o exe ignora Alt nos atalhos com Ctrl,
 * Ctrl+Alt+<tecla> também vale (Alt indiferente nas entradas com Ctrl): Ctrl+Alt+W = modo de recuo, Ctrl+Alt+1..9 = salvar grupo.
 */

export type HotkeyId =
  | "menu" | "help" | "save" | "load" | "gameMenu" | "inventory" | "spellbook" | "questLog" | "panels" | "infoMode" | "pause"
  | "smoothing" | "showHealth" | "flyingDamage" | "retreatMode" | "formationMode" | "dayNight" | "autocastMode" | "chooseAttackSpell"
  | "playerNames" | "netStats" | "messageColors" | "speedUp" | "speedDown" | "clearMessages" | "console"
  | "move" | "attack" | "guard" | "defend" | "cast" | "swarm" | "stand" | "retreat" | "pickupAll" | "still" | "selectMercs"
  | "groupSave" | "groupSaveMulti" | "groupRestore" | "groupCenter" | "groupAdd"
  | "quickSetSpell" | "quickSetItem" | "quickUse"
  | "centerHero" | "zoomIn" | "zoomOut" | "quickPotion" | "toggleFog";

export type HotkeyScope = "mission" | "global";
export interface Mods { ctrl?: boolean; alt?: boolean; shift?: boolean }
/** `codes`: valores de KeyboardEvent.code; `keys`: valores (minúsculos) de KeyboardEvent.key aceitos quando o code não identifica a tecla */
export interface KeyChord { codes: string[]; keys?: string[]; mods: Mods }

export interface HotkeyDef {
  id: HotkeyId;
  scope: HotkeyScope;
  /** linha do README.TXT / help.txt que esta entrada cumpre ("" = extra nosso, fora do README) */
  readme: string;
  chords: KeyChord[];
  /** só tem efeito no multiplayer (no jogo de um jogador a tecla não faz nada, como no original) */
  mp?: boolean;
  /** extra do rework (não existe no original) */
  extra?: boolean;
  /** argumento extra devolvido pelo matcher: 1..9 (grupos) / 0..8 (F4..F12) */
  arg?: "digit" | "fkey";
}

const L = (c: string): KeyChord["codes"] => [`Key${c.toUpperCase()}`];
const letter = (c: string, mods: Mods = {}): KeyChord => ({ codes: L(c), keys: [c.toLowerCase()], mods });
const code = (c: string, mods: Mods = {}, keys?: string[]): KeyChord => ({ codes: [c], keys, mods });
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(n => [`Digit${n}`, `Numpad${n}`]);
const FKEYS = [4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => `F${n}`);

export const HOTKEYS: readonly HotkeyDef[] = [
  // ---- janelas e menus
  { id: "menu", scope: "global", readme: "ESC - menu", chords: [code("Escape", {}, ["escape"])] },
  { id: "help", scope: "global", readme: "F1 - help menu", chords: [code("F1", {}, ["f1"])] },
  { id: "save", scope: "global", readme: "F2 - save game", chords: [code("F2", {}, ["f2"])] },
  { id: "load", scope: "global", readme: "F3 - load game (single player) / diplomacy (multiplayer)", chords: [code("F3", {}, ["f3"])] },
  { id: "gameMenu", scope: "global", readme: "", extra: true, chords: [code("F10", {}, ["f10"])] },
  { id: "inventory", scope: "mission", readme: "~ or I - open/close inventory", chords: [letter("i"), code("Backquote", {}, ["`", "~"])] },
  { id: "spellbook", scope: "mission", readme: "Q or B - open/close spellbook", chords: [letter("q"), letter("b")] },
  { id: "questLog", scope: "mission", readme: "W - open/close quest log (multiplayer only)", mp: true, chords: [letter("w", { ctrl: false })] },
  { id: "panels", scope: "mission", readme: "SPACE - open/close inventory & spellbook, return to game after death (multiplayer)", chords: [code("Space", {}, [" "])] },
  { id: "infoMode", scope: "mission", readme: "TAB - stats/picture mode in info panel", chords: [code("Tab", {}, ["tab"])] },
  { id: "pause", scope: "mission", readme: "", chords: [code("Pause", {}, ["pause"])] },
  // ---- opções (Ctrl+letra; os mesmos campos da janela Game Options)
  { id: "smoothing", scope: "mission", readme: "CTRL+O - smoothing on/off", chords: [letter("o", { ctrl: true })] },
  { id: "showHealth", scope: "mission", readme: "CTRL+H - show health on/off", chords: [letter("h", { ctrl: true })] },
  { id: "flyingDamage", scope: "mission", readme: "CTRL+L - flying damage on/off", chords: [letter("l", { ctrl: true })] },
  { id: "retreatMode", scope: "mission", readme: "CTRL+W - change retreat mode", chords: [letter("w", { ctrl: true })] },
  { id: "formationMode", scope: "mission", readme: "CTRL+F - change formation mode", chords: [letter("f", { ctrl: true })] },
  { id: "dayNight", scope: "mission", readme: "CTRL+N - day/night changes on/off", chords: [letter("n", { ctrl: true })] },
  { id: "autocastMode", scope: "mission", readme: "CTRL+U - change autocasting mode", chords: [letter("u", { ctrl: true })] },
  { id: "chooseAttackSpell", scope: "mission", readme: "CTRL+A - select/deselect spell for autocasting", chords: [letter("a", { ctrl: true, alt: false })] },
  { id: "playerNames", scope: "mission", readme: "CTRL+K - show player names and clans on/off (multiplayer)", mp: true, chords: [letter("k", { ctrl: true })] },
  { id: "netStats", scope: "mission", readme: "CTRL+T - network statistic on/off (multiplayer)", mp: true, chords: [letter("t", { ctrl: true })] },
  { id: "messageColors", scope: "mission", readme: "CTRL+C - switch color pattern of messages (multiplayer)", chords: [letter("c", { ctrl: true })] },
  { id: "speedUp", scope: "mission", readme: "Keypad+, Keypad- - change game speed", chords: [code("NumpadAdd", {}, []), code("BracketRight", {}, ["]"])] },
  { id: "speedDown", scope: "mission", readme: "Keypad+, Keypad- - change game speed", chords: [code("NumpadSubtract", {}, []), code("BracketLeft", {}, ["["])] },
  { id: "clearMessages", scope: "mission", readme: "BACKSPACE - clear all messages", chords: [code("Backspace", {}, ["backspace"])] },
  { id: "console", scope: "mission", readme: "ENTER - send message (multiplayer)", chords: [code("Enter", {}, ["enter"]), code("NumpadEnter", {}, [])] },
  // ---- comandos (o exe só os aceita sem Ctrl: flag 0x6227d8)
  { id: "move", scope: "mission", readme: "M - move", chords: [letter("m", { ctrl: false })] },
  { id: "attack", scope: "mission", readme: "A - attack", chords: [letter("a", { ctrl: false })] },
  { id: "guard", scope: "mission", readme: "G - guard", chords: [letter("g", { ctrl: false })] },
  { id: "defend", scope: "mission", readme: "D - defend", chords: [letter("d", { ctrl: false })] },
  { id: "cast", scope: "mission", readme: "C - cast", chords: [letter("c", { ctrl: false })] },
  { id: "swarm", scope: "mission", readme: "S - swarm (move & attack)", chords: [letter("s", { ctrl: false })] },
  { id: "stand", scope: "mission", readme: "T - stand ground", chords: [letter("t", { ctrl: false })] },
  { id: "retreat", scope: "mission", readme: "R - retreat", chords: [letter("r", { ctrl: false })] },
  { id: "pickupAll", scope: "mission", readme: "P - pickup all sacks (for heroes only)", chords: [letter("p", { ctrl: false })] },
  { id: "still", scope: "mission", readme: "L - stand still (do not attack anybody)", chords: [letter("l", { ctrl: false })] },
  { id: "selectMercs", scope: "mission", readme: "E - select all of your mercenaries", chords: [letter("e")] },
  // ---- grupos de seleção (exe 0x40c90b: com Ctrl salva, sem Ctrl restaura; Alt centraliza; Shift acrescenta)
  { id: "groupSave", scope: "mission", readme: "CTRL+<1..9> - save group selection", arg: "digit", chords: [{ codes: DIGITS, mods: { ctrl: true, shift: false } }] },
  { id: "groupSaveMulti", scope: "mission", readme: "CTRL+SHIFT+<1..9> - save group selection (multigroup mode)", arg: "digit", chords: [{ codes: DIGITS, mods: { ctrl: true, shift: true } }] },
  { id: "groupRestore", scope: "mission", readme: "<1..9> - restore group selection", arg: "digit", chords: [{ codes: DIGITS, mods: { ctrl: false, alt: false, shift: false } }] },
  { id: "groupCenter", scope: "mission", readme: "ALT+<1..9> - restore group selection with screen centering", arg: "digit", chords: [{ codes: DIGITS, mods: { ctrl: false, alt: true } }] },
  { id: "groupAdd", scope: "mission", readme: "SHIFT+<1..9> - add group to selection", arg: "digit", chords: [{ codes: DIGITS, mods: { ctrl: false, alt: false, shift: true } }] },
  // ---- atalhos de magia/item (9 posições F4..F12 gravadas no personagem)
  { id: "quickSetSpell", scope: "mission", readme: "CTRL+<F4..F12> - set spell shortcut", arg: "fkey", chords: [{ codes: FKEYS, mods: { ctrl: true } }] },
  { id: "quickSetItem", scope: "mission", readme: "SHIFT+<F4..F12> - set inventory item shortcut", arg: "fkey", chords: [{ codes: FKEYS, mods: { ctrl: false, shift: true } }] },
  { id: "quickUse", scope: "mission", readme: "<F4..F12> - use spell/item shortcut", arg: "fkey", chords: [{ codes: FKEYS, mods: { ctrl: false, shift: false } }] },
  // ---- extras do rework (fora do README)
  { id: "centerHero", scope: "mission", readme: "", extra: true, chords: [code("Home", {}, ["home"])] },
  { id: "zoomIn", scope: "mission", readme: "", extra: true, chords: [code("Equal", { ctrl: false }, ["=", "+"])] },
  { id: "zoomOut", scope: "mission", readme: "", extra: true, chords: [code("Minus", { ctrl: false }, ["-", "_"])] },
  { id: "quickPotion", scope: "mission", readme: "", extra: true, chords: [letter("h", { ctrl: false })] },
  { id: "toggleFog", scope: "mission", readme: "", extra: true, chords: [letter("f", { ctrl: false })] },
];

/** As linhas do bloco "Hotkeys" do README.TXT (o que `README_COVERAGE` confere nos testes). Só as teclas; "ALT/CTRL/SHIFT+CLICK" são do mouse. */
export const README_HOTKEYS: readonly string[] = [...new Set(HOTKEYS.map(h => h.readme).filter(Boolean))];

/** Cliques com modificador (README: ALT+CLICK force move, CTRL+CLICK force attack/swarm, SHIFT+CLICK add/remove unit to selection). */
export type ClickKind = "forceMove" | "forceAttack" | "toggleSelect" | "normal";
export function clickKind(e: { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean }): ClickKind {
  if (e.altKey) return "forceMove";
  if (e.ctrlKey) return "forceAttack";
  if (e.shiftKey) return "toggleSelect";
  return "normal";
}

export interface KeyLike { key: string; code?: string; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean }
export interface HotkeyHit { def: HotkeyDef; id: HotkeyId; /** 1..9 (grupos) ou 0..8 (F4..F12), conforme `def.arg` */ arg?: number }

function modsOk(m: Mods, e: KeyLike): boolean {
  const ctrl = !!(e.ctrlKey || e.metaKey), alt = !!e.altKey, shift = !!e.shiftKey;
  return (m.ctrl === undefined || m.ctrl === ctrl) && (m.alt === undefined || m.alt === alt) && (m.shift === undefined || m.shift === shift);
}

/** Qual entrada do registro casa com a tecla (`scope`: "mission" também aceita as globais). Devolve a primeira da ordem de HOTKEYS. */
export function matchHotkey(e: KeyLike, scope: HotkeyScope = "mission"): HotkeyHit | undefined {
  const key = e.key.toLowerCase();
  for (const def of HOTKEYS) {
    if (def.scope !== scope && !(scope === "mission" && def.scope === "global")) continue;
    for (const c of def.chords) {
      const byCode = !!e.code && c.codes.includes(e.code);
      const byKey = !e.code && !!c.keys?.includes(key);
      if (!(byCode || byKey) || !modsOk(c.mods, e)) continue;
      if (def.arg === "digit") return { def, id: def.id, arg: Number((e.code ?? e.key).replace(/\D/g, "")) };
      if (def.arg === "fkey") return { def, id: def.id, arg: Number(e.code!.slice(1)) - 4 };
      return { def, id: def.id };
    }
  }
  return undefined;
}

/** Texto do atalho para dicas/ajuda (primeira combinação da entrada), p.ex. "Ctrl+O". */
export function chordLabel(id: HotkeyId): string {
  const def = HOTKEYS.find(h => h.id === id);
  const c = def?.chords[0];
  if (!def || !c) return "";
  const base = c.codes[0]!.replace(/^Key/, "").replace(/^Digit/, "");
  return `${c.mods.ctrl ? "Ctrl+" : ""}${c.mods.alt ? "Alt+" : ""}${c.mods.shift ? "Shift+" : ""}${base}`;
}
