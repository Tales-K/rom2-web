/**
 * Partículas das magias presas à unidade, transcritas do cliente do allods2.exe (F3.3, notes/visual-magias.md).
 *
 * A unidade do cliente guarda em +0x130 uma lista `tipo << 16 | contador` (tipo = o efeito do cliente da magia, id × 2 + 8):
 *  - o pacote 0x88 (0x5044ba no servidor: efeito com duração começou) põe `tipo | 0xffff` (ou regrava a entrada do mesmo tipo) e o 0x89
 *    (0x504498: acabou) a tira; o efeito do cliente que chega ao alvo (0x46c1d0) também a põe (Heal 0x38 e Drain Life 0x3c com 0x20);
 *  - a cada tique a unidade (vtable+0x3c 0x46617c → vtable+0x50 0x4676de) refaz a lista de partículas +0x11c pelas entradas e desconta
 *    1 de cada contador (a 0 a entrada sai).
 * Partícula (0x4c9ba0, 8 bytes): {x, y, z: i16; sprite: u8 (projectiles.reg); quadro: u8}. O desenho da unidade (0x4632a1) põe o centro
 * do quadro em (tela x + x, tela y − relevo − altitude + y − z): z > 0 antes do corpo (atrás), z ≤ 0 depois (na frente). A lista sai
 * ordenada por y decrescente (qsort 0x583a80 com 0x4c7a79).
 */

/** Entrada da lista +0x130 da unidade do cliente. */
export interface UnitFxEntry { type: number; cnt: number }
/** Partícula (0x4c9ba0). */
export interface Particle { x: number; y: number; z: number; sprite: number; frame: number }

/** Proteções (p_fire, p_water, p_air, p_earth), Poison, Bless, Heal, Drain Life, Shield, Curse: os tipos que 0x4676de desenha. */
export const FX_PROT_FIRE = 0x10, FX_POISON = 0x14, FX_PROT_WATER = 0x18, FX_PROT_AIR = 0x22, FX_PROT_EARTH = 0x2e, FX_BLESS = 0x30,
  FX_HEAL = 0x38, FX_DRAIN = 0x3c, FX_SHIELD = 0x3e, FX_CURSE = 0x40;
/** Tipos que o efeito do cliente prende à unidade com contador 0xffff (0x46c1d0); Heal/Drain Life vão com 0x20. */
export const FX_ATTACH_PERMANENT = new Set([0x10, 0x14, 0x18, 0x22, 0x2c, 0x2e, 0x30, 0x32, 0x3e, 0x40, 0x42]);

/** rand() do CRT do exe (0x583290: MSVC, semente 1) — o cliente sorteia o ângulo e a quantidade das partículas do Heal/Drain Life. */
export function crtRand(seed = 1): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 214013) + 2531011) >>> 0; return (s >>> 16) & 0x7fff; };
}

/** 0x4c9c90: graus → radianos (fild; π ÷ 180; ×). */
function rad(deg: number): number { return deg * (Math.PI / 180); }
const ftol = Math.trunc;   // 0x582c0c (_ftol: trunca para o zero)

/** 0x4c8dd5 (thiscall; x0, y0, raio, passo): o círculo de ponto médio em +0x68, um ponto a cada `passo` passos, nos 4 quadrantes. */
export function circle(x0: number, y0: number, r: number, step: number): [number, number][] {
  const out: [number, number][] = [];
  let x = 0, y = r, d = (1 - r) * 2, c = step;
  while (y > 0) {
    if (c >= step) { out.push([x0 + x, y0 + y], [x0 - x, y0 + y], [x0 + x, y0 - y], [x0 - x, y0 - y]); c = 0; }
    c++;
    if (d < 0) {
      if ((d + y) * 2 - 1 <= 0) { x++; d = d + x * 2 + 1; } else { x++; y--; d = d + (x - y) * 2 + 2; }
    } else if (d === 0) { x++; y--; d = d + (x - y) * 2 + 2; }
    else if ((d - x) * 2 - 1 <= 0) { x++; y--; d = d + (x - y) * 2 + 2; }
    else { y--; d = d + 1 - y * 2; }
  }
  return out;
}

/** 0x4c95e4 (tamanho × 32, tipo, contador % 6): a proteção é uma partícula acima da unidade — fogo 6 px à esquerda, água 6 à direita,
 *  ar 6 acima, terra 6 abaixo (tabela de saltos 0x4c967b). */
export function protection(type: number, size: number, cnt: number): Particle {
  const dx = type === FX_PROT_FIRE ? 6 : type === FX_PROT_WATER ? -6 : 0;
  const dz = type === FX_PROT_AIR ? 6 : type === FX_PROT_EARTH ? -6 : 0;
  return { x: -dx, y: -(size * 32) - dz, z: 0, sprite: type, frame: cnt % 6 };
}

/** 0x4c92e2 (Bless) / 0x4c9463 (Curse) (tamanho × 32, 20.0, contador % 5): 5 partículas por quadrante num círculo de raio 20 a 32 px acima
 *  do centro, girando 18° por tique; o quadro 4 − i/18 faz o rastro (Bless: i = 89, 71, … 17; Curse: i = 0, 18, … 72). */
export function ring(type: number, size: number, ph: number): Particle[] {
  const out: Particle[] = [], y = -(size * 32);
  const is = type === FX_BLESS ? [89, 71, 53, 35, 17] : [0, 18, 36, 54, 72];
  for (const i of is) {
    const a = rad(i + (ph & 0xff) * 18), c = ftol(Math.cos(a) * 20), s = ftol(Math.sin(a) * 20), f = 4 - Math.trunc(i / 18);
    out.push({ x: c, y, z: s, sprite: type, frame: f }, { x: s, y, z: -c, sprite: type, frame: f },
      { x: -c, y, z: -s, sprite: type, frame: f }, { x: -s, y, z: c, sprite: type, frame: f });
  }
  return out;
}

