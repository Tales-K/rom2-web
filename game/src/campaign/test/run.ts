/**
 * Testes do motor de campanha (sem navegador). Rodar em game/:  npm run test:campaign  (= npx tsx src/campaign/test/run.ts)
 *
 * Lê data/campaign.json, campaign-shops.json e items.json de game/public. Casos:
 *  1. simulação de ponta a ponta (como tools/data/campaign.py): ordem canônica dos 4 tipos de herói = validation.canonical;
 *     centenas de ordens aleatórias (contratando mercenários e variando as variáveis dos scripts): as 46 missões alcançáveis, fim no 120
 *  2. Plagat: taverna do estágio 10, guarda, mensageiro põe a 10 no mapa, saída pelo mapa Uimoir
 *  3. 10 → vídeo teleport → 20 direto; 20 → Kaarg + arqueira; regras de mercenário (recusa após ir), Igles, Dina
 *  4. ofertas presas a um estágio somem; 81/82 por classe; cadeia de Talena por (mago, mulher); final 779 → knights/druids; hall
 *  5. lojas: estoque estável por save, muda com o estágio, prateleira Elven da loja druida após a conversa 675/78
 *  6. derrota não muda nada; saneamento do save; migração do modelo antigo (availableMissions/flags)
 */
import {
  FINAL_STAGE, V_MERC_STATE, availableMissions, availableTowns, decodeInnCode, enterLocation, getVar, globalMapNodes, innPatrons, isDone,
  leaveTown, mercTemplate, newCampaign, nextAfterMission, onMissionResult, rng, sanitizeCampaign, setVar, stageOf, takePendingVideos, talkTo,
  toggleHire, partyForMission, joinFromInn,
} from "../engine";
import { gridCompare, itemPktFlag2, shopAssortment, shopStock, takeFromStock, townWorld, type ExeShopTables } from "../shops";
import { TownShop, bagOf, inventoryOf } from "../townshop";
import { enchantOf, itemFromKey, itemKey } from "../../sim/itemkey";
import { createHeroRec, heroSpells, heroStats, type MissionData } from "../../mission/setup";
import type { HeroState } from "../../core/state";
import { DEFAULT_FAME, fameScore, hallStatsOf, hallXp, insertFame, recordHallStats } from "../hall";
import { applyQueue, ensureCampaign, queueResult, type ProgressLike } from "../progress";
import type { CampaignData, CampaignState, CompanionCarry, PoolItem, ShopsData } from "../types";
import { companionCarries, spawnFromTemplate } from "../../mission/setup";
import { packEntries, unitBody } from "../../sim/itemkey";
import { packAddItem, packNew } from "../../sim/exe/sack";
import { partyStandGround } from "../../sim/behaviors";
import { loadData, run as runSteps, startRun } from "../../sim/test/loader";
import type { Unit } from "../../sim/world";

interface NodeProc { exitCode?: number; getBuiltinModule(name: string): unknown; }
const proc = (globalThis as unknown as { process: NodeProc }).process;
const { readFileSync, existsSync } = proc.getBuiltinModule("node:fs") as { readFileSync(p: string, enc: "utf8"): string; existsSync(p: string): boolean };
const { dirname, join } = proc.getBuiltinModule("node:path") as { dirname(p: string): string; join(...p: string[]): string };
const { fileURLToPath } = proc.getBuiltinModule("node:url") as { fileURLToPath(u: string): string };
const PUB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public");
const json = <T>(rel: string): T => JSON.parse(readFileSync(join(PUB, rel), "utf8")) as T;

const data = json<CampaignData>("data/campaign.json");
const shops = json<ShopsData>("data/campaign-shops.json");
const items = json<Record<string, PoolItem>>("data/items.json");
const pool = Object.values(items);

