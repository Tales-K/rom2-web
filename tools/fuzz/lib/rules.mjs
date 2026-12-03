// Regras de sanidade (invariantes) do fuzzer. Cada regra recebe a amostra de `window.__qa.state()` (e a anterior) e devolve achados.
// Para ACRESCENTAR UMA REGRA: adicione um objeto em RULES (id único, severity high|medium|low, title, check). `check(s, ctx)` devolve
// `null` ou `{ key, detail }`; `key` entra na assinatura de deduplicação (RULE|key), então use algo estável (nome da cena, magia, tecla),
// nunca números que mudam a cada execução. Estado entre amostras: `ctx.mem(id)` (objeto persistente por regra, limpo ao trocar de cena).
// Regras que dependem de uma AÇÃO (Esc fecha janela, tecla do README tem efeito, salvar/carregar, conservação de itens) ficam nas
// "sondas" de actions.mjs, que também chamam `finding(...)`. Limiares em RULES.params.
export const TPS = 20;             // tiques da simulação por segundo (sim/types.ts TICKS_PER_SEC)
export const params = {
  stallSec: 3,                     // herói parado com inimigo no alcance / ordem de ataque perdida (bug do Heal)
  stuckSec: 20,                    // unidade com ordem de mover presa no mesmo lugar
  freezeMs: 4000,                  // um passo de quadros que demora mais que isto em tempo real = congelamento
  leakMinGrowth: 1500, leakMinSamples: 14, leakRatio: 1.35,
  cursorPersist: 3,                // amostras seguidas com o cursor coberto/invisível antes de acusar
  hpFloor: -10,
};

const num = v => typeof v === "number" && Number.isFinite(v);
const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cy - b.cy);

/** id da magia Heal (sim/spells.ts SPELL.Heal) */
export const SPELL_HEAL = 24;
/**
 * Teclas do README que SÓ valem no multiplayer: no jogo de um jogador elas não fazem nada, também no original (exe 0x40cb7a/0x40d139: W = quest log
 * e Ctrl+K = nomes/clãs checam o modo de jogo; Ctrl+T liga um contador de rede sem efeito em solo). Por isso não são sondadas (KEY_NO_EFFECT)
 * e o fuzzer só as aperta como entrada aleatória. Ctrl+C (cor das mensagens) funciona em solo no original e é sondada.
 */
export const MP_ONLY_KEYS = ["W", "Ctrl+K", "Ctrl+T"];

/**
 * Comportamento FIEL do original (notes/magic-original.md "Magia escolhida", exe 0x56b059; medido com o harness): com Heal escolhida (CTRL+A sobre a
 * célula do livro) e NINGUÉM ferido, o ataque da unidade não faz nada e o mago fica parado. Não é bug do rework: HERO_ATTACK_DROPPED e
 * HERO_IDLE_WITH_ENEMY ignoram esse caso (Heal escolhida + todos os próprios com vida cheia). Com algum ferido a regra vale (o mago deveria curar).
 */
export function healChosenAndAllHealthy(m, u) {
  if (String(u?.selSpell) !== String(SPELL_HEAL)) return false;
  return [m.hero, ...m.own].every(x => !x.alive || !x.active || x.hp >= x.maxHp - 0.5);
}

function blocked(m) {
  return !m.ready || m.ended || Object.values(m.paused).some(Boolean) || m.windows.modal || m.windows.overlay || m.windows.dialog;
}

