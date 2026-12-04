/**
 * Teste headless do inventário da missão (mission/inventory.ts + setup.refreshHero + save no meio da missão).
 * Rodar em game/:  npx tsx src/mission/inventory_test.ts
 *   - vestir/tirar, duas mãos × escudo, classe, pilhas, peso/sobrecarga, efeitos de poção/pergaminho, dica;
 *   - espelho Unit.items ↔ mochila (saco recolhido pela sim, Give All do script, item removido pelo script);
 *   - recálculo do herói ao vestir (defesa/absorção) e save: herói trocou de arma (outro `kind`) → o restore aceita (a cena
 *     corrige o kind do snapshot) e o herói remontado tem os mesmos atributos.
 */
import { parseScript } from "../script";
import type { HeroState } from "../core/state";
import { buildMission, heroStats, refreshHero, spellDef, type MissionData } from "./setup";
import { HeroInventory } from "./inventory";
import { restoreMission, snapshotMission, type MissionSnapshot } from "../sim/snapshot";
import { hasItemId, packEntries, unitBody } from "../sim/itemkey";

interface NodeProc { exitCode?: number; getBuiltinModule(name: string): unknown; }
const proc = (globalThis as unknown as { process: NodeProc }).process;
const { existsSync, readFileSync } = proc.getBuiltinModule("node:fs") as { existsSync(p: string): boolean; readFileSync(p: string, enc: "utf8"): string };
const { dirname, join } = proc.getBuiltinModule("node:path") as { dirname(p: string): string; join(...p: string[]): string };
const { fileURLToPath } = proc.getBuiltinModule("node:url") as { fileURLToPath(u: string): string };

const PUB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");
function json<T>(rel: string): T | undefined {
  const p = join(PUB, rel);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) as T : undefined;
}

let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log(`  ok   ${msg}`); } else { failures++; console.log(`  FALHOU: ${msg}`); }
}

const ID = 10;
const data: MissionData = {
  id: ID,
  map: json<MissionData["map"]>(`data/maps/${ID}.json`)!,
  objects: json("data/objects.json") ?? {},
  structures: json("data/structures.json") ?? {},
  unitsStatic: json("data/units.json") ?? {},
  anim: json("assets/ui/hud/anim/units.json") ?? {},
  terrain: json("assets/ui/hud/terrain.json"),
  meta: json(`assets/ui/hud/missions/${ID}.json`),
  script: parseScript(json<unknown>(`data/scripts/${ID}.json`)),
  stats: json("data/unit-stats.json"),
  templates: json("data/unit-templates.json"),
  mapTemplates: json<Record<string, { serverId: number; level: number; kind: number }[]>>("data/map-unit-templates.json")?.[String(ID)],
  items: json("data/items.json"),
  itemTables: json("data/item-tables.json"),
  spells: json("data/spells.json"),
  classes: json("data/classes.json"),
  texts: json(`data/texts/mission${ID}.json`),
  terrainNames: [],
};

const fighter = (): HeroState => ({
  name: "Teste", sex: "male", heroClass: "fighter", face: 0, stats: { body: 40, mind: 25, agility: 36, spirit: 17 },
  weaponSkill: "blade", gold: 100, inventory: [{ id: "3654", count: 2 }],
  equipment: { weapon: "260", cuirass: "2067" }, spells: [], difficulty: "normal",
});
const noop = { message() {}, subobjective() {}, complete() {}, fail() {}, giveAll() {}, money() {} };

