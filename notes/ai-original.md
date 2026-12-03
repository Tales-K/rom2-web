# IA do original: fuga (Wimpy/Withdraw), guarda, cura e magias — leitura estática (frente LAB)

Complementa notes/ai-behaviors.md (estruturas e despachante). Endereços VA do `allods2.exe` (GOG, só leitura). Distâncias da IA são
de **Chebyshev** (`max(|dx|,|dy|)`, 0x551463) e as listas de unidades saem da varredura em anéis 0x54ec6a (ordem abaixo).
Implementação: `game/src/sim/ai.ts` (`retreatCheck`/`exeFlee`, guarda, `casterSupport`), `game/src/sim/world.ts`
(`enemiesInSquare`, `unitsInRings`, `exeFleePoint`), `game/src/sim/behaviors.ts` (padrões 0x57382c). Testes:
`game/src/sim/test/formulas.ts` (seção "fuga/recuo da IA").

## Quando roda
`0x570087` (IA de cada jogador de IA) → para cada grupo `0x5700f3`: executa o comando do grupo (+0x3c+0x20: Guard, Swarm, Move...)
e DEPOIS `0x57377d`, que passa cada unidade do grupo por `0x573713` = **Wimpy, senão Withdraw**. Ou seja, a fuga/recuo sobrepõe a
ordem do grupo a cada pensamento; não há temporizador: quando a condição deixa de valer, a ordem do grupo (p.ex. Guard → volta ao
posto) retoma no pensamento seguinte. Unidades do jogador humano: mesmos campos, ajustados pela Retreat Mode (0x4f67d5).

## Limiares (vida ABSOLUTA, `+0x1c4+0x44` Wimpy e `+0x40` Withdraw)
- Monstros: colunas Wimpy/Withdraw de data.bin (0x5114f3); dificuldade fácil divide o Wimpy por 2 (0x561e93). Ex.: Wolf 20/32/51/82
  por nível, Succubus 33..137, Bat 4 (Withdraw 15), Orc Archer Withdraw 90 (> vida → sempre recua de quem chega a 2).
- **CORRIGIDO (etapa 9b, lote 2; notes/carregador.md)**: a leitura abaixo está errada. 0x57382c só é chamado por 0x511959, o ramo do
  MONSTRO, com a vtable de monstro (vt+0x30 = 0 → nada): na carga do mapa os humanos ficam com Withdraw/Wimpy = 0 (46 despejos do tique 0).
- ~~**Humanos** (tabela Humans não tem as colunas) recebem na criação (0x511959 → **0x57382c**)~~: com livro de magias (+0x140) →
  `Withdraw = vidaMáx`, `Wimpy = vidaMáx div 4` (classe 2); à distância → `Withdraw = vidaMáx div 2`, Wimpy 0 (classe 1); corpo a
  corpo → 0/0. **Camponeses e guerreiros de script não fogem por Wimpy**; o que os faz correr é o script (ordens de grupo). Magos
  NPC de IA fogem com ¼ da vida e recuam sempre que alguém chega a 2 células.

## Wimpy — 0x56cb0c → 0x56c9bc
```ts
if (hp <= wimpy && enemiesAlive(chebyshev <= guardRadius(+0x1c0+8) + 5).length) {
  if (book && canCast(Teleport /*mana ≥ custo, 0x56bb0d*/)) {             // 0x56cb8c
    foes = enemiesAround(post, guardRadius);  if (!alive(foes)) return idle();
    p = fleePoint(centroid(foes), scanRange + 1);
    if (canCast(Teleport)) { task.flag60 = 1; cast(Teleport, p); }       // 0x56969c
    else if (canCast(Invisibility) && !(effects & 0xc)) cast(Invisibility, self);   // inalcançável na prática
    else moveTo(p);
  } else { p = fleePoint(centroid(foes), 3); moveTo(p); }                // 0x56c8af: tarefa +8 = 1, destino +0xa
}
```
`fleePoint` (0x56f765 + 0x558b92): centroide dos inimigos em coordenadas finas (1/256 de célula); a partir da unidade anda `d`
células no eixo dominante da direção centroide→unidade (dx ou dy = 0 vira 1) e segue a mesma reta no outro eixo; célula limitada a
`[8, W−9] × [8, H−9]`. Sem procura de célula livre nem de caminho nesse cálculo. **Teleport: d = scanRange + 1** (visão do template,
+0xa5); a pé: d = 3, recalculado a cada pensamento (corre "para sempre" enquanto houver inimigo a ≤ raio+5). Sem recarga própria:
o limite é a mana (Teleport custa 60).

