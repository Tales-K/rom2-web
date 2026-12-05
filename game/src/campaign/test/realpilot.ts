/**
 * F6: pilotos REAIS das missões da campanha. O piloto só faz o que o jogador faz com o mouse: manda o grupo (herói, Igles, Dina,
 * mercenários) andar, atacar, pegar sacos, beber poções e conjurar (Heal/Shield do mago). Nada de teletransporte, `kill`, vida travada
 * ou vitória declarada: o combate é o do sim (porta do exe) e quem decide a vitória é o script da missão (desfecho pelo servidor, exe
 * 0x4f856a).
 *
 * Cada plano é uma lista de passos; o executor, a cada tique:
 *   0. poções (regeneração abaixo de 70 %, cura abaixo de 45 %) e magias de apoio (Shield com inimigo perto, Heal no mais ferido);
 *   1. defesa: inimigo vivo, em fase e hostil a até `ALERT` células de alguém do grupo → quem não está atacando ataca o mais perto
 *      (o original não tem "atacar andando": quem anda passa reto; o jogador clica no inimigo); o atacado há 30 s que não cai abaixo da metade
 *      fica de lado por 60 s (outra margem, muralha) [est];
 *   2. senão, o passo corrente dá as ordens de movimento/coleta e diz se terminou;
 *   3. cada passo tem prazo; estourou → o piloto desiste com o motivo (a missão volta ao modo forçado no e2e).
 */
import type { Unit, World } from "../../sim/world";
import { run, type Run } from "../../sim/test/loader";
import { TICKS_PER_SEC } from "../../sim/types";
import { packEntries } from "../../sim/itemkey";
import { PartyControl } from "../../mission/party";
import type { Order } from "../../sim/types";

/** a ordem do jogador a uma unidade do grupo (posta por runPlan: herói direto, aliados pelo PartyControl) */
let issue: (u: Unit, o: Order) => void = () => undefined;

/** Small/Great Potion of Healing */
const HEALING = new Set(["3654", "3655"]);
/** Potion of Health Regeneration (100 de ouro em Plagat: healthRegeneration=100 por 60 s) */
export const REGEN = "3653";
/** O jogador bebe (duplo clique na mochila: pacote 0x22 2 → 1, como HeroInventory.drinkFromPack): a poção de regeneração com o herói
 *  abaixo de 70 % da vida e nenhuma bebida dela há 60 s; a de cura abaixo de 45 %; no máximo uma poção por segundo. */
function drink(r: Run, last: { t: number; regen: number }): void {
  const h = r.b.hero, w = r.b.world;
  if (!h.alive || h.hp > h.maxHp * 0.7 || w.tick - last.t < TICKS_PER_SEC || !h.rec?.f7c) return;
  const pack = packEntries(w.exeWorld, h.rec.f7c);
  let pos = -1;
  if (w.tick - last.regen >= 60 * TICKS_PER_SEC) pos = pack.findIndex(e => e.id === REGEN);
  if (pos >= 0) last.regen = w.tick;
  else if (h.hp <= h.maxHp * 0.45) pos = pack.findIndex(e => HEALING.has(e.id));
  if (pos < 0) return;
  last.t = w.tick;
  w.clientItemMove(h, 2, pos, 1, 1, 1);
}

/** O jogador conjura com quem sabe (as magias do criador do mago: Heal 24 e Shield 27; modo magia + clique, a ordem "cast" da
 *  MissionScene): Shield em si com inimigo perto e o último há ≥ 20 s (a duração da magia), Heal no membro do grupo mais ferido abaixo
 *  de 60 %. Devolve quem ficou conjurando (não recebe outra ordem no tique). */
