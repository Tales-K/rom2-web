/**
 * O mapa de luz do cliente do allods2.exe (F3.3, notes/visual-magias.md), transcrito sem desenho: a vista usa o resultado.
 *
 * A cada quadro (0x406f43 → 0x40403b):
 *  1. a luz por vértice view+0xa8 volta a 0xff (sem luz) e recebe, por cima uma da outra (atribuição, não mínimo), as luzes das
 *     estruturas (vtable+0x40 = 0x462386; unidades e outros objetos não têm), dos efeitos do cliente (0x46d0ef) e do chão em brasa
 *     (+0xa94, o fogo que a explosão da Fireball deixa), e a Wall of Fire pisca (0x404a2a); as luzes só se escrevem com a opção de luz
 *     DAT_005f17f0 (0x40631e);
 *  2. 0x404a2a faz a sombra por célula view+0xb0 dos sprites (unidades, objetos, sombras: o 3.º argumento do desenho vtable+0x28):
 *     o ambiente DAT_006226c4 >> 2 (0xe de dia … 0x20 de noite, 0x474d98 = `lightParamsAt(...).b`), Light → 0, Darkness → 0xc, e a
 *     célula com algum canto aceso = min(ambiente >> 2, Σ (canto − 0x20, ≥ 0; canto sem luz = o ambiente) >> 4);
 *  3. com alguma luz (+0x108 > 0) e a opção, o chão de cada célula com canto aceso é redesenhado com a luz do vértice
 *     min(L do relevo, luz) (0x405cf4; L = a luz do relevo +0x18, menor = mais claro).
 * O nível de sombra k do sprite escolhe a paleta k de 16 (0x42339e caso 2): cor × 2·(16 − k)/16.
 * Light/Darkness também gravam o L do relevo nos 4 cantos da célula: 0 / 0x50 (0x404910).
 */

/** Sem luz no vértice. */
export const NO_LIGHT = 0xff;

/** Luz por vértice (w + 1) × (h + 1) do mapa inteiro (o exe guarda só a vista com 3 células de borda; aqui, o mapa). */
export class VertexLight {
  readonly v: Uint8Array;
  /** número de luzes escritas (+0x108): sem nenhuma, o chão não é redesenhado */
  count = 0;
  /** índices dos vértices escritos desde o último `clear` (a malha do terreno refaz só os blocos deles) */
  readonly touched: number[] = [];
  constructor(readonly w: number, readonly h: number) { this.v = new Uint8Array((w + 1) * (h + 1)).fill(NO_LIGHT); }
  clear(): void {
    if (this.touched.length < 4096) for (const i of this.touched) this.v[i] = NO_LIGHT;
    else this.v.fill(NO_LIGHT);
    this.count = 0; this.touched.length = 0;
  }
  at(x: number, y: number): number { return x < 0 || y < 0 || x > this.w || y > this.h ? NO_LIGHT : this.v[y * (this.w + 1) + x]!; }
  set(x: number, y: number, val: number): void {
    if (x < 0 || y < 0 || x > this.w || y > this.h) return;
    const i = y * (this.w + 1) + x;
    this.v[i] = val & 0xff;
    this.count++;
    this.touched.push(i);
  }
}

/** 0x40631e (thiscall; vista, célula x, y, raio, valor): os vértices (x + 1 + i | x − i, y + 1 + j | y − j) com i² + j² < raio·(raio + 1)
 *  (1 no raio 0; a tabela 0x6218c0 = i² + j², 0x470000+) recebem o valor. */
export function addLight(m: VertexLight, cx: number, cy: number, r: number, val: number): void {
  const lim = r === 0 ? 1 : r * (r + 1);
  for (let i = 0; i <= r; i++) for (let j = 0; j <= r; j++) {
    if (i * i + j * j >= lim) continue;
    m.set(cx + 1 + i, cy + 1 + j, val); m.set(cx + 1 + i, cy - j, val);
    m.set(cx - i, cy + 1 + j, val); m.set(cx - i, cy - j, val);
  }
}

/** 0x462386: valor da luz da estrutura (LightPulse p do structures.reg, def +0x98) no tique da vista t (+0xa88): 0x20 sem pulso;
 *  senão um triângulo 0x20 − p/2 … 0x20 + p/2 de período 2p. */
export function structureLightValue(pulse: number, t: number): number {
  if (pulse === 0) return 0x20;
  const q = Math.trunc(pulse / 2), m = t % pulse;
  return t % (pulse << 1) < pulse ? 0x20 - q + m : 0x20 + q - m;
}

/** 0x462386 (estrutura com LightRadius R > 0, def +0x94, e vida +0x104 > 0): os vértices x de x1 − 1 + R a x2 + R e y de y1 − 1 + R a
 *  y2 + R (x1..x2 × y1..y2 = as células da estrutura, +0x40..+0x4c; assim como está no exe — com R = 1, os vértices dela). */
export function structureLight(m: VertexLight, x1: number, y1: number, x2: number, y2: number, radius: number, pulse: number, t: number): void {
  if (radius === 0) return;
  const val = structureLightValue(pulse, t);
  for (let x = x1 - 1 + radius; x <= x2 + radius; x++) for (let y = y1 - 1 + radius; y <= y2 + radius; y++) m.set(x, y, val);
}

