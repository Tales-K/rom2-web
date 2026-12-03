/**
 * Sons de ambiente das cidades, lojas e tavernas de Kaarg e do acampamento druida, como os cronômetros do allods2.exe (sem DOM; src/town/ambience_test.ts).
 *
 * O exe sorteia com `FUN_004a0fd0(n)` = ((rand·n)/0x7fff) % n (uniforme 0..n−1) e dispara pelo ajudante 0x438570 ("toca se não estiver tocando"):
 *   cidade de Kaarg (0x4d26a4): A a cada 2000+rand(2000) ms → Kvox2/3/4; B (idem) → Kbird1..4; Kman1 a cada 45 s; passos: a cada 7500+rand(5000) ms uma
 *     caminhada de 72 passos de 67 ms com Ksteps nos passos 5, 9, 13, 17, 21, 23, 31, 47, 51, 55, 59, 63, 69 (um em cada 4 vira a variante "1" do grupo);
 *   acampamento (0x4d00de): A → Dbird1..3, B → Dtree1..4 (Dtree4 não existe no sfx.res), Dwolf1 a cada 60 s, insetos a cada 10–20 s → Dbug1..3
 *     (Ddruid1/2 e Dlizard1..4 também não existem no sfx.res: o original os "toca" em silêncio);
 *   taverna de Kaarg (0x49f467): A → Kvox6/7/8, B → Kdish1..4 (o 1º disparo é imediato); do acampamento (0x49cf22): A → Dbird4/41/42, B → DWater1..4;
 *   loja de Kaarg (0x4c09c2): A → Kvox6/7/8, B → Ktools1..4; do acampamento (0x4be1ac): A → Dbird4/41/42, B → Dtools1..4.
 * Medido no original rodando (anel de som, refs/audio/idle_*.json, shop_*.json, inn_*.json): contagens e nomes batem com estes cronômetros.
 */
export type AmbPlace = "kaarg-town" | "camp-town" | "kaarg-inn" | "camp-inn" | "kaarg-shop" | "camp-shop";

/** pasta de cada família no sfx.json (nomes minúsculos) */
const K = "town_kaarg/", KI = "town_kaarg/inn/", KS = "town_kaarg/shop/", D = "town_druid/", DI = "town_druid/inn/", DS = "town_druid/shop/";

const A_B: Record<Exclude<AmbPlace, "kaarg-town" | "camp-town">, { a: string[]; b: string[]; first: "now" | "gap" }> = {
  "kaarg-inn": { a: [KI + "kvox6", KI + "kvox7", KI + "kvox8"], b: [KI + "kdish1", KI + "kdish2", KI + "kdish3", KI + "kdish4"], first: "now" },
  "camp-inn": { a: [DI + "dbird4", DI + "dbird41", DI + "dbird42"], b: [DI + "dwater1", DI + "dwater2", DI + "dwater3", DI + "dwater4"], first: "now" },
  "kaarg-shop": { a: [KI + "kvox6", KI + "kvox7", KI + "kvox8"], b: [KS + "ktools1", KS + "ktools2", KS + "ktools3", KS + "ktools4"], first: "gap" },
  "camp-shop": { a: [DI + "dbird4", DI + "dbird41", DI + "dbird42"], b: [DS + "dtools1", DS + "dtools2", DS + "dtools3", DS + "dtools4"], first: "gap" },
};

/** passos da caminhada de Kaarg (índice → grupo 1 = Ksteps2/21, 2 = Ksteps1/11, 3 = Ksteps3/31) */
const WALK_STEPS: Record<number, 1 | 2 | 3> = { 5: 1, 13: 1, 21: 1, 47: 1, 55: 1, 63: 1, 9: 2, 17: 2, 23: 2, 51: 2, 59: 2, 31: 3, 69: 3 };
export const WALK_LEN = 72, WALK_STEP_MS = 67;
const WALK_FILE: Record<1 | 2 | 3, string> = { 1: "ksteps2", 2: "ksteps1", 3: "ksteps3" };

interface Timer { next: number; gap: () => number; fire: () => void }

export class Ambience {
  private clock = 0;
  private timers: Timer[] = [];
  private walk = -1;       // passo da caminhada de Kaarg (−1 = parada)
  private walkAcc = 0;
  constructor(readonly place: AmbPlace, private readonly play: (name: string) => void, private readonly rand: () => number = Math.random) {
    const r = (n: number) => Math.floor(this.rand() * n);                 // FUN_004a0fd0(n)
    const pick = (names: string[]) => () => this.play(names[r(names.length)]!);
    const every = (gap: () => number, fire: () => void, startAt = 0): Timer => ({ next: startAt, gap, fire });
    const g2000 = () => 2000 + r(2000);
    if (place === "kaarg-town") {
      this.timers.push(
        every(g2000, pick([K + "kvox2", K + "kvox3", K + "kvox4"])),
        every(g2000, pick([K + "kbird1", K + "kbird2", K + "kbird3", K + "kbird4"])),
        every(() => 45000, () => this.play(K + "kman1")),
        every(() => 7500 + r(5000), () => { this.walk = 0; this.walkAcc = 0; }, 3500),   // 1ª caminhada ~3,5 s depois de entrar (medido)
      );
    } else if (place === "camp-town") {
      this.timers.push(
        every(g2000, pick([D + "dbird1", D + "dbird2", D + "dbird3"])),
        every(g2000, () => { const i = r(4); if (i < 3) this.play(D + "dtree" + (i + 1)); }),   // Dtree4 não existe no sfx.res
        every(() => 60000, () => this.play(D + "dwolf1")),
        every(() => 10000 + r(10000), pick([D + "dbug1", D + "dbug2", D + "dbug3"]), 8000),
      );
    } else {
      const s = A_B[place];
      const first = (): number => (s.first === "now" ? 0 : g2000());
      this.timers.push(every(g2000, pick(s.a), first()), every(g2000, pick(s.b), first()));
    }
  }

  update(dtMs: number): void {
    this.clock += dtMs;
    for (const t of this.timers) if (this.clock >= t.next) { t.fire(); t.next = this.clock + t.gap(); }
    if (this.walk >= 0) {
      this.walkAcc += dtMs;
      while (this.walkAcc >= WALK_STEP_MS && this.walk >= 0) {
        this.walkAcc -= WALK_STEP_MS;
        const g = WALK_STEPS[this.walk];
        if (g) this.play(K + WALK_FILE[g] + (Math.floor(this.rand() * 4) === 0 ? "1" : ""));   // rand(4) == 0 → variante "1" (Ksteps21/11/31)
        if (++this.walk >= WALK_LEN) this.walk = -1;
      }
    }
  }
}
