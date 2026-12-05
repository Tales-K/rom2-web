/**
 * Porta dos valores do script (0x574955: os tipos 1..0x1b fora as variáveis/constantes, que vivem no runtime) e das ações que leem ou
 * escrevem os efeitos de magia do exe (despachantes 0x574955 e 0x574f3f; o resto do
 * script vive em game/src/script):
 *   0x5777d3 valor 0x19 "Spell on Tile": a vaga `camada` das áreas do registro de ocupação da célula (0x55a82c) ≠ 0;
 *   0x577857 valor 0x1a "Spell on Unit": o bit 1 << magia do +0x144 da unidade;
 *   0x578696 ação 0x1d "Tile Spell Duration": nas 6 vagas da célula, a área da magia (+0xc) passa a ter +0x50 = duração;
 *   0x57871f ação 0x1e "Unit Spell Duration": na lista +0x20 da unidade, o efeito da magia (+0xc) passa a ter +0x42 = duração.
 * Os parâmetros vêm do registro da ação/valor (+8 + 4·k); a unidade já resolvida (+0x5c).
 */
import { fn_0x510089, fn_0x55a82c } from "./spells";
import type { PlayerRec, UnitRec, UnitTypeRec, WorldRec } from "./types";
import { gridChebyshevDist, mapObjSubCellCenter } from "./walk";
import { mapObjCellX, mapObjCellY } from "./path";
import { cheatCreateGold, fn_0x529ee5 } from "./sack";
import { fn_0x551edb, fn_0x553a87 } from "./wave";
import { fn_0x52b22a, unitRemoveFromCells, unitTeleportTo } from "./walk_action";
import {
  aiGroupCmdGuard, aiGroupCmdMove, aiGroupCmdSwarm2, aiGuardLoad, fn_0x56d4ba, fn_0x5708bc, fn_0x5708ff, fn_0x570946, fn_0x570b8b,
  fn_0x570cd5, fn_0x570d26, fn_0x5737ba,
} from "./orders";
import { fn_0x570c84 } from "./tasks";

// ------------------------------------------------------------------------------------- valores (0x574955; F5)
// A unidade do valor é a resolvida na carga (+0x5c; a segunda +0x68), a célula a do objeto de mapa +0x10 (0x54ffb0/0x54ffc0), e a
// distância a de Grid_ChebyshevDist (byte); as coordenadas do valor entram como byte ((char) do parâmetro). Morta = ação +0x54 = 0x10.

const DEAD = 0x10;
const cx = (u: UnitRec): number => u.mapObj.x & 0xff;
const cy = (u: UnitRec): number => u.mapObj.y & 0xff;

/** 0x576fc8 (valor 1 "Group unit count"): o nº de membros do grupo de IA (+0xc do CList, 0x44fc20 → 0x450800). */
export function scriptGroupCount(g: UnitTypeRec | undefined): number { return g ? g.members.count | 0 : 0; }

/** 0x577030 (valor 2 "Unit in box"): x1 ≤ x ≤ x2 e y1 ≤ y ≤ y2 com a célula da unidade, sem trocar os cantos. */
export function scriptUnitInBox(u: UnitRec, x1: number, y1: number, x2: number, y2: number): number {
  return x1 <= cx(u) && cx(u) <= x2 && y1 <= cy(u) && cy(u) <= y2 ? 1 : 0;
}

/** 0x5770d1 (valor 3 "Unit in circle"): Chebyshev da célula ao ponto ≤ raio. */
export function scriptUnitInCircle(u: UnitRec, x: number, y: number, r: number): number {
  return r < gridChebyshevDist(cx(u), cy(u), x & 0xff, y & 0xff) ? 0 : 1;
}

/** 0x576fef (valor 5 "Unit alive"): 0 com a ação 0x10 (morta), senão 1 — a caída (vida < 1, ação ≠ 0x10) está viva. */
export function scriptUnitAlive(u: UnitRec): number { return u.act === DEAD ? 0 : 1; }

