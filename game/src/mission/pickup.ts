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

/** Texto do aviso depois de recolher um saco: "Picked up 500 gold, Crown piece" (undefined se o saco estava vazio). */
export function pickupText(e: { gold: number; items?: string[] }, itemName: (id: string) => string): string | undefined {
  const parts: string[] = [];
  if (e.gold > 0) parts.push(`${e.gold} gold`);
  const count = new Map<string, number>();
  for (const id of e.items ?? []) count.set(id, (count.get(id) ?? 0) + 1);
  for (const [id, n] of count) parts.push(n > 1 ? `${itemName(id)} x${n}` : itemName(id));
  return parts.length ? `Picked up ${parts.join(", ")}` : undefined;
}

/**
 * Tecla P ("pickup all sacks (for heroes only)"; exe 0x419f2a: comando 0x13 para cada unidade selecionada que seja herói, depois a voz de "pegar").
 * O servidor decide o trajeto; aqui o herói vai de saco em saco, sempre o mais próximo do que está, dentro de `radius` células [est: o original
 * não recolhe todos — "Players may run into some difficulty picking up bags", README]. A fila é cancelada por qualquer outra ordem do jogador.
 */
export class PickupAllQueue {
  private cells: { x: number; y: number }[] = [];
  private unitId = 0;
  private issued: { x: number; y: number } | null = null;

  get active(): boolean { return this.cells.length > 0 || this.issued !== null; }
  cancel(): void { this.cells = []; this.unitId = 0; this.issued = null; }

  /** Monta a fila e dá a primeira ordem; devolve quantos sacos há ao alcance. */
  start(world: World, hero: Unit, give: (o: { type: "pickup"; x: number; y: number }) => void, radius = 12): number {
    this.cancel();
    const near = world.loot.filter(l => Math.hypot(l.x - hero.cx, l.y - hero.cy) <= radius && (l.gold > 0 || l.items.length > 0));
    const order: { x: number; y: number }[] = [];
    let at = { x: hero.cx, y: hero.cy };
    while (near.length) {
      let bi = 0, bd = Infinity;
      near.forEach((l, i) => { const d = Math.hypot(l.x - at.x, l.y - at.y); if (d < bd) { bd = d; bi = i; } });
      const [s] = near.splice(bi, 1);
      order.push({ x: s!.x, y: s!.y }); at = { x: s!.x, y: s!.y };
    }
    if (!order.length) return 0;
    const total = order.length;
    this.cells = order; this.unitId = hero.id;
    this.next(world, hero, give);
    return total;
  }

  /** a cada quadro: quando o herói termina um saco, vai ao seguinte */
  step(world: World, give: (o: { type: "pickup"; x: number; y: number }) => void): void {
    if (!this.active) return;
    const hero = world.get(this.unitId);
    if (!hero || !hero.alive) { this.cancel(); return; }
    const t = hero.order.type;
    if (t === "pickup") return;
    if (t !== "none" || !this.issued) { if (t !== "none") { this.cancel(); return; } }
    this.issued = null;
    this.next(world, hero, give);
  }

  private next(world: World, hero: Unit, give: (o: { type: "pickup"; x: number; y: number }) => void): void {
    while (this.cells.length) {
      const c = this.cells.shift()!;
      if (!world.loot.some(l => l.x === c.x && l.y === c.y)) continue;
      this.issued = c;
      give({ type: "pickup", x: c.x, y: c.y });
      return;
    }
    this.cancel();
    void hero;
  }
}
