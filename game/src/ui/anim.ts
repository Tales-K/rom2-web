/**
 * Animação de quadros por passos fixos — componente único das cenas de cidade, taverna e loja.
 *
 * O allods2.exe NÃO tem uma classe genérica de laço: cada tela conta quadros à mão no seu "tick" (slot 0x2c da vtable) com
 * um relógio `timeGetTime()` em variável estática e um período fixo (`if (agora - t0 >= período) { passo; t0 = agora }`).
 * Os padrões que se repetem (notes/anim-loop.md) são os modos abaixo:
 *   loop     — `i = (i + 1) % n` (dervixe da cidade 0x4cd865, vela/caldeirão da taverna CAnimSprite::StepLoop 0x401658, que faz
 *              `% (n - 1)`: o último quadro nunca aparece → `to = n - 2`); `loopFrom` = introdução + laço (brilho da prateleira
 *              da loja 0x4bbe9d: 0,1,2 e depois 3..8; fogo de Kaarg 12..17).
 *   once     — toca from..to e para (CAnimSprite::StepOnce 0x4015c5; gesto do lojista 0x4bb3d7; sequências da cidade).
 *   pingpong — from..to e IMEDIATAMENTE de volta até from, sem pausa nem quadro repetido (taverneiro "drink": StepOnce até o fim e
 *              CAnimSprite::StepBack 0x401612 no mesmo passo). É o ÚNICO laço invertido em código do original; o "ida e volta"
 *              do lojista de Plagat está gravado nos próprios quadros (movies/shopanim/Pose2-3).
 *   toward   — anda ±1 por passo até `target` (guarda/grade do portão de Plagat 0x4cce81/0x4cd0ea, fogo de Kaarg 0x4c28c6).
 * A pausa entre execuções (`gapMs`, "aleatório com pausa") é sorteada ao terminar cada execução e conta a partir do FIM dela.
 */

/** Relógio de passos fixos (sem deriva: acumula o tempo real e devolve quantos passos de `periodMs` couberam). */
export class StepClock {
  private acc = 0;
  constructor(public periodMs: number) {}
  advance(dtMs: number): number {
    this.acc += dtMs;
    if (this.acc < this.periodMs) return 0;
    const n = Math.floor(this.acc / this.periodMs);
    this.acc -= n * this.periodMs;
    return Math.min(n, 30);   // aba em segundo plano: não "recupera" minutos de animação de uma vez
  }
  reset(): void { this.acc = 0; }
  /** soma tempo sem dar passos (fase inicial) */
  preload(ms: number): void { this.acc = Math.min(this.acc + ms, this.periodMs - 1e-6); }
}

export type LoopMode = "loop" | "once" | "pingpong" | "toward";

export interface LoopAnimOpts {
  /** quadros da faixa */
  count: number;
  /** duração de um passo em ms (100 = 10 quadros/s; 67 ≈ 15 quadros/s da cidade de Plagat) */
  periodMs: number;
  mode?: LoopMode;
  /** primeiro quadro tocado (padrão 0) */
  from?: number;
  /** último quadro tocado (padrão count - 1) */
  to?: number;
  /** modo loop: depois de `to` volta para cá (padrão `from`) */
  loopFrom?: number;
  /** quadro mostrado parado, fora de execução (padrão `from`) */
  rest?: number;
  /** pausa entre execuções (ms), sorteada no fim de cada uma; sem ela `once`/`pingpong` param até `play()` */
  gapMs?: () => number;
  /** pausa antes da 1ª execução (padrão: `gapMs()`); só vale com `gapMs` */
  firstGapMs?: number;
  /** começa tocando (padrão: true para loop/toward, false para os outros) */
  autoplay?: boolean;
  /** fase inicial do relógio (ms já acumulados): dessincroniza animações iguais */
  phaseMs?: number;
}

/**
 * Estado de uma animação: `frame` é o quadro a mostrar. `update(dt)` devolve true quando o quadro mudou.
 * `onEnd` é chamado ao fim de cada execução de once/pingpong (e ao chegar ao alvo no toward).
 */
export class LoopAnim {
  readonly clock: StepClock;
  mode: LoopMode;
  from: number;
  to: number;
  loopFrom: number;
  rest: number;
  frame: number;
  playing: boolean;
  /** pingpong: +1 na ida, -1 na volta */
  dir = 1;
  /** toward: quadro de destino */
  target = 0;
  /** ms que faltam para a próxima execução (com gapMs) */
  wait = 0;
  onEnd?: () => void;
  /** chamado a cada `play()` (antes do 1º quadro; a cena pode trocar de sequência e ajustar `to`) */
  onPlay?: () => void;
  /** modo loop: chamado quando a faixa volta para `loopFrom` */
  onLoop?: () => void;
  private gapMs?: () => number;

  constructor(o: LoopAnimOpts) {
    this.clock = new StepClock(o.periodMs);
    this.mode = o.mode ?? "loop";
    this.from = o.from ?? 0;
    this.to = Math.max(this.from, o.to ?? o.count - 1);
    this.loopFrom = o.loopFrom ?? this.from;
    this.rest = o.rest ?? this.from;
    this.gapMs = o.gapMs;
    this.playing = o.autoplay ?? (this.mode === "loop" || this.mode === "toward");
    this.frame = this.playing ? this.from : this.rest;
    this.target = this.frame;
    if (this.gapMs) this.wait = o.firstGapMs ?? this.gapMs();
    if (o.phaseMs) this.clock.preload(o.phaseMs);
  }

