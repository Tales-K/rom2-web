import { Container, Graphics, Rectangle, Sprite, Texture, type FederatedPointerEvent } from "pixi.js";
import { Scene } from "../core/scene";
import type { MissionResult } from "../core/state";
import { Hint } from "../ui/hint";
import { applyThemeCursor } from "../ui/cursor";
import { Voices } from "../town/voices";
import {
  Nav, Texts, ensureHero, loadStrip, loadTex, loadTexOr, maskReader, onKey, safeEnter, showModal, spr,
  type StripInfo,
} from "../town/common";
import type { Game } from "../core/game";
import { openGameMenuIn } from "../ui/gamemenu";
import { installGameHotkeys } from "../ui/hotkeys";
import { warm, warmTextures } from "../ui/prefetch";
import { frame640, ART_W, type Frame640 } from "../ui/frame640";
import { showTipWindow, tipsEnabled, type TipWindow } from "../ui/tipwin";
import { showTalk, type TalkWindow } from "../ui/talkwin";
import { frameHitLabel, setHitProbe, type HitProbe } from "../ui/hitdebug";
import { enterTown, routeTownArrival, townDef, type CampaignCtx } from "../campaign/runtime";
import { getVar, leaveTown, stageOf, V_M10_TAKEN } from "../campaign/engine";
import type { TownDef } from "../campaign/types";
import { LoopAnim, uniformMs } from "../ui/anim";
import { playLoopSound, playSound, townKeyOf, type SoundName } from "../core/sounds";
import type { LoopVoice } from "../core/audio";
import { Ambience } from "../core/ambience";

interface Region {
  name: string; x: number; y: number; w: number; h: number; cx: number; cy: number; top: number; speech?: string;
  /** valor da máscara (townmask.bmp) */
  mask?: number;
  /** realce original (hili_*.bmp de Kaarg/acampamento) com posição própria; sem ele, o realce (se houver) cobre a região */
  hili?: { x: number; y: number };
}
interface AnimMeta { x: number; y: number; group?: string; seq?: number; mode?: "loop" | "hover" | "once"; hover?: string; hoverTo?: number; rest?: number; fps?: number }
interface BirdFlight { strip: string; cells: ([number, number, number, number, number] | null)[] }
interface TownMeta {
  regions: Record<string, Region>;
  anims: Record<string, AnimMeta & StripInfo>;
  /** primeiro plano com preto transparente sobre os pássaros (torres e telhados; só Plagat) */
  overlay?: { x: number; y: number; strip: string };
  birds?: { x: number; y: number; fps: number; flights: BirdFlight[] };
}

/**
 * Sequências de um mesmo grupo (parado, gestos...) alternadas num único sprite.
 * Modos: loop = repete (e às vezes troca de sequência); hover = abre/fecha conforme o mouse está na região `region` (grade do
 * portão, porta da taverna); once = fica no quadro `rest` e de tempos em tempos toca a sequência inteira (guardas do portão).
 */
interface AnimSeq { x: number; y: number; frames: Texture[] }
interface Anim {
  sprite: Sprite; seqs: AnimSeq[]; seq: number; fps: number; mode: "loop" | "hover" | "once";
  region: string; rest: number; hoverTo: number;
  /** modo loop: pausa (s) entre execuções no quadro 0; `continuous` = sem pausa (dervixe de Plagat) */
  gap: [number, number]; continuous: boolean;
  /** regra do exe (Plagat, notes/anim-loop.md): `chance` = começa com essa chance a cada passo parado; `firstGap` = 1ª pausa (s);
   *  `pick` = variante sorteada a cada execução (random(n)) em vez de alternada */
  chance?: number; firstGap?: [number, number]; pick?: boolean;
  /** passos (ui/anim.ts): loop sem pausa = "loop"; loop com pausa e once = "once" com `gapMs`; hover = "toward" */
  anim?: LoopAnim;
}
/**
 * Cadência das animações, medida em sequências de 100 ms do original (scratch/cap2/c_town|c_kaarg|c_druids, 19/10): cada grupo repousa no quadro 0
 * e toca UMA sequência por vez (alternando as do grupo), com pausa aleatória entre execuções; Plagat roda a 15 quadros/s, Kaarg e o acampamento a 10.
 * Só o dervixe de Plagat roda sem pausa. Grupos fora da tabela usam 2..5 s.
 */
