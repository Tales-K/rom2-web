# Fuzzer de interação (tools/fuzz)

Um "macaco" com semente que joga o rework web (Vite em `127.0.0.1:5173`) pelo navegador e confere regras de sanidade. **Script puro, sem LLM
ao rodar.** Foi desenhado para achar sozinho bugs de interação como (a) o herói mago que para de atacar depois de usar Heal e (b) o ponteiro
do mouse escondido sob o menu Esc/janela de opções.

## Como funciona

- **Navegador:** Chrome/Edge já instalados + `puppeteer-core` (o mesmo de `tools/refcap/ours/node_modules`; nada é baixado, ver
  `docs/DOWNLOADS.md`). Entrada **real**: mouse (mover, clicar, arrastar) e teclado (`page.mouse`/`page.keyboard`), nunca chamadas diretas ao jogo,
  exceto a ação `poke` (ver abaixo).
- **Determinístico:** tempo virtual (33,3 ms por quadro, `performance.now` congelado, ticker do Pixi avançado à mão, `Math.random` semeado; a
  simulação já usa passo fixo e RNG com semente). Mesma semente + mesmo código = mesma execução; o replay reexecuta as ações gravadas.
  Só o último quadro de cada passo é desenhado (o desenho por software domina o tempo); a lógica roda em todos.
- **Gancho de leitura no jogo:** `window.__qa` (`game/src/ui/qa.ts`, só `import.meta.env.DEV`; `MissionScene.qaState()`): cena, janelas abertas
  (profundidade da pilha modal), unidades (ordem, alvo, vida, mana, magia escolhida), inimigos próximos, cursor (posição, visibilidade, índice na
  raiz, objetos acima dele), inventário/chão, nº de objetos Pixi. Único gancho que escreve: `__qa.poke` (vida/mana do herói e teletransporte
  perto de um inimigo, para chegar ao combate sem andar a missão toda); aparece no log como ação `poke`.
- **Ações** (todas gravadas em `actions.jsonl`): `click`/`move`/`drag` (no herói, num inimigo, aliado, chão, objeto de interface escolhido por
  `__qa.targets()` que faz hit-test no Pixi, célula do livro, mochila, boneca), `key` (teclas do README + extras, com modificadores), `hold`
  (rolar a câmera), `cheat` (console `Enter` + `#create`, `#modify self +spells`, `#summon`, `##Coward`...), `poke`, `wait`, e sondas
  (`probe_esc`, `probe_key`, `saveload`). Há macros: escolher magia e lançá-la em alvos variados, **CTRL+A na célula do livro e mandar
  atacar** (o fluxo do bug do Heal), jogo com a mochila (arrastar/soltar/equipar), engajar inimigos.
- **Cenas:** `--scene mission|town|shop|inn|globalmap|menu|chargen|briefing` (por `game.go`, os mesmos atalhos de `flow.ts`/`#cena=`); fora da
  missão o macaco passeia pelas cenas (portão da cidade etc.) e só reentra se cair em vídeo/créditos.
- Se o jogo sai da cena alvo (Exit to Main Menu, fim da missão, herói morto), o fuzzer recomeça do zero (`enter` fresco, outro perfil de navegador).
  Se o Vite recarregar a página (alguém salvou `game/src`), idem.

## Uso

```
node tools/fuzz/fuzz.mjs --mission 10 --hero mage --duration 300 --seed 7        # ou: cd game && npm run fuzz -- --mission 10 ...
node tools/fuzz/fuzz.mjs --scene shop --hero warrior --duration 120
node tools/fuzz/batch.mjs --duration 300 --matrix 10:mage,10:warrior,20:mageress,50:warrioress   # várias execuções em sequência
node tools/fuzz/report.mjs                                                        # agrupa tudo e escreve docs/BUGS.md  (npm run fuzz:report)
node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/<run> --until 120               # reexecuta as 120 primeiras ações
node tools/fuzz/fuzz.mjs --minimize tools/fuzz/runs/<run> --sig 'HERO_ATTACK_DROPPED|sel=24'   # reduz a sequência (ddmin)
node tools/fuzz/fuzz.mjs --script tools/fuzz/scripts/choose-heal-then-attack.json --hero mage   # roteiro fixo
node tools/fuzz/fuzz.mjs --mutant cursor-under-window --stop-on CURSOR_COVERED    # valida o fuzzer com um mutante
```

Opções: `--hero warrior|warrioress|mage|mageress` (ou guerreiro|guerreira|mago|maga), `--duration` (s reais), `--seed`, `--max-actions`,
`--no-macros`, `--realtime` (relógio real, deixa o navegador desenhar todos os quadros), `--headful`, `--browser <exe>`, `--stop-on REGRA|ASSINATURA`,
`--quiet`, `--verbose`, `--chunk N` (quadros entre amostras, padrão 15 ≈ 0,5 s).

