/**
 * Pilotos de missão do teste de ponta a ponta da campanha. `pilotMission` monta a missão como a MissionScene (loader.ts startRun) com o grupo
 * que o motor de campanha manda (partyForMission: Igles/Dina = unidades 10002/10003, mercenários pelo template do estágio) e as variáveis
 * de cenário da campanha semeadas, e vence:
 *   - "real": as missões com plano em realpilot.ts (o grupo só recebe ordens: andar, atacar, pegar, beber poção; o script decide a vitória);
 *   - "forçado": as outras e as reais que não venceram (`realFail` diz por quê): roda o script 3 s com o grupo imortal e, sem falha, declara a
 *     vitória; as variáveis que o script gravaria
 *     (missions[id].scenarioVarsSet, ex.: 780 na 50, 779 na 110 conforme o final pedido) entram no resultado como o MissionScene.leave() faria.
 * Vitória/derrota também podem ser pedidas: `fail` mata o herói (falha causa 2 do motor).
 */
import type { HeroState } from "../../core/state";
import { companionCarries, spawnFromTemplate } from "../../mission/setup";
import { partyStandGround } from "../../sim/behaviors";
import type { Unit } from "../../sim/world";
import { partyForMission } from "../engine";
import type { CampaignState, CompanionCarry } from "../types";
import { loadData, run, startRun, type Run } from "../../sim/test/loader";
import { campaignData, makeImmortal, sceneVars, settle } from "../../sim/test/pilot";
import { fxAuditor, type FxAudit } from "./fxaudit";
import { PLANS, partyOf, runPlan } from "./realpilot";
import { HeroInventory } from "../../mission/inventory";
import { packEntries, unitBody } from "../../sim/itemkey";

import { TICKS_PER_SEC } from "../../sim/types";
export interface PilotGame { state: { hero?: HeroState; progress: { campaign?: CampaignState } } }
export interface PilotOpts {
  /** final da 110: 0 = cavaleiros (knights), 1 = druidas */ ending?: 0 | 1; fail?: boolean;
  /** quais missões tentam a vitória real (padrão: todas com plano) */ real?: (id: number) => boolean;
}
export interface PilotResult {
  id: number; outcome: "complete" | "fail"; mode: "real" | "forçado"; vars: Record<string, number>;
  gold: number; exp: number; kills: number; ticks: number; cause: number;
  /** experiência por habilidade do herói ao fim (MissionScene.leave grava `heroInfo.skillExp`) */
  skillExp?: Record<string, number>;
  /** a mochila e o corpo do herói ao fim (MissionScene.leave → syncItems: lidos do registro, sem os itens de missão) */
  items?: { inventory: HeroState["inventory"]; equipment: HeroState["equipment"] };
  /** vitória real: o registro de Igles/Dina para a missão seguinte (MissionScene.leave → `CampaignState.companions`) */
  companions?: Record<string, CompanionCarry>;
  /** a missão tem piloto real (realpilot.ts) e ele não venceu: o motivo (a missão seguiu no modo forçado) */
  realFail?: string;
  /** quem o motor mandou e quem realmente apareceu no mundo da missão */
  party: { companions: number[]; mercs: number; companionUnits: number[]; mercUnits: number };
  /** a execução da missão (mundo, host, desfecho) para inspeção */
  run: Run;
  /** auditoria do desenho nos pilotos reais (campaign/test/fxaudit.ts): sprite de cada projétil, auras sobre a névoa */
  fx: FxAudit;
}

/** Recompensa sintética dos pilotos forçados (nenhum script dá XP/ouro ao vencer): só para provar que ouro/XP persistem entre missões. */
export const syntheticReward = (id: number): { gold: number; exp: number } => ({ gold: id, exp: 100 + id });

const SKRAKAN = { x: 62, y: 36 };

/** Piloto real da 10: anda até Skrakan (a ordem é reemitida quando o herói para; o motor revida sozinho). Sem estado próprio: serve para restaurar de um snapshot. */
export function walkToSkrakan(r: Run): () => boolean | void {
  const h = r.b.hero, w = r.b.world;
  return () => { if (!h.alive) return true; if (h.order.type !== "move") w.command(h, { type: "move", x: SKRAKAN.x, y: SKRAKAN.y }); };
}

