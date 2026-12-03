/**
 * Telemetria do nosso motor no MESMO formato do traço do original (tools/refcap/trace/orig_trace.py; notes/telemetry.md):
 * uma linha JSON por amostra `{src, tick, sec, rng, units:[{id, kind, type, player, x, y, fx, fy, hp, hpmax, mana, manamax, task, mode,
 * target, state}]}`. `task` é o tipo da ordem (string) e `state` o estado da animação; no original são os códigos numéricos do
 * servidor (+0x50, +0x54) — o comparador (tools/refcap/trace/compare.py) só compara posição, vida, mana, alvo e vivo/morto.
 */
import type { World } from "./world";
import { TICKS_PER_SEC } from "./types";

export interface TraceUnit {
  id: number; kind: string; type: number; player: number; x: number; y: number; fx: number; fy: number;
  hp: number; hpmax: number; mana: number; manamax: number; task: string; mode: string; target: number; state: string;
}
export interface TraceFrame { src: "ours"; tick: number; sec: number; rng: number; units: TraceUnit[]; }

export function traceFrame(w: World): TraceFrame {
  const units: TraceUnit[] = [];
  for (const u of w.units) {
    if (!u.alive && u.state !== "dying") continue;
    if (u.phased) continue;
    const tgt = u.order.type === "attack" ? u.order.target : u.order.type === "cast" ? u.order.target ?? 0 : 0;
    units.push({
      id: u.id, kind: u.isHero ? "hero" : u.typeId > 0 && u.typeId < 0x40 ? "human" : "monster", type: u.typeId, player: u.player,
      x: u.cx, y: u.cy, fx: Math.round(u.x * 256) / 256, fy: Math.round(u.y * 256) / 256,
      hp: u.hp, hpmax: u.maxHp, mana: u.mana, manamax: u.maxMana, task: u.order.type, mode: u.ai?.type ?? "", target: tgt, state: u.state,
    });
  }
  return { src: "ours", tick: w.tick, sec: w.tick / TICKS_PER_SEC, rng: w.rng.state, units };
}

/** Grava um quadro a cada `every` tiques (padrão: todo tique, 16 Hz) chamando `sink` com a linha JSON. */
export class TraceRecorder {
  constructor(private w: World, private sink: (line: string) => void, private every = 1) {}
  sample(): void { if (this.w.tick % this.every === 0) this.sink(JSON.stringify(traceFrame(this.w))); }
}