const ANIM_CFG: Record<string, Record<string, { fps?: number; gap?: [number, number]; continuous?: boolean; chance?: number; firstGap?: [number, number]; pick?: boolean }>> = {
  // Plagat pelo exe (tique 0x4cb05d, um passo quando passaram > 67 ms; notes/anim-loop.md): carroça (0x4cd73b) uma vez com a variante
  // random(n) e pausa 2000 + random(5000) ms contada do último quadro, a 1ª 2000 + random(2000); placa (0x4cd05b) começa com chance de
  // 5 % por passo (random(100) > 94), cata-vento (0x4cd577) 2 % (> 97). Batem com o medido em 30 s do original (scratch/fm/pl: carroça
  // em surtos de ~1 s com pausas de 2,2 a 6,3 s; placa com pausas de 0,1 a 2 s; cata-vento raro).
  // Ficam pelo medido [est], em conflito com o exe: o dervixe (0x4cd865 é laço contínuo a 67 ms; nas capturas 30 quadros a cada ~8,5 s)
  // e a mulher (0x4cd7d0 tem a regra da carroça; nas capturas quase contínua a ~9 fps). Lojista e halo não se mexeram nos 30 s [est].
  plagat: { dervish: { fps: 15, gap: [6, 6.8] }, cart: { fps: 15, gap: [2, 7], firstGap: [2, 4], pick: true }, woman: { fps: 9, continuous: true },
    sign: { fps: 15, gap: [0, 0], chance: 0.05 }, vane: { fps: 15, gap: [0, 0], chance: 0.02 },
    shopkeeper: { gap: [60, 120] }, halo: { gap: [60, 120] } },
  kaarg: { dervish: { gap: [0.3, 1] }, girl1: { gap: [3.5, 5] }, girl2: { gap: [3.5, 5] }, guard: { gap: [2.5, 4.5] } },
  druids: { man: { gap: [2, 6] }, woman: { gap: [3, 6] }, lizard: { gap: [0.5, 1.5] } },
};
/**
 * Passos de um grupo (ui/anim.ts LoopAnim), mesmos tempos de antes:
 *   loop com pausa → "once" 0..último com pausa `gap` (1ª pausa sorteada em 0..gap[1]) e, a cada execução, a próxima sequência do grupo;
 *   loop contínuo  → "loop"; ao voltar ao quadro 0 em geral repete a principal, às vezes (35%) um gesto (outra sequência do grupo);
 *   once           → parado em `rest`, toca 0..penúltimo a cada 8–18 s (1ª vez em 2–8 s);
 *   hover          → "toward": anda ±1 por passo até o alvo (aberto com o mouse na região, `rest` fora dela).
 */
function townAnim(a: Anim): LoopAnim {
  const n = a.seqs[0].frames.length, periodMs = 1000 / a.fps;
  const placeSeq = (i: number) => { a.seq = i; const s = a.seqs[i]; a.sprite.position.set(s.x, s.y); an.to = s.frames.length - 1; };
  let an: LoopAnim;
  if (a.mode === "hover") {
    an = new LoopAnim({ count: n, periodMs, mode: "toward", phaseMs: Math.random() * 200 });
    an.frame = a.rest; an.target = 0;
  } else if (a.mode === "once") {
    const last = n - 1;
    an = new LoopAnim({ count: n, periodMs, mode: "once", from: 0, to: Math.max(0, last - 1), rest: Math.min(a.rest, last), gapMs: uniformMs(8000, 18000), firstGapMs: 2000 + Math.random() * 6000 });
  } else if (!a.continuous) {
    // chance p por passo parado: o nº de passos até começar é geométrico (≥ 1)
    const gapMs = a.chance ? () => Math.max(1, Math.ceil(Math.log(1 - Math.random()) / Math.log(1 - a.chance!))) * periodMs : uniformMs(a.gap[0] * 1000, a.gap[1] * 1000);
    const firstGapMs = a.firstGap ? (a.firstGap[0] + Math.random() * (a.firstGap[1] - a.firstGap[0])) * 1000 : a.chance ? gapMs() : Math.random() * a.gap[1] * 1000;
    an = new LoopAnim({ count: n, periodMs, mode: "once", from: 0, rest: 0, gapMs, firstGapMs });
    an.onPlay = () => { if (a.seqs.length > 1) placeSeq(a.pick ? Math.floor(Math.random() * a.seqs.length) : (a.seq + 1) % a.seqs.length); };
  } else {
    an = new LoopAnim({ count: n, periodMs, mode: "loop", phaseMs: Math.random() * 200 });
    an.frame = a.rest;
    an.onLoop = () => {
      if (a.seqs.length > 1) placeSeq(a.seq !== 0 ? 0 : Math.random() < 0.35 ? 1 + Math.floor(Math.random() * (a.seqs.length - 1)) : 0);
    };
  }
  return an;
}