## Withdraw — 0x56cd11 → 0x56ce0f / 0x56cef3
`hp <= withdraw` e inimigo vivo a Chebyshev ≤ 2 → com Teleport: ponto a **scanRange − 1**, Teleport (senão Invisibility, senão anda);
sem livro: anda ao ponto a 3; sem inimigo vivo → Stand ground (0x56a1fb).

## Guarda — 0x56a5fc (tarefa 0xb)
Posto = `+0x1c4[0]` (célula atual se 0). Se Chebyshev(unidade, posto) ≥ scanRange → manda voltar ao posto (0x56c8af). Alvos =
inimigos visíveis a Chebyshev ≤ raio de guarda **em volta do posto** (0x567988), na ordem dos anéis; ataca o **1º da lista**
(0x56acc8); sem alvo: volta ao posto ou fica parado. Perseguição: o alvo só continua enquanto estiver no quadrado do posto; fora dele
a unidade volta (não há tempo de perda de alvo).
Ordem dos anéis (0x54ec6a): centro; para k = 1..r e j = −k..k: (x+j, y+k), (x+j, y−k) e, se |j| ≠ k, (x+k, y+j), (x−k, y+j).

## Ataque e magias da IA — 0x56acc8, 0x57a769
- Spell1..3/Probability1..3 do template: o carregador guarda `prob × 327` (0x511d3d) e o ataque sorteia `rand() < prob×327` com o
  `rand()` cru do CRT (0..32767) para cada um dos 3, na ordem; vale o último que passar (≈ prob %). Teleport só se o alvo estiver
  a > 2 (0x558fe9). As magias de chance também entram no livro (0x51c29e) com o Spell Power do template.
- Jogador de IA com livro → 0x57a769 (Mind > 59: 30% arma; senão sorteio uniforme entre magias ofensivas conhecidas com mana).
- Corpo a corpo do jogador humano com livro: autocast 0x56bc7b entre golpes (alcance < 2).

## Cura e apoio — 0x56c592 (IA ociosa)
Livro, **mana > 10** e Heal conhecido: se a própria vida ≠ máx. → Heal em si. Senão varre em anéis até o alcance do Heal (byte +9 da
magia) os aliados (0x567b2d) e escolhe o menor `vida div vidaMáx` — divisão INTEIRA, então todo ferido vale 0 e fica **o 1º ferido
achado (o mais perto)**, sem limite de vida; se ninguém está ferido → 0x57a999 (Shield etc.).

## Não achado / não decifrado
Uso de poções pela IA (nenhuma rotina de IA que consome item foi encontrada nas tarefas 0x569321/0x56xxxx); medo/moral/"flee" por
magia não existem como regra separada (só Wimpy/Withdraw); o filtro de visibilidade de 0x567a16 (usamos linha de visão por
estruturas [est]); o que 0x56969c faz quando o ponto está além do alcance do Teleport (nós trazemos o ponto para dentro do alcance [est]).

