/**
 * Implementação do `ScriptHost` (contrato da frente SCRIPT, src/script/host.ts) sobre a simulação (src/sim).
 * Traduz ids do script (`unit#N`, `group#N`, 10001 = herói) para unidades do `World`.
 */
import {
  scriptAttackTarget, scriptCenteredOnTile, scriptDiplomacy, scriptGroupCount, scriptHasItem, scriptItemToPoint, scriptNearestPlayerUnit,
  scriptPlayerStructCount, scriptPlayerUnitCount, scriptPointUnitDistance, scriptSackAt, scriptSpellOnTile, scriptSpellOnUnit,
  scriptTeleportation, scriptTileSpellDuration, scriptUnitAlive, scriptUnitInBox, scriptUnitInCircle, scriptUnitSpellDuration,
  scriptUnitsDistance,
} from "../sim/exe/script";
import { fn_0x551edb } from "../sim/exe/wave";
import { FAR_AWAY, HERO_UNIT_ID, type Cell, type GroupCommand, type ScriptHost, type ScriptLogLevel } from "../script";
import type { Unit, World } from "../sim/world";
import { buildSpell, type SpellTable } from "../sim/spells";
import { isUnconscious } from "../sim/necro";
import { hasItemId } from "../sim/itemkey";

export interface HostCallbacks {
  message(n: number): void;
  subobjective(n: number, value: number): void;
  complete(): void;
  fail(cause: number): void;
  giveAll(from: Unit, to: Unit): void;
  money(player: number, amount: number): void;
  log?(level: ScriptLogLevel, msg: string): void;
}

/** Id de item do script (editor) -> id do jogo (items.json): os itens de missão do script são 54..72 = 3662..3680 (banner 54, mapa 61, frascos 64-67...). */
export const QUEST_ITEM_BASE = 3608;
export const gameItem = (n: number): string => String(n > 0 && n < 1000 ? n + QUEST_ITEM_BASE : n);

/** estruturas "Switch 1" / "Switch 2" de structures.json */
const SWITCH_KINDS = new Set([28, 29]);
/** tipos que a ação de USAR alterna (vida 0 ↔ 1, vida máxima 1 no data.bin) [exe 0x50f12c ação 0xf]: Switch, Switch 2, Altar 1, Altar 2 */
const TOGGLE_KINDS = new Set([28, 29, 76, 77]);

/**
 * Estado mutável do host que o save guarda (sim/snapshot.ts `MissionSnapshot.host`). Unidades por id da simulação (`Unit.id`).
 * Campos novos (v2) são opcionais: um save v1 só traz `scenarioVars` e `restore` tolera a falta dos demais.
 */
export interface HostState {
  scenarioVars: [number, number][];
  /** save antigo (antes do F2 item 12 D1): a vida das estruturas no host (0..100; alavancas 0 = ligada, 100 = desligada) — só as
   *  alavancas/altares voltam (1/0); hoje a vida é a +0x42 dos objetos de estrutura do exe, salva com o MapRec (`MapRecJson.sh`) */
  buildingHp?: [number, number][];
  /** save antigo: as unidades "caídas" do motor antigo (o acordar por proximidade saiu na F5; ignorados) */
  dazed?: number[];
  weak?: number[];
  mapDazed?: number[];
  /** id do script -> unidade (o Polymorph troca a unidade que cada id aponta) */
  units?: [number, number][];
  /** grupo -> unidades (o Polymorph troca a forma antiga pela nova nos grupos) */
  groups?: [number, number[]][];
}

export class MissionHost implements ScriptHost {
  /** id do script -> unidade */
  readonly units = new Map<number, Unit>();
  /** id de grupo -> unidades */
  readonly groups = new Map<number, Unit[]>();
  readonly scenarioVars = new Map<number, number>();
  /** spells.json (para as magias lançadas pelo script); preenchido por buildMission */
  spellTable?: SpellTable;

