/**
 * Objetos de cenário e estruturas animados + sombras (frente MOTOR-B).
 * Dados: assets/ui/hud/anim/world/world.json (tools/pipeline/anim_world.py):
 *   - objetos (objects.reg): quadro = AnimationFrame + Index no atlas do arquivo; AnimationTime em 1/16 s (árvores
 *     balançam: 7 quadros × 4 = 1,75 s, conferido nas capturas do original); cada objeto começa numa fase aleatória estável;
 *   - estruturas (structures.reg): fases montadas (AnimMask/AnimFrame/AnimTime: moinhos, poços, fogueira, igreja, ponte...);
 *   - camada B (contorno de suavização a 50%) quando Settings.smoothing está ligado;
 *   - sombra = a própria silhueta em preto com alfa nível/16 (a tabela de escurecer do blit 0x45506f, nível DAT_006226cc da hora) inclinada
 *     pelo sol (`SUN`, relief.ts `shadowShear`) a partir do pé; estruturas inclinam a partir da linha ShadowY (px acima da base da imagem;
 *     ≥ 10000 = sem sombra) e as planas (Flat: pontes, fogueira, símbolo) não têm sombra.
 * Só os blocos de 16×16 células visíveis são animados/desenhados.
 */
import { Assets, Container, Rectangle, Sprite, Texture, type Filter } from "pixi.js";
import type { Game } from "../core/game";
import { ANIM_UNIT_MS } from "./animTiming";
import type { Relief } from "./relief";
import type { MissionData } from "./setup";

export const WORLD_BASE = "assets/ui/hud/anim/world/";
const TILE = 32;
const CHUNK = 16;
/** O sol das sombras (0x474d98 → 0x4a4429/tan e DAT_006226cc), posto pela vista a cada troca da luz (`setSun`): `shear` = px para a direita
 *  por px de altura acima do pé (6:00 → tan(−π/6) ≈ −0,58, para a esquerda); `alpha` = nível/16 (o blit escurece a cor para
 *  cor·(16 − nível)/16: de dia 4 → 0,25, de noite 8 → 0,5). A camada B (o contorno) tem a sua com DAT_006226d0 = nível/2 (`shadowB`). */
export const SUN = { shear: Math.tan(-Math.PI / 6), alpha: 4 / 16 };

/** Inclina o sprite de sombra pelo `SUN` (x' = x − y·shear com y < 0 acima da âncora; a altura não muda, como no blit). */
export function applySun(s: Sprite): void {
  s.skew.x = Math.atan(-SUN.shear);
  s.scale.y = 1 / Math.cos(s.skew.x);
}

/** A sombra da camada B (o contorno de suavização, disjunto do sprite): o exe a desenha com o nível DAT_006226d0, que 0x474d98 sempre
 *  põe na metade de DAT_006226cc (2/4, 4/8, 3/6) e só com a suavização (DAT_00622768; a B só existe com ela). Filha da sombra do sprite:
 *  herda a inclinação e o alfa dela, e a metade fica no próprio alfa. */
export function shadowB(sh: Sprite, tex: Texture): Sprite {
  const c = new Sprite(tex);
  c.anchor.copyFrom(sh.anchor);
  c.tint = 0x000000;
  c.alpha = 0.5;
  sh.addChild(c);
  return c;
}

/** Troca o sol e refaz as sombras já criadas (o alfa na proporção do nível; as das unidades a vista refaz por quadro). */
export function setSun(shear: number, alpha: number, shadows: Container): void {
  const old = SUN.alpha;
  SUN.shear = shear; SUN.alpha = alpha;
  for (const c of shadows.children) if (c instanceof Sprite) { applySun(c); c.alpha = old > 0 ? c.alpha * alpha / old : alpha; }
}
/** Antes da frente RELEVO, objetos e estruturas subiam 22 px fixos (medidos na missão 10). Agora sobem a altitude como no exe
 *  (mission/relief.ts): objetos = média truncada dos 4 cantos da célula; estruturas = altura bilinear no centro da pegada.
 *  OBJ_LIFT fica só como sobra constante (0 = nenhuma). */
export const OBJ_LIFT = 0;