## Sorteio de magias da IA (0x57a769) — conferido
Laço de ids **1..28** (Slow 29 nunca), conhecidas, custo ≤ mana, não defensivas (+0xa da magia; data.bin "Defensive" = 1): Fire Arrow,
Fireball, Wall of Fire, Ice Missile, Poison Cloud, Blizzard, Acid Stream, Lightning, Prismatic Spray, Darkness, Diamond Dust, Wall of
Earth, Stone Curse, Animate Dead (22), Summon (25), Drain Life, Curse. Índice = `rand() × n >> 15` (objeto 0x57afc0 com divisor
0x8000). O alvo é sempre o alvo de combate (0x56c72b); não há busca de corpo: Animate Dead num vivo não acha corpo na célula
(0x51a91f) e a mana já foi gasta. Modelos com Animate Dead: NPC03_3/NPC04_3/NPC03_4/NPC04_4, 2MercenaryMage80..110; com Summon:
NPC03_4, MercenaryDruid80..110 — nenhum aparece nos mapas da campanha (só mercenários, que são do jogador humano e usam o autocast).
Implementado em sim/ai.ts `pickOffensive` (teste em sim/test/formulas.ts e ai.ts).

## Quem a IA ataca (despachante 0x569321)
Todas as unidades passam pelo mesmo despachante (tarefa +0x50). Diferenças: jogador de IA (+0x2c ≠ 0) → magias por 0x57a769 e
comandos de grupo 0x5700f3 + fuga/recuo 0x57377d; jogador humano → magia escolhida 0x56b059 e autocast 0x56bc7b. Alvos sempre pelo
filtro de inimigos 0x567a16 (diplomacia de GUERRA de quem procura): neutro = jogador de IA em paz, não ataca até a diplomacia mudar
(ser atacado provoca guerra); aliado não é alvo. Herói = unidade do jogador humano: ocioso = Stand Ground (só ao alcance).

## Situação dos [est] do nosso sim (ai.ts / world.ts / spells.ts)
| onde | regra nossa | situação |
|---|---|---|
| ai.ts recuo só entre golpes | Withdraw não interrompe o golpe | exe: sobrepõe a ordem a cada pensamento — desvio consciente (deixa o arqueiro atirar) |
| ai.ts ponto do Teleport | trazido para dentro do alcance | 0x56969c não lido — pendente |
| ai.ts inBattle (Bless) | dano em 5 s / atacando | 0x542c90 não lido — pendente |
| ai.ts revide além do raio da guarda | alvo que feriu nos últimos 3 s | exe NÃO tem (só o quadrado do posto) — desvio |
| ai.ts herói reage a tiro de longe | 3 s | exe: ocioso = Stand Ground — desvio |
| ai.ts Retreat Mode do herói | só sem ordem direta | 0x573713 só roda para grupos de IA (0x5700f3); onde a Retreat Mode age no jogador humano: pendente |
| world.ts fim da guerra larga o alvo | IA larga alvo de quem ficou em paz | coerente com 0x567a16 (alvos só entre inimigos) |
| world.ts Invisibility vista se SeeInvisible×10 ≥ poder | | pendente |
| world.ts linha de visão por estruturas no alvo | | 0x567a16 lido: sem linha de visão — removida da guarda, das magias (CAST-FIX) e do golpe à distância (CICLO: dano na hora, 0x516c1f) |
| world.ts formação | fileiras de 3 | pendente (0x5703c0) |
| world.ts alvos do Prismatic | alvo + mais próximos | 0x579ddf não lido — pendente |
| world.ts dissipar nuvens | fogo/gelo apagam Poison Cloud | sem base no exe — desvio para o enigma da 95 |
| world.ts alerta do grupo (6 células) | | exe não tem nas tarefas lidas — desvio |
| world.ts guerra nos dois sentidos | | exigido pelos scripts 20/21 — desvio consciente |
| world.ts máscara do tesouro | qualquer item na faixa de preço | 0x525f67 não lido |
| world.ts duração de área do script / Stone Curse do script | | caminho do script não lido |
| spells.ts camadas de "Spell on Tile" | 0 fogo/gelo, 1 luz, 2 névoa, 3 pedra | pendente |
| spells.ts magnitudes | agora [exe] para proteções, Shield, Haste/Slow, Bless/Curse, Light/Darkness, Poison | resolvido |