Cada execução grava em `tools/fuzz/runs/<data>-<semente>/` (pasta no `.gitignore`): `meta.json`, `actions.jsonl` (cada ação concreta + estado resumido),
`findings.jsonl` (achados únicos com detalhe), `summary.json`, `shots/` (capturas JPEG em 512x384 **só** dos achados). O processo termina com código 1 se houve achados.

## Regras (`lib/rules.mjs`, sondas em `lib/actions.mjs`)

| Regra | O que acusa |
|---|---|
| `HERO_ATTACK_DROPPED` | cliquei num inimigo com a unidade ativa e a ordem de ataque virou `none` com o alvo vivo no alcance (bug do Heal). **Ignora** Heal escolhida + ninguém ferido: é o comportamento fiel do original (o mago fica parado, exe 0x56b059) |
| `HERO_IDLE_WITH_ENEMY` | herói parado (`none`/idle) por > 3 s com inimigo vivo e visível no alcance (também ignora Heal escolhida + ninguém ferido) |
| `CURSOR_COVERED` | existe objeto visível sobre o ponteiro acima do sprite do cursor da missão (z-order; bug do menu Esc) |
| `CURSOR_INVISIBLE` | cursor da missão invisível/sem textura/duplicado, ou `style.cursor = none` nas cenas de cidade |
| `UNCAUGHT_EXCEPTION`, `CONSOLE_ERROR`, `CONSOLE_WARNING`, `NETWORK_FAILURE` | erros, avisos, exceções e HTTP >= 400 (ruído do ambiente filtrado em `CONSOLE_NOISE`) |
| `NAN_STATE` | NaN/Infinity em posição, vida, mana, ouro ou câmera |
| `NEGATIVE_VALUES` | vida < −10 (ou < 0 viva), mana < 0, vida/mana acima do máximo, ouro negativo, pilha inválida |
| `OUT_OF_MAP` | unidade ativa fora da grade do mapa |
| `UNIT_STUCK` | unidade própria com ordem de mover parada na mesma célula por > 20 s |
| `ITEM_MIRROR` | `Unit.items` (sim) ≠ mochila+equipamento |
| `ITEM_CONSERVATION` | sonda: arrastar/soltar/clicar na mochila muda o multiconjunto mochila+equipamento+chão (item duplicado/perdido) ou o ouro |
| `SAVE_LOAD_DIFF` | sonda: salvar num slot e carregar muda o resumo do estado (herói, unidades, mochila, chão, objetivos, névoa) |
| `ESC_NOT_CLOSING` | sonda: Esc com janela modal aberta não diminui a pilha |
| `KEY_NO_EFFECT` | sonda: tecla do README (`README_PROBES`) sem o efeito observável esperado a partir de um estado limpo. A lista é a REAL: ficam de fora as teclas só de multiplayer (W, Ctrl+K, Ctrl+T: `MP_ONLY_KEYS` em `lib/rules.mjs`; no original também não fazem nada em solo) e Alt+F4; Ctrl+F4..F12 e F4..F12 usam sondas `custom` (abrem o livro e põem o ponteiro numa célula) |
| `FREEZE` | passo de quadros em tempo real muito lento (2 passos seguidos > 2 s ou 1 > 16 s) ou página sem resposta (timeout de 30 s do protocolo) |
| `NODE_LEAK` | nº de objetos Pixi sobe sem queda por 14 amostras (≥ +1500 e ≥ ×1,35) |
| `SCENE_STUCK` | troca de cena que dura > 30 s |

Assinatura de deduplicação = `REGRA|chave` (a chave é estável: magia escolhida, tecla, cena, mensagem normalizada).

### Como acrescentar uma regra

1. **Estado novo:** se a regra precisa de um dado que `window.__qa.state()` não traz, acrescente-o (somente leitura) em `MissionScene.qaState()` ou em `game/src/ui/qa.ts`.
2. **Regra por amostra:** em `lib/rules.mjs`, acrescente em `RULES` um objeto `{ id, severity, title, check(s, ctx) }`. `s` é a amostra (`s.mission`, `s.scene`, `s.modalDepth`...);
   devolva `null` ou `{ key, detail }`. Memória entre amostras: `ctx.mem("ID")` (limpa ao trocar de cena/instância). Registre o título em `RULE_TITLES` se precisar de um id novo fora de `RULES`.
3. **Regra por ação (sonda):** em `lib/actions.mjs` escreva `async function probeX(F, a)` que usa `F.session` (entrada), `F.observe(quadros)`, `F.last` (amostra) e chama
   `F.finding("REGRA", "chave", "detalhe")`; ligue-a em `runAction` (`fuzz.mjs`) e ao planejador. Para teclas do README, basta uma linha em `README_PROBES`.
