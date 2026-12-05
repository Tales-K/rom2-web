/**
 * Relógio do dia da missão (opção "Day/Night changes" = Settings.dayNight). Sem PixiJS (testável).
 * Dados: bloco 0 do .alm (`maps/<n>.json` info.startTime em minutos desde 0h — 360 = 6:00 na missão 10). A velocidade do relógio
 * não foi decifrada (docs/GAPS.md): 1 minuto do jogo por segundo de simulação [est]. A luz pela hora é a do exe: o terreno pelos
 * parâmetros de 0x474d98 (`lightParamsAt` em relief.ts) e os sprites pela sombra por célula 0x404a2a (lightmap.ts, view.ts
 * `updateShade`); saiu a camada de multiplicar da noite [est antigo].
 */

/** minutos do jogo por segundo de simulação */
export const GAME_MINUTES_PER_SEC = 1;

/** Hora do jogo (minutos 0..1439) depois de `simSeconds` a partir de `startTime`. */
export function gameMinutes(startTime: number, simSeconds: number): number {
  return (((startTime + simSeconds * GAME_MINUTES_PER_SEC) % 1440) + 1440) % 1440;
}
