/**
 * Registro único dos gatilhos de som (evento do jogo → efeito), com o comportamento do original (allods2.exe; tabela completa em
 * notes/audio-triggers.md e tools/refcap/audio_triggers.json). As cenas chamam `playSound(game.audio, "shopBuy", town)` em vez de
 * nomes de arquivo espalhados; a missão usa `voiceSetOf` / `positional` / `HURT_MS`... por mission/sound.ts.
 *
 * Modos (o original tem um objeto de som por arquivo com algumas cópias de buffer):
 *   overlap  — toca sempre (sobrepõe; efeitos do mundo, mensagens);
 *   ifIdle   — só toca se o mesmo arquivo não estiver tocando (ajudante 0x438570 de toda a interface: cliques, loja, taverna, cidade);
 *   restart  — para o que estiver tocando e recomeça (0x4385b0 + 0x438570: vestir/tirar item, rolar a barra de itens).
 * Barramento: "sfx" = volume de efeitos; "speech" = volume de fala (o original usa o volume de fala 0x6226a0 para vozes de unidade,
 * dor/morte e o comentário do lojista).
 */
import type { AudioManager, LoopVoice } from "./audio";

export type SfxMode = "overlap" | "ifIdle" | "restart";
export type SfxBus = "sfx" | "speech";
export type TownKey = "plagat" | "kaarg" | "druids";

export interface SoundSpec {
  /** id do sfx.reg, nome (caminho sem extensão) ou pasta de variantes; por cidade quando o arquivo muda (loja/taverna) */
  key: string | number | Partial<Record<TownKey, string>>;
  vol?: number;
  mode?: SfxMode;
  bus?: SfxBus;
  /** prioridade do exe (0x45aa2f, byte): 0x80 = ajudante de interface (padrão), 0xdc = cliques/livro/laços de ambiente, 0x64 = mensagem */
  prio?: number;
}

/**
 * Eventos de interface/cidade → som. Comentário = função do exe que toca (notes/audio-triggers.md); [medido] = confirmado no original rodando
 * (anel de som da cópia a2_audio, tools/refcap/original/audio_*.py, refs/audio/*.json).
 */