/** Pássaros: de tempos em tempos um dos 9 voos (recortes justos de quadros 552×92) cruza o céu. */
interface Birds { sprite: Sprite; flights: { tex: Texture; cells: BirdFlight["cells"]; cache: Texture[] }[]; flight: number; pos: number; fps: number; t: number; wait: number; x: number; y: number }

/** Pasta da arte de cada cidade: Plagat = arte base (assets/ui/town/), Kaarg e o acampamento em subpastas (tools/pipeline/town.py). */
export function townArtDir(t: Pick<TownDef, "key" | "art">): string { return t.art === "base" ? "assets/ui/town/" : `assets/ui/town/${t.key}/`; }

/** Pré-carrega as imagens de Plagat (chamado em segundo plano pelo menu/criação de personagem). */
export async function prefetch(game: Game): Promise<void> {
  const BASE = "assets/ui/town/";
  const meta = await game.data.tryJson<TownMeta>(BASE + "town.json");
  if (!meta) return;
  await Promise.all(["data/texts/town.json", "data/texts/globalmap.json", "data/texts/main.json", "data/texts/npcnames.json", "data/campaign.json"].map(p => game.data.tryJson(p)));
  await warmTextures(game, [BASE + "main.webp", BASE + "mask.png",
    ...Object.keys(meta.regions).map(id => `${BASE}hili_${id}.webp`), ...Object.values(meta.anims).map(a => BASE + "anim/" + a.strip)]);
}

/**
 * Cidade (Plagat, Kaarg ou o acampamento druida, escolhida pela campanha): vista original townmain.bmp 640×480 centralizada
 * (ui/frame640.ts), SEM painel de ouro, título ou caixa de dica (a faixa de baixo é arte da cidade); a dica abre numa janela própria
 * (ui/tipwin.ts) e, ao passar o mouse, uma etiqueta pequena ("Inn", "Shop"...) aparece junto do cursor. Máscara de cliques: taverna,
 * loja, portão = mapa-múndi, estátua = menu do jogo, escola, moradores. Animações do original: guardas atrás da grade, carroça,
 * mulher e dervixe, lojista na porta, porta da taverna que abre com o mouse, pássaros (tools/pipeline/town.py).
 * É também o ponto de chegada da missão: `routeTownArrival` aplica o resultado no motor de campanha, toca os vídeos e
 * redireciona (mapa-múndi, a missão seguinte direto, ou o fim do jogo).
 */
export default class TownScene extends Scene implements HitProbe {
  private anims: Anim[] = [];
  private birds?: Birds;
  private hoverName = new Map<Anim, string>();
  /** laço de ambiente da cidade (Crowd / Kvox1 / Dforest1, ajudante 0x4a0ff0 ao entrar) */
  private loopVoice?: LoopVoice;
  /** cronômetros de som de Kaarg e do acampamento (core/ambience.ts; 0x4d26a4 / 0x4d00de) */
  private amb?: Ambience;
  /** ms desde o último som repetido enquanto o mouse fica sobre a taverna (Plagat: a ave da taverna, 0x4ccfbf) ou a estátua (estrelas) */
  private hoverRepeat = 0;
  /** variante da carroça de Plagat (0..2, exe 0x4cb05d: param_1[0x51]) */
  private cartVariant = 0;
  private cartAnim?: Anim;
  private hili = new Map<number, Sprite>();
  private hover = 0;
  private texts!: Texts;
  private removeKey?: () => void;
  private modal?: Container;
  private tip?: TipWindow;
  private talk?: TalkWindow;
  private hint!: Hint;
  private restoreCursor?: () => void;
  private readMask!: (x: number, y: number) => number;
  private regions = new Map<number, Region>();
  private ctx!: CampaignCtx;
  private town!: TownDef;
  private frame!: Frame640;
  private nav = new Nav(this.game);

