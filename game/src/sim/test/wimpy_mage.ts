/**
 * Mago "wimpy" que foge com Teleport: nosso motor × ORIGINAL (frentes WIMPY-COMPARE e CAST-FIX). Rodar em game/:
 *   npx tsx src/sim/test/wimpy_mage.ts   (faz parte de npm run test:sim)
 *
 * A cena é a mesma que tools/refcap/original/demo_wimpy_mage.py monta no allods2.exe (telemetria em scratch/demo_wimpy/r11; sonda
 * rápida da máquina de ação e da IA em scratch/demo_wimpy/c1 e c2, `--cast-probe`): missão 10, Skrakan (unidade 32, template
 * CH_Scrakan, vida 254, mana 630, charge 8, relax 4, livro Lightning/Stone Curse/Heal/Shield) passa para o jogador 2 (hostil ao herói),
 * ganha Teleport no livro (alcance 31 = 1 + poder 90 div 3) e Wimpy 63; o herói (guerreiro, que não fere o Skrakan) fica na célula
 * (63,37), colado nele; 5 s depois a vida cai de 254 para 53 (abaixo do Wimpy).
 *
 * Medido no original (16 tiques/s):
 *   - escolha da magia: sorteio uniforme entre as ofensivas do livro (0x57a769; Mind 50 ≤ 59) — c1 15 Stone Curse × 7 Lightning, c2
 *     7 × 15 (22 × 22 no total); Stone Curse repete com o herói já petrificado;
 *   - ciclo: a mana sai no início; carga = charge (8 tiques = 0,5 s) e a magia sai; espera = relax 4 + rand(0..3) + nível da magia;
 *     Lightning (nível 10) a cada 24–27 tiques (1,5–1,7 s), Stone Curse (nível 20) a cada 34–37 (2,1–2,3 s);
 *   - gatilho: o 1º Teleport sai quando a espera da magia em curso acaba (r11 2,5 s, c2 2,9 s depois); salto = início + 0,5 s; após
 *     um salto a espera é só relax + rand (5–7 tiques); 2º salto 1,4 s (r11) / 1,7 s (c2) depois do 1º; (64,36) → (71,28) → (71,36);
 *   - raio de guarda DA UNIDADE = 5 (construtor 0x551346; gatilho do Wimpy a 5 + 5 = 10, fuga só de quem está a ≤ 5): o 2º salto
 *     foge do troll a 5 e ignora o herói a 9; sem ninguém a ≤ 5 → Stand ground no ponto de pouso (tarefa 12), cura-se (Heal) e volta
 *     a lançar no herói DALI, de trás da torre (magia não pede linha de visão; o Lightning acerta).
 * Cadência (GAME_DIFFS #52, feito): a IA decide 1×/s (World AI_THINK_PHASE) e gira antes de lançar (0x556454, sim/exe); o 2º salto
 * cai entre ~1,0 s e o pior caso do exe (espera 7 + pensamento 16 + giro 6 + carga 8 tiques ≈ 2,3 s).
 */
import { defaultHero } from "../../mission/setup";
import { buildSpell, SPELL, type SpellTable } from "../spells";
import type { SimEvent } from "../types";
import { castTiming, UNIT_GUARD_RADIUS } from "../world";
import { TICKS_PER_SEC, weaponWaitTicks } from "../types";
import { guardRadius } from "../ai";
import { loadData, proc, startRun } from "./loader";

let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log(`  ok   ${msg}`); } else { failures++; console.log(`  FALHOU: ${msg}`); }
}

const TPS = TICKS_PER_SEC;   // 16/s, o mesmo tique do exe
const TRIGGER_TICK = 5 * TPS;               // gatilho a 5 s (original: 5,61 s)
const WIMPY = 63;
const data = await loadData(10);
const L = String(SPELL.Lightning), SC = String(SPELL.StoneCurse), TP = String(SPELL.Teleport), HEAL = String(SPELL.Heal);

interface Jump { tick: number; from: [number, number]; to: [number, number]; manaBefore: number; manaAfter: number }
interface Cast { tick: number; spell: string; target?: number; cx: number; cy: number }
interface Result {
  jumps: Jump[]; casts: Cast[]; preMoved: boolean; hpAfterHeal: number; healTick: number; firstHeroDist: number;
  lastJumpTick: number; movedAfterLastJump: number; sk: { withdraw: number; wimpy: number; mana: number; guard: number }; heroId: number;
  heroHits: { tick: number; from: [number, number] }[];
}

