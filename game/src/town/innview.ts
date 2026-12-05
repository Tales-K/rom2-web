/**
 * Regras de APRESENTAÇÃO da taverna conferidas no original (frente MERCS, 19/10 — notes/inn-npcs.md). Puro (sem Pixi), testado em
 * src/campaign/test/inn.ts.
 *
 * - Ordem dos cartões: o exe separa os códigos de ScenarioEnterInn em duas listas (tipo 1/2 = mercenários -> `+0xc0`, os demais -> `+0xe8`,
 *   exe 0x49af6c) e desenha os mercenários PRIMEIRO; dentro de cada lista vale a ordem do DLL.
 * - Retrato: `inn\Unit<tipo>` da unidade criada pelo servidor (template 10000+10n[+estágio/10−2] ou n, exe 0x4f312a / 0x499783); grupo
 *   (npc 21..30: Igles, Dina) = `HeroFighter`/`HeroMage`. Vem pronto em campaign.json `npcs[].portrait` (tools/data/campaign.py).
 * - Posição: 6 cartões por fileira a partir de (176, 416) do quadro 640x480, passo 48; a 7ª em diante numa fileira ACIMA (y − 64·fileira)
 *   (refs/original/inn_druids_60m.png: 7 frequentadores).
 * - Cartão escolhido gira pelos 8 quadros a cada 125 ms (exe 0x4980ad `cmp 0x7d`, índice (i+1) % n); os outros ficam parados no quadro em
 *   que estavam (não voltam ao 0) e NÃO são escurecidos (brilho igual nas capturas).
 * - Nome no painel verde: `npcs[].innTitle` = [npcnames[n−1]] ou, com a linha vazia, ["Mercenary", tipo] (humano) / ["", tipo] (monstro).
 *   Regra do exe (ficha da unidade 0x46aa1d, a mesma da missão): nome (+0xec) não vazio → linhas +0xec / +0xf8 (o nome do mapa partido
 *   no "|", ou npcnames[npc−1] por 0x40d9b2); vazio → linha 2 = unitname[tipo] e, se `flags & 0x11` (humano/grupo), linha 1 =
 *   main.txt 84 "Mercenary" quando o dono NÃO é hostil (bit 1 da diplomacia, 0x41e830) ou 83 "Enemy" quando é e o tipo < 0x40.
 *   Na taverna ninguém é hostil, então a regra observada vale inteira.
 */

export const INN_CARD = { x0: 176, y0: 416, step: 48, rowStep: 64, perRow: 6, w: 48, h: 64 } as const;
/** ms por quadro do cartão escolhido (exe 0x4980ad: troca quando passaram MAIS de 125 ms). */
export const INN_CARD_FRAME_MS = 125;

/** Posição (quadro 640x480) do k-ésimo cartão. */
export function innCardPos(k: number): { x: number; y: number } {
  const row = Math.floor(k / INN_CARD.perRow);
  return { x: INN_CARD.x0 + (k % INN_CARD.perRow) * INN_CARD.step, y: INN_CARD.y0 - row * INN_CARD.rowStep };
}

/** Mercenários primeiro, depois conversas/ofertas; ordem estável dentro de cada grupo. */
export function innCardOrder<T extends { kind: string }>(ps: readonly T[]): T[] {
  return [...ps.filter(p => p.kind === "merc"), ...ps.filter(p => p.kind !== "merc")];
}

/** Nome do sprite (assets/ui/inn/units/<nome>.webp) a partir de `npcs[].portrait`; sem retrato = unidade vazia do cliente, tipo 1 (exe 0x41d8bb). */
export function innSpriteName(portrait: string | null | undefined): string {
  const m = portrait?.match(/inn\/((?:unit\d+)|heromage|herofighter)\//i);
  return m ? m[1]!.toLowerCase() : "unit1";
}

/**
 * Retrato OVAL de frequentador MONSTRO (GAME_DIFFS #71; exe 0x494ec7 / 0x49505c..0x49510c, conferido em refs/original/innprobe_druids_60*):
 * unidade com `flags & 0x11 == 0` (monstro, catapulta) usa o bitmap `graphics\infowindow\<nome>.bmp` com
 * nome = InfoPicture do TIPO (tabela 0x622978, +0xf8; units.reg) + a "face" da unidade (+0x28) quando > 1:
 *   druida mercenária/680 (face 4) -> druid4, 681 (face 7) -> druid7, troll (face 3) -> troll3, orc bom (1) -> goodorc, catapulta -> catapult1.
 * Humanos (flags 0x10/0x1) usam a boneca (HumanBack + equipamento). O bitmap 160×240 entra 1:1 em (11,240) do quadro 640×480.
 */
export function innInfoPicture(infoPicture: string | null | undefined, face: number | null | undefined): string | undefined {
  if (!infoPicture) return undefined;
  return (infoPicture + ((face ?? 0) > 1 ? String(face) : "")).toLowerCase();
}

/** Posição (quadro 640x480) do retrato do frequentador (moldura oval à esquerda, 160×242). */
export const INN_PATRON_PORTRAIT = { x: 11, y: 240 } as const;

/** Linhas do nome no painel (campaign.json `innTitle`); sem dado, o mesmo fallback do original para humanos. */
export function innTitleLines(title: readonly string[] | null | undefined, typeName = ""): [string, string] {
  if (title && title.length) return [title[0] ?? "", title[1] ?? ""];
  return ["Mercenary", typeName];
}

/**
 * Relógio do giro do cartão escolhido: devolve o novo quadro (ou o mesmo) após `dtMs`. O período médio é 125 ms em qualquer taxa de
 * quadros: o resto passa para o próximo quadro (refs/original/inn_seq, inn_kaarg_seq, inn_druids_seq: 31 trocas em 47 intervalos de
 * 83 ms = 125,8 ms; zerando o acumulado o nosso trocava a cada 166 ms nas capturas de 83 ms e a cada 133 ms a 60 quadros/s).
 */
export class CardSpin {
  private acc = 0;
  /** `frame` atual de um sprite de `n` quadros; devolve o próximo quando passaram mais de 125 ms. */
  step(frame: number, n: number, dtMs: number): number {
    this.acc += dtMs;
    if (this.acc <= INN_CARD_FRAME_MS || n <= 1) return frame;
    this.acc = Math.min(this.acc - INN_CARD_FRAME_MS, INN_CARD_FRAME_MS);
    return (frame + 1) % n;
  }
}
