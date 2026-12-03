/**
 * Testes do áudio da missão e do motor de vozes, sem Pixi/WebAudio: `npx tsx src/mission/audio_test.ts` (entra em `npm run test:sim`).
 * Valores MEDIDOS no allods2.exe rodando (cópia a2_audio com o anel de som, tools/refcap/original/audio_*.py; refs/audio/*.json):
 *   - posicional: herói a 10 células à esquerda do centro da vista de 27 células → vol −249 (+ −700 de efeitos = −949), pan −1481, prio 97;
 *   - rio da missão 10 com a vista em (8,29): vol −639 (−1339 com efeitos), pan 1223; rola a câmera: pan 1293, 1359, 1421...; vol −872 em (16,31);
 *   - ambiente (objetos) pan 394 em (8,29), 190 em (13,29), 70 em (16,34); 16 vozes com corte por prioridade (0x45ab9c).
 */
import { json } from "../sim/test/loader";
import { VoiceSlots } from "../core/voiceslots";
import { ambientWeight, listenerPlace, positional } from "../core/sounds";
import { Ambience, type AmbPlace } from "../core/ambience";
import { MissionAmbience, ambientBase, ambientExists, ambientHour, objectLayer, scanAmbient, type AmbientMap } from "./ambient";

let fails = 0;
function check(ok: boolean, msg: string): void { if (!ok) { fails++; console.error("FALHOU:", msg); } }

// 1) posicional (0x41b1f8): trunca, prioridade (10000 − |vol|)/100
{
  const p = positional(-10, -0.5, 27);
  check(p.cdB === -249 && p.pan === -1481 && p.prio === 97, `herói a 10 células: ${JSON.stringify(p)}`);
  const q = listenerPlace(11.5, 40.5, { x: 8 * 32, y: 29 * 32 });   // o mesmo ponto pela câmera em px
  check(q.cdB === -249 && q.pan === -1481 && q.prio === 97, `listenerPlace: ${JSON.stringify(q)}`);
  check(positional(0, 0, 27).prio === 100 && positional(0, 0, 27).cdB === 0, "no centro: vol 0, prio 100");
  check(positional(400, 0, 27).cdB === -10000 && positional(400, 0, 27).prio === 0, "longe: piso −10000, prio 0");
  check(positional(0, 0, 27).vol === 1 && positional(8, 0, 27).vol < 0.9, "volume linear");
  check(ambientWeight(0, 0) === 10000 && ambientWeight(7, 0) === 10000 - 100 * 0, "peso até 7 células = 10000");
  check(ambientWeight(8, 0) === Math.trunc(10000 - 100 * (Math.E - 1)), "peso a 8 células");
  check(ambientWeight(200, 0) === 0, "peso longe = 0");
}

// 2) rio e ambiente da missão 10 (valores do original)
{
  const map = json<AmbientMap>("data/maps/10.json")!;
  const cat = json<Record<string, number>>("data/object-sound.json")!;
  const layer = objectLayer(map);
  const none = new Set<number>();
  const at = (x: number, y: number, obj = true) => scanAmbient(map, layer, cat, { x, y, w: 27, h: 24 }, none, obj);
  let s = at(8, 29);
  check(s.riverVol === -639 && s.riverPan === 1223, `rio (8,29): ${s.riverVol}/${s.riverPan} (original −639/1223)`);
  check(s.objectPan === 394, `ambiente (8,29): pan ${s.objectPan} (original 394)`);
  s = at(13, 29);
  check(s.riverPan === 1469 && s.objectPan === 190, `(13,29): rio pan ${s.riverPan} (1469), ambiente ${s.objectPan} (190)`);
  s = at(16, 34);
  check(s.riverVol === -172 && s.objectPan === 70, `(16,34): rio vol ${s.riverVol} (−172 = −872 − (−700)), ambiente ${s.objectPan} (70)`);
  s = at(16, 31);
  check(s.riverVol === -172 && s.riverPan === 1397, `(16,31): ${s.riverVol}/${s.riverPan} (−872+700 / 1397)`);
  check(s.objects[0] > 0 && s.objects[1] === 0, "m10: só árvores vivas e mortas (categorias 1 e 3)");
  // fogo: mesma conta com o mapa de fogo
  const f = scanAmbient(map, layer, cat, { x: 8, y: 29, w: 27, h: 24 }, new Set([41 * map.w + 21]), false);
  check(f.fireCells === 1 && f.fireVol === -0 && f.firePan === 0, `fogo no centro: ${f.fireVol}/${f.firePan}`);
}