4. **Valide:** crie um mutante em `lib/mutants.mjs` (ou um roteiro em `scripts/`) que provoque o defeito e rode `--mutant ... --stop-on SUA_REGRA`.

## Mutantes e roteiros de validação

`lib/mutants.mjs` injeta defeitos **só na página** (nunca no código-fonte; o servidor é compartilhado com outras frentes): `cursor-under-window` (desfaz o
"cursor sempre no topo" de `updateCursor`) e `heal-stop` (Heal escolhida + alguém ferido => ordem de ataque vira `none`). `scripts/*.json` são roteiros
fixos (passos abstratos: `at: hero|enemy|ally|ground|ui|bar|doll|spellcell|screen`).

## O que ainda não cobre

- Cenas com vídeo (intro, créditos, cutscenes) e áudio (a saída de áudio fica muda; só `game.audio.sfxLog` poderia ser conferido).
- Rede/multiplayer, mapa-múndi com viagem automática, criação de personagem (só entra e aceita), diálogos de taverna ponta a ponta, compra/venda com conferência de preço
  (nas lojas só valem as regras genéricas: console, NaN, ouro negativo, cursor, vazamento).
- Seleção múltipla com vários aliados, Alt/Ctrl/Shift+clique e o "pegar tudo" (P) com vários sacos têm só cobertura aleatória (as teclas de grupo, E, P com um saco ao alcance e F4..F12 têm sonda).
- Regras de balanço/IA (dano, XP, comportamento dos monstros); só sanidade de valores.
- Pixel: não compara imagens (o z-order do cursor é checado pela estrutura da cena, não pelos pixels).
- Máquina compartilhada: o `FREEZE` depende do tempo real e pode dar falso positivo sob carga; o resto é determinístico.

## Validação do fuzzer (19/10/2026)

Tempo de relógio real desde o início da execução (inclui ~2 s de abertura do navegador; máquina compartilhada, 1 execução por vez salvo indicação):

| Defeito | Como | Semente (ação) → tempo |
|---|---|---|
| (a) Heal escolhida + vida cheia => herói para de atacar (bug **real**, ainda presente em `sim/spellattack.ts`/`world.ts` quando validado; BUG-MAGO está corrigindo) | macaco aleatório, missão 10, mago | 13 (ação 32) → **4,6 s**; 11 (ação 84 `HERO_IDLE_WITH_ENEMY`, 185 `HERO_ATTACK_DROPPED`) → **13,1 s / 29,9 s**; 12 (ação 182/185) → **30,1 s / 30,5 s**. Em 3 execuções paralelas (CPU disputada): 73 s, 97 s e 196 s |
| (a) mutante `heal-stop` (efeito do bug injetado na página) | missão 10, mago | 31 (ação 112) → 17,1 s |
| (b) cursor sob a janela (mutante `cursor-under-window`, equivale ao bug do menu Esc/opções; o código atual já mantém o cursor no topo e **não** dispara) | macaco aleatório, missão 10, mago | 21 (ação 14) → **2,6 s**; 22 (ação 10) → **2,8 s**; 23 (ação 57) → 9,1 s |
| roteiros fixos | `scripts/choose-heal-then-attack.json`, `scripts/esc-menu-cursor.json` | 2 s cada |

Observação importante sobre (a): `selectSpell` (clique no livro ou F4..F12) não marca mais a magia de ataque; só **CTRL+A com o ponteiro na célula do livro** marca. O macaco
`macroChoose` reproduz esse fluxo (c → mover até a célula → CTRL+A → atacar). Esse caso (Heal marcada e ninguém ferido: `spellAttack` devolve `"stop"`, a ordem vira `none` e o mago fica parado) é o comportamento FIEL do original
(exe 0x56b059), não bug: desde 19/10 (frente HOTKEYS) as regras `HERO_ATTACK_DROPPED`/`HERO_IDLE_WITH_ENEMY` o ignoram (`healChosenAndAllHealthy` em `lib/rules.mjs`); o mutante
`heal-stop` agora só para o mago quando há alguém ferido.

`--minimize` reduziu a execução do achado (a) de 31 para 9 ações em 51 tentativas (ver `runs/.../minimized-HERO_ATTACK_DROPPED.json`).

## Resultados da primeira campanha

Duas campanhas, missões 10 (Skrakan), 40 e 70, heróis mago/maga e guerreiro/guerreira: ~13 800 ações, ~12 900 s de jogo em tempo virtual (~34 min reais). Nenhum erro/aviso de console,
exceção, NaN, vida/mana/ouro fora do modelo, vazamento de objetos Pixi, unidade presa, item perdido/duplicado ou congelamento real (um pico isolado de 4 s num passo de 15 quadros não se repetiu no replay). Os achados
estão em `docs/BUGS.md` (gerado por `report.mjs`).
