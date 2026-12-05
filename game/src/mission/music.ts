/**
 * Música da missão pelas regiões do mapa (seção de música do .alm: centro, raio e até 4 temas; tema N = music\BNN.wav da lista
 * B00..B16 de 0x4924cd). Regra do exe 0x4754e9, chamada a cada 16 tiques da vista (0x40bcd8) com a posição da unidade do herói
 * (+0x3f6c, em 1/256 de célula): a região mais próxima cujo centro fica a menos de raio células, entre as que têm algum tema; uma região
 * em (0, 0) vale como padrão (distância 1e10) quando nenhuma contém o herói. Da região sai um tema sorteado entre os 4 (Rand 0..3 até
 * achar um ≠ −1) → DAT_005f1a08, que é a PRÓXIMA faixa (0x45922c, fim da faixa: essa, ou a seguinte da lista se não houver). Sem PixiJS.
 */
export interface MusicNode { x: number; y: number; radius: number; themes: number[] }

/** Tema sorteado da região do ponto (x, y em células), ou undefined sem região. `rand` em [0, 1). */
export function pickMusicTrack(nodes: readonly MusicNode[] | undefined, x: number, y: number, rand: () => number): number | undefined {
  if (!nodes?.length) return undefined;
  let best = -1, bestD = 1e20;
  nodes.forEach((n, i) => {
    if (n.x === 0 && n.y === 0) { if (1e10 < bestD) { best = i; bestD = 1e10; } return; }
    if (!n.themes.some(t => t >= 0)) return;
    const d = Math.hypot(x - n.x, y - n.y);
    if (d < n.radius && d < bestD) { best = i; bestD = d; }
  });
  if (best < 0) return undefined;
  // os 4 campos do exe; os ausentes no nosso JSON valem −1 (o laço do exe só para num tema válido)
  const slots = [0, 1, 2, 3].map(k => nodes[best]!.themes[k] ?? -1);
  if (!slots.some(t => t >= 0)) return undefined;
  for (;;) { const t = slots[Math.floor(rand() * 4)]!; if (t >= 0) return t; }
}
