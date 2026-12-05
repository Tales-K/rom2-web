import type { GameState } from "./state";

/**
 * Reprodutor de vídeo (as cutscenes originais são Smacker .smk, convertidas para mp4 H.264+AAC por tools/pipeline/media.py).
 * Arquivos em public/assets/video/<nome>.mp4 (logos_nival, logos_publisher, intro, teleport, stars, crown, knights, druids).
 * O vídeo é um elemento <video> dentro do #overlay (por cima do canvas, na mesma escala), em TAMANHO NATURAL e centrado, sobre fundo preto
 * (como o allods2.exe: 640×360 no meio da tela de 1024×768 para as cutscenes, 640×480 para os logos; refs/original, 19/10).
 * Os fades são os do .reg ao lado de cada .smk (VIDEO_FADES): o exe os lê em 0x4c3ff1 e os liga no quadro (0x4c4561/0x4c4840).
 *
 * Robustez: nunca trava a cena que chamou. Se o arquivo faltar, não decodificar, ou o tempo parar de avançar por
 * muito tempo (watchdog), a promessa resolve com "error". Sem gesto prévio do usuário o navegador recusa vídeo com som:
 * nesse caso toca mudo e liga o som no primeiro gesto.
 */
export type VideoResult = "ended" | "skipped" | "error";

/** Quadros por segundo dos .smk (todos a 15). */
export const VIDEO_FPS = 15;

/**
 * Os fades do .reg de cada vídeo (Common/nFadings; Fading%d: startframe, endframe, startfade, endfade), como o reprodutor do exe:
 * 0x48fc2e → 0x4c3ff1 lê o .reg ao lado do .smk (também os logos); no quadro corrente (+0x374) igual ao startframe do próximo fade,
 * 0x4c4561 → 0x4c4840 liga o fade (+0x34 = 1) com o valor startfade (+0x33c) e o passo (endfade − startfade) / (endframe − startframe)
 * (+0x340). Medido no original (tools/refcap/original/probe_video.py, refs/spellvis/video_fade.json, a Intro da galeria): o último
 * quadro parado (brilho 31,7) cai a 23,9 / 17,3 / 10,9 / 4,4 / 0 em 5 quadros de 15/s e só então volta ao menu; o fade de entrada
 * da Intro não se vê (os quadros 0–5 do conteúdo já são pretos). [est] a curva linear (o medido fica ~0,05 abaixo de 0,8/0,6/0,4/0,2).
 */
export const VIDEO_FADES: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  intro: [[0, 5, 0, 1], [767, 772, 1, 0]],
  teleport: [[0, 5, 0, 1], [161, 166, 1, 0]],
  stars: [[0, 5, 0, 1], [180, 185, 1, 0]],
  crown: [[0, 5, 0, 1], [228, 233, 1, 0]],
  druids: [[0, 5, 0, 1], [536, 541, 1, 0]],
  knights: [],
  logos_nival: [[159, 164, 1, 0]],
  logos_publisher: [],
};

/** O brilho (0..1) do quadro `frame` do vídeo `name`: o do último fade já ligado (startfade + passo × quadros desde o início, parado
 *  no endframe), 1 antes de qualquer fade. */
export function videoFade(name: string, frame: number): number {
  let f = 1;
  for (const [a, b, s0, s1] of VIDEO_FADES[name] ?? []) {
    if (frame < a) break;
    f = s0 + (s1 - s0) * Math.min(frame - a, b - a) / Math.max(1, b - a);
  }
  return f;
}

export class VideoPlayer {
  ext = "mp4";
  private state?: GameState;
  private current?: { name: string; finish: (r: VideoResult) => void; el: HTMLVideoElement };
  private preloaded = new Map<string, HTMLVideoElement>();

  /** Liga o volume a `state.settings` (speechVolume). Chamado pelas cenas de mídia; idempotente. */
  attach(state: GameState): void { this.state = state; }

  /** Nome do vídeo em reprodução ("" se nenhum). */
  get playing(): string { return this.current?.name ?? ""; }

  /** Começa a baixar um vídeo em segundo plano (para que o `play` seguinte não tenha espera). */
  preload(name: string): void {
    if (this.preloaded.has(name)) return;
    const v = document.createElement("video");
    v.preload = "auto"; v.muted = true; v.playsInline = true;
    v.src = `assets/video/${name}.${this.ext}`;
    v.addEventListener("error", () => this.preloaded.delete(name));
    this.preloaded.set(name, v);
  }

