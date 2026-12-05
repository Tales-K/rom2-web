# Estrutura da campanha (frente CAMPANHA-RE)

Gerador: `.venv\Scripts\python.exe tools/data/campaign.py` → `game/public/data/campaign.json` + `campaign-shops.json`.
Esquema: `docs/DATA.md` (seção CAMPANHA). Análise só estática (nada do jogo foi executado).

## A descoberta principal: `Scenario.dll`
A lógica da campanha não está no allods2.exe nem nos textos: está em `C:\GOG Games\Rage of Mages II\Scenario.dll` (271 KB, MFC
estático, compilado sem otimização). O exe faz `LoadLibrary("scenario.dll")` e pega 18 funções por ordinal (exe 0x4818e7…0x481aa1):

| ord | função (RVA) | ponteiro no exe | o que faz |
|---|---|---|---|
| 1/2 | `ScenarioGetVar/SetVar` (0x1cfd/0x1d0e) | 0x62729c/0x627298 | `vars[1024]` (0x10036028) — todo o estado da campanha |
| 3 | `ScenarioTalkTo(code)` (0x32c0) | 0x62746c | efeito de falar/contratar na taverna |
| 5/6 | `EnterLocation/LeaveLocation` (0x1d22/0x2806) | 0x627294/0x627160 | entrar num local; sair = **vitória** na missão (chama 0x10001da5) ou sair da cidade (0x10001d5c) |
| 9 | `ScenarioEnterInn(list,&n)` (0x286b) | 0x627480 | monta a lista de frequentadores |
| 11 | `ScenarioNewGame` (0x33be) | 0x627164 | estado inicial |
| 12/13 | `Save/Load` (0x3585/0x3686) | | vars + lojas + lista de locais + local atual |
| 14/19 | `GetAvailableLocations/GetAllLocations` | | listas de `Location {type, id, CRect}` |
| 15 | `GetShopAssortment` (0x37e8) | 0x627474 | `&shops[cidade]` (4 prateleiras × 5 dwords) |
| 16/17/18 | `IsTownAvailable/IsMissionAvailable/GetCurrentLocation` | | |

`tools/data/campaign_dll.py` desmonta o DLL (pefile + capstone) e `campaign.py` confere **cada constante** citada (código de taverna,
máscara de loja, preço por estágio, casos do switch) no endereço indicado; o script falha se algo divergir.

## Locais e mapa-múndi
Construtores estáticos `Location(type, id, x, y, 0, 0)` (função 0x100038e0; type 1 = missão, 2 = cidade), 52 objetos, 49 deles na lista
ALL (0x10001a0f): 3 cidades (1 Plagat 215,234; 2 Kaarg 370,305; 3 acampamento druida 194,225) + as 46 missões. Três objetos órfãos
(0x10037580.. com ids 10/20/30 em posições de 20/50/60) nunca entram em lista — sobra.
- Coordenadas em pixels do bitmap 640×480. **Confirmação independente**: `graphics/global.map/pathmap.bmp` (Yases) e `umoirpath.bmp`
  (Uimoir) são 8 bits com valor 2 exatamente em cada posição do DLL (49/49) e valor 1 nas estradas entre elas (o ícone `hero.bmp`
  anda por elas, exe 0x47110e). 93–96 compartilham o ponto 306,148 (só uma delas existe por partida).
- Mapa Uimoir só quando se sai de Plagat (exe 0x487dc4 grava +0x1b0 = 1 se o local era a cidade 1); aí o herói caminha sozinho até
  o primeiro local da lista (a missão 10; exe 0x470743). Em todos os outros casos: Yases (`gmap.bmp`).
- `ScenarioLeaveLocation` da cidade 1 remove Plagat da lista (DLL 0x10001d5c): Plagat nunca mais aparece.
- Depois da missão 10 não há cidade disponível → o exe entra direto no 1º local (missão 20) sem mapa (exe 0x486d45).
- Textos: `#title%d/#briefing%d/#town%d/#description%d` (exe 0x5f534c) de globalmap.txt. 10 e 20 não têm `#title` porque não passam
  pela escolha no mapa; o título vem da 1ª linha do `#briefing` do mission<id>.txt. `sites.txt` não é lido pelo exe.
- `graphics/infowindow/*.bmp` são retratos de unidades/estruturas (janela de informação da missão), **não** imagens de local de missão:
  o original não mostra imagem de local no mapa (`image: null`).

## Estágios
`vars[768]` = estágio, começa em 10 (NewGame). Concluir missão com id múltiplo de 10 soma 10 (DLL 0x10002465). Estágio 120 = fim.
- 10 Plagat (Uimoir) → 10 · 20 sem cidade → 20 · 30/40 Kaarg → 30/40 · 50–80: bloco livre 50/60/70/80 (50 e 60 surgem juntas ao
  concluir a 40; 80 ao concluir a 60; 70 é oferecida no acampamento druida, que surge ao concluir a 50) · 90/100/110 Kaarg.