console.log("inventário:");
{
  const h = fighter();
  const inv = new HeroInventory(h, data);
  check(inv.name("3661") === "Valuable Documents" && inv.isQuest("3661"), "documentos de Skrakan = item de missão 3661");
  inv.add("3654");
  check(h.inventory.length === 1 && h.inventory[0]!.count === 3, "itens iguais empilham");
  inv.add("33037");   // cajado (mago)
  check(inv.equipFromPack(h.inventory.findIndex(e => e.id === "33037")) !== "", "guerreiro não veste item de mago");
  // escudo e arma de duas mãos
  const shield = Object.entries(data.items!).find(([, v]) => v.slot === "shield" && (v.usableBy ?? []).includes("fighter"))?.[0];
  const twoH = Object.entries(data.items!).find(([, v]) => v.twoHanded && (v.usableBy ?? []).includes("fighter"))?.[0];
  if (shield && twoH) {
    inv.add(shield);
    check(inv.equipFromPack(h.inventory.findIndex(e => e.id === shield)) === "" && h.equipment.shield === shield, "veste o escudo");
    inv.add(twoH);
    inv.equipFromPack(h.inventory.findIndex(e => e.id === twoH));
    check(h.equipment.weapon === twoH && !h.equipment.shield && h.inventory.some(e => e.id === shield) && h.inventory.some(e => e.id === "260"),
      "arma de duas mãos: escudo e arma antiga voltam para a mochila");
  }
  const w0 = inv.weight();
  inv.add("2067", 40);
  check(inv.weight() === w0 + 40 * Number(data.items!["2067"]!.weight), "peso conta mochila × quantidade");
  check(inv.overloaded(), "sobrecarga com 40 couraças");
  const base = heroStats(fighter(), data).speed;
  check(heroStats(h, data).speed < base, "sobrecarga reduz a velocidade (heroDerived)");
  check(inv.useEffect("3654")?.health === 30 && inv.useEffect("3657")?.mana === 30, "poções de cura/mana");
  check(inv.useEffect("3648")?.timed?.kind === "absorption" && inv.useEffect("3648")?.timed?.seconds === 30, "antídoto: absorção +50 por 30 s");
  check(inv.useEffect("3649")?.attrs?.body === 1, "poção de Body +1");
  check(inv.useEffect("3590")?.scroll?.spell === 1, "pergaminho de Fire Arrow");
  check(inv.describe("260").lines.some(l => /^Damage 6-11/.test(l)) && inv.describe("260").lines.includes("Weight 20"), "dica com dano e peso");
  check(!inv.describe("33037").usable, "dica marca item que a classe não usa");
}

console.log("regeneração e visão do herói (registro do exe):");
{
  // 100/50 = os padrões do 0x50ec60 (o leitor humano 0x514cf2 não lê as colunas de regeneração; despejos m10_start_s1 lutador e
  // m10_hydun_x1 maga); visão +0xa4 = ((Mind + Reaction) / 25 + 4) × 256 do 0x51366b (1648 no original)
  const b = buildMission(data, fighter(), noop);
  const u = b.hero;
  check(u.rec.f98 === 100 && u.rec.f9e === 50, `regeneração +0x98/+0x9e = 100/50 no lutador (${u.rec.f98}/${u.rec.f9e})`);
  check(u.rec.fa4 === 1648 && u.stats.sight === 1648 / 256, `visão +0xa4 = 1648 e a vista ${u.stats.sight} = 1648/256`);
}

console.log("espelho Unit.items ↔ mochila:");
{
  const h = fighter();
  const b = buildMission(data, h, noop);
  const inv = new HeroInventory(h, data);
  b.hero.items = inv.mirror();
  inv.markSynced(b.hero.items);
  // `Unit.items` é a mochila +0x7c do registro: 0x4ea6ab põe os vestidos pela vtable+0x44 (fora da mochila) e só os carregados nela
  check(b.hero.items.length === 2 && b.hero.items.every(i => i === "3654"), `espelho = a mochila: 2 poções, sem os vestidos (${b.hero.items.join()})`);
  // saco no chão recolhido pela sim
  b.world.addLoot(b.hero.cx, b.hero.cy, 7, ["3657"]);
  (b.world as unknown as { pickupAt(u: unknown): void }).pickupAt(b.hero);
  let r = inv.absorb(b.hero.items); b.hero.items = r.mirror;
  check(r.added.join() === "3657" && h.inventory.some(e => e.id === "3657") && b.hero.gold === 7, "saco recolhido vai para a mochila (ouro no herói da sim)");
  // Give All do script (Skrakan → herói)
  const sk = b.world.units.find(u => hasItemId(u.items, "3661"));
  check(!!sk, "Skrakan carrega os documentos (bags do mapa)");
  if (sk) {
    b.host.giveAll(sk.scriptId, b.hero.scriptId);
    r = inv.absorb(b.hero.items); b.hero.items = r.mirror;
    check(h.inventory.some(e => e.id === "3661") && b.host.unitHasItem(b.hero.scriptId, 3661), "Give All: documentos na mochila e o script vê");
  }
  // "Remove item" (0x578066 → 0x529f3f): UM item com o id sai (uma unidade da pilha), não todos — provado em synth_m10_scriptitems
  // (tools/re/oracle/synth_scriptitems.py, exe_sacks.ts: a 2.ª remoção da poção ×2 deixa ×1, a 3.ª tira a última)
  const pots = (ids: readonly string[]) => ids.filter(i => i === "3654").length;
  const n0 = pots(b.hero.items);
  b.host.removeItem(b.hero.scriptId, 3654);
  r = inv.absorb(b.hero.items); b.hero.items = r.mirror;
  check(n0 >= 1 && pots(b.hero.items) === n0 - 1 && h.inventory.filter(e => e.id === "3654").length === n0 - 1,
    `item removido pelo script: uma poção sai da mochila (${n0} → ${pots(b.hero.items)})`);
  // recálculo ao vestir
  const d0 = b.hero.stats.defense, a0 = b.hero.stats.absorption;
  const helm = Object.entries(data.items!).find(([, v]) => v.slot === "helm" && (v.usableBy ?? []).includes("fighter") && (v.defense ?? 0) > 0)?.[0];
  if (helm) {
    inv.add(helm); inv.equipFromPack(h.inventory.findIndex(e => e.id === helm));
    refreshHero(b.hero, h, data, b.world);
    check(b.hero.stats.defense === d0 + Number(data.items![helm]!.defense ?? 0) && b.hero.stats.absorption >= a0, "elmo soma defesa no herói em jogo");
  }
}

console.log("save no meio da missão com troca de arma:");
{
  const h = fighter();
  const b = buildMission(data, h, noop);
  for (let i = 0; i < 100; i++) b.world.step();
  const inv = new HeroInventory(h, data);
  const axe = Object.entries(data.items!).find(([, v]) => v.slot === "weapon" && v.attackType === "axe" && !v.twoHanded && (v.usableBy ?? []).includes("fighter"))?.[0];
  inv.add(axe!); inv.equipFromPack(h.inventory.findIndex(e => e.id === axe));
  refreshHero(b.hero, h, data, b.world);
  b.hero.items = inv.mirror();
  const snap = JSON.parse(JSON.stringify(snapshotMission(ID, b, { objectives: [], messages: [], elapsedMs: 0, cam: { x: 0, y: 0 }, zoom: 1 }))) as MissionSnapshot;
  const saved = JSON.parse(JSON.stringify(h)) as HeroState;
  const c = buildMission(data, saved, noop);
  check(c.hero.kind !== b.hero.kind, `sprite do herói muda com a arma no próximo build (${b.hero.kind} → ${c.hero.kind})`);
  const hs = snap.world.units.find(u => u.id === c.hero.id);
  if (hs && hs.kind !== c.hero.kind) hs.kind = c.hero.kind;   // o que MissionScene.applyResume faz
  let ok = true;
  try { restoreMission(c, snap); } catch (e) { ok = false; console.log("   ", e); }
  check(ok, "restore aceita o herói com outra arma");
  check(JSON.stringify(c.hero.stats) === JSON.stringify(b.hero.stats) && c.hero.hp === b.hero.hp && c.hero.items.join() === b.hero.items.join(),
    "herói remontado = herói salvo (atributos, vida, itens)");
}