function castSupport(r: Run, party: Unit[], danger: boolean, shields: Map<Unit, number>): Set<Unit> {
  const w = r.b.world, busy = new Set<Unit>();
  const hurt = party.filter(u => u.hp < u.maxHp * 0.6).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  for (const c of party) {
    const sh = c.spells.find(s => (s.base ?? Number(s.id)) === 27);
    if (danger && sh && c.mana >= sh.mana && w.tick - (shields.get(c) ?? -1e9) >= 20 * TICKS_PER_SEC) {
      busy.add(c);
      if (c.order.type === "cast") continue;
      shields.set(c, w.tick);
      issue(c, { type: "cast", spell: sh.id, target: c.id });
      continue;
    }
    if (!hurt.length) continue;
    const sp = c.spells.find(s => (s.base ?? Number(s.id)) === 24);
    if (!sp || c.mana < sp.mana) continue;
    const tgt = hurt.find(u => d2(c, u.x, u.y) <= 5) ?? (hurt.includes(c) ? c : undefined);
    if (!tgt) continue;
    busy.add(c);
    if (c.order.type === "cast" && (c.order as { target?: number }).target === tgt.id) continue;
    issue(c, { type: "cast", spell: sp.id, target: tgt.id });
  }
  return busy;
}

export type Who = "hero" | "knight" | "dina" | "party";
/** `who` fica de posto em `at` (não segue o grupo); briga com quem chega a ALERT dele sem se afastar mais de 6 células do posto */
export type Hold = { who: Who; at: [number, number] };
export type Step =
  /** anda até (x, y); termina com `who` a ≤ r células */
  | { go: [number, number]; who?: Who; r?: number; max?: number; escort?: number; hold?: Hold }
  /** anda até a unidade de script `near`; termina a ≤ r células */
  | { near: number; who?: Who; r?: number; max?: number; escort?: number }
  /** ataca até não sobrar ninguém vivo e em fase (grupo, jogador ou unidades de script) */
  | { kill: { group?: number; player?: number; units?: number[] }; max?: number; appear?: boolean; hold?: Hold; stay?: [number, number] }
  /** pega o saco da célula */
  | { pickup: [number, number]; who?: Who; max?: number }
  /** pega o saco deixado onde a unidade de script morreu */
  | { loot: number; max?: number }
  /** espera n tiques (o grupo se defende) */
  | { wait: number }
  /** espera a condição */
  | { until: (r: Run) => boolean; why: string; max?: number };

export interface PilotRun { ok: boolean; why?: string; step: number; ticks: number }

const ALERT = 7;
const DEF_MAX = TICKS_PER_SEC * 60 * 4;

/** O grupo do jogador: herói, Igles/Dina (10002/10003) e os mercenários (`Run.party`, posto pelo loader e pelo e2e). */
export function partyOf(r: Run): Unit[] {
  const h = r.b.hero, comp = [r.b.host.units.get(10002), r.b.host.units.get(10003)];
  const all = [...new Set([...(r.party ?? [h]), ...comp.filter((u): u is Unit => !!u)])];
  return all.filter(u => u.alive && !u.phased && u.player === h.player);
}
function whoUnits(r: Run, who: Who | undefined): Unit[] {
  const h = r.b.hero;
  if (!who || who === "hero") return [h];
  if (who === "knight") return [r.b.host.units.get(10002)].filter((u): u is Unit => !!u && u.alive);
  if (who === "dina") return [r.b.host.units.get(10003)].filter((u): u is Unit => !!u && u.alive);
  return partyOf(r);
}
const d2 = (u: Unit, x: number, y: number): number => Math.hypot(u.x - x, u.y - y);

/**
 * Caminho do jogador: a caminhada do exe só acha caminho perto (a busca tem raio limitado) e desiste com a ordem pendurada; o jogador
 * olha o mapa e clica alguns passos à frente. Aqui: busca em largura nas células andáveis do mapa (grid.walkable, 8 vizinhos) até a
 * vizinhança do alvo, e a ordem vai a ~`AHEAD` células adiante no caminho; parada 2 s com a ordem = clica de novo (refaz o caminho).
 */
