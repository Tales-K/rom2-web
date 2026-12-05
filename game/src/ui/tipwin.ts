import { Container, Graphics, Sprite } from "pixi.js";
import { frame, loadMenuKit, menuKitNow, type MenuKit } from "./menukit";
import { pushKeyLayer } from "./modal";
import { makeText, pixelAdvance } from "./text";
import { bevelButton } from "./bevelbtn";

/**
 * Janela de dica do original ("Show tips next time" + CLOSE), aberta sobre a cidade/taverna/loja em 640×480 (ui/frame640.ts).
 * Texto em font2 dourada (0xbd9e4a) justificado, passo de linha 12 px, dentro da moldura dos menus (ui/menukit.ts).
 * Medido em refs/original/{town,inn,shop}_tip.png (bordas da moldura, F4 parte 1): 304×192, cidade em x=328, taverna em x=160 (y=0);
 * a loja 304×127. A caixa "Show tips next time" é o quadro pequeno do radiob.256 (radio_05 ligada / radio_04 desligada, 16×16),
 * casado pixel a pixel nas 5 capturas (erro 0,1): (w−263, h−32) na cidade e na taverna.
 * A caixa "Show tips next time" fica salva (localStorage) e vale para as 3 telas; desligada, a janela não abre mais.
 */
const KEY = "allods2web.showTips";
const GOLD = 0xbd9e4a;

export function tipsEnabled(): boolean {
  try { return localStorage.getItem(KEY) !== "0"; } catch { return true; }
}
export function setTipsEnabled(v: boolean): void {
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* sem armazenamento */ }
}

export interface TipWindow { root: Container; close(): void; readonly closed: boolean }

/**
 * O controle de texto do exe (0x4d4e9b; janela de dica 0x4deca4), regra lida do código e conferida palavra a palavra nas capturas:
 * - parágrafos separados por CR LF (0x45d2b5), cada um aparado e quebrado em `width` (= largura do retângulo, 0x45ccbb): cabe a
 *   palavra cujo prefixo COM o espaço seguinte mede < `width` (estrito); o resto inteiro entra se medir < `width`; a 1ª palavra
 *   sempre entra. O recuo da 1ª linha NÃO entra na quebra.
 * - desenho (0x45e01d): só a 1ª linha do texto todo recua `indent` (= largura do '@' da fonte, +0x80 do .dat: font2 6, font1 10) e
 *   justifica em `width − indent`; todas as linhas menos a última são justificadas (0x45da67: folga = (largura − soma das palavras)
 *   ÷ (palavras − 1) em double, cada palavra em trunc(x)); a última sai corrida, com o espaço da fonte. As linhas não guardam o CR,
 *   então o fim de parágrafo no meio do texto também justifica.
 * - largura (0x45cb59): avanço de cada letra (.dat + espaçamento), o espaço = .dat + espaçamento + meia célula (`pixelAdvance`).
 * `lines` = linhas visíveis (0x8c = min(altura ÷ passo, linhas)); `absX` = x absoluto do retângulo na tela 1024×768 de referência.
 */
export function exeText(text: string, width: number, o: { color?: number; pitch?: number; font?: "font1" | "font2"; upper?: boolean; indent?: number; lines?: number; absX?: number } = {}): Container {
  const font = o.font ?? "font2", pitch = o.pitch ?? 12, indent = o.indent ?? (font === "font2" ? 6 : 10);
  const c = new Container();
  const mk = (s: string) => makeText(s, { font, color: o.color ?? GOLD, shadow: true });
  const adv = (s: string) => pixelAdvance(font, s) ?? mk(s).width;
  const src = (o.upper ?? font === "font2") ? text.toUpperCase() : text;
  const lines: string[] = [];
  for (const para of src.split(/\r?\n/)) {
    let rest = para.trim();
    while (rest.length) {
      if (adv(rest) < width) { lines.push(rest); break; }
      let cut = 0, pos = 0;
      for (;;) {
        const i = rest.indexOf(" ", pos);
        const next = i < 0 ? rest.length : i + 1;
        if (adv(rest.slice(0, next)) < width) { cut = next; pos = next; if (i < 0) break; continue; }
        if (cut === 0) cut = next;   // palavra maior que a coluna: entra sozinha
        break;
      }
      lines.push(rest.slice(0, cut).trimStart());
      rest = rest.slice(cut).trimStart();
    }
  }
  const n = Math.min(lines.length, o.lines ?? lines.length);
  for (let i = 0; i < n; i++) {
    const line = lines[i].trimEnd(), x0 = i === 0 ? indent : 0, y = i * pitch;
    const justify = i !== lines.length - 1 || (i === 0 && adv(line) > width);
    if (!justify) {
      // corrida: cada palavra no avanço acumulado da linha (o mesmo que desenhar a linha inteira)
      let at = 0;
      for (const w of line.split(" ")) { if (w) { const t = mk(w); t.position.set(x0 + at, y); c.addChild(t); } at += adv(w + " "); }
      continue;
    }
    const words = line.split(/ +/).filter(Boolean);
    const sum = words.reduce((a, w) => a + adv(w), 0);
    const room = width - x0 - sum;
    const gap = words.length < 2 ? room : room / (words.length - 1);
    // x em coordenadas absolutas da tela (0x4d5134 converte o retângulo do controle): o arredondamento do double depende da magnitude
    // (town_click_gate_guard: "that"/"you" no fim da linha caem 1 px antes só com a origem em 396; casa as 4 linhas medidas)
    const ax = o.absX ?? 0;
    let x = ax + x0;
    for (const w of words) { const t = mk(w); t.position.set(Math.trunc(x) - ax, y); c.addChild(t); x += adv(w) + gap; }
  }
  return c;
}