export const SOUNDS = {
  // ---- missão (ids do sfx.reg)
  click: { key: 1, prio: 0xdc },                            // click00: botões do painel do herói (0x4aebc8: baixo-direita da missão → msg 0x416; 0x4ae89e msg 0x412) [medido]
  error: { key: 6 },
  book: { key: 7, prio: 0xdc },                             // ibook: abrir/fechar mochila (0x41adc2/0x41ae4f) e livro (0x41af4a/0x41b077) [medido: mochila = ibook]
  message: { key: 15, prio: 0x64 },                         // janela de mensagem da missão (0x40d9b2, prioridade 0x64)
  complete: { key: 14 },                                    // mcomplet (0x41c897/0x484a09)
  failed: { key: 16 },                                      // mfailed
  cmdButton: { key: 8, prio: 0xdc },                        // click04: QUALQUER botão da barra de comandos (msg 0x40c do HUD, 0x40c2b9) [medido]
  potion: { key: 8, prio: 0xdc },                           // click04 [est: o exe não toca nada específico ao beber; ver GAME_DIFFS]
  drop: { key: 3 },                                         // click02 [est: nosso; sem gatilho achado no exe]
  // ---- itens (classe da barra/boneca, carregador 0x4b1435): para e recomeça
  putOn: { key: "put_on", mode: "restart" },                // soltar o item numa casa da barra/mesa (0x4b5ffa) [medido na loja: arrastar da prateleira p/ a mesa]
  putOff: { key: "put_off", mode: "restart" },              // tirar o item de uma casa (0x4b64a6)
  itemScroll: { key: "scroll", mode: "restart" },           // setas/rolagem da barra de itens (0x4b3c4e, 0x4b4fe4) [medido: seta da grade da loja]
  // ---- loja (carregadores 0x4b995b Plagat, 0x4be1ac acampamento, 0x4c09c2 Kaarg)
  shopEnter: { key: { plagat: "town/shop/enter", druids: "town_druid/shop/din2", kaarg: "town_kaarg/shop/kin2" }, mode: "ifIdle" },  // 0x4b8954 (Kin2 não existe no sfx.res) [medido]
  shopShelf: { key: { plagat: "town/shop/depart", druids: "town_druid/shop/dotdel", kaarg: "town_kaarg/shop/kotdel" }, mode: "ifIdle" }, // escolher prateleira 0x4bbd46; também ao abrir a loja [medido]
  shopLoop: { key: { plagat: "town/shop/inshop", druids: "town_druid/inn/dforest2", kaarg: "town_kaarg/inn/kvox5" } },   // laço de ambiente da loja (0x4a0ff0) [medido]
  shopStart: { key: "town/shop/start", bus: "speech" },     // Plagat: "start" ao abrir e a cada 30–60 s se o lojista não fala (0x4b9088, 0x4b988d; volume de fala, prio 0x80)
  shopBuy: { key: "town/buy", mode: "ifIdle" },             // 0x4b93cf com dinheiro (+ gesto "yes") [medido]
  shopNoMoney: { key: "town/shop/nofit", mode: "ifIdle" },  // 0x4b93cf sem dinheiro (+ gesto "no")
  shopSell: { key: "town/sell", mode: "ifIdle" },           // 0x4b935d (+ gesto "yes")
  shopUndo: { key: "undo", mode: "ifIdle" },                // botão 0 do menu da loja (0x4bd988, ao apertar) [medido]
  shopOut: { key: "out", mode: "ifIdle" },                  // botão 3 (sair) do menu da loja [medido]
  shopStep: { key: "town/shop/step1", mode: "ifIdle" },     // Plagat: passos do lojista nos quadros 10/14/18/22 do gesto 0x10 (0x4b978f) [medido]
  shopGestureA: { key: { plagat: "", kaarg: "town_kaarg/shop/kman4", druids: "town_druid/shop/ddruid5" }, mode: "ifIdle" },   // Kaarg/acampamento: 1º quadro do gesto a1 (+0xb4) [medido no acampamento]
  shopGestureB: { key: { plagat: "", kaarg: "town_kaarg/shop/kman4", druids: "town_druid/shop/ddruid6" }, mode: "ifIdle" },   // gesto a2 / "yes" (+0xb8)
  shopTurn1: { key: "town/shop/povorot1", mode: "ifIdle" }, // Plagat: gesto 0x10, quadro 1
  shopTurn2: { key: "town/shop/povorot2", mode: "ifIdle" }, // Plagat: gesto 0x10, quadro 0x18
  // ---- taverna (carregadores 0x49bb47 Plagat, 0x49c05f acampamento, 0x49ecf7 Kaarg)
  innEnter: { key: { plagat: "town/inn/enter", druids: "town_druid/inn/din1", kaarg: "town_kaarg/inn/kin1" }, mode: "ifIdle" }, // 0x49a924/0x49c359/0x49e451 (Kin1 existe só como objeto) [medido]
  innLoop: { key: { plagat: "town/inn/water", druids: "town_druid/inn/dforest2", kaarg: "town_kaarg/inn/kvox5" } },             // laço de ambiente da taverna (0x4a0ff0) [medido]
  innHelper: { key: "town/inn/helper", mode: "ifIdle" },    // escolher um frequentador (cartão) [medido]
  innTalk: { key: "talk", mode: "ifIdle" },                 // conversa (0x49ba28, 0x496b1e) [medido: junto com a 1a fala]
  innHire: { key: "add", mode: "ifIdle" },                  // pedido de contratação (0x49b812): toca Add SEMPRE (aceito ou recusado) [lido no exe; medido o aceito]
  innNoHire: { key: "noadd", mode: "ifIdle" },              // dispensar (0x49b989: apaga o bit de contratado) = NoAdd [lido no exe]
  innOut: { key: "out", mode: "ifIdle" },                   // sair (0x496b1e) [medido]
  innSteam: { key: "town/inn/steam", mode: "ifIdle" },      // Plagat: caldeirão a cada 10 s (0x497adf) [medido]
  innChair: { key: "town/inn/chair", mode: "ifIdle" },      // Plagat: gesto "breath" do taverneiro começa (cadeira + respiração)
  innBreath: { key: "town/shop/breath", mode: "ifIdle" },
  innDrink: { key: "town/inn/drink", mode: "ifIdle" },      // Plagat: gesto "drink" no quadro 30 (repete enquanto o quadro durar e o som acabar) [medido]
  innGulp: { key: "town/inn/glotok", mode: "ifIdle" },      // Plagat: fim do gesto "drink" (volta ao quadro 0)
  // ---- cidade (Plagat 0x4cdee4; acampamento 0x4cf2c0; Kaarg 0x4d1c83): laços, passar o mouse, animações
  townLoop: { key: { plagat: "town/crowd", druids: "town_druid/dforest1", kaarg: "town_kaarg/kvox1" } },                  // laço de ambiente ao entrar na cidade (0x4a0ff0) [medido]
  townInnHover: { key: { plagat: "town/point", druids: "town_druid/denter1", kaarg: "town_kaarg/kenter1" }, mode: "ifIdle" },  // mouse na taverna [medido]
  townShopHover: { key: { plagat: "town/shop/enter", druids: "town_druid/denter2", kaarg: "town_kaarg/kenter2" }, mode: "ifIdle" }, // mouse na loja [medido]
  townGateIn: { key: { plagat: "town/guard1", druids: "town_druid/dout", kaarg: "town_kaarg/kdoor1" }, mode: "ifIdle" },   // mouse no portão (Plagat com portão fechado: guardas Guard1/Guard2) [medido]
  townGateOut: { key: { plagat: "town/guard2", druids: "", kaarg: "town_kaarg/kdoor2" }, mode: "ifIdle" },  // mouse sai do portão (acampamento: sem som)
  townSign: { key: "town/flag", mode: "ifIdle" },           // placa (0x4cd05b) [medido]
  townVane: { key: "town/flugel", mode: "ifIdle" },         // cata-vento (0x4cd577) [medido]
  townStars: { key: "town/stars", mode: "ifIdle" },         // estrelas da estátua (0x4cd2ac); também ao passar o mouse na estátua [medido]
  townDoor: { key: "town/point", mode: "ifIdle" },          // taverna (0x4ccfbf): mouse sobre a porta [medido]
  townGateUp: { key: "town/gateup", mode: "ifIdle" },       // portão abre (0x4cd0ea; só quando a variável 0x301 do cenário libera o portão)
  townGateDown: { key: "town/gatedn", mode: "ifIdle" },
  townBirds: { key: "town/birds1", mode: "ifIdle" },        // bando (0x4cae28: 1 ave → birds1, 2 ou 3 → birds2) [medido]
  townBirds2: { key: "town/birds2", mode: "ifIdle" },
  townHorse: { key: "town/horse1", mode: "ifIdle" },        // carroça (0x4cb05d): variante 2 no quadro 1 → horse1 [medido]
  townHorse2: { key: "town/horse2", mode: "ifIdle" },       // variante 0: quadro 14; 1: quadros 8 e 14; 2: quadro 14 [medido]
  townHorse3: { key: "town/horse3", mode: "ifIdle" },
  // ---- mapa-múndi (classe 0x46edf2)
  mapDot1: { key: "point1", mode: "ifIdle" },               // cada bolinha da viagem, alternando 1/2 sem sobrepor (0x46fc55) [medido: a cada 0,4 s]
  mapDot2: { key: "point2", mode: "ifIdle" },
} satisfies Record<string, SoundSpec>;

