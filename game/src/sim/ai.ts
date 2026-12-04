/**
 * O que SOBROU do motor antigo da IA depois da porta do pensamento (etapa 9: sim/exe/think.ts, tasks.ts, orders.ts — grupos, tarefas
 * por unidade e ordens do cliente/script, 1×/s). Aqui ficam:
 *  - `legacyThink`: as ordens do lado humano sem `case` executado no corpus (pegar/andar perto, patrulha, vagar, magia no chão;
 *    `World.legacyOrder`). O "defend" (classe 8, 0x570c84), o "Follow" do script (0x570cd5 → tarefa 0x11 0x569857), o parado da tecla L
 *    (0x570bde → tarefa 0x17), o Guard (botão 3: AI_GroupCmd_Guard 0x5709d9) e o recuar (botão 8: 0x570c31 → classe 0x16) já são o exe
 *    (exe/orders.ts, exe/tasks.ts). Aproximações nossas; a `World` os marca `legacyMode` (comando 0 no grupo, fora do despachante 0x569321).
 *  - as magias que a etapa 8b ainda não portou, chamadas pelos ganchos do pensamento portado: `pickOffensive` (AI_CasterOffensiveSpell
 *    0x57a769, que o pensamento portado já chama pela porta: aqui só para os modos do `legacyThink`); a fuga por magia (0x56cb8c/0x56cef3)
 *    já é a porta (exe/think.ts); AI_IdleCasterSupport 0x56c592 e `World.exeAutocast`
 *    (AI_Autocast 0x56bc7b, CTRL+U) já são a porta (sim/exe/think.ts), pelos adaptadores da World.
 *  - `guardRadius`: a regra do raio do Guard (AI_GroupCmd_Guard 0x5709d9 → 0x57026e), usada pelos testes.
 */
import { MINIMAL_GUARD_RANGE, type Unit, type World } from "./world";
import type { SpellDef } from "./spells";
import type { Order } from "./types";

/** Raio de guarda do GRUPO [exe 0x5709d9 → 0x57026e → 0x56f850]: a geometria do grupo dá `max(distância ao centroide + scanRange)`
 *  de cada unidade (`grupo+0x3c +0x2c`; unidade sozinha = o próprio scanRange, `+0xa5` = visão truncada); o comando Guard sobe isso
 *  até o parâmetro (> 0) ou, sem parâmetro, até MinimalGuardRange (8). Ex.: Skrakan (visão 7,84) → max(7, 8) = 8; um monstro de visão
 *  10 guarda 10. O raio da UNIDADE (5, `UNIT_GUARD_RADIUS`) é outro: só vale para o Wimpy e a fuga. */
export function guardRadius(r: number | undefined, sight = 0): number {
  const scan = Math.max(0, Math.floor(sight));
  return r && r > 0 ? Math.max(r, scan) : Math.max(MINIMAL_GUARD_RANGE, scan);
}

/** Ordem de lançar `s` "no alvo" da IA: Summon sai em quem lança (alcance 0; a criatura nasce perto dele) [exe 0x51a595]. */
export function castAt(u: Unit, s: SpellDef, t: Unit): Order {
  return { type: "cast", spell: s.id, target: s.kind === "summon" ? u.id : t.id };
}