/** 0x46d0ef, tipo 0xd (fireexpl): [raio, valor] pelo quadro +0x74. */
export function explosionLight(frame: number): [number, number] {
  switch (frame) {
    case 0: return [1, 0x10];
    case 1: return [2, 8];
    case 4: return [3, 8];
    case 5: return [3, 0x10];
    case 6: return [3, 0x18];
    case 7: return [3, 0x20];
    case 8: return [3, 0x28];
    case 9: case 10: return [3, 0x2e];
    default: return [3, 0];
  }
}

/** 0x46d0ef (vtable+0x40 do efeito do cliente; célula +0x38/+0x3c): Fire Arrow 10, Ice Missile 0x12 e Stone Missile 0x28 raio 0 valor
 *  0x10; Fireball 0xc raio 1 valor 0x10; a explosão 0xd pelo quadro (`explosionLight`); os raios 0x1c/0x1e põem quadro × 10 nos 4 cantos
 *  da célula de cada ponto (`rayCells`). Os outros não acendem. */
export function effectLight(m: VertexLight, type: number, cx: number, cy: number, frame: number, rayCells?: readonly [number, number][]): void {
  switch (type) {
    case 10: case 0x12: case 0x28: addLight(m, cx, cy, 0, 0x10); break;
    case 0xc: addLight(m, cx, cy, 1, 0x10); break;
    case 0xd: { const [r, v] = explosionLight(frame); addLight(m, cx, cy, r, v); break; }
    case 0x1c: case 0x1e:
      for (const [x, y] of rayCells ?? []) {
        const v = (frame * 10) & 0xff;
        m.set(x, y, v); m.set(x + 1, y, v); m.set(x, y + 1, v); m.set(x + 1, y + 1, v);
      }
      break;
    default:
  }
}

/** 0x40403b: valor da luz do chão em brasa (+0xa94) pelo estado ÷ 2 (raio 1; −1 = não acende). */
export function emberLight(state: number): number {
  return [0x24, 0x18, 0xc, 0, 0xc, 0, 0xc, 0, 0x14, 0x1c, 0x24][state >> 1] ?? -1;
}

/** 0x404a2a: a Wall of Fire (bit 8 da máscara de áreas) acende a célula com raio 1 e o valor 0 ou 0xc, piscando por |t/2 + x·y| % 5. */
export function wallOfFireLight(m: VertexLight, cx: number, cy: number, t: number): void {
  addLight(m, cx, cy, 1, (Math.abs(Math.trunc(t / 2) + cx * cy) % 5 & 1) === 0 ? 0 : 0xc);
}

/** Bits da máscara de áreas por célula (view+0xa08): 1 << id da magia (0x41c18c). */
export const AREA_WALL_OF_FIRE = 1 << 3, AREA_DARKNESS = 1 << 14, AREA_LIGHT = 1 << 15;

/**
 * 0x404a2a: a sombra por célula (w × h; maior = mais escuro) com o ambiente `amb` = DAT_006226c4. `areas(x, y)` = a máscara de áreas
 * da célula (só Light/Darkness contam aqui; a Wall of Fire já acendeu os vértices).
 */
export function cellShade(m: VertexLight, amb: number, areas?: (x: number, y: number) => number): Uint8Array {
  const { w, h } = m, out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = cellShadeAt(m, amb, areaShade(amb, areas?.(x, y) ?? 0), x, y);
  return out;
}

/** O nível da célula sem luz nos cantos: o ambiente >> 2, Light → 0, Darkness → 0xc (0x404a2a grava Light e depois Darkness). */
export function areaShade(amb: number, mask: number): number {
  return mask & AREA_DARKNESS ? 0xc : mask & AREA_LIGHT ? 0 : amb >> 2;
}

/** 0x404a2a, uma célula: com algum canto aceso, min(ambiente >> 2, Σ (canto − 0x20, ≥ 0; o canto sem luz vale o ambiente) >> 4); senão
 *  `base` (o nível das áreas, `areaShade`). */
export function cellShadeAt(m: VertexLight, amb: number, base: number, x: number, y: number): number {
  const a = m.at(x, y), b = m.at(x + 1, y), c = m.at(x, y + 1), d = m.at(x + 1, y + 1);
  if (a === NO_LIGHT && b === NO_LIGHT && c === NO_LIGHT && d === NO_LIGHT) return base;
  const v = (q: number) => (q === NO_LIGHT ? amb : Math.max(0, q - 0x20));
  return Math.min(amb >> 2, (v(a) + v(b) + v(c) + v(d)) >> 4);
}

/** 0x405cf4: a luz do vértice do chão redesenhado = min(L do relevo, luz); sem luz no vértice, o L. */
export function terrainVertexLight(L: number, light: number): number {
  return light === NO_LIGHT ? L : Math.min(L, light);
}

/** 0x404910: Light → 0 e Darkness → 0x50 no L do relevo dos 4 cantos da célula (o efeito permanente das duas magias no chão). */
export function areaReliefLight(mask: number): number | undefined {
  if (mask & AREA_DARKNESS) return 0x50;   // o exe grava Light primeiro e Darkness depois: com as duas, fica 0x50
  if (mask & AREA_LIGHT) return 0;
  return undefined;
}

/** 0x42339e caso 2 (16 paletas): o fator de cor do nível de sombra k = 2·(16 − k)/16 (preso a 255 no canal). */
export function shadeFactor(k: number): number { return (2 * (16 - k)) / 16; }