export type SoundName = keyof typeof SOUNDS;

/** Chave do arquivo para a cidade (`plagat` quando a cidade não tem variante). */
export function soundKey(spec: SoundSpec, town: TownKey = "plagat"): string | number | undefined {
  const k = spec.key;
  return typeof k === "object" ? k[town] ?? k.plagat : k;
}

/** Toca um evento do registro. `town` escolhe a variante de Kaarg/acampamento; `vol` multiplica o volume do registro. */
export function playSound(audio: AudioManager, name: SoundName, town: TownKey = "plagat", vol = 1): void {
  const spec: SoundSpec = SOUNDS[name];
  const key = soundKey(spec, town);
  if (key === undefined || key === "") return;
  try { audio.playSfx(key, (spec.vol ?? 1) * vol, { mode: spec.mode ?? "overlap", bus: spec.bus ?? "sfx", tag: name, prio: spec.prio }); } catch { /* sem áudio */ }
}

/** Laço de ambiente (ajudante 0x4a0ff0: toca com volume de efeitos e prio 0x80 só se o som ainda não toca). Devolve a voz para parar ao sair. */
export function playLoopSound(audio: AudioManager, name: SoundName, town: TownKey = "plagat", vol = 1): LoopVoice | undefined {
  const spec: SoundSpec = SOUNDS[name];
  const key = soundKey(spec, town);
  if (key === undefined || key === "") return undefined;
  try { return audio.playLoop(key, (spec.vol ?? 1) * vol, { bus: spec.bus ?? "sfx", tag: name, prio: spec.prio ?? 0x80 }); } catch { return undefined; }
}

/** Cidade do registro a partir da chave de townDef (`base`/plagat, kaarg, druids). */
export function townKeyOf(key: string | undefined): TownKey { return key === "kaarg" ? "kaarg" : key === "druids" ? "druids" : "plagat"; }

// ------------------------------------------------------------------ missão: vozes, dor, posição

