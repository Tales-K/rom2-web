/**
 * Tabela de vozes simultâneas do motor de som do exe (DirectSound; sem DOM, testável: src/mission/audio_test.ts).
 *
 * allods2.exe 0x45ade7 cria a tabela com 16 slots (chamada em 0x4823e2 com `iVar4 = 0x10`; medido: 16 em [0x61f670]). O pedido de som
 * 0x45aa2f(vol, pan, laço, prio, freq) pega um slot por 0x45ab9c:
 *   1. o 1º slot (por índice) sem voz, ou cuja voz já terminou;
 *   2. senão, a voz de MENOR prioridade, desde que a prioridade dela seja ESTRITAMENTE menor que a do pedido (varredura por índice com `<`:
 *      empate de mínimo fica com o 1º índice): essa voz é parada (0x41f610) e o slot é reaproveitado;
 *   3. se nenhuma é menor, o pedido é DESCARTADO (nada toca).
 * Prioridades do exe (byte 0..255): sons posicionais = (10000 − |vol|)/100 (0..100); ajudante de interface 0x438570 = 0x80;
 * cliques/livro/mensagens diretos e laços de rio/fogo/ambiente = 0xdc (220); mensagem de missão 0x64.
 */
export const VOICE_SLOTS = 16;
export const PRIO_UI = 0x80;
export const PRIO_HIGH = 0xdc;

export class VoiceSlots<T> {
  private readonly slots: Array<{ prio: number; owner: T } | null>;
  constructor(readonly size = VOICE_SLOTS) { this.slots = new Array(size).fill(null); }

  /**
   * Reserva um slot para uma voz de prioridade `prio`. Devolve o índice, ou −1 se o pedido é descartado. `cut` é chamado com o dono da
   * voz parada à força (o chamador deve pará-la; ela NÃO precisa chamar `release` de volta).
   */
  acquire(prio: number, owner: T, cut: (o: T) => void): number {
    const p = Math.max(0, Math.min(255, Math.trunc(prio)));
    let free = this.slots.indexOf(null);
    if (free < 0) {
      let best = -1, bp = p;
      for (let i = 0; i < this.slots.length; i++) {
        const s = this.slots[i]!;
        if (s.prio < bp) { bp = s.prio; best = i; }
      }
      if (best < 0) return -1;
      cut(this.slots[best]!.owner);
      free = best;
    }
    this.slots[free] = { prio: p, owner };
    return free;
  }

  /** Libera o slot `i` se ainda pertence a `owner` (a voz terminou). */
  release(i: number, owner: T): void { const s = this.slots[i]; if (s && s.owner === owner) this.slots[i] = null; }

  get used(): number { return this.slots.reduce((n, s) => n + (s ? 1 : 0), 0); }
  /** prioridades em uso, por slot (null = livre) — para testes/depuração */
  snapshot(): Array<number | null> { return this.slots.map(s => (s ? s.prio : null)); }
}
