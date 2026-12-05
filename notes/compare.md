# Comparação automática original × nosso (`tools/refcap`)

## Como rodar

```
# fluxo completo: captura o nosso jogo + compara com o que houver em refs/original + escreve o relatório
.venv\Scripts\python.exe tools/refcap/run_all.py                 # todos os cenários
.venv\Scripts\python.exe tools/refcap/run_all.py --only menu_main,mission10_idle
.venv\Scripts\python.exe tools/refcap/run_all.py --skip-capture  # só compara (refs/ours como está)
.venv\Scripts\python.exe tools/refcap/run_all.py -- --shift 0 --de 15   # opções extras para o compare.py

# partes separadas
node tools/refcap/ours/capture.mjs [--only ids] [--headful] [--realtime] [--list]
.venv\Scripts\python.exe tools/refcap/compare.py [--only ids] [--render-missing]
.venv\Scripts\python.exe tools/refcap/test_compare.py --real     # validação do comparador
```

Pré-requisitos: o Vite já rodando em `http://127.0.0.1:5173/` (o script não o inicia nem o reinicia), Node 18+,
`npm install` feito uma vez em `tools/refcap/ours` (puppeteer-core 24.43.1, ver `docs/DOWNLOADS.md`) e o Chrome ou Edge
instalados (caminhos padrão de Program Files; outro: `--browser` ou a variável `REFCAP_BROWSER`).

Saídas:
- `refs/ours/<id>.png` (1024×768, DPR 1) ou `<id>_000.png…` (sequências) + `refs/ours/<id>.json` (mouse, cursor, cena,
  avisos, versão do navegador) + `refs/ours/_capture.json` (resumo).
- `docs/COMPARE/report.md` (sumário por gravidade, itens acionáveis, achados do nosso lado, seção por cenário),
  `docs/COMPARE/report.json` (o mesmo em JSON) e `docs/COMPARE/<id>.png` (painéis + recortes).

## Captura do nosso jogo (`tools/refcap/ours/capture.mjs` + `recipes.mjs`)

- Chrome headless ("new") com WebGL por software (ANGLE/SwiftShader): resultado independe da GPU. Viewport 1024×768,
  `deviceScaleFactor` 1; o script confere que o canvas está em (0,0) com 1024×768 antes de começar.
- Herói: criado uma vez pela própria tela de criação (`ChargenScene.pickWin(1)` + `accept()`: guerreiro "Aldor");
  herói+progresso ficam em memória e são restaurados em `game.state` antes de cada cenário (não depende do formato do save).
- Cada cenário tem uma receita em `recipes.mjs` (troca de cena com `game.go`, espera `game.scenes` terminar, mouse por
  coordenadas do canvas, campos internos das cenas: `game.scenes.current.<campo>` e `window.__mission`).
  Missão: espera `__mission.ready`, fecha os diálogos (exceto `mission10_start`) e **pausa a simulação**
  (`userPaused`, sem a mensagem) para o estado não mudar; `mission10_idle` roda com a simulação ligada.
  Vida a 50% em `mission_hero_hurt`; cursores sobre terreno livre/célula bloqueada/inimigo/NPC achados pela grade do
  mundo; para inimigo/amigo o herói é **teleportado** para ~3 células do alvo (estado artificial, anotado no .json).
- Recarga do Vite (outra frente salvou um arquivo): detectada pela navegação do quadro principal; o cenário é repetido
  (até `--retries`, padrão 3).
- Cursor: na missão o cursor é desenhado no canvas (sai no PNG). Fora da missão o cursor temático é CSS e não sai em
  screenshots: ele é **composto** no PNG na posição do mouse (ponta do `url(...) x y`). Se o canvas estiver com cursor
  do sistema (`pointer`/`default`), nada é desenhado e o .json registra o aviso — isso já é uma divergência.
- Sequências: por padrão **tempo virtual** — `performance.now` é congelado e avançado `interval_ms` por quadro e o ticker
  do Pixi é avançado à mão (`app.ticker.update(t)`), então os 30 quadros cobrem exatamente 3 s mesmo com o WebGL lento.
  Animações baseadas em `setTimeout` não andam nesse modo; `--realtime` usa o relógio real (instantes no .json).
- Posições do mouse usadas (o original deve usar as mesmas): neutra 1012,756; "Novo jogo" 405,149; taverna = centro
  da região `inn` da máscara da cidade; missão = célula livre a ~4 células do herói (ver `mouse` no .json).

## Comparador (`tools/refcap/compare.py`)

1. **Alinhamento:** os dois lados em 1024×768 (tamanho diferente é reamostrado, com aviso); busca de deslocamento global
   inteiro em ±`--shift` (padrão 8 px; grosso a 1/4 e fino em resolução cheia), aplicado ao nosso.
2. **Diferença:** ΔE 1976 (Lab) por pixel e SSIM local (janela uniforme 9×9, luminância). Bloco de 4×4 px diverge se
   ΔE médio > `--de` (12) ou SSIM médio < `--ssim` (0,55). Blocos são dilatados, agrupados em componentes conexos e
   regiões a ≤ `--merge` px (12) são unidas; núcleos < `--min-area` px² (48) são descartados.
3. **Classificação** (nesta ordem):
   - `cursor`: região ≤ 64×64 junto da posição do mouse registrada em `refs/{ours,original}/<id>.json`;
   - `posicao deslocada`: busca de molde ±24 px — a maioria dos pixels divergentes passa a casar com um deslocamento
     (≥ 60% e +30 pontos sobre o deslocamento zero); ou par extra+faltando de mesmo tamanho e mesmo conteúdo;
   - `estilo/cor diferente`: bordas correlacionadas (> 0,45) nos dois lados → mesma forma, cor/brilho diferente;
   - `extra no nosso` / `faltando no nosso`: o lado cujo interior destoa do anel em volta (média/desvio em Lab;
     o anel é igual nos dois lados), ou o lado com muito mais energia de borda;
   - `estilo/forma diferente`: os dois têm conteúdo, estruturas diferentes (ex.: texto/arte trocados).
4. **Sequências:** fração de transições em que cada pixel muda (> 10 níveis); componentes animados de cada lado,
   quadros distintos por componente; `sem animacao onde o original anima` quando o nosso não tem atividade (≤ 15% do
   pico do original ou um único quadro distinto) numa área de +48 px em volta; o inverso vira `anima so no nosso`.
   Componentes junto do mouse são tratados como cursor. Sem original, o relatório descreve o que anima no nosso
   (ex.: "nada anima além do cursor").
5. **Gravidade** = % da tela × intensidade × peso da categoria (extra/faltando/sem animação 1,0; forma 0,8; cor 0,6;
   deslocada 0,5; cursor 0,35; animação ausente ×3). ALTA ≥ 1, média ≥ 0,2.
6. **Arquivo provável:** pelo prefixo do cenário (menu_→MenuScene.ts, town_→TownScene.ts…) e, na missão, pela posição
   (x ≥ 848 → `mission/hud.ts`; topo → `hud.say`; resto → `mission/view.ts`/`fog.ts`); a seção de cada cenário lista
   quantos candidatos a elementos inventados `docs/PROVENANCE.md` tem nesses arquivos.

Em toda execução o comparador avisa (stderr e relatório) quais cenários **não têm referência original**.

## Como interpretar

- Comece pelo **Sumário por gravidade** e pelos **Itens acionáveis** (verbo: REMOVER, ACRESCENTAR, REPOSICIONAR, TROCAR,
  ANIMAR). Confira a imagem `docs/COMPARE/<id>.png`: painéis ORIGINAL | NOSSO | DIFERENÇA (caixas numeradas, cor =
  categoria: vermelho extra, azul faltando, amarelo deslocada, roxo cor, rosa forma, cinza cursor, verde sem animação)
  e, embaixo, recortes ampliados original|nosso das 8 principais regiões.
- SSIM médio perto de 1 e poucas regiões = tela fiel. Uma tela inteira divergente (SSIM < 0,5) costuma significar
  estado diferente (outra cena, diálogo aberto, câmera em outro lugar) — confira o estado antes de mexer no código.
- "Achados da captura do nosso jogo" valem mesmo sem original (cursor do Windows, nada anima etc.).

## Limitações

- Heurística, não semântica: em fundos muito texturizados uma regiao "extra" pode sair como "estilo/forma"; texto
  diferente aparece como "estilo/forma". O verbo sugerido é ponto de partida, não diagnóstico.
- Estado tem de bater: câmera da missão, posição do herói, mouse, fase de animações (tochas, água) e névoa diferem
  entre as capturas → regiões espúrias. Por isso as missões são pausadas e as posições do mouse ficam no .json.
- O original roda em DirectDraw com paleta; nossa arte é WebP (q92/95, PSNR 31–40 dB) e reescalada 1,6× em várias
  telas: o limiar ΔE 12 ignora esse ruído, mas bordas de texto podem acusar pequenas regiões.