  override async enter(params?: unknown): Promise<void> {
    let redirected = false;
    await safeEnter(this.game, this.root, "town", async () => {
      const { ctx, route, result } = await routeTownArrival(this.game, params);
      this.ctx = ctx;
      if (route.scene !== "town") {
        redirected = true;
        if (route.scene === "credits") this.nav.go("credits", { ending: true });
        else if (route.scene === "mission") this.nav.go("mission", { id: route.mission });
        else this.nav.go("globalmap");
        return;
      }
      await this.build(route.town, result);
    });
    if (!redirected) warm(this.game, ["inn", "shop", "globalmap"]);
  }

  private async build(townId: number, result?: MissionResult): Promise<void> {
    const game = this.game;
    ensureHero(game);
    const town = (this.town = townDef(this.ctx.data, townId));
    enterTown(game, this.ctx, townId);
    game.state.save();
    game.audio.playMusic(town.music);
    this.texts = await Texts.load(game);
    const BASE = townArtDir(town);
    const meta = await game.data.getJson<TownMeta>(BASE + "town.json");
    const [mainTex, maskTex] = await Promise.all([loadTexOr(game, BASE + "main.webp"), loadTex(game, BASE + "mask.png")]);
    this.readMask = maskReader(maskTex);

    const view = (this.frame = frame640(this.root));
    view.addChild(spr(mainTex));

    // animações (sequências agrupadas) e realces
    const animList = Object.entries(meta.anims);
    const regionList = Object.entries(meta.regions);
    const [animFrames, hiliTex] = await Promise.all([
      Promise.all(animList.map(([, a]) => loadStrip(game, BASE + "anim/", a))),
      Promise.all(regionList.map(([id]) => loadTexOr(game, `${BASE}hili_${id}.webp`))),
    ]);
    const groups = new Map<string, Anim>();
    animList.forEach(([name, a], i) => {
      const g = a.group ?? name;
      let an = groups.get(g);
      if (!an) {
        const s = spr(animFrames[i][0], a.x, a.y);
        view.addChild(s);
        const mode = a.mode === "hover" || g === "door" || g === "gate" ? "hover" : a.mode ?? "loop";
        const region = a.hover ?? (g === "door" || g === "gate" ? "gate" : "");
        const cfg = ANIM_CFG[town.art === "base" ? "plagat" : town.key]?.[g] ?? {};
        const fps = cfg.fps ?? a.fps ?? (mode === "hover" ? 14 : town.art === "base" ? 15 : 10);
        const gap = cfg.gap ?? [2, 5];
        an = { sprite: s, seqs: [], seq: 0, fps, mode, region, rest: a.rest ?? 0, hoverTo: a.hoverTo ?? -1, gap, continuous: !!cfg.continuous, chance: cfg.chance, firstGap: cfg.firstGap, pick: cfg.pick };
        groups.set(g, an);
        this.anims.push(an);
      }
      an.seqs[a.seq ?? 0] = { x: a.x, y: a.y, frames: animFrames[i] };
    });
    for (const an of this.anims) { an.seqs = an.seqs.filter(Boolean); if (an.seqs.length) an.anim = townAnim(an); }
    // sons das animações de Plagat (exe 0x4cdee4): placa → flag e cata-vento → flugel no 1º quadro de cada execução; carroça (0x4cb05d) por quadro,
    // sorteando a variante a cada execução (0: Horse2 no quadro 14; 1: Horse2 nos quadros 8 e 14; 2: Horse1 no quadro 1 e Horse2 no 14) [medido];
    // as estrelas da estátua só soam com o mouse em cima (não há som nas execuções soltas: 60 s parado no original sem Stars)
    if (town.art === "base") {
      const snd: Record<string, SoundName> = { sign: "townSign", vane: "townVane" };
      for (const [g, an] of groups) {
        const la = an.anim;
        if (!la || an.mode === "hover") continue;
        const prev = la.onPlay;
        if (snd[g]) { const s = snd[g]!; la.onPlay = () => { prev?.(); this.sfx(s); }; }
        else if (g === "cart") { this.cartAnim = an; la.onPlay = () => { prev?.(); this.cartVariant = Math.floor(Math.random() * 3); }; }
      }
      for (const [g, an] of groups) if (an.mode === "hover") this.hoverName.set(an, g);
    }
    for (const [g, an] of groups) if (an.mode === "hover") this.hoverName.set(an, g);
    // laço de ambiente + cronômetros (Kaarg/acampamento)
    this.loopVoice = playLoopSound(game.audio, "townLoop", townKeyOf(town.key));
    if (town.key === "kaarg" || town.key === "druids") {
      this.amb = new Ambience(town.key === "kaarg" ? "kaarg-town" : "camp-town", n => { try { game.audio.playSfx(n, 1, { mode: "ifIdle", tag: "town" }); } catch { /* sem áudio */ } });
    }
    // a grade do portão fica na frente dos guardas
    for (const an of this.anims) if (an.mode === "hover" && an.region === "gate") view.addChild(an.sprite);
    if (meta.birds || meta.overlay) await this.buildSky(view, BASE, meta);
    regionList.forEach(([id, r], i) => {
      const n = Number(id);
      const h = spr(hiliTex[i], r.hili?.x ?? r.x, r.hili?.y ?? r.y);
      h.alpha = 0;
      view.addChild(h);
      this.hili.set(n, h);
      this.regions.set(n, r);
    });

    // etiqueta do mouse (ui/hint.ts: base 3 px acima e canto esquerdo 3 px à direita do cursor; só aparece ~0,5 s depois de o mouse parar),
    // acima de tudo no quadro. O cursor é sempre o "default" do jogo (a seta dourada não muda sobre as regiões: town_hover_*).
    this.hint = new Hint(view);
    this.restoreCursor = applyThemeCursor(game.app, "default");

    view.on("pointermove", (e: FederatedPointerEvent) => {
      const p = view.local(e);
      this.setHover(this.tip ? 0 : this.readMask(p.x, p.y));
      const text = this.tip ? "" : this.labelFor(this.regions.get(this.hover));
      if (text) this.hint.show(text, p.x, p.y); else this.hint.hide();
    });
    view.on("pointerout", () => { this.setHover(0); this.hint.hide(); });
    // ui/hitdebug.ts: região da máscara sob o ponto (mesmo teste de pointermove/pointerdown)
    setHitProbe(view, (x, y) => (this.modal || this.tip || this.talk ? "" : this.debugRegionName(this.readMask(x, y))));
    // o original age ao APERTAR o botão (town_press_*: a taverna/loja já abrem, a estátua abre o menu e o portão mostra o guarda com o botão ainda apertado)
    view.on("pointerdown", (e: FederatedPointerEvent) => {
      if (e.button !== 0 || this.modal || this.tip || this.talk) return;
      const p = view.local(e);
      this.hint.hide();
      this.activate(this.readMask(p.x, p.y));
    });

    this.removeKey = onKey(e => { if (e.key === "Escape") this.toggleMenu(); });
    installGameHotkeys(game);                          // F2 = Save Game, F3 = Load Game, F10 = menu (ui/hotkeys.ts)

    if (result && result.outcome !== "complete") this.showFailure(result);
    else this.openTip();
  }