console.log("inventário pelo servidor portado (pacote 0x22: corpo, mochila, chão):");
{
  const h = fighter();
  h.inventory = [{ id: "3654", count: 2 }, { id: "33037" }];
  const b = buildMission(data, h, noop);
  const inv = new HeroInventory(h, data);
  const w = b.world, u = b.hero;
  inv.exe = { move: (s, sp, d, dp, n) => w.clientItemMove(u, s, sp, d, dp, n), pack: () => packEntries(w.exeWorld, u.rec.f7c), body: () => unitBody(u.rec) };
  inv.pull();
  u.items = inv.mirror();
  inv.markSynced(u.items);
  check(h.equipment.weapon === "260" && h.equipment.cuirass === "2067" && h.inventory.map(e => e.id).join() === "3654,33037", `lido do registro: corpo ${JSON.stringify(h.equipment)}, mochila ${h.inventory.map(e => e.id).join()}`);
  const hp0 = u.maxHp, def0 = u.rec.fbe;
  // tirar a couraça para a barra (1 → 2) e vestir de novo (2 → 1)
  inv.unequip("cuirass", true);
  refreshHero(u, h, data, w, false);
  check(!h.equipment.cuirass && h.inventory.at(-1)?.id === "2067" && u.rec.fbe < def0, `tirar (1 → 2): no fim da mochila, defesa ${def0} → ${u.rec.fbe}`);
  check(inv.equipFromPack(h.inventory.findIndex(e => e.id === "2067")) === "" && h.equipment.cuirass === "2067" && u.rec.fbe === def0 && u.maxHp === hp0,
    "vestir (2 → 1): defesa e vida máxima de volta");
  check(inv.equipFromPack(h.inventory.findIndex(e => e.id === "33037")) !== "" && h.inventory.some(e => e.id === "33037") && h.equipment.weapon === "260",
    "o cajado não serve no guerreiro (0x512573 o devolve à mochila)");
  // largar: a poção (2 → 3) na célula do herói e a arma vestida (1 → 3) a 2 células; longe = na célula do herói
  const cell = (x: number, y: number) => (x & 0xff) | ((y & 0xff) << 8);
  const sackItems = (x: number, y: number) => w.loot.filter(l => l.x === x && l.y === y).flatMap(l => l.items);
  inv.dropFromPack(h.inventory.findIndex(e => e.id === "3654"), 1, cell(u.cx, u.cy));
  check(h.inventory.find(e => e.id === "3654")?.count === undefined && sackItems(u.cx, u.cy).includes("3654"), "largar 1 poção (2 → 3): sai da pilha, saco na célula do herói");
  inv.dropFromBody("weapon", cell(u.cx + 2, u.cy));
  check(!h.equipment.weapon && sackItems(u.cx + 2, u.cy).includes("260"), "largar a arma vestida (1 → 3) a 2 células: o saco na célula do pacote");
  inv.dropFromPack(h.inventory.findIndex(e => e.id === "33037"), 1, cell(u.cx + 9, u.cy));
  check(sackItems(u.cx, u.cy).includes("33037") && !sackItems(u.cx + 9, u.cy).length, "largar longe (> 2): no saco da célula do herói");
  // pegar de volta (a sim: Sack_PickupAll) → o registro → o inventário
  (w as unknown as { pickupAt(x: unknown): void }).pickupAt(u);
  const r = inv.absorb(u.items); u.items = r.mirror;
  check(r.added.sort().join() === "33037,3654" && h.inventory.some(e => e.id === "33037") && h.inventory.find(e => e.id === "3654")?.count === 2,
    `pegar de volta: ${r.added.join()} na mochila`);
  // beber (2 → 1 com 1: 0x512573 → vtable+0x38 0x523613): a cura da poção no registro, 1 sai da pilha
  u.rec.f94 = 50;
  inv.drinkFromPack(h.inventory.findIndex(e => e.id === "3654"));
  check(u.rec.f94 === 80 && h.inventory.find(e => e.id === "3654")?.count === undefined && h.inventory.some(e => e.id === "3654"),
    `beber a poção (0x523613): vida 50 → ${u.rec.f94}, sobra 1`);
  // a poção de Body (+0x84 + 1) e a mochila do script pelo registro (Pack_AddItem), sem recriar o registro
  const rec0 = u.rec;
  w.scriptAddItem(u, 3649);
  const r2 = inv.absorb(u.items); u.items = r2.mirror;
  refreshHero(u, h, data, w, false);
  check(u.rec === rec0 && r2.added.join() === "3649" && h.inventory.some(e => e.id === "3649"), "o item do script entra pela mochila do registro (o mesmo registro)");
  const body0 = u.rec.f84;
  inv.drinkFromPack(h.inventory.findIndex(e => e.id === "3649"));
  check(u.rec.f84 === body0 + 1 && !h.inventory.some(e => e.id === "3649"), `a poção de Body: +0x84 ${body0} → ${u.rec.f84}`);
}