  constructor(private readonly world: World, private readonly cb: HostCallbacks) {}

  /** ids das alavancas ("Switch 1/2", structures.json 28 e 29) e onde ficam (o clique da interface e o sprite): o estado é a vida +0x42 do
   *  objeto de estrutura do exe (`buildingHealth`; F2 item 12 D1) */
  readonly switches = new Map<number, { x: number; y: number }>();

  /** Alavanca do mapa para a interface (a vida e a ação de usar são do objeto de estrutura do exe: exe/structs.ts, o caso 0xf de 0x50f12c). */
  bindStructure(id: number, kind?: number, x = 0, y = 0): void {
    if (kind != null && SWITCH_KINDS.has(kind & 0xffff)) this.switches.set(id, { x: Math.floor(x), y: Math.floor(y) });
  }

  /**
   * Só para testes e depuração: a alternância da ação 0xf (0x50f12c: tipos 28/29/76/77, vida +0x42 0 ↔ 1) direto no objeto de estrutura,
   * sem a unidade andar até ele. O script lê a vida crua (0x5776d7: 1 = desligada, 0 = ligada). Devolve o novo estado (true = ligada).
   */
  toggleSwitch(id: number): boolean | undefined {
    const s = this.world.exeStructById(id);
    if (!s || !TOGGLE_KINDS.has(s.fe & 0xffff)) return undefined;
    s.hp = ((s.hp << 16) >> 16) === 0 ? 1 : 0;
    return s.hp === 0;
  }

  // ------------------------------------------------------------------ save (sim/snapshot.ts)
  /** Estado mutável para o save: tudo o que o script/o jogador mudou no host depois do `buildMission`. */
  snapshot(): HostState {
    const ids = (s: Iterable<Unit>): number[] => [...s].map(u => u.id);
    return {
      scenarioVars: [...this.scenarioVars],
      units: [...this.units].map(([k, u]) => [k, u.id] as [number, number]),
      groups: [...this.groups].map(([g, l]) => [g, ids(l)] as [number, number[]]),
    };
  }

  /** Aplica um estado salvo sobre o host recém-montado (mesmo mapa/herói). Tolera saves antigos (campos ausentes). */
  restore(s: Partial<HostState>): void {
    const w = this.world;
    this.scenarioVars.clear();
    for (const [k, v] of s.scenarioVars ?? []) this.scenarioVars.set(k, v);
    // save antigo (`buildingHp` do host, 0..100): só as alavancas/altares (vida máxima 1) voltam; o save novo traz a vida no MapRec
    if (s.buildingHp) for (const [id, hp] of s.buildingHp) { const r = w.exeStructById(id); if (r && TOGGLE_KINDS.has(r.fe & 0xffff)) r.hp = hp > 0 ? 1 : 0; }
    const pick = (ids: number[]): Unit[] => ids.map(id => w.get(id)).filter((u): u is Unit => !!u);
    if (s.units) for (const [k, id] of s.units) { const u = w.get(id); if (u) this.units.set(k, u); }
    if (s.groups) for (const [g, ids] of s.groups) this.groups.set(g, pick(ids));
  }

  bindUnit(scriptId: number, u: Unit): void { if (scriptId) this.units.set(scriptId, u); }
  bindGroup(group: number, u: Unit): void {
    let g = this.groups.get(group);
    if (!g) this.groups.set(group, (g = []));
    g.push(u);
  }

