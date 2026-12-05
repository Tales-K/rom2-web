/**
 * F6: o motor de campanha (campaign/engine.ts) contra o Scenario.dll do original rodando no Unicorn (tools/re/oracle/campaign_dll.py,
 * refs/oracle/campaign/<herói>_<final>.json). Cada traço é uma campanha inteira do jogador diligente feita pelas exportações do DLL —
 * NewGame, EnterLocation, EnterInn, TalkTo, SetVar (o que o script da missão grava) e LeaveLocation (vitória) — com o estado do DLL
 * depois de cada passo. Aqui os mesmos passos vão ao motor e, passo a passo, tudo tem de ser igual:
 *   - vars[1024] (estágio, missões feitas, mercenários, variáveis de conversa, vars do script);
 *   - a lista de locais disponíveis NA ORDEM do DLL (o 1.º local é o destino sem cidade, exe 0x486d45) e o local atual;
 *   - as 4 × 4 prateleiras das lojas {min, max, count, qty, mask} (ScenarioGetShopAssortment, o que o exe gera);
 *   - os frequentadores da taverna (códigos de ScenarioEnterInn, na ordem) e o vídeo devolvido pelo LeaveLocation.
 * E o grupo: o exe põe no grupo do herói, ao entrar na cidade, os frequentadores com npc 0x15..0x1e (Server_InnNpcCreate 0x4f312a,
 * chamado de 0x48b885 com a lista do EnterInn) e, ao voltar de uma vitória, o npc de vars[773] (0x4852d8 → 0x493de0).
 * Rodar em game/:  npx tsx src/campaign/test/dll_oracle.ts   (parte do test:campaign)
 */
import { decodeInnCode, enterLocation, innPatrons, isPartyNpc, joinFromInn, leaveTown, newCampaign, onMissionResult, setVar, talkTo, toggleHire } from "../engine";
import type { CampaignData, CampaignState, Loc } from "../types";
import { json, proc } from "../../sim/test/loader";
import { check, summary } from "../../sim/test/pilot";

const { readdirSync, existsSync, readFileSync } = proc.getBuiltinModule("node:fs") as {
  readdirSync(p: string): string[]; existsSync(p: string): boolean; readFileSync(p: string, enc: "utf8"): string;
};
const { join, dirname } = proc.getBuiltinModule("node:path") as { join(...p: string[]): string; dirname(p: string): string };
const { fileURLToPath } = proc.getBuiltinModule("node:url") as { fileURLToPath(u: string): string };
const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "refs", "oracle", "campaign");
const D = json<CampaignData>("data/campaign.json")!;

interface Step {
  op: "newgame" | "inn" | "talk" | "leave" | "enter" | "setvar" | "win";
  mage?: number; female?: number; town?: number; code?: number; kind?: "T" | "M"; id?: number; var?: number; value?: number;
  patrons?: number[]; video?: number;
  vars: Record<string, number>; locs: Array<[number, number]>; cur: [number, number] | null; shops: Record<string, number[][]>;
}
interface Trace { variant: string; mage: number; female: number; ending: number; seed: number | null; steps: Step[] }

const locOf = (l: Loc): [number, number] => [l[0] === "M" ? 1 : 2, l[1]];
const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function shopsOf(st: CampaignState): Record<string, number[][]> {
  const out: Record<string, number[][]> = {};
  for (let t = 0; t < 4; t++) {
    const sh = st.shops[String(t)];
    out[String(t)] = [0, 1, 2, 3].map(i => { const s = sh?.[i]; return s ? [s.min, s.max ?? 0, s.count, s.qty, s.mask >>> 0] : [0, 0, 0, 0, 0]; });
  }
  return out;
}

function varDiff(dll: Record<string, number>, ours: Record<string, number>): string[] {
  const keys = new Set([...Object.keys(dll), ...Object.keys(ours)]);
  const out: string[] = [];
  for (const k of [...keys].sort((a, b) => Number(a) - Number(b))) if ((dll[k] ?? 0) !== (ours[k] ?? 0)) out.push(`v${k}=${ours[k] ?? 0}≠${dll[k] ?? 0}`);
  return out;
}

/** O grupo pelo exe: frequentadores npc 0x15..0x1e entram ao entrar na cidade; vars[773] ao voltar de uma vitória. */
const PARTY_NPC = isPartyNpc;