  /** Céu animado: pássaros atrás das torres (primeiro plano `overlay`). */
  private async buildSky(view: Frame640, BASE: string, meta: TownMeta): Promise<void> {
    const flights: Birds["flights"] = [];
    for (const f of meta.birds?.flights ?? []) {
      const tex = await loadTexOr(this.game, BASE + "anim/" + f.strip);
      flights.push({ tex, cells: f.cells, cache: [] });
    }
    if (flights.length) {
      const sprite = new Sprite(Texture.EMPTY);
      sprite.visible = false;
      view.addChild(sprite);
      this.birds = { sprite, flights, flight: 0, pos: 0, fps: meta.birds!.fps, t: 0, wait: 1 + Math.random() * 5, x: meta.birds!.x, y: meta.birds!.y };
    }
    if (meta.overlay) view.addChild(spr(await loadTexOr(this.game, BASE + "anim/" + meta.overlay.strip), meta.overlay.x, meta.overlay.y));
  }

  /** Área clicável no ponto (x, y) do quadro 640×480 (ui/hitdebug.ts): janelas por cima (menu Esc, conversa, dica) ou a máscara. */
  debugHitAt(x: number, y: number): string { return this.frame ? frameHitLabel(this.game.app, this.frame, x, y) : ""; }
  /** a escola só acende e mostra a etiqueta (activate não faz nada): contorno tracejado */
  debugHitHintOnly(name: string): boolean { return name === "trainer" || name.startsWith("hint_"); }