- Sequências no tempo virtual não avançam animações por `setTimeout`/`setInterval`.
- Teleporte do herói nos cenários de cursor sobre inimigo/amigo; o original precisa mostrar situação equivalente.
- Ver também a entrada [REF-NOSSO] em docs/GAPS.md.


## Cenários genéricos (hover, pressed, janelas) — frente FIDELIDADE-MENU

Cenário **sem receita** em `ours/recipes.mjs` que tenha o campo `scene` usa a receita genérica (`genericRecipe`): `scene`/`scene_params`
(cena do jogo), `setup` (JS com `sc` = cena atual), `saves: n` / `nosave: true` (saves no localStorage antes de abrir a cena),
`click_before: [[x,y],...]` (cliques reais), **`mouse: [x,y]`** (ação de mover o mouse, pixels do cliente 1024×768) e `press: true`
(botão esquerdo apertado até a captura). O original é capturado com os MESMOS pontos por `tools/refcap/original/run_menu.py`
(`--phase menu_nosave|menu|load|load_many|load_nosave|chargen|chargen_b`), que lê `scenarios.json`; usa a trava `scratch/refcap.lock`
(uma instância do jogo por vez). Em paralelo com outras capturas: `REFCAP_PROFILE=<pasta>` dá um perfil de Chrome próprio ao
`capture.mjs`, e `compare.py --out <pasta>` evita sobrescrever `docs/COMPARE/report.*`.

## Campos novos dos cenários (19/10, frente CAPTURAS-ORIGINAL)

`enter` ("town" | "inn" | "shop") + `town` (1..3) + `campaign` ({done,town,stage}) abrem a cena no estado de campanha pedido (como `enterTown/enterInn`);
`pre` = passos em ordem (`["click",x,y]`, `["rclick",x,y]`, `["move",x,y]`, `["key","esc"|"enter"|"backspace"]`, `["type","txt"]`, `["wait",seg]`) executados
antes de `mouse`/`press`; `orig` = como capturar o ORIGINAL (`state`, `start`, `post`; lido por `tools/refcap/original/run_city.py`). Os cenários de cidade são
gerados por `tools/refcap/city_specs.py` (idempotente: reescreve só os ids dele). Receitas da missão: `mission_game_options|quest_objectives|sound_options`
(Esc na missão 10 + clique no item).

## SSIM da interface (`roi`, FIDELIDADE-MISSÃO 19/10)
Cada cenário de scenarios.json pode ter `roi: [x0,y0,x1,y1]`: o `compare.py` calcula o SSIM médio SÓ dentro dessa caixa, sobre as imagens originais SEM o deslocamento global (a interface é ancorada na tela) e o grava em `report.json` (`ssim_roi`, `roi`) e na seção do cenário em `report.md`. Use para medir interface quando o fundo (mapa/altitude) não bate. Campos novos de cenário de missão (`tools/refcap/mission_specs.py`): `mission` (id da missão aberta por `startMission`), `keep_dialogs`, `deselect`, `live` (não pausa a simulação), `hero: "mage"` (herói mago "Gildarius"), passos `dblclick`/`drag`/tecla `pause`. Sequências com original capturado por outro script ficam sem `orig` e com `orig_by`. Executar: `python tools/refcap/mission_specs.py && python tools/refcap/original/run_mission.py [--state m10_start|m20_start|m20_town|m10_mage]` e `python tools/refcap/run_all.py --only <ids> -- --out docs/COMPARE/mission --shift 0`.

## ROI por botão e cenários `srv_*`/`mp2_*` (frente MENU-2, 19/10)
`python tools/refcap/menu2_specs.py` (idempotente) gera os cenários e acrescenta `roi` (caixa de cada botão Ok/Cancel/Yes/No) aos cenários existentes de Load/Save/Sound/Game Options/confirmação; `.venv\Scripts\python.exe tools/refcap/run_all.py --only <ids> -- --out docs/COMPARE/menu2 --shift 0` e leia `ssim_roi` em `docs/COMPARE/menu2/report.json` (o `report.json` é sobrescrito a cada execução: rode todos os ids de uma vez). Cenários de menu aceitam `pre` com `click`/`dblclick`/`key`/`type`/`move`/`wait` (mesma sintaxe do original).

## F4 — cidades e prédios (frente F6/F4, 05/12)
Linha de base nova (o nosso de 05/12 contra `refs/original`, 55 cenários `town_*` fixos, sem as sequências, Esc/Save/Options):
SSIM médio 0,975. Cenas paradas e hovers 0,984–0,994; os piores são as telas que abrem a janela de dica (taverna apertada
`town_press_inn` 0,916, Kaarg 0,891, loja 0,926, `town_tip` 0,950) e as falas (0,955–0,975; as de Kaarg com ~19 % divergente).
Captura numa worktree: Vite com `cacheDir` fora do `node_modules` (junção) e outra porta; `capture.mjs --url … --out <pasta>`,
`compare.py --ours <pasta> --out <pasta>`.

