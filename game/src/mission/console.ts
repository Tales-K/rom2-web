/**
 * Console de mensagens da missão e trapaças (`#...`) do original — lógica pura (sem PixiJS/DOM), usada pela MissionScene e pelos
 * pilotos headless. Engenharia reversa em notes/cheats.md (allods2.exe: parser 0x4f3d68, senha 0x5674dc/0x567618, respostas 0x40e21d).
 *
 *  - Habilitar: digitar `##Coward` (sensível a maiúsculas; o original compara só o prefixo `##Cowar`). Resposta código 5.
 *    No rework o estado fica em `Settings.cheats` (desligado por padrão; ver docs/GAPS.md: no original vale só na sessão).
 *  - Enquanto desligado, toda linha `#...` é descartada em silêncio (como o original). Linhas sem `#` são chat.
 *  - Prefixos sensíveis a maiúsculas e com o espaço (`"#create "`), como `CString::Find(...) == 0`; "Gold" sem caixa (_stricmp).
 *  - Respostas para todos: 5 "has decided to become super-lame and cheat!", 6 "is grasping at straws! This is not a code...try again.",
 *    7 "has succesfully entered a cheat code!" (main.txt 221..226, formato "%s %s %s").
 */
import type { Unit, World } from "../sim/world";
import { fn_0x51f1c3 } from "../sim/exe/effects";

export const CHEAT_PASSWORD = "##Coward";
/** o original casa a entrada 1 da tabela (7 bytes) com o prefixo do texto */
const PASSWORD_PREFIX = CHEAT_PASSWORD.slice(0, 7);
export type CheatCode = 5 | 6 | 7;
/** linhas de main.txt (texts/main.json) de cada código: [antes do nome, depois do nome] */
export const CHEAT_TEXT_LINES: Record<CheatCode, [number, number]> = { 5: [221, 222], 6: [223, 224], 7: [225, 226] };
const FALLBACK: Record<CheatCode, [string, string]> = {
  5: ["Player", "has decided to become super-lame and cheat!"],
  6: ["Player", "is grasping at straws! This is not a code...try again."],
  7: ["Player", "has succesfully entered a cheat code!"],
};
/** "%s %s %s" do cliente (0x40e838...) */
export function cheatMessage(code: CheatCode, name: string, mainLines?: string[]): string {
  const [a, b] = CHEAT_TEXT_LINES[code];
  return `${mainLines?.[a] ?? FALLBACK[code][0]} ${name} ${mainLines?.[b] ?? FALLBACK[code][1]}`;
}
/** tempo de cada mensagem na lista da tela (0x4021fe(texto, cor, 5000)) */
export const CONSOLE_MESSAGE_MS = 5000;
/** magias do livro: o original aceita 1 ≤ n < nº de magias da tabela (29 → 1..28) e `+spells` põe 1..29 */
export const SPELL_COUNT = 29;

/** O que o console pede ao jogo (cena ou piloto headless). Tudo opcional que não for essencial à simulação. */
export interface ConsoleHost {
  world: World;
  /** herói do jogador local */
  hero: Unit;
  /** nome do jogador nas mensagens ("Player <nome> ...") */
  playerName: string;
  /** flag de trapaceiro (byte +0xa78 do jogador) */
  cheats(): boolean;
  setCheats(on: boolean): void;
  /** mensagem de sistema na lista de mensagens da tela */
  message(text: string): void;
  /** chat comum (linha sem `#`) */
  chat?(text: string): void;
  /** texto de main.txt (para as mensagens 5/6/7) */
  mainLines?: string[];
  /** itens (items.json) para `#create <item>` */
  items?: Record<string, { name?: unknown; serverName?: unknown }>;
  /** ouro do herói (+n); o cliente original ainda mostra "Picked up <n> gold" na lista (refs/original/console/c06_gold.png) */
  addGold?(n: number): void;
  /** item na mochila do herói */
  addItem?(id: string, count: number): void;
  /** o herói tem livro de magias (+0x140 ≠ 0); padrão: mago */
  hasSpellbook?(): boolean;
  /** põe a magia `id` no livro do herói */
  learnSpell?(id: number): void;
  /** cria `count` unidades do tipo `name` do jogador do herói perto dele (≤ 3 células); devolve quantas criou */
  summon?(name: string, count: number, hero: boolean): number;
  /** `#show map` (true) / `#hide map` (false) */
  showMap?(on: boolean): void;
  /** `#victory`: a mesma mensagem 0x430 da vitória da lógica */
  victory?(): void;
  /** `#event n`: mensagem 0x433(n) = fala `event<n>` da missão (0xff = falha) */
  event?(n: number): void;
  /** recolheu sacos (`#pickup all`): a cena integra os itens na mochila */
  afterPickup?(): void;
  /** depois de mudar atributos do herói (`+god`, `+spell`): a cena recalcula a interface */
  heroChanged?(): void;
  /** limite da proteção mágica do +god para a unidade (herói: `heroProtCap(spirit)`; padrão 100) */
  godCap?(u: Unit): number;
}