/** 0x4c8a31 (Heal) / 0x4c8c01 (Drain Life) (lista anterior +0x11c, 16 × tamanho, 8 × tamanho, 32 × tamanho, contador): as partículas do
 *  tique anterior com quadro < 7 avançam um quadro e sobem (Heal) ou descem (Drain) ftol(32/7 + 1) = 5 px; enquanto o contador ≥ 8 nascem
 *  rand % 3 + 3 novas num ângulo rand % 360 da elipse 16 × 8 no chão (Heal) ou 32 px acima (Drain), quadro 0. */
export function rising(type: number, prev: readonly Particle[], size: number, cnt: number, rand: () => number): Particle[] {
  const a = size << 4, b = size << 3, c = size << 5, out: Particle[] = [];
  const step = ftol(c / 7 + 1);
  for (const p of prev) {
    if (p.sprite !== type || p.frame >= 7) continue;
    out.push({ ...p, frame: p.frame + 1, y: type === FX_HEAL ? p.y - step : p.y + step });
  }
  if ((cnt & 0xffff) < 8) return out;
  const n = (rand() % 3) + 3;
  for (let i = 0; i < n; i++) {
    const ang = rad(rand() % 360);
    out.push({ x: ftol(Math.cos(ang) * a), y: type === FX_HEAL ? 0 : -c, z: ftol(Math.sin(ang) * b), sprite: type, frame: 0 });
  }
  return out;
}

/** 0x4c9144 (Shield: 11 × tamanho, R = 28 × tamanho, r = 16 × tamanho, contador % 90): os dois meridianos girando (0x4c8f9c, ph × 4°) e
 *  dois anéis à altura 11 ± h, h = ftol(|ph/45 − 1| × R), raio ftol(sen(acos(h/R)) × r), um ponto a cada 2k passos, quadro k = 4 − |ph − 45|/9. */
export function shield(size: number, ph: number): Particle[] {
  const p3 = size * 11, R = size * 28, r = size * 16, out: Particle[] = [];
  // 0x4c8f9c (x0 = 0, y0 = 0, p3, R, r, ph × 4°)
  const ratio = Math.fround(R / r), ang = rad((ph & 0xff) << 2), co = Math.cos(ang), si = Math.sin(ang), f5 = 5 / R;
  for (const [px, py] of circle(0, 0, ftol(r), 4)) {
    const lx = ftol(px * co), lz = ftol(px * si), ly = -ftol(py * ratio), fr = Math.abs(4 - ftol(Math.abs(py) * f5));
    out.push({ x: lx, y: ly, z: p3 + lz, sprite: FX_SHIELD, frame: fr }, { x: -lz, y: ly, z: p3 + lx, sprite: FX_SHIELD, frame: fr });
  }
  const h = ftol(Math.abs(((ph & 0xff) * (1 / 45) - 1) * R));
  const rho = ftol(Math.sin(Math.acos(h / R)) * r);
  const k = 4 - Math.trunc(Math.abs((ph & 0xff) - 45) / 9);
  for (const [px, pz] of circle(0, 0, rho, k * 2)) {
    out.push({ x: px, y: -(p3 + h), z: pz, sprite: FX_SHIELD, frame: k & 0xff }, { x: px, y: -(p3 - h), z: pz, sprite: FX_SHIELD, frame: k & 0xff });
  }
  return out;
}

/** 0x4676de (fastcall; unidade do cliente): um tique — refaz as partículas pelas entradas de `list` (tamanho = vtable+0x20), desconta os
 *  contadores e tira as entradas que chegam a 0. Devolve a lista nova +0x11c (ordenada por y decrescente). */
export function unitFxTick(list: UnitFxEntry[], prev: readonly Particle[], size: number, rand: () => number): Particle[] {
  let out: Particle[] = [];
  for (let i = 0; i < list.length;) {
    const e = list[i]!;
    switch (e.type) {
      case FX_PROT_FIRE: case FX_PROT_WATER: case FX_PROT_AIR: case FX_PROT_EARTH: out.push(protection(e.type, size, e.cnt)); break;
      case FX_POISON: out.push({ x: 0, y: -(size << 5), z: 0, sprite: FX_POISON, frame: e.cnt % 6 }); break;   // 0x4c96ae
      case FX_BLESS: case FX_CURSE: out = out.concat(ring(e.type, size, e.cnt % 5)); break;
      case FX_HEAL: case FX_DRAIN: out = out.concat(rising(e.type, prev, size, e.cnt, rand)); break;
      case FX_SHIELD: out = out.concat(shield(size, e.cnt % 90)); break;
      default:
    }
    e.cnt = (e.cnt - 1) & 0xffff;
    if (e.cnt === 0) list.splice(i, 1); else i++;
  }
  return out.map((p, i) => [p, i] as const).sort((a, b) => b[0].y - a[0].y || a[1] - b[1]).map(([p]) => p);
}

/** Pacote 0x88 (0x40d9b2): `tipo | 0xffff` na entrada do tipo (ou uma nova); 0x46c1d0 no Heal/Drain Life: `tipo | 0x20`. */
export function fxAttach(list: UnitFxEntry[], type: number, cnt = 0xffff): void {
  const e = list.find(x => x.type === type);
  if (e) e.cnt = cnt; else list.push({ type, cnt });
}
/** Pacote 0x89: tira a primeira entrada do tipo. */
export function fxDetach(list: UnitFxEntry[], type: number): void {
  const i = list.findIndex(x => x.type === type);
  if (i >= 0) list.splice(i, 1);
}
