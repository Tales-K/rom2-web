# Curiosidades do Rage of Mages II / Allods 2 (achados na engenharia reversa)

Versão ilustrada, com imagens e sons tocáveis: `docs/curiosidades.html`, gerada localmente por `python tools/pipeline/curiosidades.py`; a página usa arte e som do jogo original e por isso não vai para o repositório.

Registro do que apareceu de curioso, cortado ou escondido no código e nos dados do original. Cada item diz como foi confirmado:
**[exe]** lido no código do `allods2.exe` (análise estática), **[orig]** confirmado no original rodando, **[hip]** hipótese nossa, ainda sem confirmação.
Detalhes técnicos: `notes/dead-code.md`, `notes/cheats.md`, `notes/magic-original.md`, `notes/anim-loop.md`, `notes/shop-stock.md`.

## Recursos cortados ou inacabados

### Magia Diamond Dust (na verdade um nome antigo da Stone Missile) [exe] [hip]
Existe no `data.bin` como pergaminhos (`Scroll` e `SuperScroll Diamond Dust`, com `castSpell=Diamond_Dust`) e numa referência `teachSpell=` no executável.
Conferido nos dados exportados (`spells.json`): "Diamond Dust" é o nome interno da magia 16, exibida como Stone Missile, e os pergaminhos 3605 e 3634 são os dela;
ou seja, não é uma 30ª magia cortada, e sim um nome renomeado [hip]. O que sobra de fato é a arte `projectiles/diamonddust` (5 quadros de poeira cintilante),
sem entrada em `projectiles.reg` (a Stone Missile usa `p_earth`). Sobram também os projéteis `freeze` (15 quadros) e `smallxpl` (11) e os sons `magic/freeze.wav`
e `sacrifice.wav` sem uso.

### A Escola de Magia ("School of Magic and Martial Arts") [exe] [orig]
O edifício existe nas três cidades como região 192 da máscara de clique de Plagat, com realce no hover e a etiqueta "School of Magic and Martial Arts"
(`main.json`, linha 234); o texto "Train" (linha 231) e "Training School" (três variantes em `building.json`) existem. A arte (`Trener_l.bmp`) e o som
(`SFX\Town\School\Point.wav`) são usados por código vivo. O clique, porém, cai num handler vazio (`0x4cace7`, "return 1"): falta só o tratamento do bit 4.
Em Kaarg a mesma região 192 é a moça (`kaargwoman`). Não há dados de preços, magias ou habilidades de treino. Parece um recurso que ficou na etapa de
casca: a interface está pronta e a ação nunca foi escrita [hip]. Também sobram "Training School 2" (estrutura 50) fora de todos os mapas.

### Portal escondido: a condição `Teleportation` (V22) [exe]
No motor de script, a condição "Teleportation" (de X/Y para X/Y) procura uma unidade na célula de origem e a teleporta com a mesma rotina da magia Teleport
(`0x55a96c`). É um portal disfarçado de condição. Nenhuma das 57 `.alm` a usa. Barato de replicar e visível ao jogador.

### Música por script, que não funciona [exe]
As ações de script `Set music node` (A37) e `Change next music` (A65540), e a `Outpost` (A65539), caem no caso padrão do executável, que só registra
`"Script: Bad instant %d."` e não faz nada. `Repop Delay` (A31) só vale no multiplayer.

### Missões e personagens que nunca saíram [exe]
Há NPCs ligados a missões que não existem: `M130_Veglud` (520), `M120_BrigandChief` (524), `M151_Lord` (521), além de `CH_HeraldFromSkrakan`,
`CH_FriendOfKnight`, `CH_BrigandsBoss` e outros. A fala `npc520talk7` existe nos textos, mas a DLL nunca a põe na taverna. Sobram também templates de
cavalaria sem sprite, um "Catapult 2" sem template, o anel `Ring` e poções de atributo de 1.000.000 de ouro fora de bolsas, scripts e lojas.

### Gancho morto na `Scenario.dll` [exe]
O executável liga os 18 exports da DLL por ordinal (em `0x481940`). `ScenarioIsMissionAvailable` (ordinal 17) é obtido e nunca chamado, e o ordinal 4 nem
existe mais, como se o export tivesse sido removido.

