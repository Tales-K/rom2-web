/**
 * Prova da criação pelo nome nos lugares do corpo (item 9 da F2: monstro 0x511959 e humano 0x5145d1 constroem os itens pelo nome,
 * 0x528808/0x527e23/0x5273f0, e os vestem pela vtable+0x44: 0x510883, 0x512638 → 0x5290cc/0x52846b/0x527a13) contra o tique 0 do
 * original: refs/oracle/load/equip.json (tools/re/oracle/load_equip.py: o carregador do exe no Unicorn). Para cada missão, de cada
 * unidade do mapa: a arma +0x74, o escudo +0x78, os 13 lugares do corpo +0x208 (só humanos) e a mochila +0x7c, item a item: id +0x40,
 * contagem +0x42, preço +0x1c, peso +0x4a e os efeitos da lista +0x20 (+0x3c, +0x40 u32). Rodar em game/:
 *   npx tsx src/sim/test/exe_mapequip.ts            (EXE_MAPEQUIP_ONLY=10,20 para só algumas)
 */
import { loadData, startRun } from "./loader";
import type { ItemRec } from "../exe/types";
import { PAIRS, existsSync, join, proc, readFileSync } from "./exe_recon";

type ItemJ = [number, number, number, number, [number, number][]] | null;
type UnitJ = [ItemJ, ItemJ, ItemJ[] | null, ItemJ[] | null];

const FILE = join(PAIRS, "..", "load", "equip.json");

const item = (it: ItemRec | null): ItemJ => it === null ? null
  : [it.f40 & 0xffff, it.f42 & 0xffff, it.f1c | 0, (it.f4a << 16) >> 16, it.magic.map(e => [e.f3c & 0xff, ((e.f40 & 0xffff) | ((e.f42 & 0xffff) << 16)) >>> 0])];

if (!existsSync(FILE)) {
  console.log(`exe_mapequip: sem ${FILE} (rode tools/re/oracle/load_equip.py); pulado.`);
} else {
  const orig = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Record<string, UnitJ>>;
  const only = (proc as unknown as { env: Record<string, string | undefined> }).env.EXE_MAPEQUIP_ONLY?.split(",");
  let bad = 0, n = 0;
  for (const m of Object.keys(orig).sort((a, b) => Number(a) - Number(b))) {
    if (only && !only.includes(m)) continue;
    const r = startRun(await loadData(Number(m)));
    const w = r.b.world, wd = w.exeWorld, o = orig[m]!;
    const units: Record<string, UnitJ> = {};
    for (const u of w.units) {
      if (u.isHero || u.scriptId == null) continue;
      const x = u.rec, human = (x.vtbl >>> 0) !== 0x5d0eb0;
      const pk = x.f7c ? x.f7c.items.values().map(a => item(wd.itemAt(a))) : null;
      const e: UnitJ = [item(x.f74), item(x.f78), human ? x.slots.map(item) : null, pk];
      if (e[0] || e[1] || (e[2] ?? []).some(v => v) || (pk && pk.length)) units[String(u.scriptId)] = e;
    }
    const errs: string[] = [];
    for (const k of new Set([...Object.keys(o), ...Object.keys(units)])) {
      n++;
      const ou = o[k], uu = units[k];
      // mochila vazia no original e ausente no nosso (ou o contrário) é o mesmo
      const norm = (v: UnitJ | undefined) => JSON.stringify(v ? [v[0], v[1], v[2], v[3] && v[3].length ? v[3] : null] : null);
      if (norm(ou) !== norm(uu)) errs.push(`unidade ${k}: original ${norm(ou)} ≠ nosso ${norm(uu)}`);
    }
    if (errs.length) bad++;
    console.log(`  ${errs.length ? "FALHOU" : "ok  "} m${m}: ${Object.keys(o).length} unidades${errs.length ? `  (${errs.length}) ` + errs[0] : ""}`);
  }
  console.log(bad ? `exe_mapequip: ${bad} missão(ões) diferente(s)` : `exe_mapequip: tudo igual ao original (${n} unidades)`);
  if (bad) proc.exitCode = 1;
}
