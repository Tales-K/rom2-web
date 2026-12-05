/**
 * O desfecho da missão do servidor (F5): 0x4f8922 percorre os jogadores e 0x4f856a decide o estado +0x40 de cada um. Server_Tick
 * 0x4f08c0 chama (0x4f8967 → 0x4f8922) depois de Server_ClockTick, no tique em que o relógio de 16/s ficou ≡ 0xf (1×/s; oráculo m30:
 * "Complete" posto no relógio 7 vira +0x40 = 1 no 15, e o +0xbe14 = 7 posto no 31 vira +0x40 = 7 no 47, POR CIMA do Complete).
 *
 * Por jogador com +0x41 ≠ 0 e +0x2c = 0 (humano) e +0x40 < 2:
 *   - sem herói (+0x38 = 0) ou o herói com +0x13c ≠ 0 (caído ou morto) → +0x40 = 2 (mensagem 0xb4 com 2; e outra com 0 se +0x42 e
 *     [0x6044c4]+0x74 = 0);
 *   - senão, com o +0xbe14 do mundo < 1: +0xbe0c ≠ 0 e +0x40 ≠ 1 → +0x40 = 1 ("Logic: Mission Complete", mensagem 0xb5);
 *   - senão (+0xbe14 ≥ 1) → +0x40 = o byte do +0xbe14 ("Logic: Mission Failed", mensagem 0xb4 com a causa) — a falha vence o Complete.
 * Com +0x40 ≥ 2 e o jogo em rede ([0x6044c4]+0x74 ≠ 0) o herói renasce: não portado (jogo de um jogador).
 * A morte consumada (Unit_Die 0x510a70) também escreve o +0x40 na hora: os modelos 0x21..0x3f do lado humano (herói, Igles, Dina) dão
 * +0x14c − 0x13 = 2, 3, 4 (exe/death.ts).
 */
import type { PlayerRec, WorldRec } from "./types";

export interface OutcomeHooks {
  /** as mensagens 0xb4 (falha, com a causa) e 0xb5 (Complete) ao cliente do jogador (0x505347): o estado novo do +0x40 */
  outcome?(p: PlayerRec, state: number): void;
}

/** 0x4f856a (thiscall; servidor, jogador): o ramo de um jogador. */
export function missionOutcomePlayer(wd: WorldRec, p: PlayerRec, h: OutcomeHooks = {}): void {
  if ((p.f41 & 0xff) === 0 || (p.f2c | 0) !== 0) return;
  if ((p.f40 & 0xff) >= 2) return;   // o renascer do jogo em rede: não portado
  const hero = (p.f38 >>> 0) !== 0 ? wd.map.unitAt(p.f38 >>> 0) : undefined;
  if ((p.f38 >>> 0) === 0 || (hero !== undefined && (hero.f13c & 0xff) !== 0)) {
    p.f40 = 2;
    h.outcome?.(p, 2);
  } else if ((wd.fbe14 | 0) < 1) {
    if ((wd.fbe0c | 0) !== 0 && (p.f40 & 0xff) !== 1) {
      p.f40 = 1;   // Server_Log "Logic: Mission Complete"
      h.outcome?.(p, 1);
    }
  } else {
    p.f40 = wd.fbe14 & 0xff;   // Server_Log "Logic: Mission Failed"
    h.outcome?.(p, p.f40);
  }
}

/** 0x4f8922 (fastcall; servidor): 0x4f856a em cada jogador da lista [0x68d2c4]. */
export function missionOutcome(wd: WorldRec, h: OutcomeHooks = {}): void {
  for (const a of wd.players.values()) {
    const p = wd.playersByAddr.get(a >>> 0);
    if (p) missionOutcomePlayer(wd, p, h);
  }
}