export const RULES = [
  {
    id: "NAN_STATE", severity: "high", title: "NaN/Infinity em posição, vida, mana ou ouro",
    check(s) {
      const m = s.mission;
      const bad = [...(m?.nonFinite ?? [])];
      const h = s.hero;
      if (h && !num(h.gold)) bad.push("state.hero.gold");
      if (m?.ready && !num(m.inv?.heldGold)) bad.push("inv.heldGold");
      return bad.length ? { key: bad[0].replace(/^\d+\./, "unit."), detail: `não finito: ${bad.slice(0, 6).join(", ")}` } : null;
    },
  },
  {
    id: "OUT_OF_MAP", severity: "medium", title: "Unidade fora do mapa",
    check(s) { const m = s.mission; return m?.outOfMap?.length ? { key: "unit", detail: `unidades fora do mapa: ${m.outOfMap.slice(0, 6).join(", ")}` } : null; },
  },
  {
    id: "NEGATIVE_VALUES", severity: "medium", title: "Vida/mana/ouro fora do modelo",
    check(s) {
      const m = s.mission;
      const issues = [];
      if (m?.ready) {
        for (const u of [m.hero, ...m.own, ...m.near]) {
          if (u.state !== "dead" && !u.bodyDead && u.hp < params.hpFloor) issues.push(`vida ${u.name}#${u.id}=${u.hp}`);
          if (u.alive && u.hp < 0) issues.push(`vida<0 viva ${u.name}#${u.id}=${u.hp}`);
          if (u.mana < 0) issues.push(`mana ${u.name}#${u.id}=${u.mana}`);
          if (u.alive && u.hp > u.maxHp + 1) issues.push(`vida>máx ${u.name}#${u.id}=${u.hp}/${u.maxHp}`);
          if (u.mana > u.maxMana + 1) issues.push(`mana>máx ${u.name}#${u.id}=${u.mana}/${u.maxMana}`);
        }
        if (m.inv.heldGold < 0 || m.inv.unitGold < 0 || m.inv.money < 0) issues.push(`ouro negativo (${m.inv.heldGold}/${m.inv.unitGold}/${m.inv.money})`);
      }
      if (s.hero && s.hero.gold < 0) issues.push(`ouro do herói ${s.hero.gold}`);
      if (s.hero) for (const [id, n] of s.hero.inventory) if (!(n >= 1) || !Number.isInteger(n)) issues.push(`pilha inválida ${id}x${n}`);
      return issues.length ? { key: issues[0].replace(/[#=\-\d.\/()]+/g, "").slice(0, 40), detail: issues.slice(0, 4).join("; ") } : null;
    },
  },
  {
    id: "HERO_ATTACK_DROPPED", severity: "high", title: "Herói perde a ordem de ataque com o inimigo no alcance (ex.: Heal escolhida + vida cheia)",
    // `ctx.expect` é preenchido pelo macaco quando ele clica num inimigo com a unidade ativa: a ordem deve ser 'attack' até o alvo morrer
    check(s, ctx) {
      const m = s.mission, e = ctx.expect;
      if (!m?.ready || !e || e.kind !== "attack") return null;
      if (blocked(m)) return null;
      const u = [m.hero, ...m.own].find(x => x.id === e.actor) ?? m.hero;
      const t = [...m.near, ...m.own].find(x => x.id === e.target);
      if (!u.alive || !u.active || !t || !t.active || t.helpless || t.invisible) { ctx.expect = null; return null; }
      if (u.order === "attack" && u.orderTarget === e.target) { e.seen = true; return null; }
      if (healChosenAndAllHealthy(m, u)) { ctx.expect = null; return null; }   // fiel ao original: Heal escolhida + ninguém ferido = unidade parada
      if (m.tick - e.tick < 4) return null;
      if (u.order === "none" && dist(u, t) <= u.range + 0.5) {
        ctx.expect = null;
        return { key: `sel=${u.selSpell ?? "none"}`, detail: `ordem de ataque em ${t.name}#${t.id} virou '${u.order}' (estado ${u.state}) com o alvo vivo a ${dist(u, t).toFixed(1)} células (alcance ${u.range}); magia escolhida=${u.selSpell}, mana ${u.mana}/${u.maxMana}, vida ${u.hp}/${u.maxHp}` };
      }
      return null;
    },
  },
  {
    id: "HERO_IDLE_WITH_ENEMY", severity: "high", title: "Herói parado por > 3 s com inimigo vivo no alcance",
    check(s, ctx) {
      const m = s.mission, mem = ctx.mem("HERO_IDLE_WITH_ENEMY");
      if (!m?.ready) { mem.ticks = 0; return null; }
      const h = m.hero;
      const foe = m.near.find(u => u.hostile && u.active && !u.helpless && !u.invisible && !u.phased && dist(h, u) <= h.range + 0.5);
      const idle = h.alive && h.active && h.order === "none" && h.state === "idle" && h.cooldown === 0 && !healChosenAndAllHealthy(m, h);   // Heal escolhida + todos com vida cheia: o mago fica parado como no original
      if (!blocked(m) && idle && foe) {
        mem.ticks = (mem.ticks ?? 0) + Math.max(0, m.tick - (mem.last ?? m.tick));
        mem.last = m.tick;
        if (mem.ticks >= params.stallSec * TPS) { mem.ticks = -1e9; return { key: `sel=${h.selSpell ?? "none"}`, detail: `parado desde ${(params.stallSec)} s com ${foe.name}#${foe.id} a ${dist(h, foe).toFixed(1)} células (alcance ${h.range}); magia escolhida=${h.selSpell}, mana ${h.mana}` }; }
      } else if (mem.ticks > 0) mem.ticks = 0;
      mem.last = m.tick;
      return null;
    },
  },
  {
    id: "UNIT_STUCK", severity: "medium", title: "Unidade com ordem de mover presa no mesmo lugar por > 20 s",
    check(s, ctx) {
      const m = s.mission, mem = ctx.mem("UNIT_STUCK");
      if (!m?.ready) return null;
      mem.pos ??= new Map();
      if (blocked(m)) { mem.pos.clear(); return null; }
      for (const u of [m.hero, ...m.own]) {
        if (!u.alive || !u.active || u.suspended) { mem.pos.delete(u.id); continue; }
        const key = `${u.cx},${u.cy}`;
        const moving = u.order === "move" || (u.order === "attack" && u.state === "move");
        const p = mem.pos.get(u.id);
        if (!moving || !p || p.key !== key || p.order !== u.order) { mem.pos.set(u.id, { key, order: u.order, tick: m.tick, done: false }); continue; }
        if (!p.done && m.tick - p.tick >= params.stuckSec * TPS) {
          p.done = true;
          return { key: `${u.hero ? "hero" : "unit"}:${u.order}`, detail: `${u.name}#${u.id} com ordem '${u.order}' (estado ${u.state}) parado em ${key} por ${params.stuckSec} s` };
        }
      }
      return null;
    },
  },
  {
    id: "CURSOR_COVERED", severity: "high", title: "Cursor do jogo coberto por janela/objeto (z-order)",
    check(s, ctx) {
      const m = s.mission, mem = ctx.mem("CURSOR_COVERED");
      if (!m?.ready || !m.cursor.inside || !ctx.mouseMoved) { mem.n = 0; return null; }
      if (m.cursor.above.length) {
        if (mem.frame === s.frame) return null;
        mem.frame = s.frame; mem.n = (mem.n ?? 0) + 1;
        if (mem.n >= params.cursorPersist) { mem.n = -1e9; return { key: m.cursor.above[0].replace(/\d+/g, "#"), detail: `${m.cursor.above.join(", ")} está acima do cursor (idx ${m.cursor.idx}/${m.cursor.n}); janela modal=${m.windows.modal}, inventário=${m.windows.inv}, livro=${m.windows.book}` }; }
      } else if (mem.n > 0) mem.n = 0;
      return null;
    },
  },
  {
    id: "CURSOR_INVISIBLE", severity: "medium", title: "Cursor invisível com o mouse sobre o quadro",
    check(s, ctx) {
      const mem = ctx.mem("CURSOR_INVISIBLE");
      const m = s.mission;
      let bad = null;
      if (m?.ready && ctx.mouseMoved && m.cursor.inside && (!m.cursor.visible || !m.cursor.hasTexture || m.cursor.alpha <= 0)) bad = { key: "mission", detail: `sprite do cursor visible=${m.cursor.visible} textura=${m.cursor.hasTexture} alpha=${m.cursor.alpha}` };
      else if (m?.ready && m.cursor.inside && ctx.mouseMoved && m.cursor.css !== "none") bad = { key: "mission-css", detail: `cursor do sistema "${m.cursor.css}" visível além do cursor desenhado` };
      else if (!m?.ready && s.scene !== "mission" && ctx.mouseMoved && !s.switching && (s.css === "none")) bad = { key: `css-none:${s.scene}`, detail: `cena ${s.scene} com style.cursor="none" e sem cursor desenhado pelo jogo` };
      if (!bad) { mem.n = 0; return null; }
      mem.n = (mem.n ?? 0) + 1;
      if (mem.n >= params.cursorPersist) { mem.n = -1e9; return bad; }
      return null;
    },
  },
  {
    id: "ITEM_MIRROR", severity: "medium", title: "Itens do herói (sim) diferem da mochila+equipamento",
    check(s) {
      const m = s.mission;
      if (!m?.ready || m.windows.dragging || m.ended) return null;
      const a = JSON.stringify(m.inv.mirror), b = JSON.stringify(m.inv.packMirror);
      return a === b ? null : { key: "mirror", detail: `Unit.items=${a.slice(0, 160)} x mochila=${b.slice(0, 160)}` };
    },
  },
  {
    id: "SCENE_STUCK", severity: "high", title: "Troca de cena que não termina",
    check(s, ctx) {
      const mem = ctx.mem("SCENE_STUCK");
      if (!s.switching && !s.pending) { mem.since = null; return null; }
      mem.since ??= Date.now();
      if (Date.now() - mem.since > 30000) { mem.since = Date.now() + 1e9; return { key: s.scene, detail: `cena ${s.scene} em troca (switching=${s.switching}, pending=${s.pending}) há > 30 s` }; }
      return null;
    },
  },
  {
    id: "FREEZE", severity: "high", title: "Congelamento (passo de quadros lento ou página sem resposta)",
    // picos isolados (a máquina é compartilhada com outras frentes) não contam: precisa de 2 passos seguidos acima de freezeMs/2 ou 1 acima de 4x
    check(s, ctx) {
      const mem = ctx.mem("FREEZE");
      const slow = ctx.wall > params.freezeMs / 2;
      mem.streak = slow ? (mem.streak ?? 0) + 1 : 0;
      if (ctx.wall > params.freezeMs * 4 || (mem.streak >= 2 && ctx.wall > params.freezeMs / 2)) { mem.streak = 0; return { key: s.scene, detail: `${ctx.wall} ms em tempo real para ${ctx.frames} quadros (cena ${s.scene}, objetos ${s.nodes})` }; }
      return null;
    },
  },
  {
    id: "NODE_LEAK", severity: "medium", title: "Vazamento: contagem de objetos Pixi só cresce",
    check(s, ctx) {
      const mem = ctx.mem("NODE_LEAK");
      if (s.switching) return null;
      mem.series ??= []; mem.lastT = mem.lastT ?? 0;
      const t = ctx.simSec;
      if (t - mem.lastT < 2) return null;
      mem.lastT = t;
      mem.series.push(s.nodes);
      if (mem.series.length > 40) mem.series.shift();
      const a = mem.series;
      if (a.length < params.leakMinSamples || mem.done) return null;
      const last = a.slice(-params.leakMinSamples);
      let ok = true;
      for (let i = 1; i < last.length; i++) if (last[i] < last[i - 1] * 0.99) ok = false;
      const growth = last[last.length - 1] - last[0];
      if (ok && growth >= params.leakMinGrowth && last[last.length - 1] / Math.max(1, last[0]) >= params.leakRatio) {
        mem.done = true;
        return { key: s.scene, detail: `objetos Pixi ${last[0]} -> ${last[last.length - 1]} em ${params.leakMinSamples} amostras sem queda` };
      }
      return null;
    },
  },
];

/** Regras do console do navegador (erros/avisos). `noise` = padrões ignorados (ruído conhecido do ambiente, não do jogo). */
export const CONSOLE_NOISE = [
  /favicon\.ico/i, /Failed to load resource: the server responded with a status of 404 \(Not Found\)$/, /\[vite\]/i,
  /GPU stall/i, /GroupMarkerNotSet/i, /AudioContext/i, /autoplay/i, /Download the React DevTools/i,
  /ResizeObserver loop/i, /net::ERR_ABORTED/i,
];

export function consoleFinding(c) {
  if (CONSOLE_NOISE.some(rx => rx.test(c.text))) return null;
  if (c.type === "http404" && /favicon/.test(c.text)) return null;
  const norm = c.text.replace(/\d+/g, "#").replace(/0x[0-9a-f]+/gi, "0x#").replace(/\s+/g, " ").slice(0, 110);
  const sev = c.type === "pageerror" || c.type === "error" ? "high" : c.type.startsWith("http") || c.type === "requestfailed" ? "medium" : "low";
  const id = c.type === "pageerror" ? "UNCAUGHT_EXCEPTION" : c.type === "error" ? "CONSOLE_ERROR" : c.type === "warning" ? "CONSOLE_WARNING" : "NETWORK_FAILURE";
  return { rule: id, severity: sev, key: norm, detail: c.text.slice(0, 400) };
}

export const RULE_TITLES = Object.fromEntries([
  ...RULES.map(r => [r.id, { title: r.title, severity: r.severity }]),
  ["UNCAUGHT_EXCEPTION", { title: "Exceção não tratada na página", severity: "high" }],
  ["CONSOLE_ERROR", { title: "console.error durante o jogo", severity: "high" }],
  ["CONSOLE_WARNING", { title: "console.warn durante o jogo", severity: "low" }],
  ["NETWORK_FAILURE", { title: "Recurso não carregado (HTTP >= 400 / rede)", severity: "medium" }],
  ["ESC_NOT_CLOSING", { title: "Janela aberta que não fecha com Esc", severity: "medium" }],
  ["KEY_NO_EFFECT", { title: "Tecla do README sem efeito", severity: "low" }],
  ["SAVE_LOAD_DIFF", { title: "Salvar e carregar muda o estado", severity: "high" }],
  ["ITEM_CONSERVATION", { title: "Item duplicado ou perdido entre mochila/equipamento/chão", severity: "high" }],
  ["SCENE_CHANGED_UNEXPECTEDLY", { title: "Cena mudou sem pedido (informativo)", severity: "low" }],
  ["PROBE_ERROR", { title: "Erro do próprio fuzzer numa sonda", severity: "low" }],
]);