  /** Interrompe o vídeo atual (resolve a promessa de `play` com "skipped"). */
  stop(): void { this.current?.finish("skipped"); }

  /** Toca o vídeo e resolve quando termina ou quando o jogador pula (clique, Esc, Espaço ou Enter). */
  play(name: string, opts: { skippable?: boolean; volume?: number; fadeMs?: number; anyKey?: boolean } = {}): Promise<VideoResult> {
    const overlay = document.getElementById("overlay");
    if (!overlay) return Promise.resolve("error");
    this.current?.finish("skipped");
    return new Promise<VideoResult>(resolve => {
      const v = this.preloaded.get(name) ?? document.createElement("video");
      this.preloaded.delete(name);
      const fadeMs = opts.fadeMs ?? 0;
      // tela preta cobrindo a cena de trás + vídeo no tamanho natural (sem ampliar), no centro; os fades do original são os do .reg (VIDEO_FADES); opts.fadeMs > 0 liga um de opacidade, nosso
      const holder = document.createElement("div");
      holder.style.cssText = "position:absolute;inset:0;background:#000;display:flex;align-items:center;justify-content:center;";
      v.style.cssText = `flex:none;background:#000;object-fit:none;${fadeMs > 0 ? `opacity:0;transition:opacity ${fadeMs}ms linear;` : ""}`;
      holder.appendChild(v);
      v.playsInline = true;
      v.preload = "auto";
      v.muted = false;
      v.volume = clamp(opts.volume ?? this.state?.settings.speechVolume ?? 0.9);
      if (!v.src) v.src = `assets/video/${name}.${this.ext}`;

      let done = false;
      let lastT = -1, lastAdvance = performance.now(), watchdog = 0, raf = 0;
      // o brilho do .reg por quadro (VIDEO_FADES); vídeo sem fade: nada
      const shade = () => {
        if (done) return;
        v.style.filter = `brightness(${videoFade(name, Math.floor(v.currentTime * VIDEO_FPS + 1e-3))})`;
        raf = requestAnimationFrame(shade);
      };
      if (VIDEO_FADES[name]?.length) { v.style.filter = `brightness(${videoFade(name, 0)})`; raf = requestAnimationFrame(shade); }
      const finish = (r: VideoResult) => {
        if (done) return;
        done = true;
        clearInterval(watchdog);
        cancelAnimationFrame(raf);
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("pointerdown", onGesture, true);
        if (this.current?.el === v) this.current = undefined;
        v.pause(); v.removeAttribute("src"); v.load(); v.remove(); holder.remove();
        resolve(r);
      };
      const skippable = opts.skippable !== false;
      // anyKey: qualquer tecla pula (logos e abertura do original: Esc, Espaço, Enter e clique levam direto ao menu)
      const onKey = (e: KeyboardEvent) => { if (skippable && (opts.anyKey ? !["Shift", "Control", "Alt", "Meta"].includes(e.key) : ["Escape", " ", "Enter"].includes(e.key))) { e.preventDefault(); finish("skipped"); } };
      const onGesture = () => { if (v.muted) { v.muted = false; v.volume = clamp(opts.volume ?? this.state?.settings.speechVolume ?? 0.9); } };
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("pointerdown", onGesture, true);
      if (skippable) holder.addEventListener("click", () => finish("skipped"));
      v.addEventListener("ended", () => finish("ended"));
      v.addEventListener("error", () => { console.warn("[video] falhou:", name, v.error?.message ?? ""); finish("error"); });
      v.addEventListener("playing", () => { if (fadeMs > 0) v.style.opacity = "1"; });

      // watchdog: sem avanço de currentTime por 6 s (ou 12 s antes do primeiro quadro) = travou
      watchdog = window.setInterval(() => {
        if (v.currentTime !== lastT) { lastT = v.currentTime; lastAdvance = performance.now(); return; }
        const limit = lastT <= 0 ? 12000 : 6000;
        if (!v.paused && performance.now() - lastAdvance > limit) { console.warn("[video] travou:", name); finish("error"); }
        else if (v.paused && performance.now() - lastAdvance > limit) { console.warn("[video] não iniciou:", name); finish("error"); }
      }, 500);

      this.current = { name, finish, el: v };
      overlay.appendChild(holder);
      v.play().catch((err: unknown) => {
        if ((err as { name?: string })?.name === "NotAllowedError") {
          // sem gesto do usuário: tenta mudo (o som volta no primeiro clique/tecla)
          v.muted = true;
          v.play().catch(() => finish("error"));
        } else finish("error");
      });
    });
  }
}

function clamp(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }
