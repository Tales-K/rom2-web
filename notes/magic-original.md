# Magia no ORIGINAL: Animate Dead, Summon, ressurreição, autocast, Escola (frente MAGIA-RE, 19/10)

Fontes: desmontagem estática do `allods2.exe` do GOG (capstone, só leitura; helper descartável no scratchpad, mesmo método de
notes/shop-stock.md) + o original RODANDO pelo harness (`tools/refcap/original/probe_magic.py`, trava `scratch/refcap.lock`), lendo a
memória do servidor antes/depois de cada ação. Brutos: `scratch/magic/*.json` e `m_*.png`. Implementação: `game/src/sim/necro.ts`,
`sim/spellattack.ts`, `sim/world.ts`, `sim/ai.ts`, `mission/setup.ts`, `mission/view.ts`, `scenes/MissionScene.ts`. Testes:
`src/sim/test/necro.ts` (36), `src/sim/test/ai.ts` (Animate Dead), `src/campaign/test/run.ts` §8 (regiões da cidade).

## Estruturas lidas na memória (novas)
| o quê | onde |
|---|---|
| unidades vivas do servidor | CPtrList em `[0x68d2dc]+4` (nó `{next, prev, data}`); 30 na missão 10 |
| corpos (lista que Animate Dead e a decomposição percorrem) | CPtrList em `[[[0x6044c4]+0x7c]+0xc]+4` |
| unidades criadas por magia (Summon/Animate Dead) | CPtrList em `[0x672f64]+4` (o desgaste conta só as com +0x148 ≠ 0) |
| tique do servidor | `[[0x6044c4]+4]`: **16 por segundo** na velocidade normal; `[[0x6044c4]]` conta segundos |
| unidade do servidor | +0x4 id, +0xe tipo (u16), +0x14 jogador, +0x84 Body, +0x86 Reaction, +0x88 Mind, +0x8a Spirit, +0x94 vida (continua < 0 no corpo), +0x96 vida máx., +0x98 período de regeneração, +0x9a mana, +0xa6 toHit, +0xa8+2i habilidades (i = 1 fogo … 5 astral → astral = +0xb2), +0xbe defesa, +0x13c estado do corpo, +0x140 livro (CPtrArray em +4: dados +8, tamanho +0xc; entrada = magia por id), +0x148 id de quem invocou, +0x1a0 "sem saque/sem XP" (invocada, levantada, criada por script), +0x1c4 IA (+8 tarefa, +0x78 magia escolhida) |
| magia da unidade (0x20 bytes) | vtable 0x5d1160, +4 registro da tabela (base + id×0x20), +8 id, +9 alcance, +0xa defensiva, +0xc mana (i16), +0xe dano mín., +0xf amplitude |
| livro desenhado no cliente | máscara por CÉLULA da grade (Heal = bit 4, Shield = 19, Summon = 16, Animate Dead = 17) em `[obj+0x148] | [obj+0x150]` (0x4c6d05); máscara por id em cliente+0x1c |

## 1. Animate Dead (id 22, "Animated Dead (Corpse)") — o nosso "Control Spirit" estava ERRADO
Dispatcher das magias `0x519db8` (this = magia; switch no id, tabela 0x51becc); caso 22 = `0x51a91f`. Área = célula do ponto-alvo
(ou as células da unidade-alvo). Pseudocódigo:
```
para estado em (2, 3, 4):                          # cadáver, ossos, pó — nessa prioridade
  corpo = 1º da lista de corpos com +0x13c == estado, tipo ∉ [0x52, 0x62] (zumbis/esqueletos não voltam) e dentro da área
  se achou: pare
sem corpo → nada (a mana já foi gasta)
corpo.vida = −10001; corpo.estado = 5                               # consumido
nova = template { 2: "F_Zombie.1", 3: "F_Skeleton.1", 4: "Ghost" }[estado]
zumbi:     Body = c.Body,       Reaction = c.Reaction/2+1, Mind, Spirit = c; vidaMáx = c.vidaMáx
esqueleto: Body = c.Body/2+1,   Reaction = c.Reaction/2+1, Mind, Spirit = c; vidaMáx = c.vidaMáx/2
fantasma:  Body do template,    Reaction = c.Reaction/2+1, Mind, Spirit = c; vidaMáx = c.vidaMáx/2
vida = vidaMáx; toHit (+0xa6) e defesa (+0xbe) copiados do corpo (a defesa já foi dividida por 2 ao morrer, 0x50f20d)
nasce na célula do corpo; +0x1a0 = 1; jogador = o de quem lança; +0x148 = 0 (sem vínculo); grupo novo em Stand Ground (0x570f2b)
```
Sem duração, sem limite de quantidade, o poder não conta (custo 30 de mana, alcance 5 + poder div 30). **Conferido no original**
(mago com a magia injetada no livro, corpo de Foot_Animated 30/30, Body 15, Reaction 30, defesa 30 → 15 no corpo): esqueleto tipo 89
vida 15/15, atributos [8,16,1,3], defesa 15; zumbi tipo 82 vida 30/30, [15,16,1,3]; fantasma tipo 69 vida 15/15, [0,16,1,3]; todos do
jogador do herói; corpo vai a −10001/estado 5. Efeito visual: o corpo some e a criatura aparece selecionada; nenhum projétil.