## Wimpy com Teleport — conferido contra o original (WIMPY-COMPARE, 19/10; `game/src/sim/test/wimpy_mage.ts`)
Telemetria `scratch/demo_wimpy/r11` (Skrakan, Teleport injetado, Wimpy 63, guarda 5): (1) o ponto de fuga com Teleport usa o centroide só
dos inimigos a Chebyshev ≤ raio de guarda **da própria unidade** (o 2º salto fugiu do troll a 5 células e ignorou o herói a 9);
sem nenhum nesse raio a unidade fica ociosa (só se cura) — por isso há só 2 saltos; (2) o Skrakan (template `CH_`) com vida cheia e o herói
colado NÃO recuou apesar do Teleport no livro: personagens nomeados do mapa não recebem o padrão 0x57382c (Withdraw/Wimpy 0);
(3) 1º salto (7,−8) = 8 células no eixo dominante (scanRange 7,84 → 7, +1) bate com `exeFleePoint`. O ciclo de conjuração ficou
resolvido pela sonda abaixo.

## Ciclo de conjuração, escolha da magia, raio e linha de visão — sonda CAST-FIX (19/10)
Sonda `demo_wimpy_mage.py --record --cast-probe [--side=-1,1]` (lê a cada ~2 ms ação/fase/contador da unidade e a sub-tarefa da IA;
`scratch/demo_wimpy/c1` herói a NE, Teleport sem salto; `c2` herói a SO como r11, 2 saltos). Resultados [exe + medido]:
- **Máquina de ação 0x50f12c** (1 passo por tique de 16/s; `+0x54` ação 3 golpe / 0xd magia em unidade / 0xe em ponto, `+0x58` fase,
  `+0x6c` contador): fase 0 → 0x519998 gasta a mana JÁ (antes da carga) → fase 5 conta `charge` (+0x134) → a magia sai
  (0x519d7f/0x519db8) → fase 7 conta `relax (+0x135) + rand(0..3) (0x51fa25(3)) + 1º inteiro da definição (Complication Level =
  spells.json level)` (+ `clamp((arma+0x4a + (30 − Reaction)×5) div 12, 0, 12)` para quem tem arma; 0 no Skrakan) → fase 0 →
  a sub-tarefa da IA relança no tique seguinte. Skrakan (8/4): Lightning 24–27 tiques entre inícios, Stone Curse 34–37, Heal 15–18;
  Teleport que salta: fase 7 só com relax + rand (5–7); Teleport que não acha ponto (c1) gasta 60 de mana e espera os 24–27 inteiros.
  O golpe (ação 3) segue a mesma máquina (carga + extra de 0x516b2f; espera relax + extra + rand) — só a magia foi trocada no sim.
- **Escolha**: 0x57a769 roda a cada pensamento (1×/s, tique ≡ 7 mod 16 para o Skrakan) e grava a magia em `+0x1c4 +0x30`; a
  sub-tarefa lança a última escolhida quando a espera acaba. Sorteio uniforme medido: c1 15 Stone Curse × 7 Lightning, c2 7 × 15
  (Spell1..3 do Skrakan = 0; Stone Curse repete com o herói já em 0x40000). 0x57a608 (prioridade fixa) não tem chamador nem ponteiro
  e o medido a contradiz: código morto.
- **Raio**: unidade `+0x1c0 +8` = 5 escrito só pelo construtor 0x551346 (sem outro escritor no exe) — gatilho do Wimpy (5 + 5),
  inimigos da fuga, tarefa Guard da unidade. Grupo `+0x3c`: `+0x28` posto (centroide), `+0x2c` = max(dist + scanRange) (0x56f850),
  `+0x2d` raio = max(+0x2c, parâmetro do Guard ou MinimalGuardRange) (0x5709d9); estado 1 do grupo → 0x57275f: inimigos no raio do
  posto (0x567e92), alvo de cada unidade em `+0x1c4 +0x20` (0x57240b) → 0x56acc8; o raio oscila ±1 (+4) em 0x5726f7/0x57272c.
- **Linha de visão**: nenhuma — 0x567a16 filtra só diplomacia e Invisibility, 0x519998 só mana. Em c2, de (71,36) com a torre no meio,
  o Skrakan lança no herói (alvo do grupo, `+0x20`) e o Lightning acerta 19 tiques após o início. Depois do 2º salto a tarefa vira 12
  (Stand ground, posto = célula de pouso, 0x56afac(0) → 0x56d52b), cura-se (Heal) e não volta ao posto antigo.