const AHEAD = 8;
interface Route { tx: number; ty: number; path: Array<[number, number]>; i: number; x: number; y: number; t: number }
const routes = new WeakMap<Unit, Route>();
function bfs(w: World, sx: number, sy: number, tx: number, ty: number): Array<[number, number]> {
  const g = w.grid, W = g.w, H = g.h;
  const prev = new Int32Array(W * H).fill(-1);
  const start = sy * W + sx;
  prev[start] = start;
  const q = [start];
  let end = -1;
  for (let k = 0; k < q.length; k++) {
    const c = q[k]!, x = c % W, y = (c / W) | 0;
    if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) <= 1) { end = c; break; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((dx || dy) && g.walkable(nx, ny) && prev[ny * W + nx] === -1) { prev[ny * W + nx] = c; q.push(ny * W + nx); }
    }
  }
  if (end < 0) return [];
  const out: Array<[number, number]> = [];
  for (let c = end; c !== start; c = prev[c]!) out.push([c % W, (c / W) | 0]);
  return out.reverse();
}
function moveTo(w: World, u: Unit, x: number, y: number): void {
  let rt = routes.get(u);
  const moved = rt && (Math.abs(rt.x - u.x) > 0.1 || Math.abs(rt.y - u.y) > 0.1);
  if (rt && moved) { rt.x = u.x; rt.y = u.y; rt.t = w.tick; }
  const stuck = !!rt && w.tick - rt.t > 2 * TICKS_PER_SEC;
  if (!rt || rt.tx !== x || rt.ty !== y || stuck) {
    rt = { tx: x, ty: y, path: bfs(w, u.cx, u.cy, Math.round(x), Math.round(y)), i: 0, x: u.x, y: u.y, t: w.tick };
    routes.set(u, rt);
    if (stuck) u.order = { type: "none" };
  }
  while (rt.i < rt.path.length - 1 && Math.hypot(rt.path[rt.i]![0] - u.cx, rt.path[rt.i]![1] - u.cy) <= 2) rt.i++;
  const [wx, wy] = rt.path.length ? rt.path[Math.min(rt.i + AHEAD, rt.path.length - 1)]! : [x, y];
  const tx = Math.hypot(x - u.x, y - u.y) <= AHEAD ? x : wx, ty = Math.hypot(x - u.x, y - u.y) <= AHEAD ? y : wy;
  const o = u.order;
  if (o.type === "move" && Math.abs(o.x - tx) < 1 && Math.abs(o.y - ty) < 1) return;
  issue(u, { type: "move", x: tx, y: ty });
}

/**
 * Igles e Dina (10002/10003: a morte deles é falha da missão, causas 3/4) recuam com a vida abaixo de 35 % e inimigo a até 4 células:
 * o jogador os manda para 7 células longe do inimigo mais perto (a célula andável que mais afasta) até a vida passar de 70 % [est].
 * Devolve quem está recuando (não recebe outra ordem no tique).
 */
function retreat(r: Run, party: Unit[], foes: Unit[], fleeing: Set<Unit>): Set<Unit> {
  const w = r.b.world, out = new Set<Unit>();
  for (const id of [10002, 10003]) {
    const u = r.b.host.units.get(id);
    if (!u || !u.alive || !party.includes(u)) continue;
    if (u.hp >= u.maxHp * 0.7) fleeing.delete(u);
    else if (u.hp < u.maxHp * 0.35) fleeing.add(u);
    const near = foes.filter(e => d2(u, e.x, e.y) <= 6);
    if (!fleeing.has(u) || !near.length) continue;     // ferido e sem inimigo perto: segue o plano (só não entra em briga)
    out.add(u);
    const e = near.reduce((a, b) => (d2(u, a.x, a.y) <= d2(u, b.x, b.y) ? a : b));
    if (u.order.type === "move" && d2(e, u.order.x, u.order.y) >= 6) continue;
    let best: [number, number] | undefined, bd = -1;
    for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
      const x = u.cx + dx, y = u.cy + dy;
      if (Math.hypot(dx, dy) > 7.5 || !w.grid.walkable(x, y)) continue;
      const d = Math.min(...near.map(f => d2(f, x, y)));
      if (d > bd) { bd = d; best = [x, y]; }
    }
    if (best) issue(u, { type: "move", x: best[0], y: best[1] });
  }
  return out;
}

/** Escolta (`escort` = unidade de script que segue o grupo, ex.: o filho do ancião na 30): com ela a mais de 8 células de quem guia,
 *  o grupo para (ordem "none") e espera ela chegar. Devolve se está esperando. */
function waitEscort(r: Run, escort: number | undefined, lead: Unit[], free: Unit[]): boolean {
  const e = escort === undefined ? undefined : r.b.host.units.get(escort);
  if (!e || !e.alive || lead.every(u => d2(u, e.x, e.y) <= 8)) return false;
  for (const u of free) if (u.order.type === "move") issue(u, { type: "guard", x: u.cx, y: u.cy });
  return true;
}

