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
 * Com as tabelas do exe (data/item-tables.json e data/spells.json), o estoque vem do servidor portado (`generateStockExe`: o objeto da
 * loja 0x522289 e Shop_Generate 0x522767, exe/shop.ts); o gerador abaixo fica só para quando elas faltam.
 * Bit Elven (0x80000) acrescentado à prateleira 3 da loja druida (conversa 675/78): candidatos Elven do items.json com material da
 * máscara e preço na faixa, quando o campaign-shops.json não tem essa variante (estágios 60/70).
 */
import { V_DONE, getVar, hashSeed, rng, stageOf } from "./engine";
import type { CampaignState, PoolItem, ShopCandidate, ShopsData, StockItem, TownStock } from "./types";
import { fn_0x522289, shopRegenerateMsg3f } from "../sim/exe/shop";
import { EXE_GLOBALS, MapRec, WorldRec, type ItemRec } from "../sim/exe/types";
import { exeDataFromTables, type ItemTablesJson } from "../sim/exe/itemdata";
import { spellDefColumns, type SpellJsonLike } from "../sim/spells";
import { Rng } from "../sim/rng";
import { bookSpellOf, isEnchanted, itemKey } from "../sim/itemkey";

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

/**
 * O bit 2 do byte de flags do item no cliente (+8): o decodificador 0x4387b2 zera tudo menos 0x60 e faz OR com o byte +4 do registro do
 * id em world/data/itemname.pkt (0x474268, mapa 0x6225c0). Esse byte é 2/6/7/0x17 nas armas, armaduras, escudos, joias, poções e
 * pergaminhos e 4/5/1 nos cajados e roupas de mago (4), livros (5) e itens de missão (1). A regra abaixo reproduz o bit nos 491 ids do
 * itemname.pkt sem nenhuma diferença (conferido com o arquivo: material 0xf = roupas de mago; arma de classe 0xd/0xe = cajados;
 * classe 0xe: livros 1..5 e itens de missão 0x4d..0x60 menos o tesouro 0x53).
 */
export function itemPktFlag2(id: number): boolean {
  const lo = id & 0xff, slot = (id >> 8) & 15;
  if ((id >> 12) === 0xf) return false;
  if (slot === 1 && ((lo & 0x1f) === 0xd || (lo & 0x1f) === 0xe)) return false;
  if ((id & 0xff00) === 0xe00 && (lo >= 1 && lo <= 5 || lo >= 0x4d && lo <= 0x60 && lo !== 0x53)) return false;
  return true;
}

/** A comparação do cliente (Shop_GridSortCompare 0x4b6790): itens com o bit 2 (`itemPktFlag2`) antes, depois o slot do id ((id >> 8) & 15),
 *  o grupo da arma (só slot 1) e o preço (o modificador 1, 0x4b6680), todos crescentes; 0 nos empates. */
export function gridCompare(aBase: number, aPrice: number, bBase: number, bPrice: number): number {
  const fa = itemPktFlag2(aBase & 0xffff) ? 1 : 0, fb = itemPktFlag2(bBase & 0xffff) ? 1 : 0;
  if (fa !== fb) return fb - fa;
  const sa = (aBase >> 8) & 15, sb = (bBase >> 8) & 15;
  if (sa !== sb) return sa - sb;
  const ga = sa === 1 ? weaponGroup(aBase & 31) : 1, gb = sb === 1 ? weaponGroup(bBase & 31) : 1;
  return ga - gb || aPrice - bPrice;
}

