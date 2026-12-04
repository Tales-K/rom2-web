/**
 * Pegar item do chão pela interface (clique no saco / cursor "pickup"): regra única usada pelo clique e pelo cursor da MissionScene.
 * O saco (`World.loot`) ocupa a célula onde a unidade morreu / onde o script largou o item (missões 80 coroa, 91 ingrediente, 102 amuleto, 92-96
 * prêmios dos santuários). Antes só valia se o clique caísse numa célula sem nenhuma unidade "pickável" por perto: a caixa de acerto das unidades
 * (view.pick, 12-28 px de meia-largura) engolia o clique e o herói atacava o orc ao lado em vez de recolher a coroa do xamã morto no meio do bando.
 * Agora o saco tem prioridade sobre a unidade pickada, a menos que alguém esteja EM CIMA do saco (aí o clique é nessa unidade).
 */
import type { Unit, World } from "../sim/world";

export type Sack = World["loot"][number];

/** O saco que um clique na célula (cx, cy) recolhe para `actor` (o herói ou o aliado comandado); undefined se não há saco ou há outra unidade sobre ele. */
export function sackAtCell(world: World, cx: number, cy: number, actor?: Unit): Sack | undefined {
  const sack = world.loot.find(l => l.x === cx && l.y === cy);
  if (!sack) return undefined;
  const on = world.unitAtCell(cx, cy);
  return on && on !== actor && on.active ? undefined : sack;
}

/** O aviso do ouro no cliente (comando 0x67, 0x4149b3..0x414a61): com o +0x3c novo acima do guardado e o +0xe do pacote 0 (Sack_PickupAll
 *  0x5108fa e o #create Gold mandam 0 a Cheat_CreateGold 0x516238), `sprintf("%s %d %s", main.txt 88, novo − guardado, 89)` na lista do
 *  console (Client_ShowMessage, 3000 ms, a cor de [0x5f17f8]). */
export function pickupGoldText(n: number, main?: readonly string[]): string {
  return `${main?.[88] ?? "Picked up"} ${n | 0} ${main?.[89] ?? "gold"}`;
}

/** O aviso do item no cliente (0x411774..0x41184x): a pilha da lista de itens com o bit 0x40 de +8 (apagado ao avisar) dá `"%s %s"`
 *  (main.txt 85, o nome pelo id +6 em 0x622640) se a pilha (+0x10) é ≤ 1, senão `"%s %s (%s %d %s)"` (85, o nome, 86 "now", a pilha,
 *  87 "pieces"); mesma lista, 3000 ms. */
export function pickupItemText(name: string, stack: number, main?: readonly string[]): string {
  const a = main?.[85] ?? "Picked up";
  return stack < 2 ? `${a} ${name}` : `${a} ${name} (${main?.[86] ?? "now"} ${stack} ${main?.[87] ?? "pieces"})`;
}

/** O tempo dos dois avisos (0xbb8 em 0x414a3d e no aviso do item). */
export const PICKUP_MESSAGE_MS = 3000;