/** Monta a cena e roda `seconds` s. O laço é próprio: o loader pára no desfecho, e aqui a missão já termina ao chegar no Skrakan. */
function scene(seed: number | undefined, seconds: number): Result {
  const r = startRun(data, defaultHero());
  const w = r.b.world, h = r.b.hero;
  if (seed !== undefined) w.rng.state = seed;
  const sk = r.b.host.units.get(32)!;
  const defaultWithdraw = sk.withdrawHp, defaultWimpy = sk.wimpyHp;
  // montagem do original (demo_wimpy_mage.py): jogador 2 (hostil a todos), Teleport no livro, Wimpy 63, mana cheia. O raio de guarda
  // NÃO é mais injetado: o do grupo continua o do mapa e o da unidade é sempre 5 (UNIT_GUARD_RADIUS)
  sk.player = 2; sk.suspended = false;
  sk.spells.push(buildSpell(SPELL.Teleport, (data.spells as SpellTable)["23"], 90));
  sk.wimpyHp = WIMPY;
  sk.mana = sk.maxMana = 630;
  w.teleport(h, 63, 37);
  const res: Result = {
    jumps: [], casts: [], preMoved: false, hpAfterHeal: 0, healTick: -1, firstHeroDist: Math.hypot(h.x - sk.x, h.y - sk.y),
    lastJumpTick: -1, movedAfterLastJump: 0, heroId: h.id, heroHits: [],
    sk: { withdraw: defaultWithdraw, wimpy: defaultWimpy, mana: 630, guard: sk.ai.type === "guard" ? guardRadius(sk.ai.range, sk.stats.sight) : -1 },
  };
  let pending: { mana: number } | null = null;
  for (let t = 0; t < seconds * TPS; t++) {
    h.hp = h.maxHp; h.cooldown = 99; if (h.order.type !== "none") w.command(h, { type: "none" });   // o guerreiro não fere o Skrakan
    if (t === TRIGGER_TICK) sk.hp = 53;
    const manaBefore = sk.mana, heroHp = h.hp;
    w.step(); r.b.runtime?.update(1 / TPS);
    const ev: SimEvent[] = w.events;
    for (const e of ev) {
      if (e.type === "spell" && e.unit === sk.id) {
        res.casts.push({ tick: t, spell: String(e.spell), target: e.target, cx: sk.cx, cy: sk.cy });
        if (String(e.spell) === TP) pending = { mana: manaBefore };
        if (String(e.spell) === HEAL && res.healTick < 0) res.healTick = t;
      }
      if (e.type === "teleport" && e.unit === sk.id) {
        res.jumps.push({ tick: t, from: [e.fromX, e.fromY], to: [e.x, e.y], manaBefore: pending?.mana ?? manaBefore, manaAfter: pending ? pending.mana - 60 : sk.mana });
        res.lastJumpTick = t; pending = null;
      }
    }
    if (h.hp < heroHp) res.heroHits.push({ tick: t, from: [sk.cx, sk.cy] });
    if (t < TRIGGER_TICK && (sk.cx !== 64 || sk.cy !== 36)) res.preMoved = true;
    if (res.lastJumpTick >= 0 && t > res.lastJumpTick && (sk.cx !== res.jumps.at(-1)!.to[0] || sk.cy !== res.jumps.at(-1)!.to[1])) res.movedAfterLastJump++;
    if (res.healTick >= 0 && t === res.healTick + TPS) res.hpAfterHeal = sk.hp;
    w.events.length = 0;
  }
  return res;
}

const secs = (t: number) => (t / TPS).toFixed(2);
const SEEDS: (number | undefined)[] = [undefined, 1, 7, 12345, 0xdeadbeef, 42, 99, 2024];

