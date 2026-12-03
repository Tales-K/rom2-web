/**
 * Estoque das lojas (puro). Configuração [cidade][prateleira] = {min,max,count,qty,mask} no estado da campanha (Scenario.dll);
 * candidatos de cada prateleira em data/campaign-shops.json (tools/data/campaign.py, exe 0x5254e7/0x524bca/0x5247db/0x524e31).
 * Método, endereços e conferência com a memória do original: notes/shop-stock.md.
 *
 * Máscara (conferida na memória do original): 0x400000 armas de guerreiro, 0x8000000 cajados de mago (só com 0x20000000),
 * 0x1000000 armaduras, 0x800000 escudos, 0x4000000 livros+pergaminhos+poções, 0x20000000 itens mágicos.
 * Geração (exe 0x525f67, a mesma para guerreiro e mago: o herói não entra na conta):
 *  - livros: todos os candidatos na faixa, 1 unidade; poções: as 6 fixas, 51..100 unidades;
 *  - pergaminhos: por magia 1..29 sorteia a variante (Scroll/SuperScroll, 50%) e fica se o preço estiver na faixa;
 *  - `count` sorteios uniformes entre os demais candidatos (o exe pula livros), cada um com 1 + rand(qty) unidades (rand inclusivo)
 *    se não for mágico; numa prateleira mágica o item recebe propriedades (sempre; 49% com 0x10000000) e sai se o preço final
 *    passar da faixa (até 10×count descartes). O encantamento (0x526b5d) não foi decifrado: o item mágico entra com o preço base.
 *  - ordem da grade = qsort do cliente (0x4b6790): slot do id crescente (escudo 2 antes de elmo 6, armadura 7..12; armas por grupo
 *    espada/machado/lança/maça/arco/outros), depois preço. Por isso a 1ª prateleira de Plagat e Kaarg mostra só escudos no topo.
 * O original sorteia de novo a cada chegada à cidade (mensagem 0x3f) e ao carregar; aqui a semente é estável por save + cidade +
 * estágio + missões concluídas (reabre igual na mesma visita; repõe depois de cada missão vencida).
 * Bit Elven (0x80000) acrescentado à prateleira 3 da loja druida (conversa 675/78): candidatos Elven do items.json com material da
 * máscara e preço na faixa, quando o campaign-shops.json não tem essa variante (estágios 60/70).
 */
import { V_DONE, getVar, hashSeed, rng, stageOf } from "./engine";
import type { CampaignState, PoolItem, ShopCandidate, ShopsData, StockItem, TownStock } from "./types";

const MAT_BITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15];   // bit k -> material (Bone, 13, é pulado) [exe 0x524c77]
const MATERIALS = ["Iron", "Bronze", "Steel", "Silver", "Gold", "Mithrill", "Adamantium", "Meteoric", "Wood", "Magic Wood", "Leather",
  "Hard Leather", "Dragon Leather", "Bone", "Crystal", "None"];
export const ELVEN_BIT = 0x80000;
export const M_WEAPONS = 0x400000, M_SHIELDS = 0x800000, M_ARMOR = 0x1000000, M_BOOKS = 0x4000000, M_MAGE_WEAPONS = 0x8000000,
  M_HALF_MAGIC = 0x10000000, M_MAGIC = 0x20000000;
/** versão da regra de geração (muda a chave: saves antigos geram o estoque de novo) */
const GEN_VERSION = "v2";

/** Candidato com os campos de geração (campaign-shops.json). */
type Cand = ShopCandidate & {
  kind?: "weapon" | "armor" | "shield" | "book" | "scroll" | "potion"; filterPrice?: number; magicCapacity?: number;
  scrollSpell?: number; variant?: "scroll" | "superScroll";
};

/** Chave de estágio do campaign-shops.json: a maior ≤ estágio (ou a menor). */
export function stageKey(keys: string[], stage: number): string | undefined {
  const ns = keys.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  let best: number | undefined;
  for (const n of ns) if (n <= stage) best = n;
  return String(best ?? ns[0]);
}

/** Categorias que a prateleira vende, pela máscara [exe 0x5254e7]. `mageArmor` = cajados de mago (nome mantido por compatibilidade). */
export function shelfAccepts(mask: number): { weapons: boolean; armor: boolean; shields: boolean; mageArmor: boolean; books: boolean; magic: boolean } {
  const magic = !!(mask & M_MAGIC);
  return {
    weapons: !!(mask & M_WEAPONS) || (!!(mask & M_MAGE_WEAPONS) && magic), armor: !!(mask & M_ARMOR), shields: !!(mask & M_SHIELDS),
    mageArmor: !!(mask & M_MAGE_WEAPONS) && magic, books: !!(mask & M_BOOKS), magic,
  };
}