## Corpo (+0x13c) e tempos — medidos
`0x50f12c` (tique da unidade): vida ≤ 0 → estado 1, defesa /2, conta a animação de morte; acabada e vida ≤ −10 → morte consumada
`0x510a70` (saque, XP; herói → vida −50; +0x148 ≠ 0 → −10000) e o corpo entra na lista; voador/flutuante (+0x4a > 1) → −1000.
Regeneração `0x50fc5a`: vida < 0 → −1 no segundo múltiplo de 4 (**corrigido pelo LAB/VIDA-ZERO: 1 ponto a cada 4 s, não rajada de 16/s; ver
combat-formulas.md §5**); vida == 0 não sangra (fica
inconsciente). Decomposição `0x5110b8` (no laço `0x52bbb7`, 1×/s): −1 só nos segundos pares (tipos 33..36 param em −60);
< −10 → 2, < −20 → 3, < −40 → 4, < −600 → 5. Medido (16 tiques/s): morte em 4,1 s, −10 em 5,3 s, −11 (estado 2) em 6,2 s, −20 em 6,5 s,
−21 (estado 3) em 8,1 s; depois −1 a cada 2,0 s (estado 4 em −41, ~40 s mais tarde). Janela de zumbi: 0..12 s depois da morte.

## 2. Summon (id 25, 100 de mana, "Caster Only") — caso `0x51a595`
```
k = random1(3)                   # 1 Squirrel, 2 Turtle, 3 Foot_Animated (uniforme; random1(n) = 1 + (rand()*n >> 15))
nível = clamp(Astral (+0xb2) / 25 + 1, 1, 4); nome = nível > 1 ? f"{X}.{nível}" : X
nasce perto de quem lança (busca em raio 6); +0x1a0 = 1; +0x148 = id de quem lança; jogador = o dele; grupo novo em Guard (0x5709d9)
```
Sem duração. Desgaste (`0x52bbb7`, 1×/s): para cada invocador com N invocações vivas, r = random1(100); r < N → a 1ª da lista morre
(0x510a70; sem corpo). Ou seja: 1 invocação dura para sempre; N delas perdem ~(N−1)%/s. **Conferido**: mago Astral 10 → Squirrel (74,
vida 20), Foot_Animated (75, 30), Turtle (76, 60), nível 1, +0x148 = 1 (herói), do jogador; com 3 vivas o esquilo sumiu aos ~58 s
(vida −10001, sem corpo). O jogador comanda as invocadas e as levantadas (mesmo jogador, grupo próprio).

## 3. Ressurreição
Não existe magia/item/poção/script de ressurreição (nenhum texto, nenhuma ação de script; só o reaparecimento do herói no multiplayer,
`0x5132c2` via `0x4f254b`). O que existe: **Heal (`0x51a2b8`) em quem ainda está morrendo**: cura se o alvo não está em guerra com quem
lança (diplomacia bit 1), tem regeneração (+0x98 ≠ 0) e vida > −10; `0x510484` soma a cura e, se a vida passar de 0, `0x510534` levanta a
unidade (estado 0, defesa ×2 de volta, vida ≥ 1). Janela real: da queda até a morte consumada (−1 a cada 4 s: até ~36 s de −1 a −10; um golpe grande a encurta para o fim da animação).
O herói não volta (vida −50 na morte consumada; a falha da missão vem antes). Igles/Dina/mercenários mortos: não voltam (a campanha só
lê o resultado). Unidade com vida EXATAMENTE 0 não sangra: fica inconsciente para sempre (é o "vida 0" dos mapas/scripts) e qualquer cura
a levanta.

## 4. Autocast e magias dos magos
- Herói/aliados do jogador humano: **autocast** (opção AutoCasting, 0x56bc7b; ver notes/ai-behaviors.md) quando ociosos/parados e entre
  golpes corpo a corpo. **Conferido**: o mago do New Game ferido pela cobra se curou sozinho (mana 100 → 89) e renova o Shield quando
  acaba (mana −10, tarefa 8 = lançar), sem ordem.
