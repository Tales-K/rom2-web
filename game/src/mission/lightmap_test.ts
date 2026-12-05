/**
 * Testes do mapa de luz do cliente (mission/lightmap.ts), com os casos contados à mão pelas funções do exe (0x40631e, 0x462386,
 * 0x46d0ef, 0x404a2a, 0x405cf4, 0x404910, 0x42339e). Rodar: npx tsx src/mission/lightmap_test.ts
 */
import {
  AREA_DARKNESS, AREA_LIGHT, NO_LIGHT, VertexLight, addLight, areaReliefLight, areaShade, cellShade, cellShadeAt, effectLight, emberLight, explosionLight,
  shadeFactor, structureLight, structureLightValue, terrainVertexLight, wallOfFireLight,
} from "./lightmap";

let fails = 0;
function check(ok: boolean, msg: string): void { if (!ok) { fails++; console.error("FALHOU:", msg); } }
const lit = (m: VertexLight): string[] => {
  const out: string[] = [];
  for (let y = 0; y <= m.h; y++) for (let x = 0; x <= m.w; x++) if (m.at(x, y) !== NO_LIGHT) out.push(`${x},${y}=${m.at(x, y)}`);
  return out;
};

// 0x40631e: raio 0 = os 4 cantos da célula; raio 1 (i² + j² < 2) = 12 vértices em cruz
{
  const m = new VertexLight(10, 10);
  addLight(m, 4, 5, 0, 0x10);
  check(lit(m).join(" ") === "4,5=16 5,5=16 4,6=16 5,6=16", `raio 0: ${lit(m).join(" ")}`);
  m.clear();
  addLight(m, 4, 5, 1, 0x10);
  const want = ["4,4", "5,4", "3,5", "4,5", "5,5", "6,5", "3,6", "4,6", "5,6", "6,6", "4,7", "5,7"].map(s => `${s}=16`).join(" ");
  check(lit(m).join(" ") === want, `raio 1: ${lit(m).join(" ")}`);
  m.clear();
  addLight(m, 4, 5, 3, 0);
  check(lit(m).length === 52, `raio 3 (i² + j² < 12: 13 pares × 4): ${lit(m).length} vértices`);
  check(m.count > 0, "+0x108 conta as escritas");
}

// 0x462386: o pulso do Campfire (LightPulse 6) e da torre (8); sem pulso, 0x20; os vértices da estrutura com raio 1
{
  const camp = Array.from({ length: 12 }, (_, t) => structureLightValue(6, t));
  check(camp.join(",") === "29,30,31,32,33,34,35,34,33,32,31,30", `Campfire: ${camp.join(",")}`);
  check(structureLightValue(8, 0) === 0x1c && structureLightValue(8, 8) === 0x24 && structureLightValue(0, 5) === 0x20, "torre/sem pulso");
  const m = new VertexLight(10, 10);
  structureLight(m, 2, 3, 3, 4, 1, 0, 0);   // 2 × 2 células (2..3, 3..4): vértices 2..4 × 3..5
  check(lit(m).length === 9 && m.at(2, 3) === 0x20 && m.at(4, 5) === 0x20 && m.at(5, 5) === NO_LIGHT, `estrutura: ${lit(m).join(" ")}`);
}

// 0x46d0ef: projéteis, Fireball, explosão pelo quadro, raios quadro × 10
{
  const m = new VertexLight(10, 10);
  effectLight(m, 10, 4, 4, 0);
  check(lit(m).length === 4 && m.at(4, 4) === 0x10, "Fire Arrow: raio 0, 0x10");
  m.clear();
  effectLight(m, 0xc, 4, 4, 0);
  check(lit(m).length === 12, "Fireball: raio 1");
  check(explosionLight(0).join() === "1,16" && explosionLight(1).join() === "2,8" && explosionLight(2).join() === "3,0" &&
    explosionLight(7).join() === "3,32" && explosionLight(10).join() === "3,46" && explosionLight(11).join() === "3,0", "explosão pelo quadro");
  m.clear();
  effectLight(m, 0x1c, 0, 0, 3, [[2, 2], [3, 2]]);
  check(lit(m).length === 6 && m.at(3, 2) === 30, `raio: ${lit(m).join(" ")}`);
  m.clear();
  effectLight(m, 0x38, 4, 4, 0);
  check(lit(m).length === 0, "Heal não acende");
  check(emberLight(0) === 0x24 && emberLight(7) === 0 && emberLight(20) === 0x24 && emberLight(22) === -1, "brasa pelo estado ÷ 2");
}

