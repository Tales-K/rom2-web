/**
 * Prova do mapa de bits dos ids das unidades (sim/exe/ids.ts: 0x4f8d90, 0x4f8cec, 0x4f8d3d) contra o exe no Unicorn: os casos de
 * tools/re/oracle/synth_ids.py (refs/oracle/synth_ids/cases.jsonl: mapa de bits antes, argumento, eax e mapa depois), igualdade exata.
 * E os ids na partida: as unidades do mapa com 0x6000 + id do .alm (0x52b281), o herói e os companheiros com os primeiros livres.
 *   npx tsx src/sim/test/exe_ids.ts
 */
import { fn_0x4f8cc9, fn_0x4f8cec, fn_0x4f8d3d, fn_0x4f8d90 } from "../exe/ids";
import type { WorldRec } from "../exe/types";
import { PAIRS, existsSync, readFileSync } from "./exe_recon";
import { loadData, startRun } from "./loader";

/** só o mapa de bits do mundo (as funções não leem mais nada) */
const bitsOnly = (): WorldRec => ({ idBits: new Uint32Array(0x300) }) as unknown as WorldRec;

interface NodeProc { exitCode?: number }
const proc = (globalThis as unknown as { process: NodeProc }).process;
let passes = 0, failures = 0;
function check(cond: unknown, msg: string): void {
  if (cond) { passes++; console.log(`  ok   ${msg}`); } else { failures++; console.log(`  FALHOU: ${msg}`); }
}

console.log("[ids] o mapa de bits [0x6c9628] contra o exe (Unicorn)");
const FILE = PAIRS.replace(/pairs$/, "synth_ids") + "/cases.jsonl";
if (!existsSync(FILE)) console.log(`  sem casos em ${FILE} (rode tools/re/oracle/synth_ids.py); pulado.`);
else {
  type Case = { fn: string; before: [number, number][]; arg: number | null; eax: number | null; after: [number, number][] };
  const cases = readFileSync(FILE, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l) as Case);
  const by = new Map<string, [number, number]>();
  for (const c of cases) {
    const w = bitsOnly();
    for (const [i, v] of c.before) w.idBits[i] = v >>> 0;
    let eax: number | null = null;
    if (c.fn === "0x4f8d90") eax = fn_0x4f8d90(w);
    else if (c.fn === "0x4f8cec") fn_0x4f8cec(w, c.arg!);
    else fn_0x4f8d3d(w, c.arg!);
    const after = [...w.idBits].map((v, i) => [i, v] as [number, number]).filter(([, v]) => v !== 0);
    const ok = eax === c.eax && JSON.stringify(after) === JSON.stringify(c.after.map(([i, v]) => [i, v >>> 0]));
    const s = by.get(c.fn) ?? [0, 0]; s[0]++; if (ok) s[1]++; by.set(c.fn, s);
    if (!ok && s[0] - s[1] === 1) console.log(`  1ª divergência ${c.fn} arg=${c.arg}: eax ${eax} × ${c.eax}`);
  }
  for (const [fn, [n, ok]] of by) check(n === ok, `${fn}: ${ok}/${n}`);
  const w = bitsOnly(); fn_0x4f8cc9(w);
  check(fn_0x4f8d90(w) === 1 && fn_0x4f8d90(w) === 2, "0x4f8cc9 deixa o 0 ocupado: o 1.º id é 1, o 2.º é 2");
}

console.log("\n[ids] na partida: o mapa (0x52b281: 0x6000 + id do .alm), o herói e os companheiros (0x4f8d90) — ids das junções do oráculo");
{
  // m60_join do oráculo: herói 1, Dina 2, as do mapa 24596..; a lista inteira bate com o despejo (conferido fora: 30, 31, 50, 60, 70, 110)
  const r = startRun(await loadData(60), undefined, undefined, { companions: [10003] });
  const w = r.b.world, ids = (u: { rec: { f04: number } }) => u.rec.f04 & 0xffff;
  const map = w.units.filter(u => u.scriptId && u.scriptId < 10000 && u !== r.b.hero);
  check(map.length > 0 && map.every(u => ids(u) === 0x6000 + u.scriptId), `unidades do mapa: +4 = 0x6000 + id do .alm (${map.length})`);
  const dina = w.units.find(u => u.scriptId === 10003);
  check(ids(r.b.hero) === 1 && !!dina && ids(dina) === 2, `herói 1 e Dina 2 (${ids(r.b.hero)}, ${dina ? ids(dina) : "-"})`);
  check((w.exeWorld.idBits[0]! & 0b111) === 0b111, "o mapa de bits com 0, 1 e 2 ocupados");
}

console.log(passes + failures ? `\n${passes} ok, ${failures} falha(s)` : "");
if (failures) proc.exitCode = 1;