  /** nome estável da região `id`: inn, shop, gate, statue, trainer; moradores = <fala>_<id> (sem fala = não clicável) */
  private debugRegionName(id: number): string {
    const r = this.regions.get(id);
    if (!r) return "";
    if (r.name === "person") return r.speech ? `${r.speech}_${id}` : "";
    return r.name;
  }

  /** Janela de dica ao entrar (a caixa "Show tips next time" desliga; ver ui/tipwin.ts). */
  openTip(): void {
    if (!this.frame || this.tip || !tipsEnabled()) return;
    const text = this.town.tips ? this.texts.town[this.town.tips]?.[0]?.text ?? this.texts.tip(1) : this.texts.tip(1);
    if (!text) return;
    this.setHover(0);
    this.tip = showTipWindow(this.frame, { text, x: 328, y: 0, onClose: () => { this.tip = undefined; } });
  }

  /** Fecha a janela de dica (usado pelos cenários de captura). */
  closeTip(): void { this.tip?.close(); }

  /** Etiqueta do mouse por região (main.txt): Plagat = portão "Exit" 232; Kaarg e acampamento = "Start mission" 237; os moradores de
   *  Kaarg têm etiqueta (refs/original/town_kaarg_hover_*: "Sleeping man" 362, "Guard" 361, "Girl" 359/360), os do acampamento não. */
  private labelFor(r?: Region): string {
    // textos por região como em Town_HoverLabel (0x4cddc3, Plagat) e 0x4d31bd (Kaarg): o portão é sempre o 237 "Start mission"
    // (região 8 → 0xed nas duas; o 232 "Exit" não aparece na cidade); town_hover_gate do original: "START MISSION"
    const t = this.texts, name = r?.name;
    if (name === "inn") return t.label(236, "Inn");
    if (name === "shop") return t.label(233, "Shop");
    if (name === "statue") return t.label(235, "Click to bring up the Main Menu");
    if (name === "trainer") return t.label(234, "School of Magic and Martial Arts");
    if (name === "gate") return t.label(237, "Start mission");
    if (name === "person" && this.town.key === "kaarg") {
      if (r?.speech === "kaargman") return t.label(362, "Sleeping man");
      if (r?.speech === "kaargguard") return t.label(361, "Guard");
      if (r?.speech === "kaargwoman") return t.label(r.mask === 192 ? 360 : 359, "Girl");
    }
    return "";
  }

  private setHover(id: number): void {
    if (id === this.hover) return;
    const was = this.regions.get(this.hover)?.name, name = this.regions.get(id)?.name;
    this.hover = id;
    this.hoverRepeat = 0;
    for (const a of this.anims) {
      if (a.mode !== "hover" || !a.anim) continue;
      const open = name === a.region, to = open ? (a.hoverTo >= 0 ? a.hoverTo : a.seqs[0].frames.length - 1) : a.rest;
      // portão de Plagat com a variável 769 (missão 10 aceita) abre: GateUp ao abrir, GateDn ao fechar (0x4cd0ea); fechado, o mouse só mexe os guardas (abaixo)
      if (to !== a.anim.target && this.town.art === "base" && this.gateOpen()) { const s = this.hoverName.get(a) === "door" ? (open ? "townGateUp" : "townGateDown") : undefined; if (s) this.sfx(s); }
      a.anim.target = to;
    }
    // sons ao passar o mouse (medidos no original com o anel de som; regiões da máscara): taverna, loja, estátua (Plagat) e portão
    if (name === "inn") this.sfx("townInnHover");
    else if (name === "shop") this.sfx("townShopHover");
    else if (name === "statue" && this.town.art === "base") this.sfx("townStars");
    if (name === "gate" && !(this.town.art === "base" && this.gateOpen())) this.sfx("townGateIn");
    if (was === "gate" && name !== "gate" && !(this.town.art === "base" && this.gateOpen())) this.sfx("townGateOut");
  }

