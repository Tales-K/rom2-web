import { TICKS_PER_SEC } from "../sim/types";

/**
 * Velocidade do jogo: 9 níveis (0..8, normal = 4), como o original. allods2.exe 0x48bfaa: nível → Hz nominal 8, 10, 12, 14, 16, 20, 24, 28, 32;
 * o intervalo entre tiques do servidor é INTEIRO em ms = 1000 / Hz (125, 100, 83, 71, 62, 50, 41, 35, 31 ms: this+0x418), e o laço solo
 * (Game_SoloLoop 0x488aa1) roda Server_Tick quando timeGetTime ≥ base + intervalo × (n+1), n = 0..15. Medido no original em tempo real
 * (m10, 60 s, tique do servidor lido da memória [[0x6044c4]+4]): nível 4 = 16,128 tiques/s (= 1000/62); nível 6 = 24,32; nível 8 = 32,19;
 * nível 2 = 12,06; nível 0 = 8,00. O padrão é o nível 4 (construtor do cliente: this+0x41c = 4; o registro GameSpeed, o save "GameOptions/Speed"
 * e o server.cfg GameSpeed fora de 0..8 caem em 4).
 * A nossa simulação roda a TICKS_PER_SEC = 16/s por tique "1×"; `Settings.gameSpeed` guarda o multiplicador = (1000/intervalo)/16:
 * nível 4 = 1,0081 (16,13 tiques/s reais), como o original.
 */
export const SPEED_TICKS = [8, 10, 12, 14, 16, 20, 24, 28, 32] as const;
/** intervalo inteiro entre tiques do servidor por nível (ms), como 0x48bfaa */
export const SPEED_INTERVAL_MS: readonly number[] = SPEED_TICKS.map(t => Math.floor(1000 / t));
/** tiques do servidor por segundo REAIS por nível (1000 / intervalo) */
export const SPEED_TPS: readonly number[] = SPEED_INTERVAL_MS.map(ms => 1000 / ms);
export const SPEED_NORMAL = 4;
export const SPEED_LEVELS = SPEED_TICKS.length;
/** multiplicador da nossa simulação por nível (nível 4 = 1,0081 = 16,13 tiques/s) */
export const SPEED_FACTORS: readonly number[] = SPEED_TPS.map(t => Math.round((t / TICKS_PER_SEC) * 10000) / 10000);

export function speedFactor(level: number): number { return SPEED_FACTORS[Math.max(0, Math.min(SPEED_LEVELS - 1, Math.round(level)))]!; }

/** Tabela antiga (rework com sim a 20/s: fator = 1,5 × Hz/16, normal = 1,5). Valores gravados com ela são convertidos para o nível equivalente. */
const LEGACY_FACTORS: readonly number[] = SPEED_TICKS.map(t => Math.round((1.5 * t / 16) * 10000) / 10000);
/** Fator gravado (settings, save, snapshot) → fator atual: valores exatos da tabela antiga (1,5 etc.) viram o nível de mesmo índice. */
export function migrateSpeedFactor(f: number): number {
  const i = LEGACY_FACTORS.findIndex(x => Math.abs(x - f) < 5e-4);
  return i >= 0 && SPEED_FACTORS.every(x => Math.abs(x - f) > 5e-4) ? SPEED_FACTORS[i]! : f;
}

/** nível mais próximo de um multiplicador (aceita valores antigos de saves, p.ex. 1.25) */
export function speedLevel(factor: number): number {
  let best = SPEED_NORMAL, d = Infinity;
  SPEED_FACTORS.forEach((f, i) => { const x = Math.abs(f - factor); if (x < d - 1e-9) { d = x; best = i; } });
  return best;
}

/** Keypad+ / Keypad-: devolve o novo nível e se mudou (nos limites 0 e 8 não muda: o original mostra o texto do nível atual por 5 s). */
export function stepSpeed(factor: number, dir: 1 | -1): { level: number; factor: number; changed: boolean } {
  const cur = speedLevel(factor), level = Math.max(0, Math.min(SPEED_LEVELS - 1, cur + dir));
  return { level, factor: speedFactor(level), changed: level !== cur };
}

/** índice da mensagem em main.txt ("Game Speed is Normal" etc.) */
export const SPEED_MSG_BASE = 0x6c;
export const SPEED_TEXT = ["Game Speed is slower than syrup!", "Game Speed is Very Slow", "Game Speed is Slow", "Game Speed is Below Normal", "Game Speed is Normal",
  "Game Speed is Above Normal", "Game Speed is Fast", "Game Speed is Very Fast", "Game Speed is so fast, it hurts! "] as const;
