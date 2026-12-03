# Fila de verificação contra o original (ordem de execução quando o harness estiver livre)

Regra do usuário: tudo que ainda é estimativa ou "não verificado" deve ser confirmado no original (código + execução) e ficar idêntico. Um item só sai da fila com: método, evidência (endereço/captura/telemetria), correção no nosso jogo e teste.

## A. Áudio (frente AUDIO-2, 20/10: HOOK NO PRÓPRIO EXE — cópia `a2_audio` com 8 ganchos em code cave que gravam cada pedido de som num anel de memória)
Método: `tools/refcap/original/make_audio_runtime.py` (cria `C:\Users\TALES K\Games\a2_audio` a partir de a2_run, exe limpo + ganchos em 0x45aa2f tocar, 0x45ad66 iniciar voz, 0x41f610 parar voz, 0x41f4a0/0x41f540 volume/pan da voz, 0x438570/0x4385b0 ajudantes de interface, 0x41b311 vista da missão), `audio_hook.py` (leitor do anel: id/arquivo, vol, pan, laço, prio e ENDEREÇO de quem chamou), `audio_scenarios.py`/`audio_idle.py`/`audio_hud.py`/`audio_show.py` (cenários); gravações em `refs/audio/*.json`. Nenhum pacote novo (sem pycaw).
- [x] Explosões (513) e laços de rio/fogo (50/90): **rio e ambiente MEDIDOS** (m10, vista (8,29): rio vol −639 + −700 de efeitos = −1339, pan 1223, prio 220; rolando a câmera o pan vai 1293, 1359, 1421... e o vol −872 em (16,31): bate com `ambientWeight`); **fogo** e **explosão** lidos no exe (0x41b311 mesma conta com o bit 8 do mapa de efeitos; 0x40d9b2 casos 0x86/0x8b/0x8c tocam `500 + id do efeito` posicional com prio (10000−|vol|)/100, exceto id 0x17) — o save de mago não tem Wall of Fire/Fireball para medir. Feito em `mission/ambient.ts`, `effects.ts` (posicional); teste `src/mission/audio_test.ts`.
- [x] Ambientes 600–658 da missão: sorteio em 5000 + rand/7 ms (medido 5,7 a 9,3 s), por objetos da vista 3×3 (categorias de `objects.reg`: Phases ≥ 2 → 600, < 2 → 620, FireObject −2 → 640; +10 à noite hora < 4 ou > 19; sem atenuação, só pan médio ponderado, prio 220): pan 394/190/70 exatos nas 3 vistas medidas (com a herança de `Parent`).
- [x] Ambiente de Kaarg e do acampamento: cronômetros lidos (0x4d26a4, 0x4d00de, 0x49f467, 0x49cf22, 0x4c09c2, 0x4be1ac) e contagens medidas em 60 s de idle batem (`core/ambience.ts`). Fora: lagarto/Ddruid1-2/Dtree4 (sem arquivo no sfx.res), Kman2/3 e DDruid3/4/41 da taverna (acoplados a animações).
- [x] Gestos do lojista (Plagat: gesto 0x10 → Povorot1 no quadro 1, step1 nos 10/14/18/22, Povorot2 no 24; `Start` a cada 30 s + rand(30 s) se não fala; Kaarg/acampamento: 1º quadro do gesto a1/a2 → Kman4 / Ddruid5–6), mulher de Plagat (nenhum som em 60 s), guardas (hover no portão fechado: Guard1 ao entrar, Guard2 ao sair), Crowd (laço ao entrar em Plagat; Kvox1 em Kaarg; Dforest1 no acampamento). `Stars` só soa com o mouse na estátua (repete a cada 1,23 s, não solto como antes); `School\Point` não soou (gatilho não achado).
- [~] ScrollUp/ScrollDn do mapa-múndi: o tratador (0x470baa) é o de hover de uma lista de itens (estado `[item+0x20]`); nenhum som numa varredura de mouse de 30 px no mapa de Kaarg nem com a roda; fica NÃO VERIFICADO (provável texto longo com setas).
- [x] Limite de vozes e corte: 16 slots (medido: `[0x61f670]` = 16, chamada 0x4823e2 com 0x10), tabela de 16 B por slot; 0x45ab9c = livre / corta a de MENOR prioridade estritamente menor (1º índice no empate) / descarta. Feito em `core/voiceslots.ts` + `AudioManager` (testado, inclusive no navegador: 20 sons de prioridade crescente cortam do mais baixo). Prioridades medidas: interface 0x80, cliques/livro/laços 0xdc, mensagem 0x64, posicional (10000−|vol|)/100.
- [x] Comandos 0x40c e 0x4ae89e: 0x40c = mensagem do HUD da missão (0x40c1d0) → `click04` (id 8, prio 0xdc) em QUALQUER botão da barra de comandos (medido nos 8); 0x4ae89e = tratador do painel do herói (classe 0x5cef00, mensagem 0x412) → `click00` + alterna `+0x70`; 0x4aebc8 (cliques do painel): canto sup. esq. → livro (ibook), inf. esq. → mochila (ibook), inf. dir. (mission) → `click00` + 0x416. 
- [x] Estimativas: ibook na mochila (CONFIRMADO: 0x41adc2/0x41ae4f tocam ibook ao abrir e fechar, medido com a tecla I e o botão), dispensar mercenário (NoAdd CONFIRMADO pelo código: 0x49b989 apaga o bit de contratado; o pedido de contratação 0x49b812 toca **Add também quando recusa** — corrigido), porta da taverna (Point CONFIRMADO, mas ao PASSAR o mouse — corrigido; repete a cada 1,36 s com o mouse parado).
- [x] Vestir/tirar item na loja: `Put_On` ao SOLTAR o item numa casa da mesa/barra (0x4b5ffa; medido: arrastar da prateleira p/ a mesa → Put_On + 30% de fala `speech\shop\s02i01p3`), `Put_Off` ao tirar/devolver (0x4b64a6; medido ao sair da loja com itens na mesa), `Scroll` nas setas, `Town\buy` no Buy, `Undo`, `Out`. Corrigido: nosso tocava só ao vestir na boneca.
- [x] Mudanças só por leitura estática, conferidas por medição: voz de seleção 2 s (2ª e 3ª seleções em 0,4 s e 1,7 s caladas; a de 2,04 s toca), ordens 3 s (mover a 0,6 s calada, a 3,4 s toca), dor easy/hard na posição do alvo no volume de fala (consistente com 1,5 s; as ocorrências suprimidas não aparecem no log), golpe sem dano = metal1 do alvo, fala do lojista 30% ao soltar na mesa. O som de ouro (nenhum PLAY do original numa coleta) e beber poção não foram exercitados: seguem [est]/NÃO VERIFICADO (docs/GAME_DIFFS #91).

## B. Combate/IA/magias (agente LAB; telemetria + fórmulas)
- [ ] Fórmulas reais (notes/combat-formulas.md), bolsa de drop (posição/tamanho), telemetria, casos isolados, mapa de laboratório
- [ ] Wimpy/Teleport do mago, limite de fuga, outros gatilhos de fuga, guardar/perseguir/recuar/curar/escolher magia/poção (notes/ai-original.md)
- [ ] Animate Dead, Summon, reviver, autocast do mago, Escola de Magia (agente MAGIA-RE)

## C. Interface
- [ ] Áreas clicáveis de menus e cidades (agente OVERLAY)
- [ ] Sprites dos mercenários (ligação npc→sprite do original, decifrar; hoje escolhidos por nós)
- [ ] Clicar item na grade da loja não o põe na mesa no original (só arrastar); etiqueta "Defense +3"; encantamento das prateleiras mágicas; preço dos pergaminhos

## D. Cenários completos com cliques reais
- [~] Combate com várias unidades e criaturas de dificuldades diferentes (GRUPO-ALAVANCAS 20/10, notes/group-levers.md): 4 episódios de 60 s
  no original (m20_mage/m10_mage, livro completado na memória + experiência para a mana, Summon no meio ×3, Fireball, Blizzard, Wall of Fire,
  Poison Cloud, Teleport, casas atingidas; vida das estruturas exportada a cada 16 tiques) e no nosso; no corpus golden (117 ep.). Iguais: o
  tique de cada lançamento (mana), invocações e IA delas (guarda/ataque). Diferenças → GAME_DIFFS #94/#95 e FILA I. Falta: Igles/Dina/
  mercenários (não existem em saves derivados; só com o remendo de memória da 103, onde viram o herói).
- [x] Puzzle das 12 alavancas clicando, original x nosso, com áudio (notes/group-levers.md; GAME_DIFFS #92/#93): no original o clique aciona a
  1ª estrutura da lista a ≤ 2 de (x−1, y−1) — a 7 pelo oeste liga a 6, a 9 pelo oeste a 3, a 8/a 11 nunca; as "1, 5, 6, 10" do usuário (sentido
  horário a partir de (19,81)) = 4, 6, 7, 9 do script; "6 e 10 com Fireball" = 7 e 9. Fireball/Blizzard ligam; sem som ao alternar. Nosso igual
  (teste com a tabela de 122 células do original + cliques reais no navegador: 7 → liga a 6 em (24,72), 9 → liga a 3 em (27,82)). 93–96: mesma
  regra (alavancas isoladas, sem vizinhas: aciona a clicada).
- [ ] Grupo grande (herói + Igles + Dina + 5 mercenários + invocados) em combate — precisa de save real com o grupo (o derivado não tem; ver FILA I)

## E. Estimativas visuais antigas (docs/GAPS.md / docs/PROVENANCE.md)
- [ ] Tela de vitória, aura do Shield, efeitos de magia além do Shield, playlist b00..b03, iluminação por hora do dia, vídeos Teleport/stars/crown/knights/druids, autocast do mago

## G. Recursos cortados/inacabados no original (frente DEAD-CODE; detalhes em notes/dead-code.md)
- [ ] Escola de Magia: confirmar no original rodando que o clique (Plagat, região 192, bit 4 em 0x4cace7) não abre nada; não há código de treino morto (só arte/som/texto vivos)
- [ ] IA de conjurador antiga 0x57a608 (prioridade fixa Prismatic Spray > Stone Curse > Lightning > Fire Arrow): só documentar, a viva é 0x57a769
- [ ] Patrulha de teste 0x56f111 (coordenadas fixas x 100↔70, y 60..70): conferir que nenhuma missão tem comportamento parecido
- [ ] Carregador de scripts em texto (World\Mission\scr_*, 0x574316..0x577982): usar os nomes dos campos (Unit2/Group2/Player2, SelfDestruct, patterns) para conferir o nosso script_dump
- [ ] Contagem de unidades/estruturas em ±8 células 0x569ce2: ver se é a escolha de alvo de magia de área da IA (cortada)
- [x] Condição de script V22 Teleportation (portal, 0x5776fd → 0x55a96c): implementada no host (feito 19/10; notes/script-teleportation.md, teste src/sim/test/portal.ts)
- [ ] Ações de música por script (A37, A65540) e Outpost (A65539): confirmar que o original só registra "Script: Bad instant %d."
- [ ] Arte `projectiles/diamonddust` ("Diamond Dust" é o nome interno da Stone Missile, magia 16): ver se o original usa essa arte em algum caso ou se é resto de uma versão anterior da magia
- [ ] Flags de unidade Quest Intersept/Escort (.alm bits 1/2): ver se o exe as lê
- [ ] Opções ocultas -window/-trace/-safevideo/-nomusic e tecla Pause no solo: decidir quais o rework expõe

## F. Planos futuros (depois do solo fiel)
- [ ] Compactação de assets (áudio Opus primeiro)
- [ ] Multiplayer (servidor local Node ws, lockstep)
- [ ] Tela redimensionável (ao menos o mapa de missão), com modo clássico 640x480 como padrão fiel

## I. Teste diferencial original × nosso (frente DIFF-FUZZ; notes/differential-fuzz.md, tools/refcap/diff/)
- [x] Fase 0: original determinístico (cópia `a2_diff`: rand do cliente remendado + relógio virtual GATE/GetTickCount/QPC + caixa de correio na thread principal; semente antes do Ok da carga e depois; ordens pelo pacote do cliente). 100% idêntico em 5+3+2+2 rodadas (m10_start, m10_mage, m20_start; 2 processos). 115 tiques/s amostrando todo tique, ~15 000/s sem amostrar; F3 no mesmo processo 2,4 s.
- [x] Fase 1: `original_episode.py` (vários episódios num processo) + 1ª comparação com o nosso (m10 herói × cobra): 1ª divergência t = 9,125 s, guarda da cobra 24596 percebe o herói no original e não no nosso; herói do save anda ~1,5 × ~1,17 célula/s (estado inicial diferente).
- [x] Fase 2: `export_state.py` (unidades, ficha, livro, IA, guarda, Wimpy/Withdraw, efeitos, diplomacia, tabela F do terreno, altura, sacos) + `game/src/sim/test/import_state.ts` (World do estado, herói do save, fidelidade, `applyState`). Causa da cobra "4 células × 12 s": herói 20–30% mais lento (terreno F por tile e altura não modelados) + fase do pensamento 1×/s pelo relógio do save — corrigidos (GAME_DIFFS #73); herói do save = defaultHero (Speed 19 igual).
- [x] Fase 3: `gen_script.py`, `run_pair.py` (janelas de 5 s com ressincronização, assinaturas → docs/BUGS.md "Diverge do original", `--minimize` ddmin), `diff_window.ts`, `show_window.py`. Bateria 30 × 60 s (m10 guerreiro, m10 mago, m20 guerreiro): 635 janelas, 53 assinaturas.
- [x] Corrigidos pela bateria: mana regenera 1×/s (0x50fdd5); ordem de ataque/magia do jogador só no pensamento 1×/s; Stop guarda o alvo; custo de aresta do caminho (média de F × 1,4); percepção da guarda do grupo pela célula do chão; tarefa de andar acaba no centro; giro antes do trecho.
- [x] Caminho do exe lido e reproduzido (fase 4): inundação por ondas 0x54d76e, volta 0x54e58c, anel 0x5585f4, andar 0x555411 (estático + dinâmico por célula), perseguição 0x55574d + célula de aproximação 0x557f08, plano de passagem (tiles, objetos, borda 8, máscara Passability). 135/140 ordens do herói iguais célula a célula; `pos|hero` 61 → 12 (GAME_DIFFS #76–78).
- [x] Guarda do grupo: raio-base 20/8, histerese de combate (+4 ± 1 / ± 1), visão com relevo 0x552c28 (GAME_DIFFS #79). Resta `target|t103|o:none/n:hero`: o original passa por modo 11 (ocioso) ou anda com modo 1 ao destino 0 entre golpes mantendo o alvo — achar quem grava (breakpoint de escrita em +0x1c4+8).
- [ ] Autocast do mago: o nosso lança Shield/Heal em si onde o original não (`target|hero|o:none/n:hero`); importar a duração dos efeitos (objetos de efeito, não só os bits +0x144).
- [~] Dano/sorteios (`hp|`, `alive|`): sonda do rand() feita (fase 5, `rngprobe` = breakpoint de execução em 0x583290): ~300/s vêm do olhar
  em volta das unidades ociosas (0x56e5bc) + apoio do conjurador (0x57a999) — implementados com grupos dormindo (0x55b5f1) e a ordem
  (jogador, id); contagem igual no 1º segundo de 12 % das janelas (era 0 %). Falta: export de `+0x1c0[1]`/`+0x1c4+0x54` (já no
  export_state; só os episódios novos têm), ação em curso de não-heróis (Skrakan lançando), giros do Stand ground, ordem dentro do
  tique dos golpes; e o lançamento que o 0x57a999 sorteia e o original não faz (filtro não achado).
- [x] Guarda da carga (comando 0x12, 0x5728fa): fuga ao `+0x9c` (perseguição inalcançável 10/30 s, golpeado < 10 tiques), raio do grupo
  sempre base + 4 ± 1 (o teste é a 1ª unidade do grupo), dinâmico vazio → modo 6/0xb. `target|t103` 118 → 61.
- [x] m20: camponeses com o tipo do modelo do servidor (1) e patrulha da tarefa 0xa importada; `pos|t1` 36 → < 10 na bateria com estado completo.
- [x] Mago na m20: save `m20_mage` criado (`build_m20.py --mage` passou nesta sessão — o foco da janela não falhou) e `state_m20_mage.json`
  exportado; bateria pair5 (m20_mage/m20_start/m10_start, sementes 401..424) no corpus. Inventário/equipamento do herói continua só derivado.
- [ ] Fase 4: relatório por classe → GAME_DIFFS; minimizações das maiores classes (`run_pair.py --minimize`).
- [x] Fase 6: sorteios por chamador. Gravação sem breakpoint (caverna 0x5832af, `RandLog`, `golden_rerecord.py`, 113/113 ep. com
  `rand.json.gz`), replay por (tique, site) no `sim/rng.ts` (só golden), relatório por site no `npm run golden`, ablação no original
  (`rand_ablate.py` → `refs/golden/sites.json`). Golpe físico pela máquina 0x50f12c, dano elemental A/B, golpe em curso importado.
  Golden 29,67 → 32,52 % (COM replay; 31,55 % sem).
- [x] Fase 7: métrica tolerante no golden (±1/±2 tiques por campo e só ordem dos eventos; `GOLDEN_TOLS=4,8,16,32` diagnóstico) e
  ordem do tique lida no C (Server_Tick 0x4f08c0 → ClockTick → máquina de ação 0x50f12c → despachante 0x56dca2). Raiz: sim a 20/s com
  ×1,25 → 16/s; tique de soltar o pedido no fim do ciclo (golpe/magia saíam 1 tique cedo por ciclo); magia 1 tique depois da
  ordem/chegada; herói confere a sub-tarefa todo tique. Golden 32,52 → 34,50 % estrito (±1 33,14 → 35,33; ±2 33,92 → 36,27; ordem
  49,53 → 51,51); 0x50f7b7 consumidos 1080 → 2064, Heal 1 → 62/84. Parado pela regra (2 iterações < 2 pontos).
- [ ] Rota/aproximação (maior bloco: `pos|*` ~510 janelas que nem ±32 tiques explica): célula de aproximação do corpo a
  corpo (0x557f08/0x5585f4), desempate do caminho, lobos t103 e camponeses t1 da m20. Custo: alto (2–3 sessões, sondas no original).
- [ ] Alvo (`target|*` ~200 janelas fora de ±32): guarda do grupo e Stand ground do herói (escolha do alvo, não tempo). Custo: médio.
- [ ] Dano (`hp|hero` ~260 janelas fora de ±32): o 1º golpe da janela ainda 1 tique cedo em ~10 % (0x50f7b7 +1: 53/717) e o
  golpe depois de andar é misto (+1/0) — falta o ramo do pedido 3 (andar até o centro) no despachante; valores ok quando alinhado.
  Custo: médio (ler 0x55532d/0x55574d e o andar 0x554bf8, quem o chama).
- [ ] 0x57aad9 (apoio do conjurador): lista do exe vazia para um dos conjuradores (célula sem a própria unidade?); 0x5172b7: achar o
  atacante com faixa B = 8. Golpe à distância: atraso `Unit_StrikeExtra` (d×256+128)/200.
- [ ] Carregador do original não determinístico entre cargas (estado de animação no passo 0): 32 episódios regravados; investigar o
  sorteio do carregador antes do Ok (fase 0) para repetir traços antigos.
- [ ] (GRUPO-ALAVANCAS) Dano de área em estruturas comuns (GAME_DIFFS #94): modelar vida das casas (vida máx. do data.bin × % do mapa), o dano
  de Fireball/Blizzard (medido 12–33 / 9–35 numa Leg's House), destruição (quadro "dead", passagem) e o `Health of building` cru no script.
- [ ] (GRUPO-ALAVANCAS) Magia de ponto fora do alcance: no original a ordem fica pendente (tarefa 14, modo 9) — em alguns episódios o herói
  anda até o alcance, noutros fica parado sem lançar (Blizzard a 11, Poison a 10 da m20); ler 0x56ec3f/Unit_WalkNear e o teste de "virado"
  0x55539a (Dir_FromDelta16) e reproduzir; Summon por ponto não sai (GAME_DIFFS #95): conferir o que o CLIENTE manda ao lançar Summon.
- [ ] (GRUPO-ALAVANCAS) Teleport (23): na m10 o herói foi parar no ponto (23,43) logo após o lançamento; na m20 (48,63) a mana saiu e o herói
  ficou — medir a regra (célula livre? alcance 1?) e comparar com `World` (mana e posição).
- [ ] (GRUPO-ALAVANCAS) Invocação: posição de nascimento (original a 2 células do herói, nosso encostado) e tipo sorteado (74/75/76 na m10/m20);
  o export só acha unidades novas na revarredura (32 tiques) — sondar o tique exato; objeto fora do mapa id 0 em (0,0) durante a invocação.
- [ ] (GRUPO-ALAVANCAS) Grupo com Igles/Dina/mercenários no original: save com o grupo real (contratar pela taverna num save de cidade e entrar
  na missão; o `+0x14c` dos heróis 22/23 é o que o carregador do script procura, 0x562518). Hoje só o remendo de memória (`build_m103.patch_heroes`).
- [ ] (GRUPO-ALAVANCAS) A cópia a2_diff não carrega saves de CIDADE pelo menu (o Ok não carrega; a2_run carrega) — investigar (missão carrega).
- [x] Corpus dourado (`refs/golden/`, 11,9 MB, 89 episódios; `tools/refcap/diff/golden_ingest.py` + `golden_run.mjs`; `npm run golden` na pasta game roda só o nosso motor em ~2 s; notes/golden-corpus.md). Referência PROVISÓRIA (DIFF-FUZZ fase 4 em andamento): depois rode `npm run golden -- --rebaseline`.
- [ ] Episódios que faltam no corpus, por sistema (só planejados; rodar o original só quando o harness estiver livre, `run_pair.py --dir refs/trace/diff/pairN` + `golden_ingest.py --dir`). Cada um precisa de roteiro enviesado no `gen_script.py` (perfil) e do save indicado:
  - [ ] corpo a corpo isolado: `m10_start` e `m20_start`, herói ataca 1 monstro de cada tipo (74 esquilo, 75, 103 lobo, cobra, tipo 66 forte); 10 sementes × 30 s; compara hp/alive/golpe (rand por golpe, campo `rng`).
  - [ ] magias de área: Fireball/Ice/Blizzard do `kaarg_mage`/`druids_mage` (saves da biblioteca) e o Blizzard dos druidas na m110 (`m110_town`+missão): alvo em grupo de 4+ monstros, fogo amigo (0x518681), hp de cada atingido.
  - [ ] fuga (Wimpy/Withdraw): monstros com `wimpy`/`withdraw` ≠ 0 (m10 e m20 no `export_state`), herói segue e fere até a fuga; tarefa `retreat`, ponto de retirada, volta.
  - [ ] guarda do grupo: m110 (cavaleiros) e m10 (esquilos 74/75) com o herói parado a 6–14 células, sem ordens; mede o instante em que cada unidade pega alvo (`target|t74|…`).
  - [ ] caminho: ordens de andar longas (20–40 células) atravessando pontes, árvores, água e unidades paradas na m10/m20; roteiro "move far" + 2 mudanças de destino.
  - [ ] cura: Heal no herói ferido (`m10_mage` depois de levar dano) e em aliado; NPC curandeiro se houver na m20.
  - [ ] invocação: magia de invocar (`druids_mage`/`kaarg_mage` com summon) — `spawn` no traço; casar ids novos no nosso lado.
  - [ ] regeneração: 120–240 s parado sem inimigos em campo seguro (`m10_start`, `m10_mage`, `m20_start`): vida (a cada 4 s por `id % 4`) e mana (1/s) — ticks 1920–3840.
  - [ ] drop/saque: matar monstros e `pickup` do saco (células `sack_cells`; comparar o conteúdo exigiria estender `export_state` para os sacos).
  - [ ] segundo mapa/estado: `kaarg_30` (missão 30) e `druids_60` com herói guerreiro e mago; save `m20_mage` ainda falta.

## H. Itens abertos novos (19/10)
- [x] Missão 110: o herói parado morre em ~4 s para o Blizzard dos druidas — **também no original** (RE-DANO, `tools/refcap/original/build_m110.py`, 3 partidas: 2, 7 e 6 pulsos de 52–140 no herói; cairia aos 2,1 s e 4,3 s em 2 delas, 6 PV na 3ª; nosso: 22/30 sementes). Não é inimigo: é dano colateral do Blizzard lançado nos cavaleiros vizinhos (área sem filtro de diplomacia, 0x518681). GAME_DIFFS #72. De quebra: o servidor do original PARA durante as falas (GAME_DIFFS #1) e o poder de magia de NPC agora segue 0x519483 (Mind < 30 desconta).
- [x] Missão 110: os 3 magos dos cavaleiros ficavam parados — causa: guarda do GRUPO (0x57275f: centroide, raio max(dist + scanRange, 8) + 4 ± 1, inimigos vistos por qualquer unidade, alvo de menor custo por unidade). Feito (`World.initGroupGuard`/`thinkGroups`, GAME_DIFFS #72); batalha: nosso 24,9–53,0 s e 2 empates em 6 × original 40–45 s e 1 empate em 3 (`src/sim/test/m110_probe.ts`).
- [ ] Escolha da magia da IA além do sorteio uniforme: na 110 os druidas de 563 de mana (Ice Missile + Blizzard no template) lançam SÓ Blizzard (12/12 em 2 partidas) e os 3 magos começam sempre com Prismatic (9/9; Stone Curse depois); 0x57a769 lido (laço 1..28, custo ≤ mana, não defensiva, `rand()×n >> 15`) e 0x56acc8/0x56c72b/0x56ebc0 não filtram alcance. Hipóteses: o livro do NPC não tem Ice Missile (conferir o livro +0x140 na memória do original), ou o pensamento não re-sorteia enquanto a sub-tarefa de magia está ativa. Medir com o harness (ler `+0x1c4 +0x30` e o livro dos druidas da 110).
- [ ] Alcance de magia/arma em Chebyshev × Euclides: os magos do original param a Chebyshev 10 do alvo com o Prismatic (alcance 10); nós usamos Euclides ≤ alcance + 0,5 (`World.inRange`) — conferir 0x55532d.
- [x] Golpe fatal: a vida fica NEGATIVA, sem piso (`vida −= dano` em 0x516d98 / 0x51e69c; 0x516f6f não lê a vida; medido 5 → −13 e morte 0,69 s depois). Queda no tique seguinte; voador (+0x4a > 1) morre ao fim da queda mesmo em 0 (`stepCorpses`). GAME_DIFFS #19, combat-formulas §5, sim/test/downed.ts.
- [x] IA: decidir 1×/s e girar antes de lançar (GAME_DIFFS #52, `AI_THINK_PHASE`, `turnTicks`); arqueiros atrás de estruturas (#53: dano na hora, sem projétil nem linha de visão); espera da arma (#54, `weaponWaitTicks`)
- [x] Portal `Teleportation` (V22) no host de script: feito (`World.portalTeleport`, `MissionHost.teleportation`; GAME_DIFFS #21 = IGUAL; só falta conferir o efeito sonoro/visual 0xffb no original rodando, se alguém quiser)
