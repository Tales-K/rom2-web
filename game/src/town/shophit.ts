import type { Game } from "../core/game";
import { RegionSet, type RectLTRB, type RegionDef } from "../ui/hitmap";

/**
 * Áreas clicáveis/dica da loja, lidas do allods2.exe (tools/refcap/shop_hit_extract.py → assets/ui/shop/hit.json; método em notes/hitareas.md).
 * Retângulos em coordenadas do quadro 640×480; a prioridade segue a ordem de teste do exe (prateleiras 0..3, depois o lojista; setas antes das
 * células). `text` = índice de main.txt da etiqueta (string "8|9" = alterna por estado).
 */
export interface ShopRegion extends RegionDef { group: string; text?: number | string; kind?: string; note?: string }
interface HitJson { common: ShopRegion[]; towns: Record<string, { scene_window: number[]; scene: ShopRegion[] }> }

export type ShopTownKey = "plagat" | "kaarg" | "druids";

export async function loadShopHit(game: Game, town: ShopTownKey): Promise<RegionSet<ShopRegion>> {
  const j = await game.data.getJson<HitJson>("assets/ui/shop/hit.json");
  const t = j.towns[town];
  return new RegionSet<ShopRegion>([...t.scene, ...j.common].map(r => ({ ...r, rects: r.rects as RectLTRB[] })));
}