console.log("livro pelo cliente 0x4b028d (pacote 0x22 2 → 1, 0x523613 → 0x51d436 0x2a; medido no original m10_mage 04/12):");
for (const cls of ["mage", "fighter"] as const) {
  const h: HeroState = { ...fighter(), heroClass: cls, equipment: cls === "mage" ? { weapon: "33037" } : { weapon: "260" },
    inventory: [{ id: "3587#21", count: 2 }, { id: "3587#24" }] };
  const b = buildMission(data, h, noop);
  const inv = new HeroInventory(h, data);
  const w = b.world, u = b.hero;
  inv.exe = { move: (s, sp, d, dp, n) => w.clientItemMove(u, s, sp, d, dp, n), pack: () => packEntries(w.exeWorld, u.rec.f7c), body: () => unitBody(u.rec),
    knows: id => u.rec.hasBook && u.rec.book.spells[id] != null };
  inv.pull();
  w.step();   // o livro +0x140 espelhado no pensamento (exeSyncGroups)
  const known = () => u.spells.filter(s => !s.id.startsWith("scroll:")).map(s => Number(s.base ?? s.id));
  // a mochila da ficha põe cada livro como um item (a pilha do "#create 2" do original é um item com +0x42 = 2): conta por chave
  const books = () => ["3587#21", "3587#24"].map(k => `${k}×${h.inventory.filter(e => e.id === k).reduce((a, e) => a + (e.count ?? 1), 0)}`).join();
  const k0 = known();
  if (cls === "fighter") {
    check(inv.readBook(0, k0) === 0 && books() === "3587#21×2,3587#24×1", `guerreiro: recusado em silêncio (0x46a9c2), os livros ficam (${books()})`);
    continue;
  }
  check(k0.includes(24) && !k0.includes(21) && u.rec.book.spells[21] == null, `maga: o livro do registro tem ${k0.join()} (sem Haste)`);
  const t = inv.readBook(0, k0);
  check(t === 21 && u.rec.book.spells[21] != null && books() === "3587#21×1,3587#24×1" && h.spells?.map(Number).includes(21),
    `ler Haste: a magia no livro +0x140 (0x51c29e), 1 sai da pilha de 2 (${books()}), a ficha ${h.spells?.join()}`);
  refreshHero(u, h, data, w, false);
  w.syncCombat(u);
  w.step();
  check(known().includes(21) && known().includes(24) && u.rec.book.spells[21] != null, `a vista: ${known().join()} e o livro do registro depois do passo`);
  check(inv.readBook(0, known()) === 0 && books() === "3587#21×1,3587#24×1", "Haste já sabida: recusado, a pilha fica (0x4b10b0)");
  check(inv.readBook(1, known()) === 0 && books() === "3587#21×1,3587#24×1", "Heal já sabida: recusado");
}

console.log("pergaminho pelos pacotes 0x25/0x26 (a instância do item, fora do livro):");
for (const gnd of [false, true]) {
  const h = fighter();
  h.inventory = [{ id: "3654" }, { id: "3591", count: 2 }];
  const b = buildMission(data, h, noop);
  const w = b.world, u = b.hero;
  const t = w.units.filter(x => x.alive && w.hostile(1, x.player))
    .sort((a, c) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(c.x - u.x, c.y - u.y))[0]!;
  (w as unknown as { teleport(v: unknown, x: number, y: number): void }).teleport(t, u.cx + 4, u.cy);
  const hp0 = t.hp;
  const def = { ...spellDef(2, data.spells?.["2"], 50), id: "scroll:3591", mana: 0 };
  u.spells.push(def);
  w.command(u, gnd ? { type: "cast", spell: def.id, x: t.cx, y: t.cy } : { type: "cast", spell: def.id, target: t.id }, true, true);
  const left = () => packEntries(w.exeWorld, u.rec.f7c).find(e => e.id === "3591")?.count ?? 0;
  check(u.rec.f68 !== null && w.exeWorld.itemSpells.size === 1 && left() === 1 && u.rec.book.spells.every(s => !s),
    `${gnd ? "0x26 no chão" : "0x25 na unidade"}: o pergaminho sai da mochila (+0x68), a magia nasce fora do livro`);
  let began = false;
  for (let k = 0; k < 16 * 4; k++) { w.step(); if (u.castSpell?.id === def.id) began = true; }
  check(began && t.hp < hp0 && u.rec.f68 === null && u.rec.f64 === 0 && w.exeWorld.itemSpells.size === 0 && left() === 1,
    `lançado (vida ${hp0} → ${t.hp}); fim da magia: o item e a instância destruídos (0x50f12c), sobra 1`);
}

