/**
 * O chão queimado do cliente do allods2.exe (F3.3, notes/visual-magias.md), sem desenho: a vista (terrainmesh, worldanim, effects) usa
 * o resultado.
 *
 * - Bit 0x2000 do tile da célula no mapa do cliente (view+0x80): a célula queimada. O desenho do chão (g_400000 ~2618) troca o tile das
 *   células queimadas fora da água (classe (id & 0x1fff) >> 6 de 8 a 11) por uma cópia com os bytes não nulos da variante (x + 5·y) & 3
 *   de graphics/terrain/dirt.bmp por cima (0x452bbd); o desenho dos objetos (~4017) põe, na célula queimada, o objeto DeadObject (def
 *   +0x44 ≠ −1) no quadro 0.
 * - Lista +0xa94 (célula → estado): o chão em brasa. 0x40c0b0 soma 1 ao estado a cada tique e tira a célula no 22 (0x16); a luz sai pelo
 *   estado ÷ 2 (`emberLight`, 0x40403b) e, na água, o vapor (sprite 8, quadro estado >> 1) enquanto o estado < 0x12, só com a opção de
 *   luz DAT_005f17f0 (0x406f43 ~3978; ligada no .data do exe); na célula com objeto, logo depois do objeto, a chama da Wall of Fire
 *   (sprite 15, 11 quadros) no quadro estado / 2 (~4195, sem opção).
 * - Quem queima: a explosão da Fireball (efeito 0xd, 0x46c1d0) nas 3 × 3 células em volta — no contador 4 põe em brasa as células ainda
 *   não queimadas com objeto queimável ou água, no contador 8 queima as que não são água ou têm objeto; e a Wall of Fire (0x41c18c, área
 *   3 nova na célula) põe em brasa a célula não queimada com objeto queimável e queima a célula.
 */

export const BURNT = 0x2000;
/** 0x40c0b0: a brasa sai quando o estado chega a 0x16. */
export const EMBER_END = 0x16;
/** 0x406f43: o vapor da água em brasa enquanto o estado < 0x12. */
export const STEAM_END = 0x12;

/** Água: classe do tile (id & 0x1fff) >> 6 de 8 a 11. */
export function isWaterTile(tile: number): boolean {
  const c = (tile & 0x1fff) >> 6;
  return c >= 8 && c <= 11;
}

/** Variante da máscara dirt.bmp (32 × 32 cada) da célula queimada. */
export function burnVariant(x: number, y: number): number { return (x + y * 5) & 3; }

export class Scorch {
  readonly burnt: Uint8Array;
  /** +0xa94: célula (y·w + x) → estado */
  readonly embers = new Map<number, number>();
  /** células recém-queimadas (para a vista trocar tile e objetos) */
  onBurn: (x: number, y: number) => void = () => {};

  /**
   * @param tiles ids de tile por célula
   * @param objAt id do objeto de cenário na célula (o byte do mapa de objetos − 1), ou undefined
   * @param dead DeadObject do objeto (def +0x44), ou undefined (−1)
   */
  constructor(readonly w: number, readonly h: number, private readonly tiles: ArrayLike<number>,
    private readonly objAt: (x: number, y: number) => number | undefined, private readonly dead: (id: number) => number | undefined) {
    this.burnt = new Uint8Array(w * h);
  }

  private inside(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  isBurnt(x: number, y: number): boolean { return this.inside(x, y) && this.burnt[y * this.w + x] === 1; }
  water(x: number, y: number): boolean { return isWaterTile(this.tiles[y * this.w + x] ?? 0); }
  private burnable(x: number, y: number): boolean { const o = this.objAt(x, y); return o !== undefined && this.dead(o) !== undefined; }

  burn(x: number, y: number): void {
    if (!this.inside(x, y) || this.burnt[y * this.w + x]) return;
    this.burnt[y * this.w + x] = 1;
    this.onBurn(x, y);
  }

  private ember(x: number, y: number): void { this.embers.set(y * this.w + x, 0); }

  /** 0x46c1d0, efeito 0xd no contador `cnt` (+0x9c) na célula (cx, cy) (+0x38/+0x3c). */
  explosion(cx: number, cy: number, cnt: number): void {
    for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) {
      const x = cx + dx, y = cy + dy;
      if (!this.inside(x, y)) continue;
      if (cnt === 8) {
        if (!this.water(x, y) || this.objAt(x, y) !== undefined) this.burn(x, y);
      } else if (cnt === 4 && !this.isBurnt(x, y)) {
        if (this.burnable(x, y) || this.water(x, y)) this.ember(x, y);
      }
    }
  }

  /** 0x41c18c (param_5 = 3): a Wall of Fire chega à célula. */
  wallOfFire(x: number, y: number): void {
    if (!this.inside(x, y)) return;
    if (!this.isBurnt(x, y) && this.burnable(x, y)) this.ember(x, y);
    this.burn(x, y);
  }

  /** 0x40c0b0: um tique das brasas. */
  tick(): void {
    for (const [k, s] of this.embers) {
      if (s + 1 < EMBER_END) this.embers.set(k, s + 1); else this.embers.delete(k);
    }
  }

  /** Células em brasa com objeto: a chama (sprite 15) no quadro estado / 2 (0x406f43 ~4195). */
  flames(): { x: number; y: number; frame: number }[] {
    const out: { x: number; y: number; frame: number }[] = [];
    for (const [k, s] of this.embers) {
      const x = k % this.w, y = Math.floor(k / this.w);
      if (this.objAt(x, y) !== undefined) out.push({ x, y, frame: s >> 1 });
    }
    return out;
  }

  /** Células de água em brasa com vapor e o quadro (estado >> 1). */
  steam(): { x: number; y: number; frame: number }[] {
    const out: { x: number; y: number; frame: number }[] = [];
    for (const [k, s] of this.embers) {
      const x = k % this.w, y = Math.floor(k / this.w);
      if (s < STEAM_END && this.water(x, y)) out.push({ x, y, frame: s >> 1 });
    }
    return out;
  }
}