  /** Plagat: o portão só abre com a missão 10 aceita (vars[769], 0x4cd100; é o que 0x4cd0ea testa com a variável 0x301). */
  private gateOpen(): boolean { return !!getVar(this.ctx.st, V_M10_TAKEN); }

  /** Som de ambiente da cidade (core/sounds.ts; só toca se o mesmo arquivo não estiver tocando). */
  private sfx(name: SoundName): void { playSound(this.game.audio, name, townKeyOf(this.town.key)); }

  /** Seção de fala por estágio (kaargwoman30..110, druidinnkeeper60..110): a maior ≤ estágio atual. */
  private speechSection(base: string): string | undefined {
    const stage = stageOf(this.ctx.st);
    let best: string | undefined, bestN = -1;
    for (const k of Object.keys(this.texts.town)) {
      const m = k.match(/^([a-z]+?)(\d+)$/);
      if (!m || m[1] !== base) continue;
      const n = Number(m[2]);
      if (n <= stage && n > bestN) { best = k; bestN = n; }
      if (!best && bestN < 0) best = k;
    }
    return best;
  }

  private activate(id: number): void {
    const r = this.regions.get(id);
    const name = r?.name;
    const g = this.game;
    const town = this.town.id;
    if (name === "inn") this.nav.go("inn", { town });
    else if (name === "shop") this.nav.go("shop", { town });
    else if (name === "statue") this.toggleMenu();
    else if (name === "trainer") {
      // Escola ("School of Magic and Martial Arts"): o original tem a região (realce Trener_l e etiqueta 234), mas o clique NÃO faz nada:
      // o tratador de clique de Plagat (exe 0x4cace7) não trata o bit 4 da máscara 192 (cai no "return 1"), nem com herói mago; não há tela
      // de treino no exe (o texto "Train" 231 não é usado) nem nos dados. Conferido no original rodando com guerreiro e mago (notes/magic-original.md).
    } else if (name === "person" && r?.speech) {
      const sec = this.speechSection(r.speech);
      const lines = sec ? this.texts.pick(sec, ensureHero(g)) : [];
      if (!lines.length) return;
      let i = 0;
      const show = async () => {
        this.closeModal();
        const l = lines[i];
        // mesma janela de conversa da taverna (ui/talkwin.ts: moldura com caveiras + botão Ok chanfrado) e o retrato 88×108 do morador
        // (recortado do original; sem arquivo = sem retrato). O original NÃO mostra o nome do falante.
        const portrait = await this.portraitOf(l.npc);
        if (this.root.destroyed) return;
        this.talk = showTalk(this.frame, {
          text: l.text, framedPortrait: portrait,
          onOk: () => { this.talk = undefined; g.audio.stopSpeech(); i++; if (i < lines.length) void show(); },
        });
        void Voices.load(g).then(v => { if (this.talk) v.say(g, sec!, l, ensureHero(g)); });
      };
      void show();
    } else if (name === "gate") {
      const st = this.ctx.st;
      if (town === 1 && !getVar(st, V_M10_TAKEN)) {
        const line = this.texts.pick("plagatguard", ensureHero(g))[0];
        const guard = line?.text ?? "Sorry, but you can't leave the town.";
        if (line) void Voices.load(g).then(v => { if (this.talk) v.say(g, "plagatguard", line, ensureHero(g)); });
        void this.portraitOf(line?.npc ?? 97).then(portrait => {
          if (this.root.destroyed || this.talk) return;
          this.talk = showTalk(this.frame, { text: guard, framedPortrait: portrait, onOk: () => { this.talk = undefined; g.audio.stopSpeech(); } });
        });
        return;
      }
      leaveTown(st, town);
      g.state.autosave("saindo da cidade");
      this.nav.go("globalmap");
    }
  }

  /** retrato 88×108 do morador (assets/ui/talk/npc<N>.webp); undefined se não houver */
  private async portraitOf(npc: number): Promise<Texture | undefined> {
    const t = await loadTexOr(this.game, `assets/ui/talk/npc${npc}.webp`);
    return t === Texture.EMPTY ? undefined : t;
  }

