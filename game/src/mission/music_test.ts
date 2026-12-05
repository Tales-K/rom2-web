/** A música da missão pelas regiões do .alm (mission/music.ts), contra a regra do exe 0x4754e9: a região mais próxima cujo centro está a
 *  menos de raio células (estrito: d < raio << 8 em 1/256), só entre as que têm algum tema ≠ −1; a região em (0, 0) é o padrão com
 *  distância 1e10 (a 1.ª delas); o tema sai de Rand_Inclusive(3) sobre os 4 campos +0xc..+0x18 até achar um ≠ −1. */
import { proc } from "../sim/test/loader";
import { pickMusicTrack, type MusicNode } from "./music";

let fails = 0;
const check = (ok: boolean, msg: string): void => { if (!ok) { fails++; console.log("  FALHA", msg); } };
/** rand que devolve a sequência dada (em quartos: k → k/4, o índice k do Rand 0..3) e conta as chamadas */
const seq = (...ks: number[]) => { const f = Object.assign(() => (ks[Math.min(f.n++, ks.length - 1)]! + 0.5) / 4, { n: 0 }); return f; };
const r0 = () => 0;

const A: MusicNode = { x: 10, y: 10, radius: 5, themes: [3, -1, -1, -1] };
const B: MusicNode = { x: 13, y: 10, radius: 5, themes: [7, -1, -1, -1] };
const DEF: MusicNode = { x: 0, y: 0, radius: 0, themes: [1, -1, -1, -1] };
const MUTE: MusicNode = { x: 11, y: 10, radius: 5, themes: [-1, -1, -1, -1] };

check(pickMusicTrack(undefined, 10, 10, r0) === undefined && pickMusicTrack([], 10, 10, r0) === undefined, "sem regiões");
check(pickMusicTrack([A], 12, 10, r0) === 3, "dentro de A");
// as duas contêm o ponto: vale a mais próxima (12 → A a 2, B a 1)
check(pickMusicTrack([A, B], 12, 10, r0) === 7 && pickMusicTrack([A, B], 11, 10, r0) === 3, "a mais próxima");
// o raio é estrito (d < raio): na borda não conta
check(pickMusicTrack([A], 15, 10, r0) === undefined && pickMusicTrack([A], 14.99, 10, r0) === 3, "borda do raio");
// fora de todas: o padrão em (0, 0), ou nada sem ele
check(pickMusicTrack([A, DEF], 40, 40, r0) === 1 && pickMusicTrack([A], 40, 40, r0) === undefined, "padrão (0, 0)");
// o padrão perde para qualquer região que contém o ponto, esteja antes ou depois na lista
check(pickMusicTrack([DEF, A], 12, 10, r0) === 3 && pickMusicTrack([A, DEF], 12, 10, r0) === 3, "região vence o padrão");
// dois padrões: o 1.º (1e10 < 1e10 é falso no 2.º)
check(pickMusicTrack([DEF, { ...DEF, themes: [9, -1, -1, -1] }], 40, 40, r0) === 1, "1.º padrão");
// região sem tema nenhum não concorre, mesmo mais perto
check(pickMusicTrack([A, MUTE], 11, 10, r0) === 3, "região muda ignorada");
// o sorteio repete até um tema ≠ −1: índices 0, 2, 1 → o campo 1
const s = seq(0, 2, 1);
check(pickMusicTrack([{ x: 5, y: 5, radius: 3, themes: [-1, 8, -1, 4] }], 5, 5, s) === 8 && s.n === 3, `sorteio até ≠ −1 (${s.n} chamadas)`);
check(pickMusicTrack([{ x: 5, y: 5, radius: 3, themes: [-1, 8, -1, 4] }], 5, 5, seq(3)) === 4, "campo 3");
// temas ausentes no JSON valem −1 (os 4 campos do exe)
const t = seq(1, 0);
check(pickMusicTrack([{ x: 5, y: 5, radius: 3, themes: [6] }], 5, 5, t) === 6 && t.n === 2, "campos ausentes = −1");

if (fails) { console.error(`music: ${fails} falha(s)`); proc.exitCode = 1; } else console.log("music: ok");