/** Comandos com voz (vtable da unidade: +0x68 attack, +0x6c move, +0x70 swarm, +0x78 pickup, +0x7c retreat, +0x80 select, +0x84 defend). */
export type VoiceCmd = "select" | "attack" | "move" | "swarm" | "retreat" | "defend" | "pickup";
/** Seleção espera 2 s desde a última voz/dor da unidade; os demais comandos 3 s; dor ("easy"/"hard") 1,5 s (relógio comum +0x1bc). */
export const SELECT_VOICE_MS = 2000, VOICE_MS = 3000, HURT_MS = 1500;

/** Conjuntos de voz do exe (0x4c4a47) para o npc 1..6 (mercenários da taverna: Archer, Swordsman, Druid, Troll, Ginsush, Mage Knight). */
const MERC_VOICES = ["xbow", "knight", "druid", "troll", "orc", "mage"];

/**
 * Conjunto de voz da unidade (0x468094): npc 1..6 → mercenários; 21 (herói) → aldor/sagita/hildarius/galinel por sexo e classe;
 * 22 Igles, 23 Dina; outro npc ≤ 23 → conjunto genérico "<sexo>_fighter|mage|peasant" que não existe no sfx.res (fica mudo).
 * `undefined` = a unidade usa o `Sound` do units.reg (monstros e soldados comuns); `""` = rota de voz sem arquivo (mudo).
 */
export function voiceSetOf(u: { npc?: number; isHero?: boolean }, hero?: { female?: boolean; mage?: boolean }): string | undefined {
  const npc = u.isHero ? 21 : u.npc ?? 0;
  if (npc < 1 || npc > 23) return undefined;
  if (npc <= 6) return MERC_VOICES[npc - 1];
  if (npc === 21) return ["aldor", "sagita", "hildarius", "galinel"][(hero?.female ? 1 : 0) + (hero?.mage ? 2 : 0)];
  if (npc === 22) return "igles";
  if (npc === 23) return "dina";
  return "";
}

/**
 * Volume e pan do original (0x41b1f8) para um ponto a `dx`,`dy` células do centro da vista de `viewW` células de largura:
 * atenuação 100·(1 − e^(d/8)) centésimos de dB (−∞ a partir de ~37 células) e pan = dx·4000/viewW (±10000; borda da tela ≈ 20 dB).
 */
export function positional(dx: number, dy: number, viewW: number): { vol: number; pan: number; prio: number; cdB: number } {
  const d = Math.hypot(dx, dy);
  const cdB = Math.max(-10000, Math.trunc(100 * (1 - Math.exp(d / 8))));               // ftol (trunca) e piso −10000: medido em 0x41b1f8
  const pan = Math.max(-10000, Math.min(10000, Math.trunc((dx * 4000) / Math.max(1, viewW))));
  // prioridade do exe: (10000 − |vol|)/100 (0..100), calculada sobre o volume POSICIONAL, sem o volume de efeitos (medido: vol −729 → prio 99)
  return { vol: Math.pow(10, cdB / 2000), pan, prio: Math.trunc((10000 - Math.abs(cdB)) / 100), cdB };
}

/** Largura da vista do original em células (+0x64 medido: 27 para os 848 px da missão) e altura (+0x68: 24); o centro de escuta é cx = x + w/2. */
export const VIEW_CELLS_W = 27, VIEW_CELLS_H = 24;

/**
 * Posição do ponto (em células) relativa ao centro de escuta do original: a vista é a célula inteira do canto da tela (+0x5c/+0x60) com 27×24 células
 * (+0x64/+0x68), centro = canto + w/2, h/2 (0x41b1f8). `cam` = canto superior esquerdo da vista em px (32 px por célula).
 */
export function listenerPlace(px: number, py: number, cam: { x: number; y: number }): { vol: number; pan: number; prio: number; cdB: number } {
  const vx = Math.floor(cam.x / 32), vy = Math.floor(cam.y / 32);
  return positional(px - (vx + VIEW_CELLS_W / 2), py - (vy + VIEW_CELLS_H / 2), VIEW_CELLS_W);
}

/**
 * Ambiente da missão (0x41b311): atenuação de UMA célula a `d` células do centro da vista, com `d` = inteiro (sqrt truncado) e passo de 8 células:
 * peso = max(0, 10000 − 100·(e^⌊d/8⌋ − 1)). O volume do laço é o maior (peso − 10000) entre as células; o pan, a média ponderada (peso/10000) do
 * pan da célula, `trunc((x − cx)·2000/w)` limitado a ±2000. (Medido no original: vol −1339 / pan 1223 na missão 10 em (8,29).)
 */
export function ambientWeight(dxCells: number, dyCells: number): number {
  const d = Math.trunc(Math.sqrt(dxCells * dxCells + dyCells * dyCells));
  return Math.max(0, Math.trunc(10000 - 100 * (Math.exp(Math.trunc(d / 8)) - 1)));
}