/** Texto justificado (`ragged` = alinhado à esquerda com espaço fixo `space`, as janelas de dica do Multiplayer) em font2 (maiúsculas), colunas de `width` px, `pitch` px entre linhas. `space` = espaço mínimo (decide as quebras);
 *  a última linha usa `lastSpace` (janela de mensagem: mínimo 11, última linha com 9 — m20_dialog_1 x town_click_gate_guard). */
export function justified(text: string, width: number, color = GOLD, pitch = 12, font: "font1" | "font2" | "font4" = "font2", upper = true, space = 8, indent = 0, lastSpace = space, ragged = false, wrapFull = false): Container {
  const c = new Container();
  const words = (upper ? text.toUpperCase() : text).split(/\s+/).filter(Boolean);
  const mk = (s: string) => makeText(s, { font, color, shadow: true });
  const lines: { w: string[]; ww: number[] }[] = [];
  let cur: string[] = [], curW: number[] = [], len = 0;
  for (const w of words) {
    const ww = mk(w).width;
    const avail = lines.length || wrapFull ? width : width - indent;   // wrapFull: as quebras ignoram o recuo (janelas de dica do Multiplayer; o recuo só desloca/estica a 1ª linha)
    if (cur.length && len + space + ww > avail) { lines.push({ w: cur, ww: curW }); cur = []; curW = []; len = 0; }
    len += (cur.length ? space : 0) + ww;
    cur.push(w); curW.push(ww);
  }
  if (cur.length) lines.push({ w: cur, ww: curW });
  lines.forEach((ln, i) => {
    const last = i === lines.length - 1;
    const natural = ln.ww.reduce((a, b) => a + b, 0);
    const off = i === 0 ? indent : 0;
    const gap = !ragged && !last && ln.w.length > 1 ? (width - off - natural) / (ln.w.length - 1) : (ragged ? space : lastSpace);
    let x = off;
    ln.w.forEach((w, k) => {
      const t = mk(w);
      t.position.set(Math.round(x), i * pitch);
      c.addChild(t);
      x += ln.ww[k] + gap;
    });
  });
  return c;
}

/**
 * Texto em font2 CENTRADO linha a linha, com espaço entre palavras de `space` px e quebra em `width` px (descrição do local no mapa-múndi:
 * refs/original/gm_*: espaço de 7 px, passo de 10 px). A origem do contêiner é o centro horizontal da 1ª linha.
 * Quebra pela regra do controle de texto do exe (0x45ccbb, a mesma de `exeText`): a palavra cabe se o prefixo da linha até ela, COM o espaço
 * seguinte (a última palavra do texto não tem), medido como o exe (`pixelAdvance`), fica < `width`. Nas descrições do original a
 * largura fica em (317, 320]: "…RAMPAGING SQUIRRELS BEFORE " (317) cabe, "…BEFORE HE GETS " (320) e "…AND RESTORE " (321) não; o
 * mapa-múndi usa 320 [est] (o topo do intervalo).
 */
export function centeredWords(text: string, width: number, color: number, pitch = 10, space = 7, font: "font1" | "font2" | "font4" = "font2", upper = true): Container {
  const c = new Container();
  const words = (upper ? text.toUpperCase() : text).split(/\s+/).filter(Boolean);
  const mk = (s: string) => makeText(s, { font, color, shadow: false });
  const adv = (s: string) => pixelAdvance(font, s) ?? mk(s).width;
  const lines: string[][] = [];
  let cur: string[] = [], len = 0;
  words.forEach((w, i) => {
    const ww = adv(w), next = i < words.length - 1 ? space : 0;
    if (cur.length && len + space + ww + next >= width) { lines.push(cur); cur = []; len = 0; }
    len += (cur.length ? space : 0) + ww; cur.push(w);
  });
  if (cur.length) lines.push(cur);
  // centragem: x = centro − floor(largura/2), a largura medida como o exe, com o espaço seguinte em toda linha menos a última do texto
  // (gm_d_42: "…OF A" 274 + 7 → começa 140 px à esquerda do centro; "RESTORE THE PEACE" 104 → 52)
  lines.forEach((ln, i) => {
    const total = ln.reduce((a, w) => a + adv(w), 0) + space * (ln.length - 1) + (i < lines.length - 1 ? space : 0);
    let x = -Math.floor(total / 2);
    ln.forEach(w => { const t = mk(w); t.position.set(x, i * pitch); c.addChild(t); x += adv(w) + space; });
  });
  return c;
}