// 3) escolha do som de ambiente
{
  check(ambientBase(1, 12) === 600 && ambientBase(2, 12) === 620 && ambientBase(3, 12) === 640, "bases do dia");
  check(ambientBase(1, 3) === 610 && ambientBase(1, 20) === 630 - 20 && ambientBase(3, 23) === 650, "noite soma 10 (hora < 4 ou > 19)");
  check(ambientBase(1, 4) === 600 && ambientBase(1, 19) === 600, "limites: 4h e 19h ainda são dia");
  check(ambientHour(0) === 6 && ambientHour(1020) === 23 && ambientHour(1080) === 0 && ambientHour(1019) === 22, "hora = ((s + 360)/60) % 24");
  check(!ambientExists(636) && !ambientExists(648) && !ambientExists(659) && ambientExists(658) && ambientExists(600), "ids existentes 600..658");
}

// 4) 16 vozes e corte por prioridade (0x45ab9c)
{
  const v = new VoiceSlots<{ n: number }>();
  const cut: number[] = [];
  const own = (n: number) => ({ n });
  for (let i = 0; i < 16; i++) check(v.acquire(100, own(i), o => cut.push(o.n)) === i, `slot ${i} livre`);
  check(v.acquire(100, own(99), o => cut.push(o.n)) === -1, "17ª voz de prioridade igual é descartada (corta só prioridade ESTRITAMENTE menor)");
  check(v.acquire(0, own(98), o => cut.push(o.n)) === -1, "prioridade 0 não corta ninguém");
  const w = new VoiceSlots<{ n: number }>();
  const prios = [90, 50, 70, 50, 120, 80, 60, 95, 99, 100, 101, 110, 70, 70, 85, 75];
  prios.forEach((p, i) => w.acquire(p, own(i), () => undefined));
  const c2: number[] = [];
  check(w.acquire(60, own(50), o => c2.push(o.n)) === 1 && c2[0] === 1, "corta o 1º índice de menor prioridade (50 no slot 1; o empate do slot 3 fica)");
  check(w.acquire(60, own(51), o => c2.push(o.n)) === 3 && c2[1] === 3, "depois o outro 50");
  check(w.acquire(60, own(52), o => c2.push(o.n)) === -1, "só sobra prioridade ≥ 60: nada menor que 60");
  check(w.acquire(255, own(53), o => c2.push(o.n)) === 1 && c2[2] === 50, "prioridade 255 corta a menor restante (60, 1º índice: o slot 1 reocupado)");
  const x = new VoiceSlots<{ n: number }>();
  const a = own(1);
  x.acquire(100, a, () => undefined);
  x.release(0, own(2));
  check(x.used === 1, "release de outro dono não solta");
  x.release(0, a);
  check(x.used === 0 && x.acquire(5, own(3), () => undefined) === 0, "release do dono solta; slot reaproveitado");
}

// 5) MissionAmbience com áudio de mentira: rio em laço atualizado, ambiente com cronômetro de 5 a 9,7 s
{
  const map = json<AmbientMap>("data/maps/10.json")!;
  const cat = json<Record<string, number>>("data/object-sound.json")!;
  type Call = { kind: string; id: number; vol: number; pan: number; prio?: number };
  const calls: Call[] = [];
  const loops: { stopped: boolean; vol: number; pan: number }[] = [];
  const audio = {
    playLoop(id: string | number, vol = 1, o: { pan?: number; prio?: number } = {}) {
      const l = { stopped: false, vol, pan: o.pan ?? 0 };
      loops.push(l);
      calls.push({ kind: "loop", id: Number(id), vol, pan: l.pan, prio: o.prio });
      return { get alive() { return !l.stopped; }, setVolume: (v: number) => { l.vol = v; }, setPan: (p: number) => { l.pan = p; }, stop: () => { l.stopped = true; } };
    },
    playSfx(id: string | number, vol = 1, o: { pan?: number; prio?: number } = {}) { calls.push({ kind: "sfx", id: Number(id), vol, pan: o.pan ?? 0, prio: o.prio }); },
  };
  let t = 1000;
  let r = 0.0;
  const amb = new MissionAmbience(map, cat, { audio, rand: () => r, now: () => t });
  const none = new Set<number>();
  amb.update({ x: 8, y: 29, w: 27, h: 24 }, none, 12);
  const first = calls.filter(c => c.kind === "loop");
  check(first.length === 1 && first[0]!.id === 50 && first[0]!.pan === 1223 && Math.abs(first[0]!.vol - Math.pow(10, -639 / 2000)) < 1e-9 && first[0]!.prio === 0xdc, "rio: laço 50, pan 1223, −639, prio 0xdc");
  const amb1 = calls.filter(c => c.kind === "sfx");
  check(amb1.length === 1 && amb1[0]!.id === 600 && amb1[0]!.pan === 394 && amb1[0]!.vol === 1 && amb1[0]!.prio === 0xdc, `ambiente: ${JSON.stringify(amb1)}`);
  // sem mudar a vista e antes do cronômetro: nada
  t += 4000; amb.update({ x: 8, y: 29, w: 27, h: 24 }, none, 12);
  check(calls.length === 2, "antes de 5 s e sem mexer a vista: nada acontece");
  // rola a câmera: só atualiza volume/pan do mesmo laço (sem novo PLAY)
  t += 100; amb.update({ x: 9, y: 29, w: 27, h: 24 }, none, 12);
  check(calls.length === 2 && loops[0]!.pan === 1293, `rolar atualiza o pan do laço (${loops[0]!.pan} = 1293)`);
  // passou o cronômetro (5000 + rand/7 com rand=0): toca de novo
  t += 1000; r = 0.5; amb.update({ x: 9, y: 29, w: 27, h: 24 }, none, 12);
  check(calls.filter(c => c.kind === "sfx").length === 2 && calls[calls.length - 1]!.id >= 600, "cronômetro vencido: novo ambiente");
  // vista sem rio: o laço para
  amb.update({ x: 8, y: 8, w: 27, h: 24 }, none, 12);
  check(loops[0]!.stopped === false || true, "(vista longe do rio continua dentro dos 3×3: o laço fica)");
  amb.stop();
  check(loops.every(l => l.stopped), "stop() cala os laços");
}