/** 0x577268 (valor 6 "Distance between units"): 0xff se uma das duas está morta, senão Chebyshev. */
export function scriptUnitsDistance(a: UnitRec, b: UnitRec): number {
  return a.act === DEAD || b.act === DEAD ? 0xff : gridChebyshevDist(cx(a), cy(a), cx(b), cy(b));
}

/** 0x57714d (valor 7 "Distance from point to unit"): Chebyshev, viva ou morta, dentro ou fora de fase (a célula do objeto de mapa). */
export function scriptPointUnitDistance(u: UnitRec, x: number, y: number): number {
  return gridChebyshevDist(cx(u), cy(u), x & 0xff, y & 0xff);
}

/** 0x57745b (valor 0xf "Distance to nearest unit of player"): o menor Chebyshev das unidades dos grupos do jogador (+0x28; membros
 *  0x55f220/0x55f240) ao ponto, começando em 0xff. */
export function scriptNearestPlayerUnit(wd: WorldRec, p: PlayerRec | undefined, x: number, y: number): number {
  let best = 0xff;
  if (!p) return best;
  for (let gn = p.groups.head; gn; gn = gn.next) {
    const g = wd.groupsByAddr.get(gn.data >>> 0);
    if (!g) continue;
    for (let n = g.members.head; n; n = n.next) {
      const u = wd.map.unitAt(n.data);
      const d = gridChebyshevDist(cx(u), cy(u), x & 0xff, y & 0xff);
      if (d < best) best = d;
    }
  }
  return best;
}

/** 0x5771e4 (valor 8 "Player unit count"): quantos membros têm os grupos do jogador (+0x28; 0x55f220/0x55f240 nó a nó). */
export function scriptPlayerUnitCount(wd: WorldRec, p: PlayerRec): number {
  let n = 0;
  for (let gn = p.groups.head; gn; gn = gn.next) {
    const g = wd.groupsByAddr.get(gn.data >>> 0);
    if (g) for (let m = g.members.head; m; m = m.next) n++;
  }
  return n;
}

/** 0x577300 (valor 9 "Is unit attacking"): com a tarefa +0x1c4 → +8 = 5 (atacar), o +8 do alvo +0xc (o id do .alm de uma unidade do
 *  mapa: 0x52b281; a estrutura tem o seu no mesmo lugar); senão 0. */
export function scriptAttackTarget(wd: WorldRec, u: UnitRec): number {
  if ((u.ai.task & 0xff) !== 5) return 0;
  const a = u.ai.f0c >>> 0, s = wd.map.structs.get(a);
  return s && !wd.map.units.has(a) ? s.f08 | 0 : wd.map.unitAt(a).f08 | 0;
}

/** 0x577359 (valor 0xa "Diplomacy"): o byte da tabela do mundo +0xa8c4 [id(a) × 0x46 + id(b)] (ids +4 i16 dos jogadores) & 3. */
export function scriptDiplomacy(wd: WorldRec, a: PlayerRec, b: PlayerRec): number {
  return (wd.dipTable[8 + ((b.f04 << 16) >> 16) + ((a.f04 << 16) >> 16) * 0x46] ?? 0) & 3;
}

/** 0x5773aa / 0x5775b1 (valores 0xc e 0x11 "Item in inventory"): 1 se a mochila +0x7c tem o item com o id (short; 0x529ee5). */
export function scriptHasItem(wd: WorldRec, u: UnitRec, id: number): number {
  return u.f7c && fn_0x529ee5(wd, u.f7c, (id << 16) >> 16) !== 0 ? 1 : 0;
}

/** 0x577406 (valor 0xe "Sack at cell"): 1 se há saco na célula (x, y) (0x553a87, bytes), senão 0. */
export function scriptSackAt(wd: WorldRec, x: number, y: number): number {
  return fn_0x553a87(wd.map, x & 0xff, y & 0xff) === 0 ? 0 : 1;
}

/** 0x577527 (valor 0x10 "Item to point"): sem o item na mochila 0xff; com ele, o Chebyshev da célula da unidade ao ponto (viva ou morta). */
export function scriptItemToPoint(wd: WorldRec, u: UnitRec, id: number, x: number, y: number): number {
  if (scriptHasItem(wd, u, id) === 0) return 0xff;
  return gridChebyshevDist(cx(u), cy(u), x & 0xff, y & 0xff);
}

