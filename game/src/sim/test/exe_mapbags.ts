/**
 * Prova da carga dos sacos do mapa (0x564072, exe/sack.ts `mapBagLoad`; item 9 da F2) contra o tique 0 do original: refs/oracle/load/
 * bags.json (tools/re/oracle/load_bags.py: o carregador do exe no Unicorn). Para cada missão com sacos, o nosso carregador (loader.startRun)
 * e, item a item, a mochila +0x7c de cada unidade do mapa e os sacos do contentor (célula, ouro, valor, itens): id +0x40, contagem +0x42,
 * preço +0x1c e os efeitos da lista +0x20 (+0x3c, +0x40 u32). Rodar em game/:
 *   npx tsx src/sim/test/exe_mapbags.ts            (EXE_MAPBAGS_ONLY=93,100 para só algumas)
 */
import { loadData, startRun } from "./loader";
import type { WorldRec } from "../exe/types";
import { PAIRS, existsSync, join, proc, readFileSync } from "./exe_recon";

type ItemJ = [number, number, number, [number, number][]];
interface BagsJ { units: Record<string, ItemJ[]>; sacks: [number, number, number, number, ItemJ[] | null][] }

const FILE = join(PAIRS, "..", "load", "bags.json");

const item = (wd: WorldRec, a: number): ItemJ => {
  const it = wd.itemAt(a);
  return [it.f40 & 0xffff, it.f42 & 0xffff, it.f1c | 0, it.magic.map(e => [e.f3c & 0xff, ((e.f40 & 0xffff) | ((e.f42 & 0xffff) << 16)) >>> 0])];
};

if (!existsSync(FILE)) {
  console.log(`exe_mapbags: sem ${FILE} (rode tools/re/oracle/load_bags.py); pulado.`);
} else {
  const orig = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, BagsJ>;
  const only = (proc as unknown as { env: Record<string, string | undefined> }).env.EXE_MAPBAGS_ONLY?.split(",");
  let bad = 0, n = 0;
  for (const m of Object.keys(orig).sort((a, b) => Number(a) - Number(b))) {
    if (only && !only.includes(m)) continue;
    const r = startRun(await loadData(Number(m)));
    const w = r.b.world, wd = w.exeWorld, o = orig[m]!;
    const units: Record<string, ItemJ[]> = {};
    for (const u of w.units) {
      const p = u.rec.f7c;
      if (p && p.items.getCount() && !u.isHero && u.scriptId != null) units[String(u.scriptId)] = p.items.values().map(a => item(wd, a));
    }
    const sacks = wd.sacks.values().map(a => {
      const s = wd.sackAt(a);
      return [s.mapObj.cell & 0xff, (s.mapObj.cell >> 8) & 0xff, s.f3c | 0, s.f1c | 0, s.pack ? s.pack.items.values().map(x => item(wd, x)) : null];
    });
    const errs: string[] = [];
    for (const k of new Set([...Object.keys(o.units), ...Object.keys(units)])) {
      n++;
      const a = JSON.stringify(o.units[k] ?? null), b = JSON.stringify(units[k] ?? null);
      if (a !== b) errs.push(`unidade ${k}: original ${a} ≠ nosso ${b}`);
    }
    n++;
    if (JSON.stringify(o.sacks) !== JSON.stringify(sacks)) errs.push(`sacos: original ${JSON.stringify(o.sacks)} ≠ nosso ${JSON.stringify(sacks)}`);
    if (errs.length) bad++;
    console.log(`  ${errs.length ? "FALHOU" : "ok  "} m${m}: ${Object.keys(o.units).length} mochilas, ${o.sacks.length} sacos${errs.length ? "  " + errs[0] : ""}`);
  }
  console.log(bad ? `exe_mapbags: ${bad} missão(ões) diferente(s)` : `exe_mapbags: tudo igual ao original (${n} comparações)`);
  if (bad) proc.exitCode = 1;
}
