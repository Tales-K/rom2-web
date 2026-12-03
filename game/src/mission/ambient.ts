/**
 * Ambiente sonoro da missão (allods2.exe 0x41b311, chamado todo quadro pela janela da missão; FILA A; medido no original rodando com o anel
 * de som da cópia a2_audio: rio −1339/1223, ambiente pan 394/190/70, intervalos de 5 a 9,7 s).
 *
 * Regra (só roda quando a vista mudou de célula OU o cronômetro de ambiente venceu; o cronômetro só é rearmado quando um ambiente toca):
 *   - área varrida = 3×3 vistas: x de max(8, vx − w) a min(mapW − 8, vx + 2w), y idem (w=27, h=24 células); centro = (vx + ⌊w/2⌋, vy + ⌊h/2⌋);
 *   - RIO: célula cuja classe de tile `(tile & 0x1fff) >> 6` está em 8..11 → laço `sfx 50` (ambient\river), volume = maior peso entre as células (−10000..0),
 *     pan = média dos pans ponderados (`ambientWeight`, core/sounds.ts); some quando não há célula; prio 0xdc; soma o volume de efeitos;
 *   - FOGO: célula com o bit 8 do mapa de efeitos (Wall of Fire) → laço `sfx 90` (magic\firewall), mesma conta;
 *   - AMBIENTE (cronômetro vencido): conta objetos do cenário por categoria (object-sound.json: 1 = árvore viva 600.., 2 = arbusto 620.., 3 = árvore morta 640..);
 *     havendo algum, sorteia a categoria pela contagem, soma 10 à noite (hora < 4 ou > 19, `((tique/16 + 360)/60) % 24`), sorteia 0..10 (repete até o arquivo
 *     existir) e toca `sfx (base + n)` UMA vez, sem atenuação (só o volume de efeitos), pan = média ponderada, prio 0xdc; rearma em 5 s + rand/7 ms.
 */
import type { AudioManager, LoopVoice } from "../core/audio";
import { PRIO_HIGH } from "../core/voiceslots";
import { VIEW_CELLS_H, VIEW_CELLS_W, ambientWeight } from "../core/sounds";

/** o que o ambiente precisa do mapa (MapJson de mission/setup.ts) */
export interface AmbientMap { w: number; h: number; tiles: number[]; objs: [number, number, number][] }
export interface AmbientView { x: number; y: number; w: number; h: number }

export interface AmbientScan {
  riverCells: number; riverVol: number; riverPan: number;
  fireCells: number; fireVol: number; firePan: number;
  /** objetos por categoria 1/2/3 (só se `withObjects`) e pan médio ponderado deles */
  objects: [number, number, number]; objectPan: number;
}

const tdiv = (a: number, b: number): number => Math.trunc(a / b);

/**
 * Varre a área e devolve rio/fogo/objetos. `layer` = id do objeto + 1 por célula (0 = vazio; byte do exe); `cat` = categoria por id de objeto;
 * `fire` = índices de célula com fogo (Wall of Fire).
 */
export function scanAmbient(map: AmbientMap, layer: Uint8Array, cat: Record<string, number>, v: AmbientView, fire: ReadonlySet<number>, withObjects: boolean): AmbientScan {
  const x0 = Math.max(8, v.x - v.w), x1 = Math.min(map.w - 8, v.x + 2 * v.w);
  const y0 = Math.max(8, v.y - v.h), y1 = Math.min(map.h - 8, v.y + 2 * v.h);
  const cx = v.x + (v.w >> 1), cy = v.y + (v.h >> 1);
  const r: AmbientScan = { riverCells: 0, riverVol: -10000, riverPan: 0, fireCells: 0, fireVol: -10000, firePan: 0, objects: [0, 0, 0], objectPan: 0 };
  let riverPan = 0, firePan = 0, objPan = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * map.w + x;
      const isRiver = (((map.tiles[i] ?? 0) & 0x1fff) >> 6) >= 8 && (((map.tiles[i] ?? 0) & 0x1fff) >> 6) < 12;
      const isFire = fire.size > 0 && fire.has(i);
      const o = withObjects ? layer[i] ?? 0 : 0;
      const c = o ? cat[String(o - 1)] ?? 0 : 0;
      if (!isRiver && !isFire && !c) continue;
      const pan = Math.max(-2000, Math.min(2000, tdiv((x - cx) * 2000, v.w)));
      const w = ambientWeight(x - cx, y - cy);
      if (isRiver) { r.riverVol = Math.max(r.riverVol, w - 10000); riverPan += tdiv(pan * w, 10000); r.riverCells++; }
      if (isFire) { r.fireVol = Math.max(r.fireVol, w - 10000); firePan += tdiv(pan * w, 10000); r.fireCells++; }
      if (c) { r.objects[c - 1]!++; objPan += tdiv(pan * w, 10000); }
    }
  }
  if (r.riverCells) r.riverPan = tdiv(riverPan, r.riverCells);
  if (r.fireCells) r.firePan = tdiv(firePan, r.fireCells);
  const n = r.objects[0] + r.objects[1] + r.objects[2];
  if (n) r.objectPan = tdiv(objPan, n);
  return r;
}

