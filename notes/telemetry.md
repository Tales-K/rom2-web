# Telemetria do original × nosso motor (frente LAB)

Ferramentas em `tools/refcap/trace/` (Python do venv; todas travam `scratch/refcap.lock`, esperam 20 s × 90 e fecham o jogo no fim):

| arquivo | o que faz |
|---|---|
| `orig_mem.py` | leitor do SERVIDOR: unidades por vtable (0x5d0eb0 monstro, 0x5d0f40 humano, 0x5d0fb8 herói/humano com ficha), tique, relógio 16/s, `_tiddata` e semente do `rand()` por thread, `set_seed` |
| `orig_trace.py` | traço JSONL a N Hz de um estado salvo; `--seed` (com `--pause-seed`), `--orders` (tarefa escrita no servidor), `--rng-log` |
| `probe_move.py` | anda com o herói por clique e grava o traço (prova do leitor; `--pause` grava a semente com o jogo pausado) |
| `dist_melee.py` | etapa D: golpes do herói num alvo com a vida reposta; distribuição do dano |
| `probe_hp.py` | etapa D: escreve vidas (regeneração, 0, < 0, ≤ −10) e grava o traço |
| `probe_drop.py` | etapa B: mata unidades pela memória e lê a ocupação/sacos em volta |
| `make_lab_runtime.py` | cria `C:\Users\TALES K\Games\a2_lab` (cópia de a2_run; GOG intocado) com o exe remendado (rand do cliente) e, opcional, um .alm trocado em scenario.res; usar com `A2_RUN_DIR` (launch.py) |
| `../diff/original_episode.py` | episódios DETERMINÍSTICOS do original (cópia `a2_diff`, relógio virtual, ordens pelo pacote do cliente, F3 sem reiniciar): notes/differential-fuzz.md — resolve a pendência do item 3 abaixo |
| `compare.py` | comparador: base de tempo em segundos, pares de unidades por id ou por (tipo, jogador, posição), primeira divergência e estatística por campo |

Nosso lado: `game/src/sim/trace.ts` (`traceFrame`, mesmo formato) e `game/src/sim/test/trace_run.ts` (`--mission --secs --seed --orders`,
o mesmo arquivo de ordens do original com o bloco `ours`); `game/src/sim/test/dist_run.ts` (mesmo caso de dist_melee no nosso motor).

## Formato (uma linha por amostra)
`{src, tick, sec, t16?, t16rel?, wall_ms?, seeds?, rng?, orders?, units:[{id, kind, type, player, x, y, fx, fy, hp, hpmax, mana, manamax,
task, mode, target, state}]}` — no original `task` = +0x50 (1 andar, 3 atacar, 11 guarda, 12 parado, 0 nada, 16 morto), `mode` =
+0x1c4+8, `state` = +0x54 (0x10 morto), `target` = id do alvo (+0x1c4+0xc); no nosso `task` = tipo da ordem, `mode` = IA, `state` =
animação. `x,y` = célula do objeto de mapa (+0x10: x, y; fino = x + subx/256).

## Relógios e unidades
- `[[0x6044c4]+4]` = relógio de 16/s (durações, movimento); `[[0x6044c4]+0]` = contador de 1/s (regeneração, sangria, corpos; medido
  3 → 104 em 100,7 s). Movimento do herói: 7 células em ~6,4 s.
- Ids do servidor estáveis entre carregamentos do mesmo save (m10_start: herói 1, Skrakan 24608, cobra 24597...).

## Semente do aleatório (etapa 0)
1. Gerador: `rand()` do CRT MSVC multithread (0x583290): `seed = seed × 214013 + 2531011`, `(seed >> 16) & 0x7fff`; estado por thread
   em `_tiddata + 0x14`, `_tiddata = TlsGetValue([0x600a20])` (0x58a930). `srand`: 0x51f9f8 (`timeGetTime()`, chamado por 0x4e957b e
   0x4eb715 na criação do jogo/missão), 0x57af80 (`time(0)`, objeto aleatório da IA 0x56811b, que usa o MESMO rand()), 0x45ade7
   (`timeGetTime()`, cliente). Não há re-semeadura periódica durante a partida.
2. **Só UMA thread tem `_tiddata`** (telemetria): servidor e cliente consomem a mesma sequência. Chamadas diretas do cliente:
   36 `call 0x583290` em 0x41xxxx..0x4cxxxx (desenho, som, interface) e 8 `call 0x51fa25` (rand(n)) em 0x41..0x49.
3. Reprodutibilidade (mesmo save, mesma semente, mesmas ordens): sem remendo, `refs/trace/m10_fight_seed7_A/B` divergem em 0,56 s
   (posição: o clique cai em tique diferente) e a vida diverge na luta (consumo do cliente). Com a cópia `a2_lab` (cliente recebe
   constante; servidor intacto) e semente escrita com o jogo pausado (`lab_fight_seed7_A/B`): a caminhada fica IDÊNTICA; a 1ª
   divergência passa para 9,8 s (início da luta) e o consumo de números por tique do servidor realinha (~21 por tique; contagens
   iguais em vários instantes), mas o total difere em 3 — sobra a ORDEM por clique entrar ±1 tique. Escrever a tarefa direto
   (+0x50 = 1/3 e +0x1c4+0xa/+0xc, `orig_trace --orders`) muda os campos mas a unidade não anda (falta o caminho/estado que a rotina
   de comando monta): a injeção na fila do servidor (mensagem de ordem) não foi decifrada [pendência].
4. Nosso motor: `sim/rng.ts` agora É a LCG do CRT (`raw`, `exe(n)` = `(rand() × (n+1)) >> 15`, `int(a,b)` = a + rand(b−a)); sementes
   fixas por missão em mission/setup.ts. A ordem/quantidade dos sorteios só é igual à do exe nas rotinas lidas (fórmulas §1–§6 de
   notes/combat-formulas.md); o comparador mostra onde diverge.

## Como repetir
```
python tools/refcap/trace/orig_trace.py --state m10_start --secs 20 --hz 16 --rng-log --out refs/trace/x.jsonl
cd game && npx tsx src/sim/test/trace_run.ts --mission 10 --secs 20 --out ../refs/trace/x_ours.jsonl
python tools/refcap/trace/compare.py refs/trace/x.jsonl refs/trace/x_ours.jsonl          # original × nosso (pares por posição)
python tools/refcap/trace/make_lab_runtime.py && set A2_RUN_DIR=C:\Users\TALES K\Games\a2_lab
python tools/refcap/trace/probe_move.py --pause --seed 7 --target 25,42 --secs 30 --out refs/trace/lab_A.jsonl   (e _B; compare --by id)
```
