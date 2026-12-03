/**
 * Sons da missão, como o original (allods2.exe; notes/audio-triggers.md). Cada tipo de unidade tem
 * `Sound = [ataque, material, dor leve, dor forte, morte]` em units.reg (ids de sfx.reg); `game.audio.playSfx(id)` resolve o id por
 * data/sfx.json. Regras do exe:
 *   - ataque (vfunc +0x64, 0x467cd2): Sound[0] no quadro de golpe da animação, volume de efeitos;
 *   - golpe recebido (0x412a41): sem perda de vida → Sound[1] do ALVO (material/armadura); com perda e vida > −10 → dor "hard" se a vida
 *     ficou abaixo da metade, senão "easy"; dor espera 1,5 s por unidade; morte = "dead" (vfunc +0x74, 0x467e42);
 *   - dor/morte/vozes usam o volume de FALA; unidades com voz (herói, Igles, Dina, mercenários 1..6) usam characters/<conjunto>/easy|hard|dead;
 *   - vozes de comando (select 2 s / demais 3 s desde a última voz ou dor da unidade): characters/<conjunto>/<cmd>/N, uma variante ao acaso;
 *   - volume/pan pela posição em relação ao centro da vista (core/sounds.ts `positional`, 0x41b1f8).
 */
import type { Game } from "../core/game";
import type { Unit } from "../sim/world";
import type { AnimTable } from "./anim";
import { spellSfx } from "./effects";
import { HURT_MS, SELECT_VOICE_MS, SOUNDS, VOICE_MS, listenerPlace, playSound, voiceSetOf, type SoundName, type VoiceCmd } from "../core/sounds";


export class MissionAudio {
  private last = new Map<string, number>();
  /** relógio comum de voz/dor por unidade (+0x1bc do original) */
  private voiceAt = new Map<number, number>();
  constructor(private readonly game: Game, private readonly anim: AnimTable) {}

  private sounds(u: Unit): number[] {
    const s = this.anim[u.kind]?.Sound;
    return Array.isArray(s) ? s : [];
  }

  private place(u: Unit, cam: { x: number; y: number }): { vol: number; pan: number; prio: number } {
    return listenerPlace(u.x, u.y, cam);
  }

  private at(id: number | string | undefined, u: Unit, cam: { x: number; y: number }, bus: "sfx" | "speech", tag: string, gain = 1): void {
    if (id === undefined || id === 0 || id === "") return;
    const p = this.place(u, cam);
    if (p.vol * gain <= 0.01) return;
    try { this.game.audio.playSfx(id, p.vol * gain, { pan: p.pan, bus, tag, prio: p.prio }); } catch { /* sem áudio */ }
  }

  private voiceSet(u: Unit): string | undefined {
    const h = this.game.state.hero;
    return voiceSetOf(u, { female: h?.sex === "female", mage: h?.heroClass === "mage" });
  }

  attack(u: Unit, cam: { x: number; y: number }): void { this.at(this.sounds(u)[0], u, cam, "sfx", "attack"); }

  /** Som da magia (vfunc +0x60, 0x467da8: sfx 500 + efeito, no quadro de lançamento). */
  cast(u: Unit, cam: { x: number; y: number }, spell?: string): void {
    const k = "cast" + u.id, now = performance.now();
    if (now - (this.last.get(k) ?? -1e9) < 90) return;
    this.last.set(k, now);
    this.at(spell ? spellSfx(spell) : 90, u, cam, "sfx", "cast");
  }

  /** Golpe recebido por `t` (`amount` = vida perdida). */
  hit(t: Unit, amount: number, cam: { x: number; y: number }): void {
    if (amount <= 0) { this.at(this.sounds(t)[1], t, cam, "sfx", "impact"); return; }
    const hp = t.alive ? t.hp : t.corpseHp;   // caído: a vida do corpo (vida > −10 ainda sente dor)
    if (hp <= -10) return;
    this.hurt(t, hp < Math.trunc(t.maxHp / 2) ? "hard" : "easy", cam);
  }

  private hurt(u: Unit, kind: "easy" | "hard", cam: { x: number; y: number }): void {
    const now = performance.now();
    if (now - (this.voiceAt.get(u.id) ?? -1e9) < HURT_MS) return;
    this.voiceAt.set(u.id, now);
    const set = this.voiceSet(u);
    if (set !== undefined) { if (set) this.at(`characters/${set}/${kind}`, u, cam, "speech", "hurt"); return; }
    this.at(this.sounds(u)[kind === "easy" ? 2 : 3], u, cam, "speech", "hurt");
  }

  death(u: Unit, cam: { x: number; y: number }): void {
    const set = this.voiceSet(u);
    if (set !== undefined) { if (set) this.at(`characters/${set}/dead`, u, cam, "speech", "death"); return; }
    this.at(this.sounds(u)[4], u, cam, "speech", "death");
  }

  /** Voz de comando da unidade que recebeu a ordem (só unidades com conjunto de voz; as demais ficam caladas, como no original). */
  voice(u: Unit, cmd: VoiceCmd, cam: { x: number; y: number }): void {
    const set = this.voiceSet(u);
    if (!set) return;
    const now = performance.now();
    if (now - (this.voiceAt.get(u.id) ?? -1e9) < (cmd === "select" ? SELECT_VOICE_MS : VOICE_MS)) return;
    this.voiceAt.set(u.id, now);
    this.at(`characters/${set}/${cmd}`, u, cam, "speech", "voice:" + cmd);
  }

  /** Sons de interface da missão (core/sounds.ts; o original toca no volume de efeitos, sem atenuação). */
  ui(name: SoundName): void { if (name in SOUNDS) playSound(this.game.audio, name); }
}
