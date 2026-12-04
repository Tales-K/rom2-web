/**
 * Os raios do Lightning (efeito do cliente 0x1c) e do Prismatic Spray (0x1e), transcritos do cliente do allods2.exe (F3.3,
 * notes/visual-magias.md).
 *
 * - Criação: no quadro de lançar da unidade (0x46707e, depois do pacote 0x86 par / 0x8a), um efeito parado no ponto de lançar com
 *   0xd = 13 passos (+0xa8); o Prismatic Spray guarda todos os alvos (+0xb0, do 0x8a/0x8c), o Lightning o alvo +0x8e.
 * - Tique (0x46c1d0): quadro +0x74 em vaivém pelo contador 1..13 = 4,3,2,1,0,1,2,1,0,1,2,3,4 (fora disso fica); no fim de cada tique
 *   vtable+0x50 = 0x46d46a refaz os pontos +0x11c: do centro do efeito na tela (+0x54, +0x58 − +0x6c − +0x10) ao da unidade-alvo
 *   (+0x64, +0x68 − +0x6c − +0x10) pelo 0x4c8863 — um por alvo no Prismatic, com a cor i % 7 no byte +6 da partícula.
 * - Desenho (0x46cb7b): cada ponto com o sprite 0x1c (quadro +0x74) / 0x1e (quadro +0x74 + cor × 5) centrado no ponto (x − 8, y − 8).
 */

/** Quadro dos raios pelo contador (0x46c1d0, tipos 0x1c/0x1e); `undefined` = o quadro não muda. */
const PING: readonly number[] = [-1, 4, 3, 2, 1, 0, 1, 2, 1, 0, 1, 2, 3, 4];
export function rayFrame(cnt: number, prev: number): number {
  return cnt >= 1 && cnt <= 13 ? PING[cnt]! : prev;
}

/** Passos do efeito do cliente criado no quadro de lançar (0x46707e). */
export const RAY_STEPS = 0xd;

const ftol = Math.trunc;   // 0x582c0c

/** 0x4c8069 (thiscall; x0, y0, x1, y1, x2, y2): a parábola y = a·x² + b·x + c pelos 3 pontos, amostrada de 6 em 6 px de x0 até antes de x2
 *  (DAT_005cf9a8 = 6.0), para as listas +0x90 (x) / +0xa4 (y). */
export function parabola(xs: number[], ys: number[], x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): void {
  const s0 = x0 * x0, s1 = x1 * x1, s2 = x2 * x2;
  const det = (x1 - x0) * s2 + (x0 - x2) * s1 + (x2 - x1) * s0;
  const a = -((y1 - y0) * x2 + (y0 - y2) * x1 + (y2 - y1) * x0) / det;
  const b = ((y1 - y0) * s2 + (y0 - y2) * s1 + (y2 - y1) * s0) / det;
  const c = -((x0 * y1 - x1 * y0) * s2 + (x2 * y0 - x0 * y2) * s1 + (x1 * y2 - x2 * y1) * s0) / det;
  for (let x = x0; x < x2; x += 6) { xs.push(x); ys.push((a * x + b) * x + c); }
}

/**
 * 0x4c819d (thiscall; x0, y0, xE, yE; +0x60 = comprimento): o raio deitado de (x0, y0) a (xE, yE) — pontos de controle em t ∈ [0, 1] com
 * desvios D ∈ [−3, 3] × 0,03·comprimento sorteados (rand % 7 com o sinal alternando, aceito se |·| > 2 e o passo rand % 50 × 0,01 > 0,15,
 * até t ≥ 0,7; o último sai se t ≥ 1; fecha com t = 1, D = 0), os pontos médios entre eles e as parábolas de 3 em 3; refaz tudo se algum
 * ponto passa de 0,15·comprimento da reta.
 */
export function bolt(x0: number, y0: number, xE: number, yE: number, len: number, rand: () => number): { xs: number[]; ys: number[] } {
  for (;;) {
    const maxDev = len * 0.15, lx = xE - x0, ly = yE - y0, amp = len * 0.03;
    let sign = (rand() & 1) === 0 ? -1 : 1;
    const T = [0], D = [0];
    let t = 0, d = 0;
    do {
      const a = (rand() % 7) * sign;
      const b = (rand() % 50) * 0.01;
      if (Math.abs(a) > 2 && b > 0.15) {
        d += a;
        if (d > 3) d = 3;
        if (d < -3) d = -3;
        D.push(d);
        t += b;
        T.push(t);
        sign = -sign;
      }
    } while (t < 0.7);
    if (T[T.length - 1]! >= 1) { T.pop(); D.pop(); }
    T.push(1); D.push(0);
    const X = [x0], Y = [y0];
    X.push(T[1]! * lx + x0); Y.push(D[1]! * amp + T[1]! * ly + y0);
    for (let k = 1, i = 2; i < T.length - 1; i++, k += 2) {
      const px = T[i]! * lx + x0, py = D[i]! * amp + T[i]! * ly + y0;
      X.push((px - X[k]!) / 2 + X[k]!); Y.push((py - Y[k]!) / 2 + Y[k]!);
      X.push(px); Y.push(py);
    }
    X.push(xE); Y.push(yE);
    const xs: number[] = [], ys: number[] = [];
    for (let i = 2; i < X.length; i += 2) parabola(xs, ys, X[i - 2]!, Y[i - 2]!, X[i - 1]!, Y[i - 1]!, X[i]!, Y[i]!);
    if (ys.every(y => !(Math.abs(y - y0) > maxDev))) return { xs, ys };
  }
}

/** 0x4c8863 (thiscall; x0, y0, x1, y1, cor): o raio de (x0, y0) a (x1, y1) — 0x4c819d deitado no comprimento (_hypot) e girado pelo
 *  cosseno/seno da direção em torno do 1.º ponto; os pontos (inteiros, ftol) da lista de partículas +0x7c. */
export function rayPath(x0: number, y0: number, x1: number, y1: number, rand: () => number): [number, number][] {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  if (!(len > 0)) return [];
  const { xs, ys } = bolt(x0, y0, x0 + len, y0, len, rand);
  const c = dx / len, s = dy / len, X0 = xs[0] ?? x0, Y0 = ys[0] ?? y0;
  return xs.map((x, i) => [ftol((x - X0) * c + X0 - (ys[i]! - Y0) * s), ftol((x - X0) * s + Y0 + (ys[i]! - Y0) * c)]);
}
