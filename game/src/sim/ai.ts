/**
 * O que sobrou do motor antigo da IA depois da porta do pensamento (etapa 9: sim/exe/think.ts, tasks.ts, orders.ts — grupos, tarefas
 * por unidade e ordens do cliente/script, 1×/s): só `guardRadius`, a regra do raio do Guard (AI_GroupCmd_Guard 0x5709d9 → 0x57026e),
 * usada pelos testes. O `legacyThink` (e com ele `pickOffensive`/`castAt`) saiu com o fim do item 12 da F2: todas as ordens do lado
 * humano são o exe (`clientOrder`); vagar não tem ordem do cliente (0x5708ff só é chamado pelo despachante do script, 0x577cee).
 */
import { MINIMAL_GUARD_RANGE } from "./world";

/** Raio de guarda do GRUPO [exe 0x5709d9 → 0x57026e → 0x56f850]: a geometria do grupo dá `max(distância ao centroide + scanRange)`
 *  de cada unidade (`grupo+0x3c +0x2c`; unidade sozinha = o próprio scanRange, `+0xa5` = visão truncada); o comando Guard sobe isso
 *  até o parâmetro (> 0) ou, sem parâmetro, até MinimalGuardRange (8). Ex.: Skrakan (visão 7,84) → max(7, 8) = 8; um monstro de visão
 *  10 guarda 10. O raio da UNIDADE (5, `UNIT_GUARD_RADIUS`) é outro: só vale para o Wimpy e a fuga. */
export function guardRadius(r: number | undefined, sight = 0): number {
  const scan = Math.max(0, Math.floor(sight));
  return r && r > 0 ? Math.max(r, scan) : Math.max(MINIMAL_GUARD_RANGE, scan);
}
