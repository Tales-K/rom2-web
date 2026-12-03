# Problema: reproduzir o comportamento das unidades do jogo original no nosso jogo

Documento de contexto para quem for analisar o problema. Descreve o problema, o que já se sabe e os dados e ferramentas disponíveis. **Não propõe abordagens de solução** (isso é trabalho de quem analisar). Números vêm do último relatório de cada frente; ver as notas citadas.

## 1. O problema

O projeto é um rework web (TypeScript + PixiJS, pasta `game/`) de *Rage of Mages II: Necromancer* / *Allods 2* (Nival, 1999). O objetivo do usuário é que o jogo seja fiel ao original, verificado contra o original rodando.

O que ainda não conseguimos é **fazer as unidades do nosso jogo se comportarem como no original**: para o mesmo estado inicial e as mesmas ordens do jogador, as unidades (heróis, aliados, monstros, NPCs) devem decidir e agir da mesma forma. "Comportamento" aqui significa, por unidade:
- **Movimento:** rota escolhida, célula de aproximação, velocidade, parada.
- **Alvo e combate:** quem ataca, quando começa e termina o golpe, acerto, dano, resistências, ciclo de ataque.
- **Magia:** qual magia escolhe, quando lança, custo, efeito (área, duração, invocação, teleporte, cura, escudo), autocast.
- **Reação:** guarda e perseguição, fuga (Wimpy, Withdraw, Teleport), revide, alerta, comportamento de grupo.
- **Ciclo de vida:** vida 0 (inconsciente), sangria, morte, corpo, saque, regeneração de vida e mana.

Tentamos resolver por comparação diferencial com o original (várias fases, ver `notes/differential-fuzz.md`), com custo alto em tempo e tokens, e o resultado ainda está longe de "fiel": ver a seção 3. O usuário considera que não achamos até aqui um jeito **bom, prático e econômico** de fazer isso.

## 2. Critério de sucesso (ainda em aberto)

Não há definição formal de "fiel". Os significados que apareceram na discussão, sem escolha feita:
- Igualdade **tick a tick** de estado (posição, vida, mana, ordem, alvo) a partir do mesmo estado e das mesmas ordens.
- Igualdade de **eventos** (ordem de quedas, golpes, trocas de alvo e de tarefa), sem o tempo.
- Equivalência **percebida pelo jogador** (duração de lutas, dano total, caminhos, escolhas), mesmo com diferenças de fase.
- Cobertura de **comportamentos existentes no original** (nada que o original faça pode faltar no nosso).

## 3. Estado atual medido

- **Corpus golden** (`refs/golden/`, 117 episódios, `npm run golden` na pasta `game`): **34,0 % das janelas de ~5 s sem nenhuma divergência (estrito)**; 35,3 % com tolerância de ±1 tick; 36,3 % com ±2; 51,5 % comparando só a ordem dos eventos. Mesmo com ±32 ticks (2 s) só ~46 % ficavam limpas na linha de base.
- **Divergências restantes** (janelas que nem ±32 ticks explica): posição (508: rota e célula de aproximação), vida (260: golpe depois de andar, primeiro golpe 1 tick cedo em ~7 %), alvo (207: Stand ground e guarda do grupo). Por assinatura as mais frequentes: `pos|t1` (patrulha), `pos|t74`/`pos|t103` (esquilos e lobos), `hp|hero`, `target|t103`, `target|hero`.
- **Já iguais ao original** (medido): passo do servidor (16 ticks/s), ordem das etapas dentro do tick, velocidade de caminhada por trecho (terreno + altura), plano de passagem (idêntico nas missões 10 e 20), pathfinder por inundação (135 de 140 ordens do herói idênticas célula a célula), regeneração de mana (1/s), ciclo de golpe e magia pela máquina de ação (16/s), guarda do grupo (parcial), Wimpy com Teleport (mago do Skrakan), vida 0 e −10, Animate Dead, Summon (desgaste), alavancas (regra de acionamento, 122 células medidas), velocidade padrão do jogo (nível 4 = 16,13 ticks/s).
- **Diferenças conhecidas abertas** (lista viva em `docs/GAME_DIFFS.md` e `docs/FILA.md` seção I): dano de Fireball e Blizzard em casas, Summon lançado num ponto, Teleport e posição de nascimento das invocações, grupos com Igles/Dina/mercenários ainda sem episódios, equipar e pegar item sem pacote decifrado.

## 4. Fatos sobre o original que tornam o problema difícil