function replay(tr: Trace): { steps: number; bad: Map<string, string[]> } {
  const bad = new Map<string, string[]>();
  const note = (cat: string, msg: string): void => { const a = bad.get(cat) ?? []; if (a.length < 4) a.push(msg); bad.set(cat, a); };
  let st = undefined as unknown as CampaignState;
  let pending: Array<[number, number]> = [];
  const party: number[] = [];                                  // o grupo do exe (ver acima)
  for (const [i, s] of tr.steps.entries()) {
    const where = `#${i} ${s.op}${s.id ?? s.town ?? ""}${s.code !== undefined ? "/" + s.code.toString(16) : ""}`;
    let video: number | undefined;
    if (s.op === "newgame") st = newCampaign(D, { mage: !!s.mage, female: !!s.female }, 1);
    else if (s.op === "inn") {
      const ours = innPatrons(st, D, s.town!).map(p => p.code >>> 0);
      if (!eq(ours, s.patrons)) note("taverna", `${where} estágio ${st.vars[768]}: nossos ${ours.map(c => c.toString(16))} ≠ DLL ${s.patrons!.map(c => c.toString(16))}`);
      // só a lista da chegada vai ao Server_InnNpcCreate (0x48b885); a 2.ª leitura, depois das conversas, é a da tela
      if (tr.steps[i - 1]?.op !== "talk") {
        for (const c of s.patrons!) { const n = decodeInnCode(c).npc; if (PARTY_NPC(n) && !party.includes(n)) party.push(n); }
        joinFromInn(st, D, s.town!);   // o nosso: a abertura da taverna (exe 0x48b885), não a entrada na cidade
      }
    } else if (s.op === "talk") {
      const p = innPatrons(st, D, s.town!).find(x => (x.code >>> 0) === s.code);
      if (!p) note("taverna", `${where}: frequentador ${s.code!.toString(16)} não está na nossa taverna`);
      else if (p.kind === 1 || p.kind === 2) toggleHire(st, D, p.merc!);
      else talkTo(st, D, p);
    } else if (s.op === "leave") { leaveTown(st, s.town!); video = -1; }
    else if (s.op === "enter") enterLocation(st, [s.kind!, s.id!]);
    else if (s.op === "setvar") { setVar(st, s.var!, s.value!); pending.push([s.var!, s.value!]); }
    else if (s.op === "win") {
      const out = onMissionResult(st, D, { id: s.id!, outcome: "complete", scenarioVars: pending });
      pending = [];
      video = out.cutscenes[0] ?? -1;
      const j = st.vars[773] ?? 0;
      if (j && !party.includes(j)) party.push(j);
    }
    if (video !== undefined && s.video !== undefined && video !== s.video) note("vídeo", `${where}: nosso ${video} ≠ DLL ${s.video}`);
    const vd = varDiff(s.vars, st.vars);
    if (vd.length) note("vars", `${where} (estágio ${s.vars["768"]}): ${vd.slice(0, 6).join(" ")}`);
    const locs = st.locations.map(locOf);
    if (!eq(locs, s.locs)) note("locais", `${where}: nossos ${JSON.stringify(locs)} ≠ DLL ${JSON.stringify(s.locs)}`);
    const cur = st.current ? locOf(st.current) : null;
    if (!eq(cur, s.cur)) note("local atual", `${where}: nosso ${JSON.stringify(cur)} ≠ DLL ${JSON.stringify(s.cur)}`);
    const sh = shopsOf(st);
    for (const t of ["1", "2", "3"]) if (!eq(sh[t], s.shops[t])) note("lojas", `${where} (estágio ${s.vars["768"]}) cidade ${t}: nossa ${JSON.stringify(sh[t])} ≠ DLL ${JSON.stringify(s.shops[t])}`);
    // o grupo do motor (Igles/Dina) = o do exe depois de cada passo
    if (s.op === "enter") continue;                            // a lista da chegada vem no passo seguinte (inn)
    const ours = st.party.filter(PARTY_NPC);
    if (!eq([...ours].sort(), [...party].sort())) note("grupo", `${where} (estágio ${s.vars["768"]}): nosso ${ours} ≠ exe ${party}`);
  }
  return { steps: tr.steps.length, bad };
}

console.log("\n[F6. motor de campanha × Scenario.dll do original no Unicorn (refs/oracle/campaign)]");
const files = existsSync(DIR) ? readdirSync(DIR).filter(f => f.endsWith(".json")).sort() : [];
check(files.length === 20, `20 traços do DLL (4 heróis × 2 finais + 4 × 3 descuidados): ${files.length} em refs/oracle/campaign (gerar: tools/re/oracle/campaign_dll.py)`);
for (const f of files) {
  const tr = JSON.parse(readFileSync(join(DIR, f), "utf8")) as Trace;
  const { steps, bad } = replay(tr);
  const wins = tr.steps.filter(s => s.op === "win").map(s => s.id);
  const canon = D.validation?.canonical?.[tr.variant]?.order;
  check(bad.size === 0, `${tr.variant}${tr.seed == null ? "" : " descuidado " + tr.seed} final ${tr.ending}: ${steps} passos, ${wins.length} vitórias, iguais ao DLL${bad.size ? "\n      " + [...bad].map(([k, v]) => `${k}: ${v.join("\n        ")}`).join("\n      ") : ""}`);
  if (canon && tr.seed == null) check(eq(wins, canon), `${tr.variant}: a ordem do DLL = validation.canonical (${wins.join(",")})`);
}
proc.exitCode = summary();