  private closeModal(): void { this.modal?.destroy({ children: true }); this.modal = undefined; this.game.audio.stopSpeech(); }

  private toggleMenu(): void {
    if (this.tip) return;
    if (this.modal) { this.closeModal(); return; }
    // menu do jogo original (ui/gamemenu.ts): Save/Load/Options/Sound/Return/Exit
    this.modal = openGameMenuIn(this.game, this.root, () => { this.modal = undefined; });
  }

  private showFailure(r: MissionResult): void {
    const text = r.outcome === "fail" ? "You were defeated. Rest at the town and try again." : "You returned to town.";
    this.modal = showModal(this.root, { title: r.outcome === "fail" ? "Mission Failed" : "Back in Town", text, buttons: [{ label: "Ok", onClick: () => { this.closeModal(); this.openTip(); } }] });
  }

  override update(dtMs: number): void {
    const dt = dtMs / 1000;
    for (const a of this.anims) {
      if (!a.anim) continue;
      a.anim.update(dtMs);
      const seq = a.seqs[a.seq];
      a.sprite.texture = seq.frames[Math.max(0, Math.min(seq.frames.length - 1, a.anim.frame))];
    }
    this.amb?.update(dtMs);
    this.cartSounds();
    // mouse parado na taverna / estátua de Plagat: o som se repete a cada volta da animação (medido: Point a cada 1,36 s; Stars a cada 1,23 s)
    const hn = this.regions.get(this.hover)?.name;
    if (this.town?.art === "base" && (hn === "inn" || hn === "statue") && !this.modal && !this.tip && !this.talk) {
      this.hoverRepeat += dtMs;
      const period = hn === "inn" ? 1360 : 1230;
      if (this.hoverRepeat >= period) { this.hoverRepeat -= period; this.sfx(hn === "inn" ? "townInnHover" : "townStars"); }
    }
    this.updateBirds(dt);
    for (const [id, h] of this.hili) {
      const want = id === this.hover && !this.modal && !this.tip && !this.talk ? 1 : 0;
      h.alpha = want;   // original: o realce acende e apaga no mesmo quadro (town_hover_*, sequência de 40 ms)
    }
  }

  /** Carroça de Plagat (0x4cb05d): a cada quadro da animação em curso, o ajudante "toca se ocioso" do som do quadro (medido: variantes 0/1/2). */
  private cartSounds(): void {
    const a = this.cartAnim;
    if (!a?.anim || !a.anim.playing) return;
    const f = a.anim.frame, v = this.cartVariant;
    if (f === 14 || (v === 1 && f === 8)) this.sfx("townHorse2");
    if (v === 2 && f === 1) this.sfx("townHorse");
  }

  private updateBirds(dt: number): void {
    const b = this.birds;
    if (!b) return;
    if (!b.sprite.visible) {
      b.wait -= dt;
      if (b.wait > 0) return;
      b.flight = Math.floor(Math.random() * b.flights.length);
      b.pos = 0; b.t = 0; b.sprite.visible = true;
      if (this.town.art === "base") this.sfx(Math.random() < 0.5 ? "townBirds" : "townBirds2");   // bando: birds1/birds2 (exe 0x4caaed)
    }
    const f = b.flights[b.flight];
    b.t += dt;
    while (b.t >= 1 / b.fps) { b.t -= 1 / b.fps; b.pos++; }
    if (b.pos >= f.cells.length) { b.sprite.visible = false; b.wait = 5 + Math.random() * 12; return; }
    const c = f.cells[b.pos];
    if (!c) { b.sprite.texture = Texture.EMPTY; return; }
    b.sprite.texture = (f.cache[b.pos] ??= new Texture({ source: f.tex.source, frame: new Rectangle(c[0], 0, c[1], c[2]) }));
    b.sprite.position.set(b.x + c[3], b.y + c[4]);
  }

  override exit(): void {
    this.loopVoice?.stop();
    this.removeKey?.();
    this.tip?.close();
    this.talk?.close();
    this.game.audio.stopSpeech();
    this.hint?.hide();
    this.restoreCursor?.();
  }
}

