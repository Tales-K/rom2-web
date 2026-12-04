/**
 * Console de mensagens e trapaças do original (mission/console.ts; engenharia reversa em notes/cheats.md):
 * senha `##Coward`, textos de resposta (main.txt 221..226), `#create`, `#modify self|army +god/+spell/+spells`, `#summon`,
 * `#killall`, `#pickup all`, `#show/#hide map`, `#victory`, `#event`, edição da linha (UP, TAB, CTRL+BACKSPACE) e os atalhos dos pilotos.
 */
import { ConsoleInput, execConsoleLine, findItemByName, leadingCount, cheatMessage, isGod, heroProtCap, type ConsoleHost } from "../../mission/console";
import { loadData, run, startRun, json, proc } from "./loader";
import { check, summary, cheat, cheatHost, godMode, victory, showMap, giveGold, giveSpells, heroOf } from "./pilot";
import { hasItemId } from "../itemkey";

const main = json<{ lines: string[] }>("data/texts/main.json")!.lines;
const d10 = await loadData(10);

console.log("== senha e mensagens");
{
  const r = startRun(d10);
  let on = false;
  const log: string[] = [];
  const h: ConsoleHost = { world: r.b.world, hero: r.b.hero, playerName: "Aldor", cheats: () => on, setCheats: v => { on = v; }, message: t => log.push(t), mainLines: main, items: d10.items as ConsoleHost["items"] };
  const g0 = r.b.hero.gold;
  check(execConsoleLine(h, "#create 100 Gold").kind === "ignored" && r.b.hero.gold === g0 && !log.length, "sem a senha os comandos # são descartados em silêncio");
  check(execConsoleLine(h, "##coward").kind === "ignored" && !on, "senha sensível a maiúsculas (##coward não liga)");
  const res = execConsoleLine(h, "##Coward");
  check(res.kind === "password" && res.code === 5 && on, "##Coward liga as trapaças (código 5)");
  check(log[0] === "Player Aldor has decided to become super-lame and cheat!", `texto do código 5: "${log[0]}"`);
  execConsoleLine(h, "#create 250 gold");
  check(r.b.hero.gold === g0 + 250 && log[1] === "Player Aldor has succesfully entered a cheat code!", `#create 250 gold (Gold sem caixa) +250 e código 7: "${log[1]}"`);
  execConsoleLine(h, "#create Gold");
  check(r.b.hero.gold === g0 + 251, "#create Gold sem número = 1");
  check(execConsoleLine(h, "#create 2 Iron Dagger").code === 7 && r.b.hero.items.filter(i => i === findItemByName(h.items, "iron dagger")).length >= 2, "#create 2 Iron Dagger: 2 adagas na mochila");
  // 0x4fa6c6: o nome até '{' e a magia entre as chaves (medido no original: "#create 2 Book Fire {teachSpell=Haste}", m10_mage 04/12)
  check(execConsoleLine(h, "#create 2 Book Fire {teachSpell=Haste}").code === 7 && r.b.hero.items.filter(i => i === "3587#21").length === 2, "#create 2 Book Fire {teachSpell=Haste}: 2 livros de Haste (3587#21)");
  check(execConsoleLine(h, "#create Book Fire {teachSpell=Fire Arrow}").code === 7 && r.b.hero.items.includes("3587"), "o nome com espaço não é o da tabela 0x5f9018 (fire_arrow): o livro sem magia");
  check(execConsoleLine(h, "#create Excalibur").code === 6 && log.at(-1) === "Player Aldor is grasping at straws! This is not a code...try again.", "item desconhecido: código 6");
  check(execConsoleLine(h, "#CREATE 5 Gold").kind === "ignored", "prefixo sensível a maiúsculas");
  check(execConsoleLine(h, "olá a todos").kind === "chat", "linha sem # é chat");
  check(cheatMessage(7, "X") === "Player X has succesfully entered a cheat code!", "cheatMessage sem main.txt usa o texto embutido");
  check(leadingCount("12 Long Sword")[0] === 12 && leadingCount("Long Sword")[0] === 1 && leadingCount("0 Gold")[0] === 1, "contagem inicial (atoi > 0, senão 1)");
  execConsoleLine(h, "#cheats off");
  check(!on && execConsoleLine(h, "#victory").kind === "ignored", "#cheats off (extensão) desliga");
}

