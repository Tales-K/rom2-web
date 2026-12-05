/**
 * Projéteis, impactos e efeitos de magia com os sprites originais (graphics/projectiles; frente MOTOR-B).
 * Ligações decifradas pelos próprios dados (ver docs/GAPS.md):
 *   - magia N (spells.json, 1..29) → projétil/efeito `8 + 2N` (ou `9 + 2N`) de projectiles.reg e som `508 + 2N` de sfx.reg
 *     (Fire Arrow 1 → 10 firebolt / 510 magic\arrow; Fireball 2 → 12 + explosão 13 / 512, 513; Ice Missile 5 → 18 / 518;
 *     Lightning 10 → 28 / 528; Stone Missile 16 → 40 meteorit / 540 "dust"; Heal 24 → 56 / 556; Shield 27 → 62 / 562 ...);
 *   - flechas: campo `Projectile` do units.reg do atirador (1 arco, 2 besta, 3 orc, 4 goblin);
 *   - layout: `dirs × phases` quadros; dirs 16 = 16 sentidos (0 = S, 4 = O, 8 = N, 12 = L), 9 = metade com espelho, 1 = sem rotação.
 * Tempo: 1 fase a cada 2 tiques de 16/s (0x46c1d0: quadro = contador ÷ 2; o Teleport 0x36, 1 por tique). Os eventos da simulação (blast/area/teleport/effect) chegam por `onSimEvent`.
 */
