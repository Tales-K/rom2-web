/**
 * Testes do chão queimado do cliente (mission/scorch.ts), com os casos contados à mão pelas funções do exe (0x46c1d0 tipo 0xd,
 * 0x41c18c, 0x40c0b0, 0x406f43, desenho do chão g_400000 ~2618). Rodar: npx tsx src/mission/scorch_test.ts
 */
import { EMBER_END, Scorch, burnVariant, isWaterTile } from "./scorch";

let fails = 0;
function check(ok: boolean, msg: string): void { if (!ok) { fails++; console.error("FALHOU:", msg); } }

// mapa 6 × 6: grama (classe 0) com água (tile 0x200 = classe 8) na coluna 4; árvore queimável (id 0, DeadObject 2) em (2,2),
// objeto sem DeadObject (id 9) em (3,3), árvore na água em (4,1)
const W = 6, H = 6;
const tiles = Array.from({ length: W * H }, (_, i) => (i % W === 4 ? 0x200 : 0x10));
const objs = new Map<number, number>([[2 * W + 2, 0], [3 * W + 3, 9], [1 * W + 4, 0]]);
const DEAD: Record<number, number | undefined> = { 0: 2, 9: undefined };
const make = (): { s: Scorch; burned: string[] } => {
  const s = new Scorch(W, H, tiles, (x, y) => objs.get(y * W + x), id => DEAD[id]);
  const burned: string[] = [];
  s.onBurn = (x, y) => burned.push(`${x},${y}`);
  return { s, burned };
};

check(isWaterTile(0x200) && isWaterTile(0x2ff) && !isWaterTile(0x1ff) && !isWaterTile(0x300) && isWaterTile(0x2000 | 0x200), "água = classe 8..11");
check(burnVariant(0, 0) === 0 && burnVariant(1, 0) === 1 && burnVariant(0, 1) === 1 && burnVariant(3, 2) === 1 && burnVariant(2, 2) === 0, "variante (x + 5y) & 3");

// explosão em (3,2): 3 × 3 de (2..4, 1..3)
{
  const { s, burned } = make();
  s.explosion(3, 2, 1); s.explosion(3, 2, 2); s.explosion(3, 2, 3);
  check(s.embers.size === 0 && burned.length === 0, "nada antes do contador 4");
  s.explosion(3, 2, 4);
  // brasas: a árvore (2,2), a água (4,1) (com árvore), (4,2), (4,3); (3,3) tem objeto sem DeadObject → não
  const em = [...s.embers.keys()].map(k => `${k % W},${Math.floor(k / W)}`).sort();
  check(em.join(" ") === "2,2 4,1 4,2 4,3", `brasas no contador 4: ${em.join(" ")}`);
  check(burned.length === 0, "o contador 4 não queima");
  s.explosion(3, 2, 8);
  // queima o que não é água ou tem objeto: (2..3, 1..3) e (4,1) (água com árvore); (4,2), (4,3) água sem objeto ficam
  check(burned.sort().join(" ") === "2,1 2,2 2,3 3,1 3,2 3,3 4,1", `queimadas no contador 8: ${burned.join(" ")}`);
  check(s.isBurnt(4, 1) && !s.isBurnt(4, 2), "água com objeto queima, sem objeto não");
  // outra explosão no mesmo ponto: as queimadas não voltam a brasa
  s.embers.clear();
  s.explosion(3, 2, 4);
  const em2 = [...s.embers.keys()].map(k => `${k % W},${Math.floor(k / W)}`).sort();
  check(em2.join(" ") === "4,2 4,3", `segunda explosão: só a água ainda não queimada: ${em2.join(" ")}`);
}

// Wall of Fire: brasa só com objeto queimável e não queimado; queima sempre (água também)
{
  const { s, burned } = make();
  s.wallOfFire(2, 2); s.wallOfFire(3, 3); s.wallOfFire(4, 4);
  check(s.embers.size === 1 && s.embers.has(2 * W + 2), "WoF: brasa só na árvore");
  check(burned.join(" ") === "2,2 3,3 4,4" && s.isBurnt(4, 4), `WoF queima: ${burned.join(" ")}`);
  s.wallOfFire(2, 2);
  check(burned.length === 3 && s.embers.get(2 * W + 2) === 0, "WoF de novo na célula queimada: nada");
}

// 0x40c0b0 e o vapor: estado + 1 por tique, sai no 22; vapor na água enquanto < 0x12, quadro estado >> 1
{
  const { s } = make();
  s.explosion(3, 2, 4);
  check(s.steam().map(v => `${v.x},${v.y}:${v.frame}`).sort().join(" ") === "4,1:0 4,2:0 4,3:0", "vapor no estado 0");
  for (let i = 0; i < 5; i++) s.tick();
  check(s.steam().every(v => v.frame === 2) && s.embers.get(2 * W + 2) === 5, "estado 5 → quadro 2");
  for (let i = 5; i < 0x12; i++) s.tick();
  check(s.steam().length === 0 && s.embers.size === 4, "sem vapor no estado 0x12, as brasas ainda acesas");
  for (let i = 0x12; i < EMBER_END - 1; i++) s.tick();
  check(s.embers.size === 4 && s.embers.get(2 * W + 2) === EMBER_END - 1, "estado 21 ainda");
  s.tick();
  check(s.embers.size === 0, "a brasa sai no 22");
}

// 0x406f43 ~4195: a chama nos objetos em brasa (a árvore na terra e a árvore na água), quadro estado / 2
{
  const { s } = make();
  s.explosion(3, 2, 4);
  check(s.flames().map(v => `${v.x},${v.y}:${v.frame}`).sort().join(" ") === "2,2:0 4,1:0", "chama no estado 0");
  for (let i = 0; i < EMBER_END - 1; i++) s.tick();
  check(s.flames().every(v => v.frame === 10), "estado 21 → quadro 10 (11 quadros do sprite 15)");
}

console.log(fails ? `scorch: ${fails} falha(s)` : "scorch: ok");
if (fails) (globalThis as unknown as { process: { exit(c: number): void } }).process.exit(1);