let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log(`  ok   ${msg}`); } else { failures++; console.log(`  FALHOU: ${msg}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const ALL = Object.keys(data.missions).map(Number).sort((a, b) => a - b);

// ------------------------------------------------------------------ simulação (porta de tools/data/campaign.py: Sim/simulate)
interface SimOpts { mage: boolean; female: boolean; policy: "lowest" | "mainFirst" | "random"; seed?: number }
function simulate(o: SimOpts): { st: CampaignState; cutscenes: number[]; error?: string } {
  const r = rng(o.seed ?? 1);
  const st = newCampaign(data, { mage: o.mage, female: o.female }, o.seed ?? 1);
  const cutscenes: number[] = [];
  for (let steps = 0; stageOf(st) < FINAL_STAGE && steps < 200; steps++) {
    // entra em cada cidade disponível e fala com todos (o que um jogador atento faz)
    for (const town of availableTowns(st)) {
      enterLocation(st, ["T", town]);
      for (const p of innPatrons(st, data, town)) {
        if (p.kind === 0 || p.kind === 3) talkTo(st, data, p);
        else if (o.policy === "random" && p.kind === 1 && !p.hired && r() < 0.5) toggleHire(st, data, p.merc!);
      }
      if (town === 1 && getVar(st, 769)) leaveTown(st, 1);
    }
    const missions = availableMissions(st).sort((a, b) => a - b);
    if (!missions.length) return { st, cutscenes, error: `sem missões no estágio ${stageOf(st)} (${st.log})` };
    let m: number;
    if (!availableTowns(st).length) m = st.locations.find(l => l[0] === "M")![1];
    else if (o.policy === "lowest") m = missions[0];
    else if (o.policy === "mainFirst") m = missions.find(x => x % 10 === 0) ?? missions[0];
    else m = missions[Math.floor(r() * missions.length)];
    enterLocation(st, ["M", m]);
    const vars = o.policy === "random"
      ? (data.missions[String(m)].scenarioVarsSet ?? []).map(s => [s.var, r() < 0.5 ? 0 : 1] as [number, number]) : undefined;
    const res = onMissionResult(st, data, { id: m, outcome: "complete", scenarioVars: vars?.length ? vars : undefined });
    cutscenes.push(...res.cutscenes);
  }
  return { st, cutscenes };
}

console.log("\n[1. simulação de ponta a ponta]");
const HEROES: Record<string, { mage: boolean; female: boolean }> = {
  male_fighter: { mage: false, female: false }, female_fighter: { mage: false, female: true },
  male_mage: { mage: true, female: false }, female_mage: { mage: true, female: true },
};
for (const [name, h] of Object.entries(HEROES)) {
  const s = simulate({ ...h, policy: "lowest" });
  const canon = data.validation?.canonical?.[name];
  check(!s.error && stageOf(s.st) === FINAL_STAGE, `${name}: chega ao estágio 120 (${s.st.log.length} missões)`);
  check(canon && eq(s.st.log, canon.order), `${name}: ordem canônica igual à do campaign.py`);
  check(canon && eq(s.cutscenes, canon.cutscenes), `${name}: vídeos ${s.cutscenes.join(",")}`);
}
{
  const reached = new Set<number>();
  let runs = 0, ended = 0, errors: string[] = [];
  for (const [, h] of Object.entries(HEROES)) {
    for (const policy of ["lowest", "mainFirst"] as const) { const s = simulate({ ...h, policy }); runs++; if (stageOf(s.st) === FINAL_STAGE) ended++; s.st.log.forEach(m => reached.add(m)); if (s.error) errors.push(s.error); }
    for (let seed = 1; seed <= 250; seed++) {
      const s = simulate({ ...h, policy: "random", seed });
      runs++;
      if (s.error) errors.push(s.error);
      if (stageOf(s.st) === FINAL_STAGE) ended++;
      s.st.log.forEach(m => reached.add(m));
    }
  }
  check(errors.length === 0, `nenhuma simulação trava (${runs} execuções)${errors.length ? ": " + errors[0] : ""}`);
  check(ended === runs, `todas terminam no estágio 120 (${ended}/${runs})`);
  check(reached.size === 46 && ALL.every(m => reached.has(m)), `as 46 missões são alcançáveis (${reached.size})`);
}

console.log("\n[2. Plagat]");
{
  const st = newCampaign(data, { mage: false, female: false }, 7);
  const ps = innPatrons(st, data, 1);
  check(eq(ps.map(p => p.npc), [207, 2108, 517]), `taverna do estágio 10: ${ps.map(p => p.npc).join(",")}`);
  check(ps[2].kind === 3 && ps[2].mission === 10 && ps[2].textKey === "npc517talk10", "o mensageiro (517) oferece a 10");
  check(!leaveTown(st, 1).ok && availableTowns(st)[0] === 1, "guarda não deixa sair antes de falar com o mensageiro");
  talkTo(st, data, ps[0]);
  check(availableMissions(st).length === 0, "conversa fiada (207) não põe missão no mapa");
  const t = talkTo(st, data, ps[2]);
  check(t.addedMission === 10 && getVar(st, 769) === 1, "falar com o mensageiro já põe a 10 no mapa e libera o portão (vars[769])");
  const lv = leaveTown(st, 1);
  check(lv.ok && lv.map === "uimoir" && lv.autoMission === 10 && availableTowns(st).length === 0, "saída: mapa Uimoir, herói vai sozinho à 10, Plagat some");
  const gm = globalMapNodes(st, data);
  check(gm.map === "uimoir" && gm.nodes.some(n => n.kind === "mission" && n.id === 10) && gm.hero?.x === 215, "mapa-múndi Uimoir com a 10 e o herói em Plagat");
}

console.log("\n[3. 10 → 20 → Kaarg; mercenários e grupo]");
{
  const st = newCampaign(data, { mage: false, female: false }, 7);
  talkTo(st, data, innPatrons(st, data, 1)[2]); leaveTown(st, 1); enterLocation(st, ["M", 10]);
  const r10 = onMissionResult(st, data, { id: 10, outcome: "complete" });
  check(r10.completed && stageOf(st) === 20 && eq(r10.cutscenes, [1]), "vitória na 10: estágio 20, vídeo 1");
  check(eq(takePendingVideos(st, data), ["teleport"]) && st.pending.length === 0 && st.videos.includes(1), "vídeo pendente = teleport (consumido e marcado como visto)");
  const n10 = nextAfterMission(st);
  check(n10.scene === "mission" && (n10 as { mission: number }).mission === 20, "sem cidade: a 20 começa direto");
  const r20 = onMissionResult(st, data, { id: 20, outcome: "complete", scenarioVars: [[772, 0]] });
  check(r20.stageAfter === 30 && availableTowns(st)[0] === 2 && !availableMissions(st).includes(21), "20 sem a variável 772: Kaarg disponível, sem a 21");
  check(nextAfterMission(st).scene === "globalmap", "com cidade disponível: volta ao mapa-múndi");
  const gm = globalMapNodes(st, data);
  check(gm.map === "yases" && gm.nodes.some(n => n.kind === "town" && n.id === 2) && gm.nodes.some(n => n.done && n.id === 20), "mapa Yases: Kaarg + cruz na 20");
  enterLocation(st, ["T", 2]);
  // medido no original (kaarg_30): no load, no mapa e ao voltar a Kaarg pelo mapa o jogador do herói só tem o npc 21; com a taverna
  // aberta, 21 e 22 — o 0x48b885 (mensagem 0x42b) é a abertura da taverna, o único chamador do Server_InnNpcCreate fora da vitória
  check(!st.party.includes(22), "chegar a Kaarg no 30 não põe o Igles no grupo (medido no original)");
  check(eq(joinFromInn(st, data, 2), [22]) && st.party.includes(22), "abrir a taverna de Kaarg no 30 põe o Igles no grupo, antes de qualquer conversa (exe 0x48b885 → Server_InnNpcCreate 0x4f312a, npc 0x15..0x1e)");
  check(eq(joinFromInn(st, data, 2), []), "abrir a taverna de novo não o cria outra vez (+0x14c = npc já no jogador)");
  const ps = innPatrons(st, data, 2);
  check(eq(ps.map(p => p.npc), [22, 2108, 2110, 1]), `taverna de Kaarg no 30: ${ps.map(p => p.npc).join(",")}`);
  const archer = ps.find(p => p.merc === 1)!;
  check(archer.kind === 1 && archer.acceptKey === "npc1accept30" && decodeInnCode(archer.code).npc === 1, "arqueira (merc 1) livre, fala npc1accept30");
  check(mercTemplate(data, 1, 30) === 10011 && mercTemplate(data, 7, 110) === 10079, "template de mercenário 10000+10n+estágio/10−2");
  const h = toggleHire(st, data, 1);
  check(h.hired && h.textKey === "npc1accept30" && innPatrons(st, data, 2).find(p => p.merc === 1)!.hired, "contratar (grátis) marca o bit 31");
  check(eq(partyForMission(st, data).mercs, [{ merc: 1, template: 10011 }]), "a missão recebe a arqueira com o template do estágio");
  talkTo(st, data, ps[0]);
  check(getVar(st, V_MERC_STATE + 1) === 1 && st.party.includes(22) && availableMissions(st).includes(30), "Igles (22/30): oferece a 30 e libera o espadachim");
  onMissionResult(st, data, { id: 30, outcome: "complete" });
  check(getVar(st, V_MERC_STATE) === 2 && getVar(st, V_MERC_STATE + 1) === 1 && !innPatrons(st, data, 2).some(p => p.hired), "após a missão: quem foi descansa (estado 2), contratos zerados");
  const rej = toggleHire(st, data, 1);
  check(rej.refused && rej.textKey === "npc1reject40", "arqueira recusa a missão seguinte (npc1reject40)");
  check(!availableMissions(st).includes(31) && !innPatrons(st, data, 2).some(p => p.talk === 31), "oferta da 31 (presa ao estágio 30) sumiu sem conversa");
  check(eq(st.pending, [2]), "vídeo stars pendente após a 30");
  for (const p of innPatrons(st, data, 2)) talkTo(st, data, p);
  onMissionResult(st, data, { id: 40, outcome: "complete" });
  check(availableMissions(st).includes(50) && availableMissions(st).includes(60) && st.party.includes(23) && getVar(st, 773) === 23, "40: surgem 50 e 60; Dina entra no grupo (vars[773]=23)");
  check(getVar(st, 532) === 1, "arqueira volta a ficar livre (não foi à 40)");
}

console.log("\n[4. ofertas por classe, Talena, final]");
{
  const run = (mage: boolean, female: boolean) => simulate({ mage, female, policy: "lowest" }).st;
  const mm = run(true, false), ff = run(false, true);
  check(isDone(mm, 81) && !isDone(mm, 82) && isDone(ff, 82) && !isDone(ff, 81), "81 só para mago, 82 só para guerreiro");
  check(isDone(mm, 77) && isDone(mm, 87) && isDone(mm, 96) && isDone(ff, 75) && isDone(ff, 85) && isDone(ff, 94), "cadeia de Talena por (mago, mulher)");
  const st = run(false, false);
  check(st.queue.length === 0 && nextAfterMission(st).scene === "end", "estágio 120: fim do jogo");
  // final alternativo
  const s2 = newCampaign(data, { mage: false, female: false }, 3);
  setVar(s2, 768, 110); s2.locations = [["T", 2], ["M", 110]];
  const k = onMissionResult(s2, data, { id: 110, outcome: "complete", scenarioVars: { 779: 0 } });
  check(eq(k.cutscenes, [4]) && k.ended && stageOf(s2) === FINAL_STAGE, "110 com 779=0: vídeo knights, estágio 120");
  const s3 = newCampaign(data, { mage: false, female: false }, 3);
  setVar(s3, 768, 110); s3.locations = [["T", 2], ["M", 110]];
  check(eq(onMissionResult(s3, data, { id: 110, outcome: "complete", scenarioVars: [[779, 1]] }).cutscenes, [5]), "110 com 779=1: vídeo druids");
  // crown = a segunda de 70/80
  const s4 = newCampaign(data, { mage: false, female: false }, 3);
  setVar(s4, 768, 70); s4.locations = [["T", 2], ["M", 70], ["M", 80]];
  const a = onMissionResult(s4, data, { id: 80, outcome: "complete" }), b = onMissionResult(s4, data, { id: 70, outcome: "complete" });
  check(a.cutscenes.length === 0 && eq(b.cutscenes, [3]), "vídeo crown só na segunda de 70/80");
}

console.log("\n[5. lojas]");
{
  const st = newCampaign(data, { mage: false, female: false }, 42);
  const p1 = shopStock(st, shops, 1, pool);
  check(p1.shelves.length === 4 && p1.shelves[0].length > 10 && p1.shelves[1].length > 5 && p1.shelves[3].length >= 6, `Plagat: prateleiras ${p1.shelves.map(s => s.length).join("/")}`);
  check(p1.shelves[0].every(i => i.price <= 1500) && p1.shelves[3].some(i => i.spell !== undefined && i.id.includes("#")), "Plagat: preços ≤ 1500; livros com a magia no id");
  check(p1.shelves[3].filter(i => i.count >= 50).length === 6, "6 poções fixas com 50+ unidades");
  const again = shopStock(st, shops, 1, pool);
  check(again === p1, "estoque guardado no estado (mesma chave → mesmo objeto)");
  const st2 = newCampaign(data, { mage: false, female: false }, 43);
  check(!eq(shopStock(st2, shops, 1, pool).shelves[0], p1.shelves[0]), "outra semente → outro sorteio");
  const st3 = newCampaign(data, { mage: false, female: false }, 42);
  check(eq(shopStock(st3, shops, 1, pool), p1), "mesma semente → mesmo estoque (estável por save)");
  const id = p1.shelves[0][0].id, n = p1.shelves[0][0].count;
  check(takeFromStock(st, 1, 0, id) && (st.stock["1"].shelves[0].find(i => i.id === id)?.count ?? 0) === n - 1, "comprar tira do estoque");
  const k30 = shopStock(st, shops, 2, pool).key;
  setVar(st, 768, 40);
  check(shopStock(st, shops, 2, pool).key !== k30, "estoque de Kaarg muda com o estágio");
  // loja druida: Elven após a conversa 675/78
  const s = simulate({ mage: false, female: false, policy: "lowest" }).st;
  check((s.shops["3"]?.[3]?.mask ?? 0) & 0x80000, "conversa 675/78 acrescenta Elven à prateleira 3 da loja druida");
  const d = shopStock(s, shops, 3, pool);
  check(d.shelves[3].length > 0 && d.shelves[3].every(i => items[i.id]?.shape === "Elven"), `prateleira Elven com ${d.shelves[3].length} itens`);
}

console.log("\n[5b. estoque como o original (notes/shop-stock.md)]");
{
  const slot = (i: { base: number }) => (i.base >> 8) & 15;
  const kindOf = (i: { id: string }) => items[i.id.split("#")[0]]?.kind;
  let shieldsFirst = 0, sameHero = 0;
  const N = 40;
  for (let seed = 1; seed <= N; seed++) {
    const f = newCampaign(data, { mage: false, female: false }, seed), m = newCampaign(data, { mage: true, female: false }, seed);
    const a = shopStock(f, shops, 1, pool), b = shopStock(m, shops, 1, pool);
    if (eq(a, b)) sameHero++;
    if (a.shelves[0].slice(0, 6).every(i => kindOf(i) === "shield")) shieldsFirst++;
  }
  check(sameHero === N, `o herói não entra no sorteio: guerreiro e mago com a mesma semente têm o mesmo estoque (${sameHero}/${N})`);
  check(shieldsFirst === N, `Plagat: a grade da 1ª prateleira começa com escudos (slot 2 antes de elmos/armaduras) (${shieldsFirst}/${N})`);
  const st = newCampaign(data, { mage: true, female: false }, 7);
  const p = shopStock(st, shops, 1, pool);
  check(p.shelves[0].every(i => ["armor", "shield"].includes(kindOf(i) ?? "")) && p.shelves[0].every(i => slot(i) >= 2),
    "Plagat prateleira 0 (0x1381cc03) = armaduras + escudos (sem armas)");
  check(p.shelves[1].length > 10 && p.shelves[1].every(i => kindOf(i) === "weapon" && slot(i) === 1), "Plagat prateleira 1 (0x10418103) = armas de guerreiro");
  check(p.shelves[2].length > 0 && p.shelves[2].every(i => /Staff/.test(i.name)), `Plagat prateleira 2 (0x28018100) = cajados de mago (${p.shelves[2].map(i => i.name).join(", ")})`);
  const sum1 = p.shelves[1].reduce((s, i) => s + i.count, 0);
  check(sum1 >= 100 && sum1 <= 300, `quantidade 1 + rand(2) por sorteio (100 sorteios -> ${sum1} unidades)`);
  const books = p.shelves[3].filter(i => i.spell !== undefined), pots = p.shelves[3].filter(i => kindOf(i) === "potion");
  check(books.length === 5 && books.every(i => i.count === 1), `livros: todos os 5 da faixa, 1 unidade (${books.map(i => i.spell).join(",")})`);
  check(pots.length === 6 && pots.every(i => i.count >= 51 && i.count <= 100), "6 poções com 51..100 unidades");
  check(p.shelves[3].some(i => kindOf(i) === "scroll"), "pergaminhos sorteados na prateleira de livros");
  for (let i = 1; i < p.shelves[0].length; i++) {
    const x = p.shelves[0][i - 1], y = p.shelves[0][i];
    // o qsort do cliente (0x4b6790): o bit 2 do itemname.pkt antes (roupas de mago depois das armaduras de guerreiro), slot, preço
    if (gridCompare(x.base, x.price, y.base, y.price) > 0) { check(false, `ordem da grade: ${x.name} antes de ${y.name}`); break; }
  }
  check([0x8116, 0xe06, 0xe40, 0xe53, 0x6582].every(itemPktFlag2) && ![0xf604, 0x810e, 0x810d, 0x81ae, 0xe01, 0xe54].some(itemPktFlag2),
    "bit 2 do itemname.pkt: besta, pergaminho, poção, tesouro e joia com; roupa de mago, cajados, livro e item de missão sem");
  // Kaarg (estágio 30): 1ª prateleira = armaduras + escudos -> topo da grade só escudos
  const k = newCampaign(data, { mage: true, female: false }, 3);
  setVar(k, 768, 30);
  const ks = shopStock(k, shops, 2, pool);
  check(ks.shelves[0].slice(0, 6).every(i => kindOf(i) === "shield"), `Kaarg: topo da 1ª prateleira só escudos (${ks.shelves[0].slice(0, 6).map(i => i.name).join(", ")})`);
  // acampamento: com a configuração do DLL (após a 50) a prateleira 0 tem itens; zerada (save derivado sem a vitória na 50) fica vazia
  const s = simulate({ mage: true, female: false, policy: "lowest" }).st;
  check(shopStock(s, shops, 3, pool).shelves[0].length > 0, "acampamento: prateleira 0 com itens depois da 50");
  const z = newCampaign(data, { mage: true, female: false }, 3);
  setVar(z, 768, 60);
  z.shops["3"] = [0, 1, 2, 3].map(() => ({ min: 0, max: 0, count: 0, qty: 0, mask: 0 }));
  check(shopStock(z, shops, 3, pool).shelves.every(x => x.length === 0), "acampamento com a configuração zerada (estado das capturas) = grade vazia");
  // memória do original (tools/refcap/original/shop_stock.py): todo item do estoque lido é candidato da mesma prateleira
  const dumpPath = join(PUB, "..", "..", "refs", "original", "shop_stock", "plagat_start.json");
  if (existsSync(dumpPath)) {
    const dump = JSON.parse(readFileSync(dumpPath, "utf8")) as { first: { server: { shelves: { id: number }[][] } } };
    const cands = shops.towns["1"]["10"];
    const miss = dump.first.server.shelves.flatMap((sh, i) => sh.filter(x => !cands[i].candidates.some(c => c.id === x.id)).map(x => `${i}:${x.id}`));
    check(miss.length === 0, `estoque lido da memória do original (Plagat) contido nos candidatos (${miss.length} fora)`);
  }
}

console.log("\n[5c. estoque pelo servidor portado (exe/shop.ts: 0x522289, Shop_Generate 0x522767)]");
{
  const tables = existsSync(join(PUB, "data", "item-tables.json")) && existsSync(join(PUB, "data", "spells.json"))
    ? { items: json<ExeShopTables["items"]>("data/item-tables.json"), spells: json<ExeShopTables["spells"]>("data/spells.json") } : undefined;
  if (!tables) console.log("  (sem data/item-tables.json ou data/spells.json: pulado)");
  else {
    const kindOf = (i: { id: string }) => items[i.id.split("#")[0]]?.kind;
    const slot = (i: { base: number }) => (i.base >> 8) & 15;
    const st = newCampaign(data, { mage: false, female: false }, 42);
    const p = shopStock(st, shops, 1, pool, tables);
    check(p.shelves.every(s => s.length > 0), `Plagat pela porta: prateleiras ${p.shelves.map(s => s.length).join("/")}`);
    check(p.shelves[0].every(i => ["armor", "shield"].includes(kindOf(i) ?? "") && i.price <= 1500), "prateleira 0 (0x1381cc03): armaduras e escudos ≤ 1500");
    check(p.shelves[1].every(i => kindOf(i) === "weapon" && slot(i) === 1), "prateleira 1 (0x10418103): armas");
    check(p.shelves[2].every(i => /Staff/.test(i.name)), "prateleira 2 (0x28018100): cajados");
    const ench = p.shelves[2].filter(i => i.id.includes("#m"));
    check(ench.length === 20 && ench.every(i => i.count === 1), `20 cajados encantados, cada um à parte (${ench.length})`);
    const tw = townWorld(tables, 1);
    const bad = ench.filter(i => { const it = itemFromKey(tw, i.id); return !it || itemKey(it) !== i.id || it.f1c !== i.price; });
    check(bad.length === 0, `chave encantada → item (efeitos, preço) → a mesma chave (${bad.map(i => i.id).join(" ")})`);
    const books = p.shelves[3].filter(i => i.spell !== undefined), pots = p.shelves[3].filter(i => kindOf(i) === "potion");
    check(books.length === 5 && books.every(i => i.count === 1 && i.id.includes("#")), `livros com a magia no id: ${books.map(i => i.id).join(",")}`);
    check(pots.length === 6 && pots.every(i => i.count >= 51 && i.count <= 100), "6 poções com 51..100 unidades (1 + rand(49) + 50)");
    check(shopStock(st, shops, 1, pool, tables) === p, "mesma chave e prateleira 0 com itens → o mesmo estoque");
    check(eq(shopStock(newCampaign(data, { mage: true, female: false }, 42), shops, 1, pool, tables), p), "mesma semente → mesmo estoque (o herói não entra)");
    st.stock["1"]!.shelves[0] = [];
    check(shopStock(st, shops, 1, pool, tables) !== p && st.stock["1"]!.shelves[0].length > 0, "prateleira 0 vazia → gera de novo na entrada (0x5228c1)");
    const z = newCampaign(data, { mage: true, female: false }, 3);
    setVar(z, 768, 60);
    z.shops["3"] = [0, 1, 2, 3].map(() => ({ min: 0, max: 0, count: 0, qty: 0, mask: 0 }));
    check(shopStock(z, shops, 3, pool, tables).shelves.every(x => x.length === 0), "configuração zerada = grade vazia");
    // livro: a chave com a magia volta igual (itemkey.ts: o efeito 0x2a e o preço da coluna 0x15 da magia, como 0x524e31)
    const bk = books.filter(i => { const it = itemFromKey(tw, i.id); return !it || itemKey(it) !== i.id || it.f1c !== i.price; });
    check(bk.length === 0, `livro: chave → item → a mesma chave e o preço (${bk.map(i => i.id).join(" ")})`);

    console.log("\n[5d. a sessão do herói na loja (exe/shopsession.ts: pacotes 0x22/0x32..0x36; campaign/townshop.ts)]");
    const s5 = newCampaign(data, { mage: false, female: false }, 42);
    const stock = shopStock(s5, shops, 1, pool, tables);
    const cfg = shopAssortment(s5, shops, 1);
    const shop = new TownShop(tables, 7, stock, cfg, ["3654", "3654", "33037"], 5000);
    check(shop.session !== null && shop.shelf(0).length === stock.shelves[0].length, `entrou (0x32): a vista da prateleira 1 = o estoque (${shop.shelf(0).length})`);
    const potIdx = shop.shelf(3).findIndex(c => items[c.key]?.kind === "potion");
    const pot = shop.shelf(3)[potIdx]!;
    shop.shelfToTable(3, pot.idx);
    shop.shelfToTable(3, pot.idx);
    const t1 = shop.table();
    check(t1.length === 1 && t1[0]!.count === 2 && !t1[0]!.mine && shop.shelf(3)[potIdx]!.count === pot.count - 2,
      `2 poções da prateleira 4 na mesa: um item com 2 (0x529c96 junta), a prateleira com ${pot.count} − 2`);
    const staff = shop.shelf(2).find(c => c.key.includes("#m"))!;
    shop.shelfToTable(2, staff.idx);
    check(shop.shelf(2).every(c => c.idx !== staff.idx), "o cajado encantado (único) sai da vista: esgotado (+0x42 = 0) não aparece");
    const cost = 2 * pot.price + staff.price;
    check(shop.totals().buy === cost, `soma da compra ${shop.totals().buy} = 2 × ${pot.price} + ${staff.price}`);
    shop.buy();
    check(shop.gold === 5000 - cost && shop.table().length === 0 && shop.bag().filter(k => k === pot.key).length === 2 && shop.bag().includes(staff.key),
      `compra (0x33): ouro ${shop.gold}, as poções e o cajado na mochila`);
    const own = shop.bagIndex("33037");
    shop.bagToTable(own);
    const sold = shop.table()[0]!;
    const expect = Math.trunc(sold.count * sold.price * 0.5 + 0.5);
    check(sold.mine && shop.totals().sell === expect, `a espada do herói na mesa: venda ⌊${sold.price} × 0,5 + 0,5⌋ = ${expect}`);
    const g0 = shop.gold;
    shop.sell();
    check(shop.gold === g0 + expect && !shop.bag().includes("33037") && shop.table().length === 0, `venda (0x34): +${expect} de ouro, a espada sai`);
    check(shop.stock("k").shelves.some(sh => sh.some(i => i.id === "33037")), "a espada vendida entra numa prateleira (Shop_SellToShopkeeper 0x521d4c)");
    shop.shelfToTable(3, pot.idx);
    const k3 = shop.bagIndex(staff.key);
    shop.bagToTable(k3);
    check(shop.stock("k").shelves[3]!.filter(i => i.id === pot.key).reduce((n, i) => n + i.count, 0) === pot.count - 2,
      "estoque salvo com a mesa aberta: a poção da loja na mesa conta na prateleira dela");
    shop.undo();
    check(shop.table().length === 0 && shop.bag().includes(staff.key) && shop.shelf(3)[potIdx]!.count === pot.count - 2,
      "devolver (0x35): o da loja à prateleira, o do herói à mochila");
    shop.leave();
    check(shop.session === null && shop.cs.f04 === 0, "sair (0x36): a sessão acaba, a loja sem clientes");
    const inv = inventoryOf(shop.bag());
    check(eq(bagOf(inv).sort(), shop.bag().sort()) && inv.find(e => e.id === "3654")?.count === 2 && inv.find(e => e.id === pot.key)?.count === 2, `inventário pela mochila: ${JSON.stringify(inv)}`);

    console.log("\n[5e. o herói da criação portada na loja (corpo pelo pacote 0x22), o save antigo e os encantados no herói]");
    const md = { templates: json<Record<string, unknown>>("data/unit-templates.json"), items, classes: json<unknown>("data/classes.json"), spells: tables.spells } as unknown as MissionData;
    if (!md.templates) console.log("  (sem data/unit-templates.json: pulado)");
    else {
      const heroOf = (mage: boolean, equipment: Record<string, string>, inventory: Array<{ id: string; count?: number }>): HeroState => ({
        name: "T", sex: "male", heroClass: mage ? "mage" : "fighter", face: 0, stats: { body: 40, mind: 25, agility: 36, spirit: 17 },
        weaponSkill: "blade", elementSkill: "fire", gold: 3000, inventory, equipment, spells: [], difficulty: "normal",
      } as HeroState);
      // um save de antes de 75b51c4: só ids comuns (e o livro "id#magia", que já existia), estoque "exe1" com os encantados juntos
      const old = heroOf(false, { weapon: "260", cuirass: "2067" }, [{ id: "3654", count: 2 }, { id: "33037" }, { id: "3585#10" }]);
      const s6 = newCampaign(data, { mage: false, female: false }, 42);
      const st6 = shopStock(s6, shops, 1, pool, tables);
      s6.stock["1"] = { key: st6.key.replace(/^exe2\|/, "exe1|"), shelves: [st6.shelves[0]!, st6.shelves[1]!, [{ id: "33037", base: 33037, name: "Wood Staff", price: 300, count: 20 }], st6.shelves[3]!] };
      const st6b = shopStock(s6, shops, 1, pool, tables);
      check(st6b.key === st6.key && st6b.shelves[2]!.filter(i => i.id.includes("#m")).length === 20, "estoque \"exe1\" do save antigo: gerado de novo (20 encantados à parte)");
      const sh6 = new TownShop(tables, 7, st6b, shopAssortment(s6, shops, 1), bagOf(old.inventory), old.gold, wd => createHeroRec(wd, old, md)?.rec ?? null);
      check(sh6.realHero && eq(sh6.body().map(b => b.key), ["260", "2067"]) && eq(inventoryOf(sh6.bag()), old.inventory),
        `save antigo na loja: o corpo ${sh6.body().map(b => b.key).join(",")} e a mochila iguais ao save`);
      const k33 = sh6.bagIndex("33037");
      sh6.equip(k33);
      check(sh6.body().every(b => b.key !== "33037") && sh6.bagIndex("33037") === k33, "guerreiro não veste o cajado (0x512573 o devolve à mochila na mesma posição)");
      sh6.unequip(0);
      check(eq(sh6.body().map(b => b.key), ["2067"]) && sh6.bag().at(-1) === "260", "tirar a arma (1 → 2): no fim da mochila");
      sh6.equip(sh6.bagIndex("260"));
      check(eq(sh6.body().map(b => b.key), ["260", "2067"]) && !sh6.bag().includes("260"), "vestir de novo (2 → 1)");
      sh6.leave();
      check(eq(inventoryOf(sh6.bag()), old.inventory), "sair: o inventário do save antigo inteiro");
      // o mago compra um cajado encantado e o veste pela loja; o de antes vai para a mochila
      const mage = heroOf(true, { weapon: "33037" }, [{ id: "3654" }]);
      const s7 = newCampaign(data, { mage: true, female: false }, 42);
      const st7 = shopStock(s7, shops, 1, pool, tables);
      const sh7 = new TownShop(tables, 7, st7, shopAssortment(s7, shops, 1), bagOf(mage.inventory), mage.gold, wd => createHeroRec(wd, mage, md)?.rec ?? null);
      const start = sh7.body()[0]?.key ?? "";
      const ench = sh7.shelf(2).find(c => c.key.startsWith("33037#m") && c.key !== start)!;
      sh7.shelfToTable(2, ench.idx);
      sh7.buy();
      sh7.equip(sh7.bagIndex(ench.key));
      // o mago HOMEM começa com o "Uncommon Wood Staff {castSpell=…}" 0x812d (Hero_InitSkills 0x514f59/0x5fe468; o 33037 é o da maga)
      check(sh7.body()[0]?.key === ench.key && sh7.bag().includes(start) && start.startsWith("33069#m41."),
        `mago veste o cajado comprado ${ench.key}; o inicial (${start}) na mochila`);
      const ws = heroSpells({ ...mage, equipment: { weapon: ench.key } } as HeroState, md).weaponSpell;
      const [, v] = enchantOf(ench.key)!.effects.find(e => e[0] === 0x29)!;
      check(ws !== null && Number(ws.id) === (v & 0xffff) && ws.power === v >>> 16, `a magia da arma encantada: ${ws?.id} poder ${ws?.power} (castSpell ${v & 0xffff}:${v >>> 16})`);
      // encantado com vida máxima (tipo 7 "healthmax" = 25): a ficha (heroStats) e o herói da criação portada (a carga pela vtable+0x40)
      const plain = heroOf(false, { weapon: "260" }, []), hp25 = heroOf(false, { weapon: "260#m7.25.0$999" }, []);
      const tw = townWorld(tables, 1);
      const r0 = createHeroRec(tw, plain, md)!, r1 = createHeroRec(tw, hp25, md)!;
      check(heroStats(hp25, md).health === heroStats(plain, md).health + 25, `heroStats: +25 de vida do encantado (${heroStats(plain, md).health} → ${heroStats(hp25, md).health})`);
      check(r1.stats.health === r0.stats.health + 25 && r1.rec.f74 !== null && r1.rec.f74.magic.length === 1, `createHeroRec: o encantado vestido com a carga (${r0.stats.health} → ${r1.stats.health})`);
    }
  }
}

console.log("\n[6. derrota, save e migração]");
{
  const st = newCampaign(data, { mage: false, female: false }, 5);
  talkTo(st, data, innPatrons(st, data, 1)[2]); leaveTown(st, 1);
  const before = JSON.stringify(st);
  const f = onMissionResult(st, data, { id: 10, outcome: "fail" });
  check(!f.completed && JSON.stringify(st) === before && f.next?.[1] === 10, "derrota não muda a campanha (próximo local = a mesma missão)");
  const rt = sanitizeCampaign(JSON.parse(JSON.stringify(st)));
  check(eq(rt, st), "estado sobrevive a JSON (save/load)");
  check(sanitizeCampaign({ vars: 3 }) === undefined && sanitizeCampaign(null) === undefined, "estado corrompido é rejeitado");
  // migração do modelo antigo
  const p: ProgressLike = { town: "plagat", completedMissions: [10], availableMissions: [20], flags: { accepted_10: 1 } };
  const c = ensureCampaign(p, { heroClass: "fighter", sex: "male" }, data, 9);
  check(stageOf(c) === 20 && eq(c.locations, [["M", 20]]) && eq(c.log, [10]) && getVar(c, 769) === 1 && c.pending.length === 0, "save antigo (10 concluída) → estágio 20, só a 20 na lista");
  check(eq(p.availableMissions, [20]) && p.flags.accepted_10 === undefined, "campos antigos sincronizados; flags accepted_* removidas");
  const fresh: ProgressLike = { town: "plagat", completedMissions: [], availableMissions: [10], flags: {} };
  const c2 = ensureCampaign(fresh, { heroClass: "mage", sex: "female" }, data, 9);
  check(eq(c2.locations, [["T", 1]]) && getVar(c2, 776) === 1 && getVar(c2, 781) === 1, "jogo novo: só Plagat; maga grava vars[776]/[781]");
  const old2: ProgressLike = { town: "plagat", completedMissions: [10, 20], availableMissions: [], flags: {} };
  const c3 = ensureCampaign(old2, { heroClass: "fighter", sex: "male" }, data, 9);
  check(stageOf(c3) === 30 && availableTowns(c3)[0] === 2 && old2.town === "kaarg", "save antigo com 10 e 20 → Kaarg, estágio 30");
  // fila de resultados (a missão grava, a cidade aplica)
  const q: ProgressLike = { town: "plagat", completedMissions: [], availableMissions: [], flags: {} };
  const c4 = ensureCampaign(q, { heroClass: "fighter", sex: "male" }, data, 9);
  talkTo(c4, data, innPatrons(c4, data, 1)[2]); leaveTown(c4, 1);
  queueResult(q, { id: 10, outcome: "complete" }); queueResult(q, { id: 10, outcome: "complete", scenarioVars: [[1, 2]] });
  check(c4.queue.length === 1 && eq(c4.queue[0].scenarioVars, [[1, 2]]), "fila sem duplicatas; scenarioVars do resultado prevalecem");
  const outs = applyQueue(q, data);
  check(outs.length === 1 && outs[0].completed && eq(q.completedMissions, [10]) && eq(q.availableMissions, [20]), "applyQueue aplica e sincroniza");
}

// 7. hall da fama (exe 0x4a8d28/0x4a8c5e; campaign/hall.ts)
{
  console.log("\n[7. hall da fama]");
  check(fameScore(7320, 2, 0) === 0 && fameScore(1_000_000, 2000, 0) === 4000 && fameScore(7320, 0, 100) === 0, "tempo 0: trunc(XP/500000×abates); sem abates: 0");
  check(fameScore(1_000_000, 1200, 30000) === 4000 && fameScore(7320, 2, 61) === 24, "trunc(XP/(tempo×10)×abates)");
  check(hallXp({ skillExp: { blade: 1000, axe: 20.5, fire: 0 }, exp: 5 } as never) === 1020.5 && hallXp({ exp: 7 } as never) === 7, "XP = soma da experiência por habilidade (senão a do herói)");
  const base = DEFAULT_FAME.map(([name, score]) => ({ name, score }));
  const r1 = insertFame(base, { name: "Eu", score: 56966 });
  check(r1.rank === 2 && r1.list[2].name === "Eu" && r1.list[3].name === "Gella" && r1.list.length === 10 && r1.list[9].name === "Monk", "empate: o novo sobe; Nick (último) sai");
  const r2 = insertFame(base, { name: "Eu", score: 0 });
  check(r2.rank === 9 && r2.list[9].name === "Eu" && r2.list.length === 10, "0 pontos entra antes do 'Nick 0' (empate sobe)");
  const r3 = insertFame(base, { name: "Eu", score: -5 });
  check(r3.rank === -1 && r3.list.length === 10 && r3.list.every(e => e.name !== "Eu"), "pontos abaixo de todos: fora da lista");
  const camp = { log: [10, 20, 30] } as unknown as CampaignState;
  check(hallStatsOf(camp).estimated && hallStatsOf(camp).kills === 60, "sem estatísticas gravadas: estimativa por missão");
  recordHallStats(camp, 125_000, 7); recordHallStats(camp, 61_000, 3);
  check(eq(camp.hall, { seconds: 186, kills: 10 }) && !hallStatsOf(camp).estimated, "recordHallStats acumula segundos (ticks/16) e abates");
  const sv = sanitizeCampaign(JSON.parse(JSON.stringify({ ...newCampaign(data, { mage: false, female: false }, 9), hall: { seconds: 186.7, kills: 10 } })));
  check(eq(sv?.hall, { seconds: 186, kills: 10 }), "campaign.hall sobrevive ao save/load");
  // ligação MissionScene.leave → recordHallStats(camp, world.tick × TICK_MS, abates): 1200 ticks de 50 ms = 60 s; vitórias acumulam; pausa não conta (ticks não andam)
  const run2 = { log: [10, 20] } as unknown as CampaignState;
  recordHallStats(run2, 1200 * 50, 12); recordHallStats(run2, 2400 * 50, 30);
  check(eq(run2.hall, { seconds: 180, kills: 42 }), "ticks de simulação (20/s) viram segundos; abates das missões somam");
  const st2 = hallStatsOf(run2), pts = fameScore(7320 + 4000, st2.kills, st2.seconds);
  check(!st2.estimated && pts === Math.trunc(11320 / (180 * 10) * 42), "hallStatsOf(camp) alimenta a pontuação do hall (sem estimativa)");
  const ins = insertFame(base, { name: "Eu", score: pts });
  check(pts === 264 && ins.list.length === 10 && ins.rank === 9, "pontuação gravada (264) entra na lista de 10 antes do Nick");
  const sv2 = sanitizeCampaign(JSON.parse(JSON.stringify({ ...newCampaign(data, { mage: false, female: false }, 9), hall: run2.hall })));
  check(eq(sv2?.hall, { seconds: 180, kills: 42 }), "hall acumulado persiste no save da campanha");
}

console.log("\n[8. regiões clicáveis das cidades = teste de clique do exe (notes/magic-original.md, frente MAGIA-RE)]");
{
  // exe 0x4cd8b7: valor da máscara → bit; cliques Plagat 0x4cace7 (bit 4 = escola SEM ação), Kaarg 0x4d2fa3, acampamento 0x4d06cc
  type Region = { name: string; mask: number; speech?: string };
  const regions = (dir: string) => Object.values(json<{ regions: Record<string, Region> }>(`assets/ui/town/${dir}town.json`).regions);
  const by = (dir: string, mask: number) => regions(dir).find(r => r.mask === mask);
  const pl = by("", 192);
  check(pl?.name === "trainer" && !pl.speech, `Plagat 192 = escola ("School of Magic and Martial Arts"): só etiqueta e realce, o clique não faz nada`);
  check(by("kaarg/", 192)?.speech === "kaargwoman" && by("kaarg/", 96)?.speech === "kaargwoman", "Kaarg 192 e 96 = moça (kaargwoman%d), não escola");
  check(by("kaarg/", 32)?.speech === "kaargman" && by("kaarg/", 64)?.speech === "kaargguard", "Kaarg 32 = kaargman, 64 = kaargguard");
  check(by("druids/", 96)?.speech === "druidinnkeeper" && !regions("druids/").some(r => r.name === "trainer"), "acampamento: 96 = druidinnkeeper, sem escola");
  // nenhuma regra de campanha de treino/escola (o Scenario.dll não tem; o exe não tem tela de treino)
  check(!/school|train/i.test(JSON.stringify(Object.keys(data))), "campaign.json sem bloco de escola/treino");
}

console.log("\n[9. Igles/Dina levam o registro de uma missão à outra (exe 0x4ebd5f: o modelo 0x21..0x3f fica no jogador)]");
{
  const d30 = await loadData(30);
  const fresh = (carry?: Record<string, CompanionCarry>) => {
    const r = startRun(d30, undefined, undefined, { companions: [10002, 10003], carry });
    return { r, igles: r.b.host.units.get(10002)!, dina: r.b.host.units.get(10003)! };
  };
  const a = fresh();
  check(!!a.igles && !!a.dina && a.igles.exeBase && a.dina.exeBase, "Igles e Dina nascem pela criação portada");
  // a missão dá experiência (a subida de nível do 0x5128cb mexe em +0x23c, +0x130, +0x116 e nos abates +0x1a8)
  const grow = (u: Unit) => { u.rec.f23c[1] += 40000; u.rec.f130 += 400000; u.rec.skBase[1] += 12; u.rec.kills = [(3 << 16) | 207]; };
  grow(a.igles); grow(a.dina);
  const carry = companionCarries(a.r.b);
  check(eq(Object.keys(carry).sort(), ["22", "23"]), "a vitória guarda os dois pelo npc (22 Igles, 23 Dina)");
  check(eq(sanitizeCampaign({ ...newCampaign(data, { mage: false, female: false }, 7), companions: carry })?.companions, carry), "o registro deles passa pelo saneamento do save");
  const b = fresh(carry), c = fresh();
  for (const [n, u0, u1, u2] of [["Igles", a.igles, b.igles, c.igles], ["Dina", a.dina, b.dina, c.dina]] as const) {
    check(eq([...u1.rec.f23c], [...u0.rec.f23c]) && u1.rec.f130 === u0.rec.f130 && eq([...u1.rec.skBase], [...u0.rec.skBase]) && eq(u1.rec.kills, u0.rec.kills),
      `${n}: experiência +0x23c/+0x130, habilidades-base e abates voltam na missão seguinte`);
    check(u1.maxHp > u2.maxHp && u1.hp === u1.maxHp && u1.rec.f94 === u1.rec.f96, `${n}: o nível sobe a vida máx. (${u2.maxHp} → ${u1.maxHp}) e entra com vida cheia`);
  }
  check(b.dina.maxMana > c.dina.maxMana && b.dina.mana === b.dina.maxMana, `Dina: mana máx. pelo nível (${c.dina.maxMana} → ${b.dina.maxMana}) e cheia`);
  // o 0x4ebd5f guarda a unidade inteira: o corpo (+0x74/+0x78/slots) e a mochila (+0x7c) vão junto
  const wd = a.r.b.world.exeWorld;
  const ib = unitBody(a.igles.rec), db = unitBody(a.dina.rec);
  check(ib.length > 1 && db.length > 0, `Igles e Dina nascem vestidos (${ib.length}, ${db.length} peças)`);
  if (a.igles.rec.f7c === null) a.igles.rec.f7c = packNew(wd);
  packAddItem(wd, a.igles.rec.f7c, itemFromKey(wd, db[0]!.key)); packAddItem(wd, a.igles.rec.f7c, itemFromKey(wd, db[0]!.key));
  const ci = companionCarries(a.r.b)["22"]!;
  check(ci.pack!.some(e => e.id === db[0]!.key), "a mochila de Igles entra no registro");
  const lessBody = { ...ci, body: ci.body!.slice(0, -1) };
  const e = fresh({ "22": lessBody });
  check(eq(unitBody(e.igles.rec), lessBody.body) && !eq(unitBody(e.igles.rec), unitBody(c.igles.rec)),
    `Igles volta com o corpo que levou (${lessBody.body.length} peças), não o do modelo (${unitBody(c.igles.rec).length})`);
  check(eq(packEntries(e.r.b.world.exeWorld, e.igles.rec.f7c), ci.pack) && e.igles.hp === e.igles.maxHp, `e com a mochila que levou (${JSON.stringify(ci.pack)} → ${JSON.stringify(packEntries(e.r.b.world.exeWorld, e.igles.rec.f7c))})`);
}

console.log("\n[10. o grupo no começo da missão: cada um no próprio grupo em Stand ground, parado (0x4f312a/0x4f36c0; medido no original)]");
{
  // original, m30 de um save de Kaarg (herói, Igles e a arqueira contratada): os três em grupos de 1 com o comando 3; o herói anda 5
  // células e os outros dois ficam onde nasceram nos 10 s seguintes
  const d30 = await loadData(30);
  const r = startRun(d30, undefined, undefined, { companions: [10002] });
  const w = r.b.world, h = r.b.hero, ig = r.b.host.units.get(10002)!;
  const arch = spawnFromTemplate(r.b, d30, 10010, { exe: true })!;
  partyStandGround(w, [arch]);
  runSteps(r, 2);
  check([h, ig, arch].every(u => u.rec.type.members.count === 1) && new Set([h, ig, arch].map(u => u.rec.type)).size === 3,
    "herói, Igles e o mercenário em grupos de 1, cada um o seu");
  check(ig.rec.type.stats.f20 === 3 && arch.rec.type.stats.f20 === 3, `Igles e o mercenário com o comando 3 (Stand ground): ${ig.rec.type.stats.f20}, ${arch.rec.type.stats.f20}`);
  const at = (u: Unit) => [u.cx, u.cy].join(",");
  const ig0 = at(ig), ar0 = at(arch), h0 = at(h);
  w.command(h, { type: "move", x: h.cx + 5, y: h.cy });
  runSteps(r, 16 * 10);
  check(at(h) !== h0 && at(ig) === ig0 && at(arch) === ar0, `o herói anda (${h0} → ${at(h)}) e Igles (${ig0}) e o mercenário (${ar0}) ficam parados`);
}

console.log(`\n${passes} ok, ${failures} falha(s)`);
if (failures) proc.exitCode = 1;
