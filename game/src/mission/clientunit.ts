/**
 * A unidade do lado do CLIENTE do original para o desenho (F3.2): o estado que os pacotes do servidor põem e que 0x46617c anda 1 vez
 * por tique, sem PixiJS (a vista lê `cur`, `c74` e `c70`; testes headless em src/sim/test).
 *
 * Campos com o nome do exe (a unidade do cliente, vtable 0x5cd410):
 *   +0x8c estado do pacote, +0x78 o estado desenhado (= +0x8c enquanto +0xa8 > 0; 0 depois), +0xa8 tiques restantes, +0x9c contador,
 *   +0x74 o índice na tabela do estado, +0x70 a direção (16 avos a partir do norte), +0x8d a direção do pacote, +0xc4 a direção fina do
 *   giro, +0x90/+0x94 o deslocamento que falta do passo (1/256 de célula), +8/+0xc a posição do desenho (1/256 de célula: 0x46617c soma
 *   o dx/dy de cada tique, 0x4632a1 desenha nela).
 * Pacotes (0x412xxx no laço do cliente):
 *   'k' 0x6b passo e 'm' 0x6d giro passam por cima de tudo (só registram "Overriding ..."): +0xa8 = tiques, +0x8c = 1/5, +0x8d = direção;
 *   o passo põe +0x90/+0x94 = os vetores 0x5f81c0/0x5f8200 da direção << 8; o giro +0xc4 = +0x70 << 4 e +0x9c = 0.
 *   0x71 golpe corpo a corpo, 0x72 à distância, 0x86/0x8a magia: só com +0xa8 = 0 e def+0x1c ≠ 0: +0xa8 = def+0x68, +0x8c = 3/7/8, +0x9c = 0.
 * 0x46617c (com +0x184 < 5):
 *   +0xa8 = 0 → +0x78 = 0; com fases de ócio (def+0x28 ≠ 0) +0x9c++ e +0x74 = +0x9c % def+0x80; sem, +0x74 = +0x9c = 0.
 *   senão, por +0x8c: 1 anda 1/+0xa8 do que falta, +0x70 = +0x8d, +0x9c = ftol(+0x9c + √(dx² + dy²)), +0x74 = +0x9c / 16;
 *   3 +0x70 = +0x8d, +0x74 = +0x9c++; 5 +0xc4 += (+0x8d × 16 − +0xc4 em −127..128) / +0xa8 (+0x100 se < 0), +0x70 = +0xc4 >> 4,
 *   +0x9c++; 7/8 +0x74 = +0x9c++. Depois +0x78 = +0x8c e +0xa8−−.
 *   6 (morrendo) +0x74 = +0x9c++.
 * 0x4632a1 desenha por +0x78: 0 parado (ou o ócio def+0x6c[+0x74]), 1 def+0x3c[+0x74 % def+0x50] depois das MoveBeginPhases,
 *   3/7/8 def+0x54[+0x74], 5 o parado de +0x70, 6 a fase +0x74 / 2 do morrer do tipo def+0x94; no 0 com +0x184 = 1 a última fase do
 *   morrer, com +0x184 ≥ 2 e ossos (def+0x24 do tipo def+0x94) a fase +0x184 − 2 dos ossos; +0x184 ≥ 5 não anda nem desenha.
 * A atualização da unidade (pacotes 0x6c/0x6e/0x6f/0x70, 0x412xxx) põe +0x184 pelo HP +0x104 (< −600 → 5, < −40 → 4, < −20 → 3,
 *   < −10 → 2, < 1 → 1, senão 0) e, pelo estágio novo: 0 com o anterior ≠ 0 → +0x8c = 0 (levantou); 1 com o anterior 0 → +0xa8 =
 *   2 × DyingPhases (def+0x20 do tipo def+0x94), +0x8c = 6, +0x8d = +0x70, +0x9c = 0; 2..5 não mexem no estado (o corpo que cai
 *   direto em 2+ não anima). O ramo "1 com o anterior 1" (+0xa8 = 4, +0x9c = 2 × DyingPhases − 4) não aparece no despejo do original
 *   quando o HP do corpo muda dentro do estágio 1 (0 → −9 no s01, k40): [est] o HP do corpo chega por outro pacote; fica de fora.
 */

/** As tabelas por tique do def (carga 0x479b1e: cada *AnimFrame repetido *AnimTime vezes). */
export interface ClientDef {
  /** def+0x54 (comprimento def+0x68) */
  attack: number[];
  /** def+0x3c (def+0x50) */
  move: number[];
  /** def+0x6c (def+0x80); vazio = sem IdlePhases (def+0x28 = 0) */
  idle: number[];
}

/** 0x5f81c0 / 0x5f8200: o passo de cada direção (16 avos a partir do norte; só as pares são usadas), em células */
const STEP_X = [0, 0, 1, 0, 1, 0, 1, 0, 0, 0, -1, 0, -1, 0, -1, 0];
const STEP_Y = [-1, 0, -1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, -1, 0];