- Cliente e servidor ficam no **mesmo `allods2.exe`**, comunicando por mensagens; o servidor dá 1 tick por vez no laço `Game_SoloLoop` (0x488aa1), guiado por `timeGetTime` (16 ticks/s no nível de velocidade padrão).
- **Um único gerador `rand()` do CRT**, compartilhado por tudo. O original sorteia ~**300 vezes por segundo** (olhar em volta de unidades ociosas, apoio de conjuradores, golpes, dano, caminhos...). Rotinas sorteiam e descartam o valor; a posição do gerador depende de quantas chamadas ocorreram e em que ordem. O replay por chamador do corpus melhorou só ~1 ponto percentual (a divergência restante é majoritariamente de lógica/tempo, não do valor sorteado).
- **Ordem e fase dentro do tick** importam (IA pensa na fase 6 de 16, bloco de 1×/s na fase 12, depois relógio, ordens do jogador, máquina de ação de cada unidade, objetos). Houve defasagens sistemáticas corrigidas (20/s → 16/s; fim do ciclo de golpe).
- **Estado grande e encadeado:** caminho estático e dinâmico por célula, planos de passagem, grupos (centroide, raio, visão com relevo), timers por unidade (campo `+0x1c4+...`), flags de efeitos (`+0x144`), tarefas e modos, diplomacia por jogador. Pequenas diferenças de estado inicial (um passo de animação sorteado pelo carregador, giro em curso) mudam o resultado.
- **Divergências em cascata:** uma diferença pequena cedo muda tudo depois; as janelas com ressincronização (estado do original importado a cada ~5 s) foram a forma de isolar.
- **Tamanho do código:** 8778 funções decompiladas do `allods2.exe`, 6976 na faixa do jogo, ~6500 ainda sem nome. Apenas 342 foram nomeadas a partir de notas.
- **O que o traço registra:** por tick, para cada unidade, posição, vida, mana, tarefa/modo, alvo, estado; eventos de morte e tarefa. Campos fora disso (animação, postura, estado interno de timers) não são comparados.
- **Execução do original:** Windows 32-bit, uma instância por vez (trava `scratch/refcap.lock`), só pelo harness (modo janela, sem mudar a resolução do monitor), sem alterar a instalação do GOG. O original com relógio virtual roda ~115 ticks/s amostrando todo tick (~7× o tempo real), ~440 amostrando a cada 16, ~15 000 sem amostrar; carregar um estado leva ~2,4 s; cerca de 8 s por episódio de 60 s de jogo.
- **Custo até agora:** ~60 frentes de agentes nesta conversa; estimativa de 15 a 20 milhões de tokens somando os subagentes (não somado com exatidão); a fase de comparação diferencial sozinha foi de ~8 frentes.

## 5. Restrições do projeto