/** Camada de objetos (id + 1 por célula) a partir da lista [x, y, id] do mapa (como a camada de bytes do exe). */
export function objectLayer(map: AmbientMap): Uint8Array {
  const l = new Uint8Array(map.w * map.h);
  for (const [x, y, id] of map.objs) if (x >= 0 && y >= 0 && x < map.w && y < map.h) l[y * map.w + x] = (id + 1) & 0xff;
  return l;
}

/** Hora do ambiente: `((tique/16 + 360) / 60) % 24` com o relógio do servidor (16 tiques/s). */
export function ambientHour(serverSeconds: number): number { return Math.floor((Math.floor(serverSeconds) + 360) / 60) % 24; }

/** Id do sfx.reg do ambiente: base por categoria (600 / 620 / 640) + 10 à noite + sorteio 0..10 (o chamador repete se o arquivo não existir). */
export function ambientBase(category: 1 | 2 | 3, hour: number): number {
  return 600 + 20 * (category - 1) + (hour < 4 || hour > 19 ? 10 : 0);
}

/** ids que existem no sfx.reg (600..658 com buracos: 636..639, 648..649, 659+) — o exe repete o sorteio até achar um existente */
export function ambientExists(id: number): boolean {
  if (id < 600 || id > 658) return false;
  if (id >= 636 && id <= 639) return false;
  if (id >= 648 && id <= 649) return false;
  return true;
}

export interface AmbienceDeps {
  audio: Pick<AudioManager, "playLoop" | "playSfx">;
  rand: () => number;                      // uniforme [0,1)
  now: () => number;                       // ms
  hasSound?: (id: number) => boolean;
}

export class MissionAmbience {
  private lastX = -1; private lastY = -1;
  private timer = 0;
  private river?: LoopVoice; private fire?: LoopVoice;
  private readonly layer: Uint8Array;
  /** log do último passo (testes/depuração) */
  last?: AmbientScan;

  constructor(private readonly map: AmbientMap, private readonly cat: Record<string, number>, private readonly d: AmbienceDeps) { this.layer = objectLayer(map); }

  /** Chamada todo quadro com a vista (células), o conjunto de células em fogo e a hora do ambiente. */
  update(v: AmbientView, fire: ReadonlySet<number>, hour: number): void {
    const changed = v.x !== this.lastX || v.y !== this.lastY;
    const expired = this.timer < this.d.now();
    if (!changed && !expired) return;
    if (changed) { this.lastX = v.x; this.lastY = v.y; }
    const s = scanAmbient(this.map, this.layer, this.cat, v, fire, expired);
    this.last = s;
    this.loop("river", s.riverCells, s.riverVol, s.riverPan, 50);
    this.loop("fire", s.fireCells, s.fireVol, s.firePan, 90);
    const total = s.objects[0] + s.objects[1] + s.objects[2];
    if (expired && total > 0) {
      const idx = Math.floor(this.d.rand() * total);                 // Rand_Inclusive(total − 1)
      const category = (idx < s.objects[0] ? 1 : idx < s.objects[0] + s.objects[1] ? 2 : 3) as 1 | 2 | 3;
      const base = ambientBase(category, hour);
      let id = base, guard = 0;
      do { id = base + Math.floor(this.d.rand() * 11); } while (!(this.d.hasSound ?? ambientExists)(id) && ++guard < 200);   // Rand_Inclusive(10)
      this.d.audio.playSfx(id, 1, { pan: s.objectPan, prio: PRIO_HIGH, tag: "ambient" });
      this.timer = this.d.now() + 5000 + Math.floor(this.d.rand() * 32768 / 7);
    }
  }

  private loop(which: "river" | "fire", cells: number, vol: number, pan: number, id: number): void {
    const cur = this[which];
    const gain = Math.pow(10, vol / 2000);
    if (!cur || !cur.alive) {
      if (cells > 0) this[which] = this.d.audio.playLoop(id, gain, { pan, prio: PRIO_HIGH, tag: which });
    } else if (cells === 0) { cur.stop(); this[which] = undefined; } else { cur.setVolume(gain); cur.setPan(pan); }
  }

  /** Cala os laços (saída da missão). */
  stop(): void { this.river?.stop(); this.fire?.stop(); this.river = this.fire = undefined; }
}

export { VIEW_CELLS_H, VIEW_CELLS_W };