- Implementação: sim/world.ts `castTiming`/`UNIT_GUARD_RADIUS`, sim/ai.ts `guardRadius`/`retreatCheck`/`exeFlee`. Cadência e giro: ver abaixo.

## Cadência, giro, golpe à distância, espera da arma e guarda do GRUPO — frente CICLO (19/10)
- **Pensamento 1×/s** dos jogadores de IA (fase 7 do relógio de 16/s; os inícios de ação dos dois lados da m110 também se concentram
  na fase 7): `World.AI_THINK_PHASE`. O pensamento roda mesmo no meio de um golpe/lançamento — a ação em curso (0x50f12c) termina no
  alvo dela e a nova sub-tarefa entra depois. Entre pensamentos a sub-tarefa relança a última magia escolhida (o sim mantém a ordem de
  magia da IA ao fim do lançamento).
- **Giro** (ação 1): 0x56e55d → 0x556454: `+0x1c0 +1` = direção pedida (1/256 de volta); dif = |atual − pedida| dobrada a ≤ 128;
  dif < 33 → vira de uma vez (1 tique); senão `+0xa4 = ceil(dif / +0xa)` tiques, `+0xa` = RotationSpeed do template (humano: = Speed).
  `World.turnTicks`/`turning` antes de todo golpe/lançamento.
- **Golpe à distância**: ação 3 → (arma que lança magia? 0x542580 → ação 0xd com a magia da arma) senão 0x50f58d → 0x516c1f →
  0x516ceb: acerto e `vida −= dano` (0x516d98) NA HORA em que o golpe sai. Não há objeto de projétil no servidor (a flecha é desenho
  do cliente): nada colide com estrutura/unidade no caminho e não há linha de visão. Sim: `Projectile.visual` + `resolveHit` ao sair.
- **Espera da arma** (0x50f6ba): com arma em +0x74, `clamp((arma+0x4a + (30 − Reaction +0x86)×5) / 12, 0, 12)` tiques na fase 7;
  `arma+0x4a` = peso (coluna 3 do item × fatores de forma/material, 0x527819). `types.ts weaponWaitTicks`, `UnitStats.weaponWait`.
- **Guarda do GRUPO** (estado 1 do grupo → 0x57275f, a cada pensamento): 0x56fa63 recalcula o centroide (média inteira das células)
  e `+0x2a/+0x2b/+0x2c` (máx. distância, máx. scanRange, máx. dist + scan); 0x571c4d monta a lista de inimigos vistos pelo grupo
  (mapa de visão 0x553329 de cada unidade, raio scanRange com relevo, → filtro 0x567a16; sem nenhum, a lista de quem atacou, +0xa88);
  0x567e92 deixa os a Chebyshev ≤ `+0x2d` do centroide; 0x57240b dá a cada unidade o de menor custo 0x5711ea (Chebyshev; quem atira:
  o que passa do alcance + 1; × 256 + desempate 0x55aa21; +0x7f se petrificado; tabela de preferência por classe +0xa54, 0 = nunca);
  com alvo → 0x56acc8; sem alvo → volta ao posto próprio (`+0x1c4[0]`, 0x56c8af) ou fica (0x56afac(1)). Raio: Guard (0x5709d9) →
  `+0x38 = max(+0x2c, parâmetro ou MinimalGuardRange)`; no 1º pensamento com unidades `+0x2d = +0x38 + 4 + rand(−1..1)` (0x5726f7) e
  fica. Todos os grupos do mapa começam em Guard. Sim: `World.initGroupGuard` (setup e Guard/Dwell do script) e `thinkGroups`;
  [est] visão = raio `sightOf`, sem relevo nem tabela de classe; o rand(−1..1) vira hash do número do grupo.
- Aberto: a 1ª magia dos NPCs da 110 não segue o sorteio uniforme (druidas Ice Missile + Blizzard só lançam Blizzard; magos começam
  com Prismatic) — docs/FILA.md H.
