import { Container, Graphics, Rectangle, Sprite, Texture, type FederatedPointerEvent, type FederatedWheelEvent } from "pixi.js";
import { Scene } from "../core/scene";
import { makeText } from "../ui/text";
import { Nav, Texts, ensureHero, loadStrip, loadTexOr, onKey, safeEnter, spr, type StripInfo } from "../town/common";
import type { Game } from "../core/game";
import { warm, warmTextures } from "../ui/prefetch";
import { ItemCatalog, type ItemDef, type Shelf } from "../town/items";
import { itemDescLines } from "../town/itemdesc";
import type { SpellJsonLike } from "../sim/spells";
import { campaignCtx, loadExeShopTables, loadItemPool, loadShopsData, townDef, type CampaignCtx } from "../campaign/runtime";
import { ELVEN_BIT, putInStock, shelfAccepts, shopAssortment, shopStock, takeFromStock } from "../campaign/shops";
import { TownShop, bagOf, inventoryOf } from "../campaign/townshop";
import { hashSeed } from "../campaign/engine";
import type { TownStock } from "../campaign/types";
import type { UnitRec, WorldRec } from "../sim/exe/types";
import { frame640, type Frame640 } from "../ui/frame640";
import { openGameMenuIn } from "../ui/gamemenu";
import { showTipWindow, tipsEnabled, type TipWindow } from "../ui/tipwin";
import { Hint } from "../ui/hint";
import { ShopVoices, type ShopDir } from "../town/shopvoices";
import { playLoopSound, playSound, townKeyOf, type TownKey } from "../core/sounds";
import type { LoopVoice } from "../core/audio";
import { Ambience } from "../core/ambience";
import { LoopAnim, ORIG_TIMING, RampLoop, StepClock, exeRandom, shopIdleDue } from "../ui/anim";
import { HeroPanel } from "../town/heropanel";
import { enchantOf } from "../sim/itemkey";
import { loadShopHit, type ShopRegion, type ShopTownKey } from "../town/shophit";
import type { RegionSet } from "../ui/hitmap";
import { applyThemeCursor } from "../ui/cursor";
import { pixiHitLabel, type HitProbe } from "../ui/hitdebug";

/** shop.json das lojas de Kaarg/acampamento (tools/pipeline/town.py:build_shop_variant). */
type Box = { x: number; y: number; w: number; h: number };
type VarShopMeta = ShopMeta & { hili?: Record<string, Box>; extra?: Record<string, Box> };

/** Aba/realce de uma prateleira pela máscara: livros+poções, Elven, mágica, armas, armaduras. */
function shelfKindOf(mask: number): string {
  const a = shelfAccepts(mask);
  if (a.books) return "potion";
  if (mask & ELVEN_BIT || (a.magic && !((mask >>> 15) & 0x7f))) return "elven";
  if (a.magic) return "magic";
  if (a.weapons || a.shields) return "weapon";
  return "armor";
}

const BASE = "assets/ui/shop/";
const HUD = "assets/ui/hud/";
const INN = "assets/ui/inn/";
const TEX = ["scene", "frame", "inv", "menu", "table", "cell_shop", "cell_mine", "backinvs", "money", "arrow1", "arrow2", "arrow3", "arrow4",
  ...[1, 2, 3, 4, 5, 6, 7].flatMap(n => [`costs${n}`, `costm${n}`])];
/** o que cada variante (Kaarg, acampamento) troca; o resto vem da arte de Plagat */
const OWN = new Set(["scene", "frame", "inv", "menu", "table", "arrow1", "arrow2", "arrow3", "arrow4"]);
type KeeperMeta = { x: number; y: number; idle?: StripInfo; rest?: StripInfo; yes: StripInfo; no: StripInfo };
type ShopMeta = { anims: Record<string, { x: number; y: number } & StripInfo>; keeper?: KeeperMeta };
/** um gesto do lojista: quadros da faixa + LoopAnim "once" com a faixa de índices que o exe mostra */
interface Gesture { frames: Texture[]; anim: LoopAnim }
/**
 * Lojista (vídeo movies/shopanim*), como no exe (notes/anim-loop.md): passo de 100 ms; parado no quadro de repouso; a cada passo, se nada
 * toca e `shopIdleDue(desde o fim do último gesto)`, começa um gesto ocioso. Plagat (0x4bb3d7): Pose2-3 quadros 2..28 (o "ida e volta" está
 * nos próprios quadros), "yes" (Yes 2..12) depois de comprar/vender e "no" (No 2..12) sem dinheiro, enfileirados se o ocioso estiver tocando.
 * Kaarg (0x4c28c6) / acampamento (0x4bf908): ocioso = a1 OU a2 sorteados (random(2)); comprar/vender = a2 (o mesmo bit 0x20 de Plagat, só se
 * nada estiver tocando); sem dinheiro = nada (o bit 0x40 não tem animação nessas lojas).
 */
interface Keeper { sprite: Sprite; rest: Texture; idle: Gesture[]; yes?: Gesture; no?: Gesture; cur?: Gesture; queue: Gesture[]; since: number; variant: boolean }

/** Pré-carrega a loja em segundo plano (as imagens fixas, as animações e os dados de itens; os ícones são carregados sob demanda). */
export async function prefetch(game: Game): Promise<void> {
  const meta = await game.data.tryJson<ShopMeta>(BASE + "shop.json");
  if (!meta) return;
  await Promise.all(["data/texts/town.json", "data/texts/main.json", "data/items.json"].map(p => game.data.tryJson(p)));
  await warmTextures(game, [...TEX.map(n => `${BASE}${n}.webp`), `${HUD}invframe.png`, `${HUD}backinv.png`, `${HUD}humanbackr.png`, `${HUD}humanbackl.png`, `${HUD}bookclosed.png`,
    ...Object.values(meta.anims).map(a => BASE + "anim/" + a.strip)]);
}
type Txt = ReturnType<typeof makeText>;

// geometria 640×480 (medida em refs/original/shop_*.png; o quadro é montado por ui/frame640.ts)
const INV = { x: 0, y: 0 };                 // painel da grade de itens à venda (shopinv 164×303)
const FRAME = { x: 164, y: 0 };             // moldura da cena (shopframe 316×303)
const SCENE = { x: 169, y: 8 };             // shopmain 288×288 (os brilhos animados e os realces são relativos a ele)
const MENU = { x: 464, y: 0, w: 176 };      // shopmenu 176×238: plaquetas Undo/Buy/Sell/Exit
const TABLE = { x: 0, y: 303, w: 472, h: 87 };
const BAR = { x: 0, y: 390 };               // invframe 480×90: setas + 5 células (1ª = dinheiro)
const SLOT0 = 32, SLOT_W = 80;              // x das células da mesa e da faixa do inventário: 32 + 80 i
const TABLE_Y = 307, BAR_Y = 396;
const GRID_X = 1, GRID_Y = 32, GRID_COLS = 2, GRID_ROWS = 3;
const ARROW_UP = { x: 46, y: 0, w: 72, h: 32 }, ARROW_DOWN = { x: 46, y: 271, w: 72, h: 32 };
const OVAL = { x: 480, y: 238 };            // moldura oval do herói (inn/left_picture 160×242)
const SLOTS = 5;
/** centros (x, y) dos dois textos de cada plaqueta (rótulo, valor), relativos ao menu */
const PLAQUES = [
  { x: 16, y: 22, w: 144, h: 38, ly: 34, vy: 52 }, { x: 16, y: 70, w: 144, h: 38, ly: 84, vy: 98 },
  { x: 16, y: 122, w: 144, h: 38, ly: 133, vy: 147 }, { x: 16, y: 170, w: 144, h: 38, ly: 178, vy: 196 },
];
const TXT_GOLD = 0xc8a860;
const NUM_GOLD = 0xbd9e4a;

/** "1,000" */
/** janela do duplo clique: o padrão do Windows (GetDoubleClickTime, 500 ms) [est] */
const DOUBLE_CLICK_MS = 500;
/** brilho dos itens mágicos: um passo do contador por quadro desenhado; [est] 12 quadros/s (o ritmo medido do desenho de Plagat, notes/anim-loop.md) */
const SPARK_FRAME_MS = 1000 / 12;
const SPARK_ALPHA = [0x3f, 0x7f, 0xbf, 0xff, 0xbf, 0x7f, 0x3f];

