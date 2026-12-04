/**
 * Prova dos construtores de item pelo nome (exe/items.ts: 0x528808 `weaponByName`, 0x527e23 `shieldByName`, 0x5273f0 `armorByName`, com
 * 0x4fa6c6, 0x4fa437, 0x4fa583, 0x4fa7e1 e 0x53eb10; item 9 da F2: a criação veste o ItemRec) contra o original em TODOS os textos de item
 * dos modelos: refs/oracle/load/itemnames.json (tools/re/oracle/item_names.py: o construtor no Unicorn). Por item: vtable, classe +0xc,
 * id +0x40, tipo +0x44, shape +0x45, material +0x46, +0x48, peso +0x4a, preço +0x1c, os bytes da classe a partir de
 * +0x54, a magia +0x84 (≠ 0) e os efeitos da lista +0x20. O mundo (tabelas de itens e de magias) é o da partida da missão 10. Rodar em
 * game/:
 *   npx tsx src/sim/test/exe_itemnames.ts
 */
import { loadData, startRun } from "./loader";
import { armorByName, shieldByName, weaponByName } from "../exe/items";
import type { ItemRec } from "../exe/types";
import { PAIRS, existsSync, join, proc, readFileSync } from "./exe_recon";

interface Orig { vt: number; c: number; r: number; id: number; t: number; sh: number; m: number; f48: number; w: number; p: number; x: string; sp: number; fx: [number, number][] }
const FILE = join(PAIRS, "..", "load", "itemnames.json");

const hex = (it: ItemRec, n: number) => Array.from(it.ext.subarray(0, n), b => b.toString(16).padStart(2, "0")).join("");
function mine(it: ItemRec, n: number): Orig {
  return {
    vt: it.vtbl >>> 0, c: it.f0c & 0xffff, r: it.f3c >>> 0, id: it.f40 & 0xffff, t: it.f44 & 0xff, sh: it.f45 & 0xff, m: it.f46 & 0xff,
    f48: it.f48 & 0xffff, w: it.f4a & 0xffff, p: it.f1c | 0, x: hex(it, n), sp: it.spell ? 1 : 0,
    fx: it.magic.map(e => [e.f3c & 0xff, ((e.f40 & 0xffff) | ((e.f42 & 0xffff) << 16)) >>> 0]),
  };
}

if (!existsSync(FILE)) {
  console.log(`exe_itemnames: sem ${FILE} (rode tools/re/oracle/item_names.py); pulado.`);
} else {
  const orig = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Orig>;
  const wd = startRun(await loadData(10)).b.world.exeWorld;
  let bad = 0, n = 0;
  for (const [k, o] of Object.entries(orig)) {
    const i = k.indexOf("|"), kind = k.slice(0, i), text = k.slice(i + 1);
    const it = kind === "weapon" ? weaponByName(wd, text) : kind === "shield" ? shieldByName(wd, text) : armorByName(wd, text);
    const m = mine(it, o.x.length / 2);
    n++;
    for (const f of Object.keys(o) as (keyof Orig)[]) {
      if (f === "r") continue;   // o endereço do registro da classe: a imagem sintética das tabelas põe os dados noutro lugar (a classe +0xc o dá)
      if (JSON.stringify(o[f]) !== JSON.stringify(m[f])) {
        if (bad++ < 15) console.log(`  FALHOU ${k}: ${f} original ${JSON.stringify(o[f])} ≠ nosso ${JSON.stringify(m[f])}`);
        break;
      }
    }
  }
  console.log(bad ? `exe_itemnames: ${bad} de ${n} diferente(s)` : `exe_itemnames: ${n} itens iguais ao original`);
  if (bad) proc.exitCode = 1;
}