export interface ConsoleResult {
  /** o que a linha foi: chat, comando reconhecido (com ou sem efeito), senha, ignorada */
  kind: "chat" | "password" | "command" | "ignored" | "empty";
  /** comando reconhecido (`create`, `modify`, ...) */
  command?: string;
  /** código da resposta enviada (5/6/7) */
  code?: CheatCode;
}

// ------------------------------------------------------------------------------------------- +god

const ELEMENTS = ["fire", "water", "air", "earth", "astral"] as const;
/** 6 resistências físicas do exe (i = 0..5): 0 = golpe sem arma (garras, mordidas; "none" na sim) + as 5 armas */
const PHYSICAL = ["none", "blade", "axe", "bludgeon", "pike", "shooting"] as const;
const godUnits = new WeakMap<Unit, number>();
/**
 * `#modify ... +god` [0x5175fc]: proteções (6 palavras +0x102) e resistências físicas (6 bytes +0x10e) do bloco de bônus = 100,
 * depois o recálculo da unidade. No herói o recálculo limita a proteção a 70 + Spirit/2 (o original mostrou 78 com Spirit 17:
 * refs/original/console/c10b_summon.png) — `protCap`; monstros ficam com 100. Dano = int(d·(100−prot)/100 + 0,75): com 100, zero.
 * Os atributos são copiados (o template é compartilhado entre unidades).
 */
export function applyGod(u: Unit, protCap = 100): void {
  const resist = { ...u.stats.resist };
  for (const e of ELEMENTS) resist[e] = Math.max(resist[e] ?? 0, Math.min(100, protCap));
  const resistPhysical: Record<string, number> = { ...(u.stats.resistPhysical ?? {}) };
  for (const p of PHYSICAL) resistPhysical[p] = 100;
  u.stats = { ...u.stats, resist, resistPhysical };
  godUnits.set(u, protCap);
}
export function isGod(u: Unit): boolean { return godUnits.has(u); }
/** depois de um recálculo do herói (refreshHero troca `stats`), o +god volta a valer */
export function reapplyGod(u: Unit): void { const c = godUnits.get(u); if (c !== undefined) applyGod(u, c); }
/** limite de proteção do herói no recálculo (heroDerived: min(100, 70 + Spirit/2)) */
export const heroProtCap = (spirit: number): number => Math.min(100, 70 + Math.floor(spirit / 2));

// ------------------------------------------------------------------------------------------- comandos

/** 0x4f5083: "N resto" com atoi(N) > 0 → (N, resto); senão (1, texto) */
export function leadingCount(s: string): [number, string] {
  const sp = s.indexOf(" ");
  if (sp > 0) {
    const n = Number.parseInt(s.slice(0, sp), 10);   // atoi: dígitos iniciais
    if (n > 0) return [n, s.slice(sp + 1)];
  }
  return [1, s];
}

/** item pelo nome (fábrica 0x4fba5f): nome do jogo ou nome do servidor ("Common Iron Dagger"), sem caixa */
export function findItemByName(items: ConsoleHost["items"], name: string): string | undefined {
  if (!items) return undefined;
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  for (const [id, it] of Object.entries(items)) if (String(it.name ?? "").toLowerCase() === n) return id;
  for (const [id, it] of Object.entries(items)) if (String(it.serverName ?? "").toLowerCase() === n) return id;
  return undefined;
}

/**
 * Tipo de unidade pelo nome para `#summon` (o original tenta o nome como monstro 0x50dd41 e depois como humano 0x5143e4): nome do
 * template do data.bin ("Goblin", "Man_Sword", "Squirrel.2") ou nome exibido ("Swordsman"), sem caixa; devolve o id do template.
 */
export function findTemplate(templates: Record<string, unknown> | undefined, name: string): string | undefined {
  if (!templates) return undefined;
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  const ids = Object.keys(templates).sort((a, b) => Number(a) - Number(b));
  const field = (id: string, k: "template" | "name") => String((templates[id] as Record<string, unknown>)?.[k] ?? "").toLowerCase();
  return ids.find(id => field(id, "template") === n) ?? ids.find(id => field(id, "template").replace(/\.\d+$/, "") === n)
    ?? ids.find(id => field(id, "name") === n);
}

