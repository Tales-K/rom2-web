import type { ItemDef } from "./items";
import { buildSpell, parseEffects, type SpellJsonLike } from "../sim/spells";
import { baseItemId, enchantOf } from "../sim/itemkey";

/**
 * Etiqueta de um item como o original a monta (FUN_0043901f, a mesma da faixa 0x4b14d4, da boneca 0x495bfd, da taverna 0x4995da e da
 * grade/mesa da loja; conferida em refs/original/shop_hover_grid0, shop_hover_weapon, shop_mage_shelf3 e shop_mage_shelf3_cell3): o nome e,
 * para cada modificador da lista do item, uma linha com o nome de stats.txt. SEM peso e SEM preço (o preço fica na plaqueta da célula).
 *  - modificador comum: "#%s %+d" ("Defense +3", "Attack +10"); Health/Mana Regeneration (8, 0xb) ganham "%" ("+100%");
 *  - dano (0xd, 0x2c..0x30): "#%s %d" + "-%d" ("Damage 3-4"); alcance 0x26: "#%s %d";
 *  - 0x29/0x2a (pergaminho, livro): " %s %s%s" na MESMA linha do nome com main.txt 90 "of" e spell.txt ("Scroll of Ice Missile");
 *  - 0x32 (a magia do pergaminho com o poder): "#%s: %d-%d" Damage (118), "#%s: %d" Range (123, só se ≠ 0), "#%s: %5.1f" Duration (124).
 * A lista de modificadores do cliente não existe aqui: ela é refeita dos campos do items.json na ordem observada (dano, ataque, defesa,
 * absorção). Os cajados (arma de classe 0xd/0xe) só têm o preço no itemname.pkt: nenhuma linha de base.
 * Encantado (chave "id#m…", sim/itemkey.ts): depois das linhas de base, "Magic:" (0x33, main.txt 189; fora da classe 0xe) e um modificador
 * por efeito, como o servidor os manda (0x5241bf: tipo e o byte baixo de +0x40; 0x29 com o par 0x32 = +0x42, o poder; dano com o par de
 * +0x41): 0x29 "#%s %s%s" = "casts <magia>" (main 92); 0x32 = as linhas da magia no poder ("Damage: a-b" se tem dano, "Range: n" com o
 * alcance do item +0x54 fora dos pergaminhos, "Duration"); dano "Name a-b" (b = a + o byte de +0x41); 0x26 "Range n"; os demais "Name +v"
 * (o byte sem sinal; "%" em 8 e 0xb). [est] o alcance das armas só acima de 1 (a adaga de alcance 1 não mostra), os efeitos de magia que não são dano/alcance/
 * duração (0xb6..0xbb: Speed, Resistance, Sight, rays, probabilidades) e o nome dos efeitos de poção fora de stats.txt (absorbtion).
 */
const STAT_NAME: Record<string, string> = {
  body: "Body", mind: "Mind", reaction: "Agility", agility: "Agility", spirit: "Spirit", health: "Health", maxhealth: "Max Health",
  healthregeneration: "Health Regeneration", mana: "Mana", maxmana: "Max Mana", manaregeneration: "Mana Regeneration", tohit: "Attack",
  defence: "Defense", defense: "Defense", absorbtion: "Absorption", absorption: "Absorption", speed: "Speed", sight: "Sight",
  scanrange: "Sight", protectionfire: "Protection from Fire", protectionwater: "Protection from Water", protectionair: "Protection from Air",
  protectionearth: "Protection from Earth", protectionastral: "Protection from Astral",
};
/** stats 8 e 0xb: o "%" de DAT_005f0400 depois do valor */
const PERCENT = new Set(["healthregeneration", "manaregeneration"]);

const signed = (v: number) => (v >= 0 ? `+${v}` : String(v));

/** stats.txt por índice (a tabela 0x621440 que FUN_0043901f usa para o nome do modificador); "" = sem linha */
const STATS_TXT = ["", "", "Body", "Mind", "Agility", "Spirit", "Health", "Max Health", "Health Regeneration", "Mana", "Max Mana",
  "Mana Regeneration", "Attack", "Damage", "Damage", "Defense", "Absorption", "Speed", "Turning Speed", "Sight", "(unused)",
  "Protection from Fire", "Protection from Water", "Protection from Air", "Protection from Earth", "Protection from Astral", "(unused)",
  "Blade Skill", "Axe Skill", "Bludgeon Skill", "Pike Skill", "Shooting Skill", "(unused)", "Fire Skill", "Water Skill", "Air Skill",
  "Earth Skill", "Astral Skill", "Range", "Magic Lore", "Creature Lore", "of ...", "casts ...", "Damage", "Fire Damage", "Water Damage",
  "Air Damage", "Earth Damage", "Astral Damage", "Damage"];