/** Quem está em cima do saco (ou colado nele) sai para uma célula andável a 3 do saco: o jogador afasta o grupo para o herói pegar. */
function clearCell(w: World, us: Unit[], x: number, y: number): void {
  for (const u of us) {
    const o = u.order;
    if (Math.abs(u.cx - x) > 1 || Math.abs(u.cy - y) > 1 || o.type === "move" && Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) >= 2) continue;
    let best: [number, number] | undefined;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== 3 || !w.grid.walkable(x + dx, y + dy)) continue;
      if (!best || Math.hypot(x + dx - u.cx, y + dy - u.cy) < Math.hypot(best[0] - u.cx, best[1] - u.cy)) best = [x + dx, y + dy];
    }
    if (best) issue(u, { type: "move", x: best[0], y: best[1] });
  }
}

function targetsOf(r: Run, k: { group?: number; player?: number; units?: number[] }): Unit[] {
  const host = r.b.host, w = r.b.world;
  let us: Unit[] = [];
  if (k.group !== undefined) us = host.groups.get(k.group) ?? [];
  else if (k.player !== undefined) us = w.units.filter(u => u.player === k.player);
  else if (k.units) us = k.units.map(id => host.units.get(id)).filter((u): u is Unit => !!u);
  return us.filter(u => u.alive && !u.phased);
}