import { Assets, ColorMatrixFilter, Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { Game } from "../core/game";
import { listenerPlace } from "../core/sounds";
import type { SimEvent } from "../sim/types";
import type { Projectile, Unit, World } from "../sim/world";
import { ANIM_UNIT_MS, dir16, type AnimTable } from "./animTiming";
import { projectileSpriteId, spellSpriteId } from "./fxrules";
import { CListPtrIter } from "../sim/exe/mfc";
import { RAY_STEPS, rayFrame, rayPath } from "./rayfx";
import { defKind, flightStep, launchPoint, launchSteps, type Flight, type LaunchDef } from "./launch";
import type { Scorch } from "./scorch";
import { effectLight, emberLight, addLight, type VertexLight } from "./lightmap";
import { FX_DRAIN, FX_HEAL, crtRand, fxAttach, fxDetach, unitFxTick, type Particle, type UnitFxEntry } from "./unitfx";
import { GridAtlas, WORLD_BASE, loadWorldJson, type PrDef, type WorldJson } from "./worldanim";

const TILE = 32;
/** altura de voo dos projéteis sem o voo do cliente (flechas, sem quem lançou): px acima do chão [est] */
const FLY_H = 20;
/** Os efeitos de lançamento que o cliente faz voar sozinho (0x46707e: passos por distância): Fire Arrow 10, Fireball 0xc, Ice Missile
 *  0x12, Stone Missile 0x28. */
const FLIGHT_TYPES = new Set([10, 0xc, 0x12, 0x28]);

/** Som de lançamento da magia `id` (1..29): o pacote 0x86 de tipo par 2 × id + 8 guarda o tipo em +0xac do conjurador e o quadro de
 *  lançamento toca sfx 500 + tipo (0x467da8) = 508 + 2 × id. Sem entrada no sfx.reg não há som: Wall of Fire (514) e Blizzard (522) são
 *  mudas no lançamento (o 90 "magic/firewall" é o ambiente da parede, 0x41b311; o 523 "magic/blizzard", a queda de cada pedra). */
export function spellSfx(id: number | string): number {
  return 508 + 2 * Number(id);
}

/** Projétil/efeito do projectiles.reg usado pela magia `id` (sem sprite → undefined). Regra em mission/fxrules.ts. */
export function spellProjectile(id: number | string, wj?: WorldJson): string | undefined {
  return spellSpriteId(id, k => !wj || !!wj.projectiles[k]);
}

/** Ids das magias (spells.json) que mudam a aparência da unidade. */
const STONE_CURSE = 18, INVISIBILITY = 12;

/** Sprite de cada área por id de magia (0x40af69): `ground` = passe do chão. */
const AREA_LOOK: Record<number, { id: string; ground: boolean }> = { 3: { id: "15", ground: true }, 6: { id: "21", ground: false }, 17: { id: "43", ground: true } };

/** Rastro dos projéteis (0x46cb7b: tipo 10 → DAT_00622990[0] smoke0, 12 → [1] smoke1). */
const TRAIL: Record<string, string> = { "10": "smoke0", "12": "smoke1" };

/** Efeito de impacto/explosão por magia. */
const IMPACT: Record<number, string> = { 2: "13", 9: "27", 11: "30", 23: "54" };

/** `born` = tique da simulação em que o efeito nasceu (o contador +0x9c do efeito do cliente conta os tiques desde então) */
interface FlyFx {
  sprite: Sprite; def: PrDef; atlas: GridAtlas; born: number; lastX: number; lastY: number; spell?: string; g?: Graphics;
  /** o tipo do efeito do cliente (+0x24, o id do projectiles.reg; a luz 0x46d0ef) */
  type?: number;
  /** rastro +0x144 (Fire Arrow 10 → smoke0, Fireball 12 → smoke1): as posições do começo dos últimos 6 tiques e os sprites dele */
  trail?: { id: string; pts: [number, number][]; tick: number; tx: number; ty: number; sprites: Sprite[] };
  /** L1: o voo do cliente (mission/launch.ts) — posição em 1/256 de célula, passos restantes, quantos tiques já andou e o destino fixo */
  fl?: Flight & { steps: number; tx: number; ty: number; ended: boolean };
  /** o último estado do projétil do sim: posição, unidade-alvo e ponto-alvo (células) */
  px: number; py: number; to?: number; ptx: number; pty: number;
}
/** Efeito de uma vez (efeito do cliente parado): `steps` = passos +0xa8 (tiques de vida); `kind` = a regra do quadro de 0x46c1d0/0x46cb7b. */
interface OneShot {
  sprite: Sprite; atlas: GridAtlas; def: PrDef; born: number; steps: number; kind: "default" | "teleport" | "meteor"; x: number; y: number; baseY: number;
  /** o tipo (+0x24) e o quadro corrente (+0x74): a luz da explosão 0xd vai pelo quadro (0x46d0ef) */
  type: number; frame: number;
  /** explosão da Fireball (0xd): a célula e o último contador já aplicado ao chão queimado (contadores 4 e 8, mission/scorch.ts) */
  scorch?: { cx: number; cy: number; done: number };
}
/** Partículas presas à unidade (mission/unitfx.ts): a lista +0x130, as partículas +0x11c do último tique e os sprites atrás/na frente do corpo. */
interface UnitFx { list: UnitFxEntry[]; parts: Particle[]; back?: Container; front?: Container; }
/** Raio do Lightning (0x1c, sprite 28) / Prismatic Spray (0x1e, sprite 30, cor i % 7) (mission/rayfx.ts): parado no ponto de lançar (px do
 *  mundo, `lift` acima do chão), até a unidade `to`; os pontos do último tique e os sprites deles. */
interface RayFx { id: string; atlas: GridAtlas; born: number; placed: boolean; tick: number; frame: number; color: number; from: number; x: number; y: number; lift: number; to: number; pts: [number, number][]; sprites: Sprite[]; }
/** Projéteis desenhados como raio (id da magia → sprite): o efeito do cliente 0x1c/0x1e (0x46707e). */
const RAYS: Record<number, string> = { 10: "28", 11: "30" };

interface AreaFx { sprites: { s: Sprite; cx: number; cy: number }[]; atlas: GridAtlas; def: PrDef; key: string; }

export class Effects {
  /** efeitos do cliente (0x406f43: depois das sombras e antes das unidades) e a Poison Cloud */
  readonly layer = new Container();
  /** O tint dos sprites .16a (todos os efeitos do cliente: Palette 1 no projectiles.reg) e dos .256 (flechas e catapultas), posto pela
   *  vista. O .16a é desenhado com a paleta própria em modo 4 (0x47cb3b: 0x42339e(0x10, 4, 0) — a cor × (n + 1)/16, sem a cor da hora e
   *  sem nível de sombra) pelo blit 0x45889b (+ fundo × (15 − n)/16): 0x427ef0 com a paleta 0 em todos os desenhos (a lista de efeitos
   *  0x406f43 → +0x28(0, 0, 0) → 0x46cb7b → +0x18; as áreas 0x40af69; o vapor e as brasas no passe dos objetos). */
  tint16a = 0xffffff;
  tint256 = 0xffffff;
  private fxTint(def: PrDef | undefined): number { return def?.src.endsWith(".256") ? this.tint256 : this.tint16a; }
  /** áreas do passe do chão (Wall of Fire, Wall of Earth: 0x40af69 com o passe 1, junto dos ladrilhos) */
  readonly groundLayer = new Container();
  private wj?: WorldJson;
  private atlases = new Map<string, GridAtlas | null>();
  private loading = new Set<string>();
  private flying = new Map<number, FlyFx>();
  private shots: OneShot[] = [];
  private rays: RayFx[] = [];
  /** tique em que o projétil-raio apareceu (o efeito conta dele, não de quando o atlas terminou de carregar) */
  private raySeen = new Map<number, number>();
  /** projéteis do sim já trocados por um raio (Lightning, Prismatic Spray) */
  private rayed = new Set<number>();
  private areas = new Map<number, AreaFx>();
  private unitFx = new Map<number, UnitFx>();
  /** tique da simulação até onde as partículas presas às unidades já andaram (0x4676de roda uma vez por tique de 16/s) */
  private fxTick = -1;
  private rand = crtRand();
  /** o chão queimado do cliente (bit 0x2000, brasas +0xa94; mission/scorch.ts), montado pela vista */
  scorch?: Scorch;
  /** tique até onde as brasas já envelheceram (0x40c0b0, uma vez por tique, antes dos efeitos) */
  private emberTick = -1;
  /** vapor (sprite 8) das células de água em brasa */
  private steamFx = new Map<number, Sprite>();
  /** chama (sprite 15) dos objetos em brasa, no contêiner ordenado dos objetos (`objLayer`), logo na frente do objeto */
  private flameFx = new Map<number, Sprite>();
  /** contêiner ordenado por zIndex dos objetos e unidades (MapView.sorted) */
  objLayer?: Container;
  private stone = (() => { const f = new ColorMatrixFilter(); f.desaturate(); return f; })();
  /** A paleta cinza do Stone Curse é montada sem a cor da hora (0x42339e modo 5 com o 4.º argumento 0; a das unidades, modo 2 com 1, a
   *  soma antes do nível): o filtro do mundo (`MapView.applyTint`) soma a cor a tudo, então o cinza já sai sem ela — `off` é o deslocamento
   *  normalizado do filtro do mundo, que multiplica por `gain` antes de somar. Medido (cena p8, noite, a cobra 24597 em pedra): o
   *  original (67, 68, 69); o nosso (66, 78, 113) com a cor, ≈ cinza sem ela. */
  stoneBias(off: readonly [number, number, number], gain: number): void {
    const m = this.stone.matrix;
    m[4] = -off[0] / gain; m[9] = -off[1] / gain; m[14] = -off[2] / gain;
    this.stone.matrix = m;
  }
  /** posição da câmera (centro, px do mundo) para o volume dos sons */
  listener = { x: 0, y: 0 };
  /** altura do chão (px) no ponto em células — relevo (mission/relief.ts); 0 = plano */
  heightAt: (x: number, y: number) => number = () => 0;
  /** unidade visível para o jogador (névoa de guerra; MapView.isVisible) */
  isVisible: (u: Unit) => boolean = () => true;
  /** contêiner da unidade na vista (posição = centro da unidade menos o relevo) e o sprite do corpo: as partículas presas a ela entram
   *  atrás (z > 0) e na frente (z ≤ 0) do corpo, como no desenho da unidade 0x4632a1 */
  unitRoot: (id: number) => { root: Container; sprite: Sprite } | undefined = () => undefined;
  /** célula (coordenadas em células) visível para o jogador: projéteis, impactos e áreas na névoa não se desenham */
  isCellVisible: (x: number, y: number) => boolean = () => true;

  constructor(private readonly game: Game, private readonly world: World, private readonly anim: AnimTable) {}

  async load(): Promise<void> {
    this.wj = await loadWorldJson(this.game);
    if (!this.wj) return;
    // pré-carrega os que quase toda missão usa (flechas e as magias do herói)
    await Promise.all(["1", "2", "3", "4", "10", "12", "13", "18", "28", "40", "54", "56", "62", "smallxpl", "16", "20", "24", "34", "46", "48", "60", "64", "8"].map(id => this.ensure(id)));
  }

  private ensure(id: string): GridAtlas | undefined {
    const c = this.atlases.get(id);
    if (c !== undefined) return c ?? undefined;
    const def = this.wj?.projectiles[id];
    if (!def) { this.atlases.set(id, null); return undefined; }
    if (!this.loading.has(id)) {
      this.loading.add(id);
      void Assets.load<Texture>(WORLD_BASE + def.image).then(t => {
        this.atlases.set(id, new GridAtlas(t, def.cw, def.ch, def.cols, def.count));
      }).catch(() => this.atlases.set(id, null));
    }
    return undefined;
  }

  private frameOf(def: PrDef, d16: number, phase: number): { i: number; flip: boolean } {
    const ph = ((phase % def.phases) + def.phases) % def.phases;
    if (def.dirs >= 16) return { i: (d16 % 16) * def.phases + ph, flip: false };
    if (def.dirs === 9) {
      const d = d16 <= 8 ? d16 : 16 - d16;
      return { i: d * def.phases + ph, flip: d16 > 8 };
    }
    if (def.dirs === 8) return { i: (Math.round(d16 / 2) % 8) * def.phases + ph, flip: false };
    return { i: ph, flip: false };
  }

  /** Sprite do projétil (regra pura em mission/fxrules.ts: magia, arma lançadora, golpe "fire", flecha do units.reg). */
  private projId(p: Projectile): string | undefined {
    const from = this.world.get(p.from);
    const pr = (kind: string): number | undefined => { const v = this.anim[kind]?.Projectile; return v === undefined || v === null ? undefined : Number(v); };
    return projectileSpriteId(p, from, pr, k => !this.wj || !!this.wj.projectiles[k]);
  }

  /** Som do efeito no ponto (células): sfx 500 + id do efeito (0x40d9b2 casos 0x86/0x8b/0x8c), posicional (0x41b1f8) com prioridade (10000−|vol|)/100. */
  private play(id: number, x: number, y: number, vol = 1): void {
    const p = listenerPlace(x, y, { x: this.listener.x - 424, y: this.listener.y - 384 });   // listener = centro da vista de 848×768 px
    if (p.vol * vol <= 0.01) return;
    try { this.game.audio.playSfx(id, p.vol * vol, { pan: p.pan, prio: p.prio, tag: "effect" }); } catch { /* sem áudio */ }
  }

  /** Efeito de uma vez no ponto (células). */
  spawn(id: string, x: number, y: number, opts: { lift?: number; steps?: number; kind?: OneShot["kind"]; scorch?: boolean } = {}): void {
    const def = this.wj?.projectiles[id];
    const atlas = this.ensure(id);
    if (!def || !atlas) return;
    const s = new Sprite(atlas.frame(0));
    s.anchor.set(0.5);
    s.tint = this.fxTint(def);
    const baseY = y * TILE - (opts.lift ?? 0) - this.heightAt(x, y);
    s.position.set(x * TILE, baseY);
    s.visible = this.isCellVisible(x, y);
    this.layer.addChild(s);
    const kind = opts.kind ?? "default";
    const steps = opts.steps ?? (kind === "teleport" ? def.count : def.count * 2);
    this.shots.push({ sprite: s, atlas, def, born: this.world.tick, steps, kind, x, y, baseY, type: Number(id), frame: 0, scorch: opts.scorch ? { cx: Math.floor(x), cy: Math.floor(y), done: 0 } : undefined });
    this.stepShot(this.shots[this.shots.length - 1]!);
  }

  /**
   * Quadro do efeito de uma vez no tique de agora (contador +0x9c = tiques desde a criação + 1, como no primeiro tique de 0x46c1d0):
   * padrão (contador ÷ 2) % fases; Teleport 0x36: contador − 1; Blizzard 0x17: até o contador 8 o quadro 8 caindo de 28 px, 4 px por
   * tique (0x46cb7b), depois os quadros contador − 8, e o som 0x20b no contador 8. false = acabaram os passos.
   */
  private stepShot(s: OneShot): boolean {
    const k = this.world.tick - s.born, cnt = k + 1, n = s.def.phases * Math.max(1, s.def.dirs);
    if (s.scorch && this.scorch) {
      // 0x46c1d0 tipo 0xd: o chão em volta no contador 4 (brasas) e 8 (queima); os contadores pulados num quadro lento também contam
      for (let c = s.scorch.done + 1; c <= Math.min(cnt, s.steps); c++) if (c === 4 || c === 8) this.scorch.explosion(s.scorch.cx, s.scorch.cy, c);
      s.scorch.done = Math.max(s.scorch.done, Math.min(cnt, s.steps));
    }
    if (k >= s.steps) return false;
    // no último tique (contador = passos = 2 × quadros) o quadro fica no último, não volta ao 0: Fireball s02, k36 = quadro 10 no
    // original (+0x74 = 10), o nosso voltava ao 0 (|d| na região 9,5 → 5,9); o resto da sequência já batia [o +0x74 lido é o do tique
    // seguinte ao desenho: contador >> 1 com o contador 0 no k15]
    // (só quando a sequência acaba ali: passos ≤ 2 × quadros; efeitos com mais passos seguem em volta)
    let fr = Math.floor(cnt / 2) % n, dy = 0;
    if (Math.floor(cnt / 2) === n && s.steps <= 2 * n) fr = n - 1;
    if (s.kind === "teleport") fr = k % n;
    else if (s.kind === "meteor") {
      if (cnt < 8) { fr = 8; dy = -28 + 4 * cnt; } else fr = Math.min(cnt - 8, n - 1);
      if (cnt >= 8 && !(s as { rang?: boolean }).rang) { (s as { rang?: boolean }).rang = true; this.play(0x20b, s.x, s.y); }
    }
    s.sprite.texture = s.atlas.frame(fr);
    s.frame = fr;
    s.sprite.y = s.baseY + dy;
    return true;
  }

  /** Eventos da simulação (chamado pelo MapView). */
  onSimEvent(e: SimEvent): void {
    switch (e.type) {
      case "blast": {
        const sp = Number(e.spell);
        // Blizzard (Spell_AreaProgressive 0x51806c → 0x504524): um 0x86 por célula do pulso, tipo 23 (0x17), 0x10 passos, sem som na
        // criação (0x40d9b2 pula o 0x17); o som 0x20b sai no contador 8 (0x46c1d0)
        if (sp === 7) { this.spawn("23", e.x, e.y, { steps: 0x10, kind: "meteor" }); break; }
        const imp = IMPACT[sp];
        // Fireball: 0x5045a5 manda o 0x86 do tipo 13 com 0x16 passos; Acid Stream: 0x504524 com o tipo 27 e 0x12 passos
        if (imp) this.spawn(imp, e.x, e.y, { lift: sp === 2 ? 0 : 8, steps: sp === 2 ? 0x16 : sp === 9 ? 0x12 : undefined, scorch: sp === 2 });
        if (sp === 2) this.play(513, e.x, e.y);
        // (o Acid Stream tocaria 500 + 27 = 527 na criação, que não existe no sfx.reg: mudo)
        // Drain Life (clientDrain da simulação: o brilho no alvo, depois a cura de quem lançou): o efeito 0x3c chega ao alvo (0x46c1d0);
        // a cura de quem lançou não é o efeito 0x38 do Heal (o cliente só o põe pelo pacote 0x86 da magia 24)
        if (Number(e.spell) === 26) {
          const t = this.world.units.find(u => u.alive && u.x === e.x && u.y === e.y);
          if (t) this.drainHit(t.id);
        }
        break;
      }
      // pacotes 0x88/0x89 (0x5044ba/0x504498: efeito com duração começou/acabou): a entrada `id × 2 + 8` da lista +0x130 da unidade
      case "effect": {
        const id = Number(e.spell);
        if (!(id > 0)) break;
        const fx = this.fxOf(e.unit);
        if (e.on) fxAttach(fx.list, id * 2 + 8); else fxDetach(fx.list, id * 2 + 8);
        break;
      }
      // o efeito 0x38 do Heal chega ao alvo (0x46c1d0): `0x38 | 0x20`; a cura de quem lançou o Drain Life (26) e as curas sem magia
      // (reviver) não têm o efeito
      case "heal":
        if (e.spell !== "24") break;
        fxAttach(this.fxOf(e.unit).list, FX_HEAL, 0x20);
        break;
      case "teleport":
        // tipo 0x36 (0x46c1d0): quadro = contador − 1, 1 fase por tique
        this.spawn("54", e.fromX + 0.5, e.fromY + 0.5, { kind: "teleport" });
        this.spawn("54", e.x + 0.5, e.y + 0.5, { kind: "teleport" });
        break;
      default:
    }
  }

  /** Os efeitos da unidade que mudam o desenho dela: a lista de efeitos do exe (+0x20 do registro, cargas com o id da magia em +0xc,
   *  sem o bit 0x80 "acabou" de +0x3d; 0x460d4b) — só leitura — e os `buffs` do motor antigo. */
  lookOf(u: Unit): { stone: boolean; invis: boolean } {
    let stone = false, invis = false;
    for (const b of u.buffs) { if (b.kind === "stone") stone = true; else if (b.kind === "invisible") invis = true; }
    const wd = this.world.exeWorld, it = new CListPtrIter();
    for (let a = it.first(u.rec.fx); a !== 0; a = it.next()) {
      const e = wd.payloadAt(a);
      if ((e.f3d & 0x80) !== 0) continue;
      const id = (e.fc << 16) >> 16;
      if (id === STONE_CURSE) stone = true; else if (id === INVISIBILITY) invis = true;
    }
    return { stone, invis };
  }

  /** A unidade invisível se desenha para o jogador local (0x4632a1: 0x41e860, bit 8 da tabela do cliente view+0x9cc+0x38 do dono; senão
   *  nem corpo, nem camada B, nem sombra). A tabela é a que o servidor manda (0x504e87, mensagem 0xb9): para o dono j, o byte da
   *  diplomacia dip[local][j] com o bit 8 somado quando dip[j][local] tem 0x10 (j divide a visão com o local; o próprio jogador tem 0x12). */
  invisSeen(u: Unit, local = this.world.humanPlayer): boolean {
    const d = this.world.exeWorld.dipTable, j = (u.rec.owner.f04 << 16) >> 16;
    return ((d[8 + local * 0x46 + j] ?? 0) & 8) !== 0 || ((d[8 + j * 0x46 + local] ?? 0) & 0x10) !== 0;
  }

  /** Aparência das unidades sob efeitos (0x4632a1). Stone Curse (+0x184 < 3): a paleta cinza — a do conjunto do jogador de índice 0x10
   *  (0x42339e modo 5 sobre a 1.ª de human.pal) ou a própria em modo 5: (r + g + b)/3 com o ganho do nível como no modo 2 (o tint da
   *  célula e o ×2 do mundo vêm por fora) = `desaturate()` (saturate(−1): 1/3 em cada canal, a média simples); o quadro parado fica na
   *  vista (`MapView.updateSprite`). Invisibility vista: o blit de 50 % (vtable+0x34: 0x454656, dst = src/2 + dst/2) = alfa × 0,5. */
  unitLook(fx: { stone: boolean; invis: boolean }, sprite: Sprite): void {
    if (fx.stone) sprite.filters = [this.stone];
    if (fx.invis) sprite.alpha *= 0.5;
  }

  /** As luzes dos efeitos do cliente (o laço da lista view+0x9ec em 0x40403b → vtable+0x40 = 0x46d0ef, `effectLight`) e das brasas
   *  (+0xa94: 0x40631e raio 1 com o valor do estado ÷ 2, `emberLight`), na ordem do exe; a célula do efeito é a do ponto dele
   *  (+0x38/+0x3c); a dos pontos do raio, a do pixel do ponto ÷ 32 [est]. */
  addLights(m: VertexLight): void {
    for (const f of this.flying.values()) if (f.type !== undefined) effectLight(m, f.type, Math.floor(f.lastX), Math.floor(f.lastY), 0);
    for (const s of this.shots) effectLight(m, s.type, Math.floor(s.x), Math.floor(s.y), s.frame);
    for (const r of this.rays) {
      const cells = r.pts.map(([x, y]) => [Math.floor(x / TILE), Math.floor(y / TILE)] as [number, number]);
      effectLight(m, Number(r.id), Math.floor(r.x / TILE), Math.floor(r.y / TILE), r.frame, cells);
    }
    const sc = this.scorch;
    if (sc) for (const [k, st] of sc.embers) { const v = emberLight(st); if (v >= 0) addLight(m, k % sc.w, Math.floor(k / sc.w), 1, v); }
  }

  update(now: number): void {
    if (!this.wj) return;
    // 0x40c0b0 (no tique do cliente, antes de andar os efeitos): as brasas envelhecem
    if (this.scorch) {
      if (this.emberTick < 0) this.emberTick = this.world.tick;
      for (; this.emberTick < this.world.tick; this.emberTick++) this.scorch.tick();
    }
    // projéteis em voo
    const alive = new Set<number>();
    for (const p of this.world.projectiles) {
      if (p.done) continue;
      const ray = RAYS[Number(p.spell?.id)];
      if (ray) {
        if (!this.rayed.has(p.id)) {
          const seen = this.raySeen.get(p.id) ?? this.world.tick;
          this.raySeen.set(p.id, seen);
          if (this.addRay(p, ray, seen)) { this.rayed.add(p.id); this.raySeen.delete(p.id); }
        }
        continue;
      }
      alive.add(p.id);
      let f = this.flying.get(p.id);
      if (!f) {
        const id = this.projId(p);
        const def = id ? this.wj.projectiles[id] : undefined;
        const atlas = id ? this.ensure(id) : undefined;
        if (def && !atlas) continue; // atlas ainda carregando: aparece no próximo quadro
        if (def && atlas) {
          const s = new Sprite(atlas.frame(0));
          s.anchor.set(0.5);
          s.tint = this.fxTint(def);
          f = { sprite: s, def, atlas, born: this.world.tick, lastX: p.x, lastY: p.y, spell: p.spell?.id, type: Number(id),
            px: p.x, py: p.y, ptx: p.x, pty: p.y };
          f.fl = this.flightOf(p, Number(id));
          const smoke = TRAIL[id!];
          if (smoke) { this.ensure(smoke); f.trail = { id: smoke, pts: [], tick: this.world.tick - 1, tx: p.x, ty: p.y, sprites: [] }; }
        } else {
          // sem sprite no jogo (onda sônica do morcego, tipos desconhecidos): desenho simples
          const g = new Graphics();
          if (p.kind === "sonic") g.circle(0, 0, 5).stroke({ color: 0x9fe0ff, width: 2, alpha: 0.8 });
          else g.circle(0, 0, 3).fill({ color: 0xffe080 });
          f = { sprite: g as unknown as Sprite, def: undefined as unknown as PrDef, atlas: undefined as unknown as GridAtlas, born: this.world.tick, lastX: p.x, lastY: p.y, g,
            px: p.x, py: p.y, ptx: p.x, pty: p.y };
        }
        this.layer.addChild(f.g ?? f.sprite);
        this.flying.set(p.id, f);
        // flecha/virote: o som do disparo já sai no "attack" da unidade; magias: no "cast" da cena (MissionAudio)
      }
      f.to = p.to; f.px = p.x; f.py = p.y; f.ptx = p.tx ?? p.x; f.pty = p.ty ?? p.y;
      this.drawFlying(f);
    }
    for (const [id, f] of this.flying) {
      if (alive.has(id)) continue;
      // L1: o efeito do cliente vive pelos passos dele, não pelo projétil do servidor (0x46c1d0 só o tira com 0 restantes): o último
      // passo, já no alvo, ainda se desenha depois do impacto
      if (f.fl && !f.fl.ended) { this.drawFlying(f); if (!f.fl.ended) continue; }
      for (const s of f.trail?.sprites ?? []) s.destroy();
      (f.g ?? f.sprite).destroy();
      this.flying.delete(id);
    }
    // efeitos de uma vez
    for (let i = this.shots.length - 1; i >= 0; i--) {
      if (!this.stepShot(this.shots[i]!)) { this.shots[i]!.sprite.destroy(); this.shots.splice(i, 1); }
    }
    if (this.rayed.size) {
      const live = new Set(this.world.projectiles.map(p => p.id));
      for (const id of this.rayed) if (!live.has(id)) this.rayed.delete(id);
    }
    if (this.raySeen.size) { const live = new Set(this.world.projectiles.map(p => p.id)); for (const id of this.raySeen.keys()) if (!live.has(id)) this.raySeen.delete(id); }
    this.updateRays();
    this.updateAreas(now);
    this.updateSteam();
    this.updateUnitFx();
  }

  /** O raio do projétil `p` (0x46707e: efeito 0x1c/0x1e parado no ponto de lançar, 13 passos); false = o atlas ainda está carregando.
   *  Lightning: o servidor manda o 0x86 no começo do lançamento e o projétil dele nasce depois da carga; o efeito do cliente nasce no mesmo
   *  tique do projétil (os dois a 8 tiques do pacote no herói mago). Prismatic Spray: o transporte do servidor nasce JÁ no começo, com o
   *  pacote 0x8a (0x40d9b2: +0xa8 = def+0x68, +0x8c = 8, alvos +0xb0, +0xac = 0x1e), e o cliente cria o efeito no estado 8 quando o
   *  contador +0x9c chega ao ShootDelay do def de quem lança (def+0x11c; 0x46617c, caso 8: vtable+0x5c = 0x46707e [est: a vaga]) — 8 no
   *  "Human Mage" (24), o def do herói com cajado (0x46a215). Medido: o raio 30 do original nos tiques 11–23; o nosso ia nos 4–16, agora 11–23. */
  private addRay(p: Projectile, id: string, tick: number): boolean {
    const atlas = this.ensure(id);
    if (!atlas) return false;
    const u = this.world.get(p.from);
    const delay = id === "30" && u ? Math.max(0, Number(this.anim[defKind(u.kind)]?.ShootDelay ?? 0) | 0) : 0;
    // Prismatic Spray: um efeito com todos os alvos (+0xb0), cada raio com a cor = a ordem do alvo % 7 (0x46d46a)
    const color = id === "30" ? this.rays.filter(r => r.id === id && r.from === p.from && r.born === tick + delay).length % 7 : 0;
    const r: RayFx = { id, atlas, born: tick + delay, placed: false, tick: tick + delay - 1, frame: 0, color, from: p.from, x: p.x * TILE, y: p.y * TILE, lift: FLY_H + this.heightAt(p.x, p.y), to: p.to, pts: [], sprites: [] };
    this.rays.push(r);
    if (tick + delay <= this.world.tick) this.placeRay(r);
    return true;
  }

  /** L1: o raio parte da mão de quem lança (0x46707e, no tique em que o efeito nasce), na altura do chão do ponto de partida (+0x6c do
   *  efeito); sem quem lança, fica o ponto do sim. */
  private placeRay(r: RayFx): void {
    r.placed = true;
    const u = this.world.get(r.from);
    if (!u) return;
    const [sx, sy] = launchPoint(u.x * 256, u.y * 256, u.dir, this.launchDef(u.kind), Number(r.id));
    r.x = sx / 8; r.y = sy / 8; r.lift = this.heightAt(sx / 256, sy / 256);
  }

  /** Um projétil em voo na tela: o voo do cliente (L1) ou a posição do sim, o quadro pela direção e o rastro. */
  private drawFlying(f: FlyFx): void {
    (f.g ?? f.sprite).visible = f.fl ? this.isCellVisible(f.fl.x / 256, f.fl.y / 256) : this.isCellVisible(f.px, f.py);   // dentro da névoa: não se desenha sobre ela
    if (f.g) {
      f.g.position.set(f.px * TILE, f.py * TILE - FLY_H - this.heightAt(f.px, f.py));
      f.lastX = f.px; f.lastY = f.py;
      return;
    }
    const t = f.to ? this.world.get(f.to) : undefined;
    const tx = t ? t.x : f.ptx, ty = t ? t.y : f.pty;
    // L1: o voo do cliente (0x46c1d0), um passo por tique desde o nascimento (o contador +0x9c já é 1 no tique em que nasce)
    let x = f.px, y = f.py, lift = FLY_H;
    if (f.fl) {
      const fl = f.fl;
      for (; fl.steps < this.world.tick - f.born + 1 && !fl.ended; fl.steps++) {
        if (t) { fl.tx = t.x * 256; fl.ty = t.y * 256; }   // a unidade-alvo ainda no mapa do cliente: o centro dela de novo
        if (!flightStep(fl, fl.tx, fl.ty)) fl.ended = true;
      }
      x = fl.x / 256; y = fl.y / 256; lift = 0;
      // com 0 passos restantes o efeito sai do cliente (o impacto, se houver, vem do servidor)
      if (fl.ended) f.sprite.visible = false;
    }
    const dx = tx - x, dy = ty - y;
    const d = Math.hypot(dx, dy) > 0.01 ? dir16(dx, dy) : dir16(x - f.lastX, y - f.lastY);
    // 0x46c1d0 (ramo padrão): contador +0x9c + 1 a cada tique, quadro +0x74 = (contador ÷ 2) % fases — 1 fase a cada 2 tiques
    const fr = this.frameOf(f.def, d, Math.floor((this.world.tick - f.born + 1) / 2));
    f.sprite.texture = f.atlas.frame(fr.i);
    f.sprite.scale.x = fr.flip ? -1 : 1;
    f.sprite.position.set(x * TILE, y * TILE - lift - this.heightAt(x, y));
    f.lastX = x; f.lastY = y;
    if (f.trail) this.drawTrail(f.trail, x, y, f.sprite.visible);
  }

  /** O def do units.reg de quem lança (o herói pelo humano da pasta do sprite, 0x46a215). */
  private launchDef(kind: string): LaunchDef | undefined {
    return this.anim[defKind(kind)] as LaunchDef | undefined;
  }

  /** L1 (0x46707e): o voo do cliente de um projétil de magia — partida na mão de quem lança, destino = o centro da unidade-alvo ou o
   *  ponto, passos pela distância do centro de quem lança ao destino. undefined = sem voo do cliente (flechas, quem lançou já saiu). */
  private flightOf(p: Projectile, type: number): FlyFx["fl"] {
    if (!FLIGHT_TYPES.has(type) || !p.spell) return undefined;
    const u = this.world.get(p.from);
    if (!u) return undefined;
    const t = p.to ? this.world.get(p.to) : undefined;
    const tx = (t ? t.x : p.tx ?? p.x) * 256, ty = (t ? t.y : p.ty ?? p.y) * 256;
    const [x, y] = launchPoint(u.x * 256, u.y * 256, u.dir, this.launchDef(u.kind), type);
    const rem = launchSteps(type, Math.sqrt((tx - u.x * 256) ** 2 + (ty - u.y * 256) ** 2));
    return { x, y, rem, steps: 0, tx, ty, ended: false };
  }

  /**
   * Os raios, um passo por tique da simulação (0x46c1d0 e vtable+0x50 = 0x46d46a): contador = tiques desde a criação + 1, quadro em vaivém
   * (rayFrame) e os pontos refeitos de novo (rayPath, com o rand do cliente) do ponto de lançar ao centro da unidade-alvo; sem o alvo, ficam
   * os do tique anterior. Cada ponto: o sprite centrado nele (0x46cb7b: x − 8, y − 8 no quadro de 16 × 16), quadro + cor × 5.
   */
  private updateRays(): void {
    const tick = this.world.tick;
    const camX = Math.floor((this.listener.x - 424) / TILE) * TILE, camY = Math.floor((this.listener.y - 384) / TILE) * TILE;
    for (let i = this.rays.length - 1; i >= 0; i--) {
      const r = this.rays[i]!;
      if (tick - r.born >= RAY_STEPS) { for (const s of r.sprites) s.destroy(); this.rays.splice(i, 1); continue; }
      if (tick < r.born) continue;                     // Prismatic Spray: o efeito ainda não nasceu (o contador do lançar não chegou ao ShootDelay)
      if (!r.placed) this.placeRay(r);
      for (let k = Math.max(r.tick + 1, tick - 63); k <= tick; k++) {
        r.frame = rayFrame(k - r.born + 1, r.frame);
        const t = r.to ? this.world.get(r.to) : undefined;
        if (!t) continue;
        // na tela (relativo ao canto da vista, como +0x54/+0x58 do exe), e de volta ao mundo
        const x0 = r.x - camX, y0 = r.y - r.lift - camY;
        const x1 = t.x * TILE - camX, y1 = t.y * TILE - this.heightAt(t.x, t.y) - camY;
        r.pts = rayPath(x0, y0, x1, y1, this.rand).map(([x, y]) => [x + camX, y + camY]);
      }
      r.tick = tick;
      const vis = this.isCellVisible(r.x / TILE, r.y / TILE) || (!!r.to && !!this.world.get(r.to) && this.isVisible(this.world.get(r.to)!));
      const tex = r.atlas.frame(r.frame + r.color * 5);
      while (r.sprites.length < r.pts.length) { const s = new Sprite(tex); s.anchor.set(0.5); s.tint = this.tint16a; this.layer.addChild(s); r.sprites.push(s); }
      r.sprites.forEach((s, j) => {
        const pt = r.pts[j];
        s.visible = vis && !!pt;
        if (!pt) return;
        s.texture = tex;
        s.position.set(pt[0], pt[1]);
      });
    }
  }

  /**
   * Áreas persistentes pelo cliente: o pacote 0x87 (0x5045a5) marca, numa máscara por célula (view+0xa08), o bit do id da magia
   * ((tipo ÷ 2) − 4; 0x41c18c), e o desenho do chão (0x406f43 → 0x40af69) põe em cada célula marcada e visível um sprite centrado em
   * (centro da célula, altura do chão): Wall of Fire (bit 3) sprite 15 quadro |relógio/2 + sx·sy| % 5 + 3 e Wall of Earth (bit 0x11)
   * sprite 43 no passe do chão, sob tudo; Poison Cloud (bit 6) sprite 21 quadro |relógio/2 + sx·sy| % fases no passe dos efeitos, antes
   * das unidades. sx, sy = o centro da célula na tela (relativos ao canto da vista); relógio +0xa88 = tiques (0x40bcd8). Darkness/Light
   * (bits 14/15) só mexem no mapa de luz (0x404a2a), sem sprite.
   */
  private updateAreas(_now: number): void {
    const live = new Set<number>();
    const w = this.world.grid.w;
    const camX = Math.floor((this.listener.x - 424) / TILE), camY = Math.floor((this.listener.y - 384) / TILE);
    for (const a of this.world.areas) {
      const spell = Number(a.spell), look = AREA_LOOK[spell];
      if (!look) continue;
      live.add(a.id);
      const def = this.wj?.projectiles[look.id], atlas = this.ensure(look.id);
      if (!def || !atlas) continue;
      const cells: [number, number][] = [];
      if (a.cells?.length) for (const c of a.cells) cells.push([c % w, Math.floor(c / w)]);
      else {
        const r = Math.max(0, Math.round(a.radius));
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r + 0.5) continue;
          cells.push([Math.floor(a.x) + dx, Math.floor(a.y) + dy]);
        }
      }
      const key = cells.map(c => c.join(",")).join(";");
      let fx = this.areas.get(a.id);
      if (fx && fx.key !== key) { for (const { s } of fx.sprites) s.destroy(); fx = undefined; }
      if (!fx) {
        fx = { sprites: [], atlas, def, key };
        // 0x41c18c (param_5 = 3): a Wall of Fire queima a célula (e põe em brasa o objeto queimável dela)
        if (spell === 3) for (const [cx, cy] of cells) this.scorch?.wallOfFire(cx, cy);
        for (const [cx, cy] of cells) {
          const s = new Sprite(atlas.frame(0));
          s.anchor.set(0.5);
          s.tint = this.fxTint(def);
          (look.ground ? this.groundLayer : this.layer).addChild(s);
          fx.sprites.push({ s, cx, cy });
        }
        this.areas.set(a.id, fx);
      }
      const t2 = Math.trunc(this.world.tick / 2);
      for (const { s, cx, cy } of fx.sprites) {
        const h = this.heightAt(cx + 0.5, cy + 0.5);
        s.visible = this.isCellVisible(cx + 0.5, cy + 0.5);
        const sx = (cx - camX) * TILE + 16, sy = (cy - camY) * TILE + 16 - h;
        const ph = Math.abs(t2 + sx * sy);
        s.texture = fx.atlas.frame(look.id === "15" ? ph % 5 + 3 : ph % fx.def.phases);
        s.position.set((cx + 0.5) * TILE, (cy + 0.5) * TILE - h);
      }
    }
    for (const [id, fx] of this.areas) {
      if (live.has(id)) continue;
      for (const { s } of fx.sprites) s.destroy();
      this.areas.delete(id);
    }
  }

  /**
   * O vapor da água em brasa e a chama dos objetos em brasa (0x406f43 ~3978, com a opção de luz DAT_005f17f0, ligada no .data do exe): sprite 8 ("steam") no quadro
   * estado >> 1, centrado no centro da célula menos a altura do chão, enquanto o estado < 0x12.
   */
  private updateSteam(): void {
    // o vapor sai no passe das unidades e objetos, célula a célula: depois das unidades da célula e antes do objeto dela (~3978)
    const atlas = this.scorch && this.objLayer ? this.ensure("8") : undefined;
    const live = new Set<number>();
    if (this.scorch && this.objLayer && atlas) for (const { x, y, frame } of this.scorch.steam()) {
      const k = y * this.scorch.w + x;
      live.add(k);
      let s = this.steamFx.get(k);
      if (!s) { s = new Sprite(atlas.frame(0)); s.anchor.set(0.5); s.tint = this.tint16a; s.zIndex = (y + 1) * TILE - 7; this.objLayer.addChild(s); this.steamFx.set(k, s); }
      s.texture = atlas.frame(frame);
      s.position.set((x + 0.5) * TILE, (y + 0.5) * TILE - this.heightAt(x + 0.5, y + 0.5));
      s.visible = this.isCellVisible(x + 0.5, y + 0.5);
    }
    for (const [k, s] of this.steamFx) if (!live.has(k)) { s.destroy(); this.steamFx.delete(k); }
    // 0x406f43 ~4195: o objeto da célula em brasa ganha, depois dele, o sprite 15 no quadro estado / 2, centrado no centro da célula − altura
    const fire = this.scorch && this.objLayer ? this.ensure("15") : undefined;
    const lit = new Set<number>();
    if (this.scorch && this.objLayer && fire) for (const { x, y, frame } of this.scorch.flames()) {
      const k = y * this.scorch.w + x;
      lit.add(k);
      let s = this.flameFx.get(k);
      if (!s) { s = new Sprite(fire.frame(0)); s.anchor.set(0.5); s.tint = this.tint16a; s.zIndex = (y + 1) * TILE - 5; this.objLayer.addChild(s); this.flameFx.set(k, s); }
      s.texture = fire.frame(frame);
      s.position.set((x + 0.5) * TILE, (y + 0.5) * TILE - this.heightAt(x + 0.5, y + 0.5));
      s.visible = this.isCellVisible(x + 0.5, y + 0.5);
    }
    for (const [k, s] of this.flameFx) if (!lit.has(k)) { s.destroy(); this.flameFx.delete(k); }
  }

  /**
   * Rastro (0x46c1d0 tipos 10 e 12: a cada tique, antes de andar, a posição entra no fim da lista +0x144 e, com mais de 5, a primeira sai;
   * 0x46cb7b desenha cada ponto i com o quadro i do smoke, depois do projétil, na altura de agora do projétil).
   */
  private drawTrail(tr: NonNullable<FlyFx["trail"]>, x: number, y: number, visible: boolean): void {
    const tick = this.world.tick;
    if (tick > tr.tick) {
      // a posição do começo do tique = onde o projétil estava no tique anterior
      for (let k = tr.tick; k < tick; k++) { if (tr.pts.length > 5) tr.pts.shift(); tr.pts.push([tr.tx, tr.ty]); }
      tr.tick = tick; tr.tx = x; tr.ty = y;
    }
    const atlas = this.ensure(tr.id);
    if (!atlas) return;
    for (let i = 0; i < tr.pts.length; i++) {
      let s = tr.sprites[i];
      if (!s) { s = new Sprite(); s.anchor.set(0.5); s.tint = this.tint16a; this.layer.addChild(s); tr.sprites[i] = s; }
      const [px, py] = tr.pts[i]!;
      s.texture = atlas.frame(i);
      s.position.set(px * TILE, py * TILE - FLY_H - this.heightAt(x, y));
      s.visible = visible;
    }
  }

  private fxOf(id: number): UnitFx {
    let fx = this.unitFx.get(id);
    if (!fx) { fx = { list: [], parts: [] }; this.unitFx.set(id, fx); }
    return fx;
  }

  /** O efeito do Drain Life (0x3c) que chega ao alvo (0x46c1d0): `0x3c | 0x20` na lista do alvo. */
  drainHit(target: number): void { fxAttach(this.fxOf(target).list, FX_DRAIN, 0x20); }

  /**
   * Partículas presas às unidades (proteções, Poison, Bless, Curse, Heal, Drain Life, Shield; mission/unitfx.ts): um passo de 0x4676de por
   * tique da simulação e o desenho no contêiner da unidade, atrás (z > 0) ou na frente (z ≤ 0) do corpo — some com a unidade (névoa).
   */
  private updateUnitFx(): void {
    const tick = this.world.tick;
    if (this.fxTick < 0) { this.fxTick = tick - 1; this.seedUnitFx(); }
    const steps = Math.min(64, tick - this.fxTick);
    this.fxTick = tick;
    for (const [id, fx] of this.unitFx) {
      const u = this.world.get(id);
      if (!u || !u.alive) { this.dropUnitFx(id, fx); continue; }
      for (let k = 0; k < steps; k++) fx.parts = unitFxTick(fx.list, fx.parts, u.stats.size ?? 1, this.rand);
      if (!fx.list.length && !fx.parts.length) { this.dropUnitFx(id, fx); continue; }
      this.drawUnitFx(id, fx);
    }
  }

  /** A cena começa (missão nova ou carregada de um save): os efeitos com duração já ativos entram na lista +0x130 das unidades. No
   *  original o servidor manda o 0x88 de cada efeito da lista +0x20 (id +0xc ≠ 0) na primeira vez que manda a unidade a um jogador
   *  (Server_Event 0x502019: unidade+0x18 & jogador+0x30 = 0, depois 0x50d947 marca o bit) — no save carregado, todas. Conferido na captura
   *  do original (refs/spellvis/l3_orig_night, o m10_mage recarregado pelo F3): o Shield da abertura no herói e na unidade 24608 com o
   *  contador 0xffff − 160 no tique 160 depois da carga, isto é, posto na carga. Unidades vistas só depois: o contador conta da carga e não
   *  do 1.º avistamento [est]. */
  private seedUnitFx(): void {
    const wd = this.world.exeWorld, it = new CListPtrIter();
    for (const u of this.world.units) {
      if (!u.alive) continue;
      for (let a = it.first(u.rec.fx); a !== 0; a = it.next()) {
        const e = wd.payloadAt(a);
        if ((e.f3d & 0x80) !== 0) continue;
        const id = (e.fc << 16) >> 16;
        if (id === 0) continue;
        const fx = this.fxOf(u.id);
        if (!fx.list.some(x => x.type === id * 2 + 8)) fx.list.push({ type: id * 2 + 8, cnt: 0xffff });
      }
    }
  }

  private dropUnitFx(id: number, fx: UnitFx): void {
    fx.back?.destroy({ children: true }); fx.front?.destroy({ children: true });
    this.unitFx.delete(id);
  }

  private drawUnitFx(id: number, fx: UnitFx): void {
    const v = this.unitRoot(id);
    if (!v) return;
    if (!fx.back || fx.back.destroyed || fx.back.parent !== v.root) {
      fx.back = new Container(); fx.front = new Container();
      v.root.addChildAt(fx.back, 0);
      v.root.addChild(fx.front);
    } else if (v.root.getChildIndex(fx.front!) < v.root.getChildIndex(v.sprite)) v.root.addChild(fx.front!);
    let nb = 0, nf = 0;
    for (const p of fx.parts) {
      const key = String(p.sprite), def = this.wj?.projectiles[key], atlas = this.ensure(key);
      if (!def || !atlas) continue;
      const c = p.z > 0 ? fx.back : fx.front!;
      const i = p.z > 0 ? nb++ : nf++;
      let s = c.children[i] as Sprite | undefined;
      if (!s) { s = new Sprite(); s.anchor.set(0.5); s.tint = this.fxTint(def); c.addChild(s); }
      s.texture = atlas.frame(Math.min(p.frame, def.count - 1));
      s.position.set(p.x, p.y - p.z);
      s.visible = true;
    }
    for (let i = nb; i < fx.back.children.length; i++) fx.back.children[i]!.visible = false;
    for (let i = nf; i < fx.front!.children.length; i++) fx.front!.children[i]!.visible = false;
  }
}