**Parte 1: a janela de dica.** Medido nas capturas do original (casamento de molde e bordas da moldura):
- a caixa "Show tips next time" é o quadro pequeno do `radiob.256` (`radio_05` ligada, `radio_04` desligada, 16×16), erro 0,1 nas
  5 telas: taverna (393,304), cidade (561,304), loja (397,402), criação B (393,584) e A (465,288). O nosso era um quadrado desenhado.
- o rótulo começa 21 px à direita da caixa e 2 px abaixo, palavra a palavra com 8 px visíveis entre elas (nas 5 telas).
- cidade e taverna: a moldura tem 304×192 (não 308), 1 px mais à direita (x = 328 / 160); o texto mantém a largura de 262; o CLOSE
  em (w − 111, h − 31).
- Resultado (erro médio dentro da janela, antes → depois): cidade 21,8 → 9,8; taverna 25,9 → 11,5; criação 13,5 → 12,3 e 5,5 → 4,2;
  loja 27,8 → 26,1; fora da janela igual. SSIM: `town_tip` 0,950 → 0,973, `inn_tip` 0,916 → 0,945, `town_press_inn` 0,916 → 0,944,
  `town_kaarg_press_inn` 0,891 → 0,919, `shop_tip` 0,924 → 0,926, `mp_chargen_a/b_tip` 0,985/0,969 → 0,988/0,972.
- Sobra na janela: o espaçamento das palavras do corpo justificado (cada linha difere 13–25 mesmo no melhor deslocamento; a regra de
  justificação do original não foi lida) e o bloco de texto da loja. O CLOSE laranja na nossa `inn_tip` é da receita (o mouse fica
  sobre o botão), não do jogo.

**Parte 2: a regra de justificação, lida do exe e conferida palavra a palavra.** O controle de texto (0x4d4e9b; dica 0x4deca4,
conversas pela mesma janela de mensagem) quebra em 0x45ccbb e desenha em 0x45e01d/0x45da67 (`ui/tipwin.ts` `exeText`):
- quebra (por parágrafo, CR LF em 0x45d2b5): cabe a palavra cujo prefixo COM o espaço seguinte mede < largura (estrito); o resto
  inteiro entra se medir < largura. A largura é a do retângulo (dica 312 − 0x14 − 0x1c = 264; criação A 360; fala 300); o recuo da
  1ª linha não entra na quebra.
- desenho: só a 1ª linha do texto recua (+0x80 do .dat = largura do '@': font2 6, font1 10) e justifica em largura − recuo; todas
  menos a última justificam com folga (largura − soma) ÷ (palavras − 1) em double e cada palavra em trunc(x); a última sai corrida.
  O x é ABSOLUTO na tela (0x4d5134 converte o retângulo): só com a origem em 396 o "that"/"you" do fim de linha do guarda do portão
  cai 1 px antes como no original (simulação das 4 linhas: casa com double em 396, não casa em 0/128/204 nem com 24/80 bits).
- medida (0x45cb59): avanço de cada letra = .dat + 2; o espaço = .dat (0) + 2 + metade da altura da célula: font2 7, font1 9. O .fnt
  gerado traz 6 no font2 (`tools/pipeline`, fora desta frente): com 6, "…ITEMS AND ARMOR," cabia na linha de `town_tip`.
- de quebra, a janela da loja e a da criação B estavam fora do lugar (bordas medidas): loja em (164,162) 304×128 (era 161,160 304×127),
  criação B em (160,280) 304×192 (era 159, 306 de largura); as duas usam agora a posição de texto padrão (20,23).
- Resultado, palavras fora do lugar (início de cada palavra por linha, original × nosso) antes → depois: `town_tip` 38/71 → 2 (as 2
  sob o nosso cursor), `inn_tip`/`town_press_inn`/`town_kaarg_press_inn` 31/67 → 0, `shop_tip` 44/45 → 0, criação B 37/77 → 0,
  A 11/23 → 0; falas: guarda do portão 10/37 → 0, druidas 13/22 e 2/20 → 0, Kaarg 2–18 → 0, `inn_messenger_talk` 14/27 → 0,
  `m20_dialog_1` 5/18 → 0. Erro médio dentro da janela: cidade 8,9 → 2,0, taverna 10,4 → 1,7, loja 25,1 → 2,3, criação 11,3/3,8 →
  1,6/1,3. SSIM: `town_tip` 0,974 → 0,990, `inn_tip` 0,945 → 0,964, `town_press_inn` 0,944 → 0,963, `town_kaarg_press_inn` 0,919 →
  0,938, `shop_tip` 0,921 → 0,965, criação A/B 0,988/0,972 → 0,993/0,993.