/** Grupo de arma da ordem da grade (cliente 0x4b6790): classe 1..6 espadas, 18..19 machados, 15..17 lanças, 7..12 maças, 20..22 arcos. */
function weaponGroup(cls: number): number {
  if (cls >= 1 && cls <= 6) return 1;
  if (cls >= 18 && cls <= 19) return 2;
  if (cls >= 15 && cls <= 17) return 3;
  if (cls >= 7 && cls <= 12) return 5;
  if (cls >= 20 && cls <= 22) return 6;
  return 7;
}

/** Ordem da grade da loja (qsort do cliente 0x4b6790): slot do id, grupo da arma, preço; desempate por nome/id (estável). */
export function compareStock(a: StockItem, b: StockItem): number {
  const sa = (a.base >> 8) & 15, sb = (b.base >> 8) & 15;
  if (sa !== sb) return sa - sb;
  const ga = sa === 1 ? weaponGroup(a.base & 31) : 1, gb = sb === 1 ? weaponGroup(b.base & 31) : 1;
  return ga - gb || a.price - b.price || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/** Quantas missões já foram concluídas (vars[896+m]): o original repõe a loja a cada chegada; aqui, a cada missão vencida. */
function doneCount(st: CampaignState): number {
  let n = 0;
  for (let m = 0; m < 128; m++) if (getVar(st, V_DONE + m)) n++;
  return n;
}

export function generateStock(st: CampaignState, shops: ShopsData, town: number, pool: PoolItem[] = []): TownStock {
  const stage = stageOf(st);
  const cfg = st.shops[String(town)] ?? [];
  const byStage = shops.towns[String(town)] ?? {};
  const sk = stageKey(Object.keys(byStage), stage);
  const data = sk ? byStage[sk] ?? [] : [];
  const key = `${GEN_VERSION}|${sk}|${doneCount(st)}|${cfg.map(c => `${c.mask >>> 0}:${c.min}:${c.max}`).join(",")}`;
  const r = rng(hashSeed(st.seed, town, key));
  const rand = (n: number) => Math.floor(r() * (n + 1));   // rand(n) do exe: 0..n inclusivo [0x51fa25]
  const shelves: StockItem[][] = [];
  for (let s = 0; s < 4; s++) {
    const d = data.find(x => x.shelf === s);
    const c = cfg[s] ?? (d ? { min: d.min, max: d.max, count: d.count, qty: d.qty, mask: parseInt(d.mask, 16) } : undefined);
    const items = new Map<string, StockItem>();
    const add = (it: StockItem) => {
      const e = items.get(it.id);
      if (e) e.count += it.count; else items.set(it.id, { ...it });
    };
    if (!c || !c.count && !c.mask) { shelves.push([]); continue; }
    const lo = c.min ?? 0, hi = c.max ?? Infinity;
    const magic = !!(c.mask & M_MAGIC);
    const inRange = (p: number) => p >= lo && p <= hi;
    const toItem = (k: Cand): StockItem => ({
      id: k.spell !== undefined ? `${k.id}#${k.spell}` : String(k.id), base: k.id ?? 0, name: k.name, price: k.price ?? 0, count: 1,
      ...(k.spell !== undefined ? { spell: k.spell } : {}),
    });
    const draw: StockItem[] = [];
    const scrolls = new Map<number, Partial<Record<"scroll" | "superScroll", Cand>>>();
    for (const k of (d?.candidates ?? []) as Cand[]) {
      if (k.id === null || k.price === null || k.inItemsJson === false) continue;
      const fp = k.filterPrice ?? k.price;
      if (k.kind === "scroll" && k.scrollSpell !== undefined) {
        const e = scrolls.get(k.scrollSpell) ?? {};
        e[k.variant ?? "scroll"] = k;
        scrolls.set(k.scrollSpell, e);
      } else if (k.fixed && (k.spell !== undefined || k.kind === "book")) {
        if (inRange(fp)) add(toItem(k));                                   // livros: todos, 1 unidade
      } else if (k.fixed) {
        add({ ...toItem(k), count: 51 + rand(49) });                       // poções: 1 + rand(49) + 50 [0x526124]
      } else if (k.spell !== undefined) {
        if (inRange(fp)) add(toItem(k));                                   // formato antigo do json (livro sem `fixed`)
      } else if (magic && k.kind === "weapon") {
        if (!(lo > 0 && Math.pow(lo, 0.4) > (k.magicCapacity ?? Infinity))) draw.push(toItem(k));   // [0x524b33]
      } else if (inRange(fp) || (magic && k.kind === undefined)) {
        draw.push(toItem(k));
      }
    }
    // pergaminhos: variante sorteada por magia (random1(2) == 1 -> Scroll) [0x525312]
    for (const sp of [...scrolls.keys()].sort((a, b) => a - b)) {
      const v = scrolls.get(sp)!;
      const k = 1 + rand(1) === 1 ? v.scroll : v.superScroll;
      if (k && inRange(k.filterPrice ?? k.price ?? 0)) draw.push(toItem(k));
    }
    if ((c.mask & ELVEN_BIT) && town === 3) {
      const mats = new Set(MAT_BITS.filter((_, k) => (c.mask >>> k) & 1).map(i => MATERIALS[i]));
      const have = new Set(draw.map(x => x.id));
      for (const p of pool) {
        if (p.shape !== "Elven" || !p.material || !mats.has(p.material) || p.price < lo || p.price > hi || have.has(String(p.id))) continue;
        const kind = p.kind ?? "";
        if (!(kind === "weapon" && c.mask & (M_WEAPONS | M_MAGE_WEAPONS) || kind === "armor" && c.mask & M_ARMOR || kind === "shield" && c.mask & M_SHIELDS)) continue;
        draw.push({ id: String(p.id), base: p.id, name: p.name, price: p.price, count: 1 });
      }
    }
    if (draw.length) {
      let rejects = 0;
      for (let n = 0; n < c.count && rejects <= 10 * c.count; n++) {
        const it = draw[rand(draw.length - 1)];
        // prateleira mágica: encanta sempre (49% com 0x10000000); o preço final tem de ficar na faixa [0x52659e]
        const enchanted = magic && (!(c.mask & M_HALF_MAGIC) || rand(100) > 50);
        if (magic && !inRange(it.price)) { n--; rejects++; continue; }
        add({ ...it, count: enchanted ? 1 : 1 + rand(Math.max(0, c.qty)) });
      }
    }
    shelves.push([...items.values()].sort(compareStock));
  }
  return { key, shelves };
}

/**
 * Estoque atual da loja da cidade (gera e guarda em `st.stock` se o estágio/configuração/missões concluídas mudaram).
 * O estoque persiste no save: compras e vendas o alteram (takeFromStock/putInStock).
 */
export function shopStock(st: CampaignState, shops: ShopsData, town: number, pool: PoolItem[] = []): TownStock {
  const fresh = generateStock(st, shops, town, pool);
  const cur = st.stock[String(town)];
  if (cur && cur.key === fresh.key) return cur;
  st.stock[String(town)] = fresh;
  return fresh;
}

export function takeFromStock(st: CampaignState, town: number, shelf: number, id: string, n = 1): boolean {
  const s = st.stock[String(town)]?.shelves[shelf];
  const it = s?.find(x => x.id === id);
  if (!s || !it || it.count < n) return false;
  it.count -= n;
  if (it.count <= 0) s.splice(s.indexOf(it), 1);
  return true;
}

/**
 * Item vendido pelo jogador vai para a prateleira cuja máscara tem a categoria do item [exe 0x521d4c]: arma -> 0x400000,
 * armadura/escudo -> 0x1000000, livro/pergaminho/poção -> 0x4000000; primeiro uma prateleira não mágica, senão uma mágica.
 */
export function putInStock(st: CampaignState, town: number, item: StockItem, kind: "weapon" | "armor" | "shield" | "mageArmor" | "book" | "other"): number {
  const stock = st.stock[String(town)];
  const cfg = st.shops[String(town)] ?? [];
  if (!stock) return -1;
  const cat = kind === "weapon" ? M_WEAPONS : kind === "book" || kind === "other" ? M_BOOKS : M_ARMOR;
  let shelf = cfg.findIndex(c => (c.mask & cat) && !(c.mask & M_MAGIC));
  if (shelf < 0) shelf = cfg.findIndex(c => c.mask & cat);
  if (shelf < 0 && kind === "weapon") shelf = cfg.findIndex(c => (c.mask & M_MAGE_WEAPONS) && (c.mask & M_MAGIC));
  if (shelf < 0) shelf = cfg.findIndex(c => c.mask & M_MAGIC);
  if (shelf < 0) shelf = 0;
  const s = stock.shelves[shelf] ?? (stock.shelves[shelf] = []);
  const e = s.find(x => x.id === item.id);
  if (e) e.count += item.count; else { s.push({ ...item }); s.sort(compareStock); }
  return shelf;
}
