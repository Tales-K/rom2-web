/**
 * Desenho do mapa da missão com PixiJS: terreno (tiles 32×32 em blocos de 16×16 com recorte pela câmera; água animada),
 * sombras, objetos/estruturas animados (worldanim.ts) e unidades num único container ordenado por Y, efeitos e projéteis
 * (effects.ts), luz do dia/noite (relief.ts + a sombra por célula de lightmap.ts), sacos de loot, barras de vida e números de dano.
 * Unidades (frente MOTOR-B): atlas indexados com a paleta do nível do monstro (palette.ts), camada B de suavização
 * (Settings.smoothing), sombra inclinada pelo sol da hora (worldanim.ts `SUN`), tempos das animações em 1/16 s (units.reg).
 */
import { ColorMatrixFilter, Container, Filter, GlProgram, Graphics, Rectangle, Sprite, Texture, defaultFilterVert, type Text } from "pixi.js";
import type { Game } from "../core/game";
import { makeText } from "../ui/text";
import { TICK_MS, type SimEvent } from "../sim/types";
import { sackFrame, type Unit, type World } from "../sim/world";
import { corpseStage } from "../sim/necro";
import { ANIM_BASE, ANIM_UNIT_MS, UnitSheet, attackTable, dyingSeq, idleSeq, idleTable, moveSeq, moveTable, phaseAt, simTicksToAnim, type AnimMeta, type UnitFrame } from "./anim";
import { ClientUnit, type ClientDef } from "./clientunit";
import { fn_0x5514ce } from "../sim/exe/walk";
import { gameMinutes } from "./daynight";
import { AREA_DARKNESS, AREA_LIGHT, AREA_WALL_OF_FIRE, VertexLight, areaReliefLight, areaShade, cellShadeAt, structureLight, wallOfFireLight } from "./lightmap";
import { type BarKind, barFill, drawBar, hpKind } from "./bars";
import { Effects } from "./effects";
import { loadPaletted } from "./palette";
import { defKind } from "./launch";
import { Relief, lightParamsAt, shadowShear } from "./relief";
import { Scorch, burnVariant, isWaterTile } from "./scorch";
import type { MissionData } from "./setup";
import { TerrainMesh } from "./terrainmesh";
import { SUN, WorldAnim, loadWorldJson, makeShadow, setSun, shadowB } from "./worldanim";

export const TILE = 32;
const CHUNK = 16;
/** O HP que o cliente recebe (+0x104): o da unidade viva, o do corpo depois da queda (sim/necro.ts `corpseHp`). */
const clientHp = (u: Unit): number => (u.alive ? u.hp : u.corpseHp);
/** Ordem do passe de cadáveres e sacos (exe 0x406f43): depois dos objetos rasos e ANTES de unidades vivas e objetos altos; célula a
 *  célula, linhas de cima para baixo e colunas da direita para a esquerda; na mesma célula o cadáver (grade +0x9c) antes do saco (+0x98).
 *  Célula do objeto = floor(x + (lado − 1)/2) (0x460591). */
function lowPassZ(cx: number, cy: number, sack: boolean): number {
  return -1e6 + (cy * 512 + (511 - cx)) * 2 + (sack ? 1 : 0);
}
/** Ganho de brilho do mundo: as capturas do original (refs/original/mission10_idle_000) mostram terreno, objetos e sprites
 *  ≈1,55× mais claros que as cores das paletas (razão medida em blocos de terreno plano 1,4–1,7; placa 1,62); o HUD não.
 *  Provável iluminação do mapa (info.brightness/contrast + sol); ver GAPS. */
const WORLD_GAIN = 1.55;
/** O ganho do filtro do mundo: a paleta de nível k = 0 das 16 do sprite (0x42339e caso 2: cor × 2·(16 − k)/16). O sprite com sombra
 *  (unidades, objetos, estruturas, sacos) leva o tint (16 − k)/16 do nível da célula (mission/lightmap.ts `cellShade`: de dia k = 3
 *  → × 1,625, de noite k = 8 → × 1, a unidade sob o cursor k = 0 → × 2); o terreno tem o seu (a malha divide por este ganho) e o que
 *  não tem nível (terreno plano, flechas e catapultas .256) fica no ganho medido `WORLD_GAIN` [est]; os efeitos .16a vão a × 1 (exe). */
const PALETTE_GAIN = 2;

/** O original desenha a vista numa superfície 565 (cada cópia e cada escurecimento trunca: a névoa explorada é pixel >> 1 & máscara,
 *  0x4582bc); a tela capturada volta a 8 bits com os bits repetidos. Este filtro na raiz da vista trunca cada canal ao 565 no fim
 *  (c = v >> 3 | >> 2 do verde; c << 3 | c >> 2): a vista vista do mfix_k120 ficava ~3 níveis mais clara (o que se perde no 565). */
