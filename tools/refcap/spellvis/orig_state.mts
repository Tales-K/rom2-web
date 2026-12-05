/**
 * A cena da F3.3 a partir do MESMO estado do original: o tique 0 de um episódio do oráculo (tools/re/oracle/synth_spellvis.py grava
 * refs/golden/episodes/m10_spellvis_s7 e refs/oracle/ticks/m10_spellvis_s7.jsonl.gz: o m10_mage com a semente 7, as magias no livro e
 * as habilidades da cena) importado como no tick_compare (worldFromState + applyState com o registro do exe) e gravado como o save de
 * missão do jogo ({hero, mission}); o ours_spells.mjs o carrega (`--state`, o padrão quando o arquivo existe) no lugar de partir da
 * criação do herói e da abertura da missão.
 * Antes o nosso partia do começo da missão 10 (o herói da criação, as falas fechadas até o t16 21): o mundo não era o do original e o
 * 1.º projétil nascia 2 tiques depois (t16 194 × 192), os seguintes mais (218 × 213, 226 × 220). Rodar em game/:
 *   npx tsx ../tools/refcap/spellvis/orig_state.mts [--episode m10_spellvis_s7] [--out ../refs/spellvis/state_m10_spellvis_s7.json]
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip, gunzipSync } from "node:zlib";
import { applyState, heroFromState, resetWorld, spawnUnmatched, worldFromState, ExeReplay, type OrigState } from "../../../game/src/sim/test/import_state";
import { restoreMission, snapshotMission } from "../../../game/src/sim/snapshot";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const ROOT = join(import.meta.dirname, "..", "..", "..");
const arg = (k: string, d: string): string => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1]! : d; };
const id = arg("--episode", "m10_spellvis_s7");
const out = arg("--out", join(ROOT, "refs", "spellvis", `state_${id}.json`));
const gz = (p: string): string => gunzipSync(readFileSync(p)).toString("utf8");
const dir = join(ROOT, "refs", "golden", "episodes", id);
const ticks = join(ROOT, "refs", "oracle", "ticks", `${id}.jsonl.gz`);
if (!existsSync(dir) || !existsSync(ticks)) throw new Error(`episódio ${id} ausente: rode tools/re/oracle/synth_spellvis.py`);
const ep = JSON.parse(readFileSync(join(dir, "ep.json"), "utf8"));
const base = JSON.parse(gz(join(dir, "base.json.gz"))) as OrigState;
// o tique 0 do despejo (como o tick_compare: o livro vem do base, `range` do attack_range)
// só a 1.ª linha, em fluxo (o m40_walk tem 2400 tiques: o arquivo inteiro passa do tamanho máximo de string do node)
const rl = createInterface({ input: createReadStream(ticks).pipe(createGunzip()), crlfDelay: Infinity });
let first = "";
for await (const line of rl) { first = line; break; }
rl.close();
const st0 = JSON.parse(first) as Any;
const bookOf = new Map<number, unknown>(base.units.map((u: Any) => [u.id, u.book ?? []]));
for (const u of st0.units) { u.range = u.attack_range; u.book = bookOf.get(u.id) ?? []; }
const exe = st0.exe ? new ExeReplay([st0]) : null;
const imp = await worldFromState(base);
resetWorld(imp);
const w = imp.w;
spawnUnmatched(imp.r, w, st0, imp.idmap);
applyState(w, st0, imp.idmap, { spells: imp.r.data.spells as Record<string, unknown> | undefined, diplomacy: true, ...(exe ? { exe: { replay: exe, t: 0 } } : {}) });
w.events.length = 0;
w.rng.state = st0.rng >>> 0;
const mission = snapshotMission(ep.mission, imp.r.b, { objectives: [], messages: [], elapsedMs: 0, cam: { x: 0, y: 0 }, zoom: 1 });
// o MapRec do exe importado aponta as estruturas pelos endereços do original (OccRec+0xc), que o mundo do jogo não tem: sem ele o
// restore refaz a ocupação das unidades e estruturas do nosso build (como um save antigo)
delete (mission.world as Any).exe;
// o save tem de voltar num mundo recém-montado, como na MissionScene (que, se a volta falha, avisa no console e segue com o mundo
// pela metade: as listas do exe na ordem de criação, outro sorteio por unidade)
restoreMission((await worldFromState(base)).r.b, JSON.parse(JSON.stringify(mission)));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ episode: id, t16: base.t16, hero: heroFromState(base), mission }));
console.log(`gravado ${out}: ${w.units.length} unidades, tique ${w.tick}, t16 ${base.t16}, rng ${w.rng.state >>> 0}`);