- **Magia escolhida** (+0x1c4+0x78; mensagem 0x46 do cliente, 0x4f69a6, escolher a mesma de novo desmarca): unidade do jogador humano que
  ATACA lança a magia escolhida no lugar do golpe (0x56acc8 → 0x56b059) enquanto houver mana: 1/5/10/11/16/26 no alvo; 18/28 em quem
  ainda não tem o efeito; 2/3/6/7 em área; 24 Heal no amigo mais ferido (ninguém ferido → zera a tarefa); 25 Summon em si; 27 Shield se não
  tem; 22 e o resto → arma. Alcance de ataque = o da magia escolhida (0x56ac5b). **Conferido**: com +0x78 = Fire Arrow e ordem de ataque,
  o herói gastou 5 de mana por lançamento (tarefa 8) sem golpe; com +0x78 = 0 (padrão do New Game) só a arma. Clicar a célula do livro
  não muda +0x78 na hora.
  **Como se marca (BUG-MAGO, 19/10; scratch/magic/e10–e12.py)**: o único caminho é o atalho **CTRL+A com o ponteiro sobre a célula do livro**
  (tratador 0x4c74b1 do controle do livro → 0x41a727 → msg 0x46 sub 4 → servidor 0x4f69a6). Medido (mago m10_mage, só Heal e Shield): CTRL+A
  sobre Heal → +0x78 = 24 (e +0x118 da unidade cliente = 24); CTRL+A de novo → 0; "A" sem CTRL, SHIFT+A, botão direito, duplo clique não
  fazem nada. **Lançar pelo livro (clique na magia + clique no herói/alvo) NÃO marca** (+0x78 fica 0 depois de se curar); o botão de ataque, fechar
  o livro e dar ordens não limpam a escolha. Shield (e Summon, "Caster Only") não são marcáveis (CTRL+A sobre elas não muda nada; a célula
  marcada anterior continua). Indicação no livro: letra "A" branca de ~5×6 px no canto inferior esquerdo da célula (≈ +3,+30 da célula de
  37 px), sem realce. **Com Heal marcada e vida cheia o mago FICA PARADO** (ordem de ataque dada: tarefa 0, cobra intacta por 5 s; ao se
  ferir o autocast cura); sem mana para a magia (< 5) ele ataca com a arma e a cobra morre. Isto é o comportamento do original — o bug do
  nosso jogo era marcar a magia ao lançar (MissionScene.selectSpell), coisa que o original nunca faz.
- IA (computador): 0x57a769 sorteia entre TODAS as magias conhecidas não defensivas com mana (inclui Animate Dead, Summon e Wall of Earth)
  e lança no alvo; Mind > 59 → 30% das vezes a arma.

## 5. Escola de Magia ("School of Magic and Martial Arts") — não faz nada
Teste de clique comum às 3 cidades `0x4cd8b7` (valor da máscara − 0x20 → bit; tabelas 0x4cd9c9/0x4cd9f1): 0x20→0x400, 0x40→0x800,
0x50→0x1000, 0x60→0x200, 0x80→2 taverna, 0x90→1 loja, 0xa0→8 portão, 0xb0→0x10 estátua (menu), **0xc0 (192)→4**. Etiqueta (0x4cddc3):
4 → texto 234 "School of Magic and Martial Arts"; realce `Trener_l.bmp`. Clique: Plagat `0x4cace7` (switch 0x4cae04/0x4cae18) trata 1, 2,
8, 0x10 — o **4 cai no `return 1` sem ação**; Kaarg `0x4d2fa3`: 4 e 0x200 = `kaargwoman%d`, 0x400 `kaargman%d`, 0x800 `kaargguard%d`
(o 192 de Kaarg é a segunda moça, não escola); acampamento `0x4d06cc`: 0x200 `druidinnkeeper%d`, 0x1000 = 80. O texto 231 "Train" não é
referenciado no exe; não há tela de treino nem tabela de preços de habilidades. **Conferido no original**: `plagat_mage` (mago) — passar o
mouse mostra etiqueta e realce; o clique não muda a tela (1,5 s e 4,5 s depois só some a etiqueta); `kaarg_mage` — o clique abre a fala
"Are you attracted to mages, sis?…". Magias novas no original vêm de livros/pergaminhos da loja (bookCost/scrollCost) e da experiência.

## Método do teste de magia no original (para repetir)
`python probe_magic.py eval --state m10_mage --code scratch/magic/e7.py`: injeta no livro do servidor objetos de magia de 0x20 bytes
(VirtualAllocEx; vtable/registro copiados do Heal do herói, id/alcance/mana trocados), liga as células 16/17 na máscara do livro do
cliente (procura o dword 0x80010), mata uma cobra com o herói, força o estado do corpo (vida −12/−25/−45) quando precisa, abre o livro
(880,262), clica a célula (Summon 367,744; Animate Dead 405,744) e o corpo; lê as listas de unidades antes/depois. Só a cópia de
execução em `a2_run` (memória do processo); o exe do GOG não é tocado.