/** Roda o plano até a vitória/derrota do script, a morte do herói ou um passo estourar o prazo. */
export function runPlan(r: Run, plan: Step[], limit = TICKS_PER_SEC * 60 * 30, each?: (t: number) => void): PilotRun {
  const w = r.b.world, h = r.b.hero;
  let i = 0, t0 = 0, why: string | undefined, seen = false;
  // o jogador comanda o grupo como a MissionScene: o herói pela ordem direta, os aliados pelo PartyControl (a ordem troca o modo de IA
  // e o pensamento do exe continua: revide, magias automáticas da Dina); quem é do grupo é fixado no começo (os mercenários deixam de
  // "defender" o herói quando recebem ordem)
  const pc = new PartyControl(), members = partyOf(r);
  issue = (u, o) => (u.isHero ? w.command(u, o) : pc.order(w, u, o));
  const lastDrink = { t: -1e9, regen: -1e9 };
  const engaged = new Map<Unit, { hp: number; t: number; drop: number; skip: number; seen: number }>();
  const shields = new Map<Unit, number>();
  const fleeing = new Set<Unit>();
  const ticks = run(r, limit, t => {
    each?.(t);
    drink(r, lastDrink);
    if (!h.alive) { why = "herói morreu"; return true; }
    pc.step(w);
    const party = members.filter(u => u.alive && !u.phased);
    // 1. defesa
    // inimigo atacado sem progresso é inalcançável (outra margem do rio, muralha) ou se cura: o jogador o deixa de lado por 60 s
    const near0 = w.units.filter(e => e.alive && !e.phased && w.hostile(h.player, e.player) && party.some(p => d2(p, e.x, e.y) <= ALERT));
    // o relógio só corre enquanto alguém do grupo o ataca (o alvo que ninguém ataca não é "inalcançável")
    const targeted = new Set(party.map(p => (p.order.type === "attack" ? (p.order as { target: number }).target : -1)));
    for (const e of near0) {
      const g = engaged.get(e);
      if (g && t < g.skip) continue;
      // atacado há 20 s e sem perder vida há 15 s: fora de alcance (outra margem, voa sobre a água) ou se cura; fica de lado 60 s
      // (a ordem de ataque some por alguns tiques quando o exe recalcula o caminho: só zera após 3 s sem ninguém mirá-lo)
      if (targeted.has(e.id) && g) g.seen = t;
      if (!g || t - g.seen > 3 * TICKS_PER_SEC) { engaged.set(e, { hp: e.hp, t, drop: t, skip: 0, seen: targeted.has(e.id) ? t : -1e9 }); continue; }
      if (e.hp < g.hp) g.drop = t;
      g.hp = e.hp;
      if (t - g.t >= 20 * TICKS_PER_SEC && t - g.drop >= 15 * TICKS_PER_SEC) { g.skip = t + 60 * TICKS_PER_SEC; g.t = g.skip; g.drop = g.skip; }
    }
    const threats = near0.filter(e => !(t < (engaged.get(e)?.skip ?? 0)));
    // 0. quem sabe Shield/Heal conjura; os outros recebem as ordens
    const casting = castSupport(r, party, threats.length > 0, shields);
    for (const u of retreat(r, party, near0, fleeing)) casting.add(u);
    // o passo pode deixar alguém de fora (Igles longe do esquadrão): ele fica no ponto e não entra na briga
    const cur = plan[i];
    const hold = cur && ("kill" in cur || "go" in cur) ? cur.hold : undefined;
    if (hold) for (const u of whoUnits(r, hold.who)) {
      const off = d2(u, hold.at[0], hold.at[1]);
      const foe = off <= 6 ? threats.filter(e => d2(u, e.x, e.y) <= ALERT) : [];
      casting.add(u);
      if (foe.length) { if (u.order.type !== "attack") issue(u, { type: "attack", target: foe.reduce((a, b) => (d2(u, a.x, a.y) <= d2(u, b.x, b.y) ? a : b)).id }); }
      else if (off > 1.5) moveTo(w, u, hold.at[0], hold.at[1]);
    }
    const free = party.filter(p => !casting.has(p));
    let fighting = false;
    for (const p of free) {
      if (!threats.length) break;
      fighting = true;
      const cur = p.order.type === "attack" ? w.units.find(e => e.id === (p.order as { target: number }).target) : undefined;
      if (cur && cur.alive && threats.includes(cur)) continue;
      // o jogador mata primeiro o mago (o que tem mana) que está perto: ele derruba o herói de longe
      const cost = (e: Unit) => d2(p, e.x, e.y) - (e.maxMana > 0 ? 4 : 0);
      const near = threats.reduce((a, b) => (cost(a) <= cost(b) ? a : b));
      issue(p, { type: "attack", target: near.id });
    }
    // 2. o passo
    // plano cumprido: o grupo se defende e espera o script (ciclo de 16 tiques) até 60 s
    if (i >= plan.length) { if (t - t0 > TICKS_PER_SEC * 60) { why = "plano cumprido, o script não deu vitória em 60 s"; return true; } return; }
    const s = plan[i]!;
    const max = "max" in s && s.max ? s.max : "wait" in s ? s.wait + 1 : DEF_MAX;
    if (t - t0 > max) { why = `passo ${i} (${JSON.stringify(s, (_k, v) => (typeof v === "function" ? "fn" : v))}) estourou o prazo`; return true; }
    let done = false;
    if ("go" in s) {
      const us = whoUnits(r, s.who);
      done = us.length > 0 && us.every(u => d2(u, s.go[0], s.go[1]) <= (s.r ?? 2));
      if (!fighting && !waitEscort(r, s.escort, us, free)) for (const u of free) moveTo(w, u, s.go[0], s.go[1]);
    } else if ("near" in s) {
      const tgt = r.b.host.units.get(s.near);
      if (!tgt) { why = `unidade ${s.near} inexistente`; return true; }
      const us = whoUnits(r, s.who);
      done = us.length > 0 && us.every(u => d2(u, tgt.x, tgt.y) <= (s.r ?? 3));
      if (!fighting && !waitEscort(r, s.escort, us, free)) for (const u of free) if (d2(u, tgt.x, tgt.y) > (s.r ?? 3) - 1) moveTo(w, u, tgt.cx, tgt.cy);
    } else if ("kill" in s) {
      const ts = targetsOf(r, s.kill);
      if (ts.length) seen = true;
      done = ts.length === 0 && (!s.appear || seen);
      // `stay`: o grupo espera no ponto (com os aldeões) e só briga com quem chega a ALERT células, sem ir atrás
      if (s.stay) { if (!fighting) for (const p of free) if (d2(p, s.stay[0], s.stay[1]) > 2.5) moveTo(w, p, s.stay[0], s.stay[1]); }
      else if (ts.length && !fighting) for (const p of free) {
        if (p.order.type === "attack") continue;
        const near = ts.reduce((a, b) => (d2(p, a.x, a.y) <= d2(p, b.x, b.y) ? a : b));
        // longe: o jogador anda até lá (a caminhada do exe desiste em alvo longe); perto: clica nele
        if (d2(p, near.x, near.y) > 10) moveTo(w, p, near.cx, near.cy);
        else issue(p, { type: "attack", target: near.id });
      }
    } else if ("pickup" in s) {
      const [x, y] = s.pickup;
      done = !w.loot.some(l => l.x === x && l.y === y);
      if (!done && !fighting) {
        const who = whoUnits(r, s.who);
        for (const u of who) if (u.order.type !== "pickup") issue(u, { type: "pickup", x, y });
        clearCell(w, free.filter(u => !who.includes(u)), x, y);
      }
    } else if ("loot" in s) {
      const dead = r.b.host.units.get(s.loot);
      const bag = dead && w.loot.find(l => Math.abs(l.x - dead.cx) <= 2 && Math.abs(l.y - dead.cy) <= 2);
      if (!dead) { why = `unidade ${s.loot} inexistente`; return true; }
      done = !bag;
      if (bag && !fighting && h.order.type !== "pickup") issue(h, { type: "pickup", x: bag.x, y: bag.y });
      if (bag && !fighting) clearCell(w, free.filter(u => u !== h), bag.x, bag.y);
    } else if ("wait" in s) done = t - t0 >= s.wait;
    else if ("until" in s) done = s.until(r);
    if (done) { i++; t0 = t; seen = false; }
  });
  if (r.outcome) return { ok: r.outcome.ok, why: r.outcome.ok ? undefined : `falha do script, causa ${r.outcome.cause}`, step: i, ticks };
  return { ok: false, why: why ?? "tempo esgotado", step: i, ticks };
}