const trimLeft = (s: string): string => s.replace(/^\s+/, "");

/** Executa uma linha digitada no console (Enter). */
export function execConsoleLine(h: ConsoleHost, raw: string): ConsoleResult {
  const text = raw.replace(/[\r\n]/g, "");
  if (!text.trim()) return { kind: "empty" };
  if (text[0] !== "#") { h.chat?.(text); return { kind: "chat" }; }
  const say = (code: CheatCode, name = h.playerName): CheatCode => { h.message(cheatMessage(code, name, h.mainLines)); return code; };

  if (!h.cheats()) {
    // 0x4f4185: só a senha; o resto é descartado em silêncio
    if (text.startsWith(PASSWORD_PREFIX)) { h.setCheats(true); return { kind: "password", code: say(5) }; }
    return { kind: "ignored" };
  }
  // extensão do rework (o original ignora): desligar a opção
  if (text === "#cheats off") { h.setCheats(false); return { kind: "command", command: "cheats" }; }

  const w = h.world, hero = h.hero, me = hero.player;
  const after = (prefix: string) => trimLeft(text.slice(prefix.length));

  if (text.startsWith("#create ")) {
    const [n, what] = leadingCount(after("#create "));
    if (hero.state === "dying" || hero.state === "dead") return { kind: "command", command: "create", code: say(6) };   // +0x13c > 0
    if (what.toLowerCase() === "gold") {
      if (h.addGold) h.addGold(n); else { hero.gold += n; w.money[me] = (w.money[me] ?? 0) + n; }
      return { kind: "command", command: "create", code: say(7) };
    }
    // 0x4fa6c6: o nome até '{' (TrimRight) e a magia entre '{' e '}' (0x523913 → o texto do efeito). Só o livro ensina por aqui:
    // "Book Fire {teachSpell=Haste}" → a chave "3587#21" (sim/itemkey.ts); a magia pelo nome minúsculo (0x51f1c3, "fire_arrow"). Outra
    // magia no texto: o item sem ela [est]
    const brace = what.indexOf("{");
    const base = brace < 0 ? what : what.slice(0, brace).replace(/\s+$/, "");
    let id = findItemByName(h.items, base);
    if (!id) return { kind: "command", command: "create", code: say(6) };
    if (brace >= 0 && String((h.items?.[id] as { kind?: unknown } | undefined)?.kind ?? "") === "book") {
      const close = what.indexOf("}", brace);
      const m = /^\s*teachspell\s*=\s*([^:,]*)/.exec(what.slice(brace + 1, close < 0 ? undefined : close).toLowerCase());
      const spell = m ? fn_0x51f1c3(m[1]!.trim()) : -1;
      if (spell > 0) id = `${id}#${spell}`;
    }
    if (h.addItem) h.addItem(id, n); else hero.items = [...hero.items, ...new Array<string>(n).fill(id)];
    return { kind: "command", command: "create", code: say(7) };
  }

  if (text.startsWith("#modify ")) {
    let rest = after("#modify ");
    let who: "self" | "army";
    if (rest.startsWith("self")) { who = "self"; rest = trimLeft(rest.slice(4)); } else if (rest.startsWith("army")) { who = "army"; rest = trimLeft(rest.slice(4)); } else return { kind: "command", command: "modify" };
    let code: CheatCode | undefined;
    if (rest.startsWith("+god")) {
      const us = who === "self" ? [hero] : w.units.filter(u => u.player === me && u.alive);
      for (const u of us) { applyGod(u, h.godCap?.(u) ?? 100); w.syncCombat(u); }
      h.heroChanged?.();
      code = say(7);
    } else if (rest.startsWith("+spell ")) {
      if (who === "self" && (h.hasSpellbook ? h.hasSpellbook() : !!hero.heroInfo?.mage)) {
        const id = Number.parseInt(trimLeft(rest.slice(7)), 10) || 0;
        if (id > 0 && id < SPELL_COUNT) h.learnSpell?.(id);
        h.heroChanged?.();
        code = say(7);
      }
    } else if (rest.startsWith("+spells")) {
      if (who === "self" && (h.hasSpellbook ? h.hasSpellbook() : !!hero.heroInfo?.mage)) {
        for (let id = 1; id <= SPELL_COUNT; id++) h.learnSpell?.(id);
        h.heroChanged?.();
        code = say(7);
      }
    }
    // "+knowledge" só reenvia a tabela de conhecimento (pacote 0xba) — sem efeito
    return { kind: "command", command: "modify", code };
  }

  if (text.startsWith("#summon ")) {
    let [n, what] = leadingCount(after("#summon "));
    let asHero = false;
    if (what.startsWith("hero")) { asHero = true; n = 1; what = what.slice(5); }
    h.summon?.(what.trim(), n, asHero);
    return { kind: "command", command: "summon" };
  }

  if (text.startsWith("#killall") || text.startsWith("#kill all")) {
    for (const u of [...w.units]) if (u.alive && !u.phased && w.hostile(u.player, me)) w.kill(u);
    return { kind: "command", command: "killall", code: say(7) };
  }
  if (text.startsWith("#kill cheaters")) return { kind: "command", command: "kill cheaters" };   // só há um jogador no rework
  if (text.startsWith("#kill ")) {
    // 0x516851: jogador pelo nome — no rework só existe o jogador local; o código 7 sai com o nome da vítima
    const name = after("#kill ");
    if (name === h.playerName) {
      for (const u of [...w.units]) if (u.alive && !u.phased && u.player === me) w.kill(u);
      return { kind: "command", command: "kill", code: say(7, name) };
    }
    return { kind: "command", command: "kill" };
  }

  if (text.startsWith("#pickup all")) {
    // cada saco do contentor (do fim para o começo, como antes) recolhido pelo herói (Sack_PickupAll 0x5108fa)
    for (const l of [...w.loot].reverse()) w.pickupSack(hero, l.id);
    h.afterPickup?.();
    return { kind: "command", command: "pickup", code: say(7) };
  }
  if (text.startsWith("#show map")) { h.showMap?.(true); return { kind: "command", command: "show map", code: say(7) }; }
  if (text.startsWith("#hide map")) { h.showMap?.(false); return { kind: "command", command: "hide map", code: say(7) }; }
  if (text.startsWith("#victory")) { h.victory?.(); return { kind: "command", command: "victory" }; }
  if (text.startsWith("#event ")) {
    const n = Number.parseInt(after("#event "), 10) || 0;
    h.event?.(n);
    return { kind: "command", command: "event" };
  }
  return { kind: "ignored" };
}

