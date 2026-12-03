/**
 * Grupos de seleção (Ctrl+1..9 salva, 1..9 restaura, Alt+1..9 restaura e centraliza, Shift+1..9 acrescenta, Ctrl+Shift+1..9 multigrupo).
 * Sem PixiJS (testável). Mesma estrutura do exe (allods2.exe 0x4164cd/0x416571/0x41644e/0x416615): cada unidade guarda uma MÁSCARA de grupos
 * (+0x88; bit n = pertence ao grupo n):
 *  - Ctrl+n (0x4164cd): quem tem o bit n o perde; as unidades selecionadas (do jogador) passam a ter SÓ o bit n (`41eb80`: máscara = 1<<n);
 *  - Ctrl+Shift+n (0x416571): igual, mas as selecionadas ganham o bit n sem perder os outros (`41ebb0`: máscara |= 1<<n) — multigrupo;
 *  - n (0x41644e): seleciona quem tem o bit n e DESSELECIONA o resto (com Shift apertado o resto continua selecionado: "Shift+n acrescenta");
 *  - Alt+n (0x416615): seleciona quem tem o bit n (desseleciona o resto) e centraliza a vista na média das posições.
 * Também a seleção múltipla da cena: `SelectionSet` (Shift+clique inclui/retira; E seleciona todos os mercenários).
 */
export type GroupSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export class GroupBook {
  /** máscara de grupos por id de unidade (só entram as que têm algum bit) */
  private masks = new Map<number, number>();

  maskOf(id: number): number { return this.masks.get(id) ?? 0; }
  has(id: number, n: number): boolean { return (this.maskOf(id) & (1 << n)) !== 0; }
  /** ids que pertencem ao grupo n */
  members(n: number): number[] { return [...this.masks].filter(([, m]) => (m & (1 << n)) !== 0).map(([id]) => id); }

  /** Ctrl+n / Ctrl+Shift+n: `selected` = ids das unidades do jogador selecionadas */
  save(n: number, selected: readonly number[], multi = false): void {
    for (const [id, m] of [...this.masks]) this.setMask(id, m & ~(1 << n));
    for (const id of selected) this.setMask(id, multi ? this.maskOf(id) | (1 << n) : 1 << n);
  }

  /** n / Shift+n / Alt+n: ids a selecionar (`own` = unidades do jogador vivas, na ordem da lista). `add` = Shift (mantém a seleção atual). */
  restore(n: number, own: readonly number[], current: readonly number[] = [], add = false): number[] {
    const inGroup = own.filter(id => this.has(id, n));
    if (!add) return inGroup;
    return [...new Set([...current, ...inGroup])];
  }

  private setMask(id: number, m: number): void { if (m) this.masks.set(id, m); else this.masks.delete(id); }

  /** para o save: pares [id, máscara] */
  snapshot(): [number, number][] { return [...this.masks]; }
  load(v: unknown): void {
    this.masks.clear();
    if (!Array.isArray(v)) return;
    for (const p of v) if (Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[1] !== 0) this.masks.set(p[0], p[1] & 0x3fe);
  }
}

/** Média das posições (em células; Alt+n centraliza a vista aí: 0x416615 soma x>>8 e y>>8 e divide pelo número de selecionados). */
export function centroid(points: readonly { x: number; y: number }[]): { x: number; y: number } | undefined {
  if (!points.length) return undefined;
  let x = 0, y = 0;
  for (const p of points) { x += p.x; y += p.y; }
  return { x: x / points.length, y: y / points.length };
}

/**
 * Seleção do jogador: `primary` = unidade que o painel mostra e que lança magia/usa itens (a "ativa" da cena), `others` = as demais
 * selecionadas (as ordens vão para todas). Mantém a ordem de inserção. Funções puras sobre ids para ser testável.
 */
export class SelectionSet {
  private ids: number[] = [];
  get list(): readonly number[] { return this.ids; }
  get primary(): number | undefined { return this.ids[0]; }
  get size(): number { return this.ids.length; }
  has(id: number): boolean { return this.ids.includes(id); }
  set(ids: readonly number[]): void { this.ids = [...new Set(ids)]; }
  clear(): void { this.ids = []; }
  /** Shift+clique: inclui ou retira (o que ficou é devolvido) */
  toggle(id: number): boolean {
    const i = this.ids.indexOf(id);
    if (i >= 0) { this.ids.splice(i, 1); return false; }
    this.ids.push(id);
    return true;
  }
  add(id: number): void { if (!this.ids.includes(id)) this.ids.push(id); }
  /** tira as que não passam no filtro (mortas, saíram do grupo) */
  prune(keep: (id: number) => boolean): void { this.ids = this.ids.filter(keep); }
  /** o `id` passa a ser a primeira (primária) sem perder as outras */
  promote(id: number): void { if (this.has(id)) this.ids = [id, ...this.ids.filter(x => x !== id)]; }
}

/**
 * Células de destino para uma ordem de mover a várias unidades: a primeira vai ao ponto, as outras às livres mais próximas (espiral),
 * sem repetir. `free(x, y)` diz se a célula é transitável.
 */
export function spreadTargets(cx: number, cy: number, count: number, free: (x: number, y: number) => boolean): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const used = new Set<string>();
  for (let r = 0; out.length < count && r < 12; r++) {
    for (let dy = -r; dy <= r && out.length < count; dy++) {
      for (let dx = -r; dx <= r && out.length < count; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx, y = cy + dy, k = `${x},${y}`;
        if (used.has(k) || !free(x, y)) continue;
        used.add(k); out.push({ x, y });
      }
    }
  }
  while (out.length < count) out.push({ x: cx, y: cy });
  return out;
}