/** `dead` = DeadObject (objects.reg, def +0x44): o objeto desenhado na célula queimada (mission/scorch.ts) */
export interface ObjDef { name: string; file: number; frames: number[]; times: number[]; ax: number; ay: number; dead?: number; }
export interface ObjFile { image: string; imageB?: string; cw: number; ch: number; cols: number; count: number; sizes: [number, number][]; }
export interface StDef {
  name: string; image: string; imageB?: string; w: number; h: number; count: number; tw: number; th: number; fh: number;
  dead: number; shadowY: number; flat: boolean; frames?: number[]; times?: number[];
  /** LightRadius / LightPulse do structures.reg (def +0x94 / +0x98; a luz 0x462386) */
  light?: number; pulse?: number;
}
export interface PrDef { image: string; cw: number; ch: number; cols: number; count: number; phases: number; dirs: number; homing: boolean; sfx: boolean; src: string; }
export interface WorldJson {
  objects: Record<string, ObjDef>;
  objectFiles: Record<string, ObjFile>;
  structures: Record<string, StDef>;
  projectiles: Record<string, PrDef>;
}

/** Atlas em grade: texturas dos quadros fatiadas sob demanda. */
export class GridAtlas {
  private frames: (Texture | undefined)[] = [];
  constructor(readonly base: Texture, readonly cw: number, readonly ch: number, readonly cols: number, readonly count: number) {}
  frame(i: number): Texture {
    const n = Math.max(0, Math.min(this.count - 1, i | 0));
    let t = this.frames[n];
    if (!t) {
      t = new Texture({ source: this.base.source, frame: new Rectangle((n % this.cols) * this.cw, Math.floor(n / this.cols) * this.ch, this.cw, this.ch) });
      this.frames[n] = t;
    }
    return t;
  }
}