/**
 * Abre a janela de dica em (x, y) do `parent` (coordenadas 640×480). Modal: bloqueia cliques na cena e o teclado (Esc/Enter fecham).
 * `onClose` roda ao fechar (qualquer forma).
 */
export function showTipWindow(parent: Container, opts: { text: string; x: number; y: number; w?: number; h?: number; textW?: number; indent?: number; small?: boolean; textPos?: [number, number]; check?: [number, number]; btn?: [number, number]; onClose?: () => void }): TipWindow {
  const w = opts.w ?? 304, h = opts.h ?? 192;
  const root = new Container();
  const shield = new Graphics().rect(-2000, -2000, 5000, 5000).fill({ color: 0x000000, alpha: 0.001 });
  shield.eventMode = "static";
  root.addChild(shield);
  const win = new Container();
  win.position.set(opts.x, opts.y);
  root.addChild(win);
  const fr = new Container();
  win.addChild(fr);
  const buildFrame = (kit: MenuKit | undefined) => {
    fr.removeChildren().forEach(c => c.destroy({ children: true }));
    fr.addChild(frame(kit ?? { ok: false, lm: [], scr: [], radio: [] }, w, h, opts.small !== false, 1));
  };
  buildFrame(menuKitNow());
  if (!menuKitNow()?.ok) void loadMenuKit().then(k => { if (k.ok && !root.destroyed) buildFrame(k); });

  const textX = 23 + (opts.textPos?.[0] ?? -3);
  const body = exeText(opts.text, opts.textW ?? 264, { indent: opts.indent, absX: 192 + opts.x + textX });   // a arte 640×480 fica em x=192
  body.position.set(textX, 22 + (opts.textPos?.[1] ?? 1));
  win.addChild(body);

  // caixa "Show tips next time" (radio_05/04 do radiob.256) + botão CLOSE (linha de baixo)
  let on = tipsEnabled();
  const gem = new Container();
  const box = new Sprite();
  const plain = new Graphics();   // sem o kit (carregando ou ausente): um quadrado no lugar
  gem.addChild(plain, box);
  const drawGem = () => {
    const kit = menuKitNow();
    const tex = kit?.ok ? kit.radio[on ? 5 : 4] : undefined;
    box.visible = !!tex;
    if (tex) box.texture = tex;
    plain.clear();
    if (!tex) { plain.rect(2, 2, 12, 12).fill(0x1a0f1c).stroke({ color: 0x8a7a50, width: 1 }); if (on) plain.rect(4, 4, 8, 8).fill(0xa050d0); }
  };
  drawGem();
  if (!menuKitNow()?.ok) void loadMenuKit().then(() => { if (!root.destroyed) drawGem(); });
  gem.position.set(opts.check?.[0] ?? w - 263, opts.check?.[1] ?? h - 32);
  gem.label = "show_tips";   // ui/hitdebug.ts
  gem.eventMode = "static"; gem.cursor = "pointer";
  gem.on("pointertap", () => { on = !on; setTipsEnabled(on); drawGem(); });
  // palavra a palavra, 8 px visíveis entre elas (medido nas 5 capturas: 414–439, 447–466, 474–497, 505–526 na taverna = o espaço
  // de 7 do exe), começando 21 px à direita da caixa e 2 px abaixo (taverna 393→414, cidade 561→582, loja 397→418, criação 393→414 e
  // 465→486). Linha única = a última do controle, corrida; o recuo do '@' fica dentro dos 21 px [est]
  const lbl = exeText("SHOW TIPS NEXT TIME", 400, { indent: 0 });
  lbl.position.set(gem.x + 21, gem.y + 2);
  lbl.label = "show_tips";
  lbl.eventMode = "static"; lbl.cursor = "pointer";
  lbl.on("pointertap", () => { on = !on; setTipsEnabled(on); drawGem(); });
  win.addChild(gem, lbl);

  let closed = false;
  const btn = bevelButton("CLOSE", 80, 18, () => close());
  btn.position.set(w - 108 + (opts.btn?.[0] ?? -3), h - 33 + (opts.btn?.[1] ?? 2));
  win.addChild(btn);

  const pop = pushKeyLayer(e => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") close(); });
  function close(): void {
    if (closed) return;
    closed = true;
    pop();
    if (!root.destroyed) root.destroy({ children: true });
    opts.onClose?.();
  }
  root.on("destroyed", () => { if (!closed) { closed = true; pop(); opts.onClose?.(); } });
  parent.addChild(root);
  return { root, close, get closed() { return closed; } };
}