- Estágios 60/70/80 contam quantas do bloco já foram feitas; por isso ofertas "do estágio 60" (61, 63) dependem da 1ª do bloco.

## Taverna (EnterInn, DLL 0x1000286b)
Cada frequentador é um dword: `npc | fala<<16 | tipo<<28 | contratado<<31`. Tipo 0 = conversa, 3 = dá missão (falar já põe a missão
no mapa: exe 0x49ba28 mostra `npc%dtalk%d` e chama TalkTo; TalkTo tipo 3 = `addMission(fala)`), 1/2 = mercenário. A fala M de quem
dá missão é o id da missão (as falas 7, 8, 9, 39, 48, 49, 78, 79 são só conversa). Todos os 46 códigos foram extraídos e batem com
`town.json`. `npc520talk7` existe no texto, mas nenhum código o usa.
Regras completas em `campaign.json.innRules`; os pontos que mudam o jogo:
- Ofertas presas a um estágio **exato**: 31 (30), 41–43 (40), 51/53 (50), 61/63 (60), 72/73 (70), 81/82 e 83 (80), 91/92 (90),
  101–103 (100). Se o jogador avançar o estágio sem falar com o NPC, perde a missão. 71 só aparece enquanto a 70 não foi concluída.
- 81 (Battle Mages, npc 2010) só para herói mago; 82 (Elite Knights, npc 2009) só guerreiro.
- Talena (npc 2022) encadeia 63 → 74|75|76|77 → 84|85|86|87 → 93|94|95|96 conforme (mago, mulher) do herói: guerreiro 74/84/93
  (Fogo), guerreira 75/85/94 (Terra), maga 76/86/95 (Água), mago 77/87/96 (Ar). `vars[776]` = mago, `[781]` = mulher, gravados pelo
  exe a partir das flags 0x40/0x80 do herói (0x4896e1; as mesmas de `-mage`/`-female` na linha de comando, exe 0x48c0e2).
- Igles (22) oferece 30, 40 e 62 (62 a partir do estágio 60 depois da 53); Dina (23) só conversa (fala 49).
- Efeitos de conversa: 517/10 grava `vars[769]` (o guarda de Plagat deixa passar, exe 0x4cd100); 22/30 libera o mercenário 2;
  orc 5/79 (aparece no acampamento druida após a 60) vira mercenário 5; druida 675/78 (após a 70) acrescenta o shape Elven à
  prateleira 3 da loja druida ("Elven artifacts... You can only buy them from us").
