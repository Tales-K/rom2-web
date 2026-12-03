/**
 * Frente BUG-MAGO (19/10): "o mago não dispara projétil depois de se curar". O mago do New Game só tem Heal e Shield; o ataque dele é o
 * projétil do cajado (arma). Gabarito = original rodando (scratch/magic/e10.py, e11.py, e12.py; notes/magic-original.md "Magia escolhida"):
 * lançar pelo livro não marca a magia de ataque (só CTRL+A sobre a célula), Heal marcada + vida cheia = unidade parada, sem mana = arma.
 * `npx tsx src/sim/test/spell_selected.ts`
 */
import { Grid } from "../grid";
import { World, type Unit, type UnitInit } from "../world";
import { fromTemplate, genericStats, heroDerived, type TemplateJson } from "../stats";
import { SPELL, type SpellTable } from "../spells";
import { installMissionAi, setAutocastLevel } from "../behaviors";
import { toggleChosenSpell } from "../spellattack";
import type { SimEvent } from "../types";

import { TICKS_PER_SEC } from "../types";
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

const templates = json<Record<string, TemplateJson & { template?: string }>>("data/unit-templates.json");
const spells = json<SpellTable>("data/spells.json");
const TIMING = { attackTicks: 12, hitTick: 6, attackDelay: 4, dyingTicks: 14 };
const sec = (s: number) => Math.round(s * TICKS_PER_SEC);

const byName = new Map<string, string>();
for (const id of Object.keys(templates).sort((a, b) => Number(a) - Number(b))) {
  const n = templates[id]!.template;
  if (n && !byName.has(n)) byName.set(n, id);
}
function initOf(id: string, player: number, x: number, y: number): UnitInit {
  const t = templates[id]!;
  return { kind: String(t.typeId), typeId: Number(t.typeId), player, x, y, stats: fromTemplate(t, genericStats(String(t.name)), false), timing: TIMING, name: String(t.name) };
}
function makeWorld(seed = 11): World {
  const g = new Grid(48, 48);
  for (let x = 0; x < 48; x++) { g.block[x] = 8; g.block[47 * 48 + x] = 8; g.block[x * 48] = 8; g.block[x * 48 + 47] = 8; }
  const w = new World(g, 3, seed);
  w.dip[1]![2] = 1; w.dip[2]![1] = 1;
  // fábrica pelo NOME do template (a mesma regra de mission/setup.ts summonFactoryFor)
  w.summonFactory = (c, x, y, _p, name = "Squirrel") => { const id = byName.get(name); return id ? initOf(id, c.player, x, y) : undefined; };
  return w;
}
const mon = (w: World, id: number, player: number, x: number, y: number): Unit => w.spawn(initOf(String(id), player, x, y));
function heroMage(w: World, x: number, y: number, astral = 30): Unit {
  const st = heroDerived("Maga", true, true, { body: 19, reaction: 23, mind: 30, spirit: 42 }, { fire: 20, astral }, 7000, []);
  const h = w.spawn({ kind: "hero_mage", typeId: 0, player: 1, x, y, stats: st, timing: TIMING, isHero: true, name: "Maga" });
  h.heroInfo = { mage: true, alignment: "fire", skillExp: { fire: 6000, astral: Math.ceil((Math.pow(1.1, astral) - 1) * 1000) } };
  return h;
}
function run(w: World, ticks: number, each?: (ev: SimEvent[]) => boolean | void): number {
  for (let i = 0; i < ticks; i++) {
    w.step();
    const stop = each?.(w.events);
    w.events.length = 0;
    if (stop === true) return i + 1;
  }
  return ticks;
}
/** mata `u` deixando a vida em `hp` (≤ 0) */
function killTo(w: World, u: Unit, hp: number): void { w.damage(undefined, u, u.hp - hp); }
function castBy(w: World, h: Unit, id: number, o: { target?: Unit; x?: number; y?: number }): void {
  h.mana = h.maxMana = 5000; h.cooldown = 0;
  w.command(h, { type: "cast", spell: String(id), target: o.target?.id, x: o.x, y: o.y });
  run(w, sec(15), () => h.order.type === "none" && h.state === "idle" && h.rec.ai.sub === 0);   // a ordem em unidade acaba quando a magia começa (0x56e906)
}


function setup(sel: string | null, o: { mana?: number; hurtHero?: number } = {}) {
  const w = makeWorld(13);
  const h = heroMage(w, 10, 10, 30);
  // a maga do original tem cajado: +0x12c = 6 (oráculo m10_mage, campo range do herói). Corpo a corpo (< 2) AI_Task_Attack 0x56acc8
  // chamaria AI_Autocast 0x56bc7b, que sem nada a lançar zera IA+8 e a maga não golpearia (necro.ts testa esse caso)
  h.stats = { ...h.stats, range: 6 };
  installMissionAi(w, { spells, heroSpellIds: [SPELL.Heal, SPELL.Shield] });
  setAutocastLevel(w, 0);
  const e = mon(w, 608, 2, 14, 10);
  e.hp = e.maxHp = 5000; e.ai = { type: "hold" }; e.suspended = true;   // alvo parado: não fere o herói
  h.maxMana = 500; h.mana = o.mana ?? 500; h.hp = h.maxHp;
  if (o.hurtHero) h.hp = h.maxHp - o.hurtHero;
  h.selectedSpell = sel;
  return { w, h, e };
}
function attackFor(w: World, h: Unit, e: Unit, seconds: number) {
  w.command(h, { type: "attack", target: e.id });
  let casts = 0, blows = 0; const castTargets: number[] = [];
  run(w, sec(seconds), ev => { for (const x of ev) {
    if (x.type === "spell" && x.unit === h.id) { casts++; if (x.target !== undefined) castTargets.push(x.target); }
    if (x.type === "attack" && x.unit === h.id) blows++;
  } });
  return { casts, blows, castTargets };
}

