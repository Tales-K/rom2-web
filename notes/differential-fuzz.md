# Teste diferencial original × nosso motor (frente DIFF-FUZZ)

Objetivo: rodar o MESMO episódio no allods2.exe e no nosso sim, comparar os traços tique a tique e achar comportamentos divergentes de
forma reproduzível, sem reiniciar o jogo a cada teste. Ferramentas em `tools/refcap/diff/`; traços em `refs/trace/diff/`.

## Desenho (fases)
| fase | o que | estado |
|---|---|---|
| 0 | Determinismo do original: relógio virtual, semente, ordens no tique certo, recarga sem reiniciar | **feito** (abaixo) |
| 1 | Executor de episódios do original (`original_episode.py`) + comparação com o nosso (`trace_run.ts` + `trace/compare.py`) | **feito** |
| 2 | Transferência de estado: ler a lista de unidades do original (posição, vida, mana, tarefa, alvo, efeitos, livro, inventário) e carregar no nosso `World`; comparar JANELAS curtas (~5 s = 80 tiques) a partir do mesmo estado; repetir a partir do estado do original no fim da janela (corta a cascata de divergências) | pendente |
| 3 | Gerador de episódios (fuzzer): estado da biblioteca × semente × roteiro aleatório de ações válidas (unidades do jogador, alvos visíveis, magias do livro), N tiques; fila de execução em sequência (o original só admite uma instância) | pendente |
| 4 | Minimização: delta-debugging do roteiro (remover ações, encurtar N, trocar a janela) mantendo a MESMA primeira divergência (unidade, campo, tique ± tolerância); relatório por classe de divergência → docs/GAME_DIFFS.md / docs/FILA.md | pendente |

### Episódio
`{state: id de refs/original/saves/index.json (tela mission_hud), seed: u32 escrito em _tiddata+0x14 ANTES do Ok da carga e de novo
depois, script: [{t, do, unit, x, y, target, spell}], ticks: N}`. `t` = nº de tiques do servidor já rodados quando a ação entra
(0 = antes do 1º). Ações: `select`, `move`, `attack`, `stop`, `guard`, `cast` (com `target` = na unidade, senão no ponto), `pickup`
(tipo 0x1d, tarefa 0xa: a confirmar). Unidades = ids do SERVIDOR (estáveis entre cargas do mesmo save) ou `"hero"` (menor id de
unidade com ficha de herói). O bloco `ours` de cada ação (formato do trace_run.ts: `{type, at}`) diz quem é a unidade no nosso motor.

### Traço (JSONL, mesmo formato de notes/telemetry.md)
Uma linha por amostra: `{src, ep, state, seed, step, tick, t16, t16rel, sec = t16rel/16, rng, units: [{id, kind, type, player, x, y,
fx, fy, hp, hpmax, mana, manamax, task, mode, target, state}] (por id), orders?, events?}`; `events` = diferenças desde a amostra
anterior (`spawn`, `gone`, `death`, `task`, `hp`, `mana`). O nosso lado (`sim/trace.ts`) tem os mesmos campos; o tempo comum é `sec`.

### Tolerâncias (fase 2 em diante; o comparador atual usa 0)
- tempo: ±1 tique de 16/s nas transições (início de golpe, morte, troca de tarefa) — o nosso sim roda a 20/s;
- posição: célula exata; fina ±0,25 célula enquanto anda; vida/mana exatas (diferença = divergência), salvo regeneração ±1 no
  segundo da troca; alvo: mesmo par de unidades; eventos: mesma sequência por unidade (morte, lançamento, saque).
- Divergência = 1ª (tique, unidade, campo) fora da tolerância; as seguintes na mesma janela são consideradas cascata.

### Riscos
- Mapear unidades entre os motores: hoje por (tipo, jogador, posição inicial) no 1º quadro (`compare.py --by match`); spawns e
  invocações precisam do mesmo critério no instante em que aparecem.
- Estado inicial diferente (o herói do save × `defaultHero()` do nosso trace_run) gera divergência desde o tique 0: a fase 2
  resolve copiando o estado do original.
- Sorteios: a ordem/quantidade de `rand()` só é igual nas rotinas lidas; o campo `rng` dos dois traços mostra onde a sequência se
  separa (útil para achar o sorteio que falta).
