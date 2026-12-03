// PRNG determinístico (mulberry32) com utilitários. Toda decisão do macaco passa por aqui: mesma semente + mesmo jogo = mesma sequência.
export class Rng {
  constructor(seed) { this.s = (Number(seed) >>> 0) || 1; }
  next() {
    this.s = (this.s + 0x6D2B79F5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr.length ? arr[Math.floor(this.next() * arr.length)] : undefined; }
  /** escolhe entre pares [peso, valor] */
  weighted(pairs) {
    const tot = pairs.reduce((a, p) => a + p[0], 0);
    let r = this.next() * tot;
    for (const [w, v] of pairs) { if ((r -= w) < 0) return v; }
    return pairs[pairs.length - 1][1];
  }
}
export function seedFromString(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