export class ClientUnit {
  /** +0x8c */ st = 0;
  /** +0x78 */ cur = 0;
  /** +0xa8 */ a8 = 0;
  /** +0x9c */ c9c = 0;
  /** +0x74 */ c74 = 0;
  /** +0x70 */ c70: number;
  /** +0xc4 */ c4 = 0;
  /** +0x8d */ d8d = 0;
  /** +0x90/+0x94 */ r90 = 0; r94 = 0;
  /** +0x184: o estágio do corpo pelo HP (0 vivo, 1 caído/morrendo, 2..4 ossos, 5 sumiu) */ c184 = 0;
  /** +8/+0xc no começo do passo (1/256 de célula; a vista dá a célula de partida no pacote 'k') */ s8 = 0; sc = 0;

  constructor(dir16North: number) { this.c70 = dir16North; }

  /** 'k' 0x6b: o passo de `ticks` tiques na direção `dir` (o servidor manda a direção do passo × 2). */
  step(dir: number, ticks: number, x256 = 0, y256 = 0): void {
    this.a8 = ticks; this.st = 1; this.d8d = (dir << 24) >> 24; this.s8 = x256; this.sc = y256;
    this.r90 = (STEP_X[this.d8d & 15] ?? 0) << 8; this.r94 = (STEP_Y[this.d8d & 15] ?? 0) << 8;
  }
  /** 'm' 0x6d: o giro até `dir` (0..16) em `ticks` tiques. */
  turn(dir: number, ticks: number): void {
    this.a8 = ticks; this.st = 5; this.d8d = (dir << 24) >> 24;
    this.c4 = this.c70 << 4; this.c9c = 0;
  }
  /** 0x71/0x72 (3/7) e 0x86/0x8a (8): só com +0xa8 = 0 e com fases de ataque. */
  strike(def: ClientDef, kind: 3 | 7 | 8, dir?: number): void {
    if (this.a8 !== 0 || !def.attack.length) return;
    this.a8 = def.attack.length; this.st = kind; this.c9c = 0;
    if (dir !== undefined) this.d8d = (dir << 24) >> 24;
  }

  /** A atualização da unidade com o HP (+0x104; o do corpo depois da queda) e as DyingPhases do tipo def+0x94. */
  hp(hp: number, dyingPhases: number): void {
    const prev = this.c184;
    this.c184 = hp < -600 ? 5 : hp < -40 ? 4 : hp < -20 ? 3 : hp < -10 ? 2 : hp < 1 ? 1 : 0;
    if (this.c184 === 0) { if (prev !== 0) this.st = 0; return; }
    if (this.c184 !== 1 || prev !== 0) return;
    this.st = 6; this.d8d = this.c70; this.r90 = this.r94 = 0; this.a8 = dyingPhases * 2; this.c9c = 0;
  }

  /** 0x46617c: 1 tique. */
  tick(def: ClientDef): void {
    if (this.c184 >= 5) return;
    if (this.a8 === 0) {
      this.cur = 0;
      if (def.idle.length) { this.c9c++; this.c74 = this.c9c % def.idle.length; } else { this.c74 = 0; this.c9c = 0; }
      return;
    }
    switch (this.st) {
      case 1: {
        const dx = Math.trunc(this.r90 / this.a8), dy = Math.trunc(this.r94 / this.a8);
        this.r90 -= dx; this.r94 -= dy;
        this.c70 = this.d8d;
        this.c9c = Math.trunc(this.c9c + Math.sqrt(dy * dy + dx * dx));
        this.c74 = Math.trunc(this.c9c / 16);
        break;
      }
      case 3:
        this.c70 = this.d8d;
        this.c74 = this.c9c++;
        break;
      case 5: {
        let d = this.d8d * 16 - this.c4;
        if (d < -0x7f) d += 0x100;
        if (0x80 < d) d -= 0x100;
        this.c4 += Math.trunc(d / this.a8);
        if (this.c4 < 0) this.c4 += 0x100;
        this.c70 = this.c4 >> 4;
        this.c9c++;
        break;
      }
      case 6: case 7: case 8:
        this.c74 = this.c9c++;
        break;
    }
    this.cur = this.st;
    this.a8--;
  }

  /** +8/+0xc durante o passo (1/256 de célula): a partida + o vetor − o que falta (+0x90/+0x94). O 0x46617c anda o que falta / +0xa8
   *  inteiro a cada tique (23, 23, …, 24, 24 num passo de 11 tiques), o servidor anda por igual (25 por tique): no meio do passo o
   *  desenho do original fica até 2 px atrás da unidade do servidor (scene_melee.json). Fora do passo, undefined (= a do servidor). */
  get stepPos(): [number, number] | undefined {
    if (this.st !== 1 || this.a8 <= 0) return undefined;
    return [this.s8 + ((STEP_X[this.d8d & 15] ?? 0) << 8) - this.r90, this.sc + ((STEP_Y[this.d8d & 15] ?? 0) << 8) - this.r94];
  }

  /** A direção do sprite da vista (0..15 a partir do SUL, `Unit.dir`) pela +0x70 do cliente (0x4632a1: (+0x70 − 8) & 15). */
  get viewDir(): number { return (this.c70 + 8) & 15; }
}
