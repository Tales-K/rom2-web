import type { Game } from "../core/game";
import type { Line, Texts } from "./common";
import { innPatrons } from "../campaign/engine";
import type { CampaignData, CampaignState, InnPatron } from "../campaign/types";
import { innCardOrder, innSpriteName } from "./innview";

/**
 * Quem aparece na taverna: regras do Scenario.dll (campaign/engine.ts:innPatrons — ScenarioEnterInn, DLL 0x1000286b), na ordem dos
 * cartões do original: mercenários primeiro, depois conversas e ofertas (town/innview.ts, notes/inn-npcs.md).
 */
export interface Patron {
  npc: number;
  /** nome curto (falas, registros); o painel usa `title` */
  name: string;
  /** linhas do nome no painel verde (campaign.json npcs[].innTitle): ["Igles"], ["Mercenary", "Crossbowman"], ["", "Druid"] */
  title: string[];
  kind: "quest" | "chat" | "merc";
  /** faixa assets/ui/inn/units/<sprite>.webp (graphics/interface/inn/Unit<tipo> | HeroFighter | HeroMage; npcs[].portrait) */
  sprite: string;
  /** missão oferecida (kind === "quest") */
  mission?: number;
  /** seção de town.json com a conversa (npc<N>talk<M> / npc<n>about) */
  talk?: string;
  acceptSection?: string;
  rejectSection?: string;
  /** frequentador do motor (código da taverna) */
  src: InnPatron;
}

/** Retratos que a taverna pode usar (pré-carregamento): os de campaign.json `npcs[].portrait`. */
export function patronSprites(data?: CampaignData): string[] {
  const s = new Set<string>(["unit15", "unit1", "unit24"]);
  for (const n of Object.values(data?.npcs ?? {})) if (n.portrait) s.add(innSpriteName(n.portrait));
  return [...s];
}

export function buildPatrons(game: Game, texts: Texts, st: CampaignState, data: CampaignData, town: number): Patron[] {
  const hero = game.state.hero!;
  return innCardOrder(innPatrons(st, data, town).map(p => {
    const merc = p.kind === 1 || p.kind === 2;
    const def = data.npcs[String(p.npc)];
    const title = def?.innTitle?.length ? [...def.innTitle] : [texts.npcName(p.npc, hero)];
    return {
      npc: p.npc, name: title.filter(Boolean).join(" ") || texts.npcName(p.npc, hero), title,
      kind: p.kind === 3 ? "quest" : merc ? "merc" : "chat", sprite: innSpriteName(p.portrait), mission: p.mission,
      talk: p.textKey, acceptSection: p.acceptKey, rejectSection: p.rejectKey, src: p,
    } satisfies Patron;
  }));
}

export type { Line };