/** Planos por missão (as coordenadas e os ids vêm do script da missão: data/scripts/<n>.json). */
export const PLANS: Record<number, Step[]> = {
  // a ponte até Skrakan (vitória: herói a ≤ 4 do Skrakan)
  10: [{ go: [62, 36], max: TICKS_PER_SEC * 60 * 6 }],
  // o bom bandido (62, em 21,32: grava vars[772] = 1 e libera a 21) pela estrada do leste e a linha 31 (o oeste tem os espíritos de
  // 11..30 × 42..56; o ogro velho fica em 37,40) e a estrada até Kaarg (vitória: herói a < 4 de (42,10))
  20: [{ go: [44, 55] }, { go: [55, 52] }, { go: [60, 44] }, { go: [56, 34] }, { go: [47, 29] }, { go: [40, 31] }, { go: [26, 31] },
    { near: 62, r: 3 }, { go: [47, 29] }, { go: [43, 20] }, { go: [42, 10] }],
  // o saco (60,18) com o item 59 e a saída (10,11)
  21: [{ go: [60, 18], r: 3 }, { pickup: [60, 18] }, { go: [10, 11], r: 3 }],
  // (missions_kaarg.ts) camponês, Igles ao ancião de cima, ao ancião (49), ao comandante (100) e a guarda dele (grupo 16), o filho (95)
  // segue Igles até o ancião, o nêmesis (grupo 13), e Igles a < 3 do ancião com o estágio 4
  30: [{ near: 44 }, { near: 41, who: "knight" }, { near: 49, who: "knight", r: 2 }, { near: 100, who: "knight" }, { kill: { group: 16 } },
    { near: 95, who: "knight", r: 2 }, { until: r => r.b.host.units.get(95)?.ai?.type === "follow", why: "o filho segue Igles (T22)", max: TICKS_PER_SEC * 20 },
    { near: 49, who: "knight", r: 2, escort: 95, max: TICKS_PER_SEC * 60 * 10 },
    { kill: { group: 13 }, appear: true, stay: [40, 107] }, { near: 49, who: "knight", r: 2 }],
  // os quatro da mina, os necromantes (jogador 4), os reféns e o ferreiro (a forma verdadeira 165 na célula do 101)
  31: [{ near: 100 }, { near: 101 }, { near: 102 }, { near: 105 }, { kill: { player: 4 } }, { near: 102 }, { near: 100 }, { near: 101 }],
  // o espadachim 8 (leva a espada, em 50,49) foge para (71,13) quando o grupo chega perto de 28,33: o grupo passa ao sul (24,40 e
  // 36,41) e o espera no caminho dele (58,37), com o Igles mais adiante no corredor (63,30): ele foge quando sobram ≤ 2 bandidos (T1)
  // ou o herói chega a 4 dele (T5)
  32: [{ go: [24, 40], r: 3, hold: { who: "knight", at: [63, 30] } }, { go: [36, 41], r: 3, hold: { who: "knight", at: [63, 30] } }, { go: [58, 37], r: 2, hold: { who: "knight", at: [63, 30] } },
    { kill: { units: [8] }, stay: [58, 37], hold: { who: "knight", at: [63, 30] } }],
  // Bugor (57) e o estandarte, o 58, a Dina (89) e os gangsters (grupo 4), o chefe (50) e a Dina
  40: [{ near: 62 }, { near: 57 }, { kill: { units: [57] } }, { loot: 57 }, { near: 58 }, { near: 89, r: 4 }, { kill: { group: 4 } }, { near: 89 },
    { near: 50 }, { near: 89 }],
  // o mago (132), o dragão (131) e a torre (24,12)
  41: [{ go: [40, 56] }, { kill: { units: [132] } }, { go: [30, 17] }, { kill: { units: [131] } }, { go: [24, 12] }],
  // a cadeia dos frascos (33, 34, 31, (13,105), 32, 31, 30) e o dragão domado (126)
  42: [{ wait: TICKS_PER_SEC * 15 }, { near: 33 }, { near: 34 }, { near: 31 }, { go: [13, 105] }, { near: 32 }, { near: 31 }, { near: 30 },
    { kill: { units: [126] } }],
  // o espião (17,38), os necromantes (jogador 2) e a saída (64,15)
  43: [{ wait: TICKS_PER_SEC * 30 }, { go: [17, 38] }, { kill: { player: 2 } }, { go: [64, 15] }],
  // (missions_druids.ts) os três druidas (29, Igles ao 30, Dina ao 31), o 32, o enxame (grupo 7), o druida-chefe (40), a cratera
  // (grupo 5) e o druida-chefe de novo
  50: [{ near: 29 }, { near: 30, who: "knight" }, { near: 31, who: "dina" }, { near: 32 }, { kill: { group: 7 } }, { near: 40 },
    { kill: { group: 5 } }, { near: 40 }],
  // o capitão (14) e os necromantes (grupos 2, 3 e 4), de volta aos cavaleiros
  51: [{ near: 14 }, { kill: { group: 2 } }, { kill: { group: 3 } }, { kill: { group: 4 } }, { near: 14 }],
  // o ancião (42), o solitário (43), o caminho até o chefe (44), os morcegos (grupo 6) e os ossos (44,62)
  52: [{ near: 42 }, { near: 43 }, { go: [122, 97] }, { go: [107, 100] }, { near: 44 }, { go: [83, 107] }, { kill: { group: 6 } }, { go: [61, 117] },
    { go: [44, 115] }, { go: [44, 62] }],
  // (missions_druids.ts) Dina na cratera (47,69), Greenpeace (60, em 122,19) e os orcs (grupo 5), Dina perto dele
  60: [{ go: [47, 69], who: "dina", r: 3.5 }, { go: [122, 30], r: 4 }, { kill: { group: 5 } }, { near: 60, who: "dina", r: 3 }],
  // os orcs (grupo 5) e o herói a ≤ 4 de (17,58), o ancião
  61: [{ kill: { group: 5 } }, { go: [17, 58], r: 3 }],
  // os fugitivos (jogador 2); os druidas não são atacados (falha 5)
  62: [{ kill: { player: 2 } }],
  // os defensores do castelo (jogador 6); os aldeões (jogador 5) não são atacados (falha 5)
  73: [{ kill: { player: 6 } }],
  // (só mago) os 5 bandos: astral 18, fogo 10, ar 14, terra 1, água 5
  81: [{ kill: { group: 18 } }, { kill: { group: 10 } }, { kill: { group: 14 } }, { kill: { group: 1 } }, { kill: { group: 5 } }],
  // (só guerreiro) os 5 bandos: machados 1, arcos 11, clavas 4, lanças 8, espadas 15
  82: [{ kill: { group: 1 } }, { kill: { group: 11 } }, { kill: { group: 4 } }, { kill: { group: 8 } }, { kill: { group: 15 } }],
  // o grupo 15 (necromantes e zumbis)
  83: [{ kill: { group: 15 } }],
};