/** Magia da IA contra `t` [exe 0x57a769, leitura LAB notes/ai-original.md]: Mind > 59 → `rand(100) < 30` usa a arma; senão lista, na
 *  ordem dos ids **1..28** (o laço para antes de 29: Slow nunca é escolhida), as magias conhecidas com custo ≤ mana e NÃO defensivas
 *  (+0xa; Teleport, Heal, proteções, Bless, Haste, Invisibility, Light, Shield são defensivas) e sorteia uma (`rand() × n >> 15`).
 *  Sem filtro de alvo: Animate Dead/Summon/Wall of Earth/Darkness entram no sorteio e são lançadas NO ALVO de combate — Animate Dead
 *  num vivo não acha corpo e só gasta a mana [exe 0x51a91f]; Curse/Stone Curse podem repetir num alvo já afetado.
 *  Conferido no original (sonda --cast-probe, Skrakan com Lightning/Stone Curse, 44 lançamentos em 2 execuções: 22 × 22, Stone Curse
 *  repetido com o herói já petrificado): é este sorteio uniforme. A rotina 0x57a608 ("Prismatic > Stone Curse se o alvo não tem
 *  0x40000 > Lightning > Fire Arrow") não tem chamador nem ponteiro no exe e o comportamento medido a contradiz — código morto. O
 *  exe sorteia a cada pensamento (1/s, tique ≡ 7 mod 16) e lança o último sorteio quando a espera acaba; aqui sorteamos ao lançar
 *  (mesma distribuição). Stone Curse "a cada 2,3 s" × Lightning "a cada 1,5 s" vem da espera por magia (`castTiming`, nível 20 × 10). */
export function pickOffensive(w: World, u: Unit, t: Unit): SpellDef | null {
  void t;
  if (u.isHero || !u.spells.length) return null;
  if ((u.stats.mind ?? 0) > 59 && w.rng.scaled(100, 0x57a7b8) < 30) return null;
  const list = u.spells.filter(s => { const id = Number(s.base ?? s.id); return id >= 1 && id <= 28 && !s.defensive && s.mana <= u.mana; })
    .sort((a, b) => Number(a.base ?? a.id) - Number(b.base ?? b.id));
  if (!list.length) return null;
  return list[w.rng.scaled(list.length, 0x57a862)]!;
}

// ------------------------------------------------------------------------------------------------ modos sem tratador portado

/** Unidade do lado do jogador humano (jogador 1 ou aliado dele)? Usa autocast em vez da IA de conjurador. */
function isHumanSide(w: World, u: Unit): boolean { return u.player === w.humanPlayer; }

/** Pensamento do motor antigo para os modos `World.legacyMode`: "follow" (grupos do script com esse comando) e "still", e as ordens
 *  still/follow do herói. Aproximações nossas (alerta de grupo, revide, formação). A fuga
 *  (Wimpy/Withdraw) é a do pensamento portado (AI_GroupFlee 0x57377d) para todas. */
export function legacyThink(w: World, u: Unit): void {
  // o herói nas ordens do motor antigo (pegar, andar perto, magia no chão, sem alvo): a ordem do jogador manda; a guarda (botão Guard)
  // é a porta desde o item 12 (AI_GroupCmd_Guard → classe 0xb)
  if (u.isHero) return;
  const human = isHumanSide(w, u);
  if ((u.state === "attack" || u.state === "cast") && human) return;
  const ai = u.ai;
  if (u.order.type === "attack" && !w.validTarget(u, u.order.target)) w.resumeOrNone(u);
  if (u.order.type === "cast" && u.order.target && u.order.target !== u.id && !w.validTarget(u, u.order.target)) w.resumeOrNone(u);
  if (u.order.type === "retreat") w.command(u, { type: "none" });
  const busy = u.order.type === "attack" || u.order.type === "cast";
  const tid = u.order.type === "attack" ? u.order.target : u.order.type === "cast" ? u.order.target ?? 0 : 0;
  // conjurador lutando: a cada pensamento o ataque sorteia de novo arma/magia (0x56acc8 → 0x57a769)
  if (busy && !human && u.spells.length && u.cooldown <= 0 && tid && tid !== u.id) {
    const t = w.get(tid);
    if (t && t.active) {
      const s = pickOffensive(w, u, t), r = u.resume;
      if (s && !(u.order.type === "cast" && u.order.spell === s.id)) { w.command(u, castAt(u, s, t)); u.resume = r; }
      else if (!s && u.order.type === "cast") { w.command(u, { type: "attack", target: t.id }); u.resume = r; }
    }
  }
  void ai;
}
