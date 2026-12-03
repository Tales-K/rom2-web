/**
 * Os ids das unidades do servidor (u16 em unidade+4). As do mapa: 0x52b281 põe +4 = +8 (o id do .alm) + 0x6000. As dinâmicas (herói,
 * companheiros, invocadas, criadas pelo script; 0x52b246 e os chamadores de 0x4f8d90) tiram o menor id livre do mapa de bits global
 * [0x6c9628] (0xc00 bytes = 0x6000 ids; o id 0 fica ocupado), e o devolvem quando o objeto some: Corpse_Decay 0x5110b8 (corpo desfeito,
 * tipo +0x4a < 2), 0x52b459 (a unidade sai da lista com tipo > 1), Server_InnNpcCreate 0x4f312a (os companheiros anteriores) e os
 * destrutores 0x5200bd/0x52a7fc. A carga de um save (0x52cf8d) volta a marcar o id de cada objeto. O mapa fica em `WorldRec.idBits`.
 *  - 0x4f8cc9 (zera; id 0 ocupado), 0x4f8cec (marca), 0x4f8d3d (libera), 0x4f8d90 (o menor livre, marcado)
 */
import type { WorldRec } from "./types";

/** 0x4f8cc9: memset do mapa de bits e o id 0 ocupado (a troca de mapa: 0x4eb356/0x4ec732). */
export function fn_0x4f8cc9(wd: WorldRec): void {
  wd.idBits.fill(0);
  wd.idBits[0] = 1;
}

/** 0x4f8cec (cdecl; id u16): marca o id (só abaixo de 0x6000). */
export function fn_0x4f8cec(wd: WorldRec, param_1: number): void {
  const id = param_1 & 0xffff;
  if (id < 0x6000) wd.idBits[id >> 5] = (wd.idBits[id >> 5]! | (1 << (id & 0x1f))) >>> 0;
}

/** 0x4f8d3d (cdecl; id u16): libera o id (só abaixo de 0x6000). */
export function fn_0x4f8d3d(wd: WorldRec, param_1: number): void {
  const id = param_1 & 0xffff;
  if (id < 0x6000) wd.idBits[id >> 5] = (wd.idBits[id >> 5]! & ~(1 << (id & 0x1f))) >>> 0;
}

/** 0x4f8d90: o primeiro dword não cheio, o primeiro bit livre nele; marca e devolve o id (u16). */
export function fn_0x4f8d90(wd: WorldRec): number {
  let local_c = 1;
  let sVar2 = 0;
  let local_8 = 0;
  while (wd.idBits[local_8] === 0xffffffff) local_8++;
  for (; (wd.idBits[local_8]! & local_c) !== 0; local_c = local_c << 1) sVar2++;
  const uVar1 = ((local_8 << 5) + sVar2) & 0xffff;
  fn_0x4f8cec(wd, uVar1);
  return uVar1;
}
