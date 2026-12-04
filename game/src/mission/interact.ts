/**
 * Alvo do clique de USAR na interface (alavancas das missões 93-96 e 103). A ação em si é a ordem "use" da simulação (o pacote 0x24 do
 * cliente → 0x56d22b; a tarefa 0x56ecbc anda até a estrutura e o caso 0xf de 0x50f12c a aciona: sim/exe, F2 item 12 D1).
 */
import type { MissionHost } from "./host";

/** Estrutura "Switch" cuja pegada ou a imagem logo acima (a sprite 32x64 sobe 1 célula) contém a célula (cx, cy); devolve o id do script. */
export function switchAtCell(host: MissionHost, cx: number, cy: number): number | undefined {
  for (const [id, p] of host.switches) if (cx === p.x && (cy === p.y || cy === p.y - 1)) return id;
  return undefined;
}
