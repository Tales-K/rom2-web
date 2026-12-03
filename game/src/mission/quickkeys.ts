/**
 * Atalhos de magia e de item nas teclas F4..F12 (9 posições, gravadas no personagem: `HeroState.quickKeys`).
 * README: Ctrl+<F4..F12> define o atalho de magia (a magia sob o ponteiro no livro aberto), Shift+<F4..F12> o de item (o item sob o ponteiro
 * na mochila), <F4..F12> usa o atalho. Exe 0x40ca16 (as posições ficam em jogo+0x4dc, 12 bytes cada: tipo 1 = magia, 2 = item; id) e o tratador
 * 0x417 do livro (0x4c72f5): ao gravar, a mesma magia/item sai das outras posições (a mesma coisa só ocupa um atalho). Sem PixiJS.
 */
export const QUICK_SLOTS = 9;
export type QuickKind = "spell" | "item";
export type QuickSlot = { kind: QuickKind; id: string } | null;

export function normalizeQuick(v: unknown): QuickSlot[] {
  const out: QuickSlot[] = Array.from({ length: QUICK_SLOTS }, () => null);
  if (!Array.isArray(v)) return out;
  for (let i = 0; i < QUICK_SLOTS; i++) {
    const s = v[i] as { kind?: unknown; id?: unknown } | null | undefined;
    if (s && (s.kind === "spell" || s.kind === "item") && (typeof s.id === "string" || typeof s.id === "number")) out[i] = { kind: s.kind, id: String(s.id) };
  }
  return out;
}

/** grava `kind:id` na posição `i` (0..8) e tira das outras; devolve a lista nova */
export function setQuick(slots: readonly QuickSlot[], i: number, kind: QuickKind, id: string): QuickSlot[] {
  const out = normalizeQuick(slots);
  if (i < 0 || i >= QUICK_SLOTS) return out;
  for (let k = 0; k < QUICK_SLOTS; k++) if (out[k] && out[k]!.kind === kind && out[k]!.id === id) out[k] = null;
  out[i] = { kind, id };
  return out;
}
