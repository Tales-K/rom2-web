// Auxiliar de tools/re/test_unicorn.py: roda o Rng da nossa porta TS (game/src/sim/rng.ts).
// Uso: node game/node_modules/tsx/dist/cli.mjs tools/re/ts_rng_check.ts <semente> <n1,n2,...>
// Saida (JSON): { out: [rand(n1), rand(n2), ...], state: <semente final> }
import { Rng } from '../../game/src/sim/rng.ts';

const seed = Number(process.argv[2]);
const ns = (process.argv[3] ?? '').split(',').filter(Boolean).map(Number);
const r = new Rng(seed);
const out = ns.map((n) => r.exe(n));
console.log(JSON.stringify({ out, state: r.state }));