// 0x404a2a: a Wall of Fire pisca 0 / 0xc; a sombra por célula
{
  const m = new VertexLight(10, 10);
  wallOfFireLight(m, 3, 2, 0);   // |0 + 6| % 5 = 1 → ímpar → 0xc
  check(m.at(3, 2) === 0xc, `Wall of Fire t=0: ${m.at(3, 2)}`);
  m.clear();
  wallOfFireLight(m, 3, 2, 8);   // |4 + 6| % 5 = 0 → 0
  check(m.at(3, 2) === 0, "Wall of Fire t=8");

  const day = 0xe, night = 0x20;
  const none = new VertexLight(4, 4);
  check(cellShade(none, day).every(v => v === 3) && cellShade(none, night).every(v => v === 8), "sem luz: ambiente >> 2 (dia 3, noite 8)");
  const one = new VertexLight(4, 4);
  one.set(1, 1, 0x20);   // canto de cima à esquerda da célula (1,1): 0 + 3 × 0xe = 42 >> 4 = 2
  const s = cellShade(one, day);
  check(s[1 * 4 + 1] === 2 && s[0] === 2 && s[2 * 4 + 2] === 3, `um canto aceso de dia: ${Array.from(s).join(",")}`);
  const sn = cellShade(one, night);   // 0 + 3 × 0x20 = 96 >> 4 = 6
  check(sn[1 * 4 + 1] === 6, `um canto aceso à noite: ${sn[5]}`);
  const four = new VertexLight(4, 4);
  for (const [x, y] of [[1, 1], [2, 1], [1, 2], [2, 2]] as const) four.set(x, y, 0x2e);   // 4 × 0xe = 56 >> 4 = 3
  check(cellShade(four, night)[1 * 4 + 1] === 3 && cellShade(four, day)[1 * 4 + 1] === 3, "4 cantos 0x2e: 3 (dia e noite)");
  const areas = (x: number, y: number): number => (x === 0 && y === 0 ? AREA_LIGHT : x === 1 && y === 0 ? AREA_DARKNESS : x === 2 && y === 0 ? AREA_LIGHT | AREA_DARKNESS : 0);
  const sa = cellShade(none, night, areas);
  check(sa[0] === 0 && sa[1] === 0xc && sa[2] === 0xc && sa[3] === 8, `Light/Darkness: ${Array.from(sa.slice(0, 4)).join(",")}`);
}

// a célula avulsa (a vista só refaz as células à vista) dá o mesmo que o mapa inteiro
{
  const m = new VertexLight(8, 8);
  structureLight(m, 2, 2, 3, 3, 1, 8, 5); effectLight(m, 0xd, 5, 5, 8); addLight(m, 6, 1, 1, emberLight(0));
  const areas = (x: number, y: number) => (x === 0 ? AREA_DARKNESS : y === 7 ? AREA_LIGHT : 0);
  const all = cellShade(m, 0x20, areas);
  let same = true;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (cellShadeAt(m, 0x20, areaShade(0x20, areas(x, y)), x, y) !== all[y * 8 + x]) same = false;
  check(same && areaShade(0x20, 0) === 8 && areaShade(0x20, AREA_LIGHT) === 0 && areaShade(0x20, AREA_DARKNESS | AREA_LIGHT) === 0xc, "célula avulsa = mapa inteiro");
  check(all[2 * 8 + 2]! < 8, `de noite a torre acende a célula dela (${all[2 * 8 + 2]})`);
}

// 0x405cf4, 0x404910, 0x42339e
{
  check(terrainVertexLight(46, NO_LIGHT) === 46 && terrainVertexLight(46, 0x10) === 0x10 && terrainVertexLight(20, 0x2e) === 20, "chão: min(L, luz)");
  check(areaReliefLight(AREA_LIGHT) === 0 && areaReliefLight(AREA_DARKNESS) === 0x50 && areaReliefLight(AREA_LIGHT | AREA_DARKNESS) === 0x50 &&
    areaReliefLight(0) === undefined, "Light/Darkness no relevo");
  check(shadeFactor(0) === 2 && shadeFactor(3) === 1.625 && shadeFactor(8) === 1 && shadeFactor(12) === 0.5, "paletas de 16 níveis");
}

// os vértices escritos (a malha do terreno refaz só os blocos deles) e a limpeza por eles
{
  const m = new VertexLight(10, 10);
  addLight(m, 3, 3, 1, 0x20);
  const n = m.touched.length;
  check(n === m.count && n > 0 && m.touched.every(i => m.v[i] === 0x20), "touched = os vértices escritos");
  m.clear();
  check(m.count === 0 && m.touched.length === 0 && m.v.every(v => v === NO_LIGHT), "clear pelos touched");
}

console.log(fails ? `lightmap: ${fails} falha(s)` : "lightmap: ok");
if (fails) (globalThis as unknown as { process: { exit(c: number): void } }).process.exit(1);
