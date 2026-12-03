import { Container, Graphics, Sprite, Text, Texture, type Application } from "pixi.js";
import type { Game } from "../core/game";
import { SCREEN_H, SCREEN_W, type Scene } from "../core/scene";
import { UI_SCALE, frameRect } from "./frame640";

/**
 * Depuração das ÁREAS CLICÁVEIS (para comparar lado a lado com o overlay equivalente do jogo original).
 *
 * Cada cena com áreas clicáveis implementa `HitProbe.debugHitAt(x, y)`: o nome curto (snake_case) da região que RECEBERIA o
 * clique/hover no ponto, "" = nada. Coordenadas do quadro 640×480 (cenas centradas: ui/frame640.ts) ou da tela 1024×768
 * (`debugHitFrame = "1024"`, missão/HUD).
 *
 * Ativação: URL com `#debug=hit` (ou `&debug=hit` no hash), ou `__hitdebug.enabled = true` no console. Uma camada Pixi por cima de
 * tudo (eventMode "none": não interfere no teste de acerto) desenha o contorno de cada região (cor estável pelo nome; tracejado
 * para regiões só-dica), o id no centroide e a região sob o ponteiro destacada. O mapa é recalculado a cada troca de cena e
 * ~1 s depois de cada passada (amostragem de 1 px, em fatias de poucos ms por quadro).
 *
 * Console: `__hitdebug.labelMap()` → { w, h, frame, names, b64 } (b64 = Uint8 com o índice em `names` por pixel; mesmo formato de
 * tools/refcap/ours/recipes.mjs shopHitDump), `__hitdebug.refresh()`, `__hitdebug.enabled`.
 */
export interface HitProbe {
  /** região que receberia o clique/hover no ponto (coordenadas do quadro); "" = nada */
  debugHitAt(x: number, y: number): string;
  /** "640" (padrão): quadro 640×480 centrado; "1024": tela inteira */
  debugHitFrame?: "640" | "1024";
  /** a região só mostra dica (sem ação de clique)? — contorno tracejado */
  debugHitHintOnly?(name: string): boolean;
}

export interface LabelMap { w: number; h: number; frame: "640" | "1024"; names: string[]; data: Uint8Array }