/** Hash inteiro estável (fase inicial dos objetos). */
export function hash3(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Quadro (índice em `frames`) de uma sequência (times em 1/16 s) no instante `ms`. */
export function seqIndex(times: number[], ms: number): number {
  let total = 0;
  for (const t of times) total += t;
  if (!total) return 0;
  let k = Math.floor(ms / ANIM_UNIT_MS) % total;
  for (let i = 0; i < times.length; i++) { if (k < times[i]!) return i; k -= times[i]!; }
  return 0;
}

interface Item {
  sprite: Sprite;
  b?: Sprite;
  shadow?: Sprite;
  /** a sombra da camada B (filha de `shadow`) */
  shadowB?: Sprite;
  atlas: GridAtlas;
  atlasB?: GridAtlas;
  frames: number[];
  times: number[];
  offset: number;
  cur: number;
  /** a célula cuja sombra (0x404a2a) o sprite usa: a do objeto; a da estrutura, o meio da linha de baixo da pegada [est] */
  cx?: number;
  cy?: number;
}

let worldJson: Promise<WorldJson | undefined> | undefined;
export function loadWorldJson(game: Game): Promise<WorldJson | undefined> {
  worldJson ??= game.data.tryJson<WorldJson>(WORLD_BASE + "world.json");
  return worldJson;
}

/** Cria a sombra de um sprite: mesma textura/âncora, preta, inclinada. `pivotY` = px abaixo do ponto de âncora onde a sombra "pisa"
 *  (0 = no pé). */
export function makeShadow(tex: Texture, ax: number, ay: number): Sprite {
  const s = new Sprite(tex);
  s.anchor.set(ax, ay);
  s.tint = 0x000000;
  s.alpha = SUN.alpha;
  applySun(s);
  return s;
}

export class WorldAnim {
  private chunks: Item[][] = [];
  private animated: Item[][] = [];
  private chunkCols = 0;
  private visibleChunks = new Set<number>();
  private atlases = new Map<string, Promise<GridAtlas | undefined>>();
  /** quantos objetos/estruturas foram montados (diagnóstico) */
  stats = { objects: 0, structures: 0, animated: 0 };

  constructor(private readonly game: Game, private readonly data: MissionData, private readonly sorted: Container,
    private readonly ground: Container, private readonly shadows: Container, private readonly relief?: Relief) {}

  private atlas(image: string, cw: number, ch: number, cols: number, count: number): Promise<GridAtlas | undefined> {
    let p = this.atlases.get(image);
    if (!p) {
      p = Assets.load<Texture>(WORLD_BASE + image).then(t => { t.source.scaleMode = "nearest"; return new GridAtlas(t, cw, ch, cols, count); })
        .catch(() => undefined);
      this.atlases.set(image, p);
    }
    return p;
  }

  /** objetos por célula (y·w + x) com o DeadObject, para `burn` */
  private burnable = new Map<number, { it: Item; def: ObjDef; fe: ObjFile }>();
  private objFiles = new Map<number, [GridAtlas | undefined, GridAtlas | undefined]>();
  private wj?: WorldJson;

  /**
   * A célula (x, y) queimou (bit 0x2000): o objeto com DeadObject vira o objeto queimado, quadro 0 do arquivo dele, parado (g_400000
   * ~4017: o sprite def+0xc do DeadObject e o quadro 0; o centro sai do objeto original, +0x20 − +0x18/2 e +0x24 − +0x1c/2, sobre o
   * tamanho do sprite queimado).
   */
  burn(x: number, y: number): void {
    const k = y * this.data.map.w + x, e = this.burnable.get(k);
    if (!e) return;
    this.burnable.delete(k);
    const dd = this.wj?.objects[String(e.def.dead)], fd = dd ? this.wj?.objectFiles[String(dd.file)] : undefined;
    const [atlas, atlasB] = dd ? this.objFiles.get(dd.file) ?? [] : [];
    if (!dd || !fd || !atlas) return;
    const ax = (fd.cw / 2 + (e.def.ax - e.fe.cw / 2)) / fd.cw, ay = (fd.ch / 2 + (e.def.ay - e.fe.ch / 2)) / fd.ch;
    const { it } = e;
    it.atlas = atlas; it.atlasB = atlasB; it.frames = [0]; it.times = []; it.cur = 0;
    it.sprite.texture = atlas.frame(0); it.sprite.anchor.set(ax, ay);
    if (it.b) { if (atlasB) { it.b.texture = atlasB.frame(0); it.b.anchor.set(ax, ay); } else it.b.visible = false; }
    if (it.shadow) { it.shadow.texture = it.sprite.texture; it.shadow.anchor.set(ax, ay); }
    if (it.shadowB) { if (atlasB) { it.shadowB.texture = atlasB.frame(0); it.shadowB.anchor.set(ax, ay); } else it.shadowB.visible = false; }
  }

  /** estruturas estáticas por id do mapa (quadro "vivo" e quadro "destruída" = `dead` de structures.reg): alavancas ligadas mostram o 2º quadro */
  private byStructure = new Map<number, { it: Item; alive: number; dead: number }>();
  /** as estruturas com LightRadius > 0 (0x462386): as células x1..x2 × y1..y2 da pegada (+0x40..+0x4c), o raio e o pulso */
  readonly lights: { id?: number; x1: number; y1: number; x2: number; y2: number; radius: number; pulse: number }[] = [];

  /** Troca o quadro de uma estrutura entre o normal e o "destruído" (alavanca ligada); sem efeito se a estrutura é animada. */
  setStructureDead(id: number, dead: boolean): void {
    const s = this.byStructure.get(id);
    if (!s) return;
    const f = dead ? s.dead : s.alive, t = s.it.atlas.frame(f);
    s.it.sprite.texture = t;
    if (s.it.b && s.it.atlasB) s.it.b.texture = s.it.atlasB.frame(f);
    if (s.it.shadow) s.it.shadow.texture = t;
    if (s.it.shadowB && s.it.atlasB) s.it.shadowB.texture = s.it.atlasB.frame(f);
  }

  private add(cx: number, cy: number, it: Item): void {
    const k = Math.floor(cy / CHUNK) * this.chunkCols + Math.floor(cx / CHUNK);
    it.cx ??= cx; it.cy ??= cy;
    (this.chunks[k] ??= []).push(it);
    if (it.frames.length > 1) (this.animated[k] ??= []).push(it);
    // a camada B é filha do sprite: aparece e some com ele (antes ficava escondida aqui e setChunk não a mostrava)
    it.sprite.visible = false;
    if (it.shadow) it.shadow.visible = false;
  }

  /** Monta objetos e estruturas. Devolve false se world.json não existir (a cena usa o desenho estático antigo). */
  async load(smoothing: boolean): Promise<boolean> {
    const wj = await loadWorldJson(this.game);
    if (!wj) return false;
    const map = this.data.map;
    this.chunkCols = Math.ceil(map.w / CHUNK);
    // --- objetos
    this.wj = wj;
    const files = this.objFiles;
    const ids = map.objs.map(o => wj.objects[String(o[2])]).flatMap(d => (d ? [d, wj.objects[String(d.dead)]] : []));
    const used = [...new Set(ids.map(d => d?.file).filter((f): f is number => f !== undefined))];
    await Promise.all(used.map(async f => {
      const fe = wj.objectFiles[String(f)];
      if (!fe) return;
      const [a, b] = await Promise.all([
        this.atlas(fe.image, fe.cw, fe.ch, fe.cols, fe.count),
        smoothing && fe.imageB ? this.atlas(fe.imageB, fe.cw, fe.ch, fe.cols, fe.count) : Promise.resolve(undefined),
      ]);
      files.set(f, [a, b]);
    }));
    for (const [ox, oy, id] of map.objs) {
      const def = wj.objects[String(id)];
      const fe = def ? wj.objectFiles[String(def.file)] : undefined;
      const [atlas, atlasB] = def ? files.get(def.file) ?? [] : [];
      if (!def || !fe || !atlas) continue;
      const offset = hash3(ox, oy, id) % 100000;
      const k0 = def.frames.length > 1 ? seqIndex(def.times, offset) : 0;
      const tex = atlas.frame(def.frames[k0]!);
      const ax = def.ax / fe.cw, ay = def.ay / fe.ch;
      const s = new Sprite(tex);
      s.anchor.set(ax, ay);
      const px = (ox + 0.5) * TILE, py = (oy + 0.5) * TILE - OBJ_LIFT - (this.relief?.cellAvg(ox, oy) ?? 0);
      s.position.set(px, py);
      // mesma ordem de antes: o objeto fica na frente de unidades da mesma linha de células
      s.zIndex = (oy + 1) * TILE - 6;
      let b: Sprite | undefined;
      if (atlasB) {
        b = new Sprite(atlasB.frame(def.frames[k0]!));
        b.anchor.set(ax, ay);
        b.alpha = 0.5;
        s.addChild(b);
        b.position.set(0, 0);
        b.anchor.set(ax, ay);
      }
      const sh = makeShadow(tex, ax, ay);
      sh.position.set(px, py);
      this.shadows.addChild(sh);
      this.sorted.addChild(s);
      const shB = atlasB ? shadowB(sh, atlasB.frame(def.frames[k0]!)) : undefined;
      const it: Item = { sprite: s, b, shadow: sh, shadowB: shB, atlas, atlasB, frames: def.frames, times: def.times, offset, cur: k0 };
      this.add(ox, oy, it);
      if (def.dead !== undefined) this.burnable.set(oy * map.w + ox, { it, def, fe });
      this.stats.objects++;
      if (def.frames.length > 1) this.stats.animated++;
    }
    // --- estruturas
    for (const st of map.structures) {
      const def = wj.structures[String(st.kind)];
      if (!def) continue;
      const [atlas, atlasB] = await Promise.all([
        this.atlas(def.image, def.w, def.h, def.count, def.count),
        smoothing && def.imageB ? this.atlas(def.imageB, def.w, def.h, def.count, def.count) : Promise.resolve(undefined),
      ]);
      if (!atlas) continue;
      const frames = def.frames?.length ? def.frames : [0];
      const times = def.times?.length ? def.times : [];
      const offset = hash3(Math.floor(st.x), Math.floor(st.y), st.kind) % 100000;
      const k0 = frames.length > 1 ? seqIndex(times, offset) : 0;
      const s = new Sprite(atlas.frame(frames[k0]!));
      // (x,y) = centro da célula do canto superior esquerdo da pegada; a imagem tem FullHeight linhas com a pegada embaixo
      // relevo: altura bilinear no centro da pegada (exe 0x46025d: x + (tw·128 − 128) em 1/256 de célula)
      const lift = OBJ_LIFT + (this.relief?.heightAt(st.x + (def.tw - 1) / 2, st.y + (def.th - 1) / 2) ?? 0);
      const left = (st.x - 0.5) * TILE, bottom = (st.y - 0.5 + def.th) * TILE - lift;
      s.position.set(left, bottom - def.h);
      const bridge = /bridge/i.test(def.name);
      s.zIndex = bridge ? -100000 : bottom + lift - 2;
      let b: Sprite | undefined;
      if (atlasB) { b = new Sprite(atlasB.frame(frames[k0]!)); b.alpha = 0.5; s.addChild(b); }
      let sh: Sprite | undefined, shB: Sprite | undefined;
      if (!def.flat && def.shadowY > 0 && def.shadowY < 10000 && !bridge) {
        // a sombra inclina a partir da linha ShadowY (px acima da base da imagem)
        const ay = Math.max(0, Math.min(1, (def.h - def.shadowY) / def.h));
        sh = makeShadow(atlas.frame(frames[k0]!), 0, ay);
        sh.position.set(left, bottom - def.shadowY);
        this.shadows.addChild(sh);
        if (atlasB) shB = shadowB(sh, atlasB.frame(frames[k0]!));
      }
      if (bridge || def.flat) this.ground.addChild(s); else this.sorted.addChild(s);
      const it: Item = { sprite: s, b, shadow: sh, shadowB: shB, atlas, atlasB, frames, times, offset, cur: k0,
        cx: Math.floor(st.x + (def.tw - 1) / 2), cy: Math.floor(st.y + def.th - 1) };
      // a estrutura pode ocupar vários blocos: registra no bloco do canto e no do pé (o que estiver visível a mostra)
      this.add(Math.floor(st.x), Math.floor(st.y), it);
      if ((def.light ?? 0) > 0) {
        const x1 = Math.floor(st.x), y1 = Math.floor(st.y);
        this.lights.push({ id: st.id ?? undefined, x1, y1, x2: x1 + def.tw - 1, y2: y1 + def.th - 1, radius: def.light!, pulse: def.pulse ?? 0 });
      }
      if (st.id != null && frames.length === 1) this.byStructure.set(st.id, { it, alive: frames[0]!, dead: def.dead });
      this.stats.structures++;
      if (frames.length > 1) this.stats.animated++;
    }
    return true;
  }

  /** O nível de sombra de cada objeto/estrutura (o tint do sprite pela célula; a camada B é filha e o acompanha). */
  applyShade(tintAt: (x: number, y: number) => number, visibleOnly = false, filtersAt?: (x: number, y: number) => Filter[] | null): void {
    const set = (it: { sprite: Sprite; cx?: number; cy?: number }) => {
      it.sprite.tint = tintAt(it.cx ?? 0, it.cy ?? 0);
      if (filtersAt) { const f = filtersAt(it.cx ?? 0, it.cy ?? 0); if (it.sprite.filters !== f) it.sprite.filters = f; }
    };
    if (visibleOnly) { for (const k of this.visibleChunks) for (const it of this.chunks[k] ?? []) set(it); return; }
    for (const list of this.chunks) for (const it of list ?? []) set(it);
  }

  /** Atualiza visibilidade por bloco e o quadro dos animados visíveis. `view` em px do mundo; `now` em ms. */
  /** `frozen` = "Object animations" desligada (DAT_005f17ec = 0): 0x406f43 desenha o quadro 0 do sprite (refs F7: probe_options.py). */
  update(view: { x: number; y: number; w: number; h: number }, now: number, frozen = false): void {
    // margem: árvores (128 px) e estruturas grandes (até ~11 tiles) passam da borda do bloco
    const m = 6 * TILE;
    const x0 = Math.max(0, Math.floor((view.x - m) / (CHUNK * TILE))), x1 = Math.floor((view.x + view.w + m) / (CHUNK * TILE));
    const y0 = Math.max(0, Math.floor((view.y - m) / (CHUNK * TILE))), y1 = Math.floor((view.y + view.h + m * 1.5) / (CHUNK * TILE));
    const want = new Set<number>();
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= Math.min(this.chunkCols - 1, x1); cx++) want.add(cy * this.chunkCols + cx);
    for (const k of this.visibleChunks) if (!want.has(k)) this.setChunk(k, false);
    for (const k of want) if (!this.visibleChunks.has(k)) this.setChunk(k, true);
    this.visibleChunks = want;
    for (const k of want) {
      const list = this.animated[k];
      if (!list) continue;
      for (const it of list) {
        const i = frozen ? -1 : seqIndex(it.times, now + it.offset);
        if (i === it.cur) continue;
        it.cur = i;
        const f = i < 0 ? 0 : it.frames[i]!;
        const t = it.atlas.frame(f);
        it.sprite.texture = t;
        if (it.b && it.atlasB) it.b.texture = it.atlasB.frame(f);
        if (it.shadow) it.shadow.texture = t;
        if (it.shadowB && it.atlasB) it.shadowB.texture = it.atlasB.frame(f);
      }
    }
  }

  private setChunk(k: number, on: boolean): void {
    for (const it of this.chunks[k] ?? []) {
      it.sprite.visible = on;
      if (it.shadow) it.shadow.visible = on;
    }
  }
}
