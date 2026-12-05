/**
 * A loja da cidade pelo servidor portado (F2 item 12 D3b): o objeto da loja estática do jogo de um jogador (0x68ff30, exe/shop.ts) com
 * as prateleiras do estoque salvo, o herói como cliente e a sessão dele (exe/shopsession.ts). A ShopScene não mexe mais no estoque nem no
 * ouro: manda os pacotes do cliente (0x32 entrar, 0x22 mover, 0x33 comprar, 0x34 vender, 0x35 devolver a mesa, 0x36 sair) e lê de volta
 * as vistas das prateleiras, a mesa, a mochila, o corpo e o ouro.
 * O herói é o registro da criação portada (mission/setup.ts `createHeroRec`: 0x4ea6ab com a ficha, os vestidos pela vtable+0x44 e a
 * mochila), passado pela cena (`heroRec`); vestir e tirar são o pacote 0x22 com o corpo (1). Sem o modelo cru (unit-templates.json) o
 * herói é um substituto [est] (só o jogador, o ouro +0x3c e a mochila +0x7c; +0x92 = 0x7fff: a faixa de carga nunca muda) e o corpo fica
 * fora do exe.
 */
import { fn_0x522289, type CShopRec } from "../sim/exe/shop";
import {
  fn_0x5226f5, packetItemMove, packetShopBuy, packetShopEnter, packetShopLeave, packetShopReturn, packetShopSell, type CShopSessionRec,
  type ShopSessionHooks,
} from "../sim/exe/shopsession";
import { packNew } from "../sim/exe/sack";
import { EXE_GLOBALS, PlayerRec, UnitRec, type ItemRec, type WorldRec } from "../sim/exe/types";
import { VT_HERO } from "../sim/exe/vtables";
import { CListPtrIter } from "../sim/exe/mfc";
import { baseItemId, itemFromKey, itemKey, unitBody } from "../sim/itemkey";
import { packIds, packSetIds } from "../sim/world";
import { gridCompare, stockItemOf, townWorld, type ExeShopTables } from "./shops";
import type { StockItem, TownStock } from "./types";

/** endereços do jogador e da unidade substitutos (identidade: o +0x14 dos itens do cliente na mesa) */
const PLAYER_ADDR = 0x7e000000, HERO_ADDR = 0x7e100000;

/** Um item de uma vista ou da mesa como a cena o mostra. */
export interface ShopCell { key: string; count: number; price: number; idx: number; mine: boolean }

export class TownShop {
  readonly wd: WorldRec;
  readonly cs: CShopRec;
  readonly hero: UnitRec;
  readonly player = new PlayerRec();
  /** o herói é o registro da criação portada (vestir/tirar pelo exe) */
  readonly realHero: boolean;
  private readonly hooks: ShopSessionHooks;

  /** `stock` = as prateleiras salvas; `cfg` = a configuração do DLL (shops.ts `shopAssortment`); `bag` = as chaves da mochila do herói
   *  (uma por unidade, na ordem do inventário); `heroRec` = o registro do herói criado no mundo da loja (com os vestidos), ou null. */
  constructor(exe: ExeShopTables, seed: number, stock: TownStock, cfg: readonly number[], bag: readonly string[], gold: number,
    heroRec?: (wd: WorldRec) => UnitRec | null) {
    this.wd = townWorld(exe, seed);
    this.hooks = { shopAssortment: () => cfg };
    this.cs = fn_0x522289(null);
    stock.shelves.forEach((sh, i) => {
      if (i > 3) return;
      for (const s of sh) {
        if (s.count <= 0) continue;
        const it = itemFromKey(this.wd, s.id);
        if (it === null) continue;
        it.f42 = (s.count << 16) >> 16;
        it.f4d = i + 1;
        this.cs.shelves[i]!.items.push(it);
      }
    });
    this.player.addr = PLAYER_ADDR;
    this.player.f3c = gold | 0;
    const rec = heroRec?.(this.wd) ?? null;
    this.realHero = rec !== null;
    this.hero = rec ?? new UnitRec();
    this.hero.addr = HERO_ADDR;
    this.hero.owner = this.player;
    if (rec === null) {
      this.hero.vtbl = VT_HERO;
      this.hero.f92 = 0x7fff;   // [est] substituto: a faixa de carga nunca muda (0x50f065)
    }
    this.hero.f7c ??= packNew(this.wd);
    packSetIds(this.wd, this.hero.f7c, bag);
    this.exe(() => packetShopEnter(this.wd, this.cs, this.hero, this.hooks));
  }

  /** roda no jogo de um jogador ([0x6044c4]+0x74 = 0) */
  private exe<T>(f: () => T): T {
    const f74 = EXE_GLOBALS.f74;
    EXE_GLOBALS.f74 = 0;
    try { return f(); } finally { EXE_GLOBALS.f74 = f74; }
  }

  get session(): CShopSessionRec | null { return fn_0x5226f5(this.cs, this.hero); }
  get gold(): number { return this.player.f3c | 0; }

  private cell(it: ItemRec, idx: number): ShopCell {
    return { key: itemKey(it), count: it.f42 & 0xffff, price: it.f1c | 0, idx, mine: (it.f14 >>> 0) !== 0 };
  }

  /** a vista da prateleira i (0..3) da sessão: os itens com contagem (o esgotado fica na vista do exe; a cena não o mostra), na ordem da
   *  grade do cliente: a lista que chega é ordenada pelo qsort 0x4b6a3c (Shop_GridSortCaller 0x4b8443, mensagem 0x413 casos 5..8) com
   *  `gridCompare`; `idx` continua a posição na vista do servidor (a dos pacotes). Empate: a ordem do servidor [est: qsort não é estável]. */
  shelf(i: number): ShopCell[] {
    const v = this.session?.views[i]?.items ?? [];
    return v.map((it, k) => this.cell(it, k)).filter(c => c.count > 0)
      .sort((a, b) => gridCompare(Number(baseItemId(a.key)), a.price, Number(baseItemId(b.key)), b.price) || a.idx - b.idx);
  }