- Missões sem NPC: 20 (vitória na 10), 32 (31), 50 e 60 (40), 80 (60), 21 e 52 (o script da 20/50 grava `vars[772]`/`[780]` durante
  a missão; ao vencê-la o DLL acrescenta a 21/52 — opcionais). Isso confirma os comentários russos de town.txt ("Миссия 20 выдается в
  миссии 10", "Mission 80 given in mission 60").

## Mercenários
`vars[512+i]` contratado, `[532+i]` estado (0 indisponível, 1 livre, 2 descansando), `[552+i]` cidade. Liberação: 1 arqueira (vitória
na 20, Kaarg), 2 espadachim (falar com Igles na 30, Kaarg), 3 druida (50, acampamento), 4 troll (70, acampamento), 5 orc Ginsush
(conversa 79, acampamento), 6 cavaleiro-mago (60, Kaarg), 7 catapulta (100, Kaarg).
- Contratar (estado 1): texto `npc<n>accept<estágio>` e o bit 31; estado 2: `npc<n>reject<estágio>` ("enjoyed our last trip... I'm
  staying home") e nada muda (exe 0x49b812). Ao vencer uma missão, quem foi vira estado 2 (recusa a próxima) e os demais 1 (DLL
  0x100020b0) — mercenários alternam missões. **Sem preço** no código.
- Na missão: template `10000 + 10·n + estágio/10 − 2` (exe 0x4f36c0) — p.ex. 10011 `2MercenaryXBowman30`, 10079 `MercenaryCatapult`.
- Retrato da taverna: `graphics/interface/inn/Unit<typeId>/sprites.16a` com o typeId do template (exe 0x499880); herói usa
  `HeroMage`/`HeroFighter`.
- Dina entra no grupo ao voltar da 40 (`vars[773] = 23`, exe 0x4852d8 → 0x493de0; o DLL zera o 773 no começo de cada conclusão,
  0x10001da5). Igles (unidade 10002) entra ao CHEGAR a Kaarg no estágio 30 (F6, lido no exe): a entrada na cidade (0x48b885) manda a
  lista do ScenarioEnterInn ao Server_InnNpcCreate 0x4f312a, que cria no jogador do herói cada frequentador com npc 0x15..0x1e
  ainda ausente (+0x14c = npc). [antigo, errado:]
  os scripts o usam a partir da 30 (estimado: a partir da conversa npc22talk30).

## Conclusão de missão (DLL 0x10001da5) e vídeos
Remove a missão da lista, `vars[896+M] = 1`, efeitos por missão (`missions[M].onComplete`) e o evento de vídeo devolvido ao exe
(exe 0x486cc8 → 0x48f919, que também marca o bit `1<<evento` em 0x5f1a04 — galeria "Cut Scenes"): 1 teleport (10), 2 stars (30),
3 crown (a 2ª de 70/80; vars 777/778), 4 knights / 5 druids (110, conforme `vars[779]` gravado pelo script de 110). Estágio ≥ 120 →
hall da fama (`famehall.dat`: 10 × {nome, pontos, 2 u32}; pontos = trunc(XP/(segundos×10)×abates), exe 0x4a8d28: ver campaign/hall.ts e docs/GAPS.md [FIDELIDADE-RESTO])
e volta ao menu. `vars[775]` (nunca ligado) liberaria todos os locais — opção de depuração.

## Lojas
Configuração no DLL, geração no exe. 4 cidades × 4 prateleiras `{min, max, count, qty, mask}` (cidade 0 sem uso).
- NewGame: Plagat máx. 1500; Kaarg máx. 5000; ao vencer a 50 a loja druida (mín. 499 exceto prateleira 2). Máx. por estágio novo:
  30 → 10 000, 40 → 22 000, 50 → 60 000, 60 → 150 000, 70 → 400 000, 80 → 800 000, 90 → 1,5 M (+ mín. 12 000), 100 → 5 M (+ mín.
  40 000), 110 → 10 M (Kaarg; a druida acompanha a partir do 50). Máscaras de Kaarg mudam ao vencer 30, 40, 60, 80, 90.
- Máscara (exe 0x5254e7/0x524bca/0x5247db; **corrigida em 19/10 pela memória do original, notes/shop-stock.md**): bits 0–14
  materiais (pulando Bone), 15–21 shapes, 0x400000 armas de guerreiro (sutableFor bit 0), 0x1000000 armaduras (todas), 0x800000
  escudos, 0x8000000 cajados de mago (só com 0x20000000), 0x4000000 livros (todos os da faixa) + pergaminhos (1 por magia, variante
  sorteada) + 6 poções fixas com 51..100 unidades (exe 0x525f67); 0x20000000 = itens com magia aleatória (49% se 0x10000000 também).
  Candidato = classe × shape × material permitido pela classe (7×u16 de data.bin), preço `trunc(classe × shape × material)` dentro de
  [min, max]; o exe sorteia `count` deles (uniforme), quantidade `1 + rand(qty)` (inclusivo) para empilháveis. O herói não entra.
- Plagat: armaduras + escudos (topo da grade = escudos), armas de guerreiro, cajados de mago mágicos (Wood), livros/pergaminhos/poções.

## Lacunas
- (resolvido na F6: chegada a Kaarg no 30.) Ícone de cada tipo de local no mapa (missionflag/flagonmap/yourflag).
- Bits 0x2000000 e 0x10000000 (sem 0x20000000) das máscaras não são lidos pelo gerador; sorteio = uniforme (os pesos gaussianos de
  0x525606 são de uma variante sem chamadores); o encantamento (0x526b5d) não decifrado; preço de venda ao lojista não procurado.
- Pontuação do hall da fama: RESOLVIDA (tempo = segundos em missão, abates = unidades mortas; campaign/hall.ts). Falta o nosso jogo gravar os dois por missão (`recordHallStats`).
- Recompensas: só o ouro dos scripts ("Give money to player") e itens de enredo ("Give All"); o original não dá XP por missão.

## F6: progresso (campanha de ponta a ponta)
- **Grupo no começo da missão (medido no original, 05/12).** Harness em `a2_run`, save de Kaarg derivado (`f6_k30`: herói,
  Igles criado ao entrar na estalagem, arqueira contratada `vars[512]=1`), missão 30: os três em grupos de 1 (`group+0xc` = 1),
  Igles e a arqueira com o comando 3 (Stand ground, `group+0x3c → +0x20`), só o herói selecionado. O herói anda 5 células e os dois
  ficam onde nasceram por 10 s. Bate com 0x4f312a (Server_InnNpcCreate) e 0x4f36c0 (mercenários): grupo próprio +
  AI_NewGroupStandGround. O nosso `attachFollowers` no início (seguir o herói) divergia; agora `partyStandGround` →
  `World.newGroupStandGround` (limpa o comando de script herdado do `ai` padrão e aplica o AI_NewGroupStandGround portado).
  Teste: `campaign/test/run.ts` seção 10. Seguir o herói continua sendo o clique Defend do jogador.
- **Itens de Igles/Dina (0x4ebd5f guarda a unidade inteira).** O registro de missão a missão leva também o corpo (`unitBody`:
  +0x74/+0x78/slots) e a mochila (+0x7c, `packEntries`); na volta o corpo é vestido pelo 0x512638 no lugar do do modelo e a
  mochila refeita. Teste: seção 9 (corpo com uma peça a menos e mochila com 2 itens voltam iguais). Sem [est].
- **Quando o Igles entra (medido, 05/12).** O 0x48b885 (mensagem 0x42b) é a ABERTURA DA TAVERNA, não a entrada na cidade: põe a
  tela +0x104/+0x108/+0x10c (as tavernas 0x49a428 Plagat, 0x49bd95 Kaarg, 0x49e187 acampamento; id 0x44c) e manda o ScenarioEnterInn
  ao Server_InnNpcCreate 0x4f312a, cujo único outro chamador é a volta da vitória (0x4852d8, o npc de vars[773]; só a 40 o grava, a
  Dina). No original (harness, kaarg_30): no load, no mapa e de volta a Kaarg pelo mapa o jogador do herói só tem o npc 21; com a
  taverna aberta, 21 e 22. O nosso `joinFromInn` saiu do `enterTown` e foi para o `enterInn` (InnScene e e2e); o oráculo do DLL
  junta na 1.ª leitura da taverna depois da chegada (o grupo comparado a cada passo, 29 ok). Teste: run.ts (chegar não junta; a
  taverna junta; reabrir não recria).
- Pilot (4 heróis, `e2e.ts --reais`): guerreiro 10/20/21; guerreira, mago e maga 10/20/21/30 (igual antes do Stand ground).
- **Piloto, 32 e 60.** A causa 5 da 32 vinha do espadachim fugir (T1: ≤ 2 bandidos) antes de o grupo chegar a (58,37). O plano agora
  deixa o Igles de posto em (63,30), no caminho dele para (71,13), desde o começo (`hold` também nos passos `go`; quem está de posto
  briga com quem chega a ALERT sem se afastar 6 células): vitória real da 32 para os 4 heróis. Na 60 a Dina vai a ≤ 3,5 de (47,69)
  (o T4 pede ≤ 4): a herói 3 passa do passo 0, mas a 60 ainda cai por morte do Igles/Dina (causas 3/4) ou do herói.
- Vitórias reais agora: guerreiro 10/20/21/32; guerreira, mago e maga 10/20/21/30/32.
- Não medido: herói forte no meio da campanha no original (não há save de jogo real; os derivados levam o herói do New Game; a vitória
  do original só enche vida e mana). Pede um save de jogo real (31/41) ou uma sessão longa de jogo pelo harness.
- e2e: o item mais barato por estágio só se compra na cidade de menor id (como as outras compras); a recarga volta à cidade do save e
  visitava as cidades em outra ordem, e a compra de uma mudava o teto das poções da outra (mago/maga no estágio 90).

## F6: fechamento (05/12)
**Conferido contra o original** (o que dá para medir):
- Estado da campanha contra o Scenario.dll rodando (`dll_oracle.ts`, 20 traços: 4 heróis × 2 finais diligentes + 12 descuidados,
  até o estágio 120): vars (recompensas e efeitos de conclusão), locais do mapa na ordem, local atual, lojas (máscaras, mín./máx.),
  frequentadores das tavernas, vídeos e o grupo a cada passo — iguais em todos os passos.
- Regras do exe portadas e medidas: estoque (Shop_Generate 0x522767), troca de mapa da vitória (0x4ebd5f: herói, Igles e Dina
  levam registro, corpo e mochila; mercenários saem), começo da missão em Stand ground (0x4f312a/0x4f36c0, medido), Igles na
  abertura da taverna (0x48b885, medido).
- Fluxo inteiro (e2e): 4 heróis × 2 finais, 36 missões, recarga do save em cada ponto de salvamento com resultado idêntico.
- Vitórias reais (piloto que só dá ordens): guerreiro 10/20/21/32; guerreira, mago e maga 10/20/21/30/32.

**Em aberto** (o piloto para aqui; o resto da campanha segue forçado no e2e):
1. Herói forte no meio da campanha medido no original: não há save de jogo real além do começo (os de Kaarg/druidas são derivados
   do herói do New Game) e a vitória do original só enche vida e mana. Pede um save real em 31/41 ou uma sessão longa pelo harness.
2. Vitórias reais de 31 e das 40–110: caem quase todas por morte do herói ou do Igles/Dina (causas 3/4), mais a causa 5 da 52
   (o motivo por herói está na saída de `e2e.ts --reais`). Depende de (1): a força do grupo, não uma regra divergente.
3. Planos do piloto para 53 e 63–110 não escritos.