console.log("— ciclo de conjuração do exe (0x50f12c): castTiming");
{
  const l = castTiming(8, 4, 10, 0)!, l3 = castTiming(8, 4, 10, 3)!, s = castTiming(8, 4, 20, 0)!, s3 = castTiming(8, 4, 20, 3)!;
  check(l.hit === 8, `carga de 8 tiques do exe = 0,5 s = ${l.hit} tiques nossos`);
  check(l.end === 22 && l3.end === 25, `Lightning: 8 + 4 + rand(0..3) + nível 10 = 22..25 tiques do exe → ${l.end}..${l3.end} nossos (1,40–1,55 s; + 1 tique soltando o pedido = ciclo 24–27)`);
  check(s.end === 32 && s3.end === 35, `Stone Curse: 8 + 4 + rand + nível 20 = 32..35 tiques → ${s.end}..${s3.end} nossos (2,0–2,2 s)`);
  check(castTiming(undefined, 4, 10, 0) === null, "sem charge no template: tempos da animação");
  // espera extra de quem tem arma [exe 0x50f6ba] (GAME_DIFFS #54)
  check(weaponWaitTicks(10, 30) === 0 && weaponWaitTicks(24, 30) === 2 && weaponWaitTicks(10, 20) === 5 && weaponWaitTicks(200, 10) === 12 && weaponWaitTicks(0, 60) === 0,
    "espera da arma = clamp((peso + (30 − Reaction)×5) div 12, 0, 12): 10/30 → 0, 24/30 → 2, 10/20 → 5, teto 12, piso 0");
  check(castTiming(8, 4, 10, 0, 5)!.end === 8 + 4 + 10 + 5, `a espera da arma soma ao fim do lançamento (${castTiming(8, 4, 10, 0, 5)!.end} tiques nossos)`);
  // giro no lugar antes de lançar [exe 0x556454]: o da porta (sim/exe/walk_action.ts unitTurnStep), provado em exe_walkaction.ts
}
console.log("— raios de guarda: unidade × grupo");
check(UNIT_GUARD_RADIUS === 5, "raio da unidade (+0x1c0 +8) = 5 para todas [exe 0x551346]");
check(guardRadius(0, 7.84) === 8 && guardRadius(0, 10.2) === 10 && guardRadius(5, 7.84) === 7 && guardRadius(12, 7) === 12,
  "raio do grupo = max(scanRange, parâmetro ou MinimalGuardRange 8) [exe 0x5709d9/0x56f850]");