- fica: a variante sem retrato da janela de mensagem ("Game paused…") e o rótulo "Show tips next time" seguem no `justified` antigo;
  o painel de texto do HUD da missão (`mission/hud.ts`) é da outra frente.

**Parte 3: as janelas de conversa da cidade (Kaarg, acampamento dos druidas, Plagat) e da taverna.** Moldura, retrato e botão já
casavam (0 px nos 4 cantos e no retrato); o texto entrou na parte 2. O que faltava:
- o fundo escurece sob a conversa: cada canal vira floor(v × 13/16) — a tabela inteira dos 5 bits (R, B) e 6 bits (G) casa entre
  `town_kaarg_talk_*` e `town_kaarg` do original (0→0 1→0 2→1 … 16→13 17→13 … 31→25, 63→51), e o mesmo em `inn_messenger_talk` ×
  `inn_default` e `town_click_gate_guard` × `town_default`. É o nível 3 da tabela de escurecer (preto com alfa 3/16). As dicas não
  escurecem (`town_tip` × cidade). `ui/talkwin.ts`: o escudo modal passa de alfa 0,001 a 3/16.
- o "Ok" fica 1 px à direita e 1 acima do centro do botão 80×26 (casamento do rótulo, normal/hover/apertado, cidade, taverna e
  `m20_dialog_*`): `bevelButton(..., { nudge: [1, -1] })` na janela de mensagem. [est] a regra de centragem do botão (0x44ee70,
  vtable 0x5ccdf8) não foi lida; é a medida.
- Resultado (SSIM antes → depois, com a parte 2): `town_kaarg_talk_kaargman` 0,976 → 0,989 (18,4 % → 1,0 % divergente),
  `kaargguard` 0,965 → 0,988, `kaargwoman` 0,972 → 0,985, `kaargwoman2` 0,974 → 0,988, `kaargwoman_line2` 0,975 → 0,987,
  druidas 0,955/0,966 → 0,982/0,984, guarda do portão 0,964 → 0,981, `inn_messenger_talk` 0,929 → 0,955; hover/apertado do Ok
  0,956–0,973 → 0,981–0,988. Erro médio dentro da janela 1,6–7,5 → 0,9–1,7; no botão 3,8–6,0 → 0,9–1,6.
- fica: o fundo nosso é 8 bits (o escurecido sai v × 13/16 arredondado, o original trunca em 5/6 bits: ~3 níveis de diferença) e
  os figurantes animados por baixo.

**Parte 4a: o espaço do font2 e a etiqueta de hover (a "marca").** Medido em 67 cenas com etiqueta (`*_hover_*`, original × nosso):
- espaço do font2 = 7 px (0x45cb59: .dat 0 + espaçamento 2 + meia célula 5; `tools/pipeline/menu.py` `SPACE_ADVANCE`, era 6): os
  vãos entre palavras nas etiquetas passam a casar (8 colunas vazias, `m10_hover_cmd_stand`: STAND 922, GROUND 959, <T> 1002 no
  original; antes 921/957/999). As fontes de `game/public` precisam ser regeradas (`menu.py --only pixelfonts`); os assets não vão no git.
- caixa (`ui/hint.ts`): moldura de [L, R] com R − L + 1 = largura do exe + 9 (SHOP 24 → 33, ATTACK <A> 59 → 68, STAND GROUND <T>
  96 → 105); antes era + 12 (a medida incluía as pontas que saem da moldura). Desenho: miolo 212c21, nos 4 cantos a mesma ponta 4×4
  a partir de (canto − 1, canto − 1), e por cima o filete a57931 com a linha 523c18 1 px à direita/abaixo de cada lado (horizontais de
  L + 2 a R − 1, verticais de T + 2 a B − 1). O texto e o filete são a57931 (nenhum pixel ae7f33 nas capturas do original).
- posição: a moldura começa 1 px à direita do ponto do mouse e 18 px acima em TODAS as telas (cidade 486 → 487, loja 814 → 815,
  criação 449 → 450, missão 889 → 890); antes a moldura caía em +3 (cidade, criação), +1 (listas), 0 (Multiplayer) e −1 (loja); os desvios por tela
  saíram.