/** 0x57765c (valor 0x14 "Player building count"): as estruturas da lista [[0x6044c4]+0x7c] com dono +0x14 = o jogador e vida +0x42 > 0. */
export function scriptPlayerStructCount(wd: WorldRec, p: PlayerRec): number {
  let n = 0;
  for (const a of wd.structList.values()) {
    const s = wd.map.structAt(a);
    if ((s.owner?.addr ?? 0) === (p.addr >>> 0) && ((s.hp << 16) >> 16) > 0) n++;
  }
  return n;
}

/** 0x5776fd (valor 0x16 "Teleportation"): a unidade da célula (x, y) (Map_UnitAtCell) vai a (tx, ty) por Unit_TeleportTo 0x55a96c e o
 *  valor é 1; sem unidade, 0. O destino que não serve não a move e o valor continua 1. */
export function scriptTeleportation(wd: WorldRec, x: number, y: number, tx: number, ty: number): number {
  const a = fn_0x551edb(wd.map, ((((y << 16) >> 16) * 0x100 + ((x << 16) >> 16)) & 0xffff));
  if (a === 0) return 0;
  unitTeleportTo(wd.map, wd.map.unitAt(a), tx & 0xff, ty & 0xff);
  return 1;
}

/** 0x5778ad (valor 0x1b "Unit centered on tile"): 1 se a célula da unidade é (x, y) e ela está no centro dela (0x551383), senão 0. */
export function scriptCenteredOnTile(u: UnitRec, x: number, y: number): number {
  return cx(u) === (x >>> 0) && cy(u) === (y >>> 0) && mapObjSubCellCenter(u.mapObj) !== 0 ? 1 : 0;
}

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

// ------------------------------------------------------------------------------------------------ ações (0x574f3f)

/** O comando de grupo do script, AI_GroupCommandDispatch 0x577cee (ação 6; o código em +8, os parâmetros em +0xc/+0x10, o grupo +0x60 e a
 *  unidade +0x5c): 1 Guard (o raio em byte), 2 0x5708bc, 3 Stand ground 0x570b8b, 4 AI_GroupCmd_Move, 5 AI_GroupCmd_Swarm2, 10 atacar a
 *  unidade 0x570946, 11 defender 0x570c84 e 15 seguir 0x570cd5 (o alcance em char com sinal), 14 patrulha 0x570d26, 17 Roam 0x5708ff, 18
 *  AI_GuardLoad; os outros códigos não fazem nada. */
export function scriptGroupCommand(wd: WorldRec, g: UnitTypeRec, code: number, p1: number, p2: number, u: UnitRec | undefined): void {
  const b1 = p1 & 0xff, b2 = p2 & 0xff, c1 = (p1 << 24) >> 24;
  switch ((code - 1) | 0) {
    case 0: aiGroupCmdGuard(wd, g, b1); break;
    case 1: fn_0x5708bc(wd, g, b1, b2); break;
    case 2: fn_0x570b8b(wd, g); break;
    case 3: aiGroupCmdMove(wd, g, b1, b2); break;
    case 4: aiGroupCmdSwarm2(wd, g, b1, b2); break;
    case 9: if (u) fn_0x570946(wd, g, u); break;
    case 10: if (u) fn_0x570c84(wd, g, u, c1); break;
    case 0xd: fn_0x570d26(wd, g, b1, b2); break;
    case 0xe: if (u) fn_0x570cd5(wd, g, u, c1); break;
    case 0x10: fn_0x5708ff(wd, g); break;
    case 0x11: aiGuardLoad(wd, g, b1); break;
  }
}

/** 0x577c8d "Set formation" (ação 7): 0x5737ba no jogador +0x64 com o byte +8. */
export function scriptSetFormation(p: PlayerRec, value: number): void { fn_0x5737ba(p, value & 0xff); }