  private u(ref: number): Unit | undefined { return this.units.get(ref); }
  unitBound(ref: number): boolean { return this.units.has(ref); }
  /** A carga 0x562745 resolve o grupo (0x5626bc), o jogador (0x562633) e a estrutura (0x565770) do valor; sem eles o valor não é criado. */
  groupBound(g: number): boolean { return this.world.exeGroups.has(g); }
  playerBound(p: number): boolean { return this.world.exePlayers.has(p); }
  structureBound(id: number): boolean { return !!this.world.exeStructById(id); }
  /** Os valores do despachante 0x574955 (F5; sim/exe/script.ts, pares de tools/re/oracle/value_pairs.py em sim/test/exe_script.ts), pelos
   *  registros resolvidos na carga: a unidade (+0x5c, a 2.ª +0x68), o grupo (+0x60), o jogador (+0x64, o 2.º +0x68), o item (+0x6c = o
   *  parâmetro + 0xe18, caso 8 de 0x562745) e a estrutura (+0x70). Os parâmetros numéricos são os do JSON depois das referências. As
   *  variáveis, as constantes, o VIP e os tipos 0x17/0x18 (Scenario.dll) ficam no runtime. */
  exeValue(kind: number, ps: readonly number[]): number | undefined {
    const w = this.world, wd = w.exeWorld, r = (k: number) => this.u(ps[k]!)?.rec, n = (k: number) => ps[k] ?? 0;
    const pl = (k: number) => w.exePlayers.get(n(k)), item = (k: number) => ((n(k) + 0xe18) << 16) >> 16;
    switch (kind) {
      case 1: return scriptGroupCount(w.exeGroups.get(n(0)));
      case 2: { const u = r(0); return u && scriptUnitInBox(u, n(1), n(2), n(3), n(4)); }
      case 3: { const u = r(0); return u && scriptUnitInCircle(u, n(1), n(2), n(3)); }
      case 4: { const u = r(0); return u && n(1) === 6 ? (u.f94 << 16) >> 16 : undefined; }   // 0x5771a8: a vida +0x94 (i16)
      case 5: { const u = r(0); return u && scriptUnitAlive(u); }
      case 6: { const a = r(0), b = r(1); return a && b && scriptUnitsDistance(a, b); }
      case 7: { const u = r(0); return u && scriptPointUnitDistance(u, n(1), n(2)); }
      case 8: { const p = pl(0); return p && scriptPlayerUnitCount(wd, p); }
      case 9: { const u = r(0); return u && scriptAttackTarget(wd, u); }
      case 10: { const a = pl(0), b = pl(1); return a && b && scriptDiplomacy(wd, a, b); }
      case 12: case 17: { const u = r(0); return u && scriptHasItem(wd, u, item(1)); }
      case 14: return scriptSackAt(wd, n(0), n(1));
      case 15: return scriptNearestPlayerUnit(wd, pl(0), n(1), n(2));
      case 16: { const u = r(0); return u && scriptItemToPoint(wd, u, item(1), n(2), n(3)); }
      case 20: { const p = pl(0); return p && scriptPlayerStructCount(wd, p); }
      case 21: { const s = w.exeStructById(n(0)); return s && (s.hp << 16) >> 16; }   // 0x5776d7: a vida +0x42 (i16) da estrutura
      case 22: return this.teleportation(n(0), n(1), n(2), n(3));
      case 25: return scriptSpellOnTile(wd, n(0), n(1), n(2));
      case 26: { const u = r(0); return u && scriptSpellOnUnit(u, n(1)); }
      case 27: { const u = r(0); return u && scriptCenteredOnTile(u, n(2), n(3)); }
    }
    return undefined;
  }

