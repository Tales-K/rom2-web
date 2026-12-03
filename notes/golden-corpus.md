# Corpus dourado: traços do jogo original guardados para comparar sem rodar o original

Ideia: o jogo original só roda um episódio por vez e leva ~8 s por episódio de 60 s (mais abrir o jogo e carregar o save). Os traços
medidos nele são determinísticos (notes/differential-fuzz.md, fase 0); então guardamos uma vez e, a cada mudança na lógica do nosso
jogo, rodamos SÓ o nosso motor (headless) contra os traços guardados. Tudo em `refs/golden/` (git-ignorado como todo `refs/`: são dados
medidos do jogo original, não vão para o repositório público). Ferramentas em `tools/refcap/diff/`.

## O que é guardado (`refs/golden/`)
| arquivo | conteúdo |
|---|---|
| `manifest.json` | formato (`format: 1`), colunas do traço, janela (80 tiques) e amostragem (4), lista de episódios com `id`, `state`, `mission`, `seed`, `ticks`, `tags`, `files` (sha256 e bytes de cada arquivo), `origin` (save da biblioteca com sha256 do `.sav` e descrição/data do `index.json`, harness, descrição da execução, pasta de origem, data da gravação e da ingestão), `discarded` (episódios pulados e o motivo) e `ingest_log` |
| `episodes/<id>/ep.json` | id, estado, semente (u32 escrita em `_tiddata+0x14`), roteiro (`script`: `{t, do, unit, x, y, target, spell}`), ticks, herói, relógio `t16_0`, paradas por fala (`stalls`), `applied` (ok de cada ordem no original) |
| `episodes/<id>/base.json.gz` | estado inicial exportado do original (`export_state.py`: unidades, fichas, livro, IA, guarda, diplomacia, tabela F do terreno, altura, planos de passagem) |
| `episodes/<id>/orig.jsonl.gz` | traço do ORIGINAL compactado: 1ª linha `{v, cols}`, depois `{s: tique, u: [[id, type, state, hp, mana, fx, fy, target, mode, task], ...]}` a cada 4 tiques de 16/s. Só os campos que o comparador lê |
| `episodes/<id>/states.jsonl.gz` | estado completo do original a cada 16 tiques = pontos de RESSINCRONIZAÇÃO (cada janela do nosso lado parte de um deles, incluindo o estado do `rand()`: é a semente espelhada) |
| `episodes/<id>/rand.json.gz` | sorteios do original por chamador (fase 6; seção abaixo) |
| `sites.json` | chamadores do rand() gravados (função, nº de sorteios, argumentos) + classificação por ablação |
| `last_run.json`, `history.json`, `runs/<data>.json` | última execução (referência), assinaturas já resolvidas, JSON completo de cada execução |

gzip determinístico (mtime 0): o mesmo conteúdo dá o mesmo hash. `golden_ingest.py --verify` e o próprio `golden` conferem os hashes
(o executor recusa rodar com corpus alterado). Tamanho final: **11,9 MB** para 89 episódios (`states` 9,9; `base` 1,0; `orig` 0,8;
`ep` 0,2), contra 537 MB dos `.jsonl` crus em `refs/trace/diff/` (que podem ser apagados depois de `--verify`, exceto o que ainda for
usado por `run_pair.py --reuse`).

Corpus atual (migrado das baterias existentes): 30 × `m10_start`, 28 × `m10_mage`, 30 × `m20_start`, 960 tiques (60 s) cada,
sementes 1–30, 101–130, 201–230. Dedupe por (estado, semente, ticks, roteiro). Descartados: 2 execuções truncadas (laço preso, tiques 840 e
872 de `pair3`: `e01_m10_mage_s202`, `e28_m10_mage_s229`); nenhuma com `PROBE_ERROR` nem ordem não aplicada. Os arquivos antigos de
`refs/trace/diff/` fora de `pair*` (m10_snake, p0_*) são traços de execução inteira sem estados de ressincronização: não servem a este corpus.
Além dos 88 das baterias, o episódio `min_e00_m10_start_s1` (3 ações, minimizado por ddmin) é a reprodução mínima de `target|t74|o:none/n:hero`.

## Rodar (só o nosso motor)
```
cd game
npm run golden                         # todos os episódios; resumo + diferença contra refs/golden/last_run.json (atualiza a referência)
npm run golden -- --ci                 # exit 1 se uma assinatura resolvida voltar ou se % de janelas limpas cair > 1 ponto (não grava)
npm run golden -- --episode m10_start_s1 --show   # um episódio (id exato; senão por substring) com o original × nosso lado a lado
npm run golden -- --show "pos|t74|o:anda/n:anda"  # 1º exemplo de uma assinatura da execução inteira
npm run golden -- --rebaseline         # grava esta execução como referência definitiva (tira o rótulo "provisório")
```
Opções: `--jobs N` (processos tsx, padrão min(CPUs−2, 8)), `--no-save`, `--gold <pasta>`. Cada processo carrega o mundo uma vez por estado e
reaproveita (`resetWorld` por janela), como `diff_window.ts`. Se o tsx falhar (edição em andamento no motor), refaz só o que faltou até 5 vezes,
esperando 60 s (`GOLDEN_RETRY_WAIT_MS` muda a espera).