- erro médio na região das etiquetas (original × nosso, antes → depois): 14,1 → 5,8 nas 67 cenas; missão 6–15 → 1,1–2,6 (comandos,
  bolsa, livro, ficha), criação B 9,1–10,5 → 0,5–1,0, loja 9,7–18,9 → 0,8–1,6, Multiplayer 14–18 → 0,9–1,1, cidade 10,6–30,3 →
  1,5–8,3, Load Game 4,5–8,1 → 1,0–1,4. SSIM por grupo: loja com hover 0,951 → 0,962, criação 0,988 → 0,995, Multiplayer 0,985 →
  0,990, `m10_hover_stats` 0,936 → 0,955; o resto igual (±0,003, figurantes animados).
- ficam (não são a etiqueta): a etiqueta da janela de vitral da criação A (`chargen_a_hover_*`: "FEMALE MAGE" no original, nada no
  nosso), a do item sob o retrato da missão (`m10_hover_portrait`), as das telas de salvar da cidade (`town_save_hover_*`) e o rótulo
  do portão de Plagat (`town_hover_gate`: "START MISSION" no original no estado `plagat_start`, nosso "EXIT").
- o rótulo "Show tips next time" e a janela de mensagem sem retrato (`m10_paused`) passam para `exeText` (linha única = a última,
  corrida; o recuo do '@' fica dentro do x medido [est]): mesmos pixels (0 px mudados no texto das 5 dicas e da pausa).

