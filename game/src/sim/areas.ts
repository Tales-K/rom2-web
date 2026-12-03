/**
 * Forma das áreas de magia do allods2.exe (notes/combat-formulas.md §4). Só geometria, sem estado: o `World` usa estas células.
 * - direção 0..7 (0 N, 1 NE, 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW) [exe 0x556b2c];
 * - parede de 10 células (2 fileiras de 5) ou 9 em diagonal [exe 0x5182b6, tabelas 0x5f8400/0x5f84a8];
 * - campo persistente: |dx|+|dy| ≤ r+1 dentro do quadrado r [exe 0x5183a2];
 * - explosão instantânea: quadrado r [exe 0x518833];
 * - Acid Stream: 6 passos que se abrem (1, 3, 5, 7, 9, 0 células) [exe 0x51806c, tabelas 0x5f8550/0x5f8928];
 * - Blizzard: 32 pulsos em (rand(5)−2, rand(5)−2) [exe 0x518143].
 */

export type Off = [number, number];

/** Direção do exe (0..7) de quem lança para o alvo [exe 0x556b2c]: 16 setores (|dx| vs 2|dy|), d8 = ((s16 + (s16 > 0)) >> 1) & 7. */
export function exeDir8(dx: number, dy: number): number {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  let s: number;
  if (dx > 0) {
    if (dy > 0) s = ax > ay ? (ax > 2 * ay ? 4 : 5) : (ay > 2 * ax ? 7 : 6);
    else s = ax > ay ? (ax > 2 * ay ? 3 : 2) : (ay > 2 * ax ? 0 : 1);
  } else {
    if (dy > 0) s = ax > ay ? (ax > 2 * ay ? 0xb : 0xa) : (ay > 2 * ax ? 8 : 9);
    else s = ax > ay ? (ax > 2 * ay ? 0xc : 0xd) : (ay > 2 * ax ? 0xf : 0xe);
  }
  return ((s + (s ? 1 : 0)) >> 1) & 7;
}

const WALL_STRAIGHT: Off[] = [[-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0]];
const WALL_DIAG: Off[] = [[-2, 2], [-1, 1], [0, 0], [1, -1], [2, -2], [-1, 2], [0, 1], [1, 0], [2, -1]];
const ACID_STRAIGHT: Off[][] = [
  [[0, 0]], [[-1, 1], [0, 1], [1, 1]], [[-1, 2], [-1, 2], [0, 2], [1, 2], [2, 2]], // passo 2 repete (−1,2) no exe (sem (−2,2))
  [[-3, 3], [-2, 3], [-1, 3], [0, 3], [1, 3], [2, 3], [3, 3]],
  [[-4, 4], [-3, 4], [-2, 4], [-1, 4], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4]], [],
];
const ACID_DIAG: Off[][] = [
  [[0, 0]], [[1, 0], [0, 1]], [[2, 0], [1, 1], [0, 2]], [[3, 0], [2, 1], [1, 2], [0, 3]],
  [[4, 0], [3, 1], [2, 2], [1, 3], [0, 4]], [[5, 0], [4, 1], [3, 2], [2, 3], [1, 4], [0, 5]],
];

/** Transformação por direção [exe 0x517ec3]: pares (tabela reta/diagonal, transposta, sx, sy). */
function orient(straight: Off[], diag: Off[], dir: number): Off[] {
  const map = (t: Off[], tr: boolean, sx: number, sy: number): Off[] => t.map(([a, b]) => tr ? [sx * b, sy * a] : [sx * a, sy * b]);
  switch (dir & 7) {
    case 0: return map(straight, false, 1, -1);
    case 1: return map(diag, false, 1, -1);
    case 2: return map(straight, true, 1, 1);
    case 3: return map(diag, false, 1, 1);
    case 4: return map(straight, false, -1, 1);
    case 5: return map(diag, false, -1, 1);
    case 6: return map(straight, true, -1, 1);
    default: return map(diag, false, -1, -1);
  }
}

export function wallOffsets(dir: number): Off[] { return orient(WALL_STRAIGHT, WALL_DIAG, dir); }
export function acidSteps(dir: number): Off[][] { return ACID_STRAIGHT.map((s, i) => orient(s, ACID_DIAG[i]!, dir)); }
export function squareOffsets(r: number): Off[] {
  const o: Off[] = [];
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) o.push([dx, dy]);
  return o;
}
export function diamondOffsets(r: number): Off[] { return squareOffsets(r).filter(([dx, dy]) => Math.abs(dx) + Math.abs(dy) <= r + 1); }

/** Células (absolutas, sem repetição) de uma área: "square" | "diamond" | "wall". */
export function areaCells(shape: "square" | "diamond" | "wall", cx: number, cy: number, r: number, dir = 0): Off[] {
  const offs = shape === "wall" ? wallOffsets(dir) : shape === "square" ? squareOffsets(r) : diamondOffsets(r);
  const seen = new Set<string>(), out: Off[] = [];
  for (const [dx, dy] of offs) {
    const k = `${cx + dx},${cy + dy}`;
    if (seen.has(k)) continue;
    seen.add(k); out.push([cx + dx, cy + dy]);
  }
  return out;
}

/** Blizzard: 32 pulsos, um a cada 3 tiques do exe [exe 0x51806c]. */
export const BLIZZARD_PULSES = 32;
/** Intervalo dos pulsos das áreas progressivas, em tiques do exe. */
export const PULSE_EXE_TICKS = 3;
