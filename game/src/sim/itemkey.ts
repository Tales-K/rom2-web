/**
 * Chave de um item do servidor no inventário do jogo (não é do exe): o inventário, o equipamento e o save guardam strings. Item comum =
 * o id +0x40 ("33037"); livro (tipo +0x44 = 5) = "id#magia" (o efeito 0x2a); arma/armadura/escudo ENCANTADO (efeitos na lista +0x20, a loja
 * mágica 0x526b5d) = "id#m<tipo>.<valor>.<bits>_…$<preço>": cada efeito com o tipo +0x3c, o valor i32 +0x40 e os bits +0x3d, e o preço
 * +0x1c — cada instância encantada é um item à parte, como no exe (dois itens só se juntam com os mesmos efeitos: 0x52350b).
 * `itemKey` (item → chave) e `itemFromKey` (chave → item novo pelo id, 0x4fbf01, com os efeitos e o preço da vtable+0x4c) são a ponte
 * da mochila do servidor (sim/world.ts `packIds`/`packSetIds`).
 */
import { getI40, setI40 } from "./exe/effects";
import { VT_ARMOR, VT_SHIELD, VT_WEAPON, itemById, itemPrice } from "./exe/items";
import { spellWallObject } from "./exe/spells";
import type { ItemRec, PackRec, UnitRec, WorldRec } from "./exe/types";
import { CListPtrIter } from "./exe/mfc";

/** o id base de uma chave ("33037#m…" → "33037", "3585#10" → "3585") */
export const baseItemId = (key: string): string => key.split("#")[0]!;

/** a definição do items.json pela chave (a da chave, senão a do id base) */
/** alguma chave da lista é do id (só o id +0x40 conta, como na condição "unit has item" do script) */
export const hasItemId = (keys: readonly string[], id: string): boolean => keys.some(k => baseItemId(k) === id);

export function itemDefOf<T>(items: Record<string, T> | undefined, key: string): T | undefined {
  return items?.[key] ?? items?.[baseItemId(key)];
}

/** encantado: arma/armadura/escudo com efeitos na lista +0x20 */
export const isEnchanted = (it: ItemRec): boolean =>
  (it.vtbl === VT_WEAPON || it.vtbl === VT_ARMOR || it.vtbl === VT_SHIELD) && it.magic.length > 0;

/** a magia do livro (tipo +0x44 = 5: o efeito 0x2a com a magia em +0x40; shopBookList 0x524e31), ou undefined */
export function bookSpellOf(it: ItemRec): number | undefined {
  if ((it.f44 & 0xff) !== 5) return undefined;
  const e = it.magic.find(x => (x.f3c & 0xff) === 0x2a);
  return e ? (e.f40 << 16) >> 16 : undefined;
}

export function itemKey(it: ItemRec): string {
  const base = String(it.f40 & 0xffff);
  const spell = bookSpellOf(it);
  if (spell !== undefined) return `${base}#${spell}`;
  if (!isEnchanted(it)) return base;
  return `${base}#m${it.magic.map(e => `${e.f3c & 0xff}.${getI40(e)}.${e.f3d & 0xff}`).join("_")}$${it.f1c | 0}`;
}

/** os efeitos e o preço de uma chave encantada (null se não for) */
export function enchantOf(key: string): { effects: [number, number, number][]; price: number } | null {
  const m = /#m([^$]*)\$(-?\d+)$/.exec(key);
  if (!m) return null;
  const effects = m[1]!.split("_").filter(Boolean).map(s => s.split(".").map(Number) as [number, number, number]);
  return { effects, price: Number(m[2]) };
}

/** o item novo da chave: pelo id (0x4fbf01) e, encantado, os efeitos (carga "Effect" 0x51ca4d com tipo, valor e bits) e o preço
 *  recalculado (vtable+0x4c). null se o id não tem fábrica. */
export function itemFromKey(wd: WorldRec, key: string): ItemRec | null {
  const it = itemById(wd, Number(baseItemId(key)) & 0xffff);
  if (it === null) return null;
  const book = /#(-?\d+)$/.exec(key);
  if (book && (it.f44 & 0xff) === 5) {   // o livro como a loja o faz (0x524e31): o preço da coluna 0x15 da magia e o efeito 0x2a
    const spell = Number(book[1]);
    it.f1c = wd.spellDefCol(spell, 0x15) | 0;
    const e = spellWallObject(wd);
    it.magic.push(e);
    e.f3c = 0x2a;
    e.f40 = (spell << 16) >> 16;
    return it;
  }
  const en = enchantOf(key);
  if (en) {
    for (const [t, v, b] of en.effects) {
      const e = spellWallObject(wd);
      e.f3c = t & 0xff;
      setI40(e, v | 0);
      e.f3d = b & 0xff;
      it.magic.push(e);
    }
    itemPrice(wd, it);
  }
  return it;
}

/** a mochila na ordem do exe: a chave e a contagem +0x42 de cada item (a posição na lista = a posição do pacote 0x22) */
export function packEntries(wd: WorldRec, p: PackRec | null): Array<{ id: string; count: number }> {
  const out: Array<{ id: string; count: number }> = [];
  if (p === null) return out;
  const iter = new CListPtrIter();
  for (let a = iter.first(p.items); a !== 0; a = iter.next()) { const it = wd.itemAt(a); out.push({ id: itemKey(it), count: Math.max(1, it.f42 & 0xffff) }); }
  return out;
}

/** o corpo: a posição do pacote 0x22 (0 arma +0x74, 1 escudo +0x78, lugar − 1 dos lugares +0x208 + 4 × 3..12) e a chave do item */
export function unitBody(u: UnitRec): Array<{ pos: number; key: string }> {
  const out: Array<{ pos: number; key: string }> = [];
  if (u.f74 !== null) out.push({ pos: 0, key: itemKey(u.f74) });
  if (u.f78 !== null) out.push({ pos: 1, key: itemKey(u.f78) });
  for (let k = 3; k < 0xd; k++) { const it = u.slots[k] ?? null; if (it !== null) out.push({ pos: k - 1, key: itemKey(it) }); }
  return out;
}