/** Monta a missão `id` com o grupo da campanha. */
export async function buildMissionRun(game: PilotGame, id: number): Promise<{ r: Run; party: PilotResult["party"]; seed: Record<number, number> }> {
  const camp = game.state.progress.campaign!;
  const data = await loadData(id);
  const hero = JSON.parse(JSON.stringify(game.state.hero)) as HeroState;
  const seed: Record<number, number> = {};
  for (const [k, v] of Object.entries(camp.vars)) if (Number(k) < 752) seed[Number(k)] = v;   // MissionScene: variáveis de cenário da campanha
  const party = partyForMission(camp, campaignData);
  const r = startRun(data, hero, seed, { companions: party.companions.map(c => c.unit), carry: camp.companions });
  const mercs: Unit[] = [];
  // como a MissionScene (Server_InnNpcTemplate 0x4f36c0: a criação pelo modelo e +0x14c = o id do NPC)
  for (const m of party.mercs) { const u = spawnFromTemplate(r.b, data, m.template, { exe: true }); if (u?.exeBase) u.rec.f14c = m.merc & 0xffff; if (u) mercs.push(u); }
  // cada mercenário no próprio grupo em Stand ground (Server_InnNpcTemplate 0x4f36c0), como a cena
  partyStandGround(r.b.world, mercs);
  r.party = [...(r.party ?? [r.b.hero]), ...mercs];
  return {
    r, seed,
    party: {
      companions: party.companions.map(c => c.npc), mercs: party.mercs.length,
      companionUnits: party.companions.map(c => c.unit).filter(u => r.b.host.units.has(u)), mercUnits: mercs.length,
    },
  };
}

const killsOf = (r: Run): number => r.b.world.units.filter(u => u.player !== r.b.hero.player && !u.alive && r.b.world.hostile(r.b.hero.player, u.player)).length;

/**
 * Resultados já jogados, pela entrada (missão, opções, herói e campanha): a simulação é determinística, então a mesma entrada dá a mesma
 * missão; a partida que recarrega o save (E2E-B) e a do outro final só reaproveitam quando o estado recarregado é idêntico (qualquer
 * diferença muda a chave e a missão roda de novo, e a assinatura final das partidas acusa).
 */
const played = new Map<string, PilotResult>();

export async function pilotMission(game: PilotGame, id: number, o: PilotOpts = {}): Promise<PilotResult> {
  const realOn = !!PLANS[id] && !o.fail && (o.real?.(id) ?? true);
  // o final só entra nas variáveis da 110
  const key = JSON.stringify([id, id === 110 ? o.ending ?? 1 : 1, !!o.fail, realOn, game.state.hero, game.state.progress.campaign]);
  const hit = played.get(key);
  if (hit) return copyOf(hit);
  const res = await pilotMissionOnce(game, id, o, realOn);
  played.set(key, copyOf(res));
  return res;
}
/** cópia dos campos que o estado do jogo absorve (o jogo não pode mexer no resultado guardado) */
const copyOf = (r: PilotResult): PilotResult =>
  ({ ...r, vars: { ...r.vars }, skillExp: r.skillExp && { ...r.skillExp }, items: r.items && JSON.parse(JSON.stringify(r.items)) as PilotResult["items"],
    companions: r.companions && JSON.parse(JSON.stringify(r.companions)) as PilotResult["companions"] });

async function pilotMissionOnce(game: PilotGame, id: number, o: PilotOpts, realOn: boolean): Promise<PilotResult> {
  const plan = PLANS[id];
  let realFail: string | undefined;
  if (plan && realOn) {
    // vitória real: o piloto só dá ordens (realpilot.ts); o combate é o do sim e o script decide
    const { r, party, seed } = await buildMissionRun(game, id);
    const fx = fxAuditor(r.b.world, r.data);
    const trace = TRACE === id ? tracer(r) : undefined;
    const pr = runPlan(r, plan, undefined, t => { fx.tick(t); trace?.(t); });
    if (trace) console.log(`  [traço ${id}] ${JSON.stringify(pr)}`);
    if (pr.ok) return result(game, id, r, party, seed, "real", fx.audit, o, { gold: 0, exp: 0 });
    realFail = pr.why;
  }
  const res = await forcedMission(game, id, o);
  res.realFail = realFail;
  return res;
}

