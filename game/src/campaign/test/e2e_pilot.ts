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
import { spawnFromTemplate } from "../../mission/setup";
import { attachFollowers } from "../../sim/behaviors";
import type { Unit } from "../../sim/world";
import { partyForMission } from "../engine";
import type { CampaignState } from "../types";
import { loadData, run, startRun, type Run } from "../../sim/test/loader";
import { campaignData, makeImmortal, sceneVars, settle } from "../../sim/test/pilot";
import { fxAuditor, type FxAudit } from "./fxaudit";
import { PLANS, runPlan } from "./realpilot";

import { TICKS_PER_SEC } from "../../sim/types";
export interface PilotGame { state: { hero?: HeroState; progress: { campaign?: CampaignState } } }
export interface PilotOpts { /** final da 110: 0 = cavaleiros (knights), 1 = druidas */ ending?: 0 | 1; fail?: boolean }
export interface PilotResult {
  id: number; outcome: "complete" | "fail"; mode: "real" | "forçado"; vars: Record<string, number>;
  gold: number; exp: number; kills: number; ticks: number; cause: number;
  /** experiência por habilidade do herói ao fim (MissionScene.leave grava `heroInfo.skillExp`) */
  skillExp?: Record<string, number>;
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
  const r = startRun(data, hero, seed, { companions: party.companions.map(c => c.unit) });
  const mercs: Unit[] = [];
  // como a MissionScene (Server_InnNpcTemplate 0x4f36c0: a criação pelo modelo e +0x14c = o id do NPC)
  for (const m of party.mercs) { const u = spawnFromTemplate(r.b, data, m.template, { exe: true }); if (u?.exeBase) u.rec.f14c = m.merc & 0xffff; if (u) mercs.push(u); }
  if (mercs.length) attachFollowers(r.b.world, r.b.hero, mercs);
  return {
    r, seed,
    party: {
      companions: party.companions.map(c => c.npc), mercs: party.mercs.length,
      companionUnits: party.companions.map(c => c.unit).filter(u => r.b.host.units.has(u)), mercUnits: mercs.length,
    },
  };
}

const killsOf = (r: Run): number => r.b.world.units.filter(u => u.player !== r.b.hero.player && !u.alive && r.b.world.hostile(r.b.hero.player, u.player)).length;

export async function pilotMission(game: PilotGame, id: number, o: PilotOpts = {}): Promise<PilotResult> {
  const plan = PLANS[id];
  let realFail: string | undefined;
  if (plan && !o.fail) {
    // vitória real: o piloto só dá ordens (realpilot.ts); o combate é o do sim e o script decide
    const { r, party, seed } = await buildMissionRun(game, id);
    const fx = fxAuditor(r.b.world, r.data);
    const pr = runPlan(r, plan, undefined, t => fx.tick(t));
    if (pr.ok) return result(game, id, r, party, seed, "real", fx.audit, o, { gold: 0, exp: 0 });
    realFail = pr.why;
  }
  const res = await forcedMission(game, id, o);
  res.realFail = realFail;
  return res;
}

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
  };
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
