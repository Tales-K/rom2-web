/**
 * Prova da imagem sintética das tabelas de itens (exe/itemdata.ts, item 9 da F2 etapa 4): o `ExeData` montado do
 * public/data/item-tables.json (tools/data/item_tables.py, da data.bin) contra o despejo da imagem do exe (refs/oracle/item_tables.json,
 * tools/re/oracle/dump_item_tables.py), por tudo o que exe/items.ts e exe/shop.ts leem: a quantidade de cada tabela e, em cada registro,
 * o nome (+4), as colunas (+8: quantidade +0x10 e os valores), os 14 bytes +0x1c (armas, armaduras, escudos), os 9 doubles +0x20 bit a
 * bit (shapes, materiais), o byte +0x1c e o texto +0x40 dos itens mágicos. Sem o despejo ou sem o json: pulado. Rodar em game/:
 *   npx tsx src/sim/test/exe_itemdata.ts
 */
import { exeDataFromTables, type ItemTablesJson } from "../exe/itemdata";
import { TBL_ARMORS, TBL_MAGIC_ITEMS, TBL_MATERIALS, TBL_PARAMS, TBL_SHAPES, TBL_SHIELDS, TBL_WEAPONS } from "../exe/items";
import type { ExeData } from "../exe/types";
import { dumpExeData, existsSync, proc, readFileSync } from "./exe_recon";

const JSON_PATH = "public/data/item-tables.json";
const dump = dumpExeData();
if (!dump || !existsSync(JSON_PATH)) {
  console.log(`exe_itemdata: sem ${dump ? JSON_PATH : "refs/oracle/item_tables.json"}; pulado.`);
} else {
  const syn = exeDataFromTables(JSON.parse(readFileSync(JSON_PATH, "utf8")) as ItemTablesJson);
  const errs: string[] = [];
  const str = (d: ExeData, a: number): string => {
    const p = d.u32(a), n = d.u32((p - 8) >>> 0) | 0;
    let s = "";
    for (let i = 0; i < n; i++) s += String.fromCharCode(d.u8(p + i));
    return `${s}|${d.u8(p + n)}`;   // o NUL no fim
  };
  const eq = (what: string, a: unknown, b: unknown) => { if (a !== b && errs.length < 20) errs.push(`${what}: sintético ${String(a)} ≠ exe ${String(b)}`); };
  const bits = (d: ExeData, a: number) => { const v = new DataView(new ArrayBuffer(8)); v.setFloat64(0, d.f64(a), true); return `${v.getUint32(4, true).toString(16)}:${v.getUint32(0, true).toString(16)}`; };
  let n = 0;
  const TABLES: [string, number, number, "shape" | "param" | "item" | "magic"][] = [
    ["shapes", TBL_SHAPES, 0x68, "shape"], ["materiais", TBL_MATERIALS, 0x68, "shape"], ["parâmetros", TBL_PARAMS, 0x1c, "param"],
    ["armaduras", TBL_ARMORS, 0x40, "item"], ["escudos", TBL_SHIELDS, 0x40, "item"], ["armas", TBL_WEAPONS, 0x40, "item"],
    ["mágicos", TBL_MAGIC_ITEMS, 0x44, "magic"],
  ];
  for (const [name, tbl, stride, kind] of TABLES) {
    const cnt = dump.u32(tbl + 8);
    eq(`${name}.quantidade`, syn.u32(tbl + 8), cnt);
    for (let i = 0; i < cnt; i++) {
      const rs = (syn.u32(tbl + 4) + i * stride) >>> 0, rd = (dump.u32(tbl + 4) + i * stride) >>> 0, w = `${name}[${i}]`;
      eq(`${w}.nome`, str(syn, rs + 4), str(dump, rd + 4));
      if (kind === "shape") {
        for (let k = 0; k < 9; k++) eq(`${w}.double[${k}]`, bits(syn, rs + 0x20 + 8 * k), bits(dump, rd + 0x20 + 8 * k));
      } else {
        const c = dump.u32(rd + 0x10);
        eq(`${w}.colunas`, syn.u32(rs + 0x10), c);
        for (let k = 0; k < c; k++) eq(`${w}.col[${k}]`, syn.u32(syn.u32(rs + 0xc) + 4 * k), dump.u32(dump.u32(rd + 0xc) + 4 * k));
      }
      if (kind === "item") for (let k = 0; k < 14; k++) eq(`${w}.+0x${(0x1c + k).toString(16)}`, syn.u8(rs + 0x1c + k), dump.u8(rd + 0x1c + k));
      if (kind === "magic") { eq(`${w}.+0x1c`, syn.u32(rs + 0x1c), dump.u32(rd + 0x1c)); eq(`${w}.efeitos`, str(syn, rs + 0x40), str(dump, rd + 0x40)); }
      n++;
    }
  }
  if (errs.length) { for (const e of errs) console.log(`  FALHOU ${e}`); console.log(`exe_itemdata: ${errs.length} FALHA(S)`); proc.exitCode = 1; }
  else console.log(`exe_itemdata: ${n} registros iguais ao despejo do exe`);
}