const DAMAGE_TYPES = new Set([0xd, 0x2c, 0x2d, 0x2e, 0x2f, 0x30]);

export interface ItemDescExtra {
  /** id da magia do livro (chave "<id>#<magia>") */
  bookSpell?: number;
}

export function itemDescLines(it: ItemDef, spells: Record<string, SpellJsonLike> | undefined, extra: ItemDescExtra = {}): string[] {
  const spellOf = (id: number | undefined) => (id === undefined ? undefined : spells?.[String(id)]);
  // 0x29/0x2a: " of <magia>" na linha do nome (livro: o nome base do item, sem a magia que a loja põe entre parênteses)
  const book = extra.bookSpell !== undefined ? spellOf(extra.bookSpell) : undefined;
  const scroll = it.kind === "scroll" && it.spell !== undefined ? spellOf(it.spell) : undefined;
  let name = it.name;
  if (book) name = `${it.baseName ?? it.name.replace(/\s*\(.*\)$/, "")} of ${book.name ?? ""}`;
  else if (scroll) name = `${it.name} of ${scroll.name ?? it.spellName ?? ""}`;
  const L = [name];
  const base = Number(baseItemId(it.id)) & 0xffff, cls = (base >> 8) & 15;
  const staff = it.kind === "weapon" && cls === 1 && ((base & 0x1f) === 0xd || (base & 0x1f) === 0xe);
  if (it.damage && (it.damage[0] || it.damage[1])) L.push(`Damage ${it.damage[0]}-${it.damage[1]}`);
  if (it.kind === "weapon" && !staff && (it.range ?? 0) > 1) L.push(`Range ${it.range}`);
  if (it.toHit) L.push(`Attack ${signed(it.toHit)}`);
  if (it.defense) L.push(`Defense ${signed(it.defense)}`);
  if (it.absorption) L.push(`Absorption ${signed(it.absorption)}`);
  const en = enchantOf(it.id);
  if (en) {
    if (cls !== 0xe) L.push("Magic:");
    for (const [t, v] of en.effects) {
      const b = v & 0xff, name = STATS_TXT[t] ?? "";
      if (t === 1) continue;
      if (t === 0x29) {
        const sj = spellOf(b);
        L.push(`casts ${sj?.name ?? ""}`);
        if (sj) {   // o par 0x32 (o poder em +0x42)
          const sp = buildSpell(b, sj, (v >> 16) & 0xff);
          if (sp.max > 0 && sp.kind !== "shield") L.push(`Damage: ${sp.min}-${sp.max}`);
          L.push(`Range: ${it.range ?? 0}`);
          if (Number(sj.duration ?? 0) > 0) L.push(`Duration: ${sp.duration.toFixed(1).padStart(5)}`);
        }
      } else if (DAMAGE_TYPES.has(t)) { if (name) L.push(`${name} ${b}-${b + ((v >> 8) & 0xff)}`); }
      else if (t === 0x26) { if (name) L.push(`${name} ${b}`); }
      else if (name) L.push(`${name} +${b}${t === 8 || t === 0xb ? "%" : ""}`);
    }
  }
  if (scroll && it.spell !== undefined) {
    const s = buildSpell(it.spell, scroll, it.spellPower ?? 0);
    if (s.max > 0 && s.kind !== "shield") L.push(`Damage: ${s.min}-${s.max}`);
    if (s.range > 0) L.push(`Range: ${s.range}`);
    if (Number(scroll.duration ?? 0) > 0) L.push(`Duration: ${s.duration.toFixed(1).padStart(5)}`);
  } else if (it.kind === "potion" || it.kind === "quest") {
    for (const e of parseEffects(it.desc)) {
      const n = STAT_NAME[e.stat];
      if (n) L.push(`${n} ${signed(e.value)}${PERCENT.has(e.stat) ? "%" : ""}`);
    }
  }
  return L;
}
