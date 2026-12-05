/**
 * L1 — o ponto de partida e o voo dos efeitos de lançamento do cliente (exe 0x46707e cria, 0x46c1d0 anda um passo por tique). Puro (sem
 * Pixi), para mission/effects.ts e launch_test.ts. Unidades do exe: posições em 1/256 de célula (8 por px).
 *
 *  - def: DAT_00622978[unidade+0x24], o mapa por ID do units.reg. O herói (tipo 0x20..0x3f) usa o def do humano da pasta do sprite
 *    (0x46a0cd põe 1, 0x46a215 troca pelo nome +0x1c8): `HERO_DEF`.
 *  - partida: com ShootOffset (def+0x108, 8 pares) e fora do Teleport 0x36, +0x5c + (SO[i] − CenterX)·8 e +0x60 + (SO[i + 1] − CenterY)·8,
 *    i = (+0x70 − 8) & 0xe (+0x70 − 8 = a direção 0..15 do sprite, `Unit.dir`); sem ele, +0x5c − CenterX + (SelX2 − SelX1)/2 e
 *    +0x60 − CenterY + (SelY2 − SelY1)/2 (o exe mistura px com 1/256 aqui: dá 6 px à esquerda e 7 acima do centro).
 *  - passos +0xa8: a distância (√(dx² + dy²) de +8/+0xc de quem lança ao destino, truncada) / 200 para 10, 0x12, 0x28; / 0x180 para
 *    0xc; 13 para os raios 0x1c/0x1e; 0x15 no 0x36; 1 em 0x38/0x3c; 0 no resto.
 *  - passo: (destino − posição) / passos restantes (divisão inteira do C), e os restantes − 1; o destino é refeito a cada tique quando é
 *    uma unidade (+0x5c/+0x60 dela). Com 0 restantes, 0x46c1d0 devolve 0 e o efeito sai.
 */

/** 0x46a215: o ID do def do herói pelo nome da pasta (`hero_<nome>` no units.json). */
export const HERO_DEF: Readonly<Record<string, string>> = {
  unarmed: "1", unarmed_: "2", swordsman: "3", swordsman_: "4", swordsman2h: "5", axeman: "7", axeman_: "8", axeman2h: "9",
  clubman: "10", clubman_: "11", pikeman: "12", pikeman_: "13", archer: "14", bowman: "14", xbowman: "15", mage_st: "24", mage: "23",
};

/** A chave do def (units.json) do tipo de unidade `kind`: o herói vai ao humano da mesma pasta. */
export function defKind(kind: string): string {
  return kind.startsWith("hero_") ? HERO_DEF[kind.slice(5)] ?? kind : kind;
}

export interface LaunchDef {
  ShootOffset?: number[]; CenterX?: number; CenterY?: number;
  SelectionX1?: number; SelectionX2?: number; SelectionY1?: number; SelectionY2?: number;
}

/** 0x46707e: a partida (1/256 de célula) de quem está no centro (cx, cy) (1/256), virado para `dir` (0..15, `Unit.dir`). */
export function launchPoint(cx: number, cy: number, dir: number, def: LaunchDef | undefined, type = 0): [number, number] {
  if (!def) return [cx, cy];
  const CX = def.CenterX ?? 0, CY = def.CenterY ?? 0, so = def.ShootOffset;
  if (!so?.length || type === 0x36) {
    return [cx - CX + Math.trunc(((def.SelectionX2 ?? 0) - (def.SelectionX1 ?? 0)) / 2),
      cy - CY + Math.trunc(((def.SelectionY2 ?? 0) - (def.SelectionY1 ?? 0)) / 2)];
  }
  const i = dir & 0xe;
  return [cx + ((so[i] ?? CX) - CX) * 8, cy + ((so[i + 1] ?? CY) - CY) * 8];
}

/** 0x46707e: os passos +0xa8 do efeito do tipo `type` com a distância `dist` (1/256) de quem lança ao destino. */
export function launchSteps(type: number, dist: number): number {
  const d = Math.trunc(dist);
  switch (type) {
    case 10: case 0x12: case 0x28: return Math.trunc(d / 200);
    case 0xc: return Math.trunc(d / 0x180);
    case 0x1c: case 0x1e: return 0xd;
    case 0x36: return 0x15;
    case 0x38: case 0x3c: return 1;
    default: return 0;
  }
}

/** O voo de um efeito (0x46c1d0): posição e passos restantes, em 1/256 de célula. */
export interface Flight { x: number; y: number; rem: number }

/** Um passo do voo rumo a (tx, ty); false = já sem passos (o efeito sai). */
export function flightStep(f: Flight, tx: number, ty: number): boolean {
  if (f.rem <= 0) return false;
  f.x += Math.trunc((tx - f.x) / f.rem);
  f.y += Math.trunc((ty - f.y) / f.rem);
  f.rem--;
  return true;
}