console.log("== +god, magias, invocação, killall, sacos, mapa, vitória, evento");
{
  const r = startRun(d10);
  const w = r.b.world, hero = r.b.hero;
  const foe = w.units.find(u => u.alive && !u.phased && w.hostile(u.player, hero.player) && (u.stats.damage.max > 0));
  check(godMode(r).code === 7 && isGod(hero), "godMode (#modify self +god) com código 7");
  check(hero.stats.resist.fire === 100 && hero.stats.resist.astral === 100 && hero.stats.resistPhysical?.blade === 100 && hero.stats.resistPhysical?.shooting === 100, "proteções e resistências físicas 100");
  if (foe) {
    const hp = hero.hp;
    for (let i = 0; i < 40; i++) w.strike(foe, hero);
    check(hero.hp === hp, `golpes de ${foe.name} não tiram vida do herói +god`);
    check(foe.stats.resist.fire !== 100 || foe.stats.resistPhysical?.blade !== 100, "o template do inimigo não foi alterado (atributos copiados)");
  } else check(false, "missão 10 sem inimigo com dano para o teste de +god");

  const n0 = hero.spells.length;
  check(giveSpells(r).code === 7 && hero.spells.length >= n0 + 20, `giveSpells (#modify self +spells): ${hero.spells.length} magias`);
  check(cheat(r, "#modify army +spells").code === undefined, "+spells com army não faz nada");
  check(cheat(r, "#modify +god").kind === "command" && cheat(r, "#modify +god").code === undefined, "#modify sem self/army é ignorado");

  const before = w.units.length;
  cheat(r, "#summon 3 Squirrel");
  const made = w.units.slice(before);
  check(made.length === 3 && made.every(u => u.player === hero.player && Math.hypot(u.cx - hero.cx, u.cy - hero.cy) <= 4), `#summon 3 Squirrel: 3 do jogador perto do herói (${made.length})`);
  const b2 = w.units.length;
  cheat(r, "#summon hero Man_Sword");
  check(w.units.length === b2 + 1, "#summon hero <tipo>: 1 unidade");
  cheat(r, "#summon 2 Nada");
  check(w.units.length === b2 + 1, "#summon com nome inválido não cria nada");

  w.addLoot(hero.cx + 5, hero.cy + 5, 77, ["258"]);
  const g = hero.gold;
  check(cheat(r, "#pickup all").code === 7 && w.loot.length === 0 && hero.gold === g + 77 && hasItemId(hero.items, "258"), "#pickup all: todos os sacos com o herói");

  const foes = () => w.units.filter(u => u.alive && !u.phased && w.hostile(u.player, hero.player));
  const nf = foes().length;
  check(cheat(r, "#killall").code === 7, "#killall código 7");
  run(r, 5);
  check(nf > 0 && foes().length === 0 && hero.alive, `#killall: ${nf} inimigos mortos, herói vivo`);

  check(showMap(r).code === 7 && cheatHost(r).mapShown, "showMap (#show map)");
  check(cheat(r, "#hide map").code === 7 && !cheatHost(r).mapShown, "#hide map");
  check(cheat(r, "#event 3").kind === "command" && r.messages.at(-1) === 3, "#event 3: fala 3");
  check(giveGold(r, 1000).code === 7, "giveGold");
  check(victory(r).code === undefined && r.outcome?.ok === true, "victory (#victory): vitória sem mensagem 7");
}

console.log("== army +god, mago +spell");
{
  const r = startRun(d10, heroOf(true, false));
  cheat(r, "#summon 2 Squirrel");
  godMode(r, true);
  const mine = r.b.world.units.filter(u => u.player === r.b.hero.player && u.alive);
  check(mine.length >= 3 && mine.every(isGod), `army +god: ${mine.length} unidades do jogador`);
  const n = r.b.hero.spells.length;
  cheat(r, "#modify self +spell 2");
  cheat(r, "#modify self +spell 99");
  check(r.b.hero.spells.length === n + (r.b.hero.spells.slice(0, n).some(s => String(s.base ?? s.id) === "2") ? 0 : 1), "+spell 2 acrescenta; +spell 99 (fora da tabela) não");
}

console.log("== +god do herói limitado pelo recálculo (original: 78 com Spirit 17)");
{
  const r = startRun(d10);
  const h = { ...cheatHost(r), godCap: (u: unknown) => (u === r.b.hero ? heroProtCap(17) : 100) };
  execConsoleLine(h, "#modify self +god");
  check(heroProtCap(17) === 78 && r.b.hero.stats.resist.fire === 78 && r.b.hero.stats.resistPhysical?.none === 100, `proteção 78, resistência física 100 (${r.b.hero.stats.resist.fire})`);
}

console.log("== linha de entrada");
{
  const c = new ConsoleInput();
  const k = (key: string, ctrlKey = false) => c.key({ key, ctrlKey }, () => ["Aldor", "Galenel"]);
  check(k("a") === undefined, "fechado: teclas não são do console");
  check(k("Enter") === "" && c.open, "Enter abre");
  for (const ch of "#vic") k(ch);
  k("Backspace");
  check(c.text === "#vi", "BACKSPACE apaga um caractere");
  k("Backspace", true);
  check(c.text === "", "CTRL+BACKSPACE apaga a linha");
  for (const ch of "-gal") k(ch);
  k("Tab");
  check(c.text === "-Galenel", `TAB completa o nome (${c.text})`);
  check(k("Enter") === "-Galenel" && !c.open, "Enter envia e fecha");
  k("Enter"); k("ArrowUp");
  check(c.text === "-Galenel", "UP repete a entrada anterior");
  k("Escape");
  check(!c.open, "Esc fecha");
}

if (summary()) proc.exitCode = 1;