console.log("ordem nova no 1.º tique do lançamento do pergaminho (o original cai: 0x510745 apaga a magia e 0x519998 lê a nula):");
{
  const h = fighter();
  h.inventory = [{ id: "3654" }, { id: "3591", count: 2 }];
  const b = buildMission(data, h, noop);
  const w = b.world, u = b.hero;
  const t = w.units.filter(x => x.alive && w.hostile(1, x.player))
    .sort((a, c) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(c.x - u.x, c.y - u.y))[0]!;
  (w as unknown as { teleport(v: unknown, x: number, y: number): void }).teleport(t, u.cx + 4, u.cy);
  const hp0 = t.hp;
  const def = { ...spellDef(2, data.spells?.["2"], 50), id: "scroll:3591", mana: 0 };
  u.spells.push(def);
  w.command(u, { type: "cast", spell: def.id, target: t.id }, true, true);
  const left = () => packEntries(w.exeWorld, u.rec.f7c).find(e => e.id === "3591")?.count ?? 0;
  let sent = -1, err: unknown = null;
  const log: string[] = [], dest = { x: u.cx - 1, y: u.cy };
  try {
    for (let k = 0; k < 16 * 4; k++) {
      const r = u.rec;
      if (sent < 0 && r.f68 && r.f64 && ((r.act | 0) !== 0xd && (r.act | 0) !== 0xe || (r.ready & 0xff) !== 0)) {
        w.command(u, { type: "move", x: dest.x, y: dest.y }, true, true); sent = k;
      }
      w.step();
    }
  } catch (e) { err = e; }
  check(sent >= 0 && err === null, `a ordem no tique ${sent} não lança exceção (${err ? String(err) : "ok"})`);
  check(u.rec.f68 === null && u.rec.f64 === 0 && w.exeWorld.itemSpells.size === 0 && left() === 2 && t.hp === hp0,
    `o lançamento é cancelado e o pergaminho volta à mochila (pilha ${left()}, vida do alvo ${hp0} → ${t.hp}) [est]`);
  check(u.cx === dest.x && u.cy === dest.y && (u.rec.act | 0) === 0, `a unidade não fica presa na ação 0xd: segue a ordem nova (célula ${u.cx},${u.cy})`);
}

console.log("ouro pelo pacote 0x23 (0x4f515d `case` 0x23, Sack_Add) e o dinheiro do jogador (+0x3c = World.money):");
{
  const h = fighter();
  const b = buildMission(data, h, noop);
  const w = b.world, u = b.hero;
  const cell = (x: number, y: number) => (x & 0xff) | ((y & 0xff) << 8);
  const goldAt = (x: number, y: number) => w.loot.filter(l => l.x === x && l.y === y).reduce((s, l) => s + l.gold, 0);
  const money = () => w.money[u.player];
  check(money() === 100 && u.rec.owner!.f3c === 100, `na entrada o +0x3c do jogador é o ouro da ficha (${money()})`);
  w.clientDropGold(u, 30, cell(u.cx, u.cy));
  check(money() === 70 && u.rec.owner!.f3c === 70 && goldAt(u.cx, u.cy) === 30, "30 de 100: o saco na célula do herói");
  w.clientDropGold(u, 5, cell(u.cx + 2, u.cy));
  check(money() === 65 && goldAt(u.cx + 2, u.cy) === 5, "a 2 células: o saco na célula do pacote");
  w.clientDropGold(u, 5, cell(u.cx + 3, u.cy));
  check(money() === 60 && goldAt(u.cx, u.cy) === 35, "a 3 células: o saco na célula do herói (junta)");
  w.clientDropGold(u, 61, cell(u.cx, u.cy)); w.clientDropGold(u, 0, cell(u.cx, u.cy));
  check(money() === 60 && goldAt(u.cx, u.cy) === 35, "mais que o ouro do jogador ou < 1: nada");
  (w as unknown as { pickupAt(x: unknown): void }).pickupAt(u);
  check(money() === 95 && u.gold === 35, `recolher (Sack_PickupAll → Cheat_CreateGold): +0x3c ${money()}`);
  b.host.giveMoney(1, 7);
  check(money() === 102, `"Give money" do script (0x57830f → Cheat_CreateGold): ${money()}`);
  const snap = snapshotMission(ID, b, { objectives: [], messages: [], elapsedMs: 0, cam: { x: 0, y: 0 }, zoom: 1 });
  const c = buildMission(data, fighter(), noop);
  restoreMission(c, JSON.parse(JSON.stringify(snap)) as MissionSnapshot);
  check(c.world.money[c.hero.player] === 102 && c.hero.rec.owner!.f3c === 102, "o save leva o +0x3c (money)");
}

console.log(`\n${passes} ok, ${failures} falhas`);
if (failures) proc.exitCode = 1;
