/**
 * Taverna × original (frente MERCS, 19/10): quem aparece, em que ordem, com que retrato e com que nome — valores LIDOS do allods2.exe
 * rodando (tools/refcap/original/probe_inn.py: unidades do cliente id +0x1dc / tipo +0x24 / flags +0x1b8 e cartões casados por NCC com
 * tools/refcap/inn_cards.py; notes/inn-npcs.md). Rodar em game/: npx tsx src/campaign/test/inn.ts (incluído em npm run test:campaign).
 */
import { innPatrons, mercTemplate, newCampaign, partyForMission, setVar, toggleHire } from "../engine";
import type { CampaignData, CampaignState } from "../types";
import { innCardOrder, innCardPos, innInfoPicture, innSpriteName, innTitleLines, CardSpin, INN_CARD_FRAME_MS, INN_PATRON_PORTRAIT } from "../../town/innview";

type NodeProc = { exitCode?: number; getBuiltinModule(m: string): unknown };
const proc = (globalThis as unknown as { process: NodeProc }).process;
const { readFileSync, existsSync } = proc.getBuiltinModule("node:fs") as { readFileSync(p: string, enc: "utf8"): string; existsSync(p: string): boolean };
const { dirname, join } = proc.getBuiltinModule("node:path") as { dirname(p: string): string; join(...p: string[]): string };
const { fileURLToPath } = proc.getBuiltinModule("node:url") as { fileURLToPath(u: string): string };
const PUB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public");
const json = <T>(rel: string): T => JSON.parse(readFileSync(join(PUB, rel), "utf8")) as T;
const data = json<CampaignData>("data/campaign.json");
const tpls = json<Record<string, { typeId?: number; kind?: string; name?: string; face?: number }>>("data/unit-templates.json");
const anim = json<Record<string, { InfoPicture?: string }>>("assets/ui/hud/anim/units.json");
const innMeta = json<{ units: Record<string, { strip: string; frames: number; fw: number; fh: number }> }>("assets/ui/inn/inn.json");