  /** (re)começa uma execução do início */
  play(): void { this.playing = true; this.dir = 1; this.frame = this.from; this.clock.reset(); this.onPlay?.(); }
  /** para e volta ao quadro de repouso */
  stop(): void { this.playing = false; this.frame = this.rest; }
  setTarget(t: number): void { this.target = Math.max(0, t); this.playing = true; }

  update(dtMs: number): boolean {
    const before = this.frame;
    if (!this.playing) {
      // parado: só conta a pausa; a execução começa no quadro `from` e o 1º passo vem um período depois
      this.clock.reset();
      if (this.gapMs) { this.wait -= dtMs; if (this.wait <= 0) { this.wait = 0; this.play(); } }
      return this.frame !== before;
    }
    for (let n = this.clock.advance(dtMs); n > 0 && this.playing; n--) this.step();
    return this.frame !== before;
  }

  /** um passo (exposto para quem tem o próprio relógio, como a loja que dá um passo a cada 100 ms do tick) */
  step(): void {
    switch (this.mode) {
      case "loop":
        if (this.frame < this.to) { this.frame++; return; }
        this.frame = this.loopFrom;
        if (this.gapMs) { this.finish(); return; }
        this.onLoop?.();
        return;
      case "once":
        if (this.frame >= this.to) { this.finish(); return; }
        this.frame++;
        return;
      case "pingpong":
        if (this.dir > 0) {
          if (this.frame < this.to) { this.frame++; return; }
          this.dir = -1;   // chegou ao fim: volta no MESMO passo (0x497ea1)
        }
        if (this.frame > this.from) { this.frame--; return; }
        this.finish();
        return;
      case "toward":
        if (this.frame !== this.target) this.frame += Math.sign(this.target - this.frame);
        if (this.frame === this.target) this.onEnd?.();
        return;
    }
  }

  private finish(): void {
    this.playing = false;
    this.dir = 1;
    this.frame = this.rest;
    if (this.gapMs) this.wait = this.gapMs();
    this.onEnd?.();
  }
}

/**
 * Dois laços ligados por uma rampa (fogo da forja de Kaarg, 0x4c2a2c..0x4c2ac1 e 0x4c2df2): parado, laço baixo 0..lowTo
 * (`c++; c == lowTo+1 → 0`) ou alto highFrom..top (`c >= top+1 → highFrom`); `raise()` (só se c < highFrom) e `lower()` (só se c > 0)
 * andam ±1 por passo até `top` / 0 e voltam ao laço da ponta. Serve também para "hover" de ida e volta (guarda/grade do portão).
 */
export class RampLoop {
  frame = 0;
  dir = 0;
  constructor(public lowTo: number, public highFrom: number, public top: number) {}
  raise(): void { if (this.frame < this.highFrom) this.dir = 1; }
  lower(): void { if (this.frame > 0) this.dir = -1; }
  step(): void {
    if (this.dir) {
      this.frame += this.dir;
      if (this.frame <= 0) { this.frame = 0; this.dir = 0; }
      if (this.frame >= this.top) this.dir = 0;
      return;
    }
    this.frame++;
    if (this.frame === this.lowTo + 1) this.frame = 0;
    if (this.frame > this.top) this.frame = this.highFrom;
  }
}

/** sorteio uniforme em [a, b] (ms) */
export const uniformMs = (a: number, b: number, rng: () => number = Math.random) => () => a + rng() * (b - a);

/** `rand()` do MSVC (0..0x7fff) */
export const crtRand = (rng: () => number = Math.random): number => Math.floor(rng() * 0x8000);
/** `random(n)` do exe (0x4a0fd0): `rand() * n / 0x7fff % n` */
export const exeRandom = (n: number, rng: () => number = Math.random): number => Math.trunc(crtRand(rng) * n / 0x7fff) % n;

/**
 * Espera do lojista das 3 lojas (0x4bb515 / 0x4bf908 / 0x4c2982): a cada passo de 100 ms o exe compara o tempo desde o fim do último
 * gesto com `5000 + 1000 * (rand() % 5)`, sorteado DE NOVO a cada passo. Na prática ~5,0–6,0 s (89%), no máximo 9 s.
 */
export function shopIdleDue(elapsedMs: number, rng: () => number = Math.random): boolean {
  return elapsedMs >= 5000 + 1000 * (crtRand(rng) % 5);
}

/**
 * Tempos do original (allods2.exe, análise estática; tabela completa em notes/anim-loop.md).
 * Períodos em ms por passo; esperas em ms.
 */
export const ORIG_TIMING = {
  /** lojas (3 variantes): passo de 100 ms para lojista, brilho das prateleiras e fogo (0x4bb477 cmp 0x64) */
  shopStepMs: 100,
  /** cidade de Plagat: passo quando passaram MAIS de 67 ms (0x4cb0e6 cmp 0x43, jbe) ≈ 14,7 quadros/s */
  townPlagatStepMs: 68,
  /** taverna: vela/caldeirão a 100 ms (0x497cc0); taverneiro sem relógio próprio (um passo por quadro desenhado; medido 12/s) */
  innLoopMs: 100,
  innBarkeeperMs: 1000 / 12,
  /** taverna de Plagat: espera entre gestos 3000 + rand()/16 → 3000..5047 ms (0x497b2f) */
  innPlagatGap: [3000, 3000 + 0x7fff / 16] as const,
  /** taverna do acampamento: 3200 + rand()/16 (0x49cf72) */
  innDruidGap: [3200, 3200 + 0x7fff / 16] as const,
  /** cidade de Plagat: carroça e mulher, 2000 + random(5000) depois do fim (0x4cdabf); 1ª vez 2000 + random(2000) */
  townPlagatWagonGap: [2000, 7000] as const,
} as const;