function q565Filter(): Filter {
  const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
void main() {
  vec4 c = texture(uTexture, vTextureCoord);
  if (c.a <= 0.0) { finalColor = c; return; }
  vec3 v = floor(clamp(c.rgb / c.a, 0.0, 1.0) * 255.0 + 0.5);
  vec3 q = floor(v / vec3(8.0, 4.0, 8.0));
  vec3 o = vec3(q.r * 8.0 + floor(q.r / 4.0), q.g * 4.0 + floor(q.g / 16.0), q.b * 8.0 + floor(q.b / 4.0)) / 255.0;
  finalColor = vec4(o * c.a, c.a);
}`;
  return new Filter({ glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: "q565-filter" }), resources: {} });
}
const gray = (f: number): number => { const c = Math.max(0, Math.min(255, Math.round(255 * f))); return (c << 16) | (c << 8) | c; };
const BASE_TINT = gray(WORLD_GAIN / PALETTE_GAIN);
/** Os efeitos .16a (paleta própria em modo 4, 0x47cb3b): a cor × 1, sem a cor da hora — com o ganho do filtro do mundo, × 1/2. */
const FX16A_TINT = gray(1 / PALETTE_GAIN);
/** tint do nível de sombra k (0..16) */
const SHADE_TINT = Array.from({ length: 17 }, (_, k) => gray((16 - k) / 16));

/** Cores por jogador (faixa sob a unidade / minimapa). */
export const PLAYER_COLORS = [0xffffff, 0x4cff4c, 0xc0c0c0, 0xff4a4a, 0xd0d0d0, 0xffd84a, 0xff6fff, 0xff9a3c, 0x8cb4ff, 0x5af0f0];

/** Barras de vida/mana sobre a unidade, como o allods2.exe desenha (função virtual 0x4653a5 / auxiliar 0x460db1):
 *  - retângulo da seleção do units.reg (SelectionX1..X2, topo em SelectionY1); pontas = Ball.bmp 4×4 em (x1, y−2) e (x2−4, y−2);
 *  - trilho (x1+4 .. x2−4, linhas y−2..y+1): 0x404040, com a linha y−1 = 0x808080 e a linha y = 0x606060;
 *  - preenchimento = int(vida × (x2−x1−8) / vidaMax), mínimo 1 se vida ≠ 0: linhas y−2 e y+1 = escura (0x80), y−1 = clara (0xFF),
 *    y = média (0xC0); verde, amarelo se vida < máx/4·2 (metade), vermelho se vida < máx/4;
 *  - mana (se ManaMax > 0) 4 px abaixo, sempre azul, mínimo 1;
 *  - modo "apagado" (bandeira do mundo +0xab8 e unidade sem a bandeira +0x80 — interpretamos como "não selecionada"): só o
 *    preenchimento, com cores pela metade sobre o fundo escurecido, sem trilho. */

interface UnitView {
  root: Container;
  /** sombra (no container `shadows`, sob tudo) e a da camada B (filha dela, nível DAT_006226d0 = metade) */
  shadow: Sprite;
  shadowB?: Sprite;
  sprite: Sprite;
  /** camada B (suavização), filha do sprite */
  b?: Sprite;
  sheetB?: UnitSheet;
  bar: Container;
  barG: Graphics;
  balls: Sprite[];
  sheet?: UnitSheet;
  meta?: AnimMeta;
  offY: number;
  lift: number;
  /** o quadro da folha desenhado no último updateSprite (índice, espelhado): para o harness (tools/refcap/spellvis) */
  drawn?: [number, boolean];
}

interface Floater { t: Text; x0: number; y0: number; born: number; }
/** textos que não são do 0x73 ("Skill up!", escudo): sobem ~27 px/s por 1 s a partir da barra */
const DAMAGE_COLOR = 0xe77152, DAMAGE_LIFE_MS = 1000, DAMAGE_RISE_PX_S = 27;
/** Um número de dano do cliente (CArray vista +0x3f54, 0x24 bytes; 0x45c4ea): o valor (+4), o lado (+0x18: 1 = unidade de outro jogador),
 *  o deslocamento (+0xc/+0x10, andado por tique), a hora em que nasceu (+0x14, timeGetTime) e o selo (+0x20 = o tique, app +0x408). */
interface DamageNum { t: Text; unit: number; value: number; side: number; dx: number; dy: number; born: number; tick: number; moved: number; }

export class MapView {
  readonly root = new Container();
  readonly terrain = new Container();
  readonly ground = new Container();
  /** sombras de objetos, estruturas e unidades (acima do chão, abaixo de tudo o que fica em pé) */
  readonly shadows = new Container();
  readonly sorted = new Container();
  /** mundo iluminado (terreno, chão, sombras, objetos, unidades, luz): recebe o ganho de brilho do original */
  readonly lit = new Container();
  private litFilter = (() => { const f = new ColorMatrixFilter(); f.brightness(PALETTE_GAIN, false); return f; })();
  /** A cor da hora dos sprites com paleta (objetos, estruturas, unidades: 0x42339e modo 2 com o 4.º argumento 1) e do terreno plano:
   *  somada só a eles (os efeitos .16a e as sombras não a levam), ligada só quando a cor não é 0 (`applyTint`). */
  private hourFilters = [new ColorMatrixFilter(), new ColorMatrixFilter(), new ColorMatrixFilter()];
  /** A cor da hora (0..255) e o nível do ambiente da última `applyTint`; o que falta somar ao sprite de nível k além do contêiner:
   *  tint·(kAmb − k)/16 (antes do ganho), um filtro por nível, só quando k ≠ kAmb e há cor. Negativo (Darkness) satura em 0 antes da
   *  soma do contêiner: erro ≤ tint·(k − kAmb)/16 no canal escuro [est]. */
  private hourTint: readonly [number, number, number] = [0, 0, 0];
  private hourK = 0;
  private hourDelta: ({ f: ColorMatrixFilter; list: ColorMatrixFilter[] } | undefined)[] = [];
  private hourDeltaOf(k: number): ColorMatrixFilter[] | null {
    const t = this.hourTint;
    if (k === this.hourK || (t[0] === 0 && t[1] === 0 && t[2] === 0)) return null;
    let d = this.hourDelta[k];
    if (!d) { const f = new ColorMatrixFilter(); d = this.hourDelta[k] = { f, list: [f] }; this.setDelta(k); }
    return d.list;
  }
  private setDelta(k: number): void {
    const d = this.hourDelta[k]; if (!d) return;
    const m = d.f.matrix, g = (this.hourK - k) / 16 / 255, t = this.hourTint;
    m[4] = t[0] * g; m[9] = t[1] * g; m[14] = t[2] * g; d.f.matrix = m;
  }
  /** a sombra por célula dos sprites (0x404a2a; `updateShade`) e a assinatura do que a fez (ambiente, áreas Light/Darkness) */
  private base: Uint8Array | null = null;
  private areaMask: Uint16Array | null = null;
  private shadeKey = "";
  private amb = 14;
  /** as luzes por vértice do quadro (view+0xa8) e o nível das células da vista com elas (null = nenhuma luz) */
  private vlight?: VertexLight;
  private win: { x0: number; y0: number; w: number; h: number; v: Uint8Array } | null = null;
  readonly fx = new Container();
  /** barras de vida/mana (acima das unidades) */
  readonly bars = new Container();
  readonly effects: Effects;
  private ballTex: Texture = Texture.EMPTY;
  private chunks: Container[] = [];
  /** as 4 variantes da máscara do chão queimado (dirt.png) para o terreno plano */
  private dirtTex: Texture[] = [];
  private chunkCols = 0;
  private tileTex: Texture[] = [];
  private sheets = new Map<string, UnitSheet>();
  private sheetsB = new Map<string, UnitSheet>();
  /** graphics/units/humans/human.pal (16 paletas, base64 RGB; tools/pipeline/anim_world.py `human_pal.json`) */
  private humanPal?: string[];
  private views = new Map<number, UnitView>();
  /** a unidade do lado do cliente (mission/clientunit.ts): o estado dos pacotes do servidor ('k' passo, 'm' giro, 0x71/0x72 golpe,
   *  0x86/0x8a magia) andado 1 vez por tique como 0x46617c; o desenho (0x4632a1) sai dela, não do estado do servidor */
  private client = new Map<number, ClientUnit>();
  /** o último tique em que 0x46617c andou as unidades do cliente */
  private clientDone = 0;
  /** O estágio +0x184 novo de uma unidade do cliente (a atualização da unidade, pacotes 0x6c..0x70): a contagem de abates do hall da
   *  fama é daqui (MissionScene). */
  onClientStage?: (u: Unit, prev: number, next: number) => void;
  private clientDefs = new WeakMap<AnimMeta, ClientDef>();
  /** o HP (+0x104) da última atualização da unidade que o cliente viu */
  private clientHpSeen = new Map<number, number>();
  private lootGfx = new Map<number, Container>();
  private floaters: Floater[] = [];
  private dmgNums: DamageNum[] = [];
  private worldAnim?: WorldAnim;
  /** terreno: sprites de água por bloco (4 quadros, UnityAllods: arquivos tile3-00..15 = 4 grupos × 4 formas) */
  private water: { s: Sprite; w: number; g: number; r: number }[][] = [];
  private waterStep = -1;
  private visibleChunks = new Set<number>();
  private smoothing = true;
  selectedId = 0;
  /** demais unidades do jogador selecionadas junto com `selectedId` (Shift+clique, grupos, E): também mostram a barra de seleção */
  readonly selectedExtra = new Set<number>();
  /** unidades PRÓPRIAS selecionadas (a ativa + as demais), mantida pela cena a cada quadro: são elas que mostram a barra de seleção,
   *  mesmo enquanto `selectedId` aponta para o inimigo clicado (o painel mostra o alvo, mas a seleção do jogador continua — bug 11 de 28/10) */
  readonly selectedOwn = new Set<number>();
  /** unidade de outro dono SELECIONADA de fato (clique sem seleção, 0x417986; não o alvo do clique de ataque): mostra a barra também */
  selectedForeign = 0;
  /** unidade visível para o jogador (névoa de guerra); padrão: todas */
  isVisible: (u: Unit) => boolean = () => true;
  /** célula visível para o jogador (névoa de guerra); padrão: todas — projéteis, impactos, áreas e auras não se desenham sobre a névoa */
  isCellVisible: (x: number, y: number) => boolean = () => true;
  hoverId = 0;
  /** tom médio de cada tile (para o minimapa) */
  tileColor: number[] = [];
  /** tempos médios (ms) da atualização — diagnóstico de desempenho (`__mission.view.perf`) */
  perf = { update: 0, world: 0, units: 0, fx: 0 };
  /** relevo (altitude por vértice) e luz do terreno (mission/relief.ts) */
  readonly relief: Relief;
  /** terreno em malha com relevo (WebGL); sem ele, os sprites planos de `chunks` */
  private terrainMesh?: TerrainMesh;
  /** minuto (múltiplo de 20) da última luz calculada: o exe refaz a luz a cada 20 minutos do jogo */
  private lightSlot = -1;

  constructor(private readonly game: Game, private readonly data: MissionData, private readonly world: World) {
    this.relief = new Relief(data.map.w, data.map.h, data.map.alt);
    this.sorted.sortableChildren = true;
    this.effects = new Effects(game, world, data.anim);
    this.effects.heightAt = (x, y) => this.relief.heightAt(x, y);
    this.effects.isVisible = u => this.isVisible(u);
    this.effects.isCellVisible = (x, y) => this.isCellVisible(x, y);
    this.effects.unitRoot = id => { const v = this.views.get(id); return v && { root: v.root, sprite: v.sprite }; };
    // a ordem do desenho do original (0x406f43): chão com as áreas do passe 1 (Wall of Fire, Wall of Earth), sombras, os efeitos do
    // cliente e a Poison Cloud, e só então as unidades/objetos (as partículas presas à unidade vão dentro dela)
    this.lit.addChild(this.terrain, this.ground, this.effects.groundLayer, this.shadows, this.effects.layer, this.sorted);
    // sem nível de sombra no exe conhecido: o ganho medido (os sprites com nível levam o tint deles; `updateShade`)
    this.ground.tint = BASE_TINT; this.effects.tint16a = FX16A_TINT; this.effects.tint256 = BASE_TINT;
    this.lit.filters = [this.litFilter];
    this.root.addChild(this.lit, this.bars, this.fx);
    this.root.filters = [q565Filter()];
    // os eventos da simulação são consumidos (e esvaziados) pela cena antes do desenho: espiamos o push para os efeitos
    // (explosões, áreas, teleporte) sem depender da MissionScene
    const ev = world.events as SimEvent[];
    const push = ev.push.bind(ev);
    ev.push = (...items: SimEvent[]) => {
      for (const e of items) { try { this.onSimEvent(e); } catch { /* efeito visual não pode derrubar a simulação */ } }
      return push(...items);
    };
  }

  /** Evento da simulação (chamado pelo gancho do construtor). Os pacotes do tique T chegam antes do 0x46617c do tique T. */
  onSimEvent(e: SimEvent): void {
    if (e.type === "strike" || e.type === "cast" || e.type === "turn" || e.type === "step") {
      this.clientAdvance(this.world.tick - 1);
      const c = this.clientOf(e.unit);
      if (c) {
        if (e.type === "turn") c.turn(e.dir, e.ticks);
        else if (e.type === "step") {
          // a partida do passo: o centro da célula em que o servidor está (ele já pode ter andado o 1.º pedaço no tique) [est: centros em
          // x,5 — o +8 do cliente é contínuo no original; aqui ele recomeça da célula a cada passo]
          const u = this.world.get(e.unit);
          const x0 = u ? Math.round(u.x - 0.5) + 0.5 : 0, y0 = u ? Math.round(u.y - 0.5) + 0.5 : 0;
          c.step(e.dir, e.ticks, Math.round(x0 * 256), Math.round(y0 * 256));
        }
        else c.strike(this.clientDefOf(e.unit), e.type === "cast" ? 8 : e.dir !== undefined ? 3 : 7, e.type === "strike" ? e.dir : undefined);
      }
    }
    this.effects.onSimEvent(e);
  }

  private clientOf(id: number): ClientUnit | undefined {
    let c = this.client.get(id);
    if (!c) {
      const u = this.world.get(id);
      if (!u) return undefined;
      c = new ClientUnit(fn_0x5514ce(u.angle) & 15);   // +0x70 = (rumo + 8) >> 4 (conferido no despejo do original)
      // a unidade que chega já caída/morta: o estágio do HP sem animar (como o 2..5 do pacote)
      const hp = clientHp(u);
      c.c184 = hp < -600 ? 5 : hp < -40 ? 4 : hp < -20 ? 3 : hp < -10 ? 2 : hp < 1 ? 1 : 0;
      this.client.set(id, c); this.clientHpSeen.set(id, hp);
    }
    return c;
  }
  /** A folha do morrer e dos ossos (o tipo def+0x94: a própria ou a emprestada, `dyingFallbackKey`) e a chave dela. */
  private dyingSheetOf(u: Unit, sh: UnitSheet | undefined): [string | undefined, UnitSheet | undefined] {
    if (sh?.meta.blocks.dying) return [undefined, sh];
    const fk = this.dyingFallbackKey(u.kind);
    if (!fk) return [undefined, undefined];
    const ck = this.sheetKey(fk, undefined, u.player);
    return this.sheets.has(ck) ? [ck, this.sheets.get(ck)] : [fk, this.sheets.get(fk)];
  }
  /** As tabelas por tique do def da unidade (a folha carregada; sem folha, vazias: o golpe não começa, como def+0x1c = 0). */
  private clientDefOf(id: number): ClientDef {
    const m = this.views.get(id)?.sheet?.meta;
    if (!m) return { attack: [], move: [], idle: [] };
    let d = this.clientDefs.get(m);
    if (!d) { d = { attack: attackTable(m), move: moveTable(m), idle: idleTable(m) }; this.clientDefs.set(m, d); }
    return d;
  }
  /** 0x46617c em todas as unidades do cliente até o tique `t` (a carga de um save volta o tique: recomeça). */
  private clientAdvance(t: number): void {
    if (t < this.clientDone) { this.client.clear(); this.clientHpSeen.clear(); this.clientDone = t; return; }
    while (this.clientDone < t) {
      this.clientDone++;
      for (const u of this.world.units) {
        const c = this.clientOf(u.id)!;
        // a atualização da unidade (0x6c..0x70) com o HP novo chega antes do 0x46617c do tique [est: no tique em que o HP muda]
        const hp = clientHp(u);
        if (hp !== this.clientHpSeen.get(u.id)) {
          this.clientHpSeen.set(u.id, hp);
          const ds = this.dyingSheetOf(u, this.views.get(u.id)?.sheet)[1];
          const prev = c.c184;
          c.hp(hp, ds?.meta.blocks.dying?.phases ?? 0);
          if (c.c184 !== prev) this.onClientStage?.(u, prev, c.c184);
        }
        c.tick(this.clientDefOf(u.id));
      }
    }
  }

  async load(onProgress?: (s: string) => void): Promise<void> {
    const d = this.data, map = d.map;
    try { this.ballTex = await this.game.data.texture("assets/ui/hud/ball.png"); } catch { /* pontas sem bitmap */ }
    onProgress?.("terrain");
    const names = d.terrainNames.length ? d.terrainNames : Array.from({ length: 52 }, (_, i) => `tile${(i >> 4) + 1}-${String(i & 15).padStart(2, "0")}`);
    const files = await Promise.all(names.map(n => this.game.data.texture(`assets/terrain/${n}.png`).catch(() => Texture.EMPTY)));
    files.forEach((base, f) => {
      const rows = Math.floor((base.height || 0) / TILE);
      for (let r = 0; r < 16; r++) {
        this.tileTex[f * 16 + r] = r < rows ? new Texture({ source: base.source, frame: new Rectangle(0, r * TILE, TILE, TILE) }) : Texture.WHITE;
      }
    });
    const dirt = await this.game.data.texture("assets/terrain/dirt.png").catch(() => undefined);
    if (dirt?.width) for (let k = 0; k < 4; k++) this.dirtTex.push(new Texture({ source: dirt.source, frame: new Rectangle(0, k * TILE, TILE, TILE) }));
    this.tileColor = computeTileColors(files);
    this.updateTerrainLight(true);
    // terreno: malha por bloco (só WebGL; também no mapa plano, pela luz por vértice 0x405cf4); outro renderizador: sprites por célula
    const webgl = (this.game.app.renderer as unknown as { name?: string }).name === "webgl";
    if (webgl) {
      try {
        this.terrainMesh = new TerrainMesh(this.relief, map.tiles, files, PALETTE_GAIN, dirt?.width ? dirt : undefined);
        this.terrain.addChild(this.terrainMesh.root);
        this.applyTint(this.relief.params.tint, this.relief.params.b);
      } catch (e) { console.warn("[view] terreno com relevo indisponível:", e); this.terrainMesh = undefined; }
    }
    // blocos de terreno
    this.chunkCols = Math.ceil(map.w / CHUNK);
    if (this.terrainMesh) this.chunkCols = 0;
    const chunkRows = Math.ceil(map.h / CHUNK);
    for (let cy = 0; cy < chunkRows; cy++) for (let cx = 0; cx < this.chunkCols; cx++) {
      const c = new Container();
      c.visible = false;
      const water: { s: Sprite; w: number; g: number; r: number }[] = [];
      for (let y = cy * CHUNK; y < Math.min(map.h, (cy + 1) * CHUNK); y++) for (let x = cx * CHUNK; x < Math.min(map.w, (cx + 1) * CHUNK); x++) {
        const id = (map.tiles[y * map.w + x] ?? 0) & 0x1fff;
        const s = new Sprite(this.tileTex[id] ?? Texture.WHITE);
        if (!this.tileTex[id]) s.tint = 0xff00ff;
        s.position.set(x * TILE, y * TILE);
        c.addChild(s);
        const f = id >> 4;
        if (f >= 32 && f <= 47) water.push({ s, w: (f - 32) & 3, g: (f - 32) >> 2, r: id & 15 });
      }
      this.water.push(water);
      this.chunks.push(c);
      this.terrain.addChild(c);
    }
    // objetos de cenário e estruturas animados (world.json); sem ele, o desenho estático antigo
    onProgress?.("objects");
    this.smoothing = this.game.state.settings.smoothing !== false;
    this.worldAnim = new WorldAnim(this.game, d, this.sorted, this.ground, this.shadows, this.relief);
    let animated = false;
    try { animated = await this.worldAnim.load(this.smoothing); } catch (e) { console.warn("[view] objetos animados indisponíveis:", e); }
    if (!animated) { this.worldAnim = undefined; await this.loadStaticWorld(); }
    await this.effects.load().catch(() => undefined);
    // chão queimado (mission/scorch.ts): a explosão da Fireball e a Wall of Fire queimam; a vista troca o tile e o objeto
    const wj = await loadWorldJson(this.game);
    const objAt = new Map<number, number>();
    for (const [ox, oy, id] of map.objs) objAt.set(oy * map.w + ox, id);
    const scorch = new Scorch(map.w, map.h, map.tiles, (x, y) => objAt.get(y * map.w + x), id => wj?.objects[String(id)]?.dead);
    scorch.onBurn = (x, y) => { this.terrainMesh?.burn(x, y); this.worldAnim?.burn(x, y); this.burnFlat(x, y); };
    this.effects.scorch = scorch;
    this.effects.objLayer = this.sorted;
    await this.loadSackFrames();
    // folhas de animação das unidades presentes
    onProgress?.("units");
    await this.loadUnitSheets();
    for (const u of this.world.units) this.viewFor(u);
  }

  /** Estrutura do mapa (id do script) mostrada "destruída"/ligada (quadro `dead` de structures.reg): alavancas. */
  /** Terreno plano (sem a malha): a variante da máscara por cima do tile da célula queimada, fora da água. */
  private burnFlat(x: number, y: number): void {
    const map = this.data.map, c = this.chunks[Math.floor(y / CHUNK) * this.chunkCols + Math.floor(x / CHUNK)];
    if (this.terrainMesh || !c || !this.dirtTex.length || isWaterTile(map.tiles[y * map.w + x] ?? 0)) return;
    const s = new Sprite(this.dirtTex[burnVariant(x, y)]);
    s.position.set(x * TILE, y * TILE);
    c.addChild(s);
  }

  setStructureDead(id: number, dead: boolean): void { this.worldAnim?.setStructureDead(id, dead); }

  /** Objetos/estruturas estáticos (assets/objects, assets/structures) — reserva quando world.json falta. */
  private async loadStaticWorld(): Promise<void> {
    const d = this.data, map = d.map;
    const objIds = [...new Set(map.objs.map(o => o[2]))].filter(id => d.objects[String(id)]);
    const objTex = new Map<number, Texture>();
    await Promise.all(objIds.map(async id => { try { objTex.set(id, await this.game.data.texture(`assets/objects/obj_${id}.png`)); } catch { /* sem sprite */ } }));
    for (const [ox, oy, id] of map.objs) {
      const t = objTex.get(id), def = d.objects[String(id)];
      if (!t || !def) continue;
      const s = new Sprite(t);
      s.anchor.set(0.5, 1);
      s.position.set((ox + 0.5) * TILE, (oy + 1) * TILE - 4 - this.relief.cellAvg(ox, oy));
      s.zIndex = (oy + 1) * TILE - 6;
      s.tint = BASE_TINT;   // reserva sem o worldanim: sem a sombra por célula
      this.sorted.addChild(s);
    }
    for (const st of map.structures) {
      const def = d.structures[String(st.kind)];
      if (!def) continue;
      let t: Texture | undefined;
      try { t = await this.game.data.texture(`assets/structures/st_${st.kind}.png`); } catch { continue; }
      const s = new Sprite(t);
      // (x,y) = centro da célula do canto superior esquerdo da pegada; a imagem tem FullHeight linhas com a pegada embaixo
      s.position.set((st.x - 0.5) * TILE, (st.y - 0.5 + def.th) * TILE - def.h - this.relief.heightAt(st.x + (def.tw - 1) / 2, st.y + (def.th - 1) / 2));
      const bridge = /bridge/i.test(def.name);
      s.zIndex = bridge ? -100000 : (st.y - 0.5 + def.th) * TILE - 2;
      if (bridge) this.ground.addChild(s); else { s.tint = BASE_TINT; this.sorted.addChild(s); }
    }
  }

  /** A cor do jogador `player` quando o def de `kind` tem Palette 0 (humanos e heróis; o def do herói é o do humano da pasta, 0x46a215):
   *  0x4632a1 desenha esses com a paleta [DAT_00622960][+0xc do jogador] = human.pal da cor (0x479b1e). O +0xc do jogador no cliente =
   *  a cor do .alm [est; o herói do jogador 1 (cor 1) da m10 sai de túnica verde no original, a paleta 1, e azul na embutida, a 0]. */
  private colorOf(kind: string, player?: number): number | undefined {
    if (!this.humanPal || player === undefined) return undefined;
    const def = this.data.anim[defKind(kind)] ?? this.data.anim[kind];
    if (!def || Number(def.Palette ?? -1) !== 0) return undefined;
    const c = Number(this.data.map.players.find(p => p.id === player)?.color ?? NaN);
    return Number.isInteger(c) && c >= 0 && c < this.humanPal.length ? c : undefined;
  }

  /** O ponto do minimapa (0x465f3f, vtable +0x34 da unidade do cliente): a cor 164 (+0x148 / 2) da tabela 8 de 16 tons de
   *  [DAT_00622960][+0xc do jogador] — a 8 é a cor sem ganho (0x42339e caso 2: c × 2 × 8 / 16) — da human.pal do jogador, em 565.
   *  Vale para toda unidade do jogador (não só Palette 0). Sem a human.pal: undefined. */
  minimapDotColor(player: number): number | undefined {
    if (!this.humanPal) return undefined;
    const c = Number(this.data.map.players.find(p => p.id === player)?.color ?? NaN);
    if (!Number.isInteger(c) || c < 0 || c >= this.humanPal.length) return undefined;
    let rgb = this.dotCache.get(c);
    if (rgb === undefined) {
      const s = atob(this.humanPal[c]!), i = 164 * 3;
      const r = s.charCodeAt(i) >> 3, g = s.charCodeAt(i + 1) >> 2, b = s.charCodeAt(i + 2) >> 3;
      rgb = (((r << 3) | (r >> 2)) << 16) | (((g << 2) | (g >> 4)) << 8) | ((b << 3) | (b >> 2));
      this.dotCache.set(c, rgb);
    }
    return rgb;
  }
  private dotCache = new Map<number, number>();

  /** Chave da folha de uma unidade: tipo + a cor do jogador (def com Palette 0) ou + o nível quando há paleta própria do nível
   *  (monsters/<x>/paletteN.pal). */
  private sheetKey(kind: string, level?: number, player?: number): string {
    const c = this.colorOf(kind, player);
    if (c !== undefined) return `${kind}#c${c}`;
    const m = this.data.anim[kind];
    const lv = level && level > 1 ? String(Math.min(9, level)) : "";
    return lv && m?.palettes?.[lv] ? `${kind}#${lv}` : kind;
  }

  /** A paleta (base64 RGB) da variante `v` da chave (`c<cor>` = human.pal, senão o nível). */
  private paletteOf(m: AnimMeta, v: string): string | undefined {
    return v.startsWith("c") ? this.humanPal?.[Number(v.slice(1))] : v ? m.palettes?.[v] : undefined;
  }

  private async loadUnitSheets(): Promise<void> {
    const d = this.data;
    this.humanPal = (await this.game.data.tryJson<string[]>(ANIM_BASE + "human_pal.json")) ?? undefined;
    if (!this.humanPal) console.warn("human_pal.json ausente: humanos com a paleta embutida (cor 0). Gere com tools/build_all.sh ou anim_world.py --only humanpal");
    const kinds = [...new Set(this.world.units.map(u => u.kind))];
    // sprites de morte emprestados: humanos/heróis sem bloco "morrer" usam o do tipo `Dying` de units.reg (4 = espadachim com escudo;
    // magos: 24 = Human Mage)
    for (const k of [...kinds]) {
      const fb = this.dyingFallbackKey(k);
      if (fb && !kinds.includes(fb)) kinds.push(fb);
    }
    // variantes de paleta: uma folha por (tipo, nível) presente no mapa
    const keys = new Map<string, { kind: string; level: string }>();
    for (const k of kinds) keys.set(k, { kind: k, level: "" });
    for (const u of this.world.units) {
      const key = this.sheetKey(u.kind, u.stats.level, u.player);
      if (!keys.has(key)) keys.set(key, { kind: u.kind, level: key.split("#")[1] ?? "" });
      // a morte emprestada também na cor do jogador
      const fb = this.dyingFallbackKey(u.kind), fk = fb ? this.sheetKey(fb, undefined, u.player) : undefined;
      if (fb && fk && !keys.has(fk)) keys.set(fk, { kind: fb, level: fk.split("#")[1] ?? "" });
    }
    await Promise.all([...keys].map(async ([key, { kind, level }]) => {
      const m = d.anim[kind];
      if (!m) return;
      const pal = this.paletteOf(m, level);
      try { this.sheets.set(key, new UnitSheet(m, await loadPaletted(ANIM_BASE + m.image, pal, level))); } catch { /* sem atlas */ }
      if (this.smoothing && m.imageB) {
        try { this.sheetsB.set(key, new UnitSheet(m, await loadPaletted(ANIM_BASE + m.imageB, pal, level))); } catch { /* sem camada B */ }
      }
    }));
    // reserva: tira parada antiga (assets/units/unit_<ID>.png)
    await Promise.all(kinds.filter(k => !this.sheets.has(k) && d.unitsStatic[k]).map(async k => {
      const st = d.unitsStatic[k]!;
      try {
        const base = await this.game.data.texture(`assets/units/unit_${k}.png`);
        const meta: AnimMeta = { name: st.name, image: "", cellW: st.w, cellH: st.h, cols: 8, count: 8, flip: false, staticDirs: 8, dirs: 8, blocks: {} };
        this.sheets.set(k, new UnitSheet(meta, base));
      } catch { /* nada */ }
    }));
  }

  private pendingSheets = new Set<string>();
  /** Carrega sob demanda a folha de um tipo criado durante a missão; ao chegar, descarta as vistas sem folha desse tipo (são refeitas). */
  private requestSheet(kind: string, level?: number, player?: number): void {
    const key = this.sheetKey(kind, level, player);
    const m = this.data.anim[kind];
    if (!m || this.sheets.has(key) || this.pendingSheets.has(key)) return;
    this.pendingSheets.add(key);
    const lv = key.split("#")[1] ?? "";
    void loadPaletted(ANIM_BASE + m.image, this.paletteOf(m, lv), lv).then(tex => {
      this.sheets.set(key, new UnitSheet(m, tex));
      for (const u of this.world.units) {
        const v = this.views.get(u.id);
        if (!v || v.sheet || u.kind !== kind) continue;
        v.root.destroy({ children: true }); v.shadow.destroy(); v.bar.destroy({ children: true });
        this.views.delete(u.id);
      }
    }).catch(() => { /* sem atlas: fica sem desenho, como antes */ });
  }

  /** Tipo cujo sprite tem a animação de morte usada por `kind` quando o próprio sprite não tem (campo `Dying` de units.reg). */
  private dyingFallbackKey(kind: string): string | undefined {
    const m = this.data.anim[kind];
    if (!m || m.blocks.dying) return undefined;
    const want = /mage/.test(kind) ? "24" : String(m.Dying ?? "4");
    return this.data.anim[want]?.blocks.dying ? want : this.data.anim["4"]?.blocks.dying ? "4" : undefined;
  }

  private viewFor(u: Unit): UnitView {
    let v = this.views.get(u.id);
    if (v) return v;
    const key = this.sheetKey(u.kind, u.stats.level, u.player);
    const sheet = this.sheets.get(key) ?? this.sheets.get(u.kind);
    const sheetB = this.sheetsB.get(key) ?? this.sheetsB.get(u.kind);
    // tipo que não estava no mapa (Summon: esquilo/tartaruga/pé; Animate Dead: zumbi/esqueleto/fantasma): carrega a folha agora e
    // refaz a vista quando chegar
    if (!sheet) this.requestSheet(u.kind, u.stats.level, u.player);
    const meta = sheet?.meta;
    const root = new Container();
    const sprite = new Sprite(Texture.EMPTY);
    sprite.anchor.set(0.5);
    let b: Sprite | undefined;
    if (sheetB) { b = new Sprite(Texture.EMPTY); b.anchor.set(0.5); b.alpha = 0.5; sprite.addChild(b); }
    const bar = new Container();
    const barG = new Graphics();
    const balls = [0, 1, 2, 3].map(() => new Sprite(this.ballTex));
    bar.addChild(barG, ...balls);
    root.addChild(sprite);
    // as barras ficam numa camada acima de todas as unidades (o jogo as desenha depois dos sprites)
    this.bars.addChild(bar);
    const offY = meta?.CenterY && meta?.Height ? meta.CenterY - meta.Height / 2 : 0;
    const lift = u.flying ? Math.round((meta?.Z ?? 64) / 3) : 0;
    // sombra: a silhueta inclinada a partir do pé (voadores: projetada no chão sob a unidade)
    const shadow = makeShadow(Texture.EMPTY, 0.5, meta ? 0.5 + offY / meta.cellH : 0.5);
    shadow.visible = false;
    this.shadows.addChild(shadow);
    const shB = b ? shadowB(shadow, Texture.EMPTY) : undefined;
    v = { root, shadow, shadowB: shB, sprite, b, sheetB, bar, barG, balls, sheet, meta, offY, lift };
    this.views.set(u.id, v);
    this.sorted.addChild(root);
    return v;
  }

  /** Atualiza a apresentação. `view` = retângulo visível em px do mundo; `now` = relógio em ms. */
  update(view: { x: number; y: number; w: number; h: number }, now: number): void {
    const t0 = performance.now();
    this.clientAdvance(this.world.tick);
    // recorte do terreno por bloco
    const x0 = Math.max(0, Math.floor(view.x / (CHUNK * TILE))), x1 = Math.min(this.chunkCols - 1, Math.floor((view.x + view.w) / (CHUNK * TILE)));
    const y0 = Math.max(0, Math.floor(view.y / (CHUNK * TILE))), y1 = Math.floor((view.y + view.h) / (CHUNK * TILE));
    const vis = new Set<number>();
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) { const i = cy * this.chunkCols + cx; if (this.chunks[i]) vis.add(i); }
    for (const i of this.visibleChunks) if (!vis.has(i)) this.chunks[i]!.visible = false;
    // água: 4 quadros, um a cada 5 unidades de tempo (UnityAllods MapView: LevelTime % 20 / 5)
    // "Object animations" desligada (DAT_005f17ec = 0): o exe usa o quadro 0 da água (0x404e0e) e dos objetos (0x406f43)
    const frozen = this.game.state.settings.objectAnimations === false;
    const step = frozen ? 4 : Math.floor(now / (5 * ANIM_UNIT_MS)) & 3;
    for (const i of vis) {
      const fresh = !this.visibleChunks.has(i);
      if (fresh) this.chunks[i]!.visible = true;
      if (fresh || step !== this.waterStep) {
        for (const wt of this.water[i] ?? []) {
          const t = this.tileTex[(32 + 4 * (step & 4 ? 0 : (wt.g + step) & 3) + wt.w) * 16 + wt.r];
          if (t) wt.s.texture = t;
        }
      }
    }
    this.waterStep = step;
    this.visibleChunks = vis;
    if (this.terrainMesh) { this.updateTerrainLight(false); this.terrainMesh.update(view, step); }
    this.updateShade(view);
    const t1 = performance.now();
    this.worldAnim?.update(view, now, frozen);
    const t2 = performance.now();
    const margin = 160;
    // a unidade que saiu do mundo (o objeto desfeito que o Summon/Animate Dead reaproveita) leva a vista junto
    if (this.views.size > this.world.units.length) {
      for (const [id, v] of this.views) {
        if (this.world.get(id)) continue;
        v.root.destroy({ children: true }); v.shadow.destroy(); v.bar.destroy({ children: true });
        this.views.delete(id); this.client.delete(id); this.clientHpSeen.delete(id);
      }
    }
    for (const u of this.world.units) {
      const v = this.viewFor(u);
      const [dx0, dy0] = this.drawPos(u), px = dx0 * TILE, py = dy0 * TILE;
      const onScreen = px > view.x - margin && px < view.x + view.w + margin && py > view.y - margin && py < view.y + view.h + margin * 1.5;
      // os efeitos que mudam o desenho (Stone Curse, Invisibility: a invisível de quem não divide a visão não se desenha, 0x4632a1)
      const fx = this.effects.lookOf(u);
      v.root.visible = !u.phased && onScreen && this.isVisible(u) && !(fx.invis && !this.effects.invisSeen(u)) && !(u.state === "dead" && !v.sheet?.meta.blocks.bones && !v.sheet?.meta.blocks.dying && !this.dyingFallbackKey(u.kind));
      // barra de vida/mana na unidade PRÓPRIA selecionada e na de outro dono selecionada pelo clique sem seleção (mfix_k120_selected: a cobra
      // selecionada com a barra verde, o herói sem); o alvo do clique de ataque não (a seleção do jogador continua, bug 11 de 28/10)
      v.bar.visible = v.root.visible && u.alive && u.state !== "dying" && (((this.selectedOwn.has(u.id) || u.id === this.selectedId || this.selectedExtra.has(u.id)) && !this.world.hostile(u.player, 1)) || u.id === this.selectedForeign);
      // sombra só de unidade não morta (o UnityAllods a esconde nos mortos)
      v.shadow.visible = v.root.visible && u.state !== "dead";
      if (!v.root.visible) continue;
      // relevo: o sprite sobe a altura do chão no ponto da unidade; a ordem continua pela linha no chão
      const gy = py - this.unitLift(u);
      v.root.position.set(px, gy);
      const side = u.stats.size ?? 1;
      v.root.zIndex = u.state === "dead" ? lowPassZ(Math.floor(u.x + (side - 1) / 2), Math.floor(u.y + (side - 1) / 2), false) : py + (u.flying ? 64 : 0);
      this.updateSprite(u, v, now, fx.stone);
      // o nível de sombra da célula (0x404a2a, view+0xb0 → 3.º argumento do desenho 0x4632a1, vtable+0x28); só a unidade sob o cursor
      // vai a 0 (0x4632a1: view+0x994 == this e sem item na mão app+0x3f4 → nível 0; aqui `hoverId` já é 0 ao arrastar); a selecionada não
      // no sprite (e na camada B, filha dele), não no contêiner: as partículas presas à unidade não levam nível (0x4632a1 → +0x18 com a
      // paleta 0, modo 4)
      const k = u.id === this.hoverId ? 0 : this.shadeAt(u.cx, u.cy);
      if (v.sheet) v.sprite.tint = SHADE_TINT[k]!;
      v.sprite.filters = this.hourDeltaOf(k);
      this.effects.unitLook(fx, v.sprite);   // buffs do motor antigo ou efeitos do exe (+0x20)
      if (v.shadow.visible) {
        v.shadow.texture = v.sprite.texture;
        if (v.shadowB && v.b) { v.shadowB.texture = v.b.texture; v.shadowB.visible = v.b.visible; }
        v.shadow.scale.x = v.sprite.scale.x;
        v.shadow.position.set(px, gy);
        v.shadow.alpha = SUN.alpha * Math.min(1, v.sprite.alpha);
      }
      if (v.bar.visible) this.drawBars(u, v);
    }
    const t3 = performance.now();
    this.effects.listener = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    this.effects.update(now);
    // o filtro de brilho só precisa da área visível (coordenadas locais do mundo); sem isso o Pixi renderiza os blocos inteiros
    const fa = this.lit.filterArea ?? new Rectangle();
    fa.x = Math.floor(view.x) - 2; fa.y = Math.floor(view.y) - 2; fa.width = Math.ceil(view.w) + 4; fa.height = Math.ceil(view.h) + 4;
    this.lit.filterArea = fa;
    this.updateLoot();
    // números flutuantes
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i]!;
      const age = performance.now() - f.born;
      f.t.y = Math.round(f.y0 - age * DAMAGE_RISE_PX_S / 1000);
      if (age >= DAMAGE_LIFE_MS) { f.t.destroy(); this.floaters.splice(i, 1); }
    }
    this.updateDamageNumbers();
    const t4 = performance.now();
    const a = 0.1;
    this.perf.update += (t4 - t0 - this.perf.update) * a;
    this.perf.world += (t2 - t1 - this.perf.world) * a;
    this.perf.units += (t3 - t2 - this.perf.units) * a;
    this.perf.fx += (t4 - t3 - this.perf.fx) * a;
  }

  /** Minutos somados à hora do relógio (só o arnês de captura, tools/refcap/spellvis `--minutes`; o jogo não muda a hora). */
  timeShift = 0;

  /** Luz do terreno pela hora do dia (exe 0x41d3b9: 6:00 + o relógio de 16/s do servidor >> 4, refeita a cada 20 minutos do jogo com os
   *  parâmetros de 0x474d98; mission/daynight.ts). */
  private updateTerrainLight(force: boolean): void {
    const dayNight = this.game.state.settings.dayNight !== false;
    const min = dayNight ? gameMinutes(this.world.absClock16(), this.timeShift) : 0;
    const slot = dayNight ? Math.floor(min / 20) : -2;
    if (!force && slot === this.lightSlot) return;
    this.lightSlot = slot;
    const lp = lightParamsAt(slot * 20, dayNight);
    this.relief.computeLight(lp);
    this.applyTint(lp.tint, lp.b);
    // as sombras pelo sol da mesma chamada (0x4a5dd2 guarda o ângulo no relevo +0x20; 0x4a4429 + tan) e o nível DAT_006226cc
    setSun(shadowShear(lp.angle), lp.sh / 16, this.shadows);
    // 0x404910 depois do 0x4a5dd2 (0x41d3b9): as áreas de Light/Darkness voltam ao L (0 / 0x50; Light antes de Darkness)
    const mask = this.areaMask, w = this.relief.w;
    if (mask) for (let i = 0; i < mask.length; i++) {
      const v = areaReliefLight(mask[i]!);
      if (v !== undefined) { const x = i % w, y = (i - x) / w; this.relief.setL(x, y, v); this.relief.setL(x + 1, y, v); this.relief.setL(x, y + 1, v); this.relief.setL(x + 1, y + 1, v); }
    }
    this.terrainMesh?.refreshLight();
  }

  /** A cor da hora (0x474d98 DAT_006226c0..c2) somada à paleta antes do nível (0x42339e): o sprite com nível k fica (cor + tint)·2(16 − k)/16.
   *  Aqui o filtro da hora (`hourFilters`, nos contêineres dos objetos/unidades, do chão e do terreno plano) soma tint·2(16 − k)/16 com o
   *  k do ambiente (b >> 2) — exato no ambiente, um pouco menos azul nas células acesas e na unidade sob o cursor [est] —, o terreno em
   *  malha soma o tint antes do brilho (exato), e os efeitos .16a (modo 4) e as sombras (a tabela k sobre o que já está na tela) não a
   *  levam. As partículas presas às unidades e o vapor/as brasas ficam no contêiner das unidades e levam a do ambiente [est]. */
  private applyTint(tint: readonly [number, number, number], b: number): void {
    const k = Math.min(16, b >> 2), f = (2 * (16 - k)) / 16;
    const off = [tint[0] * f / 255, tint[1] * f / 255, tint[2] * f / 255] as const;
    for (const f of this.hourFilters) { const m = f.matrix; m[4] = off[0] / PALETTE_GAIN; m[9] = off[1] / PALETTE_GAIN; m[14] = off[2] / PALETTE_GAIN; f.matrix = m; }
    const on = off.some(v => v !== 0), [fs, fg, ft] = this.hourFilters as [ColorMatrixFilter, ColorMatrixFilter, ColorMatrixFilter];
    this.hourTint = [tint[0], tint[1], tint[2]]; this.hourK = k;
    for (let i = 0; i < this.hourDelta.length; i++) this.setDelta(i);
    this.sorted.filters = on ? [fs] : null;
    this.ground.filters = on ? [fg] : null;
    this.terrain.filters = on && !this.terrainMesh ? [ft] : null;
    this.effects.stoneBias(off, PALETTE_GAIN);   // o cinza do Stone Curse não leva a cor da hora (modo 5 sem ela)
    this.terrainMesh?.setTint(tint, [0, 0, 0], PALETTE_GAIN);
  }

  /** Altura (px) da unidade no seu ponto (bilinear do exe). */
  unitLift(u: Unit): number { const [x, y] = this.drawPos(u); return this.relief.heightAt(x, y); }
  /** Onde a unidade é desenhada (células): a do cliente durante o passo (+8/+0xc, ClientUnit.stepPos), senão a do servidor. */
  drawPos(u: Unit): [number, number] {
    const p = this.client.get(u.id)?.stepPos;
    return p ? [p[0] / 256, p[1] / 256] : [u.x, u.y];
  }

  /** 0x404a2a (mission/lightmap.ts): a sombra por célula dos sprites. A base (refeita só quando o ambiente ou as áreas mudam): o ambiente
   *  DAT_006226c4 da hora (0x474d98: o `b` de `lightParamsAt`, refeito a cada 20 minutos do jogo como a luz do terreno; sem o ciclo
   *  dia/noite, 14), Light → 0, Darkness → 0xc. Por quadro, com a opção de luz (DAT_005f17f0 = "Dynamic lighting", que o diálogo zera
   *  com "Object animations" desligada): as luzes por vértice na ordem de 0x40403b — estruturas (0x462386, o tique da vista +0xa88 =
   *  o tique do mundo [est]), efeitos do cliente e brasas (`Effects.addLights`), o piscar da Wall of Fire (0x404a2a) — e o nível das
   *  células da vista (`cellShadeAt`). */
  private updateShade(view: { x: number; y: number; w: number; h: number }): void {
    const st = this.game.state.settings;
    const dayNight = st.dayNight !== false;
    const min = dayNight ? gameMinutes(this.world.absClock16(), this.timeShift) : 0;
    const amb = lightParamsAt(Math.floor(min / 20) * 20, dayNight).b;
    const areas = this.world.areas.filter(a => a.spell === "14" || a.spell === "15" || a.spell === "3");
    const key = `${amb}|${areas.map(a => `${a.id}:${a.cells?.length ?? 0}`).join(",")}`;
    const { w, h } = this.data.map;
    let all = false;
    if (key !== this.shadeKey || !this.base) {
      this.shadeKey = key; this.amb = amb; all = true;
      const mask = (this.areaMask ??= new Uint16Array(w * h));
      const old = mask.slice();
      mask.fill(0);
      for (const a of areas) {
        const bit = a.spell === "15" ? AREA_LIGHT : a.spell === "14" ? AREA_DARKNESS : AREA_WALL_OF_FIRE;
        for (const c of a.cells ?? []) if (c >= 0 && c < mask.length) mask[c]! |= bit;
      }
      // 0x41c18c: a célula que ganha Light/Darkness grava 0 / 0x50 no L dos 4 cantos; a que perde refaz os 4 cantos (0x4a5dd2 2×2)
      const LD = AREA_LIGHT | AREA_DARKNESS;
      let reliefChanged = false;
      for (let i = 0; i < mask.length; i++) {
        const was = old[i]! & LD, now = mask[i]! & LD;
        if (was === now) continue;
        const x = i % w, y = (i - x) / w;
        if (was & ~now) { this.relief.computeLightRegion(x, y, 2, 2); reliefChanged = true; }
        const v = areaReliefLight(now & ~was);
        if (v !== undefined) { this.relief.setL(x, y, v); this.relief.setL(x + 1, y, v); this.relief.setL(x, y + 1, v); this.relief.setL(x + 1, y + 1, v); reliefChanged = true; }
      }
      if (reliefChanged) this.terrainMesh?.refreshLight();
      const base = (this.base ??= new Uint8Array(w * h));
      for (let i = 0; i < w * h; i++) base[i] = areaShade(amb, mask[i]!);
      // terreno sem a malha (mapa plano): o L do plano na hora = b + 32 (0x4a5dd2 sem inclinação) → (64 − b)/32
      for (const c of this.chunks) if (c) c.tint = gray((64 - amb) / 32 / PALETTE_GAIN);
    }
    const hadLights = this.win !== null;
    this.win = null;
    if (st.dynamicLighting !== false && st.objectAnimations !== false) {
      const m = (this.vlight ??= new VertexLight(w, h));
      m.clear();
      const t = this.world.tick;
      for (const l of this.worldAnim?.lights ?? []) {
        const s = l.id !== undefined ? this.world.exeStructById(l.id) : undefined;
        if (s && ((s.hp << 16) >> 16) > 0) structureLight(m, l.x1, l.y1, l.x2, l.y2, l.radius, l.pulse, t);
      }
      this.effects.addLights(m);
      const mask = this.areaMask!;
      for (const a of areas) if (a.spell === "3") for (const c of a.cells ?? []) if (mask[c]! & AREA_WALL_OF_FIRE) wallOfFireLight(m, c % w, Math.floor(c / w), t);
      if (m.count > 0) {
        const x0 = Math.max(0, Math.floor(view.x / TILE) - 4), y0 = Math.max(0, Math.floor(view.y / TILE) - 4);
        const x1 = Math.min(w - 1, Math.ceil((view.x + view.w) / TILE) + 4), y1 = Math.min(h - 1, Math.ceil((view.y + view.h) / TILE) + 8);
        const ww = x1 - x0 + 1, wh = y1 - y0 + 1, base = this.base!;
        const out = new Uint8Array(Math.max(0, ww * wh));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out[(y - y0) * ww + (x - x0)] = cellShadeAt(m, amb, base[y * w + x]!, x, y);
        this.win = { x0, y0, w: ww, h: wh, v: out };
      }
      this.terrainMesh?.setLights(m);
    } else this.terrainMesh?.setLights(null);
    const tintAt = (x: number, y: number) => SHADE_TINT[this.shadeAt(x, y)]!, deltaAt = (x: number, y: number) => this.hourDeltaOf(this.shadeAt(x, y));
    if (all) this.worldAnim?.applyShade(tintAt, false, deltaAt);
    else if (this.win || hadLights) this.worldAnim?.applyShade(tintAt, true, deltaAt);
  }
  /** nível de sombra (0..16) da célula: o das luzes na vista, senão a base; fora do mapa ou antes da 1.ª conta, o de dia (14 >> 2) */
  private shadeAt(x: number, y: number): number {
    const b = this.base, w = this.data.map.w, win = this.win;
    if (!b || x < 0 || y < 0 || x >= w || y >= this.data.map.h) return 3;
    if (win && x >= win.x0 && y >= win.y0 && x < win.x0 + win.w && y < win.y0 + win.h) return Math.min(16, win.v[(y - win.y0) * win.w + (x - win.x0)]!);
    return Math.min(16, b[y * w + x]!);
  }

  /** Barras de vida/mana no estilo do allods2.exe (ver BAR_LEVELS acima). Coordenadas: retângulo de seleção do units.reg
   *  relativo ao canto do sprite (CenterX/CenterY = ponto da unidade). */
  /** Retângulo da barra de vida (px do mundo): x1..x2 = seleção do units.reg, y = SelectionY1 (allods2.exe 0x4653a5). */
  private barGeometry(u: Unit, v: UnitView | undefined): { x1: number; x2: number; y: number } {
    const m = v?.meta as (AnimMeta & { SelectionX1?: number; SelectionX2?: number; SelectionY1?: number }) | undefined;
    const [ux, uy] = this.drawPos(u), px = ux * TILE, py = uy * TILE - this.unitLift(u);
    const cx = m?.CenterX ?? (m?.Width ?? 64) / 2, cy = m?.CenterY ?? (m?.Height ?? 64) / 2;
    return {
      x1: Math.round(px + (m?.SelectionX1 ?? cx - 16) - cx), x2: Math.round(px + (m?.SelectionX2 ?? cx + 16) - cx),
      y: Math.round(py + (m?.SelectionY1 ?? cy - 30) - cy - (v?.lift ?? 0)),
    };
  }

  private drawBars(u: Unit, v: UnitView): void {
    const { x1, x2, y: y0 } = this.barGeometry(u, v);
    let y = y0;
    const g = v.barG;
    g.clear();
    const dim = false;
    const inner = Math.max(0, x2 - x1 - 8);
    const row = (kind: BarKind, value: number, max: number, minOne: boolean, yy: number, ball: number) => {
      const fill = barFill(value, max, inner, minOne);
      const b0 = v.balls[ball]!, b1 = v.balls[ball + 1]!;
      b0.visible = b1.visible = true;
      b0.position.set(x1, yy - 2); b1.position.set(x2 - 4, yy - 2);
      b0.alpha = b1.alpha = 1;
      drawBar(g, x1 + 4, yy - 2, inner, fill, kind, dim);
    };
    const hp = Math.ceil(u.hp);
    row(hpKind(hp, u.maxHp), hp, u.maxHp, false, y, 0);
    const mana = u.maxMana > 0;
    v.balls[2]!.visible = v.balls[3]!.visible = false;
    if (mana) { y += 4; row("blue", Math.floor(u.mana), u.maxMana, true, y, 2); }
  }

  /** `stone`: o Stone Curse (efeito 0x2c com +0x184 < 3, 0x4632a1) troca o quadro pelo parado da direção ((+0x70 − 8) & 15, espelhado
   *  acima de 8 com def+0x128) = `still(dir)`, na unidade viva (+0x184 < 3 inclui morrendo e o 1.º estado do corpo [est: aqui só a viva]). */
  private updateSprite(u: Unit, v: UnitView, now: number, stone = false): void {
    const sh = v.sheet;
    v.sprite.position.set(0, -v.offY - v.lift);
    v.sprite.alpha = 1;
    if (!sh) { v.sprite.texture = Texture.WHITE; v.sprite.width = 16; v.sprite.height = 24; v.sprite.tint = PLAYER_COLORS[u.player % PLAYER_COLORS.length]!; return; }
    const m = sh.meta;
    let fr: UnitFrame | null = null;
    let fromKey = this.sheetKey(u.kind, u.stats.level, u.player);
    // a morte emprestada (sprite de outro tipo) na cor do jogador, se carregada
    const fbSheet = (fk: string): [string, UnitSheet | undefined] => { const ck = this.sheetKey(fk, undefined, u.player); return this.sheets.has(ck) ? [ck, this.sheets.get(ck)] : [fk, this.sheets.get(fk)]; };
    // a unidade viva: o desenho do cliente (0x4632a1 por +0x78, direção +0x70), não o estado do servidor — o passo pela distância
    // andada (+0x9c / 16 na def+0x3c), o golpe/a magia pela def+0x54 desde o pacote, o giro parado na direção integrada, e o parado
    // (ou o ócio def+0x6c) quando +0xa8 acaba. Morrer e os ossos pelo HP da atualização da unidade (+0x184,
    // `ClientUnit.hp`); sem unidade do cliente (a vista antes do 1.º tique), o estado do servidor
    const c = this.client.get(u.id);
    const cd = c ? this.clientDefOf(u.id) : undefined;
    const cdir = c ? c.viewDir : u.dir;
    switch (c && cd ? "client" : u.state) {
      case "client": {
        const k = c!, d = cd!;
        if (k.c184 >= 5) { fr = sh.still(cdir); v.sprite.alpha = 0; break; }
        if (k.cur === 6 || (k.cur === 0 && k.c184 >= 1)) {
          // 0x4632a1 caso 6 e caso 0 com +0x184: o morrer (+0x74 / 2; parado com +0x184 = 1: a última fase) e os ossos (+0x184 − 2)
          // na folha do tipo def+0x94
          const [dk, ds] = this.dyingSheetOf(u, sh), dying = ds?.meta.blocks.dying, bones = ds?.meta.blocks.bones;
          if (dk) fromKey = dk;
          if (ds && dying && (k.cur === 6 || k.c184 === 1)) fr = ds.block("dying", cdir, k.cur === 6 ? Math.min(dying.phases - 1, k.c74 >> 1) : dying.phases - 1);
          else if (ds && bones) fr = ds.block("bones", cdir, Math.min(bones.phases - 1, k.c184 - 2));
          // [est] sem ossos o exe desenha o parado da unidade; aqui a última fase do morrer (o servidor tira o corpo antes?)
          else if (ds && dying) fr = ds.block("dying", cdir, dying.phases - 1);
          else { fr = sh.still(cdir); v.sprite.alpha = 0; }
          break;
        }
        if (k.cur === 1 && m.blocks.move && d.move.length) fr = sh.block("move", cdir, d.move[k.c74 % d.move.length]! + (m.blocks.move.begin ?? 0));
        else if ((k.cur === 3 || k.cur === 7 || k.cur === 8) && m.blocks.attack && d.attack.length) fr = sh.block("attack", cdir, d.attack[Math.min(k.c74, d.attack.length - 1)]!);
        else if (k.cur === 0 && m.blocks.idle && d.idle.length) fr = sh.block("idle", cdir, d.idle[k.c74 % d.idle.length]!);
        else fr = sh.still(cdir);
        break;
      }
      // passo: MoveAnimTime em 1/16 s sobre o tempo andado (acompanha a velocidade do jogo); MoveBegin não é animado
      case "move": fr = sh.block("move", u.dir, phaseAt(moveSeq(m), Math.floor(simTicksToAnim(u.walkTime)), true)); break;
      case "dying": {
        const fk = m.blocks.dying ? undefined : this.dyingFallbackKey(u.kind);
        const [fkey, fsh] = fk ? fbSheet(fk) : ["", undefined];
        const ds = fk ? fsh : sh;
        const dm = ds?.meta;
        if (ds && dm?.blocks.dying) {
          const seq = dyingSeq(dm), total = seq.reduce((a, e) => a + e.t, 0) || 1;
          fr = ds.block("dying", u.dir, phaseAt(seq, Math.floor(u.stateTime / Math.max(1, u.timing.dyingTicks) * total), false));
          if (fk) fromKey = fkey;
        }
        if (!fr) { fr = sh.still(u.dir); v.sprite.alpha = Math.max(0, 1 - u.stateTime / u.timing.dyingTicks); }
        break;
      }
      case "dead": {
        const fk = m.blocks.dying ? undefined : this.dyingFallbackKey(u.kind);
        const [fkey, fsh] = fk ? fbSheet(fk) : ["", undefined];
        const ds = fk ? fsh : sh;
        const dm = ds?.meta;
        const b = dm?.blocks.bones;
        if (fk) fromKey = fkey;
        // ossos: corpo → esqueleto → pó pelo estado do corpo do servidor (+0x13c 2/3/4: sim/necro.ts `corpseStage`, tempos medidos no
        // original); 5 = sumiu (consumido por Animate Dead, invocação morta, voador, decomposto)
        const stage = corpseStage(u);
        if (stage >= 5) { fr = sh.still(u.dir); v.sprite.alpha = 0; break; }
        if (ds && b) fr = ds.block("bones", u.dir, Math.min(b.phases - 1, Math.max(0, stage - 2)));
        else if (ds && dm?.blocks.dying) fr = ds.block("dying", u.dir, dm.blocks.dying.phases - 1);
        else { fr = sh.still(u.dir); v.sprite.alpha = 0; }
        break;
      }
      default:
        // ocioso: só os 5 tipos com IdlePhases (fantasma, morcego, dragão, abelha, súcubo); os demais ficam parados como no
        // original (heróis/humanos não têm quadros de ocioso — conferido nas capturas refs/original/mission10_idle_*)
        fr = m.blocks.idle ? sh.block("idle", u.dir, phaseAt(idleSeq(m), Math.floor((now + u.id * 337) / ANIM_UNIT_MS), true)) : null;
    }
    if (stone && u.alive && u.state !== "dying") fr = sh.still(cdir);
    if (!fr) fr = sh.still(u.dir);
    v.drawn = [fr.i, fr.flipX];
    v.sprite.texture = fr.tex;
    v.sprite.scale.set(fr.flipX ? -1 : 1, 1);
    if (v.b) {
      const bs = this.sheetsB.get(fromKey);
      v.b.visible = !!bs;
      if (bs) v.b.texture = bs.frame(fr.i);
    }
  }

  /** quadros do saco (graphics/backpack: 6 tamanhos 32×32) e da camada B; vazio = desenho de reserva */
  private sackFrames: { a: Texture[]; b: Texture[] } = { a: [], b: [] };

  private async loadSackFrames(): Promise<void> {
    const cut = (t: Texture) => Array.from({ length: Math.floor(t.width / 32) }, (_, i) => new Texture({ source: t.source, frame: new Rectangle(i * 32, 0, 32, 32) }));
    try { this.sackFrames.a = cut(await this.game.data.texture("assets/objects/sack.png")); } catch { /* sem sprite: reserva */ }
    try { this.sackFrames.b = cut(await this.game.data.texture("assets/objects/sack_b.png")); } catch { /* opcional */ }
  }

  /** Sacos no chão: um por célula (o sim junta o que cai na mesma célula); o desenho cresce com a ordem de grandeza do valor. */
  private updateLoot(): void {
    const alive = new Set<number>();
    for (const l of this.world.loot) {
      alive.add(l.id);
      const n = this.sackFrames.a.length;
      const fr = sackFrame(l.value, n || 6);   // o valor +0x1c do saco (Sack_UpdateValue 0x52a895)
      let c = this.lootGfx.get(l.id);
      if (c && (c as Container & { frame?: number }).frame === fr) continue;
      c?.destroy({ children: true });
      c = new Container();
      if (n) {
        // [est] quadro 32×32 alinhado à célula (canto superior esquerdo), como os objetos de 1 célula
        if (this.smoothing && this.sackFrames.b[fr]) { const b = new Sprite(this.sackFrames.b[fr]); b.alpha = 0.5; b.position.set(-16, -16); c.addChild(b); }
        const s = new Sprite(this.sackFrames.a[fr]!); s.position.set(-16, -16); c.addChild(s);
      } else {
        c.addChild(new Graphics().roundRect(-7, -6, 14, 12, 4).fill(0x8a5a2a).stroke({ color: 0x3a2410, width: 1 }));
      }
      (c as Container & { frame?: number }).frame = fr;
      c.position.set((l.x + 0.5) * TILE, (l.y + 0.5) * TILE - this.relief.heightAt(l.x + 0.5, l.y + 0.5));
      // no passe dos cadáveres: por cima do cadáver da mesma célula, sob as unidades vivas (bug 2 de 31/10; antes ia para `ground`)
      c.zIndex = lowPassZ(Math.floor(l.x), Math.floor(l.y), true);
      this.sorted.addChild(c);
      this.lootGfx.set(l.id, c);
    }
    for (const [id, c] of this.lootGfx) if (!alive.has(id)) { c.destroy({ children: true }); this.lootGfx.delete(id); }
    for (const l of this.world.loot) { const c = this.lootGfx.get(l.id); if (c) c.tint = SHADE_TINT[this.shadeAt(Math.floor(l.x), Math.floor(l.y))]!; }
  }

  /** Textos que não são do 0x73 ("Skill up!", escudo): sobem sem deriva a partir da barra. */
  floatText(u: Unit, text: string, _color?: number): void {
    if (this.game.state.settings.damagePoints === false) return;
    const v = this.views.get(u.id);
    const g = this.barGeometry(u, v);
    const t = makeText(text, { font: "font3", color: DAMAGE_COLOR });
    const x = g.x2 + 2;
    // vários textos do mesmo alvo no mesmo instante não se sobrepõem: desloca 8 px para baixo cada um
    const stack = this.floaters.filter(f => f.x0 === x && performance.now() - f.born < 150).length;
    t.position.set(x, g.y + 10 + stack * 8);
    this.fx.addChild(t);
    this.floaters.push({ t, x0: x, y0: t.y, born: performance.now() });
  }

  /**
   * O número de dano do comando 0x73 do cliente (g_400000 "Take damage" → 0x45c4ea): com a opção +0xabc (Display damage points) e a
   * vida nova abaixo da guardada, `value` = guardada − nova; `own` = a unidade é do próprio jogador (+0x18 = 0). Nasce em
   * (16 × tamanho à direita se própria, à esquerda se de outro; 48 × tamanho acima) do ponto da unidade (+0x64, +0x68 − altura +0x6c) — o
   * tamanho pela vtable +0x20 [est: o `size` do tipo] — e 0x45c801 soma ao número da MESMA unidade com o mesmo selo (o tique). A cada
   * tique (0x401 → 0x40bcd8 → 0x45c7c5/0x45c67b) anda x + 1 (própria) ou x − 1 (de outro) e y − 2, também no tique em que nasce; segue a
   * unidade; vive 1000 ms de relógio (0x45c6cd: timeGetTime − nascido < 1001); font2 (DAT_00620500) com o canto no ponto. Medido no
   * original (orig_spells `nums`, mfix): a cobra em (336, 368) com altura 28: dx −17, dy −50 no tique em que nasce, −1/−2 por tique.
   */
  damageNumber(u: Unit, value: number, own: boolean): void {
    if (this.game.state.settings.damagePoints === false) return;
    const tick = this.world.tick;
    const same = this.dmgNums.find(n => n.unit === u.id && n.tick === tick);
    if (same) { same.value += value; same.t.text = String(same.value); return; }
    const size = u.stats.size ?? 1;
    const t = makeText(String(value), { font: "font2", color: DAMAGE_COLOR });
    this.fx.addChild(t);
    const n: DamageNum = { t, unit: u.id, value, side: own ? 1 : -1, dx: (own ? 16 : -16) * size, dy: -48 * size, born: performance.now(), tick, moved: tick - 1 };
    this.dmgNums.push(n);
    this.placeDamageNumber(n);
  }

  private placeDamageNumber(n: DamageNum): void {
    const now = this.world.tick;
    while (n.moved < now) { n.dx += n.side; n.dy -= 2; n.moved++; }
    const u = this.world.get(n.unit);
    if (!u) return;
    // o texto do makeText(font2) desce 1 px a mais que o 0x45d536 (mfix t114: o "11" do original com o topo em y 291, o nosso em 292)
    const [ux, uy] = this.drawPos(u);
    n.t.position.set(Math.round(ux * TILE + n.dx), Math.round(uy * TILE - this.unitLift(u) + n.dy) - 1);
  }

  private updateDamageNumbers(): void {
    const now = performance.now();
    for (let i = this.dmgNums.length - 1; i >= 0; i--) {
      const n = this.dmgNums[i]!;
      if (now - n.born >= 1001 || !this.world.get(n.unit)) { n.t.destroy(); this.dmgNums.splice(i, 1); continue; }
      this.placeDamageNumber(n);
    }
  }

  /** Unidade sob o ponto (px do mundo), usando a caixa do sprite. */
  pick(wx: number, wy: number, filter?: (u: Unit) => boolean, downed: "none" | "hostile" | "all" = "none"): Unit | undefined {
    return this.pickAmong(wx, wy, filter, false) ?? (downed === "none" ? undefined : this.pickAmong(wx, wy, u => (downed === "all" || this.world.hostile(u.player, 1) || this.world.hostile(1, u.player)) && (!filter || filter(u)), true));
  }

  /** `down` = só os caídos (inconscientes/sangrando: continuam alvo de golpe e de Heal), que só entram se não houver ninguém em pé sob o cursor.
   *  Como o cliente (0x4180c6): o desenho de cada unidade (0x406f43 → 0x404d99) guarda o retângulo de seleção do tipo (def +0x84..+0x90 =
   *  SelectionX1, Y1, X2, Y2) no ponto desenhado menos CenterX/CenterY e a altura (o mesmo das barras, `barGeometry`); o hover cruza
   *  o quadrado 3 × 3 do mouse com eles do último desenhado para o primeiro: acerta com X1 ≤ x ≤ X2 e Y1 ≤ y ≤ Y2. Medido no original
   *  (mfix_k000_friend): o herói [288,341,320,383] e o mouse a 16 px do pé (y 384) fora dele. */
  private pickAmong(wx: number, wy: number, filter: ((u: Unit) => boolean) | undefined, down: boolean): Unit | undefined {
    let best: Unit | undefined, bi = -Infinity;
    const mx = Math.round(wx), my = Math.round(wy);
    for (const u of this.world.units) {
      if (!(down ? u.downed : u.active) || !this.isVisible(u)) continue;
      if (filter && !filter(u)) continue;
      const v = this.views.get(u.id);
      const m = v?.meta as (AnimMeta & { SelectionY2?: number }) | undefined;
      const { x1, x2, y: y1 } = this.barGeometry(u, v);
      const cy = m?.CenterY ?? (m?.Height ?? 64) / 2;
      const y2 = y1 + ((m?.SelectionY2 ?? cy + 12) - ((m as { SelectionY1?: number } | undefined)?.SelectionY1 ?? cy - 30));
      if (mx < x1 || mx > x2 || my < y1 || my > y2) continue;
      // o desenhado por último ganha: a ordem do desenho é o zIndex (sortableChildren), empate pela posição na lista
      const i = v && v.root.parent === this.sorted ? v.root.zIndex * 4096 + this.sorted.children.indexOf(v.root) : -1;
      if (i > bi || best === undefined) { bi = i; best = u; }
    }
    return best;
  }
}

/** Cor média de cada tile (id = arquivo*16 + linha), lida das texturas carregadas. */
function computeTileColors(files: Texture[]): number[] {
  const out: number[] = [];
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  files.forEach((t, f) => {
    const res = (t.source as unknown as { resource?: CanvasImageSource }).resource;
    if (!ctx || !res || !t.width) return;
    cv.width = t.width; cv.height = t.height;
    try {
      ctx.drawImage(res, 0, 0);
      for (let r = 0; r < Math.floor(t.height / TILE); r++) {
        const px = ctx.getImageData(0, r * TILE, TILE, TILE).data;
        let R = 0, G = 0, B = 0;
        for (let i = 0; i < px.length; i += 16) { R += px[i]!; G += px[i + 1]!; B += px[i + 2]!; }
        const n = px.length / 16;
        out[f * 16 + r] = ((R / n) << 16) | ((G / n) << 8) | (B / n);
      }
    } catch { /* imagem não legível */ }
  });
  return out;
}