- **Legal:** nada derivado do jogo original (assets, dados extraídos, capturas, traços, código decompilado) pode ir para o repositório público; `refs/`, `data/`, `game/public/assets` e `docs/COMPARE/` são git-ignorados. O repositório público só leva código, ferramentas e notas próprios. O C decompilado fica em `C:\Users\TALES K\Games\allods2-decomp\` (fora do OneDrive e do repositório).
- **Operacional:** não alterar `C:\GOG Games`; trabalhar nas cópias de execução; nunca mudar a resolução do monitor (3440×1440), nada de tela cheia nem TOPMOST no jogo; Python do projeto em `.venv/Scripts/python.exe` (tem `capstone`, `pefile`, `unicorn`).
- **Economia de tokens:** prioridade do usuário (ver `docs/PLAN.md`: usar o C decompilado antes do assembly, `context-mode` para saídas grandes, no máximo 2 agentes em paralelo, relatórios curtos).
- **Ordem do roadmap:** primeiro fechar o jogo solo fiel; compactação de assets e multiplayer vêm depois (ver `docs/PLAN.md`).

## 6. Dados e ferramentas disponíveis

**Original e cópias de execução** (em `C:\Users\TALES K\Games\`): `a2_run` (execução normal), `a2_diff` (relógio virtual por tick, ordens injetadas pelo pacote do clique, semente aplicada, `RandLog` de cada `rand()` com o chamador), `a2_audio` (ganchos que registram cada pedido de som), `a2_lab` (rand do cliente remendado), `a2_editor` (ROM2 Map Editor). Instalação intocada: `C:\GOG Games\Rage of Mages II`. Arquivos do jogo extraídos: `allods2-extracted` (somente leitura).

**Engenharia reversa:** C decompilado (`allods2-decomp/`: `index.tsv` endereço→nome→arquivo, `callgraph.tsv` chamadas diretas, `strings.tsv` 3121 strings; também `scenario_dll/` e `map_editor/`); projeto Ghidra 12.1.4 (`ghidra_proj/`, JDK 21 em `C:\Users\TALES K\Tools\`); `tools/re/known_functions.json` (342 funções nomeadas), `tools/re/unicorn_call.py` (chama uma função do exe por endereço com memória preparada), `tools/re/ghidra/*`; `notes/re-tools.md` explica o uso. Depurador mínimo por ctypes: `tools/refcap/original/crashdbg.py`; sonda de sorteios `rngprobe.py`/`RandLog`.

**Medições e corpus** (`refs/`, git-ignorado):
- `refs/golden/` (98 MB): 117 episódios, cada um com `ep.json` (semente, roteiro), `base.json.gz` (estado inicial exportado da memória), `orig.jsonl.gz` (traço do original por tick), `states.jsonl.gz` (estados de ressincronização por janela, com o estado do rand), `rand.json.gz` (sorteios por chamador); `manifest.json` (hash, origem), `sites.json` (classificação de chamadores do `rand()` por ablação), `last_run.json`, `history.json`. Estados cobertos: missão 10 (guerreiro, mago), missão 20, episódios de combate de grupo e magia. Detalhes em `notes/golden-corpus.md`.
- `refs/trace/` (1,4 GB): traços crus do original e do nosso, baterias `pair`, `pair2`..`pair5`, episódios minimizados, medições de ciclo de conjuração, de lobos, da missão 110 (`m110_idle*.jsonl`), da missão 103 e das alavancas.
- `refs/original/` (285 MB): capturas de tela do original e a biblioteca de saves (`refs/original/saves/`).

**Executores e comparadores:** `tools/refcap/diff/original_episode.py` (roda episódios no original: carrega o save pelo F3, semente, ordens de andar/atacar/guardar/parar/magia, traço), `export_state.py` (lê da memória do original unidades, ficha, livro, IA, guarda, Wimpy, efeitos, diplomacia, velocidade, planos de passagem, caminhos em curso, grupos, visão, estruturas), `gen_script.py` (gera roteiros de ações legais), `run_pair.py` (compara original e nosso por janelas com ressincronização; `--minimize` reduz o roteiro), `golden_run.mjs`/`golden_worker.mts`/`golden_compare.mts` (`npm run golden`: todo o corpus só no nosso motor em ~2 s com 8 processos), `rand_ablate.py`, `rand_sites.py`, `group_episodes.py`, `levers_*.py`. Fuzzer do **nosso** jogo (`tools/fuzz/`, tempo virtual, regras de sanidade). `game/src/sim/test/import_state.ts` e `diff_window.ts` montam o nosso World a partir do estado exportado do original.

**Nosso motor** (`game/src/sim/`, ~4,8 mil linhas fora dos testes): `world.ts`, `ai.ts`, `behaviors.ts`, `path.ts`, `grid.ts`, `stats.ts`, `spells.ts`, `spellattack.ts`, `areas.ts`, `necro.ts`, `vision_tables.ts`, `rng.ts` (com modo de replay por chamador, só em teste), `trace.ts` (mesmo formato de traço do original), `snapshot.ts` (salvar e restaurar o estado completo, versão 2). Testes: ~2100 verificações em `test:sim`, pilotos das 46 missões, `test:campaign` (inclui o jogo ponta a ponta nos 4 heróis).

**Dados do jogo no nosso formato** (`game/public/data/`, gerados, git-ignorados): modelos de unidade (463), estatísticas, magias, itens, classes, scripts das missões, mapas.

**Conhecimento acumulado** (`notes/`): `ai-behaviors.md`, `ai-original.md`, `combat-formulas.md`, `magic-original.md`, `differential-fuzz.md` (fases 0 a 7 com tudo o que foi achado), `golden-corpus.md`, `telemetry.md`, `alm-format.md`, `data-bin-format.md`, `reg-format.md`, `shop-stock.md`, `group-levers.md`, `altitude.md`, `hotkeys-original.md`, `audio-triggers.md`, `cheats.md`, `dead-code.md`, `re-tools.md`, entre outras. Diferenças e pendências: `docs/GAME_DIFFS.md` (96 linhas), `docs/BUGS.md` (seção "Diverge do original"), `docs/FILA.md`.

## 7. Perguntas deixadas em aberto

- Qual critério de "fiel" (seção 2) deve valer, e com que tolerância.
- Que parte do comportamento depende de estado que o traço atual não registra.
- Quanto do comportamento restante depende de lógica ainda não mapeada e quanto de estado inicial ou de fase.
- Como saber, para um comportamento não coberto por nenhum episódio, se ele existe no original e não no nosso.