**Tempo medido (20 CPUs)**: 89 episódios, 1643 janelas em **2,1–2,4 s** de parede com 8 processos (13 s de CPU; 6 s com 1 processo), contra
~12 min só de original (8 s por episódio, sem contar abrir o jogo): ~300× mais rápido. Duas execuções seguidas dão resultados idênticos
(hash do `results`), também com `--jobs 1` e `--jobs 3`.

## Como o comparador funciona (igual a `run_pair.py`)
Janelas de 80 tiques (5 s). Cada janela volta ao mundo do tique 0, copia o estado do original no início (`import_state.applyState`, inclui o
`rand()`), aplica as ordens do roteiro nos mesmos instantes e roda no nosso motor (`diff_window.runWindows`). Compara aos 0,25 s: vivo, alvo,
tarefa (herói), vida e mana (diferença ≥ 3 persistente em 2 amostras), posição (> 0,75 célula). A 1ª divergência vira a assinatura
`campo|unidade|detalhe` (`o:` original, `n:` nosso); a janela recomeça do 1º estado exportado ≥ k + 16 (até 3 passadas), cortando a cascata.
`tools/refcap/diff/golden_compare.mts` é a porta literal de `compare_window` (conferida: 48 janelas idênticas ao Python).

## Como interpretar o resumo
```
GOLDEN: 89 episodios, 1643 janelas, 466 limpas (28.36%), 59 assinaturas
tempo: ... vs original ~12 min ...
codigo do motor <hash> [igual / CODIGO MUDOU desde a ultima execucao]
referencia (last_run.json): PROVISORIA ...        # enquanto não houver --rebaseline
vs anterior: limpas A% -> B% | janelas piores / melhores / assinaturas iguais
REAPARECEU / REGRESSOES / MELHORIAS ...
assinaturas mais frequentes:  118 x target|t103|o:none/n:hero  (27 ep, mag 1.4)
```
- **limpa** = janela sem divergência na tolerância. É o número a subir; cai quando algo quebra.
- **janelas piores/melhores**: janelas da 1ª passada que passaram de limpa a divergente (ou o contrário) em relação à referência. Mudar a
  lógica e ver "piores > 0" aponta regressão mesmo que o total de assinaturas não mude.
- **REGRESSÕES** = assinatura nova, com mais ocorrências, ou magnitude média (`mag`: distância em células para `pos`, pontos para `hp/mana`)
  > 25% maior. **MELHORIAS** = menos ocorrências ou resolvida (0). **REAPARECEU** = estava resolvida em `history.json` e voltou (falha no `--ci`).
- `codigo do motor` = hash de `game/src/sim/**`, `game/src/script/**`, `mission/setup.ts` e dos dados de missão lidos de `game/public`. Se o código
  muda durante a execução o resumo avisa (resultado não confiável). A prova de determinismo vale com hash igual e execuções seguidas.
- Detalhe de uma divergência: `--show`. Mostra original × nosso da unidade (posição, vida, mana, tarefa/modo, alvo, estado) de −12 a +16 tiques
  em torno do primeiro tique divergente. JSON completo da execução: `refs/golden/runs/<data>.json`.
- **Referência provisória**: o 1º `last_run.json` foi gravado com a frente DIFF-FUZZ (fase 4) ainda mexendo em `ai.ts`/`world.ts`/`import_state.ts`; está
  marcado `provisório, DIFF-FUZZ fase 4 em andamento`. Depois que ela fechar, rode `npm run golden -- --rebaseline`.

## Linha `rand():` do resumo (fase 5)
`rand(): 1o segundo de N janelas com a mesma contagem de sorteios K` = em quantas janelas o nosso motor gasta, do estado k ao k + 16, o
mesmo número de `rand()` que o original (passos do LCG entre os `rng` dos dois estados exportados). Sobe com a fidelidade do consumo
(olhar em volta 0x56e5bc, grupos dormindo, ordem do servidor — notes/differential-fuzz.md fase 5). O worker também deduz do traço
dois campos que o export antigo não tinha (`inferUnreach`: `+0x1c4+0x16` da guarda 0x12; `inferLookWait`: giro do olhar em curso);
os episódios novos (export da fase 5) trazem `want`, `look_hit`, `unreach_sec_raw`, `hit_clock16`, `flee_cell` direto.

