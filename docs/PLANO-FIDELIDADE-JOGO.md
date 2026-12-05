# Plano de fidelidade do jogo inteiro (2026-10-31)

Objetivo: o jogo inteiro igual ao `allods2.exe` (não só as unidades), antes de qualquer trabalho de compressão ou multiplayer, que só
começam por decisão do usuário. Complementa `docs/ABORDAGEM-FIDELIDADE-UNIDADES.md` (comportamento das unidades), que segue como a
frente F2 abaixo.

## Regras para toda frente

1. **Comparar com o original antes de alterar.** Todo ponto (do usuário ou de um relatório) ganha evidência do original — captura,
   sonda de memória, oráculo ou o C do exe — registrada na nota antes da correção. Igual ao original → não muda, só registra.
2. **Medir antes e depois** com a ferramenta da frente; uma correção sem número de antes/depois não fecha.
3. **Uma sessão por elemento**, arquivos separados por frente (sim × apresentação) para rodar em paralelo sem conflito; o jogo real
   roda um de cada vez pela trava `scratch/refcap.lock`.
4. Cada frente termina com uma linha em `docs/GAPS.md`/`notes/` e um commit verificado; o coordenador faz o push.

## Estado de partida (levantamento de 2026-10-31)

| Elemento | Ferramenta de comparação | Estado |
|---|---|---|
| Menu, opções | cenários `menu_*`, overlay de cliques 100 % | visual verificado; a maioria das opções não tem efeito (#28) |
| Criação de personagem | 39 cenários `chargen_*` (SSIM ≥ 0,997) | verificado; mínimos e efeito da dificuldade estimados |
| Mapa global | 56 cenários `gm_*`/`globalmap*` (SSIM 0,980, overlay 100 %) | quase (texto pelo exe; a fase das bandeiras é sorteada) |
| Cidades | 95 cenários `town_*` (SSIM médio 0,985 na linha de base de 05/12; fixos 0,985, hovers 0,986, falas 0,986, cliques 0,981) | verificado (F4 fechada); overlay 100 % nas 3 cidades, Esc e falas |
| Taverna | 26 cenários `inn_*` (SSIM 0,958), `inn_ssim.py` | quase (frequentadores sorteados; cartas sem animação; `card_3` a mais em Kaarg, overlay 91,4 %; taverna dos druidas espera save) |
| Loja | 39 cenários `shop_*` (SSIM 0,964, interface 0,928), `shop_hit_compare.py` | verificado fora do estoque sorteado (#13–#16 iguais; overlay 100 %) |
| HUD da missão | 68 cenários + 10 `mfix_*` de câmera e tique fixos (vista 0,91, painel 0,98–0,998, minimapa 0,97–0,98; a ficha w5cef88 0 px no mago) | parcial (faixa de cabeças nossa #5, livro/olho #44, Tab #61; overlay de cliques da missão 99,86 %; hover 0x4180c6, seleção 0x417986, números de dano 0x45c4ea, ficha 0x4699d2/0x46aa1d, seleção que morre e o passo do cliente feitos) |
| Render do mapa | m10/m20 tela cheia (SSIM 0,90–0,95) | parcial (borda da névoa #27, ordem de desenho, altitude #26; névoa explorada 0x4582bc e o 565 feitos; anéis do relevo a conferir na m20) |
| Sprites e animação | `units_audit.ts` (regra) | regras sim; sequências quadro a quadro não conferidas |
| Comportamento/combate | tickcmp 100,0/99,9/100,0 %, golden 79,4 %, loadcmp | verificado onde portado; partida real ainda usa carregador e atributos antigos |
| Visual das magias | `fxaudit.ts` (só a regra do sprite) | **não conferido** |
| Som e música | ganchos de áudio do `a2_audio`, `audio_triggers.json` | quase; música por região suposta |
| Vídeos, créditos, fama | `vid_*`, `credits_*`, `hall_of_fame*` | parcial (vários vídeos não comparados) |
| Salvar/carregar | visuais `*_save_*`/`load_*`, ida e volta do save | interface sim; formato e conteúdo (névoa) não |
| Scripts de missão | `test:script` com hospedeiro falso | **nunca conferido contra o original rodando** |
| Fluxo da campanha | `e2e.ts`, constantes do `Scenario.dll` | parcial (44/46 vitórias forçadas no teste) |

A linha de base visual é de 18–19/10 nos dois lados; tudo que mudou depois (porta do sim, correções de 28/10 e 31/10) não foi
re-capturado. A comparação de pixels (`tools/refcap/run_all.py`) roda à mão, fora do `npm` e do CI.

## Frentes, em ordem

**Ordem decidida pelo usuário em 2026-12-02:** logo depois de fechar a F2, e antes do resto, entram as três comparações que nunca
foram feitas contra o original, uma frente por vez:
1. F5 (scripts das missões rodando no original): não depende da linha de base visual. **Fechada em 2026-12-04.**
2. F3.3 (visual das magias): capturas próprias no `a2_lab`, com relógio e sorteio fixos.
3. F3.2 (animações quadro a quadro): capturas próprias no `a2_lab`, no mesmo tique.

Depois disso seguem F0, o resto da F3 (1 e 4) e a F4, depois F6, F7 e, por último, a F8.

### F0 — Linha de base nova (1 sessão; antes de F3–F7)
Rodar de novo `run_all.py` nos dois lados (440 cenários), pôr a comparação num script `npm run visualcmp` com relatório ordenado por
gravidade, e levar as telas da missão ao overlay de cliques (`overlay/compare.py`). Pronto quando: relatório novo em
`docs/COMPARE/`, lista ordenada das divergências por elemento em `notes/visual-baseline-2026-11.md`, e o script no repo.

**Feita (2026-12-05).** Os dois lados recapturados (original 386 cenários renovados, 21 antigos; nosso 451/451), `npm run visualcmp`
(`tools/refcap/visualcmp.py`: `run_all.py` + `overlay/compare.py`, cada região no elemento do original pela árvore de janelas) com
`docs/COMPARE/visualcmp.md`, e a lista em `notes/visual-baseline-2026-12.md` (o mês do nome mudou). 407 cenários, 3104 regiões,
101 elementos. SSIM por família: criação 0,996, menu 0,991, cidade 0,985, multijogador 0,982, mapa-mundi 0,975, loja 0,964,
taverna 0,958, missão 0,912, briefing 0,361. Topo da lista: `map_view` da missão (câmera/momento), `globalmap`, `briefing_10`,
`shop_grid` (estoque sorteado), `inn_plagat`, `town_plagat`, `mp_newchar` (`mp2_dblclick_row` 0,661). Overlay 100 % em 26 de 27
telas (`inn_kaarg` 91,4 %, `card_3` a mais). A missão tem a árvore do HUD do original (`hit_regions/mission_hud.json`), mas falta o
`debugHitAt` da `MissionScene` para o overlay (frente da missão). **Feito em 05/12:** `mission_hud` 90,54 → 99,86 %.
Segunda medida (05/12, ff74fee/0a1b00a): `briefing_10` 0,361 → 0,916 (par errado: o original não tem briefing na missão 10),
mapa-múndi 0,975 → 0,980 (quebra e centragem do texto pelo exe; a 20 sem texto), multijogador 0,982 → 0,990 (sem o duplo clique =
Accept), giro do cartão da taverna com a cadência do original (31 trocas em 47 × 83 ms), overlay 100 % nas 27 telas (a árvore da
taverna de Kaarg era antiga) e as referências antigas renovadas menos as 7 da taverna dos druidas (notes/visual-baseline-2026-12.md).

### F1 — Rodadas de bugs do usuário (contínua)
Cada lista do usuário vira `notes/bugs-<data>.md` com veredito por ponto (diferente/igual ao original), em duas sessões: apresentação e
simulação. Rodada em curso: 31/10 (minimapa, saco de loot, velocidade, retrato no hover, hover nas cidades; orc/morcegos/troll da
fase 1).
Próxima rodada (05/12, primeira coisa na retomada): `notes/bugs-2026-12-05.md`, 18 pontos (trava ao equipar elmo de guerreiro no mago,
item trocado ao desequipar, cliques duplos da taverna e do boneco, Defend sem alvo, dano em cadáver, botão direito na cidade, …) e as
estratégias para a classe (matriz de interação lida do exe, invariantes de item em Node, relatório de erro no jogo, fuzzer na casca).

### F2 — Combate na partida real (sequencial; frente do sim)
O que falta para a partida iniciada pelo nosso jogo ser igual, não só a importada:
1. 9b lotes 3+: carregador até 46/46 missões com tique 0 exato (colocação, `AI_GuardLoad`, MapRec).
2. Largar `syncCombat`: atributos pelo recálculo portado 0x51366b/0x5118be a cada tique (fecha o último tique do tickcmp e é
   candidato a "troll fácil"). **Feito no passo (06/11, `notes/largar-synccombat.md`)**: o exe só recalcula em eventos, e o mundo
   também; a porta vale nas unidades do carregador. Falta largar a ponte nas unidades do motor antigo: criar o herói pelo exe e portar
   a experiência 0x513128/0x5128cb.
3. Resto da 8b: áreas de dano, Fireball, Wall of Earth, Teleport, Summon, Animate Dead, Drain Life; dano de área em estruturas (#94).
4. Corrida livre longa: episódios do original **desde o tique 0** em mais missões (não só 10 e 20), comparados sem reimportar; o
   golden ganha janelas que começam na carga.
5. Formação do grupo (#25) contra o original. Feito (2026-12-03): só o andar de grupo do exe tem formação (0x5703c0/0x57063e, byte
   [jogador+0x34]+0x1f); a opção e o script o põem pelo 0x5737ba, e a seleção anda num pacote só (0x418bc3).
Pronto quando: loadcmp 46/46, tickcmp livre ≥ 99 % em ≥ 6 missões, golden `--ci` verde e sem divergência nomeada do motor antigo.

**Estado da F2 em 2026-11-10** (`notes/largar-synccombat.md`; bateria: tickcmp `--all` e `--joins`, as 6 corridas longas, golden
`--ci`, loadcmp, test:sim, test:script):
- loadcmp 46/46 (com e sem MapRec): **cumprido**.
- golden `--ci` verde (80,75 %): **cumprido**.
- tickcmp livre ≥ 99 % em ≥ 6 missões: **6 de 6 (cumprido em 2026-12-02)**. Sem divergência na corrida livre: 10 (6 episódios longos
  + m10_start/m10_mage), 20 (m20_start), 31, 50, 70 e 110 (episódios da junção, 2400 tiques). A m110 fechou com os valores do script
  no começo do ciclo (0x57485b → 0x574899), a troca de dono pelo 0x4f0568 e o Heal do AI_Autocast repetido pela IA+0x60. A m60
  também (2026-12-02): os companheiros criados pelo exe (0x4f312a → 0x5145d1). Fora: só a m30 (2037/2400, artefato do episódio — lixo
  de pilha de 0x54e886 no Unicorn).
- Sem divergência nomeada do motor antigo: **cumprido em 2026-12-04** (itens 1–15 abaixo; medição no fim da lista). Já são porta (2026-12-03): Summon, Animate Dead, Drain Life, Teleport,
  Wall of Earth (as 29 do Spell_Apply), a fantasma das armadilhas (0x4f06ac, exe/trap.ts), o "defend" (classe 8, 0x570c84) e a
  formação (#25, 0x5703c0/0x5737ba). **Lista do que ainda passa pelo motor antigo ou é [est] na partida real** (2026-12-03, do
  menor/mais isolado ao maior; cada item sai num commit com pares e a bateria, e é riscado aqui):
  1. ~~Enxame: o pacote 0x1a ainda vai como andar~~ **feito (2026-12-03)**: o cursor de enxame (modo Swarm ou Ctrl no chão) manda o
     0x1a (cliente 0x418d78) → caso 8 do 0x4f515d → 0x5709b8 → AI_GroupCmd_Swarm2 0x57063e (comando 5, 0x572e1e); o cursor de ataque
     no chão é o andar (0x418bc3). Pares m60_swarm.
  2. ~~Ordem dos membros; a célula clicada bloqueada vai à livre mais perto~~ **feito (2026-12-03)**: a seleção sai na ordem do
     CMapWordToPtr +0x9d0 do cliente (balde `((id & 0xffff) >> 4) % 17` crescente, no balde a mais nova primeiro) e a célula do clique
     vai como está (0x417f31 só acha a linha pelo relevo). Fica [est, rede]: a ordem em que o cliente conheceu cada unidade (aqui a da
     criação no mundo) — o oráculo não a mostra (o cliente da imagem não processa pacotes).
  3. ~~Regeneração e visão fracionária do herói pelos dados~~ **feito (2026-12-03)**: as do registro — regeneração 100/50 = padrões do
     0x50ec60 (o 0x514cf2 não lê as colunas), visão = +0xa4 ÷ 256 do 0x51366b (1648, como no despejo).
  4. ~~O id 0x4f8d90~~ **feito (2026-12-03)**, e maior do que parecia: na partida real o id +4 de TODA unidade era o `nextId` do
     motor. Agora as do mapa têm 0x6000 + id do .alm (0x52b281) e as dinâmicas o menor livre do mapa de bits [0x6c9628] (exe/ids.ts:
     0x4f8d90/0x4f8cec/0x4f8d3d/0x4f8cc9), devolvido no Corpse_Decay e na saída de quem some (0x52b459); a restauração e o estado
     importado refazem o mapa pelos ids (0x52cf8d). Ids iguais aos das junções 30/31/50/60/70/110. Fica com o item 9: o saco também
     tira id do mapa de bits (Sack_Add → 0x52a780; destrutor 0x52a7fc) e o nosso saco é do motor antigo.
  5. ~~Summon/Animate Dead: o reaproveitamento de [0x672f64] vai à ponte~~ **feito (2026-12-03)**: o 1.º objeto de [0x672f64]+4 com
     +0x13c > 4 sai dos cadáveres (0x53afb0) e é refeito no lugar (sem o `new` 0x50dc2b nem o sorteio dele, sem o 0x52b22a); no
     Animate Dead pode ser o próprio corpo (um Ghost levantado de novo: os atributos vêm do objeto já refeito). O mundo tira a unidade
     desfeita e põe a nova no endereço dela (o save guarda o endereço). Pares synth_m10_reuse (8/8, com o próprio corpo). Fica
     justificado: a fantasma das armadilhas nunca lança 0x19/0x16 (as armadilhas dos mapas são 1, 2, 5, 6, 8, 0x11 e 0x17) e, se
     lançasse, o gancho não acha unidade que invoca (não é do exe). Junto: +0x148 da invocação do motor antigo = id de quem invocou (a
     chave do CMap do desgaste 0x50fc5a), não o endereço.
  6. ~~Os chamadores do script não chamam a fantasma~~ **feito (2026-12-03)**: "Cast spell to unit" (0x578440) → 0x4f0832 e "Make
     spell effect" (0x5783be) → 0x4f086f (poder 0 → 99), com o poder como short (`World.scriptCastOnUnit`/`scriptSpellEffect`). Prova:
     junção nova m96_join (400 tiques, no `tickcmp --joins`): a corrida livre bate até o T=116, com a Stone Curse só na estátua 20
     (as 21/22 têm poder 0x8000 = −32768) e o Shield/Invisibility que a 21 lança. O motor antigo petrificava as três. Fica para o
     item 11: a corrida livre da m96 diverge no T=117 nos sorteios do olhar em volta (0x56e629), num estado que o tickcmp não compara.
  7. ~~A lista [[0x6044c4]+0x7c]+0x10 (0x57a47d) e o `stepTraps`~~ **feito (2026-12-03)**: nenhum código do exe acrescenta a essa
     lista. Os únicos acessos são o construtor, o RemoveAll, o Serialize do save, o Remove do 0x5201b2 e o laço do 0x57a47d
     (`tools/re/scan_field_refs.py --ptr 0x7c --field 0x10`, mais os métodos do registro). A lista é vazia em todo estado alcançável,
     e o 0x57a47d e o 0x5201b2 andam a lista espelhada `castObjs`, vazia. O "Set trap" já ia ao MapRec (f85ed80). Saíram o `traps`/
     `stepTraps`/`addTrap` do motor antigo e os sorteios do gancho; o save antigo com `traps` migra para o 0x55ba36.
  8. ~~Efeitos que não são a lista +0x20 do exe: o veneno (`poisonTick`), os `buffs` do motor (`applyBuffs`, invisibilidade, Stone
     Curse do script) e as durações [est] dos efeitos/áreas (+0x42, +0x50; a dissipação das nuvens)~~ **feito (2026-12-03)**: os 4
     valores/ações do script que tocam os efeitos vão ao exe (`exe/script.ts`): "Spell on Tile" 0x5777d3 (a vaga `camada` da célula),
     "Spell on Unit" 0x577857 (o bit do +0x144), "Tile Spell Duration" 0x578696 (+0x50 da área da magia nas 6 vagas) e "Unit Spell
     Duration" 0x57871f (+0x42 dos efeitos da lista +0x20). Pares `tools/re/oracle/script_pairs.py` (m71/m93..m96_script: 312 + 39 + 3
     + 5; o gatilho do m96 que chamaria o 0x57871f nunca dispara, pares sintéticos). A dissipação é a do exe (SpellArea_FireExtra
     0x5189b5: fogo tira a nuvem só nas células que cobre; ramos do fogo e do veneno com os pares synth_m10_cloud: 0x5183a2 3/3,
     0x518024 4/4, 0x518833 1/1, Spell_Apply 5/5); saem `setBuffDuration`/`setAreaDuration`/`dispelledBy` e as pontes da dissipação
     do motor antigo. O teste da 95 resolvia com uma Wall of Fire só, pela dissipação [est]; no exe são três (uma por linha). Fica:
     `poisonTick`/`applyBuffs`/`stepAreas` só agem em `buffs`/`areas` do motor antigo, que na partida real não nascem (os 29 `case`
     do Spell_Apply são portados e a ponte `hookRelease` não é alcançada; as áreas espelhadas do exe são inertes no `stepAreas`):
     sobram os saves antigos, os testes do motor antigo e o buff de absorção da poção (item 12).
  9. **Fechado (2026-12-04; as etapas 2–4 abaixo e o item 12)**. Morte (Unit_Die): mochila, loja (0x5254e7/0x525f67, máscara [est]), saco (0x52acf6; o herói morto não deixa saco; o saco tira
     id do mapa de bits pelo 0x52a780, e os ids das invocadas que vêm depois dele dependem disso) e equipamento (0x512697) [est].
     Etapa 2 feita (2026-12-03): a mochila +0x7c, o saco 0x50 e o contentor [[0x6044c4]+0x7c]+8 espelhados (exe/sack.ts), com
     Sack_Add/Sack_Create/Unit_DeathLoot/"Drop all" e o Unit_Die sem gancho de mochila provados nos pares synth_m10_sack
     (exe_sacks.ts). Etapa 3 feita (2026-12-03): os itens (exe/items.ts: construtores, preços, cópias, efeitos do texto) e a loja
     (exe/shop.ts: Shop_Init/Shop_Gen, encantamento, a ordenação pelo qsort do CRT) provados nos pares synth_m10_shop (exe_shop.ts);
     o Unit_Die sem o gancho `lootItem` usa a porta. Fica justificado [est]: o comparador 0x52571c lê uma palavra da pilha não
     inicializada quando o 2.º item é poção/livro/pergaminho (o resto das chamadas de antes do qsort: CRT pow/log, a ordenação
     anterior); a porta a modela (`QsortStack`) e só o valor inicial dela, que o exe não fixa, é estimado (o da ordenação anterior).
     O item que sai da unidade feito (2026-12-03): exe/equip.ts (vtable+0x48 0x51266e/0x5108c6, 0x512697 com os lugares do corpo
     +0x20c..+0x238, item vtable+0x3c 0x527b21/0x528581/0x529392/0x523754, 0x5237c9, 0x515746), provado em 0x512697 2/2 e Unit_Die
     7/7 nos pares synth_m10_sack, sem gancho nenhum na morte (exe_combat e exe_regen). Etapa 4, 1.ª parte feita: as tabelas de
     itens do mundo (exe/itemdata.ts, de public/data/item-tables.json = tools/data/item_tables.py da data.bin) iguais ao despejo do
     exe nos 239 registros (exe_itemdata.ts) e postas no `WorldRec.data` da partida; o item pelo id (0x4fbf01/0x4fbf99, 514/514).
     2.ª parte feita (2026-12-03): a mochila +0x7c no mundo — toda unidade nasce com ela (0x50e173), o herói com a do perfil (só os
     carregados; os vestidos fora), `Unit.items` é a vista dela (ids do +0x40) e escrever nela passa pelo 0x4fbf01/Pack_AddItem/
     0x529fb6 (o item partido portado); a morte sem os ganchos `packDrop`, `lootItem`, `packCount` e `onDieHuman` (a loja do saque e
     a mochila do NPC pela porta); o dinheiro do saco com dono do .alm se perde como no 0x564072; o save guarda os itens inteiros e
     as mochilas. 3.ª parte feita (2026-12-03): o saco é o `SackRec` do exe — `World.loot` é a vista do contentor
     [[0x6044c4]+0x7c]+8 (endereço, célula, ouro +0x3c, ids da mochila +0x40, valor +0x1c); a morte sem o gancho `sackDrop` (o herói
     morto deixa saco, a bolsa `gold` do motor antigo não cai: só o ouro sorteado do modelo); pegar pelo caso 2 da 0x50f12c (0x553ab3,
     0x5539e5, o contentor, Sack_PickupAll 0x5108fa: ouro ao dono +0x3c por Cheat_CreateGold 0x516238, a mochila na da unidade, o +8 =
     0 dos itens que o Server_Event 0x282000 faz no envio) provado nos pares synth_m10_pickup (exe_sacks.ts); largar da cena, sacos
     do mapa e "Drop all" pela Sack_Add/0x578330; o save guarda os sacos (os antigos voltam pela Sack_Add). A carga dos sacos do mapa
     (0x564072) com a magia do bloco 9 feita (2026-12-03): igual ao tique 0 do original nas 25 missões com sacos (exe_mapbags.ts). As
     ações de item do script pelo exe (2026-12-03): "Add item" 0x57800b, "Remove item" 0x578066 (uma unidade da pilha), "Give item"
     0x577f8d (só passa o que quem dá tem), "Remove item from everybody" 0x5780de (um item por unidade; os sacos não) e "Give all"
     0x5785cb (sem o ouro), provadas em synth_m10_scriptitems (exe_sacks.ts). A criação nos lugares do corpo feita (2026-12-03): os
     itens pelo nome (0x528808/0x527e23/0x5273f0, 432/432 textos em exe_itemnames.ts) vestidos pela vtable+0x44 (0x510883, 0x512638 →
     0x5290cc/0x52846b/0x527a13), iguais ao tique 0 do original em arma, escudo, lugares do corpo e mochila nas 46 missões
     (exe_mapequip.ts); o herói veste os itens do perfil (o cajado inicial do mago pelo texto do 0x514f59). O gancho
     `effectsOnDie` (não é do exe) só limpa os `buffs` do motor antigo, que na partida real nascem apenas do buff de absorção da
     poção (a cena; a ordem "usar" 0x24 é do item 12), dos saves antigos e dos testes do motor antigo: sai com eles no item 12.
  10. ~~A ponte vtable+0x58 do `syncCombat` nas unidades sem `exeBase` (as do motor antigo) e o 0x50e173 com nome (Human_Create pelo
      modelo, 0x511959: NotPorted) que as criaria pelo exe.~~ **feito (2026-12-03)**: na carga, todas as unidades das 46 missões já
      nascem pela criação portada (`exeBase`); na partida faltavam os mercenários da taverna (Server_InnNpcTemplate 0x4f36c0:
      Monster_/Human_CreateByName pelo modelo, +0x14c = o id do NPC) e o "#summon" do console (Cheat_SummonUnits 0x4f89d1, a mesma
      criação), que passam a nascer pelo exe. Summon/Animate Dead já eram portados (item 5). A ponte fica só para as unidades postas
      direto por `World.spawn` (testes do motor antigo) e os caminhos do motor antigo que a partida real não alcança (`necro.ts`).
  11. ~~O pensamento do motor antigo nos modos sem tratador executado~~ **feito (2026-12-04)**: `legacyThink` (follow 0x56d638, still 0x56dafe/0x56a909),
      `heroLegacy` (guarda do herói), `pickOffensive` (AI_CasterOffensiveSpell 0x57a769) e `exeFlee` (0x56cb8c/0x56cef3); os
      adaptadores da tarefa 9 (0x56ec3f) e do pós-despacho (0x56b059/0x56acc8). **Parte A feita (2026-12-04)**: o "Follow" do script
      (comando 15 → 0x570cd5 → 0x56d638 → tarefa 0x11 0x569857) e o parado da tecla L (cliente 0x419ffd, pacote 0x12 → 0x570bde →
      0x56d572: tarefa 0x17, o `default` do despachante; o comando 0x13 do grupo → 0x57311c) pelo exe, fora do `legacyThink`. O nome
      do PLANO estava trocado: 0x56dafe/0x56a909 é a tecla P (cliente 0x419f2a, pacote 0x13: a tarefa 0x1a cata os sacos à vista pela
      lista mapa+0xa4510 de 0x559eed, só na ÚLTIMA unidade da seleção), portada e no `clientOrder` (`ClientOrder.Pickup`), mas a
      cena ainda usa a fila `PickupAllQueue` (item 12). Pares sintéticos synth_m10_follow (9 funções, replay idêntico). **Parte B**: a
      fuga por magia pelo exe — 0x56cb8c (Wimpy) e AI_WithdrawActionAlt 0x56cef3 (Teleport no ponto a visão ± 1 do centroide dos
      inimigos; sem Teleport, Invisibility em si se a unidade não tem os bits 0xc de +0x144; senão andar), no lugar dos ganchos
      `fleeTeleport`/`withdrawTeleport` e do `exeFlee`; AI_WithdrawAction 0x56ce0f saiu de `review`. Pares sintéticos synth_m10_flee
      (Teleport/Invisibility postos no livro; replay idêntico). O que sobra do motor antigo no pensamento (`heroLegacy`, o
      `pickOffensive` do `legacyThink` e o `rollProc` do golpe nas unidades fora do `exeTask`) só vale nos modos de `legacyOrder`:
      sai com o item 12.
  12. As ordens do lado humano sem `case` executado no corpus (0x4f515d; `legacyOrder`): pegar/andar perto (0x22/0x21), guarda (5),
      patrulha (0xb), recuar, vagar, usar (0x24: 0x56d22b/0x56ecbc) e magia no chão (0xd: 0x57033d). O mapa do cliente: botões 0x418a02
      (3 Guard → 0x418e51 pacote 0x17 → `case` 5 AI_GroupCmd_Guard(g, 0); 8 Recuar → 0x419e72 pacote 0x14 → `case` 2 0x570c31), cliques
      0x4175c7 (0x4190be pacote 0x1d patrulha `case` 0xb; 0x41918e 0x1f magia no chão `case` 0xd; 0x419d8e 0x21 pegar na célula `case`
      0xf: 0x553a87 → 0x56da98; 0x41a0b5 0x24 usar `case` 0x12: 0x52bfa3 → 0x56d22b), pergaminhos 0x25/0x26 (`case` 0x13/0x14).
      **Parte A feita (2026-12-04)**: Guard e Recuar pelo exe (`ClientOrder.Guard`/`Retreat`): o herói guarda pela classe 0xb
      (0x569cc9), sem o `heroLegacy`; o recuar é a classe 0x16 (0x56da4f: AI_FleeAction a cada pensamento), sem a célula de fuga e a
      suspensão do `PartyControl` [est]. Pares sintéticos synth_m10_groupcmds das funções de grupo escritas sem prova: 0x5709d9,
      0x570aba, 0x570c31, 0x570d26, 0x5708ff, 0x57026e, 0x56d4ba, 0x56da4f, 0x56d6b7 (replay idêntico).
      **Parte B, magia no chão feita (2026-12-04)**: `ClientOrder.CastGround` (0xd) com 0x51941a (coluna 4 da definição == 2) sobre a
      última magia achada na seleção, 0x57033d e 0x56d446 (classe 0xe: AI_TeleportCast no pensamento); a ordem "cast" sem alvo saiu do
      `legacyOrder`. A ordem apresentada acaba no começo da magia (como a na unidade). Pares sintéticos synth_m10_groundcast (replay
      idêntico). **Parte C, pegar na célula feita (2026-12-04)**: `ClientOrder.PickupAt` (0xf): 0x553a87 o saco da célula; com ele, a
      mochila +0x1c (índice de inserção) = o +0xe do pacote (o +0xe4 da unidade do cliente: só o construtor 0x45fa00 o escreve, 0 [est])
      e 0x56da98 (classe 2: 0x56c8da anda até a célula e põe IA+8 = 7; 0x56ea24 a ação 2; o caso 2 da máquina recolhe; 0x56dbc6). A
      ordem "pickup" saiu do `legacyOrder`; sai o `autoPickup` do motor antigo (o herói recolhia ao pisar no saco; o original não: pares
      synth_m10_pickcell, o herói parado na célula do saco de t120 a t130). Pares sintéticos synth_m10_pickcell (replay igual, salvo o
      EDX de saída do ramo curto de 0x56ea24). **Tecla P feita (2026-12-04)**: a ordem "pickupAll" (pacote 0x13 → 0x56dafe, classe 0x1a:
      0x56a909 escolhe o saco a cada pensamento, a tarefa 0xc 0x56eb2d anda e pega; sem saco à vista Stand ground); sai a fila
      `PickupAllQueue` da cena (vizinho mais próximo [est]). Pares synth_m10_pickcell (0x56eb2d 24/24). Restam usar (0x56d22b,
      0x56ecbc) e os pergaminhos (0x13/0x14). **Patrulha feita (2026-12-04)**: a ordem "patrol" do lado humano (só o estado importado a
      dá: tools/refcap, import_state) pelo `case` 0xb (pacote 0x1d → 0x570d26 → 0x56d6b7, classe 0xa: AI_Task_Patrol no pensamento), fora
      do `legacyOrder`; a lista [A, B] e o ponto corrente importados por cima. Golden: m20_mage_s401 (24613) com as posições iguais ao
      original quadro a quadro de T=720 em diante; resta o `target` que o diff_window tira da ordem (o original mantém o alvo de IA na
      classe 0xa). Resta vagar (`roam`; sem ordem no cliente, sai na D3h) e usar (parte D: plano D0–D3).
      **Parte D0 feita (2026-12-04)**: a carga dos objetos de estrutura pelo exe (exe/structs.ts): 0x561422 (a classe pelo tipo; a placa
      0x46..0x4b com +0x6c = quantas das `actionIndex` primeiras ações do script têm tipo < 0x10002; o dono +0x14 por 0x51680d; +8 = id
      do .alm, +4 = id + 0x6000 e a lista [[0x6044c4]+0x7c]+0 por 0x52c1be), 0x51fd8c/0x51ff33 (a linha de Buildings de data.bin, colunas
      em structures.json `db`: +0xe, +0x3c, +0x40, +0x42/+0x44, +0x48, +0x60/+0x61, +0x64, +0x68; a ponte de tamanho variável com +0x64 = 0
      e +0x68 = −1), 0x5672c0 (placa, vtable 0x5d1228) e a colocação 0x5599df/0x559890, que substitui a montagem das estruturas da `Grid`
      em mapbuild.ts (o MapRec parte do bloqueio de antes delas, `Grid.block0`). A vida sai do exe: a máxima, ou 0 se o .alm diz 0 (a
      porcentagem da `Grid` saiu). Prova: o despejo da carga ganhou os objetos (`exe.struct_objs`, load_mission.py) e o loadcmp os
      compara campo a campo (`est.*`: 1721 objetos, 13 placas, 11 pontes) — 46/46. Loja (0x520ee6) e taverna (0x52f635) só no estado do
      objeto, em `review`: nenhuma das 46 missões as tem; os sub-objetos (0x522289, os contentores da taverna) e o objeto das missões da
      taverna (0x57e5b0, lista 0x68d360) ficam para a D3.
      **Parte D1 feita (2026-12-04)**: usar alavancas e placas pelo exe. O pacote 0x24 é o `ClientOrder.Use` (`case` 0x12 de 0x4f515d:
      0x52bfa3 acha a estrutura pelo id do servidor +4, sem ela só o log; 0x56d22b põe a classe 0xf, IA+0x68 = a estrutura, IA+0xa = a
      célula e IA+0x14 = o alcance pela largura 0x55f950); no pensamento a classe 0xf é 0x56af23 (IA+8 = 0xf); no despachante a tarefa
      0xf é 0x56ecbc (Unit_WalkNear até a estrutura, ação 0xf); o caso 0xf da máquina 0x50f12c usa a 1.ª estrutura da lista a Chebyshev
      < 3 de (x − 1, y − 1) (0x52c129 → 0x52bfe7): loja/taverna mandam pacotes do cliente (0x83/0x84, D3), a placa chama a ação do script
      +0x6c (0x574f3f: o motor do script, gancho `scriptAction`), os tipos 0x1c/0x1d/0x4c/0x4d alternam a vida +0x42 (0 ↔ 1; 0x503672 é
      do cliente), o modo de jogo 4 (rede) fica de fora e as fontes (0x522fab) são a D2 (NotPorted: a unidade para). Saem do host
      `buildingHp`/`structOrder`/`useTarget`/`useFrom`/`areaHitStructures`/`switchNear` (a vida da estrutura é a do objeto do exe: o
      "Health of building" do script lê +0x42 cru) e da cena `WalkThenUse`/`useSwitch` (clique na alavanca e na placa = a ordem "use");
      mission/interact.ts fica só com `switchAtCell`. Prova: pares sintéticos (tools/re/oracle/synth_use.py: m93–96 alavancas 2 e 3 liga
      e desliga, um id sem estrutura, m10 a placa) — 0x52bfa3/0x52bfe7/0x52c129/0x56d22b/0x56af23 100 % (exe_tasks.ts), 0x56ecbc 151/151
      e 91/91 (exe_walkaction.ts), 0x50f12c caso 0xf 1/1 (m10) e 4/4 (m96; o resto em gancho pelo laço dos efeitos 0x50ee14). Tickcmp:
      o despejo por tique ganhou a vida das estruturas (`exe.sh`, id do .alm → +0x42, só as que mudam), o tick_compare a compara
      (`sh|<id>`) e o importador liga o endereço do original ao objeto nosso da mesma célula (OccRec+0xc e IA+0x68) e põe a ordem "use"
      na classe 0xf; episódios novos m94_use (o herói usa a alavanca 2 em T=514 e morre depois: 1.ª divergência livre em T=149, rng, a
      mesma família da m96_join) e m10_use (a placa duas vezes: nenhuma divergência, com e sem ressincronização), por join_episode.py
      `--use`. [est] a máscara de rede +0x18 que 0x503672 escreve na estrutura (cliente, não espelhada).
      **Parte D2 feita (2026-12-04)**: as fontes. Antes, um NotPorted na máquina não derrubava a cena (World.machine o pega: a unidade
      para, um aviso por endereço e a ordem vira nenhuma); agora o caso 0xf de 0x50f12c não tem mais NotPorted alcançável (só o modo de
      jogo 4, rede). Fonte 0xf (cura) ou 0x10 (mana) com vida > 0: vida − 1 (0x503672 do cliente), `new` 0x54 + 0x522fab("Potion Big
      Healing"/"Potion Big Mana", já portada) e vt+0x44 da unidade (0x510883 monstro, 0x512638 humano/herói) → vt+0x38 do item mágico
      0x523613 (beber: com a unidade viva, cada efeito da lista +0x20 ganha +0x3d |= 8 se 0 e roda o vt+0x3c do efeito, 0x51ce12 ou
      0x51e65b; depois vt+0x5c da unidade, 0x51754d no humano/herói = +0x1c = ftol(soma(+0x23c[1..5]) × 0.01) pelo x87 do assembly,
      0x5423c0 no monstro só lê; o perfil 0x4e9e97 é stub; o item é apagado). A regeneração: no tique de segundo, depois do
      World_SecondTick, 0x4f0548 → 0x52c17c (vt+0x14 de cada estrutura da lista) → 0x520137 nos prédios e placas: +1 de vida nas fontes
      quando [0x6044c4] % 60 == 0 e 0 ≤ vida < máx. Cliente: o cursor de usar vem da flag 0x800 de 0x4180c6 (def +0x8c = "Usable" em
      structures.reg; export_structures.py grava `usable`, 32 tipos) e o clique numa estrutura usável que não é alavanca nem placa dá a
      ordem "use". Prova: pares synth_m40_use (synth_use.py `--missions 40`, herói com 40 de vida, fonte 33 três goles e uma seca) —
      0x512638 3/3, 0x523613 3/3, 0x51754d 3/3, 0x50f12c 14/14 (exe_combat.ts), 0x52c17c 540/540 e 0x520137 28080/28080 (exe_tasks.ts);
      no jogo (m40) o herói bebe na fonte 33 (vida 62 → 142, o máximo; a fonte 3 → 2 e volta a 3 no tique 973). [est] loja (0x52106d) e
      taverna (0x534011) no vt+0x14 são no-op até a D3; 0x52a8f3 (sacos, o resto de 0x4f0548) não portada; o retângulo do clique e do
      cursor nas estruturas usáveis (pegada do objeto + linhas acima pela altura do sprite); a fonte de mana (0x10) só pela identidade do
      código (nenhum gole de mana nos pares).
      **Parte D3 feita (2026-12-04)**: a loja e a taverna. Onde rodam no nosso jogo: nenhuma missão tem loja nem taverna como
      estrutura; a loja da cidade do jogo de um jogador é a loja ESTÁTICA 0x68ff30 (0x520d21 no início do processo; 0x4f3cad a devolve
      quando o servidor está na cidade, +0x1a4 ≠ 0), gerada pela mensagem 0x3f (0x521083) na chegada à cidade e no início/carga; a
      taverna da cidade não é estrutura (DLL + 0x4f312a; 0x4f3d14 não tem a estática) e o objeto das missões da taverna (0x57e5b0, lista
      0x68d360) só nasce na carga de uma estrutura de taverna. Portado (exe/shop.ts): o objeto da loja (CShop 0x98 B: 0x522289, as 4
      prateleiras 1..4, +0x90 = dono+0xc0, +0x94 = dono), 0x52272e/0x5218c0 (esvaziar), 0x522767 Shop_Generate (só sem clientes;
      configuração do DLL ord 15 [0x627474] — no jogo o estado da campanha — ou do dono +0x70 no multijogador; Shop_Init + Shop_Gen
      por prateleira e +0x4d = número da prateleira), 0x522d70, 0x522cca Shop_MultiplayerRegen e 0x52106d (vtable+0x14 da loja: nada
      com [0x6044c4]+0x74 = 0), 0x521083 (0x3f); a estrutura de loja (0x520ee6) ganha o objeto; a vtable+0x14 da taverna 0x534011 com
      as duas listas espelhadas vazias (+0x6c missões, +0xa8 unidades; 0x52f8e2 e 0x52e34c NotPorted se alguma tiver algo). A loja
      da cidade (ShopScene) usa a porta (campaign/shops.ts `generateStockExe`, com data/item-tables.json e data/spells.json; o gerador
      antigo fica só sem elas) e, como a entrada 0x5228c1, gera de novo quando a prateleira 0 está vazia. Prova: pares sintéticos
      synth_m10_townshop (tools/re/oracle/synth_townshop.py: o objeto novo, 4 configurações do DLL por um esboço em [0x627474], com
      cliente, a marca, o multijogador com a configuração do dono e a 0x3f na loja estática) — 0x522289 1/1, 0x5218c0 32/32, 0x52272e
      8/8, 0x522767 8/8, 0x522d70 3/3, 0x522cca 3/3, 0x521083 1/1 (exe_shop.ts); campaign run.ts §5c; no jogo a loja de Plagat
      mostra o estoque da porta (57/40/4/20 itens distintos, escudos no topo). [est] o rand() da cidade (o original o semeia pelo
      relógio; aqui save + cidade + chave); o encantamento dos itens das prateleiras mágicas não passa para o inventário da cidade
      (só ids: os de mesmo id se juntam); o estoque guardado no save e reposto pela chave (estágio, missões vencidas, configuração), não
      a cada chegada; no arnês, o +0xe do item novo, os bytes +0x54/+0x55/+0x6c/+0x6d da arma nova e o +4 do efeito copiado vêm do
      heap (nenhum construtor os escreve; a cópia os leva). Não portado (próximo): as sessões dos clientes (0x5224e7/0x52195e,
      0x52218b, 0x521f3a) e comprar/vender/sair pelos pacotes 0x22/0x33/0x34/0x35/0x36 (0x522a71, 0x522ab2, 0x522af3, 0x522b50,
      0x522baf, 0x522c18, 0x522c75, 0x522936, 0x52151c, 0x521d4c) — a ShopScene ainda compra e vende pelo `takeFromStock`/`putInStock`.
      **D3b, parte 1 (2026-12-04)**: o item encantado não se junta mais. A chave do item no inventário, no equipamento e no save
      (sim/itemkey.ts) é o id +0x40 e, na arma/armadura/escudo com efeitos na lista +0x20, "id#m<tipo>.<valor>.<bits>_…$<preço>":
      cada instância encantada da loja é um item à parte (os 20 cajados de Plagat são 20 itens, preços próprios), como no exe; a
      mochila da missão a recria com os efeitos e o preço da vtable+0x4c (`packSetIds`/`packIds`, `itemFromKey`/`itemKey`; na
      mochila o item com efeitos não empilha, 0x5234c2/0x529ae2) e as definições (items.json, catálogo da cidade) caem no id base. O
      livro guarda a magia ("id#magia": o efeito 0x2a e o preço da coluna 0x15, como 0x524e31) e a condição "unit has item" do script
      compara só o id (host.ts `hasItemId`). [est] os atributos do herói na missão (heroStats) ainda vêm do items.json do id base: o
      efeito do encantamento do item vestido não entra.
      **D3b, parte 2 (2026-12-04)**: as sessões dos clientes e a compra/venda pelo exe (sim/exe/shopsession.ts). Portados: a sessão
      0x52195e (0xa0 B: 4 vistas, a mesa +0x78, o cliente +0x74, a loja +0x9c) e o destrutor 0x521a12, 0x5224e7 (as vistas com os
      itens não esgotados, +0x4c +1), 0x52218b, 0x52269b/0x5226f5, 0x521f3a (envios: só o +8 = 0 dos itens), 0x522470, 0x5228c1
      (entrar; gera com a prateleira 1 vazia), 0x522936 (sair: os esgotados sem vista saem, 0x52182c), 0x521fd1/0x5217a2/0x529c96
      (prateleira ↔ mesa: o tirado é uma cópia, o da prateleira fica mesmo esgotado), 0x521c29 (comprar: na ordem da mesa até faltar
      ouro), 0x521ae3 (vender: ⌊quantidade × preço × 0,5 + 0,5⌋, x87 com 0x5d0828), Shop_SellToShopkeeper 0x521d4c (a prateleira
      pelo +0x4d ou pela máscara) e 0x52151c, 0x5220d9 (devolver a mesa), os métodos da loja 0x522a71/0x522ab2/0x522af3/0x522b50/
      0x522baf/0x522c18/0x522c75 e os da estrutura 0x521099/0x5210c9/0x52110b/0x52112f/0x52115f/0x52117b/0x521197/0x5211bb/0x5211d7
      (os três "Statistics" do Ghidra), e a parte da loja dos pacotes 0x22/0x32..0x36 de 0x4f515d. Pares synth_m10_townsess
      (synth_townsess.py: o herói de m10 entra na loja estática pelo despachante, move, compra, vende, devolve e sai): 29 funções,
      todas iguais (0x52269b 24/24, 0x5226f5 22/22, 0x521f3a 12/12, 0x522baf 11/11, 0x521fd1 10/10, 0x529c96 10/10, …). A ShopScene
      não usa mais `takeFromStock`/`putInStock` com as tabelas do exe: campaign/townshop.ts abre a sessão do herói (unidade substituta
      com o jogador, o ouro e a mochila = o inventário) e a cena manda os pacotes e lê as vistas, a mesa, a mochila e o ouro; o
      estoque salvo é o das prateleiras do exe (no jogo: comprar o broquel por 3 e vender a espada por 13 = ⌊25 × 0,5 + 0,5⌋, a
      espada entra na pilha da prateleira 2 e tudo persiste ao sair e entrar). [est] a cola do pacote 0x22 dentro do despachante
      (de/para mochila e mesa) não tem par próprio (as funções que ela chama têm); o herói substituto não tem os campos de carga do
      herói (+0x92 = 0x7fff); vestir/tirar na loja segue fora do exe (pacote 0x22 com o corpo, 1); o cliente não mostra o esgotado.
      **D3c (2026-12-04)**: o corpo e o chão do pacote 0x22. Na ShopScene nenhum NotPorted era alcançável (a cena só mandava 5..8 → 4,
      2 → 4, 4 → 2 e 4 → 5; vestir era fora do exe). Portado o `case` 0x22 inteiro de 0x4f515d (shopsession.ts `packetItemMove`):
      de 3 (a ordem de pegar: o saco da célula da unidade 0x553ab3, mochila +0x1c = a posição de destino, tarefa +0x50 = 2; sem saco só
      o registro), de 1 (o corpo: posição + 1 = 1 arma +0x74, 2 escudo +0x78, 3..12 o lugar +0x208 com a vtable+0x30; vtable+0x48), para
      1 (mochila +0x1c = a posição de origem, vtable+0x40 = 0x512573 `unitVt40`, o que volta à mochila na posição de origem, 0x50f065)
      e para 3 (mochila nova 0x5299b3 + Pack_AddItem, Sack_Create na célula do pacote se a ≤ 2 da unidade nos dois eixos, senão na
      dela); o perfil 0x4e9e97 só age no multijogador. Pares diretos do despachante (synth_townsess.py: o herói de m10 tira e veste a
      arma e as armaduras, corpo → corpo, veste o que comprou, larga na célula, a 2 e longe, a arma vestida para o chão, a ordem de
      pegar com e sem saco): 0x4f515d (pacote 0x22) 39/39 — também a cola de/para mochila e mesa da D3b. A loja usa o herói da
      criação portada (mission/setup.ts `createHeroRec` no mundo da loja, com os vestidos e os campos de carga): vestir e tirar na
      ShopScene são o pacote 0x22 com o corpo e o equipamento sai do corpo do exe (o que não serve volta à mochila; no jogo: o mago
      compra o cajado encantado 33037#m41.131077.0$806, veste, o inicial vai para a mochila; a adaga é recusada; na m10 o herói tem a
      Ice Missile 2 do cajado). Sem unit-templates.json o substituto [est] da D3b continua. Save antigo (ids comuns): o inventário e
      o vestido entram e saem da loja iguais (campaign run.ts §5e); o estoque "exe1" (b730565, encantados juntos) é gerado de novo
      ("exe2"). Encantados no herói: `createHeroRec` cria o vestido encantado pela chave (as cargas pela vtable+0x40), `heroSpells`
      tira a magia da arma do "castSpell" da chave (+0x40 magia, +0x42 poder) e `heroStats` (a ficha fora da missão) soma os efeitos da
      chave pelos nomes da tabela 0x5f8f50 [est]; o sprite, a boneca e o peso usam o id base.
      **D3d (2026-12-04)**: o inventário da missão pelo pacote 0x22. Com o herói do exe (`exeBase`), mission/inventory.ts manda os
      movimentos ao servidor portado (`World.clientItemMove` → `packetItemMove`): mochila → mochila (2 → 2), vestir (2 → 1, o lugar
      pelo vtable+0x40; o que não serve fica na mochila e a barra avisa), tirar (1 → 2 na posição largada, 0x7fff sem posição), largar
      da mochila ou do corpo no mapa (2 → 3 e 1 → 3, a célula do cursor; a ≤ 2 da unidade o saco nasce lá, senão na célula dela). A
      mochila e o vestido da cena saem do registro (`pull`: sim/itemkey.ts `packEntries` pela lista +0x7c, `unitBody` por +0x74/+0x78/
      +0x208) e a ficha é recalculada no lugar (setup.ts `refreshHero(..., rebuild = false)` → `recomputeHero`/`heroSpells`, sem
      recriar o registro). Pegar continua a ordem de clique no saco (Sack_PickupAll, já portada). A ficha do herói na cidade
      (town/herosheet.ts) usa `createHeroRec(...).stats` no mundo da loja (com os efeitos dos vestidos do exe); sem
      unit-templates.json/item-tables.json fica o `heroStats`. No jogo (m10, guerreiro): o elmo arrastado à boneca veste (defesa 24 →
      30), a poção largada a 1 célula cria o saco na célula do cursor, o elmo arrastado da boneca ao chão perto cai na célula do herói
      (defesa 24, peso 14,4 → 12,2), e os dois sacos voltam à mochila no clique (poção ×2 de novo). inventory_test: 33 ok. [est] a
      célula enviada é a do cursor (o cliente original não foi conferido); beber poção segue no TS (`inv.take`) com o registro recriado,
      e `syncItems` (itens dados pelo script) também recria; a ordem de pegar do pacote 0x22 (de 3) não tem janela na cena.
      **D3e (2026-12-04)**: o cliente conferido no exe. (a) A célula: o pacote 0x22 do cliente é 0x41a20c (de, posição, para, posição,
      quantos; +0x9cc/+0x138), e o soltar no mapa é 0x40c5d1 (vtable da vista): para 3 vai a célula da unidade da mochila (+0x138: +0x38/
      +0x3c), ou a da unidade sob o cursor (+0x994) se ela é CUnit (0x5cd410) com o bit 1 de +0x1b8 (os modelos humanos 0x20..0x3f,
      0x46a0cd) e está a < 3 nos dois eixos; nunca a célula do chão sob o cursor (o item com id −1, o ouro, vai pelo pacote 0x23 0x41a6cd).
      A cena manda isso (`dropCell`; o humano = registro que não é 0x5d0eb0 [est]). No jogo (m10, maga): a poção solta em (12,39) cai no
      saco da célula do herói (11,41). (b) Não há janela do saco no chão: as listas de itens do cliente (base 0x5ce8c8, vtable+0xa8 =
      o tipo: −1, 2 a mochila 0x4a42d0/0x4b6770, 5.. as prateleiras 0x4b66e0) não têm o tipo 3, e o único que manda 0x22 de 3 seria
      o arrasto de uma lista de tipo 3; pegar é a ordem do pacote 3 (Pickup/PickupAt, já portadas) — nada a ligar. (c) Beber: o soltar
      na boneca 0x4b028d manda o item usável sem 0x10 (+8 & 0x11 = 1: a poção) ao corpo com 1 da pilha (o pergaminho, 0x11, abre o
      lançamento 0x4c7143; o que se veste, +8 & 1 = 0, vai ao lugar); o servidor (0x512573 → vtable+0x38 0x523613) aplica os efeitos
      (`payloadApply`: cura, mana, +1 nos atributos +0x84..+0x8a, as regenerações e a proteção da lista +0x20) e destrói o item. A cena
      bebe assim (`drinkFromPack`, o clique direito, o duplo, a tecla H e a poção solta na boneca, que antes só avisava "Right-click the
      item to use it", texto que não está no exe); os atributos voltam do registro para a ficha; sai a espera de 1,5 s entre poções
      ("You cannot drink another potion yet" também não está no exe). As 13 poções bebidas pelo pacote sem NotPorted em 70 s de jogo.
      No jogo: a poção solta na boneca leva a vida de 5 a 30/30 e a pilha de 2 a 1. (d) `syncItems`: com o herói do exe a mochila já é
      a do registro (Pack_AddItem dos sacos, do script e do console): a vista é recalculada dele (`refreshHero` sem recriar; no jogo o
      saco recolhido mantém o mesmo registro). inventory_test: 36 ok. [est] o bit 1 de +0x1b8 lido como "registro humano"; os bits +8
      do item no cliente vêm do pacote e de uma tabela (0x4387b2), lidos como "usável"/"pergaminho" pelo tipo da poção; a cena não
      mostra mais o número sobre o herói ao beber (o motor antigo mostrava; o original não foi conferido).
      **D3f (2026-12-04)**: (1) O número ao beber, conferido no cliente: o dano voando é só o comando 0x73 (g_400000, "Take damage"),
      com a opção +0xabc ligada e a vida nova menor que a antiga (+0x104); a cura não mostra número. Fica fora (a cena não o põe ao
      beber). O "+N" do evento "heal" da magia Heal/Drain da cena também não é do original (não mexido). (2) Pergaminhos pelos pacotes
      0x25/0x26 (`case` 0x13/0x14 de 0x4f515d, `ClientOrder.ScrollAtUnit`/`ScrollGround`, +0x10 = a posição na mochila): a última unidade
      da seleção fora da ação 0x10 tira o item da mochila (0x529fb6, 1 da pilha) para +0x68; o 1.º efeito tem de ser 0x29 (castSpell);
      a magia nasce do item (new 0x14 + 0x51906d com o id +0x40 e Spell_Instance com o poder +0x42), +0x44 = ela; na unidade 0x5702be,
      no chão 0x57033d se 0x51941a (senão o item volta, 0x529ae2). No fim do lançamento (0x50f12c) o item da classe 0xe e a magia são
      apagados; 0x510745 (ramo do item em uso) devolve o item à mochila (Pack_AddItem) se a ordem muda antes. A instância do pergaminho
      não entra no livro (`World.bookSpells` sem as `scroll:*`: antes elas iam ao livro com o poder de quem lança); a tarefa 8/9 e
      IA+0x30 do pacote não são reescritas pelo motor antigo; a apresentação acha a `scroll:*` pela magia (`WorldRec.itemSpells`, fora do
      exe). O cliente: soltar o pergaminho na boneca (0x4b028d → 0x4c7143: +0x68 = a posição, +0x64 = a magia − 1) abre o modo de lançar
      (0x418a02, 10) — a cena faz isso pela boneca também. No jogo (m10, guerreiro): Fire Arrow do pergaminho no inimigo 13 (tipo 75) a 3 células, a pilha
      2 → 1 na ordem, a vida 30 → 6, o item e a magia apagados. (3) Ouro pelo pacote 0x23 (`case` 0x23, shopsession.ts
      `packetDropGold`): o OK da janela "Drop money" (cliente 0x4411a2) manda a quantia e a célula da unidade do cliente; o servidor
      confere 1 ≤ quantia ≤ +0x3c do jogador, tira e faz Sack_Add (sem mochila, do herói) na célula do pacote a < 3 da unidade, senão
      na dela. Sem o texto "Dropped … gold" (não está no jogo). No jogo: 100 → 70 e o saco de 30 na célula do herói. (4) Sai o caminho
      antigo da poção e do pergaminho na cena (a espera de 1,5 s, `potionFx`/`potionReady` no save, o `inv.take` ao beber e ao lançar,
      o texto "Right-click the item to use it"): sem o herói da criação portada a poção e o pergaminho não são usáveis. inventory_test:
      44 ok. Os pilotos (sim/test/pilot.ts `castAt`/`castOn`) lançam com um pergaminho de verdade na mochila ("Add item" 3589 + magia,
      o poder no +0x42), não mais com a `scroll:*` sem item. [est] o +0x3c do jogador é posto no ouro da cena
      (trazido + recolhido) antes do pacote 0x23; a 1.ª unidade do jogador é o herói; os `case` 0x13/0x14/0x23
      e o ramo do item de 0x510745 e de 0x50f12c sem par próprio; o som de largar o ouro.
      **D3g (2026-12-04)**: (1) Pares sintéticos pelo despachante (tools/re/oracle/synth_scroll.py → synth_m10_scroll, m10_mage_s102
      no tique 200: a maga com pergaminhos Heal ×3, Fire Ball e Fire Arrow, +0x3c = 100 e a lista de efeitos vazia; os pacotes pelo
      envio do cliente 0x50164f): 0x4f515d 9/9 (0x25 Heal na própria maga, 0x26 Fire Arrow no chão (não é de chão: o item volta) e
      Fire Ball a 3 células, 0x23 com 30 na célula, 5 a 2, 5 a 5, 500 e 0), 0x510745 5/5 (com o ramo do item: a ordem de andar no
      início do lançamento devolve o item e apaga a magia), 0x50f12c 154/154 (o fim do lançamento com o item da classe 0xe);
      `--verify 10` refaz as chamadas idênticas. O registro do despachante leva "pkt"/"unit"/"target" e o teste (exe_shop.ts) passa
      por ele antes do dll_cfg.json: o par roda sozinho num checkout limpo com refs/. Nenhum erro do porte; no arnês: o grupo novo
      (0x52b06f: 3 `new`) e a magia do item achada por `itemSpells`. Achado: o original cai se a ordem muda no tique em que o lançamento
      do pergaminho começa (+0x68 e +0x64 postos, ação 0): 0x510745 apaga a magia e, no mesmo tique, Spell_SpendMana 0x519998 lê a
      magia nula (EIP 0x5199ba); o cenário termina aí (o que o porte faz nesse tique não foi conferido) [est]. (2) O número voando é a regra do 0x73: a cena
      tira o "+N" do evento "heal" (Heal/Drain), o "miss" e o número do evento "hit"; `MissionScene.flyingHp` mostra a queda da vida
      (antiga − nova) só quando a vida nova é menor que a vista antes (+0x104 do cliente), e a vista é sempre posta na nova. [est] a
      soma por tique (o cliente recebe um 0x73 por mudança), a cor única (o original usa 3 cores pela fração da vida: ≥ ½, < ½, < ¼) e
      o lado do deslocamento (unidade do cliente ou não); a opção +0xabc é tida como ligada. (3) O +0x3c do jogador é o ouro da missão:
      `World.money[p]` lê e escreve o `f3c` do registro do jogador do exe (quando existe; senão a lista), a missão entra com o ouro da
      ficha (no original o +0x3c é 1000 no tique 0 de m10_mage_s102, m10_start_s1 e m20_start_s203, o ouro da criação), recolher
      (Sack_PickupAll → Cheat_CreateGold), "Give money" do script (0x57830f) e o console somam nele, largar é o pacote 0x23 direto
      (sai a sincronia da cena), a HUD mostra ele e ao sair ele volta à ficha; o save leva-o em `world.money` (uiState.goldStore = 1;
      saves antigos somam o ouro da ficha). inventory_test: 48 ok.
      **D3h (2026-12-04)**: (1) No jogo (m10, guerreiro novo com 1000): a HUD mostra 1,000; "Drop money" larga e o saco fica na
      célula do herói (970 + 30 = 1000 no chão, 0 na mochila); o clique no saco recolhe e volta a 1000; o golpe no Bone Snake mostra
      "12" (30 → 18); o pergaminho de Heal no herói (71 → 103) não mostra número. (2) A ordem nova no tique em que o lançamento do
      pergaminho começa (o original cai): o porte deixava a unidade presa na ação 0xd, fase 0, com a magia +0x64 = 0 (0x519998 sem
      magia → 0, e a fase 0 de novo a cada tique). Agora (action.ts, fase 0 de 3/0xd/0xe) sem magia a sub-ação é solta como no fim da
      espera (+0x136 = 1) e o despachante segue a ordem nova; o pergaminho já voltou à mochila em 0x510745 [est: o original cai].
      inventory_test: o tique 13, sem exceção, pilha 2, alvo intacto, o herói chega à célula da ordem. (3) O 0x73 no cliente
      (0x4128cd..0x412a07): as 3 cores pela fração da vida são calculadas e não usadas (0x4129e5 empurra 0 como cor); 0x45c4ea pega a
      rampa do dono, 0x61fac8 + (jogador +0xc) × 0x20 (as 16 rampas de graphics/units/humans/human.pal, entradas 15..8, carregadas em
      g_470000); +0x18 = a unidade não é do jogador do cliente; nasce em (unidade +100 ± 16 × vtable+0x20, unidade +0x68 − +0x6c −
      0x30 × vtable+0x20) e anda (0x45c67b, a cada quadro do cliente 0x45c7c5) x + 1 (do jogador) ou x − 1 (de outro), y − 2; vive
      1000 ms (0x45c6cd, escondido com unidade +0x7c); 0x45c801 soma no mesmo número a unidade com o mesmo selo +0x20. A cena: o
      número da unidade do jogador nasce 32 px à direita do de outro e deriva para a direita, o de outro para a esquerda (metade da
      subida). [est] a cor da rampa do dono (fica a cor única da captura), a posição de base e a velocidade da captura, o selo +0x20
      lido como o tique, o tamanho vtable+0x20 = 1. (4) Vagar (`roam`): o cliente não tem ordem de vagar (0x5708ff só é chamado pelo
      despachante do script, 0x577cee, já portado em `exeApplyGroupCmd`); a ordem "roam" do lado humano não tinha quem a desse. Saem
      a ordem, `legacyOrder`/`legacyMode`, o `legacyThink` (com `pickOffensive`/`castAt`, o gancho do pensamento em 0x56fe34) e
      `exeAutocast`/`exeIdleCasterSupport` sem chamador: todas as ordens do lado humano são o exe (`clientOrder`). Fica o `rollProc`
      para as unidades com `exeTask` falso. Com isso o item 12 fecha.
  13. Os [est] soltos do `world.ts`: o alerta dos companheiros (raio 6), a linha de visão de estruturas, o cone de ±30° do jato, o
      alvo do 0x579ddf, a colocação do "Phase in unit" (0x510089) e os ramos de lixo de pilha de 0x54e886.
      Feito: o alerta (raio 6) e o cone (±30°) saíram, os dois já sem efeito: `alertTarget`/`alertTick` não eram lidos por ninguém
      (a reação ao agressor é a do exe, IA+0x68 e os pensamentos portados) e `cone()` não tinha caminho, porque só as magias 9 (Acid
      Stream: área progressiva, 0x51806c) e 11 (Prismatic Spray: 0x519c04) são "cone" em sim/spells.ts. Golden e junções iguais aos
      da HEAD.
      **O `exeTask` e o resto do motor antigo das ordens (2026-12-04)**: as 21 leituras de `Unit.exeTask` instrumentadas (golden 117
      episódios, campanha, tickcmp --all e --joins, script, test:sim inteiro, inventário) nunca o viram falso: a sincronia dos grupos
      (`exeGroupSync`) o põe em todas as unidades antes de qualquer leitura. Saem o campo e os ramos de fora dele: o `rollProc` (a magia
      de chance no golpe: é o pensamento, 0x56acc8), `taskClass` (a classe +0x50 pela ordem [est]), a chegada/patrulha do motor antigo
      no `act`, a guarda/andar/recuar/patrulha andando pelo `walkTo` com o `fleeCell` e o `nearestEnemy`, o `patrolAdvance`, `fleeX/fleeY`;
      com eles a linha de visão de estruturas [est] (`nearestEnemy` e `hasLos`, sim/los.ts): o exe não testa linha de visão (o filtro
      0x567a16 só olha diplomacia e Invisibility). world.ts: 3760 → 3609 linhas. Golden, junções e tickcmp iguais aos da HEAD.
      **Parte B (2026-12-04)**: (1) Phase in (0x5103ae): a colocação é a 0x510089 na célula do +0x10 com raio 0 e, falhando, raio 3
      (sorteios 0x51010c/0x510134 e a varredura do quadrado); falhando as duas, a unidade fica fora (bit 8, fora do contentor) — antes
      a célula livre mais perto [est]. Teste: sim/test/portal.ts (célula livre sem sorteio; célula tomada = o 1.º sorteio livre do raio 3;
      sem lugar = continua fora). (2) O alvo do Prismatic Spray (0x579ddf): `World.prismatic` saiu — nunca alcançado (instrumentado na
      bateria): Spell_Release 0x519d7f manda a magia a 0x519c04 (portado com 0x579ddf, pares m110_prism/synth_m10_prism), não a
      Spell_Apply. (3) Lixo de pilha do backtrace (0x54e58c/0x54e886): o 1.º passo sem vizinho soma a (x, y) os bytes de [ebp-0xc]/
      [ebp-0x10], que são esp0−40/esp0−44 do 0x54d76e, escritos pela última chamada que desceu até lá: o anel 0x5585f4 (o último
      candidato e o achado), a aproximação 0x557f08 ([ebp-0x18] = x do alvo − lado, [ebp-0x1c] = y achado), o envio 0x5052d2 (0x92 e o
      retorno 0x5052f2), 0x55f3e0 com o bit 0x20 (0 e o balde), o ramo de alcance (Δx/Δy de 0x556f56, ou o índice e o retorno de
      0x51c391). Com isso sai o limite do destino à área útil no `case "move"` [est] (a fuga de 0x5728fa para IA+0x9c = 0): a m30_join
      deixa de divergir (2037 → nenhum). Prova: fuzz_wave.py no Unicorn com o 0x5052d2 de verdade (só o envio 0x505347 é stub) 800/800
      (os 4 casos antes "indefinidos" iguais) e o modo `--far` (alvo fora da área útil) 352/400 iguais, 29 pela pilha não inicializada.
      Fica `BACKTRACE_UB` (o `machineUB` trata como inalcançável; não ocorre na bateria) no alvo alcançado direto fora da área (a última
      chamada é 0x55be86, cujo [ebp-0x18] é o endereço do mapa), na associação achada de 0x55f3e0 sem envio e na magia IA+0x78 fora do
      livro (endereços da pilha/heap). (4) A linha de visão de estruturas já saiu na parte A. world.ts: 3609 → 3598 linhas.
      Polimento: o ouro recolhido não mostra "+N gold" sobre a unidade; o cliente avisa no console pelo comando 0x67 (0x4149b3:
      `"%s %d %s"`, main.txt 88/89, 3000 ms, só com o +0xe = 0, que Sack_PickupAll e o #create Gold mandam) e cada pilha nova pela lista
      de itens (0x411774: `"%s %s"` ou `"%s %s (%s %d %s)"` com main.txt 85/86/87) [est: a pilha contada pelo id]. A rampa do dono no
      0x73 (0x61fac8, montada em 0x470000 a partir das paletas 0x6229b0 + k × 0x400 por 0x42339e/0x41e650 +0x148) ficou para depois.
  14. As funções do servidor com exec 0 no corpus (NotPorted): 0x56f71a, 0x56f492, 0x56ecbc, 0x56eb2d, 0x56ea24, 0x56da4f,
      0x56d572, 0x56c8da, 0x56af23, 0x569857, 0x569638, 0x553ab3, 0x53ddf0, 0x52c129, 0x52b321, 0x5201b2, 0x51c29e (fora da
      fantasma), 0x516ea0, 0x5131ef, 0x513128, 0x510534 e os `case` restantes do 0x4f515d. Sem par no corpus: cada uma pede um
      cenário de junção que a execute, ou fica justificada na nota. (0x529ac2, 0x5254e7, 0x512697, 0x5109f5 e 0x493480 saíram: portadas
      e provadas nos pares sintéticos do item 9.)
      **Situação (2026-12-04)**: da lista, já estavam portadas com pares sintéticos 0x56ecbc, 0x56eb2d, 0x56ea24, 0x56da4f, 0x56d572,
      0x56c8da, 0x56af23, 0x569857, 0x553ab3, 0x52c129, 0x5201b2, 0x51c29e, 0x5131ef e 0x513128; 0x52b321 é `out` (rede). Uma sonda
      (contador em cada NotPorted e nos métodos do motor antigo das magias) na bateria inteira (test:sim, script, campanha, inventário,
      tickcmp --all e --joins, golden --ci) não viu nenhum NotPorted fora do teste de exe_combat (0x50ee14, de propósito), viu o gancho
      `revive` (Heal num caído: downed, necro, missions_90s) e o `releaseSpell`/`blast`/`resolveHit`/`drainLife`/`healUnit` só no
      formulas.ts (chamadas diretas); a fantasma nunca caiu na ponte `castFromPoint`; `createArea` só pelo `castAtPoint` do saveroundtrip.
      **Parte A feita**: (1) Unit_Revive 0x510534 portada (exe/spells.ts `unitRevive`, de Unit_AddHeal 0x510484): +0x150 |= 0x4011,
      o fino no centro (0x5551d6), +0x13c = 0, +0x58 = 0, +0x136 = 1, +0xbe × 2, vtable+0x58, vida ≥ 1 e 0x56dba1 (parar + Stand
      ground). O exe não move a unidade nem zera a ação/+0x6c: saem do motor antigo a ação/+0x6c zeradas, o `walkAbort` e a célula livre
      mais perto (o caído nunca sai das células: 0x50f12c não o tira, só 0x510a70); o gancho `revive` é só a apresentação
      (`World.revived`: estado, ordem, evento); só o "vida 0" do `knockOut`, que tira das células, volta à célula livre mais perto [est].
      `World.revive` (o script em mission/host.ts e o Heal do motor antigo) põe a vida e chama a mesma `unitRevive` [est: o caminho do
      script no exe não conferido]. downed.ts confere o registro no instante do gancho e a célula. (2) As classes 4/0x18/0x19 do
      despachante (0x569638, 0x56f492, 0x56f71a, e 0x56d393) são `out`: mortas no exe (0x18/0x19 só por 0x56db41/0x56db71, sem
      referência; a 4 só por 0x56d393, chamada só dentro de 0x56f71a). (3) 0x516ea0 (golpe em estrutura) é `out`: o cliente só manda o
      ataque com CUnit sob o cursor (0x418cb3, IsKindOf 0x5cd410) ou unidade da seleção (0x40c046); a IA ataca unidades e o script
      também [est]. (4) O pacote 3 de 0x4f515d está completo: os tipos sem `case` no exe (3, 0xe, 0x10, 0x11) caem no `default: break`
      (sai o NotPorted). (5) 0x53ddf0 = a cabeça da lista de efeitos do item (`item.magic[0]`), já em uso inline.
      **Parte B feita**: sai o motor antigo das magias, que a sonda só viu pelo formulas.ts: o gancho `spellApply` do mundo
      (`hookRelease`; Spell_Apply 0x519db8 tem os 29 `case` na porta, e sem gancho um `case` fora dela vira NotPorted), `releaseSpell`,
      `castFromPoint` (a ponte da fantasma), `castAtPoint`, `createArea`, `blast`, `resolveHit`, `launchAt`, `healUnit`, `drainLife`,
      `stoneCurse`, `supportExp`, o efeito do projétil ao chegar (todos são só desenho: o dano é o da porta) e, em sim/necro.ts,
      `raiseDead`/`corpseAt`/`healDying`. Com eles, o que já estava sem uso: `inRange`, `turning`, `visionScratch` e importações.
      Testes: os casos de Heal/Drain/Fireball/Blizzard do formulas.ts saem (pares sintéticos synth_m10_mage/fire/bliz/drain); o
      saveroundtrip faz as áreas pelo "Make spell effect" do script (`host.spellEffect`, a fantasma 0x4f086f); missions_90s levanta pelo
      `World.revive` (Unit_Revive); dist_run conta os golpes pelo evento "attack". Ficam para saves antigos o passo das áreas sem `exe`
      (`stepAreas`) e o `applyBuffs` (import_state.ts); o `summon` antigo fica só para o saveroundtrip.
      **Parte C feita**: o 0x51c29e "fora da fantasma" é o teachSpell (0x2a) de 0x51d436: o livro (item de classe 5, que a loja
      0x52469e e o saco do mapa 0x564072 criam com o efeito 0x2a e a magia em +0x40) ensina a magia que falta no livro +0x140 (new
      0x14 + 0x51906d com o byte baixo, Unit_AddSpellToBook 0x51c29e na posição do id; +0x150 |= 0x100000). Pares sintéticos
      synth_m10_teach 11/11 (tools/re/oracle/synth_teach.py: a carga "Effect" feita no emulador e 0x51d436 na maga com e sem a magia,
      além do tamanho do CArray, no aliado e no monstro sem livro; replay idêntico), com o CArray do livro conferido posição a posição
      (exe_effects.ts `checkTaught`; sem o ramo a conferência falha). Com param_2 = −1 (o item sai) o índice fica negativo e 0x51c391
      compara com sinal: o exe lê antes do começo do CArray (UB), fica um NotPorted de guarda. Ainda não alcançável no jogo: a UI da
      missão recusa vestir o livro ("This item cannot be worn"); falta o caminho do cliente (0x4b028d com o +8 & 1 = 0 manda o 0x22 ao
      corpo) e conferir no original o que acontece com o livro no corpo.
   15. **O livro na missão (feito 2026-12-04)**. Medido no original (harness, m10_mage, "##Coward" e "#create 2 Book Fire
      {teachSpell=Haste}"; o livro +0x140 lido na memória): o duplo clique no livro da mochila ensina Haste (posição 21) e tira 1 da
      pilha de 2; o 2.º duplo clique, com Haste já no livro, não faz nada (o livro fica); o clique direito não lê; soltar na boneca
      não funcionou no harness nem com a poção (o alvo do arraste não foi achado), então o caminho medido é o duplo clique. No cliente:
      0x4a37f3 tira 1 da pilha e chama a boneca (vtable+0x7c = 0x4b028d, vtable em 0x5cef00) com a classe do item − 1 (0xd); 0x4b028d
      recusa em silêncio (vtable+0xa4: volta à mochila) quem não é mago (0x46a9c2: bits 2/4 do item × +0x1b8 & 2) e a magia que o
      livro do cliente já tem (0x4b10b0 = 0x438e8a(item, '*'): o efeito 0x2a do item; +0x1c & 1 << magia). O livro vai pelo ramo do
      usável (+8 & 1 sem 0x10, como a poção; não o +8 & 1 = 0 que se supunha: só 1 da pilha sai): pacote 0x22 2 → 1 na posição 0xe
      com 1; o servidor (0x512573 → 0x523613 → 0x51d436 0x2a) ensina e destrói o item. Na porta: mission/inventory.ts `readBook`
      (os portões e o pacote; a magia nova entra na ficha `hero.spells`, de onde a vista e o livro espelhado se refazem) e a cena
      (`readBook`: só com o herói da criação portada); o clique direito não lê o livro. O console aceita a magia entre chaves como
      0x4fa6c6 ("#create 2 Book Fire {teachSpell=Haste}" → a chave "3587#21"; o nome pela tabela 0x5f9018, minúsculo com "_"; outra
      magia no texto: o item sem ela [est]). Testes: inventory_test (maga aprende e tira 1, já sabida e guerreiro recusados), cheats.
      Resta [est]: o +0x140 de quem nasce pelo exe é posto no 1.º pensamento pela ponte (`exeSyncGroups`: tem livro = tem magia), não
      pelo 0 < +0x9c de 0x5145d1; o som ao ler não foi medido.
- Itens 1, 2, 3 (salvo as magias acima) e 4: feitos. Item 2 (2026-12-02): os companheiros (0x4f312a → 0x5145d1) e o herói (0x4ea6ab:
  "Start_XX" com a ficha) nascem pelo exe (`exeBase`), e nessas unidades o registro é a fonte dos atributos (o `syncCombat` não os
  reescreve; a vista `stats` do herói espelha o registro). Item 5: feito (2026-12-03, a formação acima).

**F2 contra o "Pronto quando" (medido em 2026-12-04, HEAD 4e9c2b0)**:
- loadcmp 46/46 (com e sem MapRec; 674980/674980 pares): **cumprido**.
- tickcmp livre ≥ 99 % em ≥ 6 missões: **cumprido em 8** — sem divergência na corrida livre m10_start_s1, m10_mage_s102 (960
  tiques), m20_start_s203, m30/m31/m50/m60/m70/m110_join (2400 tiques) e m10_use. Fora: m96_join (1.º T=117) e m94_use (T=149) —
  depois da F5 parte 1 (o ponto do "Necro to exit" como no script) as duas também sem divergência: 10 missões.
- golden `--ci` verde: **cumprido** (80,95 %, 117 episódios, janelas piores 0).
- Sem divergência nomeada do motor antigo: **cumprido**. Uma sonda (contador em `applyBuffs`, `poisonTick`, `effectsOnDie` com
  `buffs`, `stepAreas` de área sem `exe`, `syncCombat` em unidade sem `exeBase` com a pilha de quem chamou, `necro.summonCreature` e
  `necro.canRevive`) na bateria inteira (test:sim, script, campanha, inventário, tickcmp `--all` e `--joins`, golden `--ci`):
  - no jogo (mission/setup.ts, a cena, o tickcmp, o inventário): nada do motor antigo roda. O único `syncCombat` sem `exeBase` é o
    do `World.spawn` no instante da criação, antes de o setup pôr o registro da criação portada (`applyCreatedRec` + `exeBase`); o
    loadcmp 46/46 prova que o registro do tique 0 é o do exe.
  - só nos testes: `World.spawn` direto (o motor antigo de propósito: ai, necro, downed, formulas, missions_*), `makeImmortal` do
    piloto (sim/test/pilot.ts tira o `exeBase` do herói imortal da campanha e2e), `summonCreature` só no saveroundtrip,
    `canRevive` em necro/downed/missions_90s.
  - só na importação de estados (ferramenta): `applyBuffs` 2715 vezes no golden — os estados do jogo real gravados antes do bloco
    `exe.fx` têm os bits de efeito (+0x144) sem a lista +0x20, e o importador (sim/test/import_state.ts) os põe como `buffs` do motor
    antigo. Lacuna da ferramenta, não do jogo: some recapturando esses estados com o `exe.fx` (grande: refaz as capturas do golden).
  - `poisonTick`, `effectsOnDie` com `buffs` e `stepAreas` sem `exe`: nunca. As áreas do mundo só nascem do espelho do exe (`exe` posto,
    sem fim), os `buffs` só da importação e dos testes.
  O que sobra do motor antigo (`applyBuffs`/`poisonTick`/`stepAreas` para os saves antigos e a importação, a ponte do `syncCombat`
  para `World.spawn`, sim/necro.ts para o saveroundtrip e os testes) não é alcançado pela partida real. **F2 fechada.**

### F3 — A missão na tela (apresentação; paralela a F2)
1. Render do mapa: ordem de desenho (unidades, cadáveres, sacos, estruturas), borda da névoa (#27), relevo.
2. Sequências de animação: capturar no original (cópia `a2_lab`, relógio e rand fixos) ataque, morte, magia e ócio de cada tipo de
   unidade, quadro a quadro, e comparar com o nosso no mesmo tique.
3. Visual das magias: cada magia lançada no original (pares do `synth_spells` mostram onde; captura no `a2_lab`) × a nossa — sprite,
   duração, camada, som.
4. HUD: faixa de cabeças (#5), livro/olho (#44), Tab (#61), retrato, cursores, mensagens.
Pronto quando: cenários novos da missão com SSIM de região ≥ 0,95 ou diferença explicada, e as sequências com o mesmo quadro por tique.

**F3.3 L2 (mapa de luz do cliente, passo 3), parte 1 feita (2026-12-04)**: a sombra por célula dos sprites (0x404a2a) na vista — ambiente
pela hora, Light/Darkness, a unidade selecionada com 0 [a sob o cursor, corrigido abaixo] — com o filtro do mundo na paleta k = 0 (×2) e o tint (16 − k)/16 por sprite;
saiu a camada de multiplicar da noite. Plano e partes 2 (luzes de estruturas, efeitos, brasas e Wall of Fire) e 3 (o chão redesenhado
com min(L, luz)) em notes/visual-magias.md (L2).
**Parte 2 feita (2026-12-05)**: as luzes no `VertexLight` a cada quadro na ordem de 0x40403b — estruturas (LightRadius/LightPulse do
structures.reg, 0x462386), efeitos do cliente (0x46d0ef), brasas (+0xa94) e o piscar da Wall of Fire (0x404a2a) —, com "Dynamic lighting"
(DAT_005f17f0) e "Object animations"; as células acesas da vista levam a sombra delas nos sprites.
**Parte 3 feita (2026-12-05)**: o chão com min(L, luz) por vértice (0x405cf4) nos blocos visíveis acesos da malha (agora também no mapa
plano) e o L do relevo com Light/Darkness (0 / 0x50 ao entrar, 0x4a5dd2 2×2 ao sair, 0x41c18c; regravado na troca da hora, 0x404910).
**A cor da hora (2026-12-05)**: DAT_006226c0..c2 de 0x474d98 somado à paleta antes do nível (0x42339e): a noite azul (0, 12, 48) e o
crepúsculo, no terreno (shader, exato) e no filtro do mundo (pelo nível do ambiente [est]). Capturas do original de dia e de noite com
`--minutes` (tools/refcap/spellvis; números em notes/visual-magias.md).
**A hora (2026-12-05)**: o exe não usa o startTime do .alm — a hora é 6:00 + o relógio de 16/s do servidor >> 4 (0x41d3b9 / 0x41b311,
o relógio pelo pacote 100 em 0x40d9b2; m31_join, startTime 720, tem t16 = 1 no tique 0); o save leva o relógio e os scripts não mexem
na hora. Na vista e no som ambiente pelo `World.absClock16()`; só as missões 31 e 52 (e mp_CROSS2) mudam: começam às 6:00, não ao meio-dia.
**O que as capturas mostravam (2026-12-05)**: (a) o herói "estourado": no exe só a unidade sob o cursor vai ao nível 0 (0x4632a1:
view+0x994 e sem item na mão app+0x3f4), não a selecionada — e saiu o realce 1,5× do UnityAllods; (b) as sombras: o exe as inclina pelo
sol da hora (tan de 0x4a4429 sobre o ângulo DAT_006226d8 de 0x474d98, por px acima do pé: 6:00 ≈ 0,58 à esquerda, meio-dia ±0,05,
23:05 ≈ 0,25 à direita) e escurece pela tabela de nível DAT_006226cc (cor·(16 − k)/16: dia 4, noite 8) — tínhamos 0,75 e alfa 0,4 fixos;
(c) a Wall of Fire de 1 coluna e a área de Light mais curta não são do desenho: o nosso herói para em 20,5 na cena (o do original em
21,5), e a névoa esconde a coluna 27 (a borda da névoa fica 31 px à esquerda). (d) L1: o def do herói é o do humano da mesma pasta
(0x46a215; notes/visual-magias.md L1). Números das capturas em notes/visual-magias.md.
**A cena das capturas igual (2026-12-05)**: o ours_spells parte do t16 21 do estado m10_mage do original (antes do tique 34, com as falas
fechadas em tempo real) e o herói para na mesma célula (21,5; 42,5); "stop" = "hold" (0x18 → 0x570b8b). Região do efeito de noite: Wall of
Fire 45,0 → 25,2, Light 41,1 → 22,6, Fireball 34,8 → 21,5, Fire Arrow 26,3 → 19,7.
**L1, a partida e o voo dos projéteis (2026-12-05)**: `mission/launch.ts` (0x46707e, 0x46c1d0, 0x46a215): o projétil de magia sai da
mão (ShootOffset do def; o herói usa o do humano da pasta), anda dist/200 (ou /0x180 na Fireball) passos de (destino − posição)/restantes
e vive pelos passos dele, não pelo projétil do sim. Fire Arrow e Fireball a < 1 px do original por passo e com o mesmo número de quadros
(antes 17–24 px e um quadro a menos). Sobra: o nosso lança 2 tiques depois na cena (era a cena: abaixo) e os raios sem captura.
**O atraso do lançamento era da cena (2026-12-05)**: o ciclo do sim é o do exe (episódio sintético m10_spellvis_s7,
`tools/re/oracle/synth_spellvis.py`: tickcmp reancorado 100 % em 260 tiques; corrida livre com os projéteis nos tiques 171/192/210/230/252,
os mesmos). A captura agora parte do mesmo estado (`spellvis/orig_state.mts` → `ours_spells.mjs --state`), e o snapshot grava o relógio
importado (`clock`: `World.clockPhase`/`t16base`; sem ele o pensamento 1×/s caía 7 tiques depois e a guarda do Stand ground fazia o herói
atacar): o projétil nasce no t16 192, como no original. A importação também deixava os itens sem as cargas (o save não voltava e a
MissionScene seguia com as listas do exe da criação); corrigido em `applyState`, as capturas de 1/10/11/12/18 caem nos mesmos tiques.
**L3 portado (2026-12-05)**: Stone Curse com o quadro parado da direção e o cinza da média sem a cor da hora (0x4632a1, 0x42339e modo
5 com o 4.º argumento 0) — a pedra (67, 68, 69) no original × (71, 71, 75) no nosso, antes (66, 78, 113); Invisibility a 50 % para quem
tem o bit 8 da tabela do cliente (0x41e860; montada por 0x504e87: dip[j][local] & 0x10) e oculta para os demais.
**A sombra da camada B (2026-12-05)**: o contorno B faz sombra com o nível DAT_006226d0 = metade de DAT_006226cc (0x474d98), só com a
suavização — `worldanim.shadowB` em unidades, objetos e estruturas. Nos pixels que mudam, |O − N| dia 14,2 → 11,4 e noite 18,7 → 15,0.
**O save que não volta falha alto (2026-12-05)**: o `restoreWorld` confere antes de mexer no mundo (`checkWorldSnapshot`: as mesmas
unidades e cada carga +0x20 dos itens entre as cargas salvas) e a MissionScene, se o restore falha, não segue mais no mundo meio restaurado:
volta o herói da entrada do save (`startHero`, como o Restart) e recomeça a missão numa cena nova, que avisa (conferido no navegador:
save com uma carga ausente → cena nova no tique 0, ouro da entrada, aviso; save bom → volta no tique 40). Teste novo de save/carga contra
o oráculo: `tickcmp --save-at T` grava o save no meio da corrida livre (JSON), monta a missão de novo, restaura e segue as duas corridas lado
a lado — a mesma visão a cada tique e o mesmo snapshot a cada 20 tiques (m10_start/m10_mage/m20_start no 100, m10_spellvis_s7 no 175
no voo do Fire Arrow, m96_join, m53_join, m30_join, m110_join; com o relógio importado e as cargas dos itens). Ele achou um campo sem save:
os objetos de estrutura sob o endereço do original (o estado importado: OccRec+0xc e a IA+0x68 da classe 0xf) voltavam só com os da
carga — agora no MapRec do save (`sa`).
**O raio do Prismatic Spray (2026-12-05)**: o efeito do pacote 0x8a nasce no estado 8 da unidade do cliente quando o contador chega ao
ShootDelay do def de quem lança (0x46617c → 0x46707e; 8 no "Human Mage", o def do herói com cajado) — o raio 30 nos tiques 11–23 como
no original (era 4–16), fases iguais, partida a 0,5 px.
**A túnica do herói (2026-12-05)**: humanos e heróis (Palette 0 no units.reg) usam a paleta de human.pal da cor do jogador (0x4632a1,
0x479b1e): a túnica do herói do jogador 1 é verde, não azul (notes/visual-magias.md).
**O Shield da carga (2026-12-05)**: o servidor reenvia o 0x88 de cada efeito ativo na primeira vez que manda a unidade ao jogador
(Server_Event 0x502019, 0x50d947) — no save carregado, todos; o nosso põe esses efeitos na lista +0x130 no início da cena (a aura do
Shield da abertura no herói da m10_mage, como no original). `human_pal.json` sai de `tools/build_all.sh` (passo 7, mission.py).
**O brilho dos efeitos (2026-12-05)**: os efeitos .16a são desenhados pela paleta própria em modo 4 (0x47cb3b; cor × 1, sem a cor da
hora, sem nível; blit 0x45889b) — o nosso os clareava × 1,55 e somava a cor da hora (a Wall of Fire branca: região 25,6 → 16,8 e
brilho +12,8 → +2,0 de noite). A cor da hora saiu do filtro do mundo para os contêineres dos objetos/unidades, com o que falta por nível
no sprite (a árvore na Light igual ao original). O azul da noite não faltava (o k0 das capturas é antes da hora; B/R 1,59 × 1,63);
sobra +4 por canal de dia e de noite, parte do 565 do original. O momento da Darkness/Light era da cena, não do jogo: ver F3.2 parte 2.

**F3.2 — plano (2026-12-05).** Medir o quadro desenhado em cada tique, pelos pixels, nas capturas dos dois lados
(`tools/refcap/anim_match.py`: correlação de cada quadro da folha, com a cor do jogador de human.pal, na janela da unidade) e portar a
regra do cliente. A regra (lida em 0x46617c e 0x4632a1): a unidade do cliente fica no estado do pacote (+0x8c) pelo número de tiques
que o servidor manda (+0xa8, contado para baixo); no ataque/magia (estados 7 e 8) o quadro é `def+0x54[+0x74]`, a tabela por tique
(AttackAnimFrame repetido AttackAnimTime vezes, lido na carga 0x479b1e), com +0x74 = o contador +0x9c que soma 1 por tique
desde o início do estado; nos tiques def+0x11c (ShootDelay) e def+0x120 os ganchos da vtable (+0x5c/+0x60 na magia, +0x58/+100 no
ataque); acabado o estado, o parado da direção (caso 0). Partes:
1. A ferramenta e a 1.ª medida (herói mago com cajado, m10_mage, spellvis s01 de dia). **Feita.**
2. Ataque e magia pela tabela por tique a partir do início do estado, pela duração do servidor, e o parado depois (hoje esticamos as
   6 fases sobre o ciclo de ataque); o início da magia 2 tiques antes (k3 no original, k5 no nosso). **Feita.**
3. Andar (caso 1: +0x9c = ftol(+0x9c + √(dx² + dy²)), +0x74 = +0x9c / 16) e virar (caso 5: +0xc4 anda 1/+0xa8 da diferença por
   tique, direção = +0xc4 >> 4). **Feita.**
4. Morte e ossos (+0x184 pelo HP da atualização da unidade; caso 6), ócio dos 5 tipos com IdlePhases. **Feita** (o ócio conferido
   nos morcegos do m10; fantasma, abelha e súcubo sem cena).
5. Capturas no `a2_lab` por tipo: ataque, morte, andar, cada um com a sequência igual por tique. **Feita na cena do m10** (herói
   mago, cobras: andar, giro, mordida 0x71, morte, ossos; morcegos e dragão parados): falta espadachim/arqueiro (outra missão).
Pronto quando: as sequências medidas iguais tique a tique nas cenas capturadas.
**F3.2 parte 1 (2026-12-05):** `anim_match.py --cap refs/spellvis/l2_orig3_day/s01 --vs refs/spellvis/l2_p9_day/s01 --sheet
hero_mage_st --at 21.5 42.5 --pal 1` (margem > 50 em 63 de 65 tiques do original e em todos do nosso). Original: parado 12 ×3, a
magia 132–137 × 2 tiques cada (k3–k14), parado ×9, o golpe do cajado 132–137 × 2 (k24–k35), parado ×6, golpe (k42–k53), parado ×7 —
um golpe a cada 18 tiques. Nosso: parado ×5, a magia 132 ×3, 133 ×2, 134 ×3, 135 ×2, 136 ×3, 137 ×10, e o cajado em pedaços (132 ×4,
133 ×2, 134 ×2, recomeça) a cada 8–9 tiques. Iguais: 3 de 65 tiques. É a parte 2.
**F3.2 parte 2 (2026-12-05):** a animação de ataque do cliente pelos pacotes. Os pacotes 0x71/0x72 (o golpe: 0x504ab8, chamado por
Unit_StrikeExtra 0x516b2f na fase 0; gancho novo `clientStrike` → evento "strike") e 0x86/0x8a (a magia: fim de Spell_SpendMana
0x519998, o evento "cast") põem +0xa8 = def+0x68 e +0x9c = 0 só com +0xa8 = 0; 0x46617c desenha def+0x54[+0x9c] e conta até +0xa8
zerar; depois o estado 0 (o parado). A tabela (`attackTable`, mission/animTiming.ts) é a da carga 0x479b1e (cada AttackAnimFrame
repetido AttackAnimTime vezes). Fora: a fase esticada sobre `stateTime/attackTicks` — o "8–9 tiques" era a vista recomeçando a
animação a cada troca de estado do servidor (o herói passa de 13 a 3 e volta a 13 no nascimento do projétil: o `stateTime` zerava);
o servidor já lançava no ritmo do original. Os 2 tiques de atraso da magia eram da cena, não do jogo: sem `--state`, o
ours_spells.mjs anda da abertura até o t16 21 e a fase do pensamento (1×/s) fica outra; com o estado do original
(refs/spellvis/state_m10_spellvis_s7.json) a mana cai no k3 e o projétil nasce no k11, como no original e no Oráculo (castscene:
tarefa 13 no passo 161, ato 13 e mana 1997 no 163, o objeto 0x5d1120 no 171 = t16 184/192). `anim_match.py --cap
refs/spellvis/l2_orig3_day/s01 --vs <nosso com --state>`: **64 de 65 tiques iguais** (era 3); sobra o k61, um quadro de virar/andar
(parte 3). O momento da Darkness/Light: o original não manda as magias fora da tabela do cliente 0x5f8120 (9, 14, 15, 28, 29) por
ordem — orig_spells.py chama Spell_Apply 0x519db8 direto, sem lançamento — e o nosso as lançava por ordem (10 tiques de carga: u36 no
k13/k15). O ours_spells.mjs agora chama `spellApply` direto nelas: u36 nos alvos 24597/24596 no k2, some no k17 e volta no k18
(65534), o projétil do cajado no k10–16 — tudo igual ao original. Região/brilho N − O (lightdiff, p9 → p10 com `--state`): noite
1 20,3/−0,6 → 14,3/+1,9; 2 19,4/0,0 → 12,8/+1,7; 3 16,8/+2,0 → 16,1/+4,1; 14 12,2/+8,0 → 5,9/+3,8; 15 21,1/−13,8 → 7,5/+1,5; dia
1 19,4/+0,2 → 14,0/+1,2; 2 16,8/+0,9 → 11,7/+1,9; 3 16,6/+2,8 → 16,0/+4,3; 14 12,3/+9,0 → 5,1/+3,2; 15 14,0/−4,8 → 7,3/+2,6.
[est] os pacotes de andar/morrer zerando +0xa8 (a animação de ataque só vale nos estados parado/ataque/magia do servidor); a condição
+0x104 > 0 do 0x71; o +0x9c do ócio seguindo depois do ataque.
**F3.2 parte 3, o giro (2026-12-05):** o pacote 'm' (0x6d) de 0x50ff2d (a unidade parada na posição fina com o rumo desejado
mudado; gancho `clientTurn` → evento "turn") e o do passo 'k' (0x6b, `clientStep` → "step") passam por cima do estado do cliente
(o 0x412xxx só registra "Overriding ... by Turn/Move") com +0xa8 = os tiques; no giro +0x8c = 5, +0xc4 = +0x70 << 4, e 0x46617c caso
5 soma a cada tique (alvo × 16 − +0xc4, em −127..128) / +0xa8 a +0xc4 e desenha o parado de +0xc4 >> 4 (0x4632a1 caso 5). Golpe e
magia só começam com +0xa8 = 0, então o giro e o passo os seguram. No nosso: o parado da direção integrada sobre o "andar" do servidor
(ação 1 no lugar) — o k61 do s01 era um quadro de andar e agora é o parado virado (o anim_match ainda o dá como diferente: a barra de
mana do original passa da caixa e cobre o cajado: orig_spells.py põe a mana em 2000 e o máximo volta ao recalculado, o nosso fica
em 2000/2000 — diferença da cena; à vista os dois quadros são iguais). [est] o +0x70
do cliente no começo do giro = a direção do servidor no pacote. Falta da parte 3: o quadro do andar (caso 1: +0x74 = +0x9c >> 4 com
+0x9c da distância andada).
**F3.2 partes 3–5, o andar, a morte e a medida pelo estado do cliente (2026-12-05):** a unidade do cliente inteira num emulador
(`mission/clientunit.ts`, andada 1 vez por tique pela vista): os pacotes 'k'/'m'/0x71/0x72/0x86/0x8a e a atualização da unidade
(0x6c..0x70: +0x184 pelo HP +0x104; de 0 para 1, +0xa8 = 2 × DyingPhases do tipo def+0x94, +0x8c = 6), e o tique 0x46617c (caso 1
+0x9c = ftol(+0x9c + √(dx² + dy²)) e +0x74 = +0x9c / 16; caso 6 +0x74 = +0x9c++; ócio +0x9c++ e def+0x6c[+0x9c % def+0x80]). A
vista desenha por ela (0x4632a1: andar def+0x3c depois das MoveBeginPhases, ataque def+0x54, morrer +0x74 / 2 na folha do tipo
def+0x94, última fase com +0x184 = 1, ossos +0x184 − 2, nada com 5). A +0x70 inicial é (rumo + 8) >> 4 (fn_0x5514ce). Medida
nova, sem pixels: orig_spells.py despeja a unidade do cliente da CMap vista+0x9D0 por tique (+0x8c, +0x78, +0xa8, +0x9c, +0x74,
+0x70, +0x184) e ours_spells.mjs a nossa (`anim` no log.json). Resultado: a cena de sempre (s01 Fire Arrow, s02 Fireball, 65
tiques) e a mesma com 200 tiques (as cobras chegam ao herói: 33 tiques de mordida 0x71, 24 de morrer, 191 de andar, 63 de giro; os
morcegos e o dragão no ócio): 30 unidades × todos os tiques com os 7 campos iguais (1950/1950 ×2 e 6030/6030). Pelos pixels
(anim_match --follow/--frames, novos): o andar do herói 65/65, o morrer e os ossos da cobra 65/65. `ours_spells.mjs` parte do
estado do original por padrão (`--no-state` para a criação do herói). Fora [est]: o ramo "+0x184 1 → 1" (+0xa8 = 4; o HP do corpo
0 → −9 não o dispara no original), o tipo sem ossos com +0x184 ≥ 2 (o exe desenha o parado). O a2_lab ainda sorteia o olhar em
volta: 2 de 5 rodadas do original já chegaram ao k0 com as unidades viradas (a cena inteira diverge; repetir a rodada).
**HUD da missão, os 2 itens da F4 (2026-12-05):** (1) a etiqueta dos itens (`hud.hintBar`: barra de inventário, boneca sob o retrato,
livro) nascia como filha 2 da raiz, sob o painel (filha 3): agora nasce depois do painel e do minimapa, antes da fala. `m10_hover_portrait`
(IRON PLATE CUIRASS / DEFENSE +12 / ABSORPTION +2 sobre a boneca): a moldura em x 912–1022, y 304–369 nos dois, erro médio na caixa
1,06 (a captura antiga do nosso não tinha a caixa). (2) A ficha da unidade (0x46aa1d): com nome (+0xec), as linhas +0xec/+0xf8; sem
nome, a 2.ª linha = unitname[tipo] (0x474733) e, nos humanos (+0x1b8 & 0x11; 0x46a0cd: 0x18 nos tipos < 0x1a, 9 nos modelos de herói
0x20..0x3f, que passam a tipo 1), a 1.ª = main.txt 83 "Enemy" se o dono é hostil ao jogador local (bit 1, 0x41e830; tipo < 0x40) ou
84 "Mercenary" se não (`MissionScene.unitTitle`). Missão 20: "Enemy / Archer", "Enemy / Axeman", "Mercenary / Peasant", "Igles",
"Old Ogre", " / Wolf"; `mission_selected_enemy` (BONE SNAKE na 2.ª linha) segue igual (erro 2,7 na ficha). [est] "com nome" = o nome
da criação diferente de unitname[tipo] (o +0xec do mercenário contratado: o npcnames da taverna); o nível de informação local_7c.
**HUD da missão e cenas fixas (2026-12-05):** (1) overlay de cliques na missão: `MissionScene.debugHitAt` e as janelas do HUD com
rótulos (`mission_hud` 90,54 → 99,86 %; o resto são os textos 52/53 de herói anterior/seguinte). (2) Com o jogo parado (fala, menu
e subjanelas, Pausa, derrota) o original escurece a tela inteira a 13/16 por canal 565 [função no exe não achada, est]; o nosso põe
preto a 0,23 (m10_menu 0,908 → 0,936, m10_paused 0,924 → 0,949, m10_defeat 0,842 → 0,866, mission10_start 0,926 → 0,950). (3)
Minimapa: a cor 0x4ab96c (MiniMapData.bmp, coluna tile >> 4, linha tile & 15, u = 0x60 − média das 4 luzes), a névoa 0x4ac414
(OU das 4 células) e o retângulo da câmera 0x4569a3 (minimapa 0,939 → 0,975). (4) Os bitmaps do HUD em 565 (`mission.py`, q565):
|d| do painel 2,59 → 0,73. (5) Cenas `mfix_*` (`spellvis/scene_fight.json`, shots de tela inteira nos dois lados no mesmo tique e
câmera): vista 0,903–0,907 (era 0,56–0,62 com câmera livre); o que sobra na vista é a luz do chão (faixa escura em x < 90 no
original) e a borda da névoa. (6) Fireball (s02): a explosão no mesmo lugar (1,5 px) e com a mesma duração; só o último quadro
voltava ao 0. Abertos: seleção e hover no relógio virtual do original (cursor de amigo/inimigo e unidade selecionada não saem no
arnês), as 16 unidades só do cliente (esquilos etc.) que o nosso não tem, w5cef88, a cena de espadachim/arqueiro (0x72, outra
missão). (7) Os pontos do minimapa (0x465f3f): a cor 164 da human.pal do jogador e as 4 células vistas; herói e cobras como no original.

**HUD da missão e vista, a rodada seguinte (2026-12-05):** (1) As "16 unidades só do cliente" da lista +0x9d0 são as 16 ESTRUTURAS
do mapa (CStructure, vtable 0x5cd520, ids 0x6000 + id: torre, ponte, esfinges, casas, placa): no minimapa 0x46213e desenha cada uma
como um retângulo tw × th << escala a partir do canto, na cor do dono (o nosso não as desenhava). Os bits de névoa do cliente são em
2 × 2 (0x460b76 marca 0xc000 na célula vista e nas 3 vizinhas de baixo/direita) e o teste dos pontos é QUALQUER das 4 células; o
nosso minimapa usa o mesmo (as células vistas iguais em 172/172 no despejo). Minimapa |d| 0,56 → 0,39 (k120) e 0,55 → 0,37 (k200).
(2) A faixa escura em x < 90 da vista é a névoa explorada: por vértice 0 / 8 / 0x10 (0x406f43), a célula toda em 8 com pixel >> 1 &
máscara (0x4582bc), toda em 0x10 preta, as mistas pela tabela de 16 níveis (0x457da7/0x457f5b); o nosso: alfa 128 e o filtro 565 no
fim da vista. Vista mfix 0,9085 → 0,9116 / 0,9044 → 0,9078 / 0,905 → 0,9075; m10_hud 0,9465 → 0,9506. Os anéis do relevo não
aparecem no mfix [aberto: m20]. (3) Hover e seleção: o hover 0x4180c6 pelos retângulos de seleção do desenho (vista +0x10c, a
definição +0x84..+0x90; o último desenhado ganha) — os tiros miram 38 px acima do pé e `MapView.pickAmong` usa o mesmo retângulo; o
clique sem seleção (0x4175c7 → 0x417986) só seleciona, de qualquer dono, sem ordem; o cursor sem seleção é o de seleção sobre
unidade e o normal no resto (0x40b2b8); os comandos seguem a seleção, não o hover; a barra no inimigo selecionado. Cenas
`mfix_k120_enemy` (painel 0,9976) e `mfix_k120_selected` (0,9968). Abertos: a cena de espadachim/arqueiro (0x72, outra missão),
w5cef88, os anéis do relevo na m20, a seleção que morre [est].

**HUD da missão: números, ficha, seleção que morre e o golpe (2026-12-05):** (1) Os números de dano do cliente (CArray vista +0x3f54,
0x45c4ea): nascem em (∓16, −48) × tamanho do ponto da unidade, andam (∓1, −2) por tique (0x45c67b), somam no mesmo selo (0x45c801), em
font2, e vivem 1000 ms de timeGetTime REAL (0x45c6cd) — o "11" do k120 que o original não mostrava é do arnês (o tempo real dos
tiros), não do jogo. (2) A ficha (0x46aa1d) copia o bloco do servidor (0x4699d2): ataque +0xa6, dano +0xb4/+0xb5, defesa +0xbe,
absorção +0xc0, peso +0x90; o mago sem Attack e com a DMG da magia da arma (k200_hurt: DMG 8-16, ABSORB 5 como no original). O peso
2.1 × 2.2 / 23.7 × 23.6 que sobra é do estado importado (+0x90 21/237 no orig_state; 22/236 na carga viva) [est]. (3) A selecionada
que morre (+0x184 novo em 2..5) sai da seleção e a seleção é refeita (0x4167c2); a caída continua (mfix_k120_seldown,
mfix_k140_seldead). (4) Cena de golpe `scene_melee.json` (o guerreiro Aldor do m10_start ataca a cobra 24597; mfix_melee_k140/k200):
o golpe do humano é o pacote 0x71 (estado 3, o mesmo das mordidas); o 0x72 (estado 7) é o à distância e precisa de um arqueiro
[aberto: outra missão]. A unidade do cliente bate em 7800/7800 linhas (260 tiques; herói e cobras, posição incluída) depois de
desenhar no +8/+0xc do passo do cliente (0x46617c: o que falta / +0xa8 por tique; o nosso desenhava no servidor, até 2 px à frente).
(5) Os anéis do relevo na m20 não aparecem: vista m20_hud 0,905 → 0,9155 e m10_hud 0,9408 → 0,9441, nitidez igual, árvores no
lugar, a diferença borrada sem anel (só borda da névoa e brilho das árvores) [fechado como não reproduzido]. Abertos: a mana 100/99 do
original no k200 (99/99 no nosso), a cor da orbe do cajado no retrato, o 0x72 de arqueiro, o tamanho pela vtable +0x20 [est].

**HUD da missão: as sobras da ficha (2026-12-05, rodada seguinte):** (1) A cor da orbe e o peso do mago eram o MESMO erro: o
Hero_InitSkills (0x514f59) dá à heroína (0x53a5c0: tipo +0xe 0x22/0x24) "Wood Staff {castSpell=…:20}" (0x5fe448 → 0x810d, 33037,
a bola branca, peso 5) e ao mago homem "Uncommon Wood Staff {…}" (0x5fe468 → 0x812d, 33069, o cristal pêssego, peso 6); o nosso dava
o 33037 aos dois. Agora `heroStartStaffId`/`startItemOf` (setup, chargenData, heroFromState): o estado do mago refeito tem
+0x8e = +0x90 = 22 e a ficha 0 px. [est] o guerreiro +0x90 237 × 236 vivo (as 2 poções do herói padrão do episódio). (2) MANA 100/99:
a sonda viva dá 99/99 no k200 (cliente +0x148/+0x14a e servidor) e as refs atuais já batem: captura antiga, fechado. (3) O 0x72 de
arqueiro segue aberto: o m10 não tem arqueiro, os do m20 são do jogador 5 (aliado; o servidor recusa o ataque) e o m40_walk tem
arqueiros hostis mas nenhum save da 40 em refs/original/saves.

### F4 — Cidades e prédios (apresentação; paralela)
Animações e ritmo da cidade lidos do exe (#40, #41), hover, loja (arrastar em vez de clicar #14, rótulos, preços dos pergaminhos,
encantar #13/#15, som do livro/olho #16), taverna dos druidas e regra dos nomes, escola de magia. Pronto quando: SSIM ≥ 0,98 nas
cenas fixas e mesmas regiões de clique (overlay 100 %).

**Plano (2026-12-05).** Linha de base nova (o nosso de 05/12 × `refs/original`, 55 cenários `town_*` fixos): SSIM médio 0,975; as
cenas paradas e os hovers já estão em 0,984–0,994; os piores são as telas com a janela de dica (0,89–0,95) e as falas (0,955–0,975).
Partes, cada uma medida nas capturas do original (casamento de molde, bordas) antes e depois (notes/compare.md, seção F4):
1. Janela de dica (cidade, taverna, loja, criação): moldura, caixa, rótulo, botão. **Feita.**
2. Texto justificado do corpo das dicas e das falas (a regra de espaçamento do original; as falas de Kaarg divergem ~19 %). **Feita.**
3. Falas das cidades (janela, posição, botão Ok) em Kaarg e no acampamento. **Feita.**
4. Animações e ritmo da cidade pelo exe (#40, #41) e a marca de hover. **Feita.**
5. Loja (#14, #13/#15, #16, rótulos e preços dos pergaminhos); taverna dos druidas e regra dos nomes. **Feita, menos a taverna dos
   druidas** (espera um save real do acampamento).

**Parte 1 (2026-12-05): a janela de dica.** A caixa "Show tips next time" é o quadro pequeno do `radiob.256` (`radio_05`/`radio_04`,
16×16), casado com erro 0,1 nas 5 telas (o nosso era um quadrado desenhado); o rótulo começa 21 px à direita dela, 2 px abaixo, com
8 px visíveis entre as palavras; na cidade e na taverna a moldura tem 304×192 (não 308), 1 px mais à direita, e o CLOSE em
(w − 111, h − 31). Erro médio dentro da janela: cidade 21,8 → 9,8, taverna 25,9 → 11,5, criação 13,5 → 12,3 e 5,5 → 4,2, loja
27,8 → 26,1; fora dela igual. SSIM: `town_tip` 0,950 → 0,973, `inn_tip` 0,916 → 0,945, `town_press_inn` 0,916 → 0,944,
`town_kaarg_press_inn` 0,891 → 0,919, `shop_tip` 0,924 → 0,926, `mp_chargen_a/b_tip` 0,985/0,969 → 0,988/0,972.

**Partes 2 e 3 (2026-12-05): o texto do controle do exe e as falas.** Regra lida do exe (0x4d4e9b; quebra 0x45ccbb, desenho
0x45e01d/0x45da67, medida 0x45cb59) e portada em `ui/tipwin.ts` `exeText` para as dicas e a janela de mensagem: cabe a palavra cujo
prefixo com o espaço seguinte mede < largura do retângulo; só a 1ª linha recua (o '@' da fonte) e todas menos a última justificam,
folga em double e cada palavra em trunc(x) com x ABSOLUTO na tela; espaço do exe = 7 no font2, 9 no font1. Palavras fora do lugar
(início por linha, original × nosso): dicas 31–44 por tela → 0 (2 sob o cursor), falas 2–18 → 0. A loja e a criação B tinham a janela
deslocada (agora 164,162 304×128 e 160,280 304×192). Nas falas o fundo escurece para floor(v × 13/16) (tabela dos 5/6 bits casada em
3 telas; as dicas não escurecem) e o "Ok" fica 1 px à direita e acima do centro. SSIM: `town_tip` 0,974 → 0,990, `shop_tip` 0,921 →
0,965, `inn_tip` 0,945 → 0,964, criação 0,988/0,972 → 0,993/0,993, falas de Kaarg 0,965–0,976 → 0,985–0,989 (18 % → 1 % divergente),
druidas 0,955/0,966 → 0,982/0,984, guarda do portão 0,964 → 0,981, `inn_messenger_talk` 0,929 → 0,955. Fica: o espaço 6 do .fnt do
font2 no resto do jogo (`tools/pipeline`), a variante sem retrato e o rótulo "Show tips next time" no `justified` antigo, e a regra de
centragem do botão chanfrado (medida, não lida).

**Parte 4 (2026-12-05): a etiqueta de hover, o fogo de Kaarg e o ritmo de Plagat.** Espaço do font2 = 7 (0x45cb59) também no .fnt
(`tools/pipeline/menu.py`; regerar `game/public`). A etiqueta (`ui/hint.ts`) como no original: moldura = largura do exe + 9, pontas
4×4 nos cantos, filete a57931 com a linha 523c18 por fora, texto a57931, a 1 px à direita e 18 px acima do mouse em todas as telas;
erro na região das etiquetas 14,1 → 5,8 (67 cenas; missão, loja, criação B e Multiplayer ficam em 0,5–2,6). O rótulo "Show tips next
time" e a mensagem sem retrato passam a `exeText` (mesmos pixels). #41: com a prateleira 3 escolhida o fogo da forja usa `fire\select`
(0x4c2a2c/0x4c2df2; casado `cicle_sel1` na nova `shop_mage_kaarg_shelf3`) e o realce da prateleira escolhida fica aceso (Kaarg e
acampamento): `shop_mage_kaarg` 0,965 → 0,975. #40: carroça 2000 + random(5000) ms (1ª 2000 + random(2000), variante sorteada), placa
5 % e cata-vento 2 % por passo de 67 ms; dervixe e mulher seguem o medido [est] (o exe diverge do que as capturas mostram). Ficam:
a etiqueta dos vitrais da criação A, a do item sob o retrato da missão, as das telas de salvar da cidade e o rótulo do portão de Plagat
("Start mission" no original em `plagat_start`, nosso "Exit").

**Parte 5 (2026-12-05): etiquetas, loja e nomes.** As etiquetas que faltavam, pelo exe: o portão é sempre 0xed "Start mission"
(0x4cddc3/0x4d31bd), os vitrais da criação A 0xf7..0xff (0x4374bf), o Save da cidade com a etiqueta acima da janela e o pedido no
campo (erro na região 19–27 → 0,7; o portão de Plagat fica 1 px abaixo). Loja, com 7 capturas novas do original (`run_city.py` ganhou
`drag`/`dblclick`): a etiqueta do item é a do exe (FUN_0043901f, `town/itemdesc.ts`: nome + modificadores "Defense +3", "Damage 3-4",
"Attack +10", pergaminho "of <magia>" com "Damage: 13-26 / Range: 8"; sem peso nem preço), igual pixel a pixel no escudo e na adaga;
pergaminhos a 100/1000 na plaqueta (preço do servidor); um clique não move, o duplo clique leva à mesa (#14); plaquetas pelo 0x4b960c
(Buy −3, Exit 997). Regra dos nomes lida (ficha 0x46aa1d: "Mercenary"/"Enemy" pela diplomacia + unitname): a da taverna já era essa.
Ficam: a plaqueta de preço em bitmap (`costs*.bmp`), o encantamento (#13), a chave `flags & 2`, livro/olho (#16), a taverna dos
druidas com frequentadores (o save derivado derruba o original; precisa de um save real do acampamento) e, na frente da missão, a
etiqueta sob o retrato (`hud.hintBar` abaixo do painel) e "Enemy" no humano inimigo sem nome — os dois feitos na F3 (05/12).

**Parte 6 (2026-12-05): plaquetas, encantamento, ordem da grade, livro/olho.** Plaquetas de preço pelos bitmaps `costs`/`costm` do
exe (0x4b796f/0x4b18e2; erro na aba 23,9 → 11,5 e 30,2 → 15,7); etiqueta do item encantado pela lista de modificadores do servidor
("Magic: / casts Stone Missile / Damage: 5-10 / Range: 5"; erro 23,7 → 18,4 com estoque diferente) e o brilho magenta 0x4a285a
([est] 12 quadros/s); a chave `flags & 2` é o byte +4 do itemname.pkt (regra conferida nos 491 ids) e a loja viva agora ordena a grade
como o cliente (qsort 0x4b6a3c); livro/olho medidos com o anel de som: o olho toca click00 (faltava). Fica a taverna dos druidas.

**Fechamento (2026-12-05, linha de base F0).** Vale: cidades 0,985 (95 cenários; hovers 0,986, falas 0,986, cliques 0,981), overlay
100 % nas cidades, Esc, falas, 3 lojas e taverna de Plagat. Abaixo de 0,98 por conteúdo sorteado: loja 0,964 (estoque) e taverna
0,958 (frequentadores, gesto do dono). Fica: a taverna dos druidas (save real do acampamento), o `card_3` a mais na taverna de Kaarg
(overlay 91,4 %), as cartas da taverna sem animação e `town_druids_press_inn` 0,955 (notes/compare.md, "Fechamento da F4").

### F5 — Scripts de missão no original (1–2 sessões) — fechada
Sondar no original o ciclo dos gatilhos (1/s), a métrica de distância, os operadores 3/4/5 e o "executar uma vez", e rodar 3–4 missões
com eventos de script comparando o tique de cada gatilho com o nosso. Pronto quando: as inferências viram leitura do exe e os
gatilhos batem no tique.

**Plano (2026-12-04)**. Lido no exe: o ciclo é o 0x57485b no pensamento do servidor (0x56fe4d), a cada 16 tiques (+0xd720 conta);
0x574899 refaz os valores da lista +0xeaac no começo do ciclo e 0x574ba1 avalia os gatilhos da lista +0xeab4 (o "uma vez" pelo byte
+0xe6c4; condições em E, operadores 0 == 1 != 2 > 3 < 4 >= 5 <=; a métrica das distâncias é Grid_ChebyshevDist); as ações vão pelo
0x574f3f. Partes: (1) o oráculo e o comparador por tique e o vetor de valores do exe; (2) os tipos de valor que faltam (9 "atacando"
devolve o alvo do IA+0xc, 0xe "saco na célula" = há saco, 0x10/0x11 os itens pela mochila +0x7c, 0x14 estruturas do jogador, 0x15 a vida
+0x42, 0x16 Teleportation, 0x17/0x18 pela DLL do cenário, VIP com o +0xbe14) e a saída dos [est] do host (o "vida 0" acordando da
m50, `measurePhased`, os itens dos companheiros da m72); (3) as ações do 0x574f3f contra o exe (as que ainda vão pelo host antigo) e
episódios novos com gatilhos que só disparam tarde (missões 40–90).

**Parte 1 feita (2026-12-04)**. (a) O despejo por tique do oráculo (tools/re/oracle/dump_ticks.py, também nas junções) ganhou o bloco
`exe.script` — o ciclo +0xd720, os gatilhos com o byte +0xe6c4 em 1 e os valores +0xc784 da lista, só quando mudam — e, na 1.ª amostra,
`exe.script_recs` (os registros da lista como a carga os montou). Despejos refeitos: os 3 do portão e as 9 junções, iguais aos de antes
fora o bloco novo (e o `sh` do tique 0 nos antigos). (b) O vetor do exe no runtime (`exeStore`, ligado na missão): cada valor e
constante no índice dele, as variáveis no MESMO vetor pelo número ("Set variable" 0x577c6a, "Increment" 0x577c18, "Return value of
variable" 0x57762e copia a posição: a v0 da m41 é o valor 0), as condições lendo o vetor, os valores que o exe não escreve guardando o
que tinham (VIP 0x577600, "Unit parameter" ≠ 6, os tipos 0xb/0xd). A carga (0x562745, feita no 1.º ciclo, com o herói e os
companheiros já no jogador) não cria o valor cuja unidade não resolve (0x562274) e não conta o índice dele: na m50/m70 sem a Dina os
valores "… to daughter"/"… with dina" somem e os seguintes sobem — antes o nosso índice era o do arquivo; e o mapa seq → índice recebe 0 para o valor não criado ("Failed to create check"), então a condição que o cita lê o vetor[0] (na m40 sem o Igles, "Elder to knight" lê "Elder to hero" e o herói ao lado do ancião dispara as falas do Igles; o piloto da m40 passou a ir com o Igles, como na campanha, e confere o caso sozinho). (c) Os valores pelo registro
(sim/exe/script.ts, mission/host.ts `exeValue`): grupo 0x576fc8 (membros), caixa 0x577030 (sem trocar os cantos), círculo 0x5770d1,
vida 0x5771a8, viva 0x576fef (ação ≠ 0x10: a caída está viva), distância entre unidades 0x577268 (0xff com uma morta; antes 9999),
ponto–unidade 0x57714d (viva, morta ou fora de fase) e a mais perto do jogador 0x57745b. (d) Saiu a correção do ponto do "Necro to
exit" das 94/96 [est antigo]: o oráculo mede de (134,9)/(135,9) e o gatilho dispara (T=102/T=86); com isso a m96_join e a m94_use
deixam de divergir na corrida livre (antes T=117 e T=149). (e) tick_compare.mts compara o script a cada tique da corrida livre (ciclo
pela diferença desde o T0, os bytes "disparou", os valores) e lista os gatilhos disparados no tique. Resultado: os 12 episódios
(m10_start_s1, m10_mage_s102, m20_start_s203, m30/m31/m50/m60/m70/m110_join, m96_join, m94_use, m10_use) com o script igual em todos
os tiques e 24/24 gatilhos no tique certo (m110: 1@6 5@6 7@6 8@86 3@518 4@534). Fica [est]: os tipos ainda calculados pelo host antigo (8, 0xa, 0x11, 0x15,
0x17: iguais ao oráculo nestes episódios) e os da parte 2; os grupos e jogadores que não resolvem na carga (aqui só a unidade derruba o
valor).

**Parte 2 feita (2026-12-04)**. (a) Todos os tipos de valor do despachante 0x574955 pelo registro (sim/exe/script.ts; MissionHost
`exeValue`): 8 0x5771e4 (membros de todos os grupos do jogador), 9 0x577300 (tarefa 5 ? o +8 do alvo IA+0xc, unidade ou estrutura : 0),
0xa 0x577359 (a tabela de diplomacia & 3), 0xc 0x5773aa / 0x11 0x5775b1 (0x529ee5 na mochila +0x7c DA unidade citada; o item é o
short arg + 0xe18), 0xe 0x577406 (saco na célula 0x553a87), 0x10 0x577527 (com o item, o Chebyshev até o ponto; senão 0xff), 0x14
0x57765c (estruturas do jogador com vida > 0), 0x15 0x5776d7 (o short +0x42), 0x16 0x5776fd (Map_UnitAtCell + Unit_TeleportTo 0x55a96c;
1/0 — saiu o `portalTeleport` do mundo), 0x17 0x57777b / 0x18 0x5777a4 (ScenarioGetVar do Scenario.dll, n e n + 0x2f0), 0x1b 0x5778ad
(centrada na célula) e o VIP 0x577600 (não escreve o vetor; +0xbe14 += 1 com a unidade morta). A unidade ganhou o +0x08 (o id do .alm
nas do mapa, 0x52b281; o 0x577300 o devolve). Prova: tools/re/oracle/value_pairs.py chama os 22 handlers no oráculo (o script da
missão e, no tique 100, registros montados no heap: todos os grupos, pares de jogadores, cada unidade viva e morta, os itens da mochila
e um que falta, células vizinhas, o Teleportation por último) em 13 missões (10, 21, 30, 31, 40, 42, 50, 70, 77, 92, 94, 102, 103);
game/src/sim/test/exe_script.ts confere o vetor, as unidades e o mapa: ~15 mil pares iguais. (b) As ações "Set Subobjective" 0x577b16 (a
variável n + 0x2f0 da DLL: 1 só de 0, 2 → 3 com a msg 0xfd se ainda sem o bit 2 e nada se 4, 4 → 5 com 0xfe, o resto cru), "Set scenario
variable" 0x577961 e "Set unit parameter" 0x57887a (6 → +0x94, 0xf → +0xbe, 0x10 → +0xc0 crus + o aviso 0x503672). (c) A carga resolve
grupo (0x5626bc), jogador (0x562633) e estrutura (0x565770) e derruba o valor que não resolve como a unidade; nos 46 scripts todos
resolvem. (d) Saem os [est] do host: o "vida 0" que acordava por proximidade (o refém da m50_join fica 150 s com vida 0 e o herói ao
lado; só a cura, Unit_AddHeal 0x510484 → Unit_Revive 0x510534, o levanta: pilotos da 50, 74 e 101 curam), o `measurePhased` (os
handlers de distância não olham a fase) e os itens do herói contando para Igles/Dina na 72 (o exe lê a mochila da Dina; na interface o
herói solta a runa na Dina, 0x40c5d1, e ela recolhe o saco). Fica [est]: o +0x08 das unidades criadas em jogo (0x52b246 não o inicia:
aqui o +0x04), o vetor da DLL zerado a cada missão, a queda (knockOut) quando o script põe vida ≤ 0 e o +0xbe14 do VIP sem leitor na
porta.

**Parte 3a feita (2026-12-04): as ações do 0x574f3f contra o exe.** Lido o despachante (casos 1..0x24, 0x26, 0x27; o 0x25 "Set music
node" cai no "Bad instant" do exe e o 9 é vazio). Portados (sim/exe/script.ts) e provados por tools/re/oracle/action_pairs.py (no fim de
120 tiques de 9 missões — 10, 21, 31, 42, 50, 53, 70, 92, 110 —, registros de ação montados no heap: um comando por grupo, formação e
dinheiro por jogador, diplomacia em pares, Teleport, Polymorph com a forma escondida antes, grupos fora/dentro de fase e os contadores;
game/src/sim/test/exe_actions.ts, 1488 pares iguais, com o contentor das unidades conferido nos de fase): AI_GroupCommandDispatch
0x577cee (os 11 códigos sobre os comandos já portados; 11/15 com o alcance em char), 0x577c8d formação, 0x577eac diplomacia (SÓ o
sentido a → b: (velho & 0xfc) + valor), 0x57824e Polymorph (0x5102a3 + 0x510318 na célula da forma verdadeira com raio 3), 0x57830f
dinheiro, 0x57857d Teleport unit (+ Guard 0x56d4ba no lado da IA), 0x5787f2/0x578836 grupo fora/dentro de fase (a lista do grupo do exe)
e os contadores 0x57792a (+0xc710, +0xd59c), 0x577cb0 (+0xbe0c++) e 0x577cd2 (+0xbe14 = causa). No jogo: o Polymorph deixou de copiar
dono, vida e ordens e de trocar os ids (a forma verdadeira fica viva fora de fase na célula dela e os valores do script a seguem, como
no exe: 31 e 42), o Phase Out/In Group percorre o grupo do exe, e o Follow do script manda o alcance cru (a 30 manda 0, que o 0x56d638
troca por 3; o host mandava 1). Fica [est] (feito nas partes 4a–4c): o desfecho (0x4f856a, por jogador: herói morto → 2; senão +0xbe14 ≥ 1 → falha com a causa
mesmo depois do Complete; senão +0xbe0c → Complete) — o runtime fica com o primeiro desfecho (feito na parte 4a); o comando de grupo ainda passa pelo AiMode
do host até o `World.exeApplyGroupCmd` (o código 2 Swarm vira o 5, nenhum script usa o 2); "Change group's owner" percorre o grupo do
host; a diplomacia do mundo guarda os bits de visão e larga alvos no fim da guerra.

**Parte 3b feita (2026-12-04): episódios com gatilhos tardios.** tools/re/oracle/join_episode.py ganhou `--goto "x,y;…"` (o herói anda
pelos pontos que o script mede, o seguinte a ≤ 2 células ou depois de 480 tiques). Episódios novos na bateria das junções (tick_compare
--joins, agora 13): m53_join (o roteiro do ataque; 5 disparos, 1@534), m40_walk (o ancião, o Bugor e os necromantes: 0@6 1@422 4@1062
7@1078 5@1430 8@1446), m41_walk (as pontes: 1@150 4@166) e m90_walk (a força dos cavaleiros e o druida ferido: 3@438 1@822). Os quatro
sem divergência na corrida livre e com o script igual em todos os 2400 tiques (os gatilhos no tique certo). Tentados e deixados de
fora: m40_join e m82_join (o ataque só dispara o Start), m62_walk (só os gatilhos do 1.º ciclo).

**Parte 4a feita (2026-12-04): o desfecho pelo servidor.** Portado o 0x4f856a (sim/exe/outcome.ts; 0x4f8967 → 0x4f8922 percorre os
jogadores, chamado do Server_Tick 0x4f08c0 depois do Server_ClockTick com o relógio de 16/s ≡ 0xf): por jogador com +0x41 ≠ 0 e +0x2c
= 0 e +0x40 < 2, sem herói ou o herói com +0x13c ≠ 0 (caído ou morto) → +0x40 = 2; senão, +0xbe14 < 1 e +0xbe0c ≠ 0 → 1 (Complete);
senão (+0xbe14 ≥ 1) → o byte do +0xbe14 (a falha vence o Complete). Medido no oráculo (m30): Complete no relógio 7 → +0x40 = 1 no 15;
+0xbe14 = 7 no 31 → 7 no 47; Igles morto → 3 no tique da morte (Unit_Die 0x510a70, já portado: +0x14c − 0x13 nos modelos 0x21..0x3f
do lado humano, só herói/Igles/Dina) e o +0xbe14 intacto. No jogo: "Mission Complete"/"Mission Fail" do script só mexem nos contadores
(MissionHost, 0x577cb0/0x577cd2), o VIP soma 1 ao +0xbe14 a cada ciclo com a unidade morta (0x577600), e o `World.onOutcome` do jogador
humano (o hook das mensagens 0xb4/0xb5, do 0x4f856a e do 0x510a70) encerra a missão (`ScriptRuntime.noteOutcome`, `MissionHost.outcome`
→ a cena; a cena segura 1,2 s com o herói caído). Saiu o `wireOutcome` [est] (herói/Igles/Dina/VIP na QUEDA, VIP com causa 0): Igles e
Dina só falham na morte consumada, o herói caído falha no ≡ 0xf seguinte, o VIP com a causa = o contador (1 no 1.º ciclo). Teste:
game/src/sim/test/outcome.ts (no test:sim). Fica [est]: o +0x41 dos jogadores do despejo (não vem no `exeApplyPlayers`: 1 no humano) e o
renascer do jogo em rede (+0x40 ≥ 2, não portado).

**Parte 4b feita (2026-12-04): o comando de grupo direto no exe.** O "Group Command" do script (com o vetor do exe) chama o
AI_GroupCommandDispatch 0x577cee portado (`scriptGroupCommand`) na hora, dentro do ciclo, com o registro como o exe o monta (+8 o
código, +0xc/+0x10 os números sem as referências, a unidade +0x5c): MissionHost `exeGroupCommand` → `World.exeScriptGroupCommand`, no
grupo do exe do jogador de IA e, do lado humano, no grupo de cada unidade [est: um grupo do exe por unidade]. Sai a ponte do script
pelo `AiMode` (o `World.exeApplyGroupCmd` depois do script; o 2 Swarm virava o 5 Swarm2, o Dwell 18 virava Guard com raio ≥ 20 em vez
do AI_GuardLoad, o Attack dependia da ordem do motor antigo, e o host dava ordens de cliente — `World.command` — no Move/Stand
ground/Attack); o `AiMode` que o host ainda escreve é só vista e a assinatura dele fica marcada como aplicada. A ponte continua para os
modos que não são do script (grupo do herói, mercenários, invocações).

**Parte 4c feita (2026-12-04): "Change group's owner" pelo grupo do exe.** 0x5782ba percorre a lista de membros do grupo do exe (+0x60;
o iterador 0x53b070/0x53b0e0 já avançou quando 0x4f0568 tira o membro) e muda o dono de cada um; quem morreu (0x51618e) ou já tinha mudado
de dono não está mais nela. O host percorria a lista estática do script. Os quatro usos (31 Hostages to Self, 86 Beasts to Self, 110
Make knights/druids ours) são de grupos do lado da IA para o jogador 1.

**F5 fechada (2026-12-04)** contra o "Pronto quando". Gatilhos no tique: os 16 episódios (3 do portão + 13 junções, missões 10–110)
com o script igual ao oráculo em todos os tiques — o ciclo +0xd720, os bytes "disparou" +0xe6c4 e os valores +0xc784 — e todos os
gatilhos no tique certo. Inferências viradas leitura do exe: o ciclo (0x57485b, 1×/16 tiques no pensamento), a métrica (Chebyshev), os
operadores e o "uma vez" (0x574ba1), o vetor e a carga (0x574899, 0x562745), os 27 tipos de valor (0x574955, ~15 mil pares), as ações
(0x574f3f, 1488 pares), o desfecho (0x4f856a), o comando de grupo e a troca de dono pelo grupo do exe. Ficam [est], fora do script ou
sem efeito nos episódios: o grupo do exe por unidade do lado humano (a seleção do cliente; F2), o +0x08 das unidades criadas em jogo, o
vetor da DLL do cenário zerado a cada missão, a queda (knockOut) quando o script põe vida ≤ 0, o +0x41 dos jogadores do despejo e o
renascer do jogo em rede; e a recaptura do golden com o bloco exe.fx (tarefa própria).

### F6 — Campanha de ponta a ponta
Jogar (pelo e2e com vitórias reais, não forçadas) a campanha dos 4 heróis: recompensas, estoque das lojas por missão, entrada do
Igles, mapa global entre missões; conferir contra saves do original nos pontos de passagem.

**Plano (2026-12-05).** O estado da campanha do original é o bloco do Scenario.dll (vars[1024], lojas 4×4, lista de locais, local
atual — exatamente o que o save guarda, DLL 0x10003585); a cidade, o grupo e a geração do estoque são do exe. Em vez de saves tirados
à mão em pontos de passagem (só há saves genuínos do começo: plagat_start, plagat_mage, m10_*; os demais são derivados), o oráculo é o
próprio DLL rodando no Unicorn dentro da imagem do oráculo, chamado pelas exportações como o exe chama: o bloco do save do original
em cada passo, sem jogar. Partes:
1. **Oráculo do DLL** (tools/re/oracle/campaign_dll.py → refs/oracle/campaign): campanhas inteiras pelas exportações (NewGame,
   EnterLocation, EnterInn, TalkTo, SetVar do script, LeaveLocation = vitória) para os 4 heróis × 2 finais (jogador diligente) e 12
   descuidados (conversas/contratos/missões ao acaso), com o estado do DLL depois de cada passo; game/src/campaign/test/dll_oracle.ts
   leva os mesmos passos ao motor (campaign/engine.ts) e exige igualdade em tudo: vars, locais na ordem, local atual, lojas,
   frequentadores, vídeo. O grupo (Igles/Dina) pelo exe lido (0x48b885/0x4852d8 → Server_InnNpcCreate 0x4f312a).
2. **Vitórias reais no e2e** (campaign/test/e2e.ts): pilotos por missão que só dão ordens (andar, atacar, pegar, usar; nada de
   teletransporte, `kill`, imortalidade ou vitória declarada), com o herói da campanha (ouro e XP reais das missões anteriores) e o
   grupo que o motor manda; o script decide. Onde não vence, a missão segue forçada e entra na lista com o motivo.
3. **Recompensas, estoque e mapa**: ouro e XP vindos da missão real (não a recompensa sintética), o estoque pelo servidor portado
   (Shop_Generate 0x522767) com a configuração conferida no passo 1, o mapa-múndi pela lista de locais do DLL.

**Parte 1 feita (2026-12-05): o motor contra o Scenario.dll rodando.** 20 traços (4 heróis × 2 finais diligentes + 12 descuidados,
308–523 passos, 26–36 vitórias, todos até o estágio 120) e o motor igual ao DLL em todos os passos depois de três correções: (a) o
**Igles entra no grupo ao chegar a Kaarg no estágio 30**, não na conversa [est antigo]: a entrada na cidade da campanha (exe 0x48b885)
manda a lista do ScenarioEnterInn ao Server_InnNpcCreate 0x4f312a, que cria no jogador do herói cada frequentador com npc 0x15..0x1e
ainda ausente (`joinFromInn`, chamado em `enterTown`); a volta de uma vitória (0x4852d8) faz o mesmo com o npc de vars[773]
(0x493de0); (b) o DLL **zera vars[773] no começo de cada conclusão** (0x10001da5, `[0x10036c3c] = 0`): a Dina não fica "entrando" depois
da 41; (c) as lojas: o preço do estágio vale para o bloco fixo shops[cidade] mesmo antes de a loja existir (a druida tem máx. 60 000
zerada desde o fim da 40) e **o mínimo de Kaarg nos estágios 90/100 (12 000/40 000) pula a prateleira 2** (livros, pergaminhos e poções
continuam baratos; DLL casos 0x5a/100, `local_c != 2`). O mapa-múndi entre missões (a lista de locais na ordem do DLL, que dá o destino
sem cidade, e o local atual), as ofertas da taverna, os mercenários (estado, cidade, contrato), os vídeos e as variáveis gravadas
batem nos 20 traços.

**Parte 2 feita em parte (2026-12-05): vitórias reais no e2e.** game/src/campaign/test/realpilot.ts: planos por missão (10, 20, 21, 30,
31, 32, 40–43, 50–52; ids e pontos dos scripts e dos pilotos de sim/test/missions_*.ts) executados só com ordens ao grupo — andar
(caminho em largura nas células andáveis e o clique ~8 células adiante, como o jogador: a caminhada do exe desiste em alvo longe e fica
com a ordem pendurada), atacar o inimigo a ≤ 7 células (o inimigo que não perde vida em 20 s fica de lado), pegar saco, beber poção de
cura abaixo de 45 % da vida (pacote 0x22 2 → 1). Sem teletransporte, `kill`, vida travada ou vitória declarada; o script decide. O
e2e tenta a real e, sem vitória, cai na forçada (missão nova) e lista o motivo; ouro (o +0x3c do jogador menos o da entrada), XP e
skillExp vêm da missão como na MissionScene.leave; a loja é a do servidor portado (tabelas do exe) e o jogador se equipa. Resultado
(as 4 partidas diligentes): guerreiro, guerreira e maga vencem de verdade 10 e 20; o mago, a 10. Sem vitória real, com o motivo:
20 (mago) e 21 (todos) o herói morre na luta (com 1000 de ouro não há poção de cura: a pequena custa 1000 em Plagat; com 10 poções o
mago vence a 20 e um herói que sobrevive vence a 21); 30–52 encadeiam a fraqueza do herói, porque as forçadas não dão skillExp: morte
do herói (31, 32, 40, 41, 51), de Igles/Dina (causas 3/4 em 30, 42, 43, 50, 52), o espadachim chega à saída (32, causa 5) e o
ancião sem o estágio 4 no prazo (30). Falta para fechar: planos das 53–110, e o herói forte o bastante (vitórias reais em cadeia ou
um herói da campanha medido no original nos pontos de passagem).

**Parte 3 (2026-12-05): entre missões.** Mapa global (locais disponíveis em ordem, local atual), prateleiras das 4 cidades por
estágio ({min, max, count, qty, mask}) e entrada de Igles/Dina conferidos contra o Scenario.dll em todos os passos dos 20 traços
(dll_oracle.ts, parte 1: as 3 divergências corrigidas lá). O estoque de cada visita vem do gerador do servidor portado sobre essas
prateleiras (tabelas do exe); a recompensa vem da missão jogada (ouro +0x3c, XP, skillExp). [est] em aberto: saves do original nos
pontos de passagem não capturados (só os do início; o bloco do cenário é coberto pelo oráculo do DLL); formato do save fica na F7.

**Parte 4 (2026-12-05): vitórias reais em cadeia.** A vitória real leva para a próxima missão o que a MissionScene.leave leva: ouro,
XP, skillExp e também a mochila e o corpo lidos do registro (syncItems, sem itens de missão). O dinheiro das poções: a Potion of Health
Regeneration custa 100 em Plagat (a pequena de cura, 1000): o jogador compra até 10 e bebe abaixo de 70 % (a de cura abaixo de 45 %).
O mago conjura as magias do criador como o jogador: Shield (27) com inimigo perto e Heal (24) no mais ferido do grupo. Planos: a 20
vai ao bom bandido pela estrada do leste e pela linha 31 (os espíritos ficam em 11..30 × 42..56 e o ogro velho em 37,40); a 21 tira o
grupo de cima do saco para o herói pegar; a 30 espera o filho seguir Igles (T22: Igles a < 3 com o comandante morto), anda com ele
(escolta: o grupo para se ele fica a > 8) e espera o esquadrão (grupo 13, entra no estágio 3) em 40,107, à frente da aldeia (na aldeia
ele mata o ancião: causa 8). Igles e Dina recuam abaixo de 35 % da vida com inimigo a ≤ 4 [est]; o inimigo atacado que não perde vida
em 20 s fica de lado por 60 s [est]. Resultado (4 partidas diretas e as que recarregam, idênticas): 10, 20 e 21 reais para os quatro
(piso do teste) e a 30 para guerreiro, guerreira e mago. A loja do e2e equipa só na cidade de menor id do mapa (a partida que recarrega
volta à cidade do save e muda a ordem das visitas); missões já jogadas com a mesma entrada são reaproveitadas no processo.
`npm run test:campaign:reais` (só as partidas diretas; `--heroi=N`, `--recarga`) e `E2E_TRACE=<missão>` para depurar um plano.

**Parte 5 (2026-12-05): planos do bloco 60–83.** Planos para 60 (Dina na cratera, orcs, Greenpeace), 61 (orcs e o ancião), 62
(fugitivos, jogador 2), 73 (defensores, jogador 6), 81 e 82 (os 5 bandos) e 83 (grupo 15), lidos dos gatilhos de vitória/falha de
cada script. O passo de matar anda pelo caminho em largura até o alvo longe (> 10 células) e só clica nele perto. A 32 passa ao sul
do ponto de enxame e espera o espadachim no caminho dele: ele foge para (71,13) quando sobram ≤ 2 bandidos (T1) ou o herói chega a
4 dele (T5), e a luta com os bandidos (que enxameiam para 27,35, T4) ainda o deixa escapar (causa 5). Sem vitória real de 31 em
diante: o herói que chega lá é o da 30 (as forçadas não dão XP, skillExp nem itens), e morre ou perde Igles/Dina (causas 3/4) nos
combates longos; a 53 e as 63–110 seguem sem plano. Falta: um herói forte o bastante para o meio da campanha (medir no original o
herói nos pontos de passagem, ou recompensa real das forçadas) e planos das restantes.

**Parte 6 (2026-12-05): Igles e Dina levam o registro de uma missão à outra.** Achado ao procurar por que a Dina morre (causas 3/4):
ela entrava em toda missão com 26 de vida e 186 de mana (o modelo 10230 recém-criado, sem experiência), e o Igles com 158, por mais
missões que tivessem feito. No exe, a troca de mapa da vitória (0x4ebd5f, chamada pelo 0x4852d8) percorre as unidades do jogador:
quem não tem modelo +0xe em 0x21..0x3f sai (0x5161eb: os mercenários), e herói, Igles e Dina ficam, com vida e mana cheias (+0x94 =
+0x96, +0x9a = +0x9c), sem os efeitos (+0x20), +0x13c = 0 e a ação zerada (0x5105e6); o Server_InnNpcCreate 0x4f312a só recria o npc
que já não está no jogador, e o save (0x4ec732 → 0x52d16b) grava as unidades de cada jogador. Nós recriávamos os dois do modelo em
cada missão. Agora a vitória guarda em `CampaignState.companions` (pelo npc) a experiência +0x23c[0..5], o total +0x130, as
habilidades-base +0x116 e os abates +0x1a8 (`companionCarries`), e a missão seguinte os põe por cima do registro criado
(`applyCompanionCarry`: o livro pelo novo poder 0x51c3e4, o recálculo 0x51366b — vida e mana máx. pelo nível log(+0x130 / 5000 + 1)
— e vida e mana cheias), na MissionScene, no e2e e no saneamento do save. Teste: test:campaign seção 9 (com +400 000 de experiência a
vida máx. do Igles vai de 158 a 260, a da Dina de 26 a 62 e a mana dela de 186 a 299). Os itens deles (corpo e mochila) também
voltam desde a parte 7.
O piloto real comanda os aliados pelo PartyControl (a ordem troca o modo de IA e o pensamento do exe continua: revide, magias
automáticas da Dina), como a MissionScene, em vez de congelá-los (`suspended` desligava o pensamento deles — um estado que o jogador
não tem); o inimigo atacado que não perde vida em 15 s (com 20 s de ataque) fica de lado por 60 s, contando também quando a ordem de
ataque some por até 3 s no recálculo do caminho; o mago inimigo (quem tem mana) perto é o primeiro alvo.
Conferido sem divergência no jogo: a causa 5 da 32 é o T1/T5 do script → "Swarm 2" pelo AI_GroupCommandDispatch portado (o
espadachim corre 42 células até (71,13) assim que sobram ≤ 2 dos 5 bandidos, ou o grupo chega a 4 dele); o piloto, que luta com os
bandidos a 25 células dele, não o alcança — é o plano, não a regra.

**Parte 7 (2026-12-05): o grupo começa em Stand ground (medido no original); corpo e mochila dos companheiros; a 32 real.** No original
(harness em a2_run, save de Kaarg derivado com a arqueira contratada, missão 30): herói, Igles e a arqueira em grupos de 1, Igles e a
arqueira com o comando 3 (Stand ground), só o herói selecionado; o herói anda 5 células e os dois ficam parados — o 0x4f312a e o
0x4f36c0 (grupo próprio + AI_NewGroupStandGround). O nosso começo punha os dois a seguir o herói (attachFollowers): agora
`World.newGroupStandGround` por `partyStandGround` (cena, loader, mercenários do piloto); seguir é o Defend do jogador. O registro de
Igles/Dina leva o corpo e a mochila (0x4ebd5f guarda a unidade inteira; o corpo é vestido pelo 0x512638). Testes: test:campaign seções
9 e 10. Piloto: a 32 por um posto do Igles no corredor do espadachim (63,30) desde o começo — ele foge quando sobram ≤ 2 bandidos e o
Igles o alcança no caminho; vitória real da 32 para os 4 heróis. A 60 (Dina na cratera a ≤ 3,5 da (47,69), dentro do ≤ 4 do T4) ainda
falha por morte do Igles/Dina ou do herói. Vitórias reais: guerreiro 10/20/21/32; guerreira, mago e maga 10/20/21/30/32.
Não medido: um herói forte no meio da campanha — não há save de jogo real além do começo (os saves de Kaarg/druidas são derivados do
herói do New Game) e a vitória do original só enche vida e mana (0x4ebd5f), sem experiência.

**Parte 9 (2026-12-05): o Igles entra ao abrir a taverna.** O 0x48b885 (mensagem 0x42b) é a abertura da taverna — põe as telas
+0x104/+0x108/+0x10c (tavernas 0x49a428, 0x49bd95, 0x49e187) e manda o ScenarioEnterInn ao Server_InnNpcCreate 0x4f312a —, não a
entrada na cidade; o outro chamador do 0x4f312a é a volta da vitória (0x4852d8, vars[773]). No original (harness, kaarg_30): no load,
no mapa e de volta a Kaarg pelo mapa só o npc 21 no jogador do herói; com a taverna aberta, 21 e 22. `joinFromInn` saiu do
`enterTown` para o `enterInn` (InnScene, e2e); o oráculo do DLL compara o grupo em cada passo. Teste: run.ts.

**Fechamento (2026-12-05).** Conferido contra o original: o estado da campanha contra o Scenario.dll em 20 traços (vars, locais,
local atual, lojas, frequentadores, vídeos e grupo iguais em todos os passos); as regras do exe portadas e medidas (estoque 0x522767,
troca de mapa 0x4ebd5f com registro, corpo e mochila, Stand ground no começo, Igles na taverna); o fluxo inteiro (e2e) com recarga em
cada ponto de salvamento idêntica; vitórias reais guerreiro 10/20/21/32, guerreira, mago e maga 10/20/21/30/32. Em aberto (o piloto
para aqui; o resto segue forçado no e2e; lista em notes/campaign.md):
1. Herói forte no meio da campanha medido no original (pede um save de jogo real em 31/41 ou uma sessão longa pelo harness).
2. Vitórias reais de 31 e das 40–110: caem por morte do herói ou do Igles/Dina (causas 3/4) e pela causa 5 da 52 — força do grupo.
3. Planos do piloto para 53 e 63–110.

### F7 — Acabamento
Efeito real das opções do jogo (#28), som e música por região, vídeos não comparados (#30), contagem de mortes da fama (#18), atalhos
extras (F10, Home, =, −, H, F: manter só se o usuário quiser), formato do save e o que ele guarda (névoa).

**F7, o que a frente parada deixou (2026-12-05):** (1) #18 o abate da fama: o pacote da unidade com o +0x184 novo 2..4 vindo de < 2 e
o dono hostil ao jogador local (0x41e830) → hall+0x598 +8 (g_400000 ~7175; o caso 5 e a queda não contam); portado
(`MapView.onClientStage`), IGUAL. (2) #28 as opções já têm efeito (sombras 0x406f43, luz/animação 0x4417fa, números 0x45c4ea, cores,
AutoCast): o "só são gravadas" do GAME_DIFFS saiu. (3) #30 os vídeos: cada um é `<nome>01.smk` + `.reg` (0x48f919, partes 01..99); o
0x4c3ff1 lê os Fading do .reg e o 0x4c4561/0x4c4840 os ligam no quadro (0→1,0 nos quadros 0–5, 1,0→0 nos 5 últimos; knights sem fade).
O nosso toca sem fade [est: a captura da abertura não viu o fade]; não mexido. (4) O save: 0x4eb715/0x4e9b95 ("Bsg&", ≥ 0xbad0002,
CArchive comprimido) e a ordem do 0x4ec732 (jogadores com a tabela de 0xa00 bytes +0x44 = o +0x3f70 do cliente pelo pacote 0xba, o
conhecimento dos itens [est]; unidades; o mapa recarregado do .alm com as células mudadas; IA; …): só o servidor, a névoa explorada
do cliente não está no save [est] — o nosso grava a névoa (`ui.fog`) e a câmera. (5) Os atalhos (0x484a76/0x48509b/0x40c8a0): F10 é o
7.º atalho de magia/item no original, Home/=/−/H/F sem Ctrl não fazem nada no original, E
e I iguais; a tabela em notes/visual-magias.md; o nosso agora igual (pedido do usuário em 05/12; o exportar/importar dos saves fica). (6) `pickMusicTrack` com teste
(mission/music_test.ts, a regra do 0x4754e9). Os fades dos vídeos e a névoa no save: feitos (2131e40); o F10: feito.

### F8 — Dificuldades fácil e difícil (por último, pedido do usuário em 31/10)
Só o normal (`[0x6044c4]+0xd8` = 2) está conferido. Ler no exe os fatores de vida de 1 e 3 (0x561bf9, 0x4a2908; hoje 0,5/1,5
estimados em `applyDifficulty`), dumps do oráculo com +0xd8 = 1 e 3, `loadcmp` nas 46 missões nas três dificuldades, e procurar
todo outro uso da dificuldade no exe (experiência, IA, dinheiro).

### Depois de F0–F8
Passada de nomes legíveis em `game/src/sim/exe/`. Compressão e multiplayer **só por decisão do usuário**.

## Paralelismo

Duas filas ao mesmo tempo: **sim** (F2, uma sessão por vez em `game/src/sim/`) e **apresentação** (F0 → F3/F4, uma sessão por
elemento em `game/src/mission/`, `ui/`, `scenes/`, `town/`). F5–F7 entram quando uma fila esvazia. Rodadas de bugs do usuário (F1)
têm prioridade sobre as duas.