  // ------------------------------------------------------------------ consultas
  /** A posição para o caminho sem o exe (`exeValue` mede pelo registro): os handlers de distância (0x577268, 0x57714d, 0x57745b) não
   *  olham a fase, então a unidade fora de fase (Tekel da 84, as pirâmides das 93-96) também é medida (saiu o `measurePhased` [est]). */
  unitPosition(ref: number): Cell | null {
    const u = this.u(ref);
    return u && u.alive ? { x: u.x, y: u.y } : null;
  }
  /** A unidade "existe" para o script: de pé ou caída com a vida exatamente 0 (o refém da 50). */
  private exists(u: Unit): boolean { return u.alive || isUnconscious(u); }
  unitAlive(ref: number): boolean { const u = this.u(ref); return !!u && this.exists(u); }
  /** "Get unit parameter" fora do vetor do exe (o `exeValue` 4 é o do jogo): a vida +0x94 crua. */
  unitParameter(ref: number, param: number): number { const u = this.u(ref); return u && param === 6 ? u.hp : 0; }
  unitIsAttacking(ref: number): boolean { const u = this.u(ref); return !!u && (u.state === "attack" || u.state === "cast" || u.order.type === "attack"); }
  unitHasItem(ref: number, item: number): boolean { const id = gameItem(item); const u = this.u(ref); return !!u && hasItemId(u.items, id); }
  unitPlayer(ref: number): number { return this.u(ref)?.player ?? 0; }
  /** valores 1 e "unidades do jogador": a unidade sai do grupo e da lista do dono só na morte consumada (0x52b459: ação 0x10 → 0x51618e →
   *  0x52afd2 / 0x53afb0) — a caída (ação < 0x10, vida < 0) ainda conta */
  private listed(u: Unit): boolean { return !u.bodyDead; }
  groupUnitCount(g: number): number { return (this.groups.get(g) ?? []).filter(u => this.listed(u)).length; }
  groupUnits(g: number): number[] {
    return (this.groups.get(g) ?? []).filter(u => this.exists(u)).map(u => u.scriptId).filter(id => id > 0);
  }
  playerUnitCount(p: number): number { return this.world.units.filter(u => u.player === p && this.listed(u)).length; }
  playerBuildingCount(): number { return 0; }
  nearestPlayerUnitDistance(p: number, x: number, y: number): number {
    let best = FAR_AWAY;
    for (const u of this.world.units) if (u.player === p && u.active) best = Math.min(best, Math.max(Math.abs(Math.floor(u.x) - x), Math.abs(Math.floor(u.y) - y)));   // Grid_ChebyshevDist (valor 15: 0x57745b)
    return best;
  }
  diplomacy(a: number, b: number): number { return this.world.diplomacyValue(a, b); }
  money(p: number): number { return this.world.money[p] ?? 0; }
  sackItemCount(x: number, y: number): number { return this.world.loot.filter(l => l.x === x && l.y === y).reduce((s, l) => s + l.items.length + (l.gold ? 1 : 0), 0); }
  /** "Health of building" (0x5776d7): o `short +0x42` cru do objeto de estrutura (alavancas/altares: 1 desligada, 0 ligada). */
  buildingHealth(id: number): number {
    const s = this.world.exeStructById(id);
    return s ? (s.hp << 16) >> 16 : 0;
  }
  getScenarioVariable(i: number): number { return this.scenarioVars.get(i) ?? 0; }