## Sorteios por chamador e replay (fase 6)
- `episodes/<id>/rand.json.gz`: TODA chamada do rand() do servidor no episódio (113/113), gravada por `golden_rerecord.py` (caverna em
  0x5832af, sem breakpoint; traço conferido idêntico ao guardado ou regravado inteiro com `--accept-new`). Colunas `tick/site/a/b/val`,
  `sites: [{ret, kind}]` (chamador efetivo acima dos wrappers). `base/states` foram trocados pelo export atual (`--upgrade`: grupos, listas do
  andar, want/look_hit, máquina de ação `act_phase/act_cnt`); os antigos ficam em `*.v1.gz` fora do manifest (manifest: `rand`, `export`, `rerecorded`).
- `npm run golden` roda cada episódio DUAS vezes: com replay (cada ponto de uso do nosso motor com site lê a fila (tique, site) gravada:
  `sim/rng.ts RngReplay`) e sem. O % principal (`limpas`, assinaturas) é o COM replay; a linha `replay dos sorteios` mostra os dois e a
  tabela por site: gravados/consumidos/faltou/argumento diferente, função do C decompilado e a classe de `refs/golden/sites.json`
  (ablação no original: `rand_ablate.py`). `runs/<data>.json: replay.sites[].off` = histograma de atraso (tiques) dos sorteios que faltaram.
- Tabela dos sites gravados: `tools/refcap/diff/rand_sites.py` (`--json` grava). Novo episódio com sorteios: `golden_rerecord.py --only <id>`
  depois do `golden_ingest.py` (ou `run_orig(..., rec=RandLog)` no `run_pair.py`).

## Acrescentar um episódio
1. Original (uma instância por vez; usa o harness): `.venv\Scripts\python.exe tools/refcap/diff/run_pair.py --battery 30 --seed0 301 --dir refs/trace/diff/pair4`
   (ou `--script roteiro.json --state m10_start --seed 7 --name nome --dir ...`; `--states` escolhe saves da biblioteca; `gen_script.py` gera roteiros).
   Isso também compara com o nosso, mas só interessa o traço.
2. Ingestão (não roda o original): `.venv\Scripts\python.exe tools/refcap/diff/golden_ingest.py --dir refs/trace/diff/pair4 --run "bateria 4: descrição" [--tags melee,fuga]`.
   Uma execução isolada: `--prefix refs/trace/diff/pair4/nome --id nome_curto`. `--migrate` repete a migração das baterias 1–3 (idempotente por hash do conteúdo).
   Pula (e registra em `discarded`/`ingest_log`): truncado, ordem não aplicada, `PROBE_ERROR`, arquivo ausente/ilegível/cortado, traço que não chega ao
   fim, arquivo modificado há < 60 s (execução em andamento) e duplicata.
3. `npm run golden`: o episódio novo entra na contagem; rode com `--rebaseline` se quiser que ele passe a ser a referência.
Para uma regressão específica, minimize (`run_pair.py --minimize`) e ingira o teste mínimo com `--tags regress`.

## Limitação (importante)
O corpus só cobre estados, ações e mapas já medidos: hoje o herói guerreiro e a maga na missão 10 e o guerreiro na missão 20, com andar, atacar,
parar e duas magias defensivas (24 e 27), contra esquilos, cobras, lobos, camponeses. Uma mudança na lógica de um sistema que nenhum episódio
exercita NÃO aparece (limpo não significa certo). Também só vê o que o comparador lê (id, vivo, alvo, tarefa do herói, vida, mana, posição): efeitos,
inventário, drops, XP e sons não são comparados. A amostragem é de 0,25 s e a tolerância de posição de 0,75 célula. Por isso a cobertura cresce por
SISTEMA: combate corpo a corpo, magias de área, fuga (Wimpy/Withdraw), guarda de grupo, caminho (obstáculos/pontes), cura, invocação, regeneração, drop.
O plano de episódios que faltam está em `docs/FILA.md`, seção I. Não rode o original sem coordenar: ele usa a única instância do harness.

## Métrica tolerante (fase 7)
Linha `limpas estrito X% | +-1 tique Y% | +-2 tiques Z% | so ordem dos eventos W%` (e `sobra no +-1`): o nosso lado grava quadro em todo
tique (`runWindows({every: true})`); `compareWindowTol` aceita a diferença se algum quadro nosso a ±k tiques de 16/s do quadro do
original bate (por campo|unidade; tolerante ⊆ estrito); `compareOrder` compara só a sequência de eventos (queda, golpe ≥ 3 PV, troca
de alvo, tarefa do herói). `last_run.json` guarda `tolerant {t1, t2, order, sigsT1}`; o resumo mostra os da referência entre parênteses.
`GOLDEN_TOLS=4,8,16,32 npm run golden -- --no-save` grava `tol.x` por janela (diagnóstico). `replay.sites[].first` = atraso do 1º
sorteio de cada site por janela (0 = no tique certo), sem a cascata dos seguintes.