**Parte 4b: o fogo da forja e o realce da prateleira (Kaarg, #41).** 0x4c2a2c desenha `fire\select` em vez de `fire\dark` com a
prateleira 3 escolhida (0x4c2df2), no mesmo quadro da rampa. `tools/pipeline/town.py` exporta `burn_sel/cicle_sel/lite_sel` nas
posições do `dark`; `ShopScene` troca o conjunto com `glowSel === 3`. Casamento do quadro mostrado com os 36 quadros dos dois
conjuntos: `shop_mage_kaarg_shelf3` (novo; clique na prateleira 3 e 3 s) = `cicle_sel1` (erro 4,8; o `dark` mais próximo 8,2), as
telas paradas = `lite*` do `dark`. O realce `hili_*` da prateleira escolhida fica aceso o tempo todo (o hover acende a de baixo do
cursor também): `shop_mage_kaarg` casa `hili_armor` (prateleira 0 inicial) e a shelf3 casa `hili_weapon`. Conferido no jogo (5187):
início armadura + `dark`; prateleira 3 → arma + `select`, rampa até o laço 12..17; prateleira 1 → magia + `dark`, volta ao 0..5.
Erro médio na cena (192..832 × 144..480): `shop_mage_kaarg` 8,2 → 6,2, `shop_kaarg` 8,3 → 6,7, shelf3 9,6 → 7,0; SSIM
`shop_mage_kaarg` 0,965 → 0,975, `shop_kaarg` 0,964 → 0,970. Nota: na captura (Chrome sem tela) o relógio da loja anda devagar
(~1 passo/s), então a rampa ainda não subiu nos 3 s da cena; o teste direto no jogo mostra o laço alto.

**Parte 4c: o ritmo de Plagat (#40).** `TownScene` `ANIM_CFG` pelas funções de passo do exe (notes/anim-loop.md): carroça
2000 + random(5000) ms depois do último quadro, a 1ª 2000 + random(2000), variante sorteada a cada vez; placa chance de 5 % por passo
de 67 ms (média 1,3 s), cata-vento 2 % (média 3,3 s). Batem com o medido nos 30 s do original (carroça 2,2–6,3 s, placa 0,1–2 s,
cata-vento raro). Ficam pelo medido [est], em conflito com o exe: o dervixe (o exe é laço contínuo; nas capturas 30 quadros a cada
~8,5 s) e a mulher (o exe tem a regra da carroça; nas capturas quase contínua). Quadros parados não provam ritmo: a prova é a regra
lida e a faixa medida.

**Parte 5a: as etiquetas que faltavam.** O portão é sempre o texto 0xed (237 "Start mission"): Town_HoverLabel 0x4cddc3 (Plagat) e
0x4d31bd (Kaarg) mapeiam a região 8 → 0xed; o 232 "Exit" não aparece na cidade. Criação A (0x4374bf): máscara 0x14/0x28/0x3c →
0xf7..0xf9 (Easy/Medium/Hard, só com `game+0x5d8 == 2` [est] no nosso: fora do multiplayer), 0x50/100/0x78/0x8c → 0xfa/0xfc/0xfd/0xfb
(os vitrais), 0xa0 → 0xff, 0xb4 → 0xfe. Save da cidade: a etiqueta acima da janela (como no Load) e o pedido no campo do nome. Erro na
região da etiqueta (antes → depois): `chargen_a_hover_mage_f` 26,8 → 0,7, `_mage_m` 24,2 → 0,7, `town_druids_hover_gate` 15,2 → 2,3,
`town_save_hover_name` 19,0 → 0,7, `town_hover_gate` 22,6 → 17,7 (texto igual; a caixa fica 1 px abaixo — y 276 × 275 —, provável
posição do mouse do harness). A etiqueta do item sob o retrato da missão já sai certa de `itemui.hintLines`, mas `hud.hintBar` é
criado ANTES do painel direito (filho 2 × 3 da raiz) e fica embaixo dele: falta pô-lo acima (frente da missão).

**Parte 5b: a loja (#14, #15, preços dos pergaminhos, plaquetas).** Capturas novas do original (`shop_specs.py`; `run_city.py`
ganhou `drag` e `dblclick`): `shop_hover_grid0`, `shop_hover_weapon`, `shop_mage_shelf3`, `shop_mage_shelf3_cell3`, `shop_click_grid`,
`shop_dblclick_grid`, `shop_click_table`.
- Etiqueta = FUN_0043901f (a mesma da faixa, da boneca, da taverna): nome + modificadores com os nomes de stats.txt, "#%s %+d"
  ("Defense +3", "Attack +10"), dano "#%s %d-%d" ("Damage 3-4"), Regeneration com "%" ("Mana Regeneration +100%"); o pergaminho
  põe " of <magia>" na linha do nome e a magia pelo poder ("Damage: 13-26", "Range: 8" = `buildSpell(5, ·, 50)`). Sem peso e sem
  preço. `town/itemdesc.ts`; a etiqueta do escudo e da adaga ficou igual pixel a pixel (erro na região 23,6 → 5,1 e 19,7 → 5,5; o
  resto é a contagem diferente nas células de baixo).
- Preço do pergaminho na plaqueta = coluna 0 do registro (0x52340f: Scroll 100, SuperScroll 1000), não o 41/263 do items.json:
  `ItemCatalog.registerStock` passa a aceitar o preço do servidor.
- Clique (#14): um clique NÃO move; o duplo clique leva da grade à mesa; um clique na mesa não devolve (`shop_click_*`). Nosso: o
  mesmo, janela de 500 ms [est]; na mesa e na faixa o duplo clique faz o que fazia o clique [est].
- Plaquetas (0x4b960c): Undo = ouro, Buy = −Σ preço × qtd, Sell = Σ ((preço+1) div 2) × qtd, Exit = Undo + Buy + Sell
  (`shop_dblclick_grid`: 1,000 / −3 / 0 / 997; o nosso mostrava 3 e 1,000).
- Fica: a plaqueta de preço do original é bitmap (`costs1..7`/`costm1..7.bmp`, 60×10, pelo número de dígitos [est]); a nossa é
  desenhada e o pino difere em ~10 px. Encantamento (#13), a chave `flags & 2` da ordem da grade, livro/olho (#16).

**Parte 5c: a regra dos nomes da taverna.** Lida do exe: a ficha da unidade 0x46aa1d (a mesma da missão) com o nome +0xec vazio põe
a linha 2 = unitname[tipo] e, com `flags & 0x11`, a linha 1 = main.txt 84 "Mercenary" se o dono não é hostil (bit 1 da diplomacia,
0x41e830) ou 83 "Enemy" se é e o tipo < 0x40; o nome não vazio vem do mapa (partido no "|") ou de npcnames[npc−1] (0x40d9b2). Na
taverna ninguém é hostil: a regra observada vale inteira (`town/innview.ts`, notes/inn-npcs.md). Na missão um humano inimigo sem nome
mostra "Enemy" + tipo (conferir na frente da missão).

**Parte 6: plaquetas em bitmap, encantamento (#13), a chave `flags & 2` e o livro/olho (#16).** (1) As plaquetas de preço são os
bitmaps `costs1..7` (loja) e `costm1..7` (herói), 60×10 com preto exato transparente (0x4b796f; `town.py --only shop` os exporta):
n = trunc(log10(preço)) + 1 até 7, em (20, 0) da célula, o número com a borda direita em 74, y 0. Erro na aba (células de mesmo preço
em Kaarg): "12" 23,9 → 11,5, "175" 30,2 → 15,7; Plagat "3" 17,2 → 10,4. (2) A etiqueta do item encantado segue a lista de
modificadores que o servidor manda (0x5241bf: tipo + byte baixo de +0x40; 0x29 com o par 0x32 = poder +0x42; dano com o par de
+0x41) e o cliente lê (0x4387b2 põe 0x33 antes): "Magic:" (main 189, fora da classe 0xe), "casts <magia>", e no 0x32 "Damage: a-b"
(se a magia tem dano), "Range: n" (o alcance do item, +0x54 do item novo pelo id) e "Duration". O cajado não tem linha de base (o
itemname.pkt só traz o preço): sai o "Range 5" que mostrávamos. Erro da etiqueta (`shop_mage_shelf2_cell0..1`, estoque sorteado
diferente) 23,7 → 18,4. O brilho (0x4a26c1 conta por quadro, 0x4a285a desenha) é magenta 255,0,255: trilha de 1024 pontos
8 + rand()/511 sorteada ao abrir, 7 pontos t..t−6 (t = contador >> 1) com opacidade 0x3f, 0x7f, 0xbf, 0xff, 0xbf, 0x7f, 0x3f, cada
um uma cruz de 13 pixels (a, 3a/4, a/2, diagonais a/4). Vale para todo item com o bit 0x20 (encantado e livro: tipo ≠ 3/4 com efeitos).
[est] o ritmo, 12 quadros/s como o desenho de Plagat. A quantidade só aparece acima de 1 (`if (1 < +0x10)`). (3) `flags & 2` é o
byte +4 do registro do id no `world/data/itemname.pkt` (0x474268), ORado no byte +8 do item pelo decodificador: 2/6/7/0x17 em armas,
armaduras, escudos, joias, poções e pergaminhos; 4 nos cajados e roupas de mago, 5 nos livros, 1 nos itens de missão.
`itemPktFlag2` reproduz o bit nos 491 ids. A grade da loja viva usava a ordem do servidor: agora `TownShop.shelf` ordena pelo
`gridCompare` (Shop_GridSortCaller 0x4b8443 → qsort 0x4b6a3c), e `idx` continua o índice do servidor para os pacotes. (4) Livro e olho
medidos no original com o anel de som (`audio_scenarios.py shop_panel`, `refs/audio/shop_panel.json`): clique, Q e B no livro tocam
ibook ao abrir e ao fechar (igual); clique e Tab no olho tocam click00 (prio 0xdc, 0x4aea40); o nosso não tocava nada.

**Fechamento da F4 (05/12, contra o parágrafo do plano).** Medido na linha de base F0 do mesmo dia (originais recapturados, o nosso no
commit 6078db3 + a parte 6; `npm run visualcmp`, docs/COMPARE/visualcmp.md). O critério era SSIM ≥ 0,98 nas cenas fixas e overlay de
cliques 100 %.
- **Vale.** Cidades: 91 cenários `town_*` fixos com SSIM médio 0,985 (eram 0,975 em 55 no começo da F4). Hovers 0,986 (47), falas
  0,986 (19), cliques nos prédios 0,981 (22). Overlay 100 % em Plagat, Kaarg e acampamento, no menu Esc e nas 4 janelas dele, e nas
  3 falas. Loja: overlay 100 % nas 3; etiquetas, plaquetas, encantados, ordem da grade e livro/olho pelo exe (partes 5–6). Taverna:
  overlay 100 % em Plagat. Dicas 0,959–0,975: o texto da dica é sorteado, então o resto é conteúdo.
- **Abaixo do alvo, por conteúdo sorteado e não por regra.** Loja 0,964 (39; SSIM da interface 0,928): o estoque sai do `rand()`
  semeado pelo relógio no original, e o lojista está num quadro de gesto sorteado. O maior elemento divergente é a grade, com
  "extra no nosso" = itens diferentes. Taverna 0,958 (23): frequentadores e gestos sorteados (o maior bloco é a cena, 436..840 ×
  292..632). Para medir a regra nessas telas falta semear os dois lados igual (estoque e cena): hoje não dá.
- **Fica.** (1) A taverna dos druidas, à espera de um save real do acampamento. `dr_inn*` e `innprobe_druids_60m_*` ainda são do
  save derivado, que derruba o original. (2) A taverna de Kaarg tem uma 4ª carta clicável no nosso (`card_3`, 3072 px em 320,416–368,480)
  que o original, no `kaarg_30`, não tem: overlay 91,4 %. É a população da taverna nesse estado; conferir a regra de quem aparece.
  (3) `town_druids_press_inn` 0,955 e `town_kaarg_press_inn`: o quadro do clique no prédio.
