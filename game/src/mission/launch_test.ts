/** L1 (mission/launch.ts): o def do herói, a partida na mão, os passos e o voo do cliente (0x46a215, 0x46707e, 0x46c1d0). */
import { json, proc } from "../sim/test/loader";
import { HERO_DEF, defKind, flightStep, launchPoint, launchSteps, type Flight, type LaunchDef } from "./launch";

let fails = 0;
const check = (ok: boolean, msg: string): void => { if (!ok) { fails++; console.log("  FALHA", msg); } };
const anim = json<Record<string, LaunchDef & { name?: string }>>("assets/ui/hud/anim/units.json") ?? {};

// o herói vai ao humano da pasta: o mago desarmado ao 23 (Unarmed Mage, com ShootOffset), o do cajado ao 24
check(defKind("hero_mage") === "23" && defKind("hero_mage_st") === "24" && defKind("hero_swordsman_") === "4" && defKind("64") === "64",
  "defKind");
for (const k of Object.keys(anim).filter(k => k.startsWith("hero_"))) check(!!HERO_DEF[k.slice(5)] && !!anim[defKind(k)], `def de ${k}`);
check(anim["23"]?.name === "Unarmed Mage" && !!anim["23"]?.ShootOffset?.length, "23 = Unarmed Mage com ShootOffset");

// partida: com ShootOffset, (SO − Center)·8 pelo par da direção; sem ele, o centro − Center + metade da seleção (1/256 misturado com px)
const mage = anim["23"]!;
const [x0, y0] = launchPoint(1000, 2000, 0, mage);
check(x0 === 1000 + (57 - 64) * 8 && y0 === 2000 + (75 - 78) * 8, `mago dir 0: ${x0},${y0}`);
const [x8, y8] = launchPoint(1000, 2000, 9, mage);   // dir 9 → par 8 (& 0xe)
check(x8 === 1000 + (68 - 64) * 8 && y8 === 2000 + (42 - 78) * 8, `mago dir 9: ${x8},${y8}`);
const [xs, ys] = launchPoint(1000, 2000, 5, anim["3"]);
check(xs === 1000 - 64 + 16 && ys === 2000 - 78 + 21, `sem ShootOffset: ${xs},${ys}`);
const [xt] = launchPoint(1000, 2000, 0, mage, 0x36);
check(xt === 1000 - 64 + 16, "Teleport: sem ShootOffset");

// passos: 7 células = 1792 → 8 (dist/200) e 4 na Fireball (dist/0x180); raios 13
check(launchSteps(10, 1792) === 8 && launchSteps(0x12, 1792.9) === 8 && launchSteps(0xc, 1792) === 4 && launchSteps(0x1c, 5) === 13
  && launchSteps(1, 5000) === 0, "passos");

// voo: chega exatamente ao destino no último passo e para
const f: Flight = { x: 0, y: 0, rem: 8 };
let n = 0;
while (flightStep(f, 1792, -300)) n++;
check(n === 8 && f.x === 1792 && f.y === -300 && f.rem === 0, `voo: ${n} passos, ${f.x},${f.y}`);
const g: Flight = { x: 0, y: 0, rem: 3 };
flightStep(g, 100, -100);
check(g.x === 33 && g.y === -33, "passo trunca como o C");

if (fails) { console.error(`launch: ${fails} falha(s)`); proc.exitCode = 1; } else console.log("launch: ok");