export function fmtMoney(n: number): string { return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

/** `idx`/`count` só com a loja do exe (campaign/townshop.ts): a posição na vista da prateleira ou na mesa, e a contagem */
interface Entry { src: "shop" | "mine"; id: string; idx?: number; count?: number }
interface Spot extends Box { shelf: number; kind: string; hili?: Sprite }

/**
 * Loja (Plagat, Kaarg, acampamento): tela 640×480 do original (ui/frame640.ts), SEM abas, título, ouro nem painel de informações.
 *   grade 2×3 dos itens da prateleira (esquerda) | cena animada do lojista (centro; clique numa prateleira troca o conteúdo da grade)
 *   plaquetas Undo/Buy/Sell/Exit com os valores (direita) | retrato do herói (embaixo à direita)
 *   mesa de 5 lugares (embaixo à esquerda) e faixa do inventário do herói com o dinheiro na 1ª célula (por último).
 * Itens: arrastar ou clicar na grade/inventário os coloca na mesa; Buy/Sell executam; Undo esvazia a mesa. A etiqueta pequena do mouse
 * (ui/hint.ts) diz o que é cada lugar. A dica abre numa janela própria (ui/tipwin.ts).
 */
export default class ShopScene extends Scene implements HitProbe {
  private texts!: Texts;
  private cat!: ItemCatalog;
  /** data/spells.json: o nome e o poder da magia do pergaminho/livro na etiqueta */
  private spellsJson: Record<string, SpellJsonLike> = {};
  private tex: Record<string, Texture> = {};
  private hud: Record<string, Texture> = {};
  /** prateleira 0..3 da configuração do Scenario.dll */
  private shelf = 0;
  private shopRow = 0;
  private invOff = 0;
  private table: Entry[] = [];
  private frame!: Frame640;
  private gridC = new Container();
  private barC = new Container();
  private tableC = new Container();
  private arrowsC = new Container();
  private plaqueTxt: Txt[][] = [];
  private hint!: Hint;
  private flashTimer = 0;
  private hotSpots: Spot[] = [];
  private keeper?: Keeper;
  /** relógio único de 100 ms da loja (lojista, brilhos, fogo), como o tick 0x4bb3d7 */
  private clock = new StepClock(ORIG_TIMING.shopStepMs);
  /** Plagat: brilho de cada prateleira 0..3 (graphics/interface/shopanim/0(4-i)): só o da prateleira escolhida anima (0x4bbe9d) */
  private glows: Array<{ sprite: Sprite; frames: Texture[]; anim: LoopAnim; outro: boolean } | undefined> = [];
  private glowSel = -1;
  /** Kaarg: fogo da forja (fire/dark lite+burn+cicle = 18 quadros), rampa para o laço alto quando a prateleira 3 é escolhida; com ela
   *  escolhida o exe desenha o mesmo quadro do conjunto fire/select (`sel`, 0x4c2a2c: a escolha em 0x4c2df2) */
  private fire?: { sprite: Sprite; frames: Texture[]; sel?: Texture[]; ramp: RampLoop };
  private drag?: { entry: Entry; sx: number; sy: number; ghost?: Sprite; fromTable: boolean };
  private justDragged = false;
  /** o último clique numa célula (o duplo clique move o item, #14) */
  private lastTap?: { key: string; t: number };
  /** 0x4a147b: 1024 pontos (8 + rand()/511, 8..72) da trilha do brilho, sorteados ao abrir a lista */
  private readonly sparkPath = Array.from({ length: 1024 }, () => [8 + Math.floor(Math.floor(Math.random() * 32768) / 511), 8 + Math.floor(Math.floor(Math.random() * 32768) / 511)] as const);
  private sparks: { g: Graphics; n: number }[] = [];
  private sparkClock = 0;
  private removeKey?: () => void;
  private modal?: Container;
  private tip?: TipWindow;
  private doll?: Container;
  private panel!: HeroPanel;
  /** áreas clicáveis/dica lidas do exe (town/shophit.ts) */
  private hit!: RegionSet<ShopRegion>;
  private restoreCursor?: () => void;
  private tableBg!: Sprite;
  private dollTicket = 0;
  private iconCache = new Map<string, Texture>();
  private mouse = { x: 0, y: 0, inside: false };
  private hoverArrow = 0;
  private plaqueHover = -1;

  private nav = new Nav(this.game);

  private ctx!: CampaignCtx;
  private townId = 1;
  private stockData!: TownStock;
  /** a loja pelo servidor portado (sessão do herói: pacotes 0x22/0x32..0x36; campaign/townshop.ts); sem as tabelas do exe, o modelo antigo */
  private shop?: TownShop;
  private itemNames = new Map<number, string>();
  /** nome do realce/aba (weapon/armor/magic/potion/elven) de cada prateleira 0..3, pela máscara */
  private shelfKind: string[] = [];
  /** vozes do lojista (town/shopvoices.ts): fala o nome/descrição da classe do item ao selecioná-lo na grade [est: o momento no original não foi capturado] */
  private voices?: ShopVoices;
  private voiceDir: ShopDir = "shop";
  /** cidade da loja para os sons (core/sounds.ts) */
  private tk: TownKey = "plagat";
  /** laço de ambiente da loja (InShop / Kvox5 / Dforest2, 0x4a0ff0) e cronômetros A/B de Kaarg e do acampamento (core/ambience.ts) */
  private loopVoice?: LoopVoice;
  private amb?: Ambience;
  /** Plagat: ms desde o último "start" (0x4b988d: toca quando passam 30 s + rand(30 s) e o lojista não fala) */
  private startSince = 0;

  override async enter(params?: unknown): Promise<void> {
    await safeEnter(this.game, this.root, "shop", () => this.build(params), "town");
    warm(this.game, ["town"]);
  }

  private async build(params?: unknown): Promise<void> {
    const game = this.game;
    ensureHero(game);
    this.ctx = await campaignCtx(game);
    const asked = (params as { town?: unknown } | undefined)?.town;
    this.townId = typeof asked === "number" ? asked : this.ctx.st.lastTown;
    const town = townDef(this.ctx.data, this.townId);
    game.audio.playMusic(town.music);
    this.tk = townKeyOf(town.key);
    // sequência medida ao abrir a loja no original: prateleira inicial (depart/Dotdel/Kotdel), enter (Kin2/Din2 sem arquivo em Kaarg), laço de ambiente e, em
    // Plagat, o "start" do lojista (volume de fala). Os sons de "enter"/Kenter2/Denter2 ao passar o mouse na porta são da cidade (TownScene).
    playSound(game.audio, "shopShelf", this.tk);
    playSound(game.audio, "shopEnter", this.tk);
    this.loopVoice = playLoopSound(game.audio, "shopLoop", this.tk);
    if (this.tk === "plagat") playSound(game.audio, "shopStart", this.tk);
    else this.amb = new Ambience(this.tk === "kaarg" ? "kaarg-shop" : "camp-shop", n => { try { game.audio.playSfx(n, 1, { mode: "ifIdle", tag: "shop" }); } catch { /* sem áudio */ } });
    this.voiceDir = town.key === "kaarg" ? "shop_kaarg" : town.key === "druids" ? "shop_druid" : "shop";
    void ShopVoices.load(game).then(v => { this.voices = v; }).catch(() => undefined);
    // Kaarg / acampamento: cena, moldura, inventário, menu, mesa e setas próprios + realces das prateleiras (assets/ui/shop/<cidade>/)
    const VAR = town.art === "base" ? undefined : `${BASE}${town.key}/`;
    const hudNames = ["invframe", "backinv", "invarrow1", "invarrow2", "invarrow3", "invarrow4", "humanbackl", "humanbackr", "bookclosed",
      "bookopened", "humanmode", "textmode", "textbackl", "textbackr", "spellbook", "spellback"];
    const [texts, cat, loaded, hudT, gl0, gl1, gr0, gr1, baseMeta, vmeta, shops, pool, exeTables] = await Promise.all([
      Texts.load(game), ItemCatalog.load(game),
      Promise.all(TEX.map(n => loadTexOr(game, VAR && OWN.has(n) ? `${VAR}${n}.webp` : `${BASE}${n}.webp`))),
      Promise.all(hudNames.map(n => loadTexOr(game, `${HUD}${n}.png`))),
      loadTexOr(game, `${INN}gem_lbuttonoff.webp`), loadTexOr(game, `${INN}gem_lbuttonon.webp`),
      loadTexOr(game, `${INN}gem_rbuttonoff.webp`), loadTexOr(game, `${INN}gem_rbuttonon.webp`),
      game.data.getJson<ShopMeta>(BASE + "shop.json"),
      VAR ? game.data.tryJson<VarShopMeta>(VAR + "shop.json") : Promise.resolve(undefined), loadShopsData(game), loadItemPool(game),
      loadExeShopTables(game),
    ]);
    this.texts = texts; this.cat = cat;
    this.spellsJson = (exeTables?.spells as Record<string, SpellJsonLike> | undefined) ?? (await game.data.tryJson<Record<string, SpellJsonLike>>("data/spells.json")) ?? {};
    TEX.forEach((n, i) => { this.tex[n] = loaded[i]; });
    hudNames.forEach((n, i) => { this.hud[n] = hudT[i]; });
    // a loja pelo servidor portado (exe/shop.ts: Shop_Generate 0x522767 na entrada, 0x5228c1) quando as tabelas do exe existem
    this.stockData = shopStock(this.ctx.st, shops, this.townId, pool, exeTables);
    for (const sh of this.stockData.shelves) for (const it of sh) this.cat.registerStock(it);
    this.itemNames = new Map(pool.map(p => [p.id, p.name] as const));
    if (exeTables) {
      // o herói entra na loja (pacote 0x32): a sessão dele com as vistas das prateleiras; a mochila = o inventário; o herói é o registro
      // da criação portada (mission/setup.ts `createHeroRec`, com os vestidos) quando o modelo cru existe
      const [setup, templates, items, classes] = await Promise.all([
        import("../mission/setup"), game.data.tryJson<Record<string, unknown>>("data/unit-templates.json"),
        game.data.tryJson<Record<string, unknown>>("data/items.json"), game.data.tryJson<unknown>("data/classes.json"),
      ]);
      const heroData = { templates, items, classes, spells: exeTables.spells } as unknown as import("../mission/setup").MissionData;
      const heroRec = templates ? (wd: WorldRec): UnitRec | null => setup.createHeroRec(wd, this.hero, heroData)?.rec ?? null : undefined;
      this.shop = new TownShop(exeTables, hashSeed(this.ctx.st.seed, this.townId, "shop-session") >>> 0, this.stockData,
        shopAssortment(this.ctx.st, shops, this.townId), bagOf(this.hero.inventory), this.hero.gold, heroRec);
      this.syncFromShop();
    }
    const cfg = this.ctx.st.shops[String(this.townId)] ?? [];
    this.shelfKind = [0, 1, 2, 3].map(i => shelfKindOf(cfg[i]?.mask ?? 0));
    const meta: ShopMeta = VAR ? { anims: vmeta?.anims ?? {}, keeper: vmeta?.keeper } : baseMeta;
    const animDir = VAR ? VAR + "anim/" : BASE + "anim/";

    const view = (this.frame = frame640(this.root));
    view.addChild(spr(this.tex.inv, INV.x, INV.y), spr(this.tex.frame, FRAME.x, FRAME.y), spr(this.tex.scene, SCENE.x, SCENE.y));
    // brilhos das prateleiras (Plagat: a..d = shopanim/01..04; a prateleira i usa a pasta 4-i) / fogo da forja (Kaarg)
    const animEntries = Object.entries(meta.anims);
    const animFrames = await Promise.all(animEntries.map(([, a]) => loadStrip(game, animDir, a)));
    const strips = new Map(animEntries.map(([k, a], i) => [k, { a, frames: animFrames[i] }]));
    if (!VAR) {
      ["d", "c", "b", "a"].forEach((k, i) => {
        const g = strips.get(k);
        if (!g || g.frames.length < 10) return;
        const s = spr(g.frames[0], SCENE.x + g.a.x, SCENE.y + g.a.y);
        s.visible = false;
        view.addChild(s);
        // 0,1,2 de entrada e laço 3..8; ao trocar de prateleira mostra o 9 por um passo e some (o 10 nunca aparece)
        this.glows[i] = { sprite: s, frames: g.frames, anim: new LoopAnim({ count: g.frames.length, periodMs: ORIG_TIMING.shopStepMs, from: 0, to: 8, loopFrom: 3 }), outro: false };
      });
    } else {
      const parts = ["lite", "burn", "cicle"].map(k => strips.get(k));
      if (parts.every(p => p && p.frames.length >= 6)) {
        const frames = parts.flatMap(p => p!.frames.slice(0, 6));
        const sp = ["lite_sel", "burn_sel", "cicle_sel"].map(k => strips.get(k));
        const sel = sp.every(p => p && p.frames.length >= 6) ? sp.flatMap(p => p!.frames.slice(0, 6)) : undefined;
        const s = spr(frames[0], SCENE.x + parts[0]!.a.x, SCENE.y + parts[0]!.a.y);
        view.addChild(s);
        this.fire = { sprite: s, frames, sel, ramp: new RampLoop(5, 12, 17) };
      }
    }
    // lojista
    const km = meta.keeper;
    if (km) {
      const kd = (VAR ?? BASE) + "anim/";
      const [yes, no, idle, rest] = await Promise.all([loadStrip(game, kd, km.yes), loadStrip(game, kd, km.no), km.idle ? loadStrip(game, kd, km.idle) : Promise.resolve([]),
        km.rest ? loadStrip(game, kd, km.rest) : Promise.resolve([])]);
      const r0 = rest[0] ?? idle[0] ?? yes[0];
      const sprite = spr(r0, SCENE.x + km.x, SCENE.y + km.y);
      view.addChild(sprite);
      const ges = (frames: Texture[], from: number, to: number): Gesture =>
        ({ frames, anim: new LoopAnim({ count: frames.length, periodMs: ORIG_TIMING.shopStepMs, mode: "once", from, to: Math.min(to, frames.length - 1), autoplay: false }) });
      if (!VAR) {
        // Pose2-3\2..28 (índices 1..27 da faixa de 29), Yes\2..12 e No\2..12 (índices 1..11)
        this.keeper = { sprite, rest: r0, idle: idle.length > 1 ? [ges(idle, 1, 27)] : [], yes: ges(yes, 1, 11), no: ges(no, 1, 11), queue: [], since: 0, variant: false };
      } else {
        // a1/a2 com contador módulo 20 (Kaarg) / 30 (acampamento): mostra a?(contador+1) para contador 1..n-1
        const steps = Math.min(yes.length, no.length) - 1;
        const g1 = ges(yes, yes.length - steps, yes.length - 1), g2 = ges(no, no.length - steps, no.length - 1);
        this.keeper = { sprite, rest: r0, idle: [g1, g2], yes: g2, queue: [], since: 0, variant: true };
      }
    }
    // prateleira Elven do acampamento: só aparece depois da conversa com o druida gabola (675/78 → bit 0x80000)
    const elven = vmeta?.extra?.elven;
    if (VAR && elven && this.shelfKind.includes("elven") && this.stockData.shelves[this.shelfKind.indexOf("elven")]?.length) {
      view.addChild(spr(await loadTexOr(game, VAR + "elven.webp"), SCENE.x + elven.x, SCENE.y + elven.y));
    }
    // áreas das 4 prateleiras e do lojista: retângulos do exe (town/shophit.ts; o clique testa as prateleiras 0..3 na ordem). `hili_*` é só a imagem do realce.
    this.hit = await loadShopHit(game, town.key as ShopTownKey);
    for (let i = 0; i < 4; i++) {
      const reg = this.hit.get(`shelf${i}`);
      if (!reg) continue;
      const [l, t, r, b] = reg.rects[0];
      const spot: Spot = { shelf: i, kind: reg.kind ?? "", x: l, y: t, w: r - l, h: b - t };
      const hb = VAR ? vmeta?.hili?.[spot.kind] : undefined;
      if (VAR && hb) {
        const tx = await loadTexOr(game, `${VAR}hili_${spot.kind}.webp`);
        if (tx !== Texture.EMPTY) { spot.hili = spr(tx, SCENE.x + hb.x, SCENE.y + hb.y); spot.hili.visible = false; spot.hili.eventMode = "none"; view.addChild(spot.hili); }
      }
      this.hotSpots.push(spot);
    }
    for (const s of this.hotSpots) {
      const z = new Container();
      z.label = `shelf${s.shelf}`;
      z.hitArea = this.hit.area(`shelf${s.shelf}`);
      z.eventMode = "static"; z.cursor = "pointer";
      z.on("pointertap", () => { if (this.blocked()) return; playSound(this.game.audio, "shopShelf", this.tk); this.setShelf(s.shelf); });
      view.addChild(z);
    }
    this.tableBg = spr(this.tex.table, TABLE.x, TABLE.y);
    view.addChild(spr(this.tex.menu, MENU.x, MENU.y), this.tableBg, spr(this.hud.invframe, BAR.x, BAR.y));
    // painel do herói (town/heropanel.ts): moldura oval com a boneca ↔ ficha (olho/Tab) e livro de magias sobre a mesa (livro/Q/B)
    const panel = this.panel = new HeroPanel({
      game, texts, tex: this.hud, hero: () => this.hero, panel: { x: MENU.x, y: OVAL.y }, book: { x: 0, y: 305 }, enabled: () => !this.blocked(),
      areas: { book: this.hit.area("book"), eye: this.hit.area("eye") },
      onChange: () => { this.tableBg.visible = this.tableC.visible = !this.panel.bookOpen; if (this.doll) this.doll.visible = !this.panel.statsMode; this.refreshHint(); },
    });
    view.addChild(this.arrowsC, this.gridC, this.tableC, this.barC, panel.book);
    this.buildMenu(view);

    // retrato do herói na moldura oval de 176 px do HUD (humanbackl + humanbackr; a mesma boneca da taverna/missão), livro e olho dos cantos
    view.addChild(panel.picture, panel.stats, panel.buttons);
    // gemas dos cantos (as setas douradas de rolar entre os personagens do grupo; só há um herói, então o clique não muda nada)
    for (const [off, on, x, id] of [[gl0, gl1, 476, "prev_hero"], [gr0, gr1, 598, "next_hero"]] as const) {
      const g = spr(off, x, 446);
      g.label = id;
      const [gl, gt, gr, gb] = this.hit.get(id)!.rects[0];
      g.hitArea = new Rectangle(gl - x, gt - 446, gr - gl, gb - gt);   // área do exe (32×32), não a da imagem da gema
      g.eventMode = "static"; g.cursor = "pointer";
      // original (sonda de 31/10): sob o mouse a gema NÃO acende (só a etiqueta Previous/Next Hero); o bitmap aceso fica para o botão apertado [est]
      g.on("pointerdown", () => { g.texture = on; }).on("pointerup", () => { g.texture = off; }).on("pointerupoutside", () => { g.texture = off; }).on("pointerout", () => { g.texture = off; });
      view.addChild(g);
    }
    this.hint = new Hint(view);

    // ponteiro (coordenadas 640×480 do quadro): etiqueta, arrasto e roda
    view.on("pointermove", (e: FederatedPointerEvent) => this.onMove(e));
    view.on("pointerleave", () => { this.mouse.inside = false; this.refreshHint(); });
    view.on("pointerup", (e: FederatedPointerEvent) => this.onUp(e));
    view.on("pointerupoutside", (e: FederatedPointerEvent) => this.onUp(e));
    view.on("rightdown", (e: FederatedPointerEvent) => this.onRight(e));
    view.on("wheel", (e: FederatedWheelEvent) => this.onWheel(e));
    this.root.eventMode = "static";

    this.restoreCursor = applyThemeCursor(game.app, "default");   // cursor temático (o original usa o mesmo da cidade; capturas compõem o cursor)
    this.removeKey = onKey(e => {
      if (this.panel.key(e)) return;
      if (e.key !== "Escape" || this.tip) return;
      this.toggleMenu();
    });
    await this.preloadIcons();
    // a grade começa na prateleira de escudos (como o original, em Plagat e em Kaarg), senão a 0 (no acampamento druida ela abre vazia, só com as caveiras da grade)
    const sh = [0, 1, 2, 3].findIndex(i => shelfAccepts(cfg[i]?.mask ?? 0).shields && this.shelfItems(i).length);
    const ar = [0, 1, 2, 3].findIndex(i => this.shelfKind[i] === "armor");
    const first = sh >= 0 ? sh : Math.max(0, ar);
    this.setShelf(first);
    this.renderAll();
    void this.drawDoll();
    this.openTip();
  }

  /** Janela de dica ao entrar (ver ui/tipwin.ts; cenários de captura usam `openTip`/`closeTip`). */
  openTip(): void {
    if (!this.frame || this.tip || !tipsEnabled()) return;
    const text = this.texts.tip(3);
    if (!text) return;
    this.tip = showTipWindow(this.frame, { text, x: 164, y: 162, w: 304, h: 128, small: true, btn: [-3, 1], onClose: () => { this.tip = undefined; } });
  }
  closeTip(): void { this.tip?.close(); }

  private blocked(): boolean { return !!this.tip || !!this.modal; }

  private toggleMenu(): void {
    if (this.modal) { this.modal.destroy({ children: true }); this.modal = undefined; return; }
    this.modal = openGameMenuIn(this.game, this.root, () => { this.modal = undefined; });
  }

  // ------------------------------------------------------------ ícones
  /** Ícones sob demanda: só o que está à vista (prateleira atual, inventário, equipamento) é baixado; o resto espera ser mostrado. */
  private async preloadIcons(): Promise<void> {
    const hero = this.game.state.hero!;
    const ids = new Set<string>([...hero.inventory.map(i => i.id), ...Object.values(hero.equipment).filter((v): v is string => !!v)]);
    for (let i = 0; i < 4; i++) for (const it of this.shelfItems(i).slice(0, 6)) ids.add(it.id);
    await Promise.all([...ids].map(id => this.fetchIcon(this.cat.iconPath(this.cat.get(id)))));
  }

  private pendingIcons = new Set<string>();
  private failedIcons = new Set<string>();
  private iconTimer = 0;

  private async fetchIcon(path: string): Promise<void> {
    if (this.iconCache.has(path) || this.pendingIcons.has(path) || this.failedIcons.has(path)) return;
    this.pendingIcons.add(path);
    try { this.iconCache.set(path, await this.game.data.texture(path)); } catch { this.failedIcons.add(path); /* ícone ausente: fica o quadrado cinza */ }
    this.pendingIcons.delete(path);
  }

  /** Textura do ícone; se ainda não foi baixado, pede e redesenha quando chegar. */
  private icon(it: ItemDef): Texture | undefined {
    const path = this.cat.iconPath(it);
    const t = this.iconCache.get(path);
    if (t || this.pendingIcons.has(path) || this.failedIcons.has(path)) return t;
    void this.fetchIcon(path).then(() => {
      if (this.root.destroyed || this.iconTimer) return;
      this.iconTimer = window.setTimeout(() => { this.iconTimer = 0; if (!this.root.destroyed) this.renderAll(); }, 40);
    });
    return undefined;
  }

  // ------------------------------------------------------------ estado
  private get hero() { return this.game.state.hero!; }

  private held(id: string): number {
    return this.hero.inventory.filter(i => i.id === id).reduce((n, e) => n + (e.count ?? 1), 0);
  }
  private onTable(src: "shop" | "mine", id: string): number { return this.table.filter(t => t.src === src && t.id === id).length; }

  /** Aviso curto (cheio, sem ouro...) na etiqueta do mouse — texto nosso: o original não mostra mensagens. */
  private note(msg: string): void {
    if (!msg) return;
    this.hint.show(msg, this.mouse.x, this.mouse.y);
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => { this.flashTimer = 0; this.refreshHint(); }, 1800);
  }

  /** Itens da prateleira i (estoque da campanha: campaign/shops.ts). */
  private shelfItems(i: number): ItemDef[] {
    if (this.shop) return this.shop.shelf(i).map(c => this.cat.get(c.key));
    return (this.stockData.shelves[i] ?? []).filter(s => s.count > 0).map(s => this.cat.get(s.id));
  }

  /** depois de cada pacote: a mesa, o inventário (mochila + os do herói na mesa), o ouro e o estoque salvo vêm da loja do exe */
  private syncFromShop(): void {
    const shop = this.shop;
    if (!shop) return;
    const table = shop.table();
    this.table = table.map(c => ({ src: c.mine ? "mine" : "shop", id: c.key, idx: c.idx, count: c.count }));
    for (const c of table) this.cat.registerStock({ id: c.key, base: Number(c.key.split("#")[0]) || 0, name: "", price: c.price });
    const mineOnTable: string[] = [];
    for (const c of table) if (c.mine) for (let k = 0; k < c.count; k++) mineOnTable.push(c.key);
    this.hero.inventory = inventoryOf([...shop.bag(), ...mineOnTable]);
    this.hero.gold = shop.gold;
    if (shop.realHero) {   // o corpo do herói do exe (o que não serve volta à mochila já na criação, 0x512573)
      const eq: Record<string, string | undefined> = {};
      for (const b of shop.body()) eq[this.cat.get(b.key).slot] = b.key;
      this.hero.equipment = eq;
    }
    this.stockData = shop.stock(this.stockData.key, this.itemNames);
    this.ctx.st.stock[String(this.townId)] = this.stockData;
  }

  private stockCount(id: string): number {
    for (const sh of this.stockData.shelves) { const s = sh.find(x => x.id === id); if (s) return s.count; }
    return 0;
  }

  private setShelf(s: number): void {
    this.selectGlow(s);
    this.shelf = s;
    this.shopRow = 0;
    this.game.audio.stopSpeech();
    this.renderGrid();
  }

  /** Ao vestir um item na loja o lojista às vezes comenta (30%, uma parte ao acaso, se não estiver falando; exe 0x4b5ffa). */
  private commentOnEquip(id: string): void {
    const base = Number(id.split("#")[0]);
    if (!this.voices || !Number.isFinite(base) || base <= 0) return;
    this.voices.commentOnEquip(this.game, this.voiceDir, base);
  }

  private addToTable(e: Entry): void {
    if (this.table.length >= SLOTS) { this.note("The table is full"); return; }
    if (this.shop) {
      // pacote 0x22: prateleira (5..8) → mesa (4), ou mochila (2) → mesa
      if (e.src === "shop") { if (e.idx === undefined) return; this.shop.shelfToTable(this.shelf, e.idx); }
      else { const i = this.shop.bagIndex(e.id); if (i < 0) return; this.shop.bagToTable(i); }
      this.syncFromShop();
      playSound(this.game.audio, "putOn", this.tk);
      this.commentOnEquip(e.id);
      this.renderAll();
      return;
    }
    if (e.src === "mine" && this.held(e.id) - this.onTable("mine", e.id) <= 0) return;
    if (e.src === "shop" && this.onTable("shop", e.id) >= this.stockCount(e.id)) return;
    this.table.push(e);
    playSound(this.game.audio, "putOn", this.tk);      // soltar o item numa casa da mesa: Put_On (0x4b5ffa) [medido] + 30% de comentário do lojista
    this.commentOnEquip(e.id);
    this.renderAll();
  }

  private removeFromTable(i: number): void {
    if (this.shop) { this.shop.tableBack(i); this.syncFromShop(); } else this.table.splice(i, 1);   // pacote 0x22: mesa → prateleira/mochila
    playSound(this.game.audio, "putOff", this.tk);
    this.renderAll();
  }

  private buyTotal(): number { if (this.shop) return this.shop.totals().buy; return this.table.filter(t => t.src === "shop").reduce((s, t) => s + this.cat.get(t.id).price, 0); }
  private sellTotal(): number { if (this.shop) return this.shop.totals().sell; return this.table.filter(t => t.src === "mine").reduce((s, t) => s + this.cat.sellPrice(this.cat.get(t.id)), 0); }

  private addInv(id: string): void {
    const e = this.hero.inventory.find(i => i.id === id);
    if (e) e.count = (e.count ?? 1) + 1; else this.hero.inventory.push({ id });
  }
  private removeInv(id: string): void {
    const i = this.hero.inventory.findIndex(x => x.id === id);
    if (i < 0) return;
    const e = this.hero.inventory[i];
    if ((e.count ?? 1) > 1) e.count = (e.count ?? 1) - 1; else this.hero.inventory.splice(i, 1);
  }

  private buy(): void {
    const items = this.table.filter(t => t.src === "shop");
    if (!items.length) return;
    if (this.shop) {
      // pacote 0x33 (0x521c29): compra na ordem da mesa enquanto houver ouro; nada comprado = o "não" do lojista
      const before = items.length;
      this.shop.buy();
      this.syncFromShop();
      const bought = before - this.table.filter(t => t.src === "shop").length;
      if (bought === 0) { this.note("Not enough money"); this.keeperDo("no"); playSound(this.game.audio, "shopNoMoney", this.tk); this.renderAll(); return; }
      playSound(this.game.audio, "shopBuy", this.tk);
      this.game.state.save();
      this.keeperDo("yes");
      this.renderAll();
      return;
    }
    const total = this.buyTotal();
    if (this.hero.gold < total) { this.note("Not enough money"); this.keeperDo("no"); playSound(this.game.audio, "shopNoMoney", this.tk); return; }
    playSound(this.game.audio, "shopBuy", this.tk);
    this.hero.gold -= total;
    for (const t of items) {
      this.addInv(t.id);
      const shelf = this.stockData.shelves.findIndex(sh => sh.some(x => x.id === t.id));
      if (shelf >= 0) takeFromStock(this.ctx.st, this.townId, shelf, t.id);
    }
    this.table = this.table.filter(t => t.src !== "shop");
    this.game.state.save();
    this.keeperDo("yes");
    this.renderAll();
  }

  private sell(): void {
    const items = this.table.filter(t => t.src === "mine");
    if (!items.length) return;
    if (this.shop) {
      // pacote 0x34 (0x521ae3): os do herói com preço vão às prateleiras por ⌊preço × quantidade × 0,5 + 0,5⌋
      playSound(this.game.audio, "shopSell", this.tk);
      this.shop.sell();
      this.syncFromShop();
      this.game.state.save();
      this.keeperDo("yes");
      this.renderAll();
      return;
    }
    const total = this.sellTotal();
    playSound(this.game.audio, "shopSell", this.tk);
    for (const t of items) {
      this.removeInv(t.id);
      // o item vendido vai para a prateleira cuja máscara aceita a categoria [exe 0x521d4c]
      const it = this.cat.get(t.id);
      const kind = it.kind === "weapon" ? "weapon" : it.kind === "shield" ? "shield" : it.kind === "book" ? "book"
        : it.kind === "armor" ? (it.usableBy?.includes("fighter") ? "armor" : "mageArmor") : "other";
      if (kind !== "other") putInStock(this.ctx.st, this.townId, { id: t.id, base: Number(t.id.split("#")[0]) || 0, name: it.name, price: it.price, count: 1 }, kind);
    }
    this.hero.gold += total;
    this.table = this.table.filter(t => t.src !== "mine");
    this.game.state.save();
    this.keeperDo("yes");
    this.renderAll();
  }

  private equip(id: string): void {
    const it = this.cat.get(id);
    if (it.slot === "none") { this.note("Cannot be worn"); return; }
    const old = this.hero.equipment[it.slot];
    if (this.shop?.realHero) {
      // pacote 0x22 da mochila para o corpo (vtable+0x40 0x512573: o que não serve e o tirado voltam para a mochila)
      const k = this.shop.bagIndex(id);
      if (k < 0) return;
      this.shop.equip(k);
      this.syncFromShop();
      if (this.hero.equipment[it.slot] !== id) { this.note("Cannot be worn"); this.renderAll(); return; }
    } else if (this.shop) {
      // herói substituto (sem o modelo cru): vestir fora do exe; a mochila da sessão refeita sem o item e com o tirado
      const bag = this.shop.bag(), k = bag.indexOf(id);
      if (k < 0) return;
      bag.splice(k, 1);
      if (old) bag.push(old);
      this.shop.setBag(bag);
      this.hero.equipment[it.slot] = id;
      this.syncFromShop();
    } else {
      this.removeInv(id);
      this.hero.equipment[it.slot] = id;
      if (old) this.addInv(old);
    }
    this.commentOnEquip(id);
    playSound(this.game.audio, "putOn", this.tk);
    this.game.state.save();
    this.renderAll();
    void this.drawDoll();
  }

  private unequip(slot: string): void {
    const id = this.hero.equipment[slot];
    if (!id) return;
    if (this.shop?.realHero) {   // pacote 0x22 do corpo para o fim da mochila (vtable+0x48)
      const b = this.shop.body().find(x => x.key === id && this.cat.get(x.key).slot === slot);
      if (!b) return;
      this.shop.unequip(b.pos);
      this.syncFromShop();
    } else {
      this.hero.equipment[slot] = undefined;
      if (this.shop) { this.shop.setBag([...this.shop.bag(), id]); this.syncFromShop(); } else this.addInv(id);
    }
    playSound(this.game.audio, "putOff", this.tk);
    this.game.state.save();
    this.renderAll();
    void this.drawDoll();
  }

  // ------------------------------------------------------------ desenho
  private renderAll(): void {
    this.renderGrid(); this.renderBar(); this.renderTable(); this.renderPlaques();
    if (this.panel?.statsMode || this.panel?.bookOpen) void this.panel.refresh();   // peso/equipamento/magias mudaram
  }

  private clear(c: Container): void { for (const ch of c.removeChildren()) ch.destroy({ children: true }); }

  /** Ícone 80×80 do item (quadrado escuro enquanto o arquivo não chega). */
  private makeIcon(it: ItemDef): Container {
    const c = new Container();
    const t = this.icon(it);
    if (t) { const s = new Sprite(t); s.width = 80; s.height = 80; c.addChild(s); }
    else c.addChild(new Graphics().roundRect(4, 4, 72, 72, 6).fill({ color: 0x3a2a1a, alpha: 0.6 }));
    return c;
  }


  /** Célula de item (80×80): ícone + aba de peso (laranja = loja, verde = meu) + `corner` embaixo à esquerda (quantidade). */
  private makeCell(it: ItemDef, mine: boolean, count?: string): Container {
    const c = new Container();
    c.addChild(this.makeIcon(it));
    // aba do preço: o bitmap costs<n> (loja) / costm<n> (herói), 60×10, com n = trunc(log10(preço)) + 1 até 7 (0x4b796f carrega,
    // 0x4b18e2 desenha), encostado à direita da célula, em (20, 0) — casado em refs/original/shop_default, shop_hover_weapon,
    // shop_mage_shelf3 e shop_kaarg. Sem o bitmap (public antigo), a aba desenhada de antes.
    // Embaixo à esquerda, a quantidade em estoque (Kaarg no original: 12, 58, 175, 350, 2.700, 4.200 na aba e 5, 3, 3, 3, 4, 2 embaixo).
    const price = fmtMoney(mine ? this.cat.sellPrice(it) : it.price);
    {
      const t = makeText(price, { font: "font2", color: NUM_GOLD, shadow: true });
      const n = Math.min(7, Math.max(1, Math.trunc(Math.log10(Math.max(1, it.price))) + 1));
      const tag = this.tex[`cost${mine ? "m" : "s"}${n}`];
      if (tag && tag !== Texture.EMPTY) c.addChild(spr(tag, 20, 0));
      else {
        const bw = Math.ceil(t.width) + 7, x0 = 80 - bw;
        c.addChild(new Graphics().rect(x0 + 1, 0, bw - 1, 10).fill(0x735942).rect(x0 + 2, 1, bw - 3, 8).fill(0x523418)
          .rect(x0, 1, 1, 8).fill(0x735942).rect(x0 + 1, 9, bw - 1, 1).fill(0x422c10)
          .rect(75, 2, 5, 6).fill(0x081408).rect(76, 3, 3, 3).fill(0xa5a67b));
      }
      // item mágico (o byte +8 do cliente com 0x20: encantado ou livro; 0x4387b2): o brilho de 0x4a285a por cima da figura
    if (enchantOf(it.id) !== null || /#-?\d+$/.test(it.id)) {
      const g = new Graphics();
      g.position.set(0, 1);
      c.addChild(g);
      this.sparks.push({ g, n: 0 });
    }
    // o número: 1 px à esquerda e acima do que a aba desenhada usava (casado no "12" de shop_default)
      if (tag && tag !== Texture.EMPTY) t.position.set(74, 0); else t.position.set(75, 1);
      t.anchor.set(1, 0); c.addChild(t);
    }
    if (count) { const q = makeText(count, { font: "font2", color: NUM_GOLD, shadow: true }); q.position.set(10, 66); c.addChild(q); }
    return c;
  }

  /**
   * `dy` = deslocamento do retângulo de acerto do exe em relação à arte da célula (grade −1, mesa −4, faixa −1).
   * Um clique só NÃO move o item; o DUPLO clique move (grade → mesa) e arrastar também (#14; refs/original/shop_click_grid: nada,
   * shop_dblclick_grid: o item na mesa e Buy −3, shop_click_table: um clique na mesa não o devolve). Na mesa e na faixa o duplo clique
   * faz o mesmo que na grade [est] (a mesma classe de lista do exe; só a grade foi medida).
   */
  private bindItem(c: Container, entry: Entry, fromTable: boolean, onTap: () => void, dy = 0): void {
    c.hitArea = new Rectangle(0, dy, 80, 80);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointerdown", (e: FederatedPointerEvent) => {
      if (e.button !== 0 || this.blocked()) return;
      const p = this.frame.local(e);
      this.drag = { entry, sx: p.x, sy: p.y, fromTable };
    });
    const key = `${fromTable ? "t" : entry.src}:${entry.id}:${entry.idx ?? ""}:${c.x},${c.y}`;
    c.on("pointertap", (e: FederatedPointerEvent) => {
      if (this.justDragged) { this.justDragged = false; return; }
      if (e.button !== 0 || this.blocked()) return;
      const now = performance.now(), dbl = this.lastTap?.key === key && now - this.lastTap.t <= DOUBLE_CLICK_MS;
      this.lastTap = dbl ? undefined : { key, t: now };
      if (dbl) onTap();
    });
  }

  private shelfRows(): number { return Math.ceil(this.shelfItems(this.shelf).length / GRID_COLS); }

  private renderGrid(): void {
    this.clear(this.gridC);
    const stock = this.shelfItems(this.shelf);
    const cells = this.shop?.shelf(this.shelf);
    const maxRow = Math.max(0, Math.ceil(stock.length / GRID_COLS) - GRID_ROWS);
    this.shopRow = Math.max(0, Math.min(this.shopRow, maxRow));
    const slice = stock.slice(this.shopRow * GRID_COLS, (this.shopRow + GRID_ROWS) * GRID_COLS);
    slice.forEach((it, i) => {
      const cell = cells?.[this.shopRow * GRID_COLS + i];
      const n = cell ? cell.count : this.stockCount(it.id) - this.onTable("shop", it.id);
      const c = new Container();
      // a quantidade só acima de 1 (0x4b18e2: `if (1 < +0x10)`; refs/original/shop_mage_shelf2_cell0 e shop_mage_shelf3: o item único sem número)
      c.addChild(new Sprite(this.tex.backinvs), this.makeCell(it, false, n > 1 ? String(n) : undefined));
      c.position.set(GRID_X + (i % GRID_COLS) * 80, GRID_Y + Math.floor(i / GRID_COLS) * 80);
      c.label = `grid_${Math.floor(i / GRID_COLS)}_${i % GRID_COLS}`;
      if (n <= 0) c.alpha = 0.35;
      // escolher na grade não faz o lojista falar no original (a fala só sai ao vestir: commentOnEquip)
      const ent: Entry = { src: "shop", id: it.id, idx: cell?.idx };
      this.bindItem(c, ent, false, () => this.addToTable(ent), -1);
      this.gridC.addChild(c);
    });
    this.renderArrows();
  }

  /** Ornamentos acima/abaixo da grade: gema acesa = dá para rolar nesse sentido. */
  private renderArrows(): void {
    this.clear(this.arrowsC);
    const maxRow = Math.max(0, this.shelfRows() - GRID_ROWS);
    const up = this.shopRow > 0, down = this.shopRow < maxRow;
    const u = spr(this.tex[up ? "arrow1" : "arrow3"], ARROW_UP.x, ARROW_UP.y);
    const d = spr(this.tex[down ? "arrow4" : "arrow2"], ARROW_DOWN.x, ARROW_DOWN.y);
    u.label = "grid_up"; d.label = "grid_down";
    for (const [s, on, dir] of [[u, up, -1], [d, down, 1]] as const) {
      if (on) { s.eventMode = "static"; s.cursor = "pointer"; s.on("pointertap", () => { if (!this.blocked()) { this.shopRow += dir; this.renderGrid(); } }); }
    }
    this.arrowsC.addChild(u, d);
  }

  /** Faixa do inventário: 1ª célula = dinheiro, as outras 4 = itens do herói (as setas das pontas rolam). */
  private bagList(): Array<{ id: string; left: number }> {
    const merged = new Map<string, number>();
    if (this.shop) {   // a mochila da sessão (o que está na mesa já saiu dela)
      for (const k of this.shop.bag()) merged.set(k, (merged.get(k) ?? 0) + 1);
      return [...merged].map(([id, left]) => ({ id, left }));
    }
    for (const e of this.hero.inventory) merged.set(e.id, (merged.get(e.id) ?? 0) + (e.count ?? 1));
    return [...merged].map(([id, n]) => ({ id, left: n - this.onTable("mine", id) })).filter(e => e.left > 0);
  }

  private renderBar(): void {
    this.clear(this.barC);
    const list = this.bagList();
    const vis = SLOTS - 1;
    this.invOff = Math.max(0, Math.min(this.invOff, Math.max(0, list.length - vis)));
    const back = this.hud.backinv;
    // dinheiro
    const m = new Container();
    m.position.set(SLOT0, BAR_Y);
    m.addChild(new Sprite(back), new Sprite(this.tex.money));
    const mt = makeText(fmtMoney(this.hero.gold), { font: "font2", color: NUM_GOLD, shadow: false });
    mt.position.set(10, 64);
    m.addChild(mt);
    this.barC.addChild(m);
    list.slice(this.invOff, this.invOff + vis).forEach((e, i) => {
      const it = this.cat.get(e.id);
      const c = new Container();
      c.position.set(SLOT0 + SLOT_W * (i + 1), BAR_Y);
      c.label = `bar_${i + 1}`;
      c.addChild(new Sprite(back));
      c.addChild(this.makeCell(it, true, e.left > 1 ? String(e.left) : undefined));
      this.bindItem(c, { src: "mine", id: e.id }, false, () => this.addToTable({ src: "mine", id: e.id }), 395 - BAR_Y);
      this.barC.addChild(c);
    });
    // setas das pontas
    const can = [this.invOff > 0, this.invOff < list.length - vis];
    [0, 1].forEach(k => {
      const z = new Container();
      z.hitArea = new Rectangle(k ? 432 : 0, BAR.y, k ? 48 : 32, 90);
      z.label = k ? "bar_right" : "bar_left";
      z.eventMode = can[k] ? "static" : "none"; z.cursor = "pointer";
      z.on("pointerover", () => { this.hoverArrow = k + 1; this.refreshBarArrow(); })
        .on("pointerout", () => { this.hoverArrow = 0; this.refreshBarArrow(); })
        .on("pointerdown", () => { if (!this.blocked()) { this.invOff += k ? 1 : -1; playSound(this.game.audio, "itemScroll", this.tk); this.renderBar(); } });
      this.barC.addChild(z);
    });
    this.barArrow = new Sprite(Texture.EMPTY);
    this.barArrow.eventMode = "none";
    this.barC.addChild(this.barArrow);
    this.refreshBarArrow();
  }

  private barArrow?: Sprite;
  private refreshBarArrow(): void {
    const s = this.barArrow;
    if (!s || s.destroyed) return;
    if (!this.hoverArrow) { s.visible = false; return; }
    s.texture = this.hud[`invarrow${this.hoverArrow}`];
    s.position.set(this.hoverArrow === 1 ? 0 : 432, BAR.y + 2);
    s.visible = true;
  }

  private renderTable(): void {
    this.clear(this.tableC);
    this.table.forEach((e, i) => {
      const it = this.cat.get(e.id);
      const c = this.makeCell(it, e.src === "mine", (e.count ?? 1) > 1 ? String(e.count) : undefined);
      c.position.set(SLOT0 + SLOT_W * i, TABLE_Y);
      c.label = `table_${i}`;
      this.bindItem(c, e, true, () => this.removeFromTable(i), 303 - TABLE_Y);
      this.tableC.addChild(c);
    });
  }

  private buildMenu(view: Container): void {
    const labels = [72, 70, 71, 73].map((n, i) => this.texts.label(n, ["Undo", "Buy", "Sell", "Exit"][i]));
    const hits = [() => this.undo(), () => this.buy(), () => this.sell(), () => this.leave()];
    PLAQUES.forEach((p, i) => {
      const cx = MENU.x + MENU.w / 2 + 1;
      const l = makeText(labels[i], { font: "font4", color: TXT_GOLD });
      l.anchor.set(0.5); l.position.set(cx, p.ly);
      const v = makeText("0", { font: "font4", color: TXT_GOLD });
      v.anchor.set(0.5); v.position.set(cx, p.vy);
      l.eventMode = v.eventMode = "none";
      this.plaqueTxt.push([l, v]);
      const z = new Container();
      z.label = ["undo", "buy", "sell", "exit"][i];
      z.hitArea = this.hit.area(z.label);   // formas do exe: Undo/Exit com cantos chanfrados (notes/hitareas.md)
      z.eventMode = "static"; z.cursor = "pointer";
      z.on("pointertap", () => { if (!this.blocked()) hits[i](); });
      view.addChild(z, l, v);
    });
  }

  /**
   * Os números das plaquetas como 0x4b960c: Undo = o ouro; Buy = −Σ preço × qtd dos itens da loja na mesa; Sell = Σ ((preço + 1) div 2)
   * × qtd dos do herói; Exit = Undo + Buy + Sell (o ouro depois do negócio). refs/original/shop_dblclick_grid: escudo de 3 na mesa →
   * Undo 1,000, Buy −3, Sell 0, Exit 997.
   */
  private renderPlaques(): void {
    const gold = this.hero.gold;
    let buy = 0, sell = 0;
    if (this.shop) {
      for (const c of this.shop.table()) {
        if (c.mine) sell += Math.trunc((c.price + 1) / 2) * c.count;
        else buy -= c.price * c.count;
      }
    } else { buy = -this.buyTotal(); sell = this.sellTotal(); }
    const vals = [gold, buy, sell, gold + buy + sell];
    vals.forEach((v, i) => { this.plaqueTxt[i][1].text = fmtMoney(v); });
  }

  private undo(): void {
    playSound(this.game.audio, "shopUndo", this.tk);
    if (this.shop) { this.shop.undo(); this.syncFromShop(); } else this.table = [];   // pacote 0x35: a mesa devolvida
    this.renderAll();
  }
  private leave(): void {
    playSound(this.game.audio, "shopOut", this.tk);
    if (this.table.length) playSound(this.game.audio, "putOff", this.tk);   // itens da mesa voltam: Put_Off [medido em Kaarg]
    if (this.shop) { this.shop.leave(); this.syncFromShop(); this.shop = undefined; }   // pacote 0x36: devolve a mesa e sai
    this.game.audio.stopSpeech();
    this.game.state.save();
    this.nav.go("town", { town: this.townId });
  }

  // ------------------------------------------------------------ boneca do herói
  /** Retrato do herói na moldura oval (a mesma boneca da taverna/missão: mission/hud buildDoll). */
  private async drawDoll(): Promise<void> {
    const ticket = ++this.dollTicket;
    const hero = ensureHero(this.game);
    try {
      const { buildDoll } = await import("../mission/hud");
      const items = Object.values(hero.equipment ?? {}).map(v => Number(String(v).split("#")[0])).filter(v => Number.isFinite(v) && v > 0);
      const doll = await buildDoll(this.game, { female: hero.sex === "female", mage: hero.heroClass === "mage", face: hero.face, items, hero: true });
      if (!doll || this.root.destroyed || ticket !== this.dollTicket) { doll?.destroy({ children: true }); return; }
      this.doll?.destroy({ children: true });
      this.doll = doll;
      doll.position.set(OVAL.x, OVAL.y + 2);
      doll.eventMode = "none";
      doll.visible = !this.panel.statsMode;
      // por cima do oval, abaixo dos botões livro/olho, das gemas e da etiqueta
      this.frame.addChildAt(doll, this.frame.children.indexOf(this.panel.buttons));
    } catch (err) { console.warn("[loja] retrato do herói indisponível:", (err as Error)?.message ?? err); }
  }

  /** Slot do item vestido sob o ponto (teste de alfa por camada, de cima para baixo; como o MissionScene.dollSlotAt). */
  private async dollSlotAt(x: number, y: number): Promise<string | undefined> {
    if (!this.doll) return undefined;
    const [{ dollLayers }, { alphaAt }] = await Promise.all([import("../mission/hud"), import("../mission/itemui")]);
    const layers = dollLayers(this.doll);
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (!l.item) continue;
      if (alphaAt(l.texture, x - this.doll.x - l.x, y - this.doll.y - l.y) > 127) {
        return Object.keys(this.hero.equipment).find(s => Number(String(this.hero.equipment[s]).split("#")[0]) === l.item);
      }
    }
    return undefined;
  }

  // ------------------------------------------------------------ mouse
  /** Etiqueta do que está sob o mouse (rótulos 58..65, 66..69, 74 de main.txt; itens: town/itemdesc.ts). */
  private hintLines(x: number, y: number): string[] {
    const T = (n: number, fb: string) => this.texts.label(n, fb);
    if (this.blocked()) return [];
    if (this.drag?.ghost) return [];
    const inR = (a: number, b: number, w: number, h: number) => x >= a && y >= b && x < a + w && y < b + h;
    // a etiqueta do item é a do exe (FUN_0043901f, town/itemdesc.ts; refs/original/shop_hover_*, shop_mage_shelf3*): nome e modificadores,
    // sem peso nem preço (o preço fica na plaqueta da célula)
    const itemLines = (it: ItemDef): string[] => {
      const b = /^\d+#(-?\d+)$/.exec(it.id);
      return itemDescLines(it, this.spellsJson, b ? { bookSpell: Number(b[1]) } : {});
    };
    // regiões do exe por prioridade (town/shophit.ts): prateleiras, lojista, plaquetas, gemas, setas, células da grade/mesa/faixa
    const r = this.hit.at(x, y);
    if (!r) return [];
    const m = /^(grid|table|bar)_(\d)(?:_(\d))?$/.exec(r.id);
    if (m) {
      if (m[1] === "grid") {
        const it = this.shelfItems(this.shelf)[(this.shopRow + Number(m[2])) * GRID_COLS + Number(m[3])];
        return it ? itemLines(it) : [T(60, "Shop Shelf")];
      }
      if (m[1] === "table") {
        if (this.panel.bookOpen) return [];   // o livro cobre a mesa
        const e = this.table[Number(m[2])];
        if (e) return itemLines(this.cat.get(e.id));
        return [T(59, "Put items here to buy/sell")];
      }
      // faixa: a 1ª célula (dinheiro) também mostra "Your hero's inventory" (refs/original/shop_*: 19/10)
      const i = Number(m[2]);
      const e = i === 0 ? undefined : this.bagList()[this.invOff + i - 1];
      if (e) return itemLines(this.cat.get(e.id));
      return [T(58, "Your hero's inventory")];
    }
    if (typeof r.text === "number") return [T(r.text, "")];
    return [];
  }

  /** Nome da região que RECEBERIA o clique no ponto (x, y) do quadro 640×480 (teste do Pixi, como o mouse real); "" = nada. Usado por tools/refcap/shop_hit_compare.mjs. */
  debugHitAt(x: number, y: number): string {
    const g = this.frame.toGlobal({ x, y });
    let o: Container | null = this.game.app.renderer.events.rootBoundary.hitTest(g.x, g.y) as Container | null;
    while (o && o !== this.frame) { if (o.label && /^(shelf\d|undo|buy|sell|exit|book|eye|prev_hero|next_hero|grid_|table_|bar_)/.test(o.label)) return o.label; o = o.parent; }
    // janelas por cima (menu Esc, dica, conversa, diálogos): rótulos genéricos (ui/hitdebug.ts)
    return pixiHitLabel(this.game.app, g.x, g.y);
  }

  /** realce das prateleiras (lojas com `hili_*`) */
  private refreshHili(): void {
    const p = this.mouse;
    // a prateleira escolhida fica realçada o tempo todo (Kaarg/acampamento: shop_mage_kaarg casa hili_armor, a prateleira 0 inicial,
    // e shop_mage_kaarg_shelf3 casa hili_weapon depois do clique na 3); o hover acende a de baixo do cursor
    for (const s of this.hotSpots) if (s.hili) s.hili.visible = s.shelf === this.glowSel || p.inside && !this.blocked() && p.x >= s.x && p.y >= s.y && p.x < s.x + s.w && p.y < s.y + s.h;
  }

  private refreshHint(): void {
    if (this.flashTimer) return;
    this.refreshHili();
    const p = this.mouse;
    // botões livro/olho, magias do livro e linhas da ficha (town/heropanel.ts) têm prioridade sobre o resto
    const ph = p.inside && !this.blocked() && !this.drag?.ghost ? this.panel.hintAt(p.x, p.y) : undefined;
    const lines = ph ? ph.lines : p.inside ? this.hintLines(p.x, p.y) : [];
    if (lines.length) this.hint.show(lines, p.x, p.y, ph?.blank); else this.hint.hide();
  }

  private onMove(e: FederatedPointerEvent): void {
    const p = this.frame.local(e);
    this.mouse = { x: p.x, y: p.y, inside: true };
    const d = this.drag;
    if (d && !d.ghost && Math.hypot(p.x - d.sx, p.y - d.sy) > 5) {
      const t = this.icon(this.cat.get(d.entry.id));
      if (t) {
        const g = new Sprite(t); g.width = 80; g.height = 80; g.alpha = 0.85; g.anchor.set(0.5); g.eventMode = "none";
        d.ghost = g; this.frame.addChild(g);
      }
    }
    if (d?.ghost) d.ghost.position.set(p.x, p.y);
    this.refreshHint();
  }

  private onUp(e: FederatedPointerEvent): void {
    const d = this.drag;
    this.drag = undefined;
    if (!d) return;
    if (d.ghost) {
      this.justDragged = true;
      d.ghost.destroy();
      const p = this.frame.local(e);
      const over = p.x >= TABLE.x && p.x <= TABLE.x + TABLE.w && p.y >= TABLE.y && p.y <= TABLE.y + TABLE.h;
      if (over && !d.fromTable) this.addToTable(d.entry);
      else if (!over && d.fromTable) {
        const i = this.table.findIndex(t => t.src === d.entry.src && t.id === d.entry.id);
        if (i >= 0) this.removeFromTable(i);
      }
      setTimeout(() => { this.justDragged = false; }, 0);
    }
    this.refreshHint();
  }

  /** Botão direito: numa célula do inventário veste o item; na boneca tira o item vestido sob o mouse. */
  private onRight(e: FederatedPointerEvent): void {
    if (this.blocked()) return;
    const p = this.frame.local(e);
    if (p.y >= BAR.y && p.x >= SLOT0 + SLOT_W && p.x < 432) {
      const ent = this.bagList()[this.invOff + Math.floor((p.x - SLOT0) / SLOT_W) - 1];
      if (ent) this.equip(ent.id);
      return;
    }
    if (p.x >= OVAL.x && p.y >= OVAL.y && !this.panel.statsMode) void this.dollSlotAt(p.x, p.y).then(slot => { if (slot) this.unequip(slot); });
  }

  private onWheel(e: FederatedWheelEvent): void {
    if (this.blocked()) return;
    const p = this.frame.local(e);
    const d = e.deltaY > 0 ? 1 : -1;
    if (p.y >= BAR.y) { this.invOff += d; this.renderBar(); } else if (p.x < 164) { this.shopRow += d; this.renderGrid(); }
  }

  /** gesto do lojista: "yes" (negócio feito) ou "no" (sem dinheiro) */
  private keeperDo(which: "yes" | "no"): void {
    const k = this.keeper;
    const g = k?.[which];
    if (!k || !g) return;
    // o exe só liga um bit (0x20 yes / 0x40 no): repetir o pedido não enfileira de novo; Kaarg/acampamento só reagem se nada estiver tocando
    if (k.cur === g || k.queue.includes(g) || (k.variant && (k.cur || k.queue.length))) return;
    k.queue.push(g);
    if (k.yes && k.queue.length > 1) k.queue.sort((a, b) => (a === k.yes ? 0 : 1) - (b === k.yes ? 0 : 1));   // yes antes de no (ordem dos bits)
  }

  /** Plagat: a prateleira escolhida anima (entrada 0..2, laço 3..8); a anterior mostra o quadro 9 por um passo e some. Kaarg: rampa do fogo. */
  private selectGlow(s: number): void {
    if (s === this.glowSel) return;
    const old = this.glows[this.glowSel];
    if (old) { old.outro = true; old.sprite.texture = old.frames[9]; }
    const g = this.glows[s];
    if (g) { g.outro = false; g.anim.play(); g.sprite.texture = g.frames[0]; g.sprite.visible = true; }
    if (this.fire && this.glowSel >= 0) { if (s === 3) this.fire.ramp.raise(); else this.fire.ramp.lower(); }
    this.glowSel = s;
    this.refreshHili();
  }

  /**
   * Sons do gesto do lojista (medidos no original). Plagat (0x4b978f, chamado todo passo): no gesto ocioso, quadro 1 Povorot1, quadros 10/14/18/22 step1,
   * quadro 24 Povorot2. Kaarg/acampamento (0x4be1ac/0x4c09c2): no 1º quadro do gesto "0x10" (a1) toca +0xb4 (Kman4 / Ddruid5) e no do "0x20" (a2, também o
   * "yes") +0xb8 (Kman4 / Ddruid6).
   */
  private keeperStart(k: Keeper, g: Gesture): void {
    if (!k.variant) return;
    if (g === k.idle[0]) playSound(this.game.audio, "shopGestureA", this.tk);
    else if (g === k.idle[1]) playSound(this.game.audio, "shopGestureB", this.tk);
  }

  private keeperFrameSound(k: Keeper): void {
    if (k.cur !== k.idle[0]) return;
    const f = k.cur.anim.frame;
    if (f === 1) playSound(this.game.audio, "shopTurn1", this.tk);
    else if (f === 10 || f === 14 || f === 18 || f === 22) playSound(this.game.audio, "shopStep", this.tk);
    else if (f === 24) playSound(this.game.audio, "shopTurn2", this.tk);
  }

  /** um passo de 100 ms (tick 0x4bb3d7 / 0x4bf908 / 0x4c28c6) */
  private step100(): void {
    const k = this.keeper;
    if (k) {
      k.since += ORIG_TIMING.shopStepMs;
      if (!k.cur && !k.queue.length && k.idle.length && shopIdleDue(k.since)) k.queue.push(k.idle[k.variant ? exeRandom(2) : 0]);
      if (k.cur) k.cur.anim.step();
      else if (k.queue.length) { k.cur = k.queue.shift(); k.cur!.anim.play(); this.keeperStart(k, k.cur!); }
      if (k.cur && !k.variant) this.keeperFrameSound(k);
      if (k.cur && !k.cur.anim.playing) { k.cur = undefined; k.since = 0; }
      k.sprite.texture = k.cur ? k.cur.frames[k.cur.anim.frame] ?? k.rest : k.rest;
    }
    for (const g of this.glows) {
      if (!g || !g.sprite.visible) continue;
      if (g.outro) { g.outro = false; g.sprite.visible = false; continue; }
      g.anim.step();
      g.sprite.texture = g.frames[g.anim.frame];
    }
    if (this.fire) { this.fire.ramp.step(); this.fire.sprite.texture = (this.glowSel === 3 && this.fire.sel || this.fire.frames)[this.fire.ramp.frame]; }
  }

  /**
   * O brilho dos itens mágicos (0x4a26c1 conta +1 por quadro em cada casa com o bit 0x20; 0x4a285a desenha): com t = contador >> 1, até 7
   * pontos magenta (255, 0, 255) nas posições t, t−1, …, t−6 da trilha sorteada, com opacidade 0x3f, 0x7f, 0xbf, 0xff, 0xbf, 0x7f, 0x3f;
   * cada ponto (0x45724a) = o centro com a, os 4 vizinhos com 3a/4, os de distância 2 com a/2 e as diagonais com a/4 (mistura 0x45705c).
   */
  private stepSparks(): void {
    this.sparks = this.sparks.filter(s => !s.g.destroyed);
    for (const s of this.sparks) {
      const t0 = s.n >> 1;
      s.n++;
      const t = s.n >> 1;
      if (t === t0 && s.n > 1) continue;
      const g = s.g.clear();
      for (let k = 0; k < 7 && k <= t; k++) {
        const [x, y] = this.sparkPath[(t - k) & 0x3ff]!, a = SPARK_ALPHA[k]!;
        const px = (dx: number, dy: number, al: number) => { if (al > 0) g.rect(x + dx, y + dy, 1, 1).fill({ color: 0xff00ff, alpha: al / 255 }); };
        px(0, 0, a);
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) px(dx, dy, (a * 3) >> 2);
        for (const [dx, dy] of [[2, 0], [0, 2], [-2, 0], [0, -2]] as const) px(dx, dy, Math.trunc(a / 2));
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) px(dx, dy, a >> 2);
      }
    }
  }

  override update(dtMs: number): void {
    for (let n = this.clock.advance(dtMs); n > 0; n--) this.step100();
    this.sparkClock += dtMs;
    for (; this.sparkClock >= SPARK_FRAME_MS; this.sparkClock -= SPARK_FRAME_MS) this.stepSparks();
    this.amb?.update(dtMs);
    // Plagat (0x4b988d): a cada quadro, se passaram 30 s + rand(30 s) desde o último "start" e o lojista não está falando, toca Start (volume de fala)
    if (this.tk === "plagat" && this.keeper) {
      this.startSince += dtMs;
      if (this.startSince > 30000 + Math.random() * 30000 && !this.game.audio.speaking) { this.startSince = 0; playSound(this.game.audio, "shopStart", this.tk); }
    }
  }

  override exit(): void { this.loopVoice?.stop(); this.removeKey?.(); this.tip?.close(); clearTimeout(this.iconTimer); clearTimeout(this.flashTimer); this.game.audio.stopSpeech(); this.restoreCursor?.(); this.panel?.destroy(); }
}