  // ------------------------------------------------------------------ comandos
  /** gancho do motor para falas que o script não acompanha de ação (missão 77: o necromante "cobre" o grupo com invisibilidade na fala 10) */
  onMessage?: (n: number) => void;
  sendMessage(n: number): void { this.cb.message(n); this.onMessage?.(n); }
  setSubobjective(n: number, value: number): void { this.cb.subobjective(n, value); }
  /** 0x577cb0 / 0x577cd2: os contadores do mundo; o desfecho sai do servidor 1×/s (0x4f856a, sim/exe/outcome.ts → `outcome`) */
  missionComplete(): void { const wd = this.world.exeWorld; wd.fbe0c = (wd.fbe0c + 1) | 0; }
  missionFail(cause: number): void { this.world.exeWorld.fbe14 = cause | 0; }
  /** 0x577600: o VIP morto (ação +0x54 = 0x10) soma 1 ao +0xbe14 a cada ciclo do script */
  exeVip(ref: number): void { const u = this.u(ref), wd = this.world.exeWorld; if (u && (u.rec.act >>> 0) === 0x10) wd.fbe14 = (wd.fbe14 + 1) | 0; }
  /** o estado +0x40 do jogador humano (mensagens 0xb4/0xb5): 1 → Complete, ≥ 2 → falha com a causa */
  outcome(state: number): void { if (state === 1) this.cb.complete(); else if (state >= 2) this.cb.fail(state & 0xff); }
  setDiplomacy(a: number, b: number, value: number): void { this.world.setDiplomacy(a, b, value); }
  giveMoney(p: number, amount: number): void {
    this.world.money[p] = (this.world.money[p] ?? 0) + amount;
    this.cb.money(p, amount);
  }
  phaseOutUnit(ref: number): void { const u = this.u(ref); if (u) this.world.phaseOut(u); }
  phaseInUnit(ref: number): void { const u = this.u(ref); if (u) this.world.phaseIn(u); }
  /** "Phase Out/In Group" (0x5787f2 / 0x578836): cada membro da lista do grupo do exe (+0xc; quem morreu ou mudou de dono já saiu). */
  phaseOutGroup(g: number): void { for (const u of this.exeMembers(g)) this.world.phaseOut(u); }
  phaseInGroup(g: number): void { for (const u of this.exeMembers(g)) this.world.phaseIn(u); }
  private exeMembers(g: number): Unit[] {
    const eg = this.world.exeGroups.get(g);
    if (!eg) return this.groups.get(g) ?? [];
    return eg.members.values().map(a => this.world.unitByAddr(a)).filter((u): u is Unit => !!u);
  }
  teleportUnit(ref: number, x: number, y: number): void { const u = this.u(ref); if (u) this.world.teleport(u, x, y); }
  /** "Set unit parameter" (0x57887a): o parâmetro 6 = a vida +0x94, 0xf = +0xbe, 0x10 = +0xc0 (shorts crus) e o aviso ao cliente
   *  (0x503672). A vida ≤ 0 derruba a unidade no passo seguinte da máquina 0x50f12c: aqui o `knockOut` (a nossa queda dela, sem animação
   *  nem falha [est]); a caída não regenera e só levanta com o Heal (Unit_AddHeal 0x510484 → Unit_Revive 0x510534; m50_join: o refém
   *  fica com 0 de vida 150 s com a regeneração 90). */
  setUnitParameter(ref: number, param: number, value: number): void {
    const u = this.u(ref);
    if (!u) return;
    if (param === 6) {
      u.rec.f94 = (value << 16) >> 16;
      if (u.alive && u.hp <= 0) this.world.knockOut(u);
    } else if (param === 0xf) u.rec.fbe = (value << 16) >> 16;
    else if (param === 0x10) u.rec.fc0 = (value << 16) >> 16;
  }
  changeUnitOwner(ref: number, p: number): void { const u = this.u(ref); if (u) this.setOwner(u, p); }
  /** "Change group's owner" (0x5782ba): 0x4f0568 em cada membro da lista do grupo do exe (+0x60; o iterador 0x53b070/0x53b0e0 já
   *  avançou quando o membro sai do grupo); quem morreu (0x51618e) ou já mudou de dono não está nela. Sem o grupo do exe, nada. */
  changeGroupOwner(g: number, p: number): void {
    const eg = this.world.exeGroups.get(g);
    if (!eg) return;
    for (const a of eg.members.values()) { const u = this.world.unitByAddr(a); if (u) this.setOwner(u, p); }
  }
  /** Troca de dono (0x4f0568): a unidade vai sozinha para um grupo novo do dono novo, em Stand ground — quem passa para o jogador 1
   *  (Xara da 63, druidas 60/62 da 62, cavaleiros e druidas da 110) não segue o herói (`World.changeOwner`; m110_join, T=533). */
  private setOwner(u: Unit, p: number): void { this.world.changeOwner(u, p); }
  /** "Suspend group" (0x5781a7): o grupo perde o "sempre acordado" (+0x48 = 0); as unidades não param (oráculo m110_join, T=5). */
  suspendGroup(g: number): void { this.world.exeSuspendGroup(g); }
  /** "Add item" (0x57800b): o item pelo id na mochila da unidade (`World.scriptAddItem`). O id do jogo: o leitor do script soma 0xe18 ao
   *  argumento de item (caso 8; os scripts das missões só usam 54..71, onde `gameItem` dá o mesmo). */
  addItem(ref: number, item: number): void { const u = this.u(ref); if (u) this.world.scriptAddItem(u, Number(gameItem(item))); }
  /** "Remove item" (0x578066): um item com o id sai da mochila (uma unidade da pilha) e é destruído. */
  removeItem(ref: number, item: number): void { const id = gameItem(item), u = this.u(ref); if (u) this.world.scriptRemoveItem(u, Number(id)); }
  /** "Give item" (0x577f8d): só passa se quem dá o tem (o motor antigo sempre dava). */
  giveItem(from: number, to: number, item: number): void {
    const id = gameItem(item), a = this.u(from), b = this.u(to);
    if (a && b) this.world.scriptGiveItem(a, b, Number(id));
  }
  /** "Set building health" (0x57855f): o `short +0x42` do objeto de estrutura = o parâmetro, sem limite. */
  setBuildingHealth(id: number, hp: number): void { const s = this.world.exeStructById(id); if (s) s.hp = (hp << 16) >> 16; }
  /** "Drop all" (0x578330): a mochila da unidade num saco na célula dela (sempre; ouro 0). */
  dropAll(ref: number): void {
    const u = this.u(ref);
    if (u) this.world.scriptDropAll(u);
  }
  /** "Remove item from everybody" (0x5780de): um item com o id de cada unidade do contentor; os sacos no chão ficam como estão. */
  removeItemFromEverybody(item: number): void { this.world.scriptRemoveItemEverybody(Number(gameItem(item))); }
  /** "Polymorph unit" (0x57824e; missões 31 e 42): a forma verdadeira (p0) sai de fase e a outra (p1, escondida) entra na célula dela
   *  (`World.polymorph`); nada mais muda — os ids continuam nas suas unidades, como os registros do exe. */
  polymorph(trueForm: number, polymorphForm: number): void {
    const a = this.u(trueForm), b = this.u(polymorphForm);
    if (a && b) this.world.polymorph(a, b);
  }
  /** "Make spell effect" (0x5783be): a unidade-fantasma de (fx, fy) lança na célula (tx, ty) (0x4f086f; poder 0 = 99). */
  spellEffect(fx: number, fy: number, tx: number, ty: number, spell: number, power: number): void {
    this.world.scriptSpellEffect(fx, fy, tx, ty, spell, power);
  }
  /** "Set trap" (0x57847e): a armadilha no registro de ocupação da célula do gatilho (Teleport da missão 53: leva quem pisar em
   *  (15,121) para (13,22)). */
  setTrap(spell: number, power: number, tx: number, ty: number, sx: number, sy: number, gx: number, gy: number): void {
    this.world.exeSetTrap(spell, power, tx, ty, sx, sy, gx, gy);
  }
  /** "Tile Spell Duration" (0x578696; missão 71: a Wall of Earth da ponte): a área da magia nas vagas da célula fica com +0x50 = duração. */
  setTileSpellDuration(x: number, y: number, spell: number, duration: number): void { scriptTileSpellDuration(this.world.exeWorld, x, y, spell, duration); }
  /** "Spell on Tile" (0x5777d3): a vaga `layer` das áreas da célula (0 fogo/gelo, 2 névoa, 3 parede de pedra...) tem objeto. */
  spellOnTile(x: number, y: number, layer = 0): number { return scriptSpellOnTile(this.world.exeWorld, x, y, layer); }
  /** Valor 0x16 "Teleportation" (0x5776fd): a unidade da célula de origem (Map_UnitAtCell) vai ao destino por Unit_TeleportTo 0x55a96c;
   *  1 = havia unidade na origem (mesmo que o destino não sirva e ela fique), 0 = vazia. A apresentação: o salto (de onde saiu). */
  teleportation(fromX: number, fromY: number, toX: number, toY: number): number {
    const w = this.world, a = fn_0x551edb(w.exe, ((((fromY << 16) >> 16) * 0x100 + ((fromX << 16) >> 16)) & 0xffff));
    const u = a ? w.unitByAddr(a) : undefined, fx = u?.cx ?? 0, fy = u?.cy ?? 0;
    const v = scriptTeleportation(w.exeWorld, fromX, fromY, toX, toY);
    if (u && (u.cx !== fx || u.cy !== fy)) w.events.push({ type: "teleport", unit: u.id, x: u.cx, y: u.cy, fromX: fx, fromY: fy });
    return v;
  }
  /** "Unit Spell Duration" (0x57871f; missão 96: a Stone Curse das estátuas): os efeitos da magia na lista +0x20 ficam com +0x42 = duração. */
  setUnitSpellDuration(ref: number, spell: number, duration: number): void { const u = this.u(ref); if (u) scriptUnitSpellDuration(this.world.exeWorld, u.rec, spell, duration); }
  /** "Spell on Unit" (0x577857): o bit 1 << magia do +0x144 da unidade. */
  unitHasSpell(ref: number, spell: number): boolean { const u = this.u(ref); return !!u && scriptSpellOnUnit(u.rec, spell) !== 0; }
  /** "Set formation" (0x577c8d → 0x5737ba): o byte cru na formação do jogador (o andar de grupo 0x5703c0 a lê). */
  setFormation(player: number, formation: number): void { this.world.setFormation(player, formation, false); }
  setScenarioVariable(i: number, v: number): void { this.scenarioVars.set(i, v); }
  /** "Cast spell to unit" (0x578440): a unidade-fantasma de (fromX, fromY) lança na unidade (0x4f0832; no m96 o original passa a Stone
   *  Curse 0x12 com o poder 100/0x8000 às estátuas, conferido no oráculo). */
  castSpellOnUnit(fromX: number, fromY: number, unit: number, spell: number, power: number): void {
    const t = this.u(unit);
    if (!t) return;
    this.world.scriptCastOnUnit(fromX, fromY, t, spell, power);
  }
  giveAll(from: number, to: number): void {
    const a = this.u(from), b = this.u(to);
    if (!a || !b) return;
    this.world.scriptGiveAll(a, b);   // 0x5785cb: a mochila inteira; o ouro não passa
    this.cb.giveAll(a, b);
  }