/** Ordem da grade da loja (qsort do cliente 0x4b6790, `gridCompare`); desempate por nome/id (estável) [est: o qsort não é estável]. */
export function compareStock(a: StockItem, b: StockItem): number {
  return gridCompare(a.base, a.price, b.base, b.price) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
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

/** As tabelas do exe que a loja da cidade pela porta lê (data/item-tables.json e data/spells.json). */
export interface ExeShopTables { items: ItemTablesJson; spells: Record<string, SpellJsonLike> }

/** A configuração do DLL (GetShopAssortment, ord 15): as 4 prateleiras da cidade no estado da campanha; sem elas, a do
 *  campaign-shops.json do estágio (como `generateStock`); prateleira sem nada = zeros. */
export function shopAssortment(st: CampaignState, shops: ShopsData, town: number): number[] {
  const cfg = st.shops[String(town)] ?? [];
  const byStage = shops.towns[String(town)] ?? {};
  const sk = stageKey(Object.keys(byStage), stageOf(st));
  const data = sk ? byStage[sk] ?? [] : [];
  const out: number[] = [];
  for (let s = 0; s < 4; s++) {
    const d = data.find(x => x.shelf === s);
    const c = cfg[s] ?? (d ? { min: d.min, max: d.max, count: d.count, qty: d.qty, mask: parseInt(d.mask, 16) } : undefined);
    out.push(c?.min ?? 0, c?.max ?? 0, c?.count ?? 0, c?.qty ?? 0, (c?.mask ?? 0) >>> 0);
  }
  return out;
}

/** O item do servidor como item da grade: a chave (sim/itemkey.ts: o id +0x40; o encantado com os efeitos e o preço; o livro com a
 *  magia do efeito 0x2a: "id#magia"), preço +0x1c, quantidade +0x42. */
export function stockItemOf(it: ItemRec, names: Map<number, string>): StockItem {
  const base = it.f40 & 0xffff;
  const spell = bookSpellOf(it);
  return {
    id: itemKey(it), base, name: names.get(base) ?? "", price: it.f1c | 0, count: Math.max(1, it.f42 & 0xffff),
    ...(spell !== undefined ? { spell } : {}),
  };
}

/** Um mundo do exe sem mapa, só com as tabelas de itens/magias e o rand() (a loja da cidade; itemkey.ts). */
export function townWorld(exe: ExeShopTables, seed: number): WorldRec {
  const wd = new WorldRec(new MapRec());
  wd.data = exeDataFromTables(exe.items);
  wd.spellDefCol = (id, col) => { const row = exe.spells[String(id)]; return row ? spellDefColumns(row)[col] ?? 0 : 0; };
  let next = 0x1000000;
  wd.allocObj = () => { const a = next; next = (a + 0x100) >>> 0; return a; };
  wd.allocPack = () => { const a = next; next = (a + 0x40) >>> 0; return a; };
  wd.rng = new Rng(seed);
  return wd;
}

/**
 * O estoque pela porta do servidor (exe/shop.ts): o objeto da loja da cidade (a loja estática 0x68ff30 do jogo de um jogador:
 * 0x522289) gerado pela mensagem 0x3f (0x521083 → Shop_Generate 0x522767) com a configuração do DLL. O rand() do servidor do original
 * é semeado pelo relógio; aqui a semente é a do save + cidade + chave (estável na mesma visita) [est]. Itens comuns de mesmo id na mesma
 * prateleira se juntam; cada encantado é um item à parte, com os efeitos e o preço na chave (sim/itemkey.ts); a grade segue a ordem do
 * cliente (0x4b6790, `compareStock`).
 */
export function generateStockExe(st: CampaignState, shops: ShopsData, town: number, exe: ExeShopTables, key: string, pool: PoolItem[] = []): TownStock {
  const wd = townWorld(exe, hashSeed(st.seed, town, key) >>> 0);
  const cs = fn_0x522289(null);
  const f74 = EXE_GLOBALS.f74;
  EXE_GLOBALS.f74 = 0;   // o jogo de um jogador ([0x6044c4]+0x74 = 0): a configuração vem do DLL
  try {
    const cfg = shopAssortment(st, shops, town);
    shopRegenerateMsg3f(wd, cs, { shopAssortment: () => cfg });
  } finally {
    EXE_GLOBALS.f74 = f74;
  }
  const names = new Map(pool.map(p => [p.id, p.name] as const));
  const shelves = cs.shelves.map(sh => {
    const by = new Map<string, StockItem>();
    const one: StockItem[] = [];
    for (const it of sh.items) {
      const s = stockItemOf(it, names);
      if (isEnchanted(it)) { one.push(s); continue; }   // cada instância encantada é um item à parte (como no exe)
      const e = by.get(s.id);
      if (e) e.count += s.count; else by.set(s.id, s);
    }
    return [...by.values(), ...one].sort(compareStock);
  });
  return { key, shelves };
}

/**
 * Estoque atual da loja da cidade (gera e guarda em `st.stock` se o estágio/configuração/missões concluídas mudaram).
 * O estoque persiste no save: compras e vendas o alteram (takeFromStock/putInStock).
 * Com `exe` (as tabelas do exe), a geração é a do servidor portado (`generateStockExe`) e, como na entrada na loja (0x5228c1), a
 * prateleira 0 vazia gera de novo; sem elas, o gerador antigo (`generateStock`).
 */
export function shopStock(st: CampaignState, shops: ShopsData, town: number, pool: PoolItem[] = [], exe?: ExeShopTables): TownStock {
  const cur = st.stock[String(town)];
  if (exe) {
    const cfg = shopAssortment(st, shops, town);
    const key = `${EXE_GEN_VERSION}|${stageOf(st)}|${doneCount(st)}|${cfg.join(",")}`;
    if (cur && cur.key === key && (cur.shelves[0]?.length ?? 0) > 0) return cur;
    const fresh = generateStockExe(st, shops, town, exe, key, pool);
    st.stock[String(town)] = fresh;
    return fresh;
  }
  const fresh = generateStock(st, shops, town, pool);
  if (cur && cur.key === fresh.key) return cur;
  st.stock[String(town)] = fresh;
  return fresh;
}
/** versão da geração pela porta (chave do estoque guardado). "exe1" (b730565) juntava os encantados de mesmo id numa pilha de itens
 *  comuns: o estoque guardado com ela é gerado de novo na entrada (o inventário e o vestido do save não mudam: ids comuns são chaves
 *  válidas, sim/itemkey.ts). */
const EXE_GEN_VERSION = "exe2";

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