- Falas/diálogos param o servidor (GAME_DIFFS #1): o executor fecha e completa os tiques (contados em `stalls`).
- Unidades novas só entram no traço na próxima revarredura (`--rescan-every`, padrão 32 tiques).

## Fase 0 — determinismo do original (20/10)
### Relógio (análise estática)
- Laço de missão solo `0x488aa1` (de `0x481d89`): `enquanto timeGetTime() >= base + (n+1)×[+0x418]` (período 62 ms) roda UM tique
  (`0x4f08c0` → `0x4f8521`: `[jogo+4]++` = relógio de 16/s, mensagens do cliente `0x4f84c6`, mundo `0x4f04cf`) e testa de novo;
  depois desenha (`0x488b75`). Com `+0x434` ≠ 0 (`0x488900`) roda 1 tique por quadro (não usado no solo; medido 0).
- O servidor lê GetTickCount em 21 lugares (0x4e..0x55: estatística de envio `0x50164f`, ficha salva a cada 15 s só com `+0x74`,
  `0x52ee9b`, rede) e QueryPerformanceCounter nos cronômetros de perfil da IA (`0x55f2d0`, `0x57aee0`); timeGetTime só no
  `srand(timeGetTime())` `0x51f9f8`. O cliente usa timeGetTime (185 chamadas: animação, interface) — não afeta o servidor.
### Remendo (cópia `C:\Users\TALES K\Games\a2_diff`, `make_diff_runtime.py`; GOG intocado)
- Remendo do LAB (rand do cliente = constante) + 3 cavernas no fim de `.text` (194 bytes) e variáveis no fim da última página de
  `.data` (0x6cdf00): **GATE** no lugar do `call [timeGetTime]` de `0x488ad8` (o tique só roda com orçamento; senão o cliente
  continua desenhando com o servidor parado) com **caixa de correio** (o harness pede `fn(args)` com `ecx` e o GATE chama na
  thread principal, entre tiques); **GetTickCount/QPC do servidor** (24 chamadas) = `VTIME`, que anda 62/63 ms por tique.
- Com `EN`/`ENT` = 0 tudo salta para a API real (jogo original).
### Entrada
- Ordens = o MESMO pacote do cliente (`0x6904b8`: +5 remetente = word `[[[app]+0xd0]+0x9cc]+4`, +9 tipo, +0xa x, +0xc y, +0xe alvo,
  +0x10 índice da magia (tabela `0x5f8120`), +0x12 nº, +0x13 ids) entregue por `0x670e50.0x50164f` pela caixa de correio, com o
  servidor parado; 2 quadros depois o tique roda e o despachante `0x4f515d` (tabela `0x4f8286`) aplica. Tipos: 0x16 andar (tarefa 1),
  0x19 atacar (3), 0x17 guarda (0xb), 0x18 parar (0xc), 0x1e/0x1f magia na unidade/ponto (0xd), 0x1d (0xa), 0x12/0x13/0x14/0x1b
  (0x17/0x1a/0x16/8), 0x21/0x24/0x25/0x26 (itens; não decifrados).
### Semente
- Só a thread principal tem `_tiddata`. O CARREGADOR do save também sorteia (estado de animação inicial: sem semente antes do Ok,
  a carga pelo menu deu `state` 1 × 0 numa unidade no tique 0); semente escrita antes do Ok e de novo depois. Nenhum consumo do
  `rand()` entre tiques (0 em 400 tiques: o remendo do LAB basta com o servidor parado).
### Resultado
- **100% idêntico** (todas as unidades, todos os campos + estado do rand a cada amostra): m10_start herói × cobra 400 tiques,
  5 rodadas (2 processos, carga pelo menu e pelo F3, mesmo sha256 `aa47bb2e…`); 1600 tiques (100 s) × 3; m10_mage (Shield +
  ataque) 480 tiques × 2 (2 processos); m20_start sem ordens 960 tiques × 2. Amostrar a cada 1, 16 ou 400 tiques dá o mesmo estado
  nos tiques comuns (independe do ritmo de quadros).
- Taxa: 115 tiques/s amostrando todo tique (7× o tempo real), ~440/s amostrando a cada 16, ~15 000/s sem amostrar (1600 tiques em
  0,11 s). Carga de estado pelo F3 no mesmo processo: **2,4 s** (pelo menu, 1ª: 2,9 s).
- Restam (não eliminados, sem efeito medido): GetTickCount/QPC do servidor durante a CARGA (`ENT` = 0 para não travar esperas de
  rede); consumo do `rand()` pelo cliente em casos não exercitados (o traço grava `rng` para detectar).

## Fase 1 — executor e 1ª comparação (20/10)
- `original_episode.py --state --seed --script --ticks --out [--repeat N] [--episodes lista.json] [--every k] [--rescan-every k]`
  (um processo, vários episódios; `refs/trace/diff/eps_phase0.json` e `eps_phase1.json`).
- Original × nosso, `m10_start`, semente 7, `m10_snake.json` (andar até 16,41; atacar a cobra 24597 no tique 64), 25 s
  (`trace_run.ts --orders` com o mesmo arquivo; `compare.py`): **1ª divergência t = 9,125 s, cobra 24596 (27,38) alvo = herói
  no original × sem alvo no nosso** (a guarda da cobra vizinha percebe o herói a ~4 células; a nossa só reage aos ~12 s). Antes
  disso, na posição fina: o herói do original anda ~1,5 célula/s na aproximação × ~1,17 no nosso (o save tem o herói Aldor com
  Speed 19; o nosso usa `defaultHero()` — estado inicial diferente, ver fase 2). Cobra 24597 morre no original no tique 252.

## Fase 2 — transferência de estado (20/10, em andamento)
- `export_state.py --state(s) ... [--raw]`: lê todas as unidades (campos da ficha do servidor, livro, IA, guarda, Wimpy/Withdraw,
  velocidade efetiva), diplomacia (`[0x66832c]+0xa8bc+8`, byte `[a×0x46+b]`, bit 0 = guerra), tabela F de velocidade do terreno
  (`[0x670e48]+y×256+x`), altura (`+0x944f4`, byte com sinal) e células com saco (`+0x10000` bit 0x20). Saídas
  `refs/trace/diff/state_<estado>.json` (m10_start, m10_mage, m20_start).
- **Estado do herói = defaultHero()**: o save tem Aldor com Body 40/Reaction 36/Mind 25/Spirit 17, Speed 19 — igual ao nosso. A
  diferença de velocidade NÃO é do herói: é do TERRENO e da ALTURA (abaixo).
- **Fórmula do andar (exe 0x559195, por trecho de célula a célula; 0x554bf8 aplica por tique de 16/s)**:
  `v = S×8` (S = byte `[[[u+0x70]+0x3c]+0x44]` se ≠ 0, senão Speed +0x8c); `dh = alt[de] − alt[para]` limitado a ±32;
  `v ± (v×|dh|) >> 6` (descida mais rápida); `custo = (F[de] + F[para]) >> 1` (0 → 8); `passo = clamp(v div custo, 1, 63)` em
  1/256 de célula por tique (diagonal: `trunc(passo×0,707)` por eixo); o trecho dura `ceil(256/passo)` tiques (+0x1c0+0xa8 passo,
  +0xaa nº de tiques, +0xac contador). Conferido tique a tique na m10 (passos 25, 24, 21, 19, 21, 25, 27...).
- **Tabela F por id de tile** (302 tiles vistos na m10+m20, 0 inconsistências; `refs/trace/diff/tile_speed_partial.json`): grupos de 4
  arquivos (arquivo = id>>4): 0–3, 12–15, 24–27, 32–47 = 8; 4–7 e 48–51 = transição 8→6 (arquivos 7 e 51 puros 6); 16–19 = 8→12;
  28–31 = 12→16; 20–23 = 6. Transição = `floor(A + (B−A)×w)` com peso w por linha (1/4, 1/2, 3/4). O nosso terrain.json usava classe
  visual com custo mínimo 8 (`max(8, cost)`): grama "land" 6/7 ficava 8 → herói 20–30% mais lento.
- **Correções no motor** (game/src/sim): `grid.ts` usa `terrain.json.speed` (F por tile; `tile_speed.py` gera, mission.py preserva) e
  guarda `alt`; `world.ts` `segmentSpeed` (fórmula acima, por trecho, convertida para 20/s), giro no lugar antes de cada trecho
  (`turnTicks`, 4 tiques no 1º passo do herói, medido), tarefa de andar só acaba no CENTRO da célula, `clockPhase`/`thinkPhaseFor`
  (fase do pensamento 1×/s pelo relógio de 16/s do save: m10_start t16 = 21 → pensa nos tiques relativos 2, 18, …, 146).
- **Cobra 4 células × 12 s — causa**: não era visão/guarda (scanRange 4, raio 5 iguais). Era (1) o herói 20–30% mais lento (terreno),
  chegando à distância 4 três segundos depois, e (2) a fase do pensamento 1×/s (o original pensa no tique ≡ 7 do relógio absoluto
  do save). Com as duas correções o episódio m10 herói × cobra anda junto (posição fina ±0,1 célula até 9 s) e a cobra reage no
  mesmo pensamento (9,125 s × 9,15 s).
- `game/src/sim/test/import_state.ts`: monta o World do estado (herói do save: atributos, classe pelo livro, magias), casa unidades
  por (tipo, jogador, posição), mede a fidelidade e copia o estado (`applyState`). Fidelidade m10_start: 30/30 casadas; iguais vida,
  mana, Speed, visão, defesa, Wimpy/Withdraw, célula; diferem toHit em 6 (Skrakan 32 × 317, tipo 71 370 × 740), dano/absorção do
  Skrakan (4–8 × 23–27, 0 × 14), giro do herói (19 × 16), livro de 5 monstros (as magias deles ficam em `procSpells`, não em `spells`).
  m20_start: 39/42 casadas (3 humanos tipo 1 do jogador 3 sem par a ≤ 6 células), 2 humanos trocados de posição, giro = Speed (o
  herói do jogador tem 16). Mago (m10_mage): mana 90/99 do save, alcance 6 × 7.
- Janelas: `game/src/sim/test/diff_window.ts` (cada janela volta ao snapshot do tique 0 e aplica o estado do original no início).

## Fase 3 — gerador, par por janelas, minimização (20/10, em andamento)
- `gen_script.py` (ações legais por estado e semente), `run_pair.py` (original: quadro a cada 4 tiques + estado completo a cada 16;
  nosso: diff_window.ts; comparação com tolerância e 2 amostras seguidas; janelas de 80 tiques e recomeço no 1º estado ≥ k + 16;
  `--reuse` refaz só o nosso lado; `--minimize` = ddmin), `show_window.py` (lado a lado de uma unidade numa janela).
- Bateria: 30 episódios × 60 s (10 × m10_start, 10 × m10_mage, 10 × m20_start; sementes 1..30) em ~4 min de original (8 s por
  episódio; m20 tem 1 fala que para o servidor em 4 deles — fechada e completada). Traços em `refs/trace/diff/pair/`.
- Achados e correções feitas no motor durante a bateria (todas medidas nos traços):
  - **Mana regenera TODO segundo** (0x50fdd5: sem a trava `segundo % 4 == id % 4` da vida e sem o ×2): `manaMax × (100 + bônus) × k /
    período / 100` por segundo — a maga (99, período 50) ganha +2/s; nós dávamos ~1/s. `World.regen` corrigido; relógio de 1/s com
    fase/valor do save (`secPhase/secBase`, vira no relógio de 16/s ≡ 13 nos saves medidos) e trava pela id do original (`regenSlot`).
  - **Ordem de ataque/magia do jogador só começa no pensamento 1×/s** (modo 5/6/8 aparece no tique ≡ 7; atraso 2–19 tiques; ordem que
    chega no mesmo tique do pensamento perde a vez); andar começa na hora. `Unit.orderArmed/orderTick`; a decisão da IA (engage) vale
    no próximo pensamento.
  - **Stop guarda o alvo** (+0x1c4+0xc): o Stand ground volta ao alvo anterior se ainda ao alcance (`Unit.lastTarget`, ai.ts).
  - **Caminho**: custo da aresta = média de F das duas células × 1,4 na diagonal (0x551947); desempate com diagonais primeiro.
  - Importação: efeitos ativos (+0x144 → Shield, Bless, Haste, proteções, Invisibility), magia em curso (tarefa 0xd), ordem já
    "armada" (modo ≠ 0), unidades sem par (2ª passada por posição; 3 camponeses (tipo 1) da m20 são Archer 14 / tipo 10 no nosso mapa).
  - Testado e DESFEITO: desempate do caminho "diagonais primeiro" (1 caso a favor na m10, outro contra; quebrava a missão 50 do
    test:sim) — o desempate do exe continua aberto (FILA I).
- **Resultado (pair8, código final)**: 635 janelas (≤ 5 s), 559 com alguma divergência, 53 assinaturas. As 5 maiores:
  `pos|hero|anda/anda` 61 (23 ep.; caminho: desempate/rota), `pos|t74|anda/anda` 46 (esquilos da m10: célula de aproximação do
  corpo a corpo), `pos|t103` 39 (lobos da m20), `pos|t1` 36 (m20: camponeses da tarefa 10; 3 deles são tipo 1 no original e Archer 14 / tipo 10 no nosso, excluídos), `target|t103|o:none/n:hero`
  33 (guarda do grupo reage num pensamento antes). Depois: `target|t74|…` 23, `target|hero|o:none/n:hero` 22 (autocast do mago),
  `target|hero|o:unit/n:none` 20, `hp|hero` 18 (sorteios). Causas prováveis em `tools/refcap/diff/causes.json` → docs/BUGS.md.
  A 1ª passada da bateria (motor e comparador antes das correções desta fase) dava 657 janelas / 603 divergentes; o primeiro tique
  divergente típico passou de < 1 s (velocidade, mana, ordens) para a escolha de caminho/alvo.
- Determinismo do original mantido na bateria (0 truncados; 4 falas fechadas na m20).
- Minimização (`run_pair.py --minimize "target|t74|o:none/n:hero"`, ddmin com o original rodando de novo a cada teste, 9 testes):
  e00 (m10_start, semente 1) 21 → 3 ações: andar para (26,19) no tique 692, parar em 740, andar para (30,21) em 798 — o esquilo
  24590 mira o herói num pensamento em que o do original ainda não (`refs/trace/diff/pair/minimized_e00_m10_start_s1.json`; os
  episódios dos testes ficam em `pair/min/`).
- Testes ao fim: typecheck ok; test:sim + test:campaign 2276 ok / 0 falhas, test:script 49 ok, test:missions 46 missões sem exceção.
  ai.ts: 2 testes dependentes de fase ajustados (kiting com o herói a 8 células; Stone Curse conta a petrificação durante o lançamento).

## Fase 4 — iteração (20/10, frente DIFF-FUZZ fase 4)
### Caminho do exe (lido e reproduzido)
- O A* não existe: `0x551947` (custo médio ×1,4) é código MORTO (notes/dead-code.md). O andar vivo é `0x555411` (ação de andar,
  chamada pelo despachante de ações `0x56dca2` em cada CENTRO de célula, sub-posição 0x80/0x80 = `0x551383`).
- **Busca `0x54d76e`** (unidade, origem, alvo, estático?): inundação por ONDAS (não A*) a partir da unidade, mapa de distâncias word
  em `[0x670e48]+0x30000` (0xffff = sem rótulo), listas A `+0x54584` / B `+0x56584`. A→B, B→A alternadas (estático `0x55d010`/`0x55d830`,
  plano `+0x10000`; dinâmico `0x55e050`/`0x55e870`, plano `+0x20000` = plano 1 + unidades); vizinhos na ordem (−1,−1) (+1,−1) (−1,+1)
  (+1,+1) (0,−1) (−1,0) (+1,0) (0,+1); bloqueado se `plano[n] & máscara` (`+0x1c0+5`: 0x41 quem anda, 0x82 quem voa, 0x44 tipo 69);
  custo de ENTRAR em n = `F[n]` reto, `F[n] + F[n]>>1` diagonal (sem F — virtual +0x20 ≠ 1 — 2 e 3); sem teste de quina; relaxa com
  `<` e reapenda. Para quando o alvo tem rótulo (teste a cada 2 ondas), a lista A esvazia ou as ondas passam de
  `d + max(d>>2, ScanAhead)` (d = Chebyshev; `[Path Finding]` do ini, padrões: StaticScanAhead 5, DynamicScanAhead 3,
  StaticRefreshRate 16, DynamicRefreshRate 32, DynamicByStaticLookup 3, StaticIsntNeeded 5 — `0x554545`); jogador com `+0x2c` = 0
  (humano) e alvo livre (`0x55c440`): 1000 ondas.
- **Volta `0x54e58c`** (estático → lista `+0x1c8`) / `0x54e886` (dinâmico → `+0x1e4`): do alvo à origem, vizinho de menor
  `dist[n] + custo de entrar na célula atual`, dx −1..1 (fora) × dy −1..1 (dentro); reto troca com `<=`, diagonal com `<`.
  Alvo sem rótulo: anel `0x5585f4` r = 1..R−1 em volta do alvo, menor dist estrita do 1º anel com alguma (ordem k = −r..r:
  (x+k,y+r) (x+k,y−r) (x+r,y+k) (x−r,y+k)); R = d/4 + 4 (estático), 8 (dinâmico). É a CÉLULA DE APROXIMAÇÃO do corpo a corpo (o alvo
  está ocupado no plano 2).
- **Andar `0x555411`**: estático refeito quando o destino muda (`+0x74`) ou o contador `+9` passa de 16; em cada centro, se a lista
  dinâmica está vazia (`0x555b38` a limpa ao chegar ao centro), `0x555dc2` refaz o dinâmico até: o fim do estático (restam ≤ 5),
  o 1º passo do estático (se a > 3) ou o 4º; tira 1 do estático se o 1º está a ≤ 3; só o 1º passo é dado. Sem dinâmico: gira e
  espera (`0x5551ef`).
- **Plano de passagem** (`0x5547e6`): tile cru `& 0x2000` → 1; água (`id & 0x300 = 0x200`) → 1; classe 8 (rocha: grupo de arquivos
  28–31 com peso `[0x540a6]` > 2, `0x55494d`) → 1; qualquer objeto de cenário → 5 (arbustos e ossos inclusive); borda de 8
  células → 0x1f; estrutura: máscara `Passability` do data.bin (Buildings, linha = ID − 1; bit dy×tw+dx; 1 → `|5`, 0 → `&0xfa`).
  Unidades: bit 0x20 nos dois planos, 0x40 (anda) / 0x80 (voa) no plano 2.
- Validação offline (`scratch/diffpath/validate.py` + `pathsim.py`, planos exportados por `export_state.py`, campos novos `plane1`,
  `plane2`, `pmask`): 135/140 ordens de andar do herói dos 30 episódios iguais célula a célula (222/228 células); as 5 restantes são
  unidades que se mexem durante o andar. O nosso grid ficou idêntico ao plano 1 do original nas missões 10 e 20 (0 células diferentes;
  antes: 2769 e 2227) e o F idêntico (pontes: F do tile = 8).
- Motor: `path.ts exePath` (inundação/volta/anel), `world.ts walkTo/exeRoute` (estático + dinâmico por célula), `grid.ts`
  (`exeTileBlocked`, borda 8, todos os objetos, `structures.json.pass`; ponte de madeira de tamanho variável — tipo 0x21 com +8 bytes
  largura×altura — com o tabuleiro livre [est]).
- `run_pair.py --reuse` (traços da 1ª bateria): 635→594 janelas, 559→479 divergentes (88 → 81 %); `pos|hero` 61 → 9.

## Corpus dourado (20/10)
Os traços do original passam a ser guardados de forma permanente e compacta em `refs/golden/` (11,9 MB para 89 episódios; ingestão
`golden_ingest.py`, execução só do nosso motor `npm run golden` em ~2 s). Ver notes/golden-corpus.md.
### Perseguição, guarda do grupo, visão, importador (fase 4, cont.)
- **Perseguir unidade `0x55574d`** (não é o andar a ponto): estático até a célula do alvo, refeito com alvo novo (`+0x7c`) ou quando
  `+9 > len/3 + 1`; com o último estático ≤ 5 células vira só [célula do alvo]; dinâmico com o alvo como argumento → alvo ocupado
  não alcançado → **célula de aproximação `0x557f08`** (lado da caixa voltado ao atacante pela direção de 16 setores `0x557cf1`,
  ponto na reta alvo→atacante em coordenadas finas com `trunc` x87, dois andarilhos em sentidos opostos pelo perímetro, menor dist;
  caixa cresce até 8×). `World.chaseUnit`, `path.ts exeApproachCell`.
- **Guarda do grupo** `0x57275f`: raio-base `+0x38` = geometria; sem parâmetro e < MinimalGuardRange (ai.reg = 8): **20** no Guard
  da carga (`0x570aba`), 8 no do script; raio vira base + 4 + rand(−1..1) ao entrar em combate (`0x5726f7`) e base + rand(−1..1)
  ao sair (`0x57272c`) — conferido nos grupos exportados (unidade só: 20 / 25). **Visão** `0x552c28`: janela 41×41, orçamento
  `(scan << 7) + 64`, cada célula = orçamento do pai − (128 reto / 181 diagonal) − (altura − altura de quem olha); tabelas lidas da
  memória (`vision_tables.ts`). Atribuição `0x57240b/0x5711ea` (custo Chebyshev × 256 + desempate de ângulo `0x55aa21`).
- **Tarefa 0xa** = patrulha por lista de pontos (`0x569b62`, lista `+0x1c4+0xb4`, ponto atual `+2`; posto acompanha a unidade);
  andar com perto = 0 (`0x56e4ac`).
- export_state: `plane1/plane2`, `pmask`, `walk` (listas estática/dinâmica, +0x74/+0x76/+9/+0x78/+0x7c/+0x8a/+0x8c), `groups`
  (raio, base, combate, alvo atribuído), `vision` (tabelas). import_state usa tudo isso (o andar continua do mesmo estático; raio
  e combate do grupo; patrulha A↔B), roda o 1º ciclo do script antes do retrato do tique 0 (os gatilhos "Start" não se repetem).
- Fidelidade: tipo do modelo do servidor (camponesas da m20 tipo 1), giro do herói 16. Abertos: toHit/dano do Skrakan (equipamento do
  humano CH_Scrakan), toHit 2× do dragão, Withdraw 0 de arqueiros da m20, save `m20_mage` (derivado `m20_town_mage.sav` criado;
  `build_m20.py --mage` falhou: o harness não consegue pôr a janela em primeiro plano para os cliques).
- Comparador: alvo/tarefa do herói durante o lançamento (tarefa 0xD ou estado 13 com a tarefa já 12) não contam.
- **Números** (`run_pair.py --reuse`): 1ª bateria (pair) 559/635 → 474/592; bateria nova pair2 (sementes 101..130) 442/564;
  bateria nova pair3 (201..230, estado completo) 435/567 → **380/540 (70 %)**; `pos|hero` 61 → 12, `pos|t1` 36 → < 10, `pos|t103`
  39 → 20, `pos|t74` 46 → 15, `task|hero` (lançamento) → 0. Golden (89 episódios, todas as baterias): 28,36 % janelas limpas
  (referência regravada). Restantes por frequência: `target|t103|o:none/n:hero` (modo 11/modo 1 com destino 0 do original entre golpes),
  `hp|hero` (sorteios), `target|hero` (alvo automático/revide do herói), `pos|t74/t103` (consequência do alvo), `target|t74/t75`.

## Fase 5 — C decompilado + sonda do rand() (20/10, frente DIFF-FUZZ fase 5)
### Guarda da carga do mapa (grupo comando 0x12) — `target|t103` 118 → 61
- O Guard da carga (0x570aba) põe o comando **0x12** → `0x5728fa` (não 0x57275f, que é o comando 1 = Guard do script). Por unidade:
  `ds = |+0x1c4+0x16 − seg|` (contador de 1/s): ferida e `ds < 30` → MoveTo(`+0x9c`); `ds < 10` → MoveTo(`+0x9c`); alvo atribuído →
  ataque; ferida e `|+0x98 − relógio16| < 10` → MoveTo(`+0x9c`); senão posto/ocioso. `+0x16` é gravado no caminho ESTÁTICO da
  perseguição (0x54e2ac, só grupo 0x12 em modo 5): alvo sem rótulo e célula do anel (0 se nenhuma) além do alcance de ataque
  (0x556f56 = Chebyshev menos tamanho−1). `+0x98/+0x9c` = 0x56e6b8 (todo golpe físico, acerto ou não; magia com dano): relógio de
  16/s e ponto de fuga = célula da vítima + 10·(vítima − atacante)/max(|dx|,|dy|) em coordenadas finas, `ftol`. Nunca golpeado →
  `+0x9c` = 0 → anda para a célula (0,0) (o "modo 1 rumo à célula 0" dos lobos). `World.noteAttacked`, `ai.ts` (guarda), `path.ts
  exeLastUnlabeled/exeLastGoal`, `chaseUnit`. O export não traz `+0x16`: `golden_worker.inferUnreach` deduz do traço.
- Raio do grupo (0x5726f7/0x57272c): o teste é `FUN_0055f220(grupo)` = 1ª UNIDADE do grupo, não um inimigo → no 1º pensamento
  acordado vira base + 4 + rand(−1..1) e fica (grupos exportados "em combate" sem alvo confirmam). Corrigido em `thinkGroups`.
- Dinâmico vazio indo ao fim do estático (0x555dc2 → `+0x1c0+0x98`): o despachante 0x56dca2 larga a sub-tarefa no mesmo passo
  (0x56ed4e: inimigo ao alcance → modo 6, senão modo 0xb) — `exeStep` (só IA).
### O rand() do original (sonda `rngprobe.py`, breakpoint de hardware de execução em 0x583290, tique a tique)
- ~300 sorteios/s nas missões 10/20; o nosso fazia 6/s. Quem sorteia: **olhar em volta da unidade ociosa** (modo 0xb → 0x56e5bc,
  chamado pelo despachante em TODO tique de 16/s): rumo = desejado, `+0x1c4+0x54` = 0 e `rand() > 204` → nada; senão novo rumo =
  rumo + 33 + rand()·190/32768 e gira `giro` por tique (fica ⌈dist/giro⌉ − 1 tiques sem sortear); `+0x54` = 1 depois de golpeado.
  Mais 0x57a999 (apoio de conjurador com Heal no pensamento: sorteia 1 aliado; com mana cheia, 1 magia defensiva — e não lança:
  filtro não achado [est]). Ordem: **pensamento antes do laço das unidades**; laço por (jogador, id) (9/9 posições batem).
- **Grupos dormindo** (`+0x3c+0x45`, refeito a cada pensamento por 0x55b5f1): acordado = algum membro ferido ou a ≤ 2 blocos de 8×8
  de uma unidade do jogador humano, ou `+0x48` (gatilhos do script, 0x562745); dormindo não pensa nem roda o despachante (ação 0x1b =
  27 no export). Import: estado 27 → dormindo; acordado longe → `alwaysAwake`.
- Motor: `World.idleLook/serverOrder/computeActiveGroups/clock16/t16base`, pensamento da IA importada no tique de servidor ≡ 7.
  Sincronia (mesma contagem de sorteios no 1º segundo de cada janela): 0 % → 12,3 % (média 308/s × 311/s). Falta: giro do olhar
  ativo no estado (export sem `+0x1c0[1]`; `inferLookWait` estima pelo traço), ação em curso não importada (Skrakan lançando), giros
  de outras origens (Stand ground), consumidores de combate (Withdraw/feitiços) ainda não sondados.
- Sonda com roteiro (m20_start_s103, 480 tiques, `cmp2.mts` no rascunho): somas de 4 tiques batem quase sempre até o tique 160; lá um
  grupo acorda no original (0x572718) antes do nosso — critério/instante de acordar ainda impreciso.
### Outros
- Bless/Curse (0x516f6f): sorteiam ANTES (rand(0..100)), a parte aleatória do dano só sai se nenhum passou (Bless vence).
- Herói ocioso: o Stand ground escolhe alvo também no fim do passo em curso (`target|hero|o:unit/n:none` 56 → 46). Restringir ao
  pensamento (m10_mage_s11 564 → 580) piorou (46 → 134): desfeito, aberto.
- `export_state.py` passa a exportar `want`, `look_hit`, `sub9`, `unreach_sec_raw`, `hit_clock16`, `flee_cell` (import usa direto).
- Save `m20_mage` (build_m20.py --mage passou), `state_m20_mage.json`, bateria pair5 (24 ep., sementes 401..424) ingerida: corpus 113 ep.
### Números
Golden 89 ep.: 28,36 % → 30,13 % limpas, 59 → 60 assinaturas; `target|t103|o:none/n:hero` 118 → 61, sincronia do rand() 0 → 12,3 %.
Com a pair5 (113 ep., referência regravada com `--rebaseline`): **29,67 %**, 64 assinaturas, rand() 15,7 %. Por frequência agora:
`pos|t1` 94 (camponeses de patrulha: rota diferente sem o estático exportado), `hp|hero` 90+85 (sorteios fora de sincronia), `pos|t74` 90,
`pos|t103` 86, `target|t103` 68 (dinâmico do original vazio onde o nosso acha rota), `target|hero` 58+54, `pos|hero` 53, `pos|t74 parado` 50
(célula reservada do herói em movimento no alcance do esquilo).
Testes: typecheck ok; test:sim 2038 ok/0; test:script 49/0; test:campaign 166/0; test:missions 46 sem exceção.

## Fase 6 — sorteios por chamador (gravação + replay) (20/10, frente DIFF-FUZZ fase 6)
### Gravação (`original_episode.RandLog`, `golden_rerecord.py`)
- Sem breakpoint: **caverna** alocada no processo (VirtualAllocEx RWX) e gancho de 5 bytes em `0x5832af` (`mov [eax+14h],ecx; mov eax,ecx`
  do rand() 0x583290). Por chamada grava 64 bytes: estado novo do LCG, relógio 16/s `[[0x6044c4]+4]`, 14 dwords da pilha (esp[0] = retorno).
  Conferida no Unicorn (`test_randlog.py`, 7/7: Rand_Inclusive, Rand_One, Rand_Range, Rand_UniformObject, 0x57afd0, float, rand cru;
  registradores/flags e resultado idênticos ao exe sem gancho).
- Chamador efetivo (`rand_site`): sobe os wrappers pelo layout fixo da pilha — `inc` Rand_Inclusive(n) 0x51fa25, `one` Rand_One(n)
  0x51fa4e, `uobj` 0x57afc0, `scaled` 0x57afd0(n), `range` Rand_Range(a,b) 0x57aff0, `float` 0x51fa0c. Site = endereço de retorno no chamador.
- `golden_rerecord.py`: refaz cada episódio do corpus com `run_pair.run_orig(..., rec)`, confere traço compacto IDÊNTICO, rng de todos os
  estados igual, cadeia do LCG contínua e alinhada por tique (estado no passo k = última chamada com tique < k) e anexa
  `episodes/<id>/rand.json.gz` (colunas tick/site/a/b/val + sites) e `files`/`rand` no manifest. ~9 s por episódio.
- O tique de cada sorteio = relógio 16/s − t16_0 − 1 (o relógio já incrementado no tique). Exceção: o pensamento da IA (Server_Tick
  0x4f08c0: `t16 & 15 == 6` → 0x56fe4d → AI_PlayerThink/AI_GroupThink) roda ANTES de Server_ClockTick incrementar o relógio, então os
  sorteios dele saem gravados com o relógio anterior (é o mesmo tique do nosso pensamento ≡ 7): no replay o bloco sorteia com `rng.shift = −1`.
- Determinismo: 35 dos 113 episódios não repetiram o traço guardado (1 unidade com outro estado de animação no passo 0, sorteado pelo
  carregador, depende da sequência de cargas na sessão; recarregar outro save antes resolve só às vezes). `--accept-new` troca traço, base,
  estados e sorteios pela gravação nova (coerente: cadeia do LCG × estados); 32 regravados, antigos em `*.v1.gz` (fora do manifest).
  `--upgrade` troca base/estados pelo export atual quando o traço é idêntico (grupos, listas do andar, want/look_hit e, novo, a máquina de ação).
- Export novo (fase 6): `act_phase` (+0x58: 5 carga, 7 espera), `act_cnt` (+0x6c), `act_ready` (+0x136). Import: golpe em curso
  (`World.importStrike`).
### Replay (`sim/rng.ts`)
- `Rng.draw(site, a, b)` (+ `exe/int/one/range/scaled(…, site)`): jogo normal ignora o site; com `rng.replay` (RngReplay, só golden) devolve o
  próximo valor gravado na fila (tique de 16/s, site); fila vazia ou argumento diferente → conta faltou/divergiu e usa o gerador normal.
  Pontos sem chamador no original usam site string (`ours:*`).
- Sites ligados: olhar em volta 0x56e629/0x56e656, raio do grupo 0x572718/0x57274d, armadilhas 0x57a409, magia de chance 0x56ad33,
  dano físico 0x517057 (Bless)/0x5170b6 (Curse)/0x5170d3 (faixa)/0x5170f8 (acerto), Heal 0x51a35f, Drain 0x51a42a, Summon 0x51a698,
  Stone Curse 0x51b799, área 0x51814a/0x51815c, saque 0x510cbc/0x510cf3/0x510d19/0x510ddf, IA de conjurador 0x57a7b8/0x57a862/0x57aad9/0x57ac98,
  desgaste das invocações 0x52bd3f, ciclo da ação 0x50f7b7, dano elemental 0x5171fd/0x5172b7.
### Comportamentos implementados nesta fase
- **Golpe físico pela máquina de ação 0x50f12c** (GAME_DIFFS #54): carga `charge` a 16/s, golpe, rand(0..3) (0x50f7b7) DEPOIS do dano,
  espera relax + arma (`World.beginCycle/strikeCycle`; antes: charge/relax a 12,5/s [UA]). A magia também passou a sortear no golpe, não no
  início. Withdraw: "entre golpes" inclui a fase 7. **Dano elemental A/B** (0x5171fd/0x5172b7, GAME_DIFFS #83). **Saque**: rand(100) do ouro
  sempre (#84). **Golpe em curso importado** (`act_phase/act_cnt`). Testes ajustados: m74 (herói volta para perto do xamã antes do teste do
  script), downed (ataque forçado com acerto garantido).
### Números (113 ep., referência regravada com `--rebaseline`)
- Golden **32,52 % limpas COM replay × 31,55 % SEM** (fase 5: 29,67 %); 63 assinaturas; sincronia do rand() sem replay 15,7 → 20,3 %.
  Sorteios do original consumidos 98,5 % (2 038 828 / 2 069 883). O replay rende só ~1 ponto: as divergências restantes são de
  TEMPO (golpe/aproximação), não de valor sorteado.
- Não consumidos por site (gravados/consumidos/faltou): 0x56e629 olhar 2 031 555/2 015 225/9 723 (faltas quase todas +1 tique);
  0x57aad9 apoio do conjurador 8040/4020 (argumento: a lista do exe tem 0 unidades num dos dois conjuradores — célula da unidade
  vazia no plano? [aberto]; ablação: irrelevante); 0x50f7b7 ciclo 4733/1080, 0x5170f8 acerto 4014/819, 0x5170d3 faixa 3754/649
  (faltas espalhadas −8..+8 tiques, pico +1: o original golpeia depois; ver `pos|t74|o:parado` — aproximação do esquilo ao centro
  da célula em 1/64 de célula por tique no original); 0x5172b7 elemental B 242/0 (n = 8 no original; o tipo 71 exportado tem faixa 7
  — atacante não identificado [aberto]); Heal 0x51a35f 84/1: 59 das faltas com o original 1 tique depois (testado +1 tique na carga
  da magia: Heal 59/84 consumidos mas limpas 32,52 → 32,49 %: desfeito; a causa provável é o início do lançamento por ordem do jogador).
- Ablação no original (`rand_ablate.py`, 3 ep.; `refs/golden/sites.json`): 0x56e656 relevante (rumo do olhar muda o traço em 12–16
  tiques), 0x50f7b7 relevante, 0x5172b7 relevante; 0x57aad9, 0x57ac98, 0x510cbc irrelevantes nesses episódios. Diferença já no passo 0 =
  carregador (indeterminado).
- Testes: typecheck ok; test:sim 2111 ok/0; test:script 49/0; test:campaign 166/0; test:missions 46 sem exceção.
- Parado aqui (retorno baixo do replay): o próximo passo é o TEMPO do combate (início do golpe depois da chegada ao centro da célula,
  aproximação lenta do esquilo, ordem do jogador 1 tique antes) e não mais os sorteios.

## Fase 7 — ordem do tique e tolerância (20/10, frente DIFF-FUZZ fase 7)
### Métrica tolerante (golden)
- `diff_window.runWindows({every: true})`: quadro em TODO tique nosso (passo fracionário enquanto o sim era 20/s); o estrito só usa os
  passos do traço do original (resultado idêntico ao anterior, 32,52 %). `golden_compare.mts`: `compareWindowTol(tol)` — a diferença
  na amostra `st` só conta se aparece em todos os quadros nossos de `[st − tol, st + tol]` (interseção por campo|unidade; persistência e
  rótulo do estrito, logo tolerante ⊆ estrito); `compareOrder` — mesma sequência de eventos (queda, golpe ≥ 3 PV, troca de alvo,
  tarefa do herói) sem o tempo, até 8 tiques antes do fim. Resumo: `limpas estrito | ±1 | ±2 | só ordem` + `sobra no ±1`;
  `GOLDEN_TOLS=4,8,16,32` grava `tol.x` no JSON da execução. Replay: `SiteStat.first` = atraso do 1º sorteio de cada site na janela.
- Linha de base (20/s): 32,52 / 33,14 / 33,92 / 49,53 %; ±4 36,0, ±8 38,7, ±16 42,6, ±32 46,3 %. Ou seja: só ~0,6 ponto é defasagem
  de 1 tique; mesmo 2 s de folga deixam 54 % das janelas sujas (rota, alvo, dano — lógica, não fase).
### Ordem do tique no exe (C decompilado)
- Game_SoloLoop 0x488aa1 (62 ms) → Server_Tick 0x4f08c0, com p = relógio de 16/s ANTES do incremento: (1) p == 6 → 0x56fe4d
  (AI_PlayerThink 0x570087 / grupos, armadilhas 0x57a47d); (2) p == 12 → World_SecondTick 0x52bbb7 (vtable +0x14 = Unit_Regen 0x50fc5a
  de cada unidade, Corpse_Decay, desgaste das invocações Rand_One(100)), 0x4f0548, 0x5162f6, 0x505f83, 0x52e122; (3) Server_ClockTick
  0x4f8521: relógio++, Server_ClientMessages 0x4f84c6 (ordens do jogador), Server_WorldTick 0x4f04cf (lista +0x2c: vtable +0x18 =
  Unit_ActionMachine 0x50f12c de cada unidade, em ordem; depois tira da lista quem tem o byte +0x136 ≠ 0 — [aberto] é o mesmo byte
  "pronto" que a fase 7 → 0 liga; talvez a lista +0x2c seja outra coisa), 0x52c279 (lista +4: objetos/efeitos, vtable +0x18),
  0x52b321 (eventos de visibilidade), 0x52b459, 0x504bb7 (envio); (4) p novo == 15 → 0x4f8967 e segundos++.
  Vtables das unidades: 0x5d0eb0/0x5d0f40/0x5d0fb8 (+0x14 Unit_Regen, +0x18 Unit_ActionMachine).
- Unit_ActionMachine 0x50f12c por tique: efeitos da unidade (+0x38) → morte/queda → Unit_ActionDispatcher 0x56dca2 → switch da ação
  (+0x54): 3/0xd/0xe fase 0 → 5 (cnt = charge [+ extra]) no MESMO tique do despachante; fase 5: cnt−− e golpe/magia em 0; fase 7:
  cnt = relax + espera da arma + Rand_Inclusive(3) 0x50f7b7 (+ nível da magia), cnt−− e em 0 → fase 0, `+0x136` = 1.
- Despachante 0x56dca2: pedido `+0x1c4+9` ≠ 0 → executa o pedido (1 golpe: ação 3, contador `+0x15`++, e com contador > 2 e `+0x136`
  pronto → pedido 0 e AÇÃO 0 (o tique se perde); 2 magia: ação 0xd/0xe, idem; 3 andar até o centro: ação 1, no centro → pedido 0,
  ação 0); pedido 0 → sub-tarefa pelo modo `+0x1c4+8` (5 0x56eab5 / 6 0x56eff3 atacar, 8 0x56ebc0 magia, 1 andar, 0xb olhar...),
  que põe o pedido (0x56e8c3 golpe, 0x56e906/0x56e986 magia) e a ação no mesmo tique.
- Comparação com o nosso World.step (20/s): pensamento antes do laço das unidades (igual), regeneração na fase ≡ 13 (igual), ordens
  antes do tique (igual); DIFERENTE: (a) o passo — 20/s com tudo ×1,25 e arredondado; (b) o fim do ciclo: nós voltávamos a golpear em
  E+1, o exe só em E+2 (o tique de soltar o pedido) → cada ciclo 1 tique mais curto = o pico "+1" da fase 6 (medido: Lightning do
  Skrakan a cada 24–27 = 22–25 + 2).
### Correções na raiz e números (113 ep.; estrito / ±1 / ±2 / só ordem)
1. Sim a 16/s (`TICK_MS = 1000/16`; `import_state` e `animTiming` pelo `TICKS_PER_SEC`): 33,33 / 34,16 / 35,04 / 50,18 (+0,8).
2. `Unit.actRelease` (tique de soltar o pedido) + magia 1 tique depois da ordem nova/armada (`decideTick`) ou da chegada ao centro
   (`arriveTick`) + herói confere a sub-tarefa todo tique: **34,50 / 35,33 / 36,27 / 51,51** (+1,2). Replay: 0x50f7b7 consumidos
   1080 → 2064 (1º da janela exato 428/717; +1 só 53), dano 0x5170f8 819 → 1570, Heal 0x51a35f 1 → 62/84.
- Testado e DESFEITO: tique morto em todo centro de célula (andar mais lento: 34,32 → 33,54); atraso de 1 tique também no golpe
  (decideTick/arriveTick para o golpe: 33,92–33,99; o golpe é misto); herói armado na hora (33,61) ou no próprio pensamento (34,39).
- Parado pela regra (2 iterações seguidas < 2 pontos). Com ±32 tiques ainda 46,8 %: sobra (janelas fora de ±32) pos 508, hp 260,
  target 207, alive 27, task 11, mana 8.
### O que sobra (assinatura → causa provável → custo)
- `pos|t103|anda/anda` 82, `pos|t1` 75, `pos|t74` 69+60, `pos|hero` 44 → rota/aproximação (0x557f08/0x5585f4, desempate do caminho,
  camponeses da tarefa 10) — não é fase; alto (2–3 sessões com sondas).
- `hp|hero|ours_lower` 80 / `ours_higher` ~60 → golpe depois de andar (pedido 3, misto +1/0) e 1º golpe da janela 1 tique cedo em ~7 %;
  médio (ler 0x55532d/0x55574d e quem chama o andar 0x554bf8 — sem chamador direto nem ponteiro no .rdata).
- `target|hero|*` ~40 cada → Stand ground (escolha do alvo); médio. `target|t103|o:none/n:hero` → guarda do grupo; médio.
- Testes ajustados ao 16/s: literais `20 *`/`/ 20` → `TICKS_PER_SEC`; `settle` padrão 1,25 s; wimpy_mage (ciclo 24–29/34–39, carga 8);
  ai.ts (giro 8 tiques; kiting a 7 células); snapshot (save no tique 640); m60 (queda ~2 s, Dina reposta); m77 (vida alta no teste
  da falha 8).

## GRUPO-ALAVANCAS (20/10) — ver notes/group-levers.md
- `run_pair.py --episodes <json>` (lista pronta com `setup`: livro/experiência/mana do herói antes do estado inicial; `structures`: vida de
  todas as estruturas no `states`), pacotes `use` (0x24) / `pick` (0x21) / `patrol` (0x1d, o antigo "pickup" era PATRULHA) no `vclock.CMD`.
- Comparador: magia no ponto em curso (tarefa 0xe) retomada; invocações do original criadas na janela (`import_state.spawnUnmatched`);
  objeto id 0 em (0,0) ignorado. Golden 117 ep. 34,04 % (os 113 anteriores inalterados).
- Ganchos de áudio instalados em TEMPO DE EXECUÇÃO na a2_diff (`levers_audio.install_audio_hooks`: página RWX + jmp de 5 bytes), para
  gravar sons com o relógio virtual.