  /** "Group Command" pelo exe (AI_GroupCommandDispatch 0x577cee → `World.exeScriptGroupCommand`): os grupos do exe recebem o comando na
   *  hora; o `AiMode` de cada membro é só a vista do modo (painel, pilotos) e não passa mais pela ponte `exeApplyGroupCmd`. */
  exeGroupCommand(g: number, code: number, p1: number, p2: number, ref: number, cmd: GroupCommand): void {
    const list = (this.groups.get(g) ?? []).filter(u => this.exists(u));
    const t = ref ? this.u(ref) : undefined;
    for (const u of list) {
      u.suspended = false;
      u.groupRadius = 0;
      switch (cmd.type) {
        case "guard": case "dwell": u.home = { x: u.cx, y: u.cy }; u.ai = { type: "guard", range: cmd.range & 0xff }; break;
        case "standGround": u.ai = { type: "hold" }; break;
        case "move": u.ai = { type: "move", x: cmd.x, y: cmd.y }; break;
        case "swarm": case "swarm2": u.ai = { type: "swarm", x: cmd.x, y: cmd.y }; break;
        case "attack": if (t) u.ai = { type: "swarm", x: t.cx, y: t.cy }; break;
        case "defend": if (t) u.ai = { type: "defend", unit: t.id, range: cmd.range & 0xff }; break;
        case "follow": if (t) u.ai = { type: "follow", unit: t.id, range: cmd.range & 0xff }; break;
        case "patrol": u.home = { x: u.cx, y: u.cy }; u.ai = { type: "patrol", x: cmd.x, y: cmd.y }; break;
        case "roam": u.home = { x: u.cx, y: u.cy }; u.ai = { type: "roam", range: 5 }; break;
        default:
      }
    }
    this.world.exeScriptGroupCommand(g, list, code, p1, p2, t);
  }
  groupCommand(g: number, cmd: GroupCommand): void {
    const list = (this.groups.get(g) ?? []).filter(u => this.exists(u));
    for (const u of list) {
      u.suspended = false;
      u.groupRadius = 0;   // só o Guard/Dwell abaixo volta a armar a guarda do grupo
      switch (cmd.type) {
        // alcances [exe 0x570aba/0x5709d9]: guard com raio 0 = MinimalGuardRange (8); dwell = guard com raio mínimo 20
        case "guard": u.home = { x: u.cx, y: u.cy }; u.ai = { type: "guard", range: cmd.range > 0 ? cmd.range : 8 }; break;
        case "dwell": u.home = { x: u.cx, y: u.cy }; u.ai = { type: "guard", range: Math.max(cmd.range, 20) }; break;
        case "standGround": u.ai = { type: "hold" }; this.world.command(u, { type: "none" }); break;
        case "move": u.ai = { type: "move", x: cmd.x, y: cmd.y }; this.world.command(u, { type: "move", x: cmd.x, y: cmd.y }); break;
        case "swarm": case "swarm2": u.ai = { type: "swarm", x: cmd.x, y: cmd.y }; break;
        case "attack": {
          // perseguir a vítima de longe (os morcegos da missão 60 vão atrás da maga): "swarm" não solta o alvo pela distância do posto, como o guard faria
          const v = this.u(cmd.victim);
          if (v) { u.ai = { type: "swarm", x: v.cx, y: v.cy }; this.world.command(u, { type: "attack", target: v.id }); }
          break;
        }
        // Defend (11 → 0x570c84): o alcance do script vai cru (0x56d5b9 troca 0 por 3)
        case "defend": { const v = this.u(cmd.unit); if (v) u.ai = { type: "defend", unit: v.id, range: cmd.range & 0xff }; break; }
        // Follow (15 → 0x570cd5): o alcance vai cru (0x56d638 troca 0 por 3; o "Son follows Knight" da 30 manda 0)
        case "follow": { const v = this.u(cmd.unit); if (v) u.ai = { type: "follow", unit: v.id, range: cmd.range & 0xff }; break; }
        case "patrol": u.home = { x: u.cx, y: u.cy }; u.ai = { type: "patrol", x: cmd.x, y: cmd.y }; break;
        case "roam": u.home = { x: u.cx, y: u.cy }; u.ai = { type: "roam", range: 5 }; break;
        default: this.log("warn", `comando de grupo não suportado: ${JSON.stringify(cmd)}`);
      }
    }
    // guarda do GRUPO [exe 0x5709d9]: raio em volta do centroide, elevado ao parâmetro (Dwell = Guard com mínimo 20)
    if (cmd.type === "guard" || cmd.type === "dwell") this.world.initGroupGuard(g, list, cmd.type === "dwell" ? Math.max(cmd.range, 20) : cmd.range);
  }

  log(level: ScriptLogLevel, msg: string): void {
    if (this.cb.log) this.cb.log(level, msg);
    else if (level === "warn") console.warn("[script]", msg);
  }

  /** O herói (10001). */
  get hero(): Unit | undefined { return this.u(HERO_UNIT_ID); }
}
