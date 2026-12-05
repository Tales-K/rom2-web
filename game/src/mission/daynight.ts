/**
 * Relógio do dia da missão (opção "Day/Night changes" = Settings.dayNight; DAT_00622770 no exe). Sem PixiJS (testável).
 * Exe: o servidor manda o seu relógio de 16/s [[0x6044c4]+4] ao cliente no pacote 100 (0x504bfa/0x504ccc → app+0x408 em 0x40d9b2), e a
 * hora é sempre 6:00 + 1 minuto do jogo por segundo desse relógio: minutos = (relógio >> 4) + 0x168 (0x41d3b9 para a luz, 0x41b311 para
 * o ambiente sonoro). O relógio começa perto de 0 na missão nova (m31_join, startTime 720 no .alm: t16 = 1 no tique 0) e vem do save
 * na carga; o "Starting Time" do .alm (info.startTime) não entra. A luz pela hora: o terreno pelos parâmetros de 0x474d98
 * (`lightParamsAt` em relief.ts) e os sprites pela sombra por célula 0x404a2a (lightmap.ts, view.ts `updateShade`).
 */

/** minutos do jogo por segundo do relógio do servidor (0x41d3b9: relógio de 16/s >> 4) */
export const GAME_MINUTES_PER_SEC = 1;
/** a hora do relógio 0: 6:00 (0x168) */
export const CLOCK_ZERO_MINUTES = 0x168;

/** Hora do jogo (minutos 0..1439) com o relógio de 16/s do servidor `clock16` (`World.absClock16`), mais `shift` minutos (só arnês). */
export function gameMinutes(clock16: number, shift = 0): number {
  const m = (Math.floor(clock16 / 16) * GAME_MINUTES_PER_SEC + CLOCK_ZERO_MINUTES + shift) % 1440;
  return (m + 1440) % 1440;
}