## Missões inexistentes e seus personagens [exe] [hip]
A campanha vai da missão 10 à 110 (estágio 120 = fim). Não existem `scenario/120.alm`, `130.alm`, `151.alm` nem `mission120/130/151.txt`; só sobram NPCs em `data.bin`:
- **Missão 130**: NPC 520 `M130_Veglud` (Mage, vida 170). É o único com fala: `npc520talk7` ("It is a great honor and an even greater glory to become the Great Mage's envoy!...") existe em `town.json`, mas nenhum código da `Scenario.dll` a põe na taverna.
- **Missão 120**: NPC 524 `M120_BrigandChief` (Axeman, vida 573). **Missão 151**: NPC 521 `M151_Lord` (Peasant, vida 384).
- NPCs 518 `M91_ShopperDaughter`, 519 `M61_VolcanoDweller`, 522 `M71_PoorGuy`, 523 `M40_Hima`: nomes de missões que existem (91, 61, 71, 40), mas sem oferta de taverna.
- Personagens de campanha sem uso: `CH_HeraldFromSkrakan` (2011), `CH_HeraldFromLayrisha` (2012), `CH_FriendOfKnight` (2013), `CH_BrigandsBoss` (2002).
Não há retrato próprio deles; a página HTML mostra o retrato genérico do tipo (`inn/unitN`).

## Sons sem uso [exe]
Sem referência no executável: `sfx/units/catapult/*` (11 arquivos na pasta extraída; a nota antiga contava 7), `sfx/monsters/wolf/pitchup/*` (5), `mess_in`, `mess_out`, `print`,
`monsters/sheep/sheep2` e `sheep3`, `ambient/bird1` e `bird2`, `magic/freeze`, `magic/sacrifice` e a fala `speech/shop/s01i9p2.wav` (nome fora do esquema, inalcançável).
`SFX\Town\School\Point.wav` é usado, mas leva à Escola de Magia vazia (no extraído o arquivo é `sfx/town/point.wav` [hip]). Nenhum vídeo sem uso foi encontrado.

## Unidades sem sprite e sprites sem dono [exe] [hip]
- Templates 17 (`ManHorse_Unarmed`), 18 (`ManHorse_Sword`) e 20 (`ManHorse_Lance`) apontam para tipos que não existem em `units.reg`; o 78 `Root`/"Plant" (template 676) também.
- Correção da nota antiga: os sprites `cavalrypike` e `cavalrysword` **têm dono**, os tipos 21 "Hero of the Lance" e 19 "Hero of the Sword" (as variantes com escudo, usadas pelos cavaleiros dos mapas). O que falta são os tipos sem escudo e o desarmado.
- Tipos 27 "Catapult 2" e 2 "Unarmed Fighter with Shield" têm sprite e entrada em `units.reg`, mas nenhum template os usa.

## Itens e estruturas fora dos mapas [exe]
- Itens: `Ring` (0x0e60, "Quest Ring"), as poções de 1.000.000 de ouro (Antipoison, Body, Reaction, Mind, Spirit), `Potion of Fighter/Mage Bonus` e o equipamento "Skeleton" não estão em mapas, bolsas, scripts nem lojas.
- Estruturas: 37 (ponte de madeira horizontal), 50 (Training School 2) e 54 (Skrakan Tower 1) não aparecem em nenhum mapa.
- Arte sem uso: `inn/lbutton*`, `inn/rbutton*`, `inn/tav_09.bmp`, `chrgen/rollstatsl.bmp`, `cursors/ru.256`, `logo/monolith.bmp`, `logo/buka.bmp`, quadros-fonte de `town_druid/lizard` e o `namemake.exe` dentro do `main.res`.

## Cheats e ferramentas escondidas

### O console de cheats [exe] [orig]
O README só documenta `#kick` e `#locate`. O executável tem muito mais, e funciona em solo: digitando `##Coward` liga o modo, e o jogo avisa a todos
"Player X has decided to become super-lame and cheat!". Depois: `#create` (ouro, itens), `#modify self +god +spell +spells`, `#summon`, `#killall`,
`#victory` ("Mission Completed"), `#show map`/`#hide map`, `#pickup all`, `#event n`. O `+god` na prática deu proteção 78, não 100 (limite de 70 + Spirit/2).
`+knowledge` não faz nada. Num servidor `-saveonserver` as trapaças ficam desligadas e o jogo caça "Cheating detected! Player: %s" nos arquivos `.a2c`.
Sobrou até um depurador por Alt-teclas (`<Alt-d>` "Turn timings debug", `<Alt-q>` safe mode, `<Alt-t>` script tracing).

### Opções de linha de comando fora do README [exe]
`-window`, `-640/-800/-1024`, `-safevideo`, `-nomusic`, `-trace` (grava `error.log` e `pkt.log`, mostra mensagens de rede na tela), `-latency`, `-timeout`,
`-waitforever`, `-map`, `-ip`, `-protocol`, `-female`, `-mage`, `-name`. A tecla **Pause** só funciona em solo e abre "Game paused. Click OK to continue.".