/** rótulo curto estável: minúsculas, [a-z0-9_] */
export function snakeLabel(s: string): string {
  return s.replace(/~/g, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** rótulos que o Pixi põe sozinho (nome da classe): não são nomes de região (o escurecimento das janelas é um Graphics) */
const PIXI_DEFAULT_LABELS = new Set(["Graphics", "Sprite", "Container", "Text", "BitmapText", "HTMLText", "TilingSprite", "NineSliceSprite", "Mesh", "AnimatedSprite", "ParticleContainer", "RenderLayer"]);

/** Sondas por contêiner: objetos que tratam o ponteiro com lógica própria (máscara, retângulos) em vez de filhos interativos. */
const PROBES = new WeakMap<Container, (x: number, y: number) => string>();

/**
 * Registra a lógica de acerto de um contêiner interativo (ex.: o Frame640 de uma cena que usa máscara): quando o teste do Pixi cai
 * nele, `fn` recebe o ponto em coordenadas LOCAIS e devolve o nome da região ("" = nada). Não muda o comportamento do jogo.
 */
export function setHitProbe(c: Container, fn: (x: number, y: number) => string): void { PROBES.set(c, fn); }

/**
 * Caminho genérico (objetos interativos do Pixi): teste de acerto do EventBoundary no ponto GLOBAL (1024×768), como o mouse real,
 * e sobe até o 1º ancestral com sonda (`setHitProbe`) ou `label` (parando em `stop`). Mesmo método de ShopScene.debugHitAt.
 * Rótulos começando com "hint_" = regiões só de dica (contorno tracejado).
 */
export function pixiHitLabel(app: Application, gx: number, gy: number, stop?: Container | null): string {
  let o = app.renderer.events.rootBoundary.hitTest(gx, gy) as Container | null;
  while (o && o !== stop) {
    const fn = PROBES.get(o);
    if (fn) { const p = o.toLocal({ x: gx, y: gy }); return fn(p.x, p.y); }
    if (o.label && !PIXI_DEFAULT_LABELS.has(o.label)) return snakeLabel(o.label);
    o = o.parent;
  }
  return "";
}

/** Atalho para cenas 640×480: ponto do quadro → teste genérico. */
export function frameHitLabel(app: Application, frame: Container, x: number, y: number): string {
  const g = frame.toGlobal({ x, y });
  return pixiHitLabel(app, g.x, g.y);
}

const DEFAULT_PROBES = new WeakMap<Scene, HitProbe>();

/** a cena implementa HitProbe? senão, sonda padrão: teste genérico do Pixi no quadro 640×480 (cenas sem lógica própria) */
function probeOf(app: Application, s: Scene | undefined): HitProbe | undefined {
  if (!s) return undefined;
  if (typeof (s as unknown as HitProbe).debugHitAt === "function") return s as unknown as HitProbe;
  let p = DEFAULT_PROBES.get(s);
  if (!p) {
    p = { debugHitAt: (x, y) => { const r = frameRect(); return pixiHitLabel(app, r.x + x * UI_SCALE, r.y + y * UI_SCALE); } };
    DEFAULT_PROBES.set(s, p);
  }
  return p;
}

function frameSize(p: HitProbe | undefined): { w: number; h: number; frame: "640" | "1024" } {
  return p?.debugHitFrame === "1024" ? { w: SCREEN_W, h: SCREEN_H, frame: "1024" } : { w: 640, h: 480, frame: "640" };
}

function safeHit(p: HitProbe, x: number, y: number): string {
  try { return p.debugHitAt(x, y) || ""; } catch { return ""; }
}

/** cor estável pelo nome (FNV-1a → matiz) */
function colorOf(name: string): [number, number, number] {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  const hue = (h % 360) / 60, s = 0.85, v = 1, c = v * s, x = c * (1 - Math.abs((hue % 2) - 1)), m = v - c;
  const [r, g, b] = hue < 1 ? [c, x, 0] : hue < 2 ? [x, c, 0] : hue < 3 ? [0, c, x] : hue < 4 ? [0, x, c] : hue < 5 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function toB64(data: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < data.length; i += 8192) bin += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(bin);
}

class HitDebug {
  private on = false;
  private layer = new Container();
  /** superfícies (canvas + textura) por tipo e tamanho: 640×480 e 1024×768 */
  private surfs = new Map<string, { canvas: HTMLCanvasElement; tex: Texture }>();
  private outlineSpr = new Sprite(Texture.EMPTY);
  private fillSpr = new Sprite(Texture.EMPTY);
  private labels = new Container();
  private hoverBox = new Graphics();
  private hoverTxt = new Text({ text: "", style: { fontFamily: "monospace", fontSize: 12, fill: 0xffffff, stroke: { color: 0x000000, width: 3 } } });
  private map?: LabelMap;
  private scene?: Scene;
  private job?: { probe: HitProbe; scene: Scene; w: number; h: number; frame: "640" | "1024"; y: number; names: string[]; idx: Map<string, number>; data: Uint8Array };
  private nextAt = 0;
  private hovered = -1;
  private pointer = { x: -1, y: -1 };

  constructor(private readonly game: Game) {
    this.layer.eventMode = "none";
    this.layer.interactiveChildren = false;
    this.fillSpr.alpha = 0.35;
    this.layer.addChild(this.fillSpr, this.outlineSpr, this.labels, this.hoverBox, this.hoverTxt);
    this.hoverTxt.position.set(6, 4);
    this.layer.visible = false;
    game.app.ticker.add(() => this.tick());
    window.addEventListener("pointermove", e => {
      const r = game.app.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      this.pointer = { x: (e.clientX - r.left) * SCREEN_W / r.width, y: (e.clientY - r.top) * SCREEN_H / r.height };
    }, true);
    const fromHash = () => { this.enabled = /(^#|[#&?])debug=hit(&|$)/.test(location.hash); };
    window.addEventListener("hashchange", fromHash);
    fromHash();
  }

  get enabled(): boolean { return this.on; }
  set enabled(v: boolean) {
    if (v === this.on) return;
    this.on = v;
    this.layer.visible = v;
    if (v) { this.scene = undefined; this.nextAt = 0; } else { this.job = undefined; this.layer.removeFromParent(); }
  }

  /** mapa completo, síncrono (receitas de captura): também redesenha a camada */
  labelMap(): { w: number; h: number; frame: "640" | "1024"; names: string[]; b64: string } {
    const s = this.game.scenes.active, p = probeOf(this.game.app, s);
    const { w, h, frame } = frameSize(p);
    const names = [""], idx = new Map([["", 0]]), data = new Uint8Array(w * h);
    if (p) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = this.index(names, idx, safeHit(p, x + 0.5, y + 0.5));
    this.job = undefined;
    this.scene = s;
    this.setMap({ w, h, frame, names, data });
    this.nextAt = performance.now() + 1000;
    return { w, h, frame, names, b64: toB64(data) };
  }

  refresh(): void { this.job = undefined; this.nextAt = 0; }

  private index(names: string[], idx: Map<string, number>, n: string): number {
    let k = idx.get(n);
    if (k === undefined) {
      if (names.length >= 255) return 255;   // estouro: o resto vira a última cor
      k = names.length; names.push(n); idx.set(n, k);
    }
    return k;
  }

  private tick(): void {
    if (!this.on) return;
    const stage = this.game.app.stage;
    if (this.layer.parent !== stage || stage.children[stage.children.length - 1] !== this.layer) stage.addChild(this.layer);
    const s = this.game.scenes.active;
    if (s !== this.scene) {   // troca de cena: limpa e recalcula logo
      this.scene = s;
      this.job = undefined;
      this.setMap(undefined);
      this.nextAt = performance.now() + 250;
    }
    const now = performance.now();
    if (!this.job && now >= this.nextAt && s) {
      const p = probeOf(this.game.app, s);
      if (p) {
        const { w, h, frame } = frameSize(p);
        this.job = { probe: p, scene: s, w, h, frame, y: 0, names: [""], idx: new Map([["", 0]]), data: new Uint8Array(w * h) };
      } else this.nextAt = now + 1000;
    }
    const j = this.job;
    if (j) {
      const t0 = performance.now();
      while (j.y < j.h && performance.now() - t0 < 4) {
        const y = j.y++, row = y * j.w;
        for (let x = 0; x < j.w; x++) j.data[row + x] = this.index(j.names, j.idx, safeHit(j.probe, x + 0.5, y + 0.5));
      }
      if (j.y >= j.h) {
        this.job = undefined;
        this.nextAt = performance.now() + 1000;
        if (j.scene === this.scene && !this.same(j)) this.setMap({ w: j.w, h: j.h, frame: j.frame, names: j.names, data: j.data });
      }
    }
    this.updateHover();
  }

  private same(j: { w: number; h: number; names: string[]; data: Uint8Array }): boolean {
    const m = this.map;
    if (!m || m.w !== j.w || m.h !== j.h || m.names.length !== j.names.length || m.names.some((n, i) => n !== j.names[i])) return false;
    for (let i = 0; i < m.data.length; i++) if (m.data[i] !== j.data[i]) return false;
    return true;
  }

  private surf(kind: string, w: number, h: number): { canvas: HTMLCanvasElement; tex: Texture } {
    const key = `${kind}:${w}x${h}`;
    let s = this.surfs.get(key);
    if (!s) {
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const tex = Texture.from(canvas);
      tex.source.scaleMode = "nearest";
      s = { canvas, tex };
      this.surfs.set(key, s);
    }
    return s;
  }

  private place(m: LabelMap): { x: number; y: number; k: number } {
    if (m.frame === "1024") return { x: 0, y: 0, k: 1 };
    const r = frameRect();
    return { x: r.x, y: r.y, k: UI_SCALE };
  }

  private setMap(m: LabelMap | undefined): void {
    this.map = m;
    this.hovered = -1;
    this.labels.removeChildren().forEach(c => c.destroy());
    if (!m) { this.outlineSpr.visible = this.fillSpr.visible = false; this.hoverTxt.text = ""; this.hoverBox.clear(); return; }
    const { w, h, names, data } = m;
    const probe = this.scene ? probeOf(this.game.app, this.scene) : undefined;
    const hintOnly = names.map(n => !!n && (probe?.debugHitHintOnly ? probe.debugHitHintOnly(n) : n.startsWith("hint_")));
    const cols = names.map(n => colorOf(n));
    // contorno: pixel da região cujo vizinho (4-conexo) tem outro rótulo
    const out = this.surf("outline", w, h);
    const ctx = out.canvas.getContext("2d")!;
    const img = ctx.createImageData(w, h), px = img.data;
    const sum = names.map(() => ({ x: 0, y: 0, n: 0 }));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, v = data[i];
      if (!v) continue;
      const s = sum[v]; s.x += x; s.y += y; s.n++;
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || data[i - 1] !== v || data[i + 1] !== v || data[i - w] !== v || data[i + w] !== v;
      if (!edge) continue;
      if (hintOnly[v] && ((x + y) >> 1) & 1) continue;   // só-dica: tracejado
      const c = cols[v], o = i * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = hintOnly[v] ? 170 : 255;
    }
    ctx.putImageData(img, 0, 0);
    const pl = this.place(m);
    out.tex.source.update();
    this.outlineSpr.texture = out.tex;
    this.outlineSpr.position.set(pl.x, pl.y); this.outlineSpr.scale.set(pl.k); this.outlineSpr.visible = true;
    // rótulos: no pixel da região mais próximo do centroide
    names.forEach((n, v) => {
      const s = sum[v];
      if (!v || !s.n) return;
      const cx = s.x / s.n, cy = s.y / s.n;
      let bx = -1, by = -1, bd = Infinity;
      if (data[Math.round(cy) * w + Math.round(cx)] === v) { bx = Math.round(cx); by = Math.round(cy); }
      else for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        if (data[y * w + x] !== v) continue;
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < bd) { bd = d; bx = x; by = y; }
      }
      if (bx < 0) return;
      const c = cols[v];
      const t = new Text({ text: n, style: { fontFamily: "monospace", fontSize: 9, fill: (c[0] << 16) | (c[1] << 8) | c[2], stroke: { color: 0x000000, width: 2 } } });
      t.anchor.set(0.5);
      t.position.set(Math.round(pl.x + bx * pl.k), Math.round(pl.y + by * pl.k));
      this.labels.addChild(t);
    });
    this.updateHover(true);
  }

  private updateHover(force = false): void {
    const m = this.map;
    if (!m) return;
    const pl = this.place(m);
    const lx = Math.floor((this.pointer.x - pl.x) / pl.k), ly = Math.floor((this.pointer.y - pl.y) / pl.k);
    const v = lx >= 0 && ly >= 0 && lx < m.w && ly < m.h ? m.data[ly * m.w + lx] : 0;
    if (v === this.hovered && !force) return;
    this.hovered = v;
    const name = m.names[v] ?? "";
    this.hoverTxt.text = `hit: ${name || "-"}`;
    this.hoverBox.clear().rect(2, 2, Math.ceil(this.hoverTxt.width) + 8, 18).fill({ color: 0x000000, alpha: 0.6 });
    if (!v) { this.fillSpr.visible = false; return; }
    const fill = this.surf("fill", m.w, m.h);
    const ctx = fill.canvas.getContext("2d")!;
    const img = ctx.createImageData(m.w, m.h), px = img.data, c = colorOf(name);
    for (let i = 0; i < m.data.length; i++) if (m.data[i] === v) { const o = i * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    fill.tex.source.update();
    this.fillSpr.texture = fill.tex;
    this.fillSpr.position.set(pl.x, pl.y); this.fillSpr.scale.set(pl.k); this.fillSpr.visible = true;
  }
}

/** Instala a depuração (uma vez, em main.ts); fica inerte até `#debug=hit` / `__hitdebug.enabled = true`. */
export function installHitDebug(game: Game): void {
  const w = window as unknown as { __hitdebug?: unknown };
  if (w.__hitdebug) return;
  const d = new HitDebug(game);
  w.__hitdebug = {
    labelMap: () => d.labelMap(),
    refresh: () => d.refresh(),
    get enabled() { return d.enabled; },
    set enabled(v: boolean) { d.enabled = v; },
  };
}