// ------------------------------------------------------------------------------------------- linha de entrada

/**
 * Edição da linha do console (README "Entering console messages"): Enter abre/envia, BACKSPACE apaga um caractere, CTRL+BACKSPACE
 * a linha, TAB completa o nome do jogador, UP repete a entrada anterior, Esc fecha sem enviar.
 */
export class ConsoleInput {
  open = false;
  text = "";
  readonly history: string[] = [];
  private hist = -1;
  constructor(public maxLen = 120) {}

  /** devolve a linha enviada (Enter com a entrada aberta), "" para tecla consumida, undefined se a tecla não é do console */
  key(e: { key: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }, names: () => string[] = () => []): string | undefined {
    if (!this.open) {
      if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.metaKey) { this.open = true; this.text = ""; this.hist = -1; return ""; }
      return undefined;
    }
    switch (e.key) {
      case "Enter": {
        const line = this.text;
        this.open = false; this.text = "";
        if (line.trim()) { this.history.push(line); if (this.history.length > 32) this.history.shift(); }
        return line;
      }
      case "Escape": this.open = false; this.text = ""; return "";
      case "Backspace": this.text = e.ctrlKey ? "" : this.text.slice(0, -1); return "";
      case "ArrowUp": {
        if (!this.history.length) return "";
        this.hist = this.hist < 0 ? this.history.length - 1 : Math.max(0, this.hist - 1);
        this.text = this.history[this.hist]!;
        return "";
      }
      case "ArrowDown": {
        if (this.hist < 0) return "";
        this.hist++;
        if (this.hist >= this.history.length) { this.hist = -1; this.text = ""; } else this.text = this.history[this.hist]!;
        return "";
      }
      case "Tab": {
        // completa a última palavra com um nome de jogador
        const m = /(\S*)$/.exec(this.text)!;
        const part = m[1]!.replace(/^[-=]/, "").toLowerCase();
        const hit = names().find(n => n.toLowerCase().startsWith(part));
        if (hit) this.text = this.text.slice(0, this.text.length - m[1]!.length) + (m[1]!.match(/^[-=]/)?.[0] ?? "") + hit;
        return "";
      }
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (this.text.length < this.maxLen) this.text += e.key;
      return "";
    }
    return "";   // aberto: consome as demais teclas (não viram atalhos)
  }
}