console.log("\n— Skrakan wimpy com Teleport (missão 10, cena do demo_wimpy_mage.py) × original (scratch/demo_wimpy/r11, c1, c2)");
let nL = 0, nSC = 0;
for (const seed of SEEDS) {
  const label = seed === undefined ? "semente do jogo" : `semente ${seed}`;
  console.log(`\n[${label}]`);
  const R = scene(seed, 25);
  check(R.sk.withdraw === 0 && R.sk.wimpy === 0, `personagem nomeado CH_: sem Withdraw/Wimpy padrão de humano de IA (${R.sk.withdraw}/${R.sk.wimpy}); o Wimpy 63 é injetado como no original`);
  check(R.sk.guard === 8, `raio de guarda do grupo do Skrakan = ${R.sk.guard} (max(visão 7, MinimalGuardRange 8)); o da unidade é 5`);
  check(R.firstHeroDist < 2, `herói colado no Skrakan (${R.firstHeroDist.toFixed(2)} células)`);
  const pre = R.casts.filter(c => c.tick < TRIGGER_TICK);
  check(!R.preMoved && R.jumps.every(j => j.tick >= TRIGGER_TICK) && pre.every(c => c.spell !== TP),
    "antes do gatilho (vida cheia, herói adjacente, Teleport no livro): não recua nem se teletransporta");
  check(pre.length >= 2 && pre.every(c => (c.spell === L || c.spell === SC) && c.target === R.heroId), `...e lança Lightning/Stone Curse no herói (${pre.map(c => c.spell === L ? "L" : "SC").join(" ")})`);
  // ciclo: intervalo entre inícios consecutivos de magias ofensivas = espera da magia anterior (+ até 4 tiques de pensamento nosso)
  const off = R.casts.filter(c => c.spell === L || c.spell === SC);
  let cycOk = true; const cyc: string[] = [];
  for (let i = 1; i < off.length; i++) {
    if (off[i]!.tick - off[i - 1]!.tick > 60) continue;              // houve fuga/cura no meio
    const d = off[i]!.tick - off[i - 1]!.tick, prev = off[i - 1]!.spell;
    // exe (sonda c1/c2): fim da espera + 1 tique soltando o pedido (0x56dca2) + o tique do novo início = L 24–27, SC 34–37
    const [lo, hi] = prev === L ? [24, 29] : [34, 39];
    if (d < lo || d > hi) cycOk = false;
    cyc.push(`${prev === L ? "L" : "SC"} ${secs(d)}`);
  }
  check(cycOk && cyc.length >= 3, `ciclo por magia = exe (L 1,4–1,8 s; SC 2,0–2,4 s): ${cyc.slice(0, 6).join(", ")}`);
  nL += off.filter(c => c.spell === L).length; nSC += off.filter(c => c.spell === SC).length;
  check(R.jumps.length === 2, `exatamente 2 Teleports em 20 s após o gatilho (${R.jumps.length}): o 3º não sai porque não há inimigo a ≤ 5`);
  const [a, b] = [R.jumps[0], R.jumps[1]];
  const tps = R.casts.filter(c => c.spell === TP);
  if (a && b && tps.length >= 2) {
    const d1 = Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]), d2 = Math.hypot(b.to[0] - b.from[0], b.to[1] - b.from[1]);
    check(a.from[0] === 64 && a.from[1] === 36 && a.to[0] === 71 && a.to[1] === 28, `1º salto (64,36) → (${a.to}) = original (71,28)`);
    check(Math.abs(d1 - 10.63) < 0.05, `1º salto: ${d1.toFixed(2)} células (original 10,63)`);
    check(Math.hypot(a.to[0] - 63, a.to[1] - 37) > 9, "1º salto: para longe do herói (63,37)");
    check(b.to[0] === 71 && b.to[1] === 36 && d2 === 8, `2º salto: ${d2.toFixed(1)} células → (${b.to}) = original (71,36), 8,0 (foge do troll a 5 células, ignora o herói a 9)`);
    check(Math.abs(a.manaBefore - a.manaAfter - 60) <= 1 && Math.abs(b.manaBefore - b.manaAfter - 60) <= 1, "cada Teleport gasta 60 de mana, no INÍCIO do lançamento");
    check(a.tick - tps[0]!.tick === 8 && b.tick - tps[1]!.tick === 8, `salto = início + carga de 0,5 s (original: 8 tiques de 16/s) (${secs(a.tick - tps[0]!.tick)} e ${secs(b.tick - tps[1]!.tick)} s)`);
    const t1 = (a.tick - TRIGGER_TICK) / TPS, t2 = (b.tick - a.tick) / TPS;
    check(t1 >= 0.5 && t1 <= 4.0, `1º salto ${t1.toFixed(2)} s após o gatilho: espera a magia em curso acabar e a próxima decisão (original 2,5 s em r11, 2,9 s em c2; pior caso do exe 35 + 16 + 4 + 8 tiques = 3,9 s)`);
    check(t2 >= 0.9 && t2 <= 2.35, `2º salto ${t2.toFixed(2)} s após o 1º (original 1,38 s r11 / 1,69 s c2; espera só relax + rand após saltar)`);
  } else check(false, "dois saltos registrados");
  check(R.healTick > R.lastJumpTick && R.hpAfterHeal > WIMPY, `depois de pousar cura-se (Heal) e a vida passa do Wimpy (${Math.round(R.hpAfterHeal)} > ${WIMPY})`);
  const fromBehind = R.casts.filter(c => c.tick > R.healTick && (c.spell === L || c.spell === SC) && c.target === R.heroId && c.cx === 71 && c.cy === 36);
  const hitsBehind = R.heroHits.filter(x => x.tick > R.healTick && x.from[0] === 71 && x.from[1] === 36);
  check(fromBehind.length >= 3 && hitsBehind.length >= 1, `depois da cura lança no herói de (71,36), de trás da torre, sem andar (${fromBehind.length} magias, ${hitsBehind.length} acertos; original: idem)`);
  check(R.movedAfterLastJump === 0, "depois do 2º salto não sai do lugar (Stand ground no ponto de pouso)");
}
const share = nSC / Math.max(1, nL + nSC);
console.log(`\nescolha: ${nL} Lightning × ${nSC} Stone Curse`);
check(share > 0.3 && share < 0.7, `sorteio uniforme entre as ofensivas do livro (original 22 × 22 em c1+c2): Stone Curse ${(100 * share).toFixed(0)}%`);

console.log(`\n${passes} ok, ${failures} falha(s)`);
if (failures) proc.exitCode = 1;