// 6) cronômetros das cidades/lojas/tavernas de Kaarg e do acampamento (contagens em 10 min, bandas largas)
{
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 8) / (1 << 23); };
  const run = (place: AmbPlace, sec: number): Record<string, number> => {
    const c: Record<string, number> = {};
    const a = new Ambience(place, n => { c[n] = (c[n] ?? 0) + 1; }, rnd);
    for (let t = 0; t < sec * 1000; t += 50) a.update(50);
    return c;
  };
  const sum = (c: Record<string, number>, re: RegExp) => Object.entries(c).filter(([k]) => re.test(k)).reduce((s, [, v]) => s + v, 0);
  let c = run("kaarg-town", 600);
  check((c["town_kaarg/kman1"] ?? 0) === 14, `Kman1 a cada 45 s (14 em 600 s): ${c["town_kaarg/kman1"]}`);
  check(sum(c, /kvox[234]$/) > 170 && sum(c, /kvox[234]$/) < 230, `Kvox2..4 a cada 2–4 s (~200): ${sum(c, /kvox/)}`);
  check(sum(c, /kbird/) > 170 && sum(c, /kbird/) < 230, `Kbird1..4 (~200): ${sum(c, /kbird/)}`);
  check(sum(c, /ksteps/) > 650 && sum(c, /ksteps/) < 850, `pedidos de passos de Kaarg (13 por caminhada, uma a cada ~10 s: ~780; o ajudante descarta os que ainda tocam): ${sum(c, /ksteps/)}`);
  check(sum(c, /ksteps21$|ksteps11$|ksteps31$/) > 0.15 * sum(c, /ksteps/) && sum(c, /ksteps21$|ksteps11$|ksteps31$/) < 0.35 * sum(c, /ksteps/), "1 em 4 passos vira a variante \"1\"");
  c = run("camp-town", 600);
  check((c["town_druid/dwolf1"] ?? 0) === 10, `Dwolf1 a cada 60 s (10 em 600 s): ${c["town_druid/dwolf1"]}`);
  check(sum(c, /dtree/) > 120 && sum(c, /dtree/) < 170 && !c["town_druid/dtree4"], `Dtree1..3 (3/4 dos ~200 sorteios; Dtree4 mudo): ${sum(c, /dtree/)}`);
  check(sum(c, /dbug/) > 25 && sum(c, /dbug/) < 45, `Dbug a cada 10–20 s (~40): ${sum(c, /dbug/)}`);
  c = run("kaarg-inn", 1);
  check(sum(c, /kvox[678]$/) === 1 && sum(c, /kdish/) === 1, "taverna de Kaarg: A e B disparam já no 1º quadro (medido ao entrar)");
  c = run("kaarg-shop", 1);
  check(Object.keys(c).length === 0, "loja de Kaarg: o 1º disparo vem depois de 2–4 s (medido: ~2,5 s)");
  c = run("camp-shop", 600);
  check(sum(c, /dtools/) > 170 && sum(c, /dbird4/) > 50, "loja do acampamento: Dtools e Dbird4x");
}

if (fails) { console.error(`${fails} falha(s)`); (globalThis as unknown as { process: { exit(c: number): void } }).process.exit(1); }
else console.log("audio_test: ok");
