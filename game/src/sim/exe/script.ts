/**
 * Porta dos valores e ações do script que leem ou escrevem os efeitos de magia do exe (despachantes 0x574955 e 0x574f3f; o resto do
 * script vive em game/src/script):
 *   0x5777d3 valor 0x19 "Spell on Tile": a vaga `camada` das áreas do registro de ocupação da célula (0x55a82c) ≠ 0;
 *   0x577857 valor 0x1a "Spell on Unit": o bit 1 << magia do +0x144 da unidade;
 *   0x578696 ação 0x1d "Tile Spell Duration": nas 6 vagas da célula, a área da magia (+0xc) passa a ter +0x50 = duração;
 *   0x57871f ação 0x1e "Unit Spell Duration": na lista +0x20 da unidade, o efeito da magia (+0xc) passa a ter +0x42 = duração.
 * Os parâmetros vêm do registro da ação/valor (+8 + 4·k); a unidade já resolvida (+0x5c).
 */
import { fn_0x55a82c } from "./spells";
import type { UnitRec, WorldRec } from "./types";

/** 0x5777d3 (thiscall; valor): 1 se a vaga `layer` das áreas da célula (x, y) tem objeto, senão 0 (também sem registro na célula). */
export function scriptSpellOnTile(wd: WorldRec, x: number, y: number, layer: number): number {
  const iVar1 = fn_0x55a82c(wd.map, ((((x << 16) >> 16) + ((y << 16) >> 16) * 0x100) & 0xffff));
  if (iVar1 === 0) return 0;
  return wd.map.u32((iVar1 + (layer | 0) * 4) | 0) === 0 ? 0 : 1;
}

/** 0x577857 (thiscall; valor): 1 se o +0x144 da unidade tem o bit `1 << (magia & 0x1f)` (byte da magia). */
export function scriptSpellOnUnit(u: UnitRec, spell: number): number {
  return ((u.effects >>> 0) & ((1 << ((spell & 0xff) & 0x1f)) >>> 0)) === 0 ? 0 : 1;
}

/** 0x578696 (thiscall; ação): x +8, y +0xc, magia +0x10, duração +0x14. Nas 6 vagas da célula, a área cujo +0xc (u16) é a magia
 *  recebe +0x50 = a duração (short). */
export function scriptTileSpellDuration(wd: WorldRec, x: number, y: number, spell: number, duration: number): void {
  const iVar1 = fn_0x55a82c(wd.map, ((((y << 16) >> 16) * 0x100 + ((x << 16) >> 16)) & 0xffff));
  if (iVar1 === 0) return;
  for (let local_c = 0; local_c < 6; local_c++) {
    const a = wd.map.u32(iVar1 + local_c * 4) >>> 0;
    if (a !== 0 && (wd.spellObjAt(a).fc & 0xffff) === (spell >>> 0)) wd.spellObjAt(a).f50 = (duration << 16) >> 16;
  }
}

/** 0x57871f (cdecl; ação): magia +8, duração +0xc, unidade +0x5c. Cada efeito da lista +0x20 da unidade cujo +0xc (u16) é a magia
 *  recebe +0x42 = a duração (u16). Sem limite nem filtro do +0x3d. */
export function scriptUnitSpellDuration(wd: WorldRec, u: UnitRec, spell: number, duration: number): void {
  for (const a of u.fx.values()) {
    const e = wd.payloadAt(a);
    if ((e.fc & 0xffff) === (spell >>> 0)) e.f42 = duration & 0xffff;
  }
}
