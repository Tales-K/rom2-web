/**
 * Gancho de QA SOMENTE-LEITURA para o fuzzer (tools/fuzz): `window.__qa`. Só é instalado no servidor de desenvolvimento
 * (`import.meta.env.DEV`, ver main.ts), nunca no build de produção. Não altera o jogo: lê o estado e devolve cópias simples (JSON).
 *
 *   __qa.state()    estado resumido: cena, quadro, janelas abertas, nº de objetos Pixi, cursor, herói/ouro, e `mission` (MissionScene.qaState)
 *   __qa.targets()  objetos interativos visíveis e não cobertos (centro em px do quadro 1024x768) para o "macaco" clicar
 *   __qa.saveSlot / loadSlot   par usado pelo teste "salvar e carregar não muda o estado" (usa as mesmas funções da interface)
 *   __qa.poke(o)    ÚNICO gancho que escreve: vida/mana do herói e teletransporte perto de um inimigo (ação 'poke' do fuzzer)
 *   __qa.freezeNext  se true, a próxima MissionScene a ficar pronta entra pausada (o fuzzer compara o estado antes de despausar)
 */
import type { Container } from "pixi.js";
import type { Game } from "../core/game";
import { modalDepth, modalOpen } from "./modal";
import { loadSlotAndGo } from "./saveui";

interface QaScene { qaState?: () => Record<string, unknown>; qaSummary?: () => unknown; qaSave?: (slot: number) => unknown; qaFreeze?: (on: boolean) => void; qaPoke?: (o: Record<string, unknown>) => unknown; }

export interface QaHook {
  version: number;
  freezeNext: boolean;
  state(): Record<string, unknown>;
  targets(): { x: number; y: number; w: number; h: number; label: string; z: number }[];
  hitLabel(x: number, y: number): string;
  countNodes(): number;
  saveSlot(slot: number): unknown;
  loadSlot(slot: number): boolean;
  summary(): unknown;
  freeze(on: boolean): void;
  poke(o: Record<string, unknown>): unknown;
}

export function installQa(game: Game): void {
  let frame = 0, lastFrameAt = performance.now();
  game.app.ticker.add(() => { frame++; lastFrameAt = performance.now(); });
  const sceneObj = (): QaScene | undefined => (game.scenes as unknown as { current?: QaScene }).current;
  const sceneInfo = () => game.scenes as unknown as { name: string; switching: boolean; pending?: unknown };

  const countNodes = (): number => {
    let n = 0;
    const walk = (c: Container) => { n++; for (const k of c.children) walk(k as Container); };
    walk(game.app.stage);
    return n;
  };

  const labelOf = (o: Container): string => {
    const own = (o as unknown as { label?: string }).label;
    const txt = (o as unknown as { text?: string }).text;
    return `${o.constructor.name}${own ? `:${own}` : ""}${typeof txt === "string" && txt ? `"${txt.slice(0, 20)}"` : ""}`;
  };

  const effectivelyVisible = (o: Container): boolean => {
    for (let p: Container | null = o; p; p = p.parent as Container | null) if (!p.visible || p.alpha <= 0 || p.renderable === false) return false;
    return true;
  };

  const hit = (x: number, y: number): Container | null => {
    const ev = game.app.renderer.events as unknown as { rootBoundary?: { rootTarget: unknown; hitTest(x: number, y: number): Container | null } };
    try {
      const b = ev.rootBoundary;
      if (!b) return null;
      b.rootTarget = (game.app.renderer as unknown as { lastObjectRendered: unknown }).lastObjectRendered ?? game.app.stage;   // o Pixi só define isto ao tratar um evento do mouse
      return b.hitTest(x, y) ?? null;
    } catch { return null; }
  };

  const targets = () => {
    const out: { x: number; y: number; w: number; h: number; label: string; z: number }[] = [];
    let z = 0;
    const walk = (c: Container) => {
      z++;
      if (!c.visible || c.alpha <= 0) return;
      const mode = (c as unknown as { eventMode?: string }).eventMode;
      if ((mode === "static" || mode === "dynamic") && effectivelyVisible(c)) {
        let b: { x: number; y: number; width: number; height: number } | undefined;
        try { b = c.getBounds().rectangle; } catch { /* sem limites */ }
        if (b && b.width >= 4 && b.height >= 4 && b.width * b.height < 1024 * 768 * 0.6) {
          const cx = Math.round(b.x + b.width / 2), cy = Math.round(b.y + b.height / 2);
          if (cx >= 0 && cy >= 0 && cx < 1024 && cy < 768) {
            const top = hit(cx, cy);
            let ok = false;
            for (let p: Container | null = top; p; p = p.parent as Container | null) if (p === c) { ok = true; break; }
            if (ok) out.push({ x: cx, y: cy, w: Math.round(b.width), h: Math.round(b.height), label: labelOf(c), z });
          }
        }
      }
      for (const k of c.children) walk(k as Container);
    };
    walk(game.app.stage);
    return out;
  };

  const heroInfo = () => {
    const h = game.state.hero;
    if (!h) return null;
    return {
      name: h.name, cls: h.heroClass, sex: h.sex, gold: h.gold,
      inventory: (h.inventory ?? []).map(e => [e.id, e.count ?? 1]),
      equipment: { ...(h.equipment ?? {}) },
      spells: [...(h.spells ?? [])],
    };
  };

  const qa: QaHook = {
    version: 1,
    freezeNext: false,
    state() {
      const si = sceneInfo();
      const canvas = game.app.canvas;
      const sc = sceneObj();
      let mission: unknown = null;
      try { mission = sc?.qaState?.() ?? null; } catch (e) { mission = { qaError: String(e) }; }
      return {
        t: performance.now(), frame, sinceFrame: performance.now() - lastFrameAt,
        scene: si.name, switching: si.switching, pending: !!si.pending,
        modal: modalOpen(), modalDepth: modalDepth(), nodes: countNodes(),
        css: canvas.style.cursor, cssComputed: getComputedStyle(canvas).cursor,
        hero: heroInfo(), settings: JSON.stringify(game.state.settings),
        mission,
      };
    },
    targets,
    hitLabel(x, y) { const o = hit(x, y); return o ? labelOf(o) : ""; },
    countNodes,
    saveSlot(slot) { return sceneObj()?.qaSave?.(slot) ?? null; },
    loadSlot(slot) { return loadSlotAndGo(game, slot); },
    summary() { return sceneObj()?.qaSummary?.() ?? null; },
    freeze(on) { sceneObj()?.qaFreeze?.(on); },
    poke(o) { return sceneObj()?.qaPoke?.(o) ?? null; },
  };
  (window as unknown as { __qa: QaHook }).__qa = qa;
}