let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log("  ok  " + msg); } else { failures++; console.log("  FALHA " + msg); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Estado derivado como os saves do probe (vars do Scenario.dll): estágio, missões concluídas, mercenários [n, estado, cidade]. */
function state(stage: number, done: number[], mercs: Array<[number, number, number]>, extra: Record<number, number> = {}): CampaignState {
  const st = newCampaign(data, { mage: false, female: false }, 1);
  setVar(st, 768, stage);
  for (const m of done) setVar(st, 896 + m, 1);
  for (const [n, s, town] of mercs) { setVar(st, 532 + n - 1, s); setVar(st, 552 + n - 1, town); }
  for (const [k, v] of Object.entries(extra)) setVar(st, Number(k), v);
  return st;
}

/** O que a InnScene mostra (town/patrons.ts sem o Game): npc, sprite e nome do painel, já na ordem dos cartões. */
function cards(st: CampaignState, town: number) {
  const ps = innPatrons(st, data, town).map(p => ({ ...p, kind: p.kind === 1 || p.kind === 2 ? "merc" : "other" }));
  return innCardOrder(ps).map(p => ({ npc: p.npc, sprite: innSpriteName(p.portrait), title: data.npcs[String(p.npc)]?.innTitle ?? null }));
}

console.log("\n[taverna × original: ordem, retrato e nome]");
{
  // plagat_start (biblioteca): 207 tipo 15, 2108 tipo 1, 517 tipo 24 — cartões unit15/unit1/unit24; nomes MERCENARY+CROSSBOWMAN, PEASANT, MERCENARY+MAGE
  const c = cards(newCampaign(data, { mage: false, female: false }, 1), 1);
  check(eq(c.map(x => x.npc), [207, 2108, 517]), `Plagat 10: ${c.map(x => x.npc)}`);
  check(eq(c.map(x => x.sprite), ["unit15", "unit1", "unit24"]), `Plagat 10 retratos: ${c.map(x => x.sprite)}`);
  check(eq(c.map(x => x.title), [["Mercenary", "Crossbowman"], ["Peasant"], ["Mercenary", "Mage"]]), `Plagat 10 nomes: ${JSON.stringify(c.map(x => x.title))}`);
}
{
  // kaarg_30i: mercenários 1 e 2 livres em Kaarg -> cartões [1, 2, 22, 2108, 2110] = unit15, unit5, HeroFighter (Igles: flag de grupo), unit1, unit10
  const c = cards(state(30, [10, 20], [[1, 1, 2], [2, 1, 2]]), 2);
  check(eq(c.map(x => x.npc), [1, 2, 22, 2108, 2110]), `Kaarg 30 (mercenários primeiro): ${c.map(x => x.npc)}`);
  check(eq(c.map(x => x.sprite), ["unit15", "unit5", "herofighter", "unit1", "unit10"]), `Kaarg 30 retratos: ${c.map(x => x.sprite)}`);
  check(eq(c.map(x => x.title?.[0]), ["Mercenary", "Mercenary", "Igles", "Peasant", "Peasant"]), `Kaarg 30 nomes: ${c.map(x => x.title?.[0])}`);
  // GAME_DIFFS #17: sem as vars de mercenário (save derivado kaarg_30 só com 768/906/916) o original mostra só os 3 de conversa
  const raw = cards(state(30, [10, 20], []), 2);
  check(eq(raw.map(x => x.npc), [22, 2108, 2110]), `kaarg_30 derivado (sem vars 532/552): 3 frequentadores como a captura inn_kaarg (${raw.map(x => x.npc)})`);
}
{
  // kaarg_50d: Dina (23) = HeroMage; npc 2 aparece como mercenário E como quem oferece a 51; 2019 Traveler tipo 9; merc 6 tipo 23
  const c = cards(state(50, [10, 20, 30, 40], [[1, 1, 2], [2, 1, 2], [6, 1, 2]], { 773: 23 }), 2);
  check(eq(c.map(x => x.npc), [1, 2, 6, 23, 2, 2019]), `Kaarg 50: ${c.map(x => x.npc)}`);
  check(eq(c.map(x => x.sprite), ["unit15", "unit5", "unit23", "heromage", "unit5", "unit9"]), `Kaarg 50 retratos: ${c.map(x => x.sprite)}`);
  check(eq(c.map(x => x.title?.[0]), ["Mercenary", "Mercenary", "Mercenary", "Dina", "Mercenary", "Traveler"]), `Kaarg 50 nomes: ${c.map(x => x.title?.[0])}`);
}
{
  // druids_60i: druida (3) livre no acampamento -> [3, 680, 681], todos unit100; 680/681 sem nome em npcnames: só "DRUID" na 2ª linha
  const c = cards(state(60, [10, 20, 30, 40, 50], [[1, 1, 2], [2, 1, 2], [3, 1, 3]], { 771: 1 }), 3);
  check(eq(c.map(x => x.npc), [3, 680, 681]), `acampamento 60: ${c.map(x => x.npc)}`);
  check(c.every(x => x.sprite === "unit100"), `acampamento 60 retratos: ${c.map(x => x.sprite)}`);
  check(eq(c.map(x => x.title), [["Mercenary"], ["", "Druid"], ["", "Druid"]]), `acampamento 60 nomes: ${JSON.stringify(c.map(x => x.title))}`);
  // druids_60m (sintético): mercenários 3..7 no acampamento -> tipos 100, 102, 101, 23, 26 e 7 cartões (o 7º na fileira de cima)
  const m = cards(state(60, [10, 20, 30, 40, 50], [3, 4, 5, 6, 7].map(n => [n, 1, 3] as [number, number, number]), { 771: 1 }), 3);
  check(eq(m.slice(0, 5).map(x => x.sprite), ["unit100", "unit102", "unit101", "unit23", "unit26"]), `mercenários 3..7: ${m.slice(0, 5).map(x => x.sprite)}`);
  check(m.length === 7 && eq(innCardPos(6), { x: 176, y: 352 }) && eq(innCardPos(5), { x: 416, y: 416 }), "7 frequentadores: 6 na fileira de baixo, o 7º em (176, 352)");
}

console.log("\n[retratos existem e giram]");
{
  const used = new Set(Object.values(data.npcs).filter(n => n.portrait).map(n => innSpriteName(n.portrait)));
  const missing = [...used].filter(s => !innMeta.units[s]);
  check(missing.length === 0, `todo retrato de campaign.json tem faixa em assets/ui/inn/units (${[...used].length}; faltando: ${missing})`);
  // 8 quadros (a unidade girando); a catapulta (Unit26) tem 5 — o giro é (i+1) % n
  check(Object.values(innMeta.units).every(u => u.frames >= 5 && u.frames <= 8 && u.fw === 48 && u.fh === 64), "faixas de 5..8 quadros 48×64");
  // o original troca 31 vezes em 47 intervalos de 83 ms (refs/original/inn*_seq): período médio de 125 ms, com o resto levado adiante
  const sp = new CardSpin();
  let f = 0, changes = 0;
  for (let i = 0; i < 47; i++) { const g = sp.step(f, 8, 83); if (g !== f) changes++; f = g; }
  const sp60 = new CardSpin();
  let f60 = 0, ch60 = 0;
  for (let i = 0; i < 600; i++) { const g = sp60.step(f60, 8, 1000 / 60); if (g !== f60) ch60++; f60 = g; }
  check(INN_CARD_FRAME_MS === 125 && changes === 31 && ch60 === 80, `cartão escolhido: 125 ms/quadro em média (${changes} trocas em 47 × 83 ms, 31 no original; ${ch60} em 10 s a 60 quadros/s)`);
  check(eq(innTitleLines(["", "Druid"]), ["", "Druid"]) && eq(innTitleLines(undefined, "Mage"), ["Mercenary", "Mage"]), "linhas do nome: monstro sem nome / fallback humano");
}

console.log("\n[mercenário na missão: template do estágio]");
{
  // exe 0x4f31ca..0x4f3322: 10000+10n+estágio/10−2 se existir, senão 10000+10n
  const cases: Array<[number, number, number]> = [[1, 20, 10010], [1, 30, 10011], [3, 50, 10030], [3, 60, 10034], [4, 70, 10045], [5, 60, 10054], [6, 60, 10064], [7, 100, 10070], [7, 110, 10079]];
  const bad = cases.filter(([n, s, t]) => mercTemplate(data, n, s) !== t);
  check(bad.length === 0, `mercTemplate (base quando o do estágio não existe): ${bad.map(b => b.join("/")) || "todos"}`);
  const types = cases.map(([n, s]) => tpls[String(mercTemplate(data, n, s))]?.typeId);
  check(types.every(Boolean), `todo template de mercenário existe em unit-templates.json (${types})`);
  // o tipo (sprite em missão) do template do estágio = o do retrato da taverna
  const same = cases.every(([n, s]) => `unit${tpls[String(mercTemplate(data, n, s))]?.typeId}` === innSpriteName(data.npcs[String(n)]?.portrait));
  check(same, "sprite em missão (tipo do template do estágio) = retrato da taverna");
  const st = state(50, [10, 20, 30, 40], [[3, 1, 3]], { 771: 1 });
  toggleHire(st, data, 3);
  check(eq(partyForMission(st, data).mercs, [{ merc: 3, template: 10030 }]), "druida contratado no estágio 50 vai com 10030 (antes: 10033 inexistente, não nascia)");
  check(data.npcs["3"]?.innTitle?.[0] === "Mercenary", "nome do mercenário (npcnames[n−1]) = Mercenary");
}

console.log("\n[retrato oval do monstro: infowindow = InfoPicture do tipo + face (GAME_DIFFS #71)]");
{
  // valores LIDOS do original: refs/original/innprobe_druids_60*.png casadas pixel a pixel (erro médio 2,2/255) com graphics/infowindow/*.bmp em (203,384)
  check(innInfoPicture("druid", 4) === "druid4" && innInfoPicture("druid", 7) === "druid7" && innInfoPicture("Troll", 3) === "troll3", "nome = InfoPicture + face (> 1)");
  check(innInfoPicture("goodorc", 1) === "goodorc" && innInfoPicture("Catapult1", 1) === "catapult1" && innInfoPicture("", 4) === undefined, "face 1 não acrescenta; sem InfoPicture, nada");
  check(INN_PATRON_PORTRAIT.x === 11 && INN_PATRON_PORTRAIT.y === 240, "bitmap 160×240 em (11,240) do quadro 640×480 (203,384 na tela)");
  const pic = (id: number) => { const t = tpls[String(id)]!; return innInfoPicture(anim[String(t.typeId)]?.InfoPicture, t.face); };
  const cases: Array<[number, string, string]> = [[10030, "druid4", "druida mercenária (estágio 50)"], [10034, "druid4", "druida mercenária (60)"], [680, "druid4", "npc 680"], [681, "druid7", "npc 681"],
    [10045, "troll3", "troll mercenário"], [10054, "goodorc", "orc mercenário"], [10079, "catapult1", "catapulta mercenária"], [675, "druid7", "675 (sem uso)"]];
  for (const [id, want, what] of cases) check(pic(id) === want, `template ${id} (${what}) -> ${pic(id)} (esperado ${want})`);
  const missing = cases.filter(([, w]) => !existsSync(join(PUB, "assets/ui/hud/info", w + ".png"))).map(c => c[1]);
  check(missing.length === 0, `todos os bitmaps existem em assets/ui/hud/info (${missing.join(",") || "ok"})`);
  const ids = [...new Set(Object.values(data.npcs).map(n => n.serverId ?? 0).filter(id => tpls[String(id)]?.kind === "monster"))];
  const noPic = ids.filter(id => !pic(id));
  check(noPic.length === 0, `todo frequentador monstro de campaign.json tem retrato (${ids.length} templates; sem: ${noPic.join(",") || "nenhum"})`);
}

console.log(`\n${passes} ok, ${failures} falha(s)`);
if (failures) proc.exitCode = 1;