console.log("\n[mago só com Heal e Shield] o livro do mago novo");
{
  const { h } = setup(null);
  check(h.spells.length === 2 && h.spells.some(s => s.id === String(SPELL.Heal)) && h.spells.some(s => s.id === String(SPELL.Shield)), `livro: ${h.spells.map(s => s.name).join(", ")}`);
  check(!h.selectedSpell, "padrão do New Game: sem magia escolhida");
}

console.log("\n[o bug] curar-se pelo livro (ordem de lançamento) e depois atacar: tem de golpear com a arma");
{
  const { w, h, e } = setup(null, { hurtHero: 20 });
  const hp0 = h.hp;
  w.command(h, { type: "cast", spell: String(SPELL.Heal), target: h.id });
  run(w, sec(6), () => h.order.type === "none" && h.state === "idle" && h.rec.ai.sub === 0);
  check(h.hp > hp0, `o Heal curou o mago (${hp0} → ${h.hp})`);
  check(!h.selectedSpell, "lançar não marca a magia escolhida (original: +0x1c4+0x78 continua 0)");
  h.hp = h.maxHp;
  const r = attackFor(w, h, e, 8);
  check(r.blows >= 2 && r.casts === 0, `depois de se curar o mago ataca com a arma (${r.blows} golpes, ${r.casts} lançamentos)`);
}

console.log("\n[CTRL+A] marcar/desmarcar a magia de ataque [exe 0x4c74b1 → 0x56b059; original: letra A na célula]");
{
  const { h } = setup(null);
  const heal = String(SPELL.Heal), shield = String(SPELL.Shield);
  check(toggleChosenSpell(h, heal) && h.selectedSpell === heal, "CTRL+A em Heal marca");
  check(toggleChosenSpell(h, heal) && h.selectedSpell === null, "CTRL+A de novo em Heal desmarca (+0x78 = 0)");
  toggleChosenSpell(h, heal);
  check(!toggleChosenSpell(h, shield) && h.selectedSpell === heal, "Shield (Caster Only) não é marcável: a escolha continua em Heal");
  check(!toggleChosenSpell(h, "99") && !toggleChosenSpell(h, "scroll:1") && h.selectedSpell === heal, "magia desconhecida/pergaminho: ignorada");
}

console.log("\n[Heal marcada] vida cheia = a unidade para de atacar (como o original: cobra intacta, tarefa 0)");
{
  const { w, h, e } = setup(String(SPELL.Heal));
  const r = attackFor(w, h, e, 8);
  check(r.blows === 0 && r.casts === 0 && e.hp === e.maxHp, `parada: ${r.blows} golpes, ${r.casts} curas, alvo ${e.hp}/${e.maxHp}`);
}
console.log("[Heal marcada] sem mana para a magia = ataca com a arma (original: mana 0..5 → golpes e a cobra morre)");
{
  const { w, h, e } = setup(String(SPELL.Heal), { mana: 0 });
  h.maxMana = 4;   // sem regeneração acima do custo de Heal (5)
  const r = attackFor(w, h, e, 4);
  check(r.blows >= 1 && r.casts === 0, `${r.blows} golpes com a arma, ${r.casts} lançamentos`);
}
console.log("[Heal marcada] aliado ferido por perto = cura o aliado em vez de golpear");
{
  const { w, h, e } = setup(String(SPELL.Heal));
  const ally = mon(w, 608, 1, 8, 10);
  ally.hp = Math.floor(ally.maxHp / 3); ally.ai = { type: "hold" }; ally.suspended = true;
  const r = attackFor(w, h, e, 4);
  check(r.casts >= 1 && r.castTargets.includes(ally.id) && ally.hp > Math.floor(ally.maxHp / 3), `curou o aliado (${r.casts} lançamentos, aliado ${ally.hp}/${ally.maxHp})`);
}
// cenário sintético (CTRL+A não marca Shield): com o Shield ativo 0x56b059 devolve 0 e AI_Task_Attack 0x56acc8 dá a tarefa 5 com
// IA+0x14 = AI_AttackRange 0x56ac5b = o alcance da MAGIA escolhida (há mana) — o do Shield, < 2 — e chama AI_Autocast 0x56bc7b, que
// com o AutoCasting desligado zera IA+8: a maga para. Com o alcance da arma ela golpearia; a porta segue o exe.
console.log("[Shield forçado em +0x78] atacar sem Shield lança em si; com Shield ativo o alcance é o da magia e o autocast zera a tarefa [exe 0x56b059 caso 27, 0x56ac5b, 0x56bc7b]");
{
  const { w, h, e } = setup(String(SPELL.Shield));
  const r = attackFor(w, h, e, 8);
  check(r.casts === 1 && r.blows === 0 && (h.buffs.some(b => Number(b.spell) === SPELL.Shield) || (h.rec.effects & (1 << SPELL.Shield)) !== 0)   /* lote 4: o Shield na lista +0x20 do exe */, `${r.casts} Shield em si, depois ${r.blows} golpes`);
}

console.log(`\n${passes} ok, ${failures} falha(s)`);
if (failures) proc.exitCode = 1;