/** E2E_TRACE=<missão>: o grupo e os inimigos perto a cada 5 s e a cada morte (depuração dos planos). */
const TRACE = Number((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.E2E_TRACE ?? 0);
/** E2E_WATCH=<id,id>: unidades de script mostradas no traço */
const WATCH = ((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.E2E_WATCH ?? "").split(",").filter(Boolean).map(Number);
function tracer(r: Run): (t: number) => void {
  const w = r.b.world, dead = new Set<Unit>();
  const show = (u: Unit) => `${u.id}:${(u as { name?: string }).name ?? ""}${u.hp}/${u.maxHp}@${u.cx},${u.cy}`;
  return t => {
    const party = partyOf(r);
    const died = w.units.filter(u => !u.alive && !dead.has(u) && (u.player === r.b.hero.player || party.some(p => d2(p, u) < 8)));
    died.forEach(u => dead.add(u));
    if (t % 100 && !died.length) return;
    const foes = w.units.filter(e => e.alive && !e.phased && w.hostile(r.b.hero.player, e.player) && party.some(p => d2(p, e) < 9));
    const watch = WATCH.map(id => r.b.host.units.get(id)).filter((u): u is Unit => !!u).map(u => `${show(u)}${u.phased ? "(fase)" : ""} ai ${JSON.stringify(u.ai)?.slice(0, 60)} ordem ${JSON.stringify(u.order).slice(0, 50)}`);
    console.log(`  [${t}]${watch.length ? " vigiados " + watch.join(" ") + " |" : ""} grupo ${party.map(show).join(" ")} | perto ${foes.map(show).join(" ")}${died.length ? " | morreu " + died.map(show).join(" ") : ""} | herói ${JSON.stringify(r.b.hero.order)} sacos ${w.loot.filter(l => Math.hypot(l.x - r.b.hero.x, l.y - r.b.hero.y) < 6).map(l => `${l.x},${l.y}`).join(" ")}`);
  };
}
const d2 = (a: Unit, b: Unit): number => Math.hypot(a.x - b.x, a.y - b.y);

/** O resultado como a MissionScene.leave() o grava: ouro = o +0x3c do jogador (world.money) menos o da entrada, XP e skillExp do herói. */
function result(game: PilotGame, id: number, r: Run, party: PilotResult["party"], seed: Record<number, number>, mode: PilotResult["mode"], fx: FxAudit, o: PilotOpts,
  extra: { gold: number; exp: number }): PilotResult {
  const h = r.b.hero, w = r.b.world;
  const gold0 = game.state.hero?.gold ?? 0;
  const ok = !!r.outcome?.ok;
  const vars = ok ? sceneVars(r, seed) : {};
  if (ok && mode === "forçado") {
    // variáveis de cenário que o script da missão grava (campaign.json missions[id].scenarioVarsSet); a 110 escolhe o final
    const sets = campaignData.missions[String(id)]?.scenarioVarsSet ?? [];
    for (const s of sets) {
      if (String(s.var) in vars) continue;
      const same = sets.filter(x => x.var === s.var);
      if (same.length > 1 && s.value !== (o.ending ?? 1)) continue;
      vars[String(s.var)] = s.value;
    }
  }
  return {
    id, outcome: ok ? "complete" : "fail", mode, vars, gold: ok ? (w.money[h.player] ?? gold0) - gold0 + extra.gold : 0, exp: ok ? h.exp + extra.exp : 0,
    kills: killsOf(r), ticks: r.ticks, cause: r.outcome && !r.outcome.ok ? r.outcome.cause : 0, party, run: r, fx,
    skillExp: ok && h.heroInfo ? { ...h.heroInfo.skillExp } : undefined,
    items: ok && mode === "real" ? itemsOf(game, r) : undefined,
    companions: ok && mode === "real" ? companionCarries(r.b) : undefined,
  };
}

/** A mochila e o corpo do herói lidos do registro (HeroInventory.pull, como a cena com o herói do exe) sem os itens de missão. */
function itemsOf(game: PilotGame, r: Run): PilotResult["items"] {
  const h = r.b.hero, w = r.b.world;
  if (!h.exeBase || !h.rec?.f7c) return undefined;
  const hero = JSON.parse(JSON.stringify(game.state.hero)) as HeroState;
  const inv = new HeroInventory(hero, r.data);
  inv.exe = { move: () => undefined, pack: () => packEntries(w.exeWorld, h.rec.f7c), body: () => unitBody(h.rec) };
  inv.pull();
  return { inventory: hero.inventory.filter(e => !inv.isQuest(e.id)), equipment: hero.equipment };
}

/** Sem piloto real (ou ele não venceu): o script roda 3 s com o grupo imortal e a vitória é declarada; `fail` mata o herói. */
async function forcedMission(game: PilotGame, id: number, o: PilotOpts): Promise<PilotResult> {
  const { r, party, seed } = await buildMissionRun(game, id);
  const h = r.b.hero, w = r.b.world;
  const fx = fxAuditor(w, r.data);
  if (o.fail) {                                           // derrota: o herói morre (falha causa 2)
    settle(r, 20);
    w.kill(h);
    run(r, 80);
    return result(game, id, r, party, seed, "forçado", fx.audit, o, { gold: 0, exp: 0 });
  }
  // grupo do jogador praticamente imortal: o fluxo de sorteios (rand() do exe) decide se um Blizzard da IA acerta o herói na 110, e um
  // golpe só (> HP do mago) mata antes do `keep` restaurar a vida; o piloto forçado não testa combate. `makeImmortal` (pilot.ts): a vida
  // do registro é short (1e6 virava 32767) e o recálculo dos atributos (0x51366b: o herói, e os companheiros criados pelo exe) refazia
  // a vida máxima — o `keep` do `settle` a repõe a cada tique
  for (const u of w.units) if (u.player === h.player && u.alive) makeImmortal(u);
  settle(r, 60);                                          // o script roda 3 s com o grupo vivo; sem falha, a vitória é declarada
  if (!r.outcome) r.outcome = { ok: true, cause: 0 };
  return result(game, id, r, party, seed, "forçado", fx.audit, o, syntheticReward(id));
}