### Ferramentas de desenvolvedor esquecidas dentro do jogo [exe]
O executável carrega um compilador de dados (`.reg` para `data.bin`, com "Writing new .bin file"), um carregador de scripts em texto (`World\Mission\scr_*`),
despejos de depuração (`dbg_alt.txt`, `dbg_grp.txt`, `srv_send.txt`) e um leitor de `c:\structures.ini`. O `main.res` traz até um executável, `namemake.exe`.

## Código e comportamentos curiosos

- **Duas IAs de conjurador** [exe]: a antiga (`0x57a608`) tem prioridade fixa (Prismatic Spray, depois Stone Curse, Lightning e Fire Arrow); a que vale (`0x57a769`) sorteia por pesos. Há ainda uma **patrulha de teste** com coordenadas fixas (`0x56f111`).
- **A animação do lojista não tem laço no código** [exe] [orig]: o vai e volta está gravado nos próprios quadros do vídeo; o código só avança, com pausa de `5000 + 1000·(rand() % 5)` ms. Cada tela tem seu relógio. Só o "drink" do taverneiro de Plagat vai e volta de verdade, e o ciclo nem fecha (último quadro difere do primeiro).
- **O estoque da loja não depende do herói** [exe] [orig]: nenhuma rotina lê classe, nível ou sexo. A diferença entre guerreiro e mago era só o `rand()`. Existe uma variante de loja com pesos gaussianos (`0x525a7f`) que nunca é chamada.
- **A quinta habilidade secreta** [exe]: o herói começa com 10 pontos em Shooting/Astral, que não aparece na criação. É o que fecha a conta de vida 142 e XP 7320. O ícone Astral das primeiras versões da nossa criação de personagem era invenção nossa; no original ele não existe.
- **O servidor do jogo trava com a lista de frequentadores vazia** [exe] [orig]: um tratador chamado a cada quadro usa o frequentador sob o cursor sem checar nulo (`0x495dde`). Só apareceu porque nossos saves derivados ficaram sem frequentadores nos druidas.
- **Tamanho do saco de drop** [exe]: 6 tamanhos de sprite, quadro `min(int(log10(ouro + valor dos itens)), 5)`: cresce com o valor, não com o número de itens. Unidades marcadas "NPC" no modelo não deixam saque.
- **Vida 0 e morte** [orig]: vida exatamente 0 deixa a unidade inconsciente e estável; abaixo de 0 ela sangra −1 a cada 4 s e morre em −10. Unidade caída continua sendo alvo.
- **Reviver não existe** [exe]: não há magia, item ou poção de ressurreição. Só o Heal em quem ainda está sangrando (vida acima de −10).
- **Animate Dead levanta cadáveres** [exe] [orig]: cadáver vira zumbi, ossos viram esqueleto e pó vira fantasma, sem duração e sem limite. Num alvo vivo, a IA só gasta a mana.
- **Summon desgasta** [exe] [orig]: com N invocados vivos, cada um tem (N−1)% de chance por segundo de sumir.
- **O `rand()` é o do C da Microsoft**, numa única thread compartilhada por servidor e cliente [exe]; por isso o estoque da loja varia a cada partida.
- **Mago ferido se teletransporta para fugir** [orig]: confirmado a olho nu pelo usuário em 19/10 (cena `tools/refcap/original/demo_wimpy_mage.py`, Skrakan com Wimpy 63 e vida 53): ~2 s depois do gatilho ele gasta 60 de mana e se teletransporta 10,6 células (2,5 s após o gatilho), com um segundo Teleport de 8 células 1,4 s depois; depois regenera e fica parado. Telemetria em `scratch/demo_wimpy/r11`.
- **Camponeses não fogem** [exe]: o limite de fuga (Wimpy) não vale para eles; magos humanos da IA recebem Withdraw igual à vida máxima e Wimpy de ¼.
- **A tela do mapa-múndi** [exe]: o mapa inteiro é clicável e vale o local mais próximo do cursor.
- **Erros de digitação nas mensagens** [exe]: "Loading not suppported now", "Invalind spell". E avisos como "Oops - player has no groups" e "Warning - no drop location in .alm - random used".
- **O servidor de partidas** [exe]: lista de servidores em `rageofmages.com/r2servers`; o mesmo `allods2.exe` é cliente e servidor (`-startserver`).

## Hipóteses ainda não confirmadas no original
- Nas missões 94 e 96 o necromante nunca sumiria: o ponto de sumiço fica a 2,2 e 1,4 células do caminho dele, e nas 93 e 95 coincide com o destino. Parece erro de edição do mapa [hip]; nós corrigimos.
- Se a Escola de Magia é um recurso que ia ser concluído ou um espaço reservado [hip].