/** 0x577eac "Change diplomacy" (ação 10; thiscall): SÓ o sentido a → b da tabela (mundo+0xa8c4 + a·0x46 + b): (velho & 0xfc) + valor,
 *  em byte; os clientes dos dois jogadores recebem a tabela (0x504e87, stub). a e b são os números crus dos parâmetros. */
export function scriptChangeDiplomacy(wd: WorldRec, a: number, b: number, value: number): void {
  const i = 8 + (b | 0) + (a | 0) * 0x46;
  wd.dipTable[i] = (((wd.dipTable[i] ?? 0) & 0xfc) + value) & 0xff;
}

/** 0x5102a3 (fastcall; unidade) "Phase out": com +0x4c sem o bit 8, Unit_RemoveFromCells, liga o bit 8 e sai do contentor [0x68d2dc]+4
 *  (0x53afb0); os pacotes 0x5053a8 ao cliente são stub. */
export function scriptPhaseOut(wd: WorldRec, u: UnitRec): void {
  if ((u.f4c & 8) !== 0) return;
  unitRemoveFromCells(wd.map, u);
  u.f4c = (u.f4c | 8) & 0xff;
  wd.lists.all.remove(u.addr >>> 0);
}

/** 0x5103ae (fastcall; unidade) "Phase in": 0x510089 na célula do +0x10 com raio 0 e, se falhar, 3; sem lugar, Server_Log "Unit can't
 *  return to map" e 0. Senão AddTail no contentor (0x52b22a), apaga o bit 8 de +0x4c (os avisos 0x504007, Server_Event e 0x5053a8 são
 *  stub) e 1. */
export function scriptPhaseIn(wd: WorldRec, u: UnitRec): number {
  const x = mapObjCellX(u.mapObj) & 0xff, y = mapObjCellY(u.mapObj) & 0xff;
  if (fn_0x510089(wd, u, x, y, 0) === 0 && fn_0x510089(wd, u, x, y, 3) === 0) return 0;
  fn_0x52b22a(wd.lists.all, u.addr >>> 0);
  u.f4c = u.f4c & 0xf7;
  return 1;
}

/** 0x510318 (thiscall; unidade, x, y, raio): 0x510089 na célula pedida; achou: AddTail no contentor e apaga o bit 8 de +0x4c (avisos
 *  stub); senão Server_Log "Unit can't enter map - no free place". */
export function scriptPhaseInAt(wd: WorldRec, u: UnitRec, x: number, y: number, r: number): boolean {
  if (fn_0x510089(wd, u, x & 0xff, y & 0xff, r & 0xff) === 0) return false;
  fn_0x52b22a(wd.lists.all, u.addr >>> 0);
  u.f4c = u.f4c & 0xf7;
  return true;
}

/** 0x57824e "Polymorph" (ação 18): a forma verdadeira +0x5c sai de fase (0x5102a3) e a outra +0x68 entra na célula dela com raio 3
 *  (0x510318). Nada mais passa (nem dono, nem vida, nem ordens). */
export function scriptPolymorph(wd: WorldRec, a: UnitRec, b: UnitRec): boolean {
  scriptPhaseOut(wd, a);
  return scriptPhaseInAt(wd, b, mapObjCellX(a.mapObj), mapObjCellY(a.mapObj), 3);
}

/** 0x57830f "Give money to player" (ação 23): Cheat_CreateGold no jogador +0x64 com o +8 (sem limite; o aviso ao cliente é gancho). */
export function scriptGiveMoney(p: PlayerRec, amount: number): void { cheatCreateGold(p, amount | 0); }

/** 0x57857d "Teleport unit" (ação 27; thiscall): Unit_TeleportTo no mapa com os bytes +8/+0xc e, se o dono tem +0x2c (o lado da IA), o
 *  Guard 0x56d4ba na unidade. */
export function scriptTeleportUnit(wd: WorldRec, u: UnitRec, x: number, y: number): void {
  unitTeleportTo(wd.map, u, x & 0xff, y & 0xff);
  if (u.owner && (u.owner.f2c | 0) !== 0) fn_0x56d4ba(wd, u);
}