  /** a mesa, na ordem */
  table(): ShopCell[] {
    const ss = this.session;
    if (!ss) return [];
    const out: ShopCell[] = [];
    const iter = new CListPtrIter();
    let k = 0;
    for (let a = iter.first(ss.table.items); a !== 0; a = iter.next(), k++) out.push(this.cell(this.wd.itemAt(a), k));
    return out;
  }

  /** as chaves da mochila (uma por unidade) */
  bag(): string[] { return packIds(this.wd, this.hero.f7c); }

  /** o índice na mochila do 1.º item com a chave, ou −1 */
  bagIndex(key: string): number {
    const iter = new CListPtrIter();
    let k = 0;
    for (let a = iter.first(this.hero.f7c!.items); a !== 0; a = iter.next(), k++) if (itemKey(this.wd.itemAt(a)) === key) return k;
    return -1;
  }

  /** a mochila refeita com estas chaves (o herói vestiu/tirou algo fora da loja do exe) */
  setBag(bag: readonly string[]): void { packSetIds(this.wd, this.hero.f7c!, bag); }

  /** soma da compra (quantidade × preço dos da loja na mesa) e da venda (⌊quantidade × preço × 0,5 + 0,5⌋ dos do herói; 0x521ae3) */
  totals(): { buy: number; sell: number } {
    let buy = 0, sell = 0;
    for (const c of this.table()) {
      if (!c.mine) buy += c.count * c.price;
      else if (c.price !== 0) sell += Math.trunc(c.count * c.price * 0.5 + 0.5);
    }
    return { buy, sell };
  }

  private move(src: number, srcPos: number, dst: number, dstPos: number, n: number): void {
    this.exe(() => packetItemMove(this.wd, this.cs, this.hero, src, srcPos, dst, dstPos, n, this.hooks));
  }
  /** da vista da prateleira para o fim da mesa (pacote 0x22: 5..8 → 4) */
  shelfToTable(shelf: number, idx: number, n = 1): void { this.move(5 + shelf, idx, 4, 0x7fff, n); }
  /** da mochila para o fim da mesa (2 → 4) */
  bagToTable(idx: number, n = 1): void { this.move(2, idx, 4, 0x7fff, n); }
  /** da mesa de volta: o da loja à prateleira dele (4 → 5; Shop_SellToShopkeeper acha a prateleira), o do herói ao fim da mochila (4 → 2) */
  tableBack(idx: number): void {
    const c = this.table()[idx];
    if (!c) return;
    if (c.mine) this.move(4, idx, 2, 0x7fff, c.count);
    else this.move(4, idx, 5, 0, c.count);
  }
  /** veste o item da posição `idx` da mochila (pacote 0x22: 2 → 1; o que não serve, e o tirado, voltam para a mochila nessa posição) */
  equip(idx: number): void { this.move(2, idx, 1, 0, 1); }
  /** tira o vestido da posição `pos` do corpo (0 arma, 1 escudo, lugar − 1 da armadura) para o fim da mochila (1 → 2) */
  unequip(pos: number): void { this.move(1, pos, 2, 0x7fff, 1); }
  /** o corpo (sim/itemkey.ts `unitBody`) */
  body(): Array<{ pos: number; key: string }> { return unitBody(this.hero); }
  buy(): void { this.exe(() => packetShopBuy(this.wd, this.cs, this.hero, this.hooks)); }
  sell(): void { this.exe(() => packetShopSell(this.wd, this.cs, this.hero, this.hooks)); }
  /** devolve a mesa (pacote 0x35) */
  undo(): void { this.exe(() => packetShopReturn(this.wd, this.cs, this.hero, this.hooks)); }
  /** sai (pacote 0x36: devolve a mesa e a sessão acaba) */
  leave(): void { this.exe(() => packetShopLeave(this.wd, this.cs, this.hero, this.hooks)); }

  /** as prateleiras da loja como estoque salvo (os itens com contagem, na ordem do exe); os da loja que estão na mesa entram na
   *  prateleira deles (+0x4d), como a saída (0x5220d9) os devolveria */
  stock(key: string, names: Map<number, string> = new Map()): TownStock {
    const shelves: StockItem[][] = this.cs.shelves.map(sh => sh.items.filter(it => (it.f42 & 0xffff) > 0).map(it => stockItemOf(it, names)));
    const ss = this.session;
    if (ss) {
      const iter = new CListPtrIter();
      for (let a = iter.first(ss.table.items); a !== 0; a = iter.next()) {
        const it = this.wd.itemAt(a);
        if ((it.f14 >>> 0) === 0) shelves[Math.max(0, Math.min(3, (it.f4d & 0xff) - 1))]!.push(stockItemOf(it, names));
      }
    }
    return { key, shelves };
  }
}

/** o inventário do herói pelas chaves da mochila (contagens somadas por chave, na ordem da 1.ª) */
export function inventoryOf(bag: readonly string[]): Array<{ id: string; count?: number }> {
  const m = new Map<string, number>();
  for (const k of bag) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].map(([id, n]) => (n > 1 ? { id, count: n } : { id }));
}

/** as chaves da mochila pelo inventário (uma por unidade) */
export function bagOf(inv: ReadonlyArray<{ id: string; count?: number }>): string[] {
  const out: string[] = [];
  for (const e of inv) for (let k = Math.max(1, e.count ?? 1); k > 0; k--) out.push(e.id);
  return out;
}
