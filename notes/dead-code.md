# Código morto e recursos não usados no original (frente DEAD-CODE, 19/10)

Fonte: análise ESTÁTICA, só leitura, do `C:\GOG Games\Rage of Mages II\allods2.exe` (GOG). Nada foi executado (nem o jogo nem o
harness). Ferramentas descartáveis no scratchpad da sessão (capstone + pefile do `.venv`): `cg.py` (descida recursiva frouxa),
`cg2.py` (descida recursiva estrita), `gaps.py`, `anyref.py`, `funcs.py`, `strs.py`, `appendix.py`, `a2dis.py`.

## Conclusões mais interessantes (primeiro)
1. **A Escola de Magia NÃO tem código morto**: não sobrou nenhuma rotina de treino sem chamador. A arte (`Trener_l.bmp`), o som
   (`SFX\Town\School\Point.wav`) e o texto 231 "Train" são usados pelo código vivo; só falta o caso do bit 4 no clique de Plagat
   (`0x4cace7`). É um handler vazio, não uma função cortada. Para replicar seria preciso inventar a tela, porque não há o que copiar.
2. **IA de conjurador antiga** `0x57a608` (353 B), logo antes da versão usada `0x57a769`. Se o dono é humano, usa a magia escolhida
   (`0x56b059`). Para a IA, a prioridade é FIXA: Prismatic Spray (11) > Stone Curse (18, só se o alvo não tem o bit `+0x144 & 0x40000`)
   > Lightning (10) > Fire Arrow (1), e vale a primeira magia do livro (`0x51c391`) cujo custo `+0xc` ≤ mana `+0x9a`; lança por `0x56c72b`.
   A versão viva sorteia por pesos (`0x57c9a0`.., `rand(100)`). Classificação: versão anterior, inofensiva. Não vale replicar.
3. **Patrulha de teste com coordenadas fixas** `0x56f111` (420 B, tarefa de IA). Roda o Guard (`0x56a5fc`); sem alvo, se o posto tem
   x < 0x55 e a unidade y < 0x48, vai para (x=100, y=rand 60..70); se o posto tem x > 0x55 e y > 0x62, vai para (x=70, y=rand 60..70)
   (`0x57aff0` = rand no intervalo; `0x56c8af` = mover). É claramente um teste de um mapa específico, de depuração. Não replicar.
4. **Carregador de scripts em TEXTO** (`World\Mission\scr_<nome>`, formato .reg: seções `Variables`, checks com
   `Type/Param/Unit/Group/Player/Unit2/Group2/Player2`, `Instants`, `SelfDestruct`; log "SCRIPT: Script %s is loaded", "%d checks,
   %d instants, %d patterns") em `0x574316`..`0x577982` (~7 KB, 0x5756a1, 0x5758bb, 0x575bf9, 0x576334, 0x576992...). O jogo final
   lê os scripts embutidos no .alm. É o formato de trabalho do editor e ficou como ferramenta/legado. Útil como DOCUMENTAÇÃO dos
   campos (os nomes Unit2/Group2/Player2 confirmam os operandos dos checks).
5. **Compilador de dados .reg → data.bin** dentro do exe: `Items.reg`, `Shapes.reg`, `Materials.reg`, `Buildings.reg`,
   `Spells.reg`, `Data_updated.lst`, ".reg processed", tabela impressa "Table of Armor Items" (Slash/Pierce/Crush/Absorb, Shields,
   Material) em `0x4fb5cc`..`0x4fba16`, `0x4fde1d`, `0x4fe063`..`0x4fe139`, `0x4fee52`, mais o parser .reg/.ini (`0x4e4f85`..`0x4e5f84`,
   `0x4e63a3`, `0x4e717b`..`0x4e7e57`: "could`t open ini file", "Types of multi-string keys should be equal", "not an int array
   associated with specified key"...). Ferramenta de desenvolvedor.
6. **Depuração** (despejos em arquivo, sem chamador): `dbg_grp.txt` (`0x5715a0`: imprime a máscara 256×256 da região de um grupo de
   IA, "Region is (%d,%d)x(%d,%d)"); `dbg_alt.txt` (`0x5527bf`: grade de altura/custo `[%-2d:%-2d]%-2d(%-2d,%-2d)=%-5d`);
   `srv_send.txt` (`0x4e1ac9`: lê linhas de um arquivo e manda cada uma como comando ao servidor por `0x4e174f`, ou seja, um "macro" de
   console); `c:\structures.ini` (`0x559070`: só enumera os nomes das seções e não faz nada, um stub); `Packer1.dat`/`Packer2.dat`
   (`0x50104d`/`0x5011aa`: grava/lê as estatísticas do compressor de pacotes de rede, "CHLDriver::SaveCompressorsStatistics");
   texto das falhas do DirectSound (`0x45b191`); `0x4a6ee8`/`0x4a6fcc` (grava/lê uma matriz N×N de int, cache de tabela).
7. **Variante morta da loja** `0x525a7f` (1256 B) / `0x525606` com pesos gaussianos `exp(-x²)`: já descrita em notes/shop-stock.md,
   e confirmada aqui como sem chamador.
8. **Multiplayer/servidor (legado)**: `0x43a128` "Turn %d. %d players online" (linha de status do servidor dedicado); `0x4ea472`
   gravação de personagem no servidor `%schr\%s\%u%u.a2c` (variante); `0x48ff5f` `game%04d.chr`; `0x4902e4` diálogo `*.a2c`;
   `0x4ec6c2` "can't Run server because Init was not successfull" (Suspend/ResumeThread); `0x50b2ce`..`0x50d969` partes do driver de
   rede `CLlDriver` (GetBlockSizeDp, ERROR/WARNING/"Unrecognized error value").
9. Mensagens de erro do servidor em funções inteiras sem chamador: `0x5190e4` ("Invalind spell … - no such ID"), `0x521676`
   ("client tries to merge different items"), `0x522c18` ("Invalid shop transaction - no such customer"), `0x52a319` (merge, 2ª cópia).
   São validações de pacotes que ficaram sem uso. Inofensivas.
10. Variante de leitura de texto de missão `0x4de12a` (`#quest%d` no buffer `0x6227c4`, irmã de `#briefing%d/#title%d/#town%d...`).
   Os textos de quest existem em `main\text\quest.txt` e são lidos por outro caminho vivo (`quest%d`, 0x496f3e, missões da taverna
   multiplayer). Inofensivo.

## Método e números
- Raízes: entry point + (frouxo) todo ponteiro alinhado para .text nas seções de dados, ou (estrito) só os objetos de dados
  (vtables, message maps, tabelas) referenciados por código ou dado VIVO, em ponto fixo. Tabelas de `jmp [reg*4+T]` são seguidas.
  O exe não tem relocações.
- Validação: para cada candidata conferi por força bruta se existe QUALQUER `call/jmp/jcc rel32` ou o endereço absoluto em qualquer
  byte do arquivo. Só sobraram acertos vindos de outras funções mortas ou de vtables de classes mortas (e 3 coincidências dentro de
  instruções).
- Fronteira biblioteca: a partir de ~`0x57d000` é MFC 4.2/CRT estáticos (`_ftol` 0x582c0c, `abs` 0x582c40, CString 0x59de4c...).
- Código do jogo (< 0x57d000): **652 funções sem nenhum chamador, ~120 KB** (de ~1,5 MB). 477 delas têm ≥ 40 B (116 KB).
  Na biblioteca: 676 funções (~98 KB), MFC/CRT não usados, inofensivos.
- Classe inteira morta (vtable só referida por construtor morto): `0x5cbc28` (método `0x44dcb0`), `0x5d00e8` (lista rolável,
  métodos `0x4d967d`/`0x4d9b2f`/`0x4d9ed8`, msg 0x46e), `0x5d0c78` (`0x541070`, `0x50bd50`), `0x5d1568`, `0x5d1c90`/`0x5d1ca8`.
- O build é sem otimização (todo `push ebp; mov ebp,esp`) e sem /OPT:REF, por isso sobram muitos construtores/sobrecargas não usados:
  137 funções "grava vtable e chama construtores-base" são **construtores/cópias não usados** (p.ex. `0x4ca140`/`0x4ca350` construtor
  padrão e cópia da cidade de Plagat, vtable 0x5cfac8; `0x4ce105`/`0x4ce483` acampamento; `0x4d0852`/`0x4d0ba0` Kaarg; `0x534106`
  construtor alternativo do mundo, w×h).

| sistema (faixa) | funções ≥ 40 B | bytes |
|---|---|---|
| IA/caminho/combate 0x540000–0x578000 | 151 | 39 249 |
| parser .reg/.ini, cliente 0x4e2000– | 23 | 10 945 |
| servidor/rede 0x4f3000– | 39 | 8 610 |
| gráficos DIB/áudio 0x450000– | 25 | 6 144 |
| carga de mapa/hall 0x4a0000– | 22 | 5 825 |
| servidor: itens/lojas | 24 | 5 239 |
| lojas 0x4b0000– | 16 | 5 013 |
| cidades 0x4c0000– | 14 | 4 491 |
| mapa-múndi/animação 0x470000– | 18 | 4 233 |
| framework de UI | 28 | 4 035 |
| demais (núcleo, menus, HUD, taverna...) | 117 | 22 435 |

Outras leituras pontuais (inofensivas): `0x4c7ab0`/`0x4c7c02` traçado de linha animada (Bresenham + timeGetTime), `0x470803`
desenho de painel em 3 faixas, `0x45cf9f` quebra/justificação de texto, `0x557ad0` direção entre duas unidades, `0x569ce2` contagem
de unidades/estruturas num quadrado ±8 células (`0x55201a`/`0x552079`; talvez escolha de alvo de área da IA), `0x4d967d` rolagem
de lista.

## Strings do exe sem referência viva
Da varredura de .rdata/.data: 2122 vivas, **299 só referidas por código morto**, 116 sem nenhuma referência (quase todas nomes de tipo
RTTI `.?AV...` de exceções MFC). As de jogo só referidas por código morto estão nos itens acima. Destaques: `graphics\inventory\`+`.16a`
(`0x438c8e`, carregador de sprite de inventário alternativo), "Static text" (`0x43c48e`), "Computer" (`0x5fb6b8`, sem ref de código),
"SCRIPT: ..." (carregador textual), ".reg"/Items.reg..., Packer*.dat, dbg_*.txt, mensagens do DirectSound e do `CLlDriver`.

## Motor de script: o que nenhuma missão usa (57 .alm: 46 da campanha + mapas soltos)
Despachos no exe: valores/condições `0x574955` (casos 1..27, handlers a partir de `0x576fc8`); ações `0x574f3f` (casos 1..39;
subcomandos de grupo em `0x577d16`).
| opcode | o que o exe faz | classificação |
|---|---|---|
| **V22 Teleportation** (De X/Y → Para X/Y) | acha a unidade na célula de origem e a teleporta (`0x55a96c`, a mesma rotina da magia Teleport): um "portal" escrito como condição (detalhe em notes/script-teleportation.md) | **cortado, visível ao jogador; replicado** (`MissionHost.teleportation`) |
| A31 Set Repop Delay | implementado; repop só existe nos mapas multiplayer | legado MP |
| A37 Set music node, A65540 Change next music, A65539 Outpost | caem no default: log "Script: Bad instant %d." e nada acontece (0x10003 não aparece no exe) | cortado/inacabado, invisível |
| V2 na caixa, V3 no círculo, V20 nº de prédios, V27 centrado no tile; A27 Teleport unit, A26 Set building HP (+0x42), A11 Give item, A7 Set formation, A1 Increment stage; grupo Roam(17), Dwell(18) | implementados, sem uso nas missões | inofensivo |
| grupo Swarm(2) | só em Beach.alm (MP) | legado MP |
| V11, V13, A9 (fora dos .ini) | stubs vazios | depuração |
| V12, A14/A15 | implementados, sem descrição nos .ini | não decifrado |

## data.bin: definidos e nunca usados (mapas, scripts, lojas, IA)
- **Magia Diamond Dust**: está no data.bin (Scroll/SuperScroll, `castSpell=Diamond_Dust`) e em `teachSpell=Diamond_Dust` no exe, mas
  fica fora das 29 magias exportadas; o projétil `projectiles/diamonddust` não está no projectiles.reg. Projéteis `freeze`/`smallxpl` e
  sons `magic/freeze.wav`, `sacrifice.wav` também não têm referência. **Cortado; vale investigar**.
- **NPCs de missões que não existem**: M130_Veglud (520), M120_BrigandChief (524), M151_Lord (521); há fala `npc520talk7` em texts,
  mas a Scenario.dll nunca os põe na taverna. Também CH_HeraldFromSkrakan/Layrisha, CH_FriendOfKnight, CH_BrigandsBoss e Mxx 518/519/522/523.
  São missões cortadas (só texto). Não replicar.
- Unidades: templates 17/18/20 (cavaleiro desarmado/espada/lança) e 78 Root/Plant sem tipo em units.reg (os sprites
  `cavalrypike/sword` estão sem dono); tipos 27 "Catapult 2" e 2 "Unarmed Fighter w/ Shield" têm sprite e nenhum template;
  ~230 templates fora da campanha (25 só em MP). Cortado/legado.
- Itens: Ring (0x0e60), poções de atributo (1.000.000 de ouro), Fighter/Mage Bonus, equipamento "Skeleton", alguns de couro.
  Estruturas 37 (ponte horizontal), 50 (Training School 2), 54 (Skrakan Tower 1) fora de todos os mapas.

## .res: entradas sem referência no exe/DLL/dados
main.res `text/namemake.exe` (um executável!), `itemserv.txt`, `sites.txt`, `logo/monolith.bmp`, `buka.bmp`; graphics: 83 quadros-fonte
`town_druid/lizard/a1*.bmp` (o exe usa os sprites.16a), `inn/l|rbutton*`, `tav_09`, `chrgen/rollstatsl`, `cursors/ru.256`; sfx: `units/catapult/*`
(7), `monsters/wolf/pitchup/*`, `mess_in/out`, `print`, `sheep2/3`, `bird1/2`; speech `shop/s01i9p2.wav` (nome errado, inalcançável).
`heroes_l` é montado pelo exe (não é órfão). Os 11 .alm soltos na raiz (Beach, CROSS2, Fury, Inout, Kids3, Muddle, Rivers, SHALLOW, Tier,
redhat, sholotl) são **todos multiplayer** (taverna, lojas, repop, recPlayers 4–16).

## Linha de comando e configuração não documentadas
Todas são lidas com `strstr(m_lpCmdLine, ...)` (substring, sensível a maiúsculas). Só `-cfg"…"` está no README.
`-window` (0x4815ec, janela), `-640/-800/-1024` (resolução; o padrão vem do registro RESOLUTION), `-safevideo` (blit linha a linha),
`-nomusic`, **`-trace`** (rede verbosa na tela + `error.log`/`pkt.log`), `-latency N` (50..10000), `-timeout N` (1..120 s), `-waitforever`,
`-startserver`/`.asl` (só pulam vídeos), `-map"x"` e `-ip"a.b.c.d"` (servidor dedicado), `-protocol0..4`, `-female`/`-mage`/`-name…`
(herói pré-definido no modo 2), `-internetserver` (= `-saveonserver`). server.cfg: `Protocol=`, `LogFile`, `ChrBase`, `ServerID`,
`Save=client|server`, `[Maps]` (rotação) e `[BannedIPs]`. WIN.INI `[Allods Server] BaseDir`. Tecla **Pause** (0x484af8) só no solo:
"Game paused. Click OK to continue." (fora do README). Flag `[0x627598]` testado 29× e nunca escrito (modo sem vídeo cortado).
Comandos `#`: nada além de notes/cheats.md.

## ROM2 Map Editor.exe e Scenario.dll
- Editor: só 1,9 KB não alcançados (tabelas de switch e CRT); **nenhuma função própria morta**. O que o editor tem e o jogo não mostra:
  diálogos "Traps Manager", "Cast from structure", "Tavern Quests" (Kill 'em All / Delivery Item / Raise Dead: quests de taverna MP),
  "Music Change point" (raio + 4 temas), flags de unidade Quest Intersept/Escort (bits 1/2), "Usable Pointer info", Light settings.
  Formatos já descritos em notes/alm-format.md. Falta conferir se o exe lê Intersept/Escort.
- Scenario.dll: código próprio em 0x10001000–~0x10004300 sem funções mortas (só 2 operadores CArchive inline da MFC). 18 exports
  ligados POR ORDINAL em `0x481940` (ordinais 1–3 e 5–19; **o ordinal 4 não existe**, um export removido). **`ScenarioIsMissionAvailable`
  (ordinal 17, ponteiro `[0x627290]`) é obtido e nunca chamado**: gancho morto. Os outros 17 são chamados.

## Vestígios de Rage of Mages 1
Nenhum direto: não há strings "Rage of Mages" sem o "2", nem "Allods 1", `.rom` ou formatos do 1. A pasta `Allods\` do GOG só tem
`dummy.txt`. O legado visível é o do servidor/multiplayer ("Allods Server", personagens `.a2c` no servidor) e das ferramentas internas.

## Apêndice: funções do jogo sem chamador (≥ 40 B, geradas)
Colunas: endereço, tamanho (B), sistema (pela faixa de endereço), pistas automáticas (strings, APIs, dados .rdata, chamadas com
string), classificação heurística. "construtor/overload não usado" = grava vtable em [this].

| VA | B | sistema | pistas | classificação |
|---|---|---|---|---|
 0x40123a  228   núcleo/gráficos   chama: "FATAL ERROR: can't load "   inofensivo/indeterminado  
 0x40131e  239   núcleo/gráficos   chama: "FATAL ERROR: can't load "   inofensivo/indeterminado  
 0x40140d  228   núcleo/gráficos   chama: "FATAL ERROR: can't load "   inofensivo/indeterminado  
 0x40171a  67   núcleo/gráficos   -   inofensivo/indeterminado  
 0x401c20  56   núcleo/gráficos   -   inofensivo/indeterminado  
 0x401ea0  53   núcleo/gráficos   -   inofensivo/indeterminado  
 0x401fe8  197   núcleo/gráficos   dados .rdata 0x5cb070 — chama: @CopyRect; "}z["   construtor/overload não usado (inofensivo)  
 0x405250  317   núcleo/gráficos   APIs: timeGetTime   inofensivo/indeterminado  
 0x4068da  797   núcleo/gráficos   -   inofensivo/indeterminado  
 0x406bf7  747   núcleo/gráficos   -   inofensivo/indeterminado  
 0x406eff  68   núcleo/gráficos   -   inofensivo/indeterminado  
 0x41a495  90   núcleo/gráficos   chama: @GetTickCount   inofensivo/indeterminado  
 0x41abdc  265   núcleo/gráficos   chama: @GetTickCount   inofensivo/indeterminado  
 0x41be58  127   núcleo/gráficos   dados .rdata 0x5cd410 — chama: ".256"   construtor/overload não usado (inofensivo)  
 0x41c79a  70   núcleo/gráficos   chama: @GetTickCount   inofensivo/indeterminado  
 0x4232e8  101   mapa .alm/UI base   strings: _2B — chama: "%X"   inofensivo/indeterminado  
 0x423edd  365   mapa .alm/UI base   strings: o2B — chama: "_2B"; "%X"   inofensivo/indeterminado  
 0x4240cb  709   mapa .alm/UI base   chama: "%X"   inofensivo/indeterminado  
 0x425df4  552   mapa .alm/UI base   strings: ?2B   inofensivo/indeterminado  
 0x426541  83   mapa .alm/UI base   -   inofensivo/indeterminado  
 0x428320  43   mapa .alm/UI base   só na vtable de classe morta   inofensivo/indeterminado  
 0x4283a0  43   mapa .alm/UI base   APIs: CreateCompatibleBitmap   inofensivo/indeterminado  
 0x428480  161   mapa .alm/UI base   dados .rdata 0x5cb4c8 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x429388  67   mapa .alm/UI base   -   inofensivo/indeterminado  
 0x42a093  94   mapa .alm/UI base   dados .rdata 0x5cb540   construtor/overload não usado (inofensivo)  
 0x42a3c9  122   mapa .alm/UI base   dados .rdata 0x5cb5b8 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x42afcf  131   mapa .alm/UI base   dados .rdata 0x5cb630   construtor/overload não usado (inofensivo)  
 0x42d329  116   mapa .alm/UI base   dados .rdata 0x5cb6a8   construtor/overload não usado (inofensivo)  
 0x42e734  122   mapa .alm/UI base   dados .rdata 0x5cb730 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x42f39c  122   mapa .alm/UI base   dados .rdata 0x5cb7a8 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x4301ee  134   menus/UI   dados .rdata 0x5cb820   construtor/overload não usado (inofensivo)  
 0x431511  84   menus/UI   dados .rdata 0x5cb898   construtor/overload não usado (inofensivo)  
 0x432043  109   menus/UI   dados .rdata 0x5cb920 — chama: @timeGetTime   construtor/overload não usado (inofensivo)  
 0x432584  393   menus/UI   dados .rdata 0x5cb998 — chama: "Master Oberic"   construtor/overload não usado (inofensivo)  
 0x438736  124   menus/UI   dados .rdata 0x5cba38   construtor/overload não usado (inofensivo)  
 0x438c8e  246   menus/UI   strings: .16a; graphics\inventory\ — chama: "%02d%02d%03d"; "2}["   inofensivo/indeterminado  
 0x439b32  60   menus/UI   -   inofensivo/indeterminado  
 0x439b6e  122   menus/UI   chama: @HeapFree   inofensivo/indeterminado  
 0x439be8  56   menus/UI   -   inofensivo/indeterminado  
 0x439c20  83   menus/UI   -   inofensivo/indeterminado  
 0x43a128  56   menus/UI   strings: Turn %d. %d players online — chama: @PostMessageA   depuração/ferramenta  
 0x43b1c5  84   menus/UI   dados .rdata 0x5cbad0   construtor/overload não usado (inofensivo)  
 0x43b285  96   menus/UI   dados .rdata 0x5cbad0   construtor/overload não usado (inofensivo)  
 0x43b75e  193   menus/UI   dados .rdata 0x5cbb70   construtor/overload não usado (inofensivo)  
 0x43b960  119   menus/UI   dados .rdata 0x5cbb88   construtor/overload não usado (inofensivo)  
 0x43c420  110   menus/UI   dados .rdata 0x5cbc28 — chama: "Static text"   construtor/overload não usado (inofensivo)  
 0x43c48e  143   menus/UI   strings: Static text — só na vtable de classe morta   inofensivo/indeterminado  
 0x44498d  83   vídeo/registro/UI   dados .rdata 0x5cc438   construtor/overload não usado (inofensivo)  
 0x4449e0  357   vídeo/registro/UI   strings: (	b — só na vtable de classe morta   inofensivo/indeterminado  
 0x444b61  151   vídeo/registro/UI   chama: @PostMessageA — só na vtable de classe morta   inofensivo/indeterminado  
 0x44dcb0  43   vídeo/registro/UI   só na vtable de classe morta   inofensivo/indeterminado  
 0x44e2f0  43   vídeo/registro/UI   só na vtable de classe morta   inofensivo/indeterminado  
 0x451230  70   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x451276  230   gráficos DIB/áudio   strings: Empty bitmap file; Invalid bitmap file — APIs: CreateFileA,CreateFileMappingA,GetFileSize,GetLastError   inofensivo/indeterminado  
 0x45135c  422   gráficos DIB/áudio   APIs: CreateFileA,CreateFileMappingA,GetLastError,MapViewOfFile — chama: @DeleteObject; @GlobalUnlock   inofensivo/indeterminado  
 0x451502  136   gráficos DIB/áudio   chama: @DeleteObject; @GlobalUnlock   inofensivo/indeterminado  
 0x45158a  73   gráficos DIB/áudio   APIs: RealizePalette,SelectPalette   inofensivo/indeterminado  
 0x4515d3  173   gráficos DIB/áudio   APIs: SelectPalette,SetDIBitsToDevice   inofensivo/indeterminado  
 0x451680  86   gráficos DIB/áudio   APIs: CreateDIBSection   inofensivo/indeterminado  
 0x4517ca  229   gráficos DIB/áudio   APIs: CreatePalette,GetDeviceCaps,GetSystemPaletteEntries   inofensivo/indeterminado  
 0x4518af  74   gráficos DIB/áudio   APIs: CreateDIBitmap   inofensivo/indeterminado  
 0x4518f9  719   gráficos DIB/áudio   strings: Unable to compress this DIB; Driver can't do compression — APIs: DeleteObject,GetDIBits,SelectPalette — chama: @DeleteObject; @GlobalUnlock   inofensivo/indeterminado  
 0x4521f0  40   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x452e3a  79   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x452e89  69   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x45695b  72   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x456a1c  145   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x456aad  741   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x456d92  619   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x45a137  107   gráficos DIB/áudio   dados .rdata 0x5cd258   construtor/overload não usado (inofensivo)  
 0x45adb4  51   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x45b191  477   gráficos DIB/áudio   strings: The request completed successfully. ; The request failed because resources, su; The object is already initialized.    inofensivo/indeterminado  
 0x45b600  149   gráficos DIB/áudio   dados .rdata 0x5cd288   construtor/overload não usado (inofensivo)  
 0x45c5b7  177   gráficos DIB/áudio   chama: @InterlockedIncrement   inofensivo/indeterminado  
 0x45cf9f  790   gráficos DIB/áudio   dados .rdata 0x5cd338 — chama: @InterlockedDecrement; @lstrlenA   construtor/overload não usado (inofensivo)  
 0x45d58f  260   gráficos DIB/áudio   chama: @lstrlenA   inofensivo/indeterminado  
 0x45d797  156   gráficos DIB/áudio   -   inofensivo/indeterminado  
 0x46260b  73   HUD/vista da missão   dados .rdata 0x5cd578   construtor/overload não usado (inofensivo)  
 0x462b43  904   HUD/vista da missão   dados .rdata 0x5cd5d0 — chama: "%X"   construtor/overload não usado (inofensivo)  
 0x46e52f  316   HUD/vista da missão   dados .rdata 0x5cd760 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x46e7c1  330   HUD/vista da missão   dados .rdata 0x5cd760 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x470803  846   mapa-múndi/animação   chama: @InterlockedDecrement; @InterlockedIncrement   inofensivo/indeterminado  
 0x470b51  89   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x470baa  968   mapa-múndi/animação   chama: @PtInRect   inofensivo/indeterminado  
 0x472537  185   mapa-múndi/animação   dados .rdata 0x5cd410   construtor/overload não usado (inofensivo)  
 0x474427  289   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x4796cc  87   mapa-múndi/animação   dados .rdata 0x5cd880   construtor/overload não usado (inofensivo)  
 0x479a4e  113   mapa-múndi/animação   dados .rdata 0x5cd898 — chama: "%X"   construtor/overload não usado (inofensivo)  
 0x47b0d6  87   mapa-múndi/animação   dados .rdata 0x5cd8b0   construtor/overload não usado (inofensivo)  
 0x47b4c3  193   mapa-múndi/animação   dados .rdata 0x5cd8c8 — chama: "%X"   construtor/overload não usado (inofensivo)  
 0x47b6ef  71   mapa-múndi/animação   dados .rdata 0x5cd8e0   construtor/overload não usado (inofensivo)  
 0x47ca47  117   mapa-múndi/animação   dados .rdata 0x5cd8f8   construtor/overload não usado (inofensivo)  
 0x47d4dd  149   mapa-múndi/animação   dados .rdata 0x5cd910   construtor/overload não usado (inofensivo)  
 0x47df36  123   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x47dfb1  140   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x47e03d  118   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x47e0b3  125   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x47e130  486   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x47e316  47   mapa-múndi/animação   -   inofensivo/indeterminado  
 0x48b2a5  150   hall/menus/personagem   -   inofensivo/indeterminado  
 0x48ff5f  81   hall/menus/personagem   strings: game%04d.chr — chama: @lstrlenA   inofensivo/indeterminado  
 0x4902e4  481   taverna/personagem   strings: *.a2c; %d — APIs: DeleteFileA — chama: "C\nI"; "*.*"   legado multiplayer  
 0x4941d0  112   taverna/personagem   dados .rdata 0x5ce478   construtor/overload não usado (inofensivo)  
 0x4945c4  119   taverna/personagem   chama: "h$A_"   inofensivo/indeterminado  
 0x49463b  123   taverna/personagem   chama: "h$A_"   inofensivo/indeterminado  
 0x495ffc  122   taverna/personagem   dados .rdata 0x5ce4f0 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x4974e3  291   taverna/personagem   dados .rdata 0x5ce568   construtor/overload não usado (inofensivo)  
 0x49a386  162   taverna/personagem   dados .rdata 0x5ce5f0   construtor/overload não usado (inofensivo)  
 0x49cd96  185   taverna/personagem   APIs: timeGetTime — dados .rdata 0x5ce710   construtor/overload não usado (inofensivo)  
 0x49f259  250   taverna/personagem   APIs: timeGetTime — dados .rdata 0x5ce828   construtor/overload não usado (inofensivo)  
 0x4a1130  184   carga de mapa/hall   dados .rdata 0x5ce8c8   construtor/overload não usado (inofensivo)  
 0x4a12b8  196   carga de mapa/hall   dados .rdata 0x5ce8c8   construtor/overload não usado (inofensivo)  
 0x4a1d1f  223   carga de mapa/hall   chama: ".16a"   inofensivo/indeterminado  
 0x4a2b2b  143   carga de mapa/hall   dados .rdata 0x5ce978   construtor/overload não usado (inofensivo)  
 0x4a2c5f  153   carga de mapa/hall   dados .rdata 0x5ce978   construtor/overload não usado (inofensivo)  
 0x4a4347  165   carga de mapa/hall   dados .rdata 0x5cea28   construtor/overload não usado (inofensivo)  
 0x4a543d  2257   carga de mapa/hall   strings: M7R; Incorrect map - not a map file; Incorrect map - block counter incorrect — dados .rdata 0x5cea28   construtor/overload não usado (inofensivo)  
 0x4a62fd  245   carga de mapa/hall   -   inofensivo/indeterminado  
 0x4a6ee8  228   carga de mapa/hall   chama: "2}["; "2}["   inofensivo/indeterminado  
 0x4a6fcc  311   carga de mapa/hall   chama: "2}["; "2}["   inofensivo/indeterminado  
 0x4a7120  182   carga de mapa/hall   dados .rdata 0x5cec48   construtor/overload não usado (inofensivo)  
 0x4a72a4  194   carga de mapa/hall   dados .rdata 0x5cec48   construtor/overload não usado (inofensivo)  
 0x4a86d7  110   carga de mapa/hall   chama: "}z["   inofensivo/indeterminado  
 0x4a8ec6  208   carga de mapa/hall   -   inofensivo/indeterminado  
 0x4aa140  177   carga de mapa/hall   dados .rdata 0x5ced10   construtor/overload não usado (inofensivo)  
 0x4ab696  43   carga de mapa/hall   dados .rdata 0x5ced98   construtor/overload não usado (inofensivo)  
 0x4ab720  51   carga de mapa/hall   dados .rdata 0x5cee10   construtor/overload não usado (inofensivo)  
 0x4ab79e  63   carga de mapa/hall   dados .rdata 0x5cee10   construtor/overload não usado (inofensivo)  
 0x4ad541  61   carga de mapa/hall   dados .rdata 0x5cee88   construtor/overload não usado (inofensivo)  
 0x4ad5d3  73   carga de mapa/hall   dados .rdata 0x5cee88   construtor/overload não usado (inofensivo)  
 0x4ade34  273   carga de mapa/hall   dados .rdata 0x5cef00   construtor/overload não usado (inofensivo)  
 0x4ae06e  285   carga de mapa/hall   dados .rdata 0x5cef00   construtor/overload não usado (inofensivo)  
 0x4b07fa  41   lojas   dados .rdata 0x5cef88   construtor/overload não usado (inofensivo)  
 0x4b0864  53   lojas   dados .rdata 0x5cef88   construtor/overload não usado (inofensivo)  
 0x4b10d0  216   lojas   dados .rdata 0x5cf000   construtor/overload não usado (inofensivo)  
 0x4b11a8  212   lojas   dados .rdata 0x5cf000   construtor/overload não usado (inofensivo)  
 0x4b2b42  287   lojas   dados .rdata 0x5cf0c0   construtor/overload não usado (inofensivo)  
 0x4b46d8  143   lojas   dados .rdata 0x5cf180   construtor/overload não usado (inofensivo)  
 0x4b4767  232   lojas   dados .rdata 0x5cf180   construtor/overload não usado (inofensivo)  
 0x4b5325  255   lojas   dados .rdata 0x5cf240   construtor/overload não usado (inofensivo)  
 0x4b6a62  336   lojas   dados .rdata 0x5cf300   construtor/overload não usado (inofensivo)  
 0x4b6ce7  297   lojas   dados .rdata 0x5cf300   construtor/overload não usado (inofensivo)  
 0x4b80d3  47   lojas   -   inofensivo/indeterminado  
 0x4b83e0  99   lojas   -   inofensivo/indeterminado  
 0x4b9bb3  322   lojas   dados .rdata 0x5cf398   construtor/overload não usado (inofensivo)  
 0x4ba3a0  1695   lojas   dados .rdata 0x5cf398,0x5cf448   construtor/overload não usado (inofensivo)  
 0x4bc599  733   lojas   dados .rdata 0x5cf458   construtor/overload não usado (inofensivo)  
 0x4bf069  45   lojas   dados .rdata 0x5cf570   construtor/overload não usado (inofensivo)  
 0x4c129d  45   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cf6b8   construtor/overload não usado (inofensivo)  
 0x4c61a0  71   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cf918   construtor/overload não usado (inofensivo)  
 0x4c6246  73   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cf918   construtor/overload não usado (inofensivo)  
 0x4c71a0  231   cidades (Plagat/acampamento/Kaarg)   -   inofensivo/indeterminado  
 0x4c7ab0  248   cidades (Plagat/acampamento/Kaarg)   -   inofensivo/indeterminado  
 0x4c7ba8  1217   cidades (Plagat/acampamento/Kaarg)   APIs: timeGetTime — dados .rdata 0x5cf9a0   construtor/overload não usado (inofensivo)  
 0x4c96e2  229   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cfa10,0x5cfa18   construtor/overload não usado (inofensivo)  
 0x4c9bf0  145   cidades (Plagat/acampamento/Kaarg)   -   inofensivo/indeterminado  
 0x4ca140  252   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cfac8   construtor/overload não usado (inofensivo)  
 0x4ca350  264   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cfac8   construtor/overload não usado (inofensivo)  
 0x4ce105  436   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cfb78   construtor/overload não usado (inofensivo)  
 0x4ce483  446   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cfb78   construtor/overload não usado (inofensivo)  
 0x4d0852  412   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cfc28   construtor/overload não usado (inofensivo)  
 0x4d0ba0  422   cidades (Plagat/acampamento/Kaarg)   dados .rdata 0x5cfc28   construtor/overload não usado (inofensivo)  
 0x4d34e0  272   framework de UI   dados .rdata 0x5cfcd8 — chama: @SetRect; @lstrlenA   construtor/overload não usado (inofensivo)  
 0x4d3940  83   framework de UI   -   inofensivo/indeterminado  
 0x4d39e2  65   framework de UI   -   inofensivo/indeterminado  
 0x4d3c6f  194   framework de UI   -   inofensivo/indeterminado  
 0x4d3d31  114   framework de UI   -   inofensivo/indeterminado  
 0x4d3da3  113   framework de UI   -   inofensivo/indeterminado  
 0x4d4aff  87   framework de UI   dados .rdata 0x5cfd50   construtor/overload não usado (inofensivo)  
 0x4d5419  87   framework de UI   dados .rdata 0x5cfe58   construtor/overload não usado (inofensivo)  
 0x4d5fc4  87   framework de UI   dados .rdata 0x5cfed0   construtor/overload não usado (inofensivo)  
 0x4d7258  87   framework de UI   dados .rdata 0x5cff48 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x4d735b  170   framework de UI   dados .rdata 0x5cff48 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x4d82a1  87   framework de UI   dados .rdata 0x5cffc8 — chama: "}z["   construtor/overload não usado (inofensivo)  
 0x4d967d  256   framework de UI   só na vtable de classe morta   inofensivo/indeterminado  
 0x4d97a2  245   framework de UI   só na vtable de classe morta   inofensivo/indeterminado  
 0x4d9b2f  258   framework de UI   só na vtable de classe morta   inofensivo/indeterminado  
 0x4d9ed8  210   framework de UI   só na vtable de classe morta   inofensivo/indeterminado  
 0x4da123  143   framework de UI   dados .rdata 0x5d00e8   construtor/overload não usado (inofensivo)  
 0x4da661  264   framework de UI   dados .rdata 0x5d00e8 — chama: @PostMessageA   construtor/overload não usado (inofensivo)  
 0x4db8f7  41   framework de UI   dados .rdata 0x5d0160   construtor/overload não usado (inofensivo)  
 0x4dbbb4  41   framework de UI   dados .rdata 0x5d01d8   construtor/overload não usado (inofensivo)  
 0x4dbbdd  115   framework de UI   dados .rdata 0x5d01d8   construtor/overload não usado (inofensivo)  
 0x4de12a  277   framework de UI   strings: #quest%d — chama: @InterlockedDecrement; @InterlockedIncrement   inofensivo/indeterminado  
 0x4de2a2  87   framework de UI   dados .rdata 0x5d0370   construtor/overload não usado (inofensivo)  
 0x4deba5  127   framework de UI   dados .rdata 0x5d0568   construtor/overload não usado (inofensivo)  
 0x4df3d6  159   framework de UI   strings: graphics\interface\subobj.256 — dados .rdata 0x5d05f0 — chama: "FATAL ERROR: can't load "   construtor/overload não usado (inofensivo)  
 0x4df475  171   framework de UI   strings: graphics\interface\subobj.256 — dados .rdata 0x5d05f0 — chama: "FATAL ERROR: can't load "   construtor/overload não usado (inofensivo)  
 0x4e1a93  54   framework de UI   -   inofensivo/indeterminado  
 0x4e1ac9  141   framework de UI   strings: rt; srv_send.txt — chama: "RageOfMages2"; @GetVersion   depuração/ferramenta  
 0x4e26a0  41   parser .reg/.ini, cliente   -   inofensivo/indeterminado  
 0x4e4840  76   parser .reg/.ini, cliente   dados .rdata 0x5e31a0 — chama: @HeapFree; @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e4b74  60   parser .reg/.ini, cliente   chama: "bad signature"   inofensivo/indeterminado  
 0x4e4ec3  4534   parser .reg/.ini, cliente   strings: .reg;  Could`t create registry file : %s;  Could`t create registry file :%s — dados .rdata 0x5e31a0 — chama: ""4N"; @HeapFree   ferramenta (dados/scripts em texto)  
 0x4e63a3  1231   parser .reg/.ini, cliente   strings: could`t open ini file. ; [%s] ; %s=%s  — dados .rdata 0x5e31a0 — chama: @FindFirstFileA; @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e6920  162   parser .reg/.ini, cliente   -   inofensivo/indeterminado  
 0x4e717b  224   parser .reg/.ini, cliente   strings: not an double associated with specified  — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e725b  218   parser .reg/.ini, cliente   -   inofensivo/indeterminado  
 0x4e7335  98   parser .reg/.ini, cliente   -   inofensivo/indeterminado  
 0x4e7397  246   parser .reg/.ini, cliente   strings: not an int array associated with specifi — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e76a6  285   parser .reg/.ini, cliente   strings: not an int array associated with specifi — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e77c3  260   parser .reg/.ini, cliente   strings: not an string array or single string ass — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e78c7  204   parser .reg/.ini, cliente   strings: not an double array associated with spec — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e7993  407   parser .reg/.ini, cliente   strings: not an int array associated with specifi — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e7e57  405   parser .reg/.ini, cliente   strings: not an int array associated with specifi — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e7fec  528   parser .reg/.ini, cliente   strings: not a string associated with specified k — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e81fc  414   parser .reg/.ini, cliente   strings: not an double array associated with spec — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e839a  199   parser .reg/.ini, cliente   strings: not an int array with size 4 associated  — dados .rdata 0x5e31a0 — chama: @RaiseException   construtor/overload não usado (inofensivo)  
 0x4e8800  538   parser .reg/.ini, cliente   chama: "%X"   inofensivo/indeterminado  
 0x4e9106  77   parser .reg/.ini, cliente   -   inofensivo/indeterminado  
 0x4ea472  569   parser .reg/.ini, cliente   strings: %schr\%s\%u%u.a2c; chr\; %u%u.a2c — APIs: CreateDirectoryA — chama: "Start_MM"; "*.*"   legado multiplayer  
 0x4ec6aa  82   parser .reg/.ini, cliente   strings: can't Run server because Init was not su — chama: @CreateThread; @lstrlenA   legado multiplayer  
 0x4f0c67  87   parser .reg/.ini, cliente   -   inofensivo/indeterminado  
 0x4fb5cc  1171   servidor/rede   strings: Items.reg; Shapes.reg; Materials.reg — chama: @InterlockedIncrement; @InterlockedDecrement   ferramenta (dados/scripts em texto)  
 0x4fc152  62   servidor/rede   -   inofensivo/indeterminado  
 0x4fc190  206   servidor/rede   chama: @InterlockedIncrement; @InterlockedDecrement   inofensivo/indeterminado  
 0x4fd758  263   servidor/rede   chama: " Could`t create registry fi; "}z["   inofensivo/indeterminado  
 0x4fde1d  796   servidor/rede   strings: Name — chama: " Could`t create registry fi; "h<}_"   inofensivo/indeterminado  
 0x4fe139  290   servidor/rede   strings: Armor — chama: " Could`t create registry fi; @InterlockedDecrement   ferramenta (dados/scripts em texto)  
 0x4fee52  775   servidor/rede   strings: nothing; Parent; nothing — chama: "}z["; "}z["   ferramenta (dados/scripts em texto)  
 0x4ffc97  48   servidor/rede   -   inofensivo/indeterminado  
 0x4ffdc5  323   servidor/rede   APIs: InitializeCriticalSection   inofensivo/indeterminado  
 0x500591  174   servidor/rede   APIs: EnterCriticalSection,LeaveCriticalSection   inofensivo/indeterminado  
 0x50104d  349   servidor/rede   strings: Packer1.dat; Packer2.dat; CHLDriver::InitCompressors(). Unable to  — chama: "ERROR"; "2}["   depuração/ferramenta  
 0x5011aa  287   servidor/rede   strings: Packer1.dat; Packer2.dat; CHLDriver::SaveCompressorsStatistics().  — chama: "ERROR"; "2}["   depuração/ferramenta  
 0x5012c9  126   servidor/rede   -   inofensivo/indeterminado  
 0x502d39  46   servidor/rede   chama: "Token Change with NULL\n"   inofensivo/indeterminado  
 0x508741  51   servidor/rede   -   inofensivo/indeterminado  
 0x509544  54   servidor/rede   APIs: getsockopt   inofensivo/indeterminado  
 0x50b2ce  88   servidor/rede   strings: CLlDriver::GetBlockSizeDp(). Unable to g — chama: "WARNING!\n%s"   inofensivo/indeterminado  
 0x50b3fc  72   servidor/rede   -   inofensivo/indeterminado  
 0x50b444  47   servidor/rede   -   inofensivo/indeterminado  
 0x50b473  419   servidor/rede   -   inofensivo/indeterminado  
 0x50b616  359   servidor/rede   -   inofensivo/indeterminado  
 0x50b77d  76   servidor/rede   -   inofensivo/indeterminado  
 0x50b7c9  140   servidor/rede   -   inofensivo/indeterminado  
 0x50bcee  98   servidor/rede   dados .rdata 0x5d0c78   construtor/overload não usado (inofensivo)  
 0x50bd50  41   servidor/rede   só na vtable de classe morta   inofensivo/indeterminado  
 0x50bd79  41   servidor/rede   chama: @EnterCriticalSection — só na vtable de classe morta   inofensivo/indeterminado  
 0x50bf8b  142   servidor/rede   dados .rdata 0x5d0cc0   construtor/overload não usado (inofensivo)  
 0x50c0b3  90   servidor/rede   dados .rdata 0x5d0cc0   construtor/overload não usado (inofensivo)  
 0x50c129  113   servidor/rede   chama: @InterlockedDecrement   inofensivo/indeterminado  
 0x50c953  106   servidor/rede   -   inofensivo/indeterminado  
 0x50ca4a  117   servidor/rede   -   inofensivo/indeterminado  
 0x50cb32  189   servidor/rede   -   inofensivo/indeterminado  
 0x50d09b  199   servidor/rede   strings: ERROR — APIs: MessageBoxA — chama: @InterlockedDecrement; @lstrlenA   inofensivo/indeterminado  
 0x50d162  106   servidor/rede   strings: ERROR — APIs: MessageBoxA — chama: @InterlockedDecrement; @lstrlenA   inofensivo/indeterminado  
 0x50d226  255   servidor/rede   strings: WARNING!  — chama: @InterlockedDecrement; @lstrlenA   inofensivo/indeterminado  
 0x50d325  176   servidor/rede   strings: WARNING!  — chama: @InterlockedDecrement; @lstrlenA   inofensivo/indeterminado  
 0x50d5fc  178   servidor/rede   dados .rdata 0x5d0e28   construtor/overload não usado (inofensivo)  
 0x50de3a  253   servidor/rede   dados .rdata 0x5d0eb0   construtor/overload não usado (inofensivo)  
 0x50df37  284   servidor/rede   dados .rdata 0x5d0eb0 — chama: @InterlockedDecrement; @lstrlenA   construtor/overload não usado (inofensivo)  
 0x50e053  288   servidor: unidades/magias   dados .rdata 0x5d0eb0 — chama: @InterlockedDecrement; @lstrlenA   construtor/overload não usado (inofensivo)  
 0x51129a  140   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x511fc7  168   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x512187  90   servidor: unidades/magias   dados .rdata 0x5d0f40   construtor/overload não usado (inofensivo)  
 0x5126e3  147   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x512776  92   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x513546  293   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x5158f5  214   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x515b03  231   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x518da7  137   servidor: unidades/magias   dados .rdata 0x5d1120   construtor/overload não usado (inofensivo)  
 0x5190e4  330   servidor: unidades/magias   strings:  - no such ID; Invalind spell  — dados .rdata 0x5d1160 — chama: " - no such ID"; @InterlockedDecrement   construtor/overload não usado (inofensivo)  
 0x519397  113   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x51c1b8  230   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x51c334  93   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x51c445  95   servidor: unidades/magias   -   inofensivo/indeterminado  
 0x51e566  117   servidor: itens/lojas   dados .rdata 0x5d11d0   construtor/overload não usado (inofensivo)  
 0x51fa65  80   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x51fd27  101   servidor: itens/lojas   dados .rdata 0x5d1268 — chama: " created."   construtor/overload não usado (inofensivo)  
 0x520e43  163   servidor: itens/lojas   dados .rdata 0x5d12e8   construtor/overload não usado (inofensivo)  
 0x52103c  49   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x521676  300   servidor: itens/lojas   strings: Warning - client tries to merge differen — chama: @lstrlenA   inofensivo/indeterminado  
 0x522c18  93   servidor: itens/lojas   strings: Invalid shop transaction - no such custo — chama: @lstrlenA   inofensivo/indeterminado  
 0x524147  120   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x52470c  92   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x5256a6  68   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x5256ea  50   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x52586a  325   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x525a7f  1256   servidor: itens/lojas   dados .rdata 0x5d0840   construtor/overload não usado (inofensivo)  
 0x5267dd  896   servidor: itens/lojas   dados .rdata 0x5d07f8,0x5d0800   construtor/overload não usado (inofensivo)  
 0x5297e3  240   servidor: itens/lojas   chama: @InterlockedDecrement; @lstrlenA   inofensivo/indeterminado  
 0x52a096  87   servidor: itens/lojas   dados .rdata 0x5d1518   construtor/overload não usado (inofensivo)  
 0x52a0ed  96   servidor: itens/lojas   dados .rdata 0x5d1518   construtor/overload não usado (inofensivo)  
 0x52a14d  147   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x52a1e0  313   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x52a319  347   servidor: itens/lojas   strings: Waring - client tries to merge different — chama: @lstrlenA   inofensivo/indeterminado  
 0x52a474  153   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x52a50d  46   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x52aff5  42   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x52b01f  58   servidor: itens/lojas   -   inofensivo/indeterminado  
 0x534106  774   servidor: mundo/jogadores   chama: "NoName"   inofensivo/indeterminado  
 0x53440c  893   servidor: mundo/jogadores   chama: "%X"   inofensivo/indeterminado  
 0x534789  788   servidor: mundo/jogadores   chama: "NoName"   inofensivo/indeterminado  
 0x536b24  137   servidor: mundo/jogadores   -   inofensivo/indeterminado  
 0x536bad  186   servidor: mundo/jogadores   -   inofensivo/indeterminado  
 0x536cec  264   servidor: mundo/jogadores   -   inofensivo/indeterminado  
 0x536df4  51   servidor: mundo/jogadores   -   inofensivo/indeterminado  
 0x536f10  235   servidor: mundo/jogadores   -   inofensivo/indeterminado  
 0x53e830  144   servidor: mundo/jogadores   chama: "Name"; @InterlockedIncrement   inofensivo/indeterminado  
 0x53e8c0  148   servidor: mundo/jogadores   chama: "Name"; @InterlockedIncrement   inofensivo/indeterminado  
 0x53e960  144   servidor: mundo/jogadores   chama: "Name"; @InterlockedIncrement   inofensivo/indeterminado  
 0x53e9f0  144   servidor: mundo/jogadores   chama: "Name"; @InterlockedIncrement   inofensivo/indeterminado  
 0x53ebe0  89   servidor: mundo/jogadores   -   inofensivo/indeterminado  
 0x541080  46   IA/caminho/combate   só na vtable de classe morta   inofensivo/indeterminado  
 0x544e50  43   IA/caminho/combate   só na vtable de classe morta   inofensivo/indeterminado  
 0x544f60  92   IA/caminho/combate   dados .rdata 0x5d1568   construtor/overload não usado (inofensivo)  
 0x544fc0  157   IA/caminho/combate   só na vtable de classe morta   inofensivo/indeterminado  
 0x545060  43   IA/caminho/combate   só na vtable de classe morta   inofensivo/indeterminado  
 0x545090  81   IA/caminho/combate   dados .rdata 0x5d1568   construtor/overload não usado (inofensivo)  
 0x5450f0  87   IA/caminho/combate   -   inofensivo/indeterminado  
 0x545150  115   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5451d0  59   IA/caminho/combate   -   inofensivo/indeterminado  
 0x545210  211   IA/caminho/combate   -   inofensivo/indeterminado  
 0x545320  47   IA/caminho/combate   -   inofensivo/indeterminado  
 0x545390  78   IA/caminho/combate   -   inofensivo/indeterminado  
 0x545430  91   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54ce60  335   IA/caminho/combate   chama: "World\Data\map.reg"; "World\Data\map.reg"   inofensivo/indeterminado  
 0x54cfaf  341   IA/caminho/combate   chama: "World\Data\map.reg"; "World\Data\map.reg"   inofensivo/indeterminado  
 0x54d104  469   IA/caminho/combate   chama: "World\Data\map.reg"; "World\Data\map.reg"   inofensivo/indeterminado  
 0x54d526  506   IA/caminho/combate   chama: @HeapFree; "2}["   inofensivo/indeterminado  
 0x54e39d  495   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54eb80  234   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54eee7  323   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54f02a  864   IA/caminho/combate   chama: "sqrt"   inofensivo/indeterminado  
 0x54f38a  580   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54f5ce  74   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54f6fd  335   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54f8b5  80   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54f905  80   IA/caminho/combate   -   inofensivo/indeterminado  
 0x54fa9f  96   IA/caminho/combate   chama: "sqrt"   inofensivo/indeterminado  
 0x54faff  128   IA/caminho/combate   chama: "sqrt"   inofensivo/indeterminado  
 0x54fd77  311   IA/caminho/combate   -   inofensivo/indeterminado  
 0x550e47  50   IA/caminho/combate   -   inofensivo/indeterminado  
 0x550e79  53   IA/caminho/combate   -   inofensivo/indeterminado  
 0x550f22  83   IA/caminho/combate   -   inofensivo/indeterminado  
 0x550f75  583   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5511bc  56   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5511f4  338   IA/caminho/combate   -   inofensivo/indeterminado  
 0x551422  65   IA/caminho/combate   -   inofensivo/indeterminado  
 0x551501  385   IA/caminho/combate   -   inofensivo/indeterminado  
 0x551682  91   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5516dd  211   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5517e1  55   IA/caminho/combate   -   inofensivo/indeterminado  
 0x551825  159   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5518c4  131   IA/caminho/combate   -   inofensivo/indeterminado  
 0x551947  168   IA/caminho/combate   dados .rdata 0x5d1a98   construtor/overload não usado (inofensivo)  
 0x5519ef  115   IA/caminho/combate   -   inofensivo/indeterminado  
 0x551a62  1145   IA/caminho/combate   dados .rdata 0x5d1aa0   construtor/overload não usado (inofensivo)  
 0x551f3a  112   IA/caminho/combate   -   inofensivo/indeterminado  
 0x551faa  112   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5520d8  48   IA/caminho/combate   -   inofensivo/indeterminado  
 0x552108  316   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5527b1  376   IA/caminho/combate   strings: dbg_alt.txt; [%-2d:%-2d]%-2d(%-2d,%-2d)=%-5d ;  *   depuração/ferramenta  
 0x552929  463   IA/caminho/combate   -   inofensivo/indeterminado  
 0x552ead  386   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55302f  446   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5531ed  316   IA/caminho/combate   -   inofensivo/indeterminado  
 0x553347  383   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5534c6  443   IA/caminho/combate   -   inofensivo/indeterminado  
 0x553832  45   IA/caminho/combate   chama: "%X"   inofensivo/indeterminado  
 0x554bf8  986   IA/caminho/combate   dados .rdata 0x5d1aa8   construtor/overload não usado (inofensivo)  
 0x555f86  157   IA/caminho/combate   -   inofensivo/indeterminado  
 0x556023  935   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55664f  558   IA/caminho/combate   -   inofensivo/indeterminado  
 0x557067  390   IA/caminho/combate   -   inofensivo/indeterminado  
 0x557224  325   IA/caminho/combate   -   inofensivo/indeterminado  
 0x557369  305   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55749a  799   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5577b9  720   IA/caminho/combate   -   inofensivo/indeterminado  
 0x557ad0  545   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5589ab  256   IA/caminho/combate   -   inofensivo/indeterminado  
 0x558aab  146   IA/caminho/combate   -   inofensivo/indeterminado  
 0x558d5c  495   IA/caminho/combate   -   inofensivo/indeterminado  
 0x559070  212   IA/caminho/combate   strings: c:\structures.ini — APIs: GetPrivateProfileSectionNamesA   depuração/ferramenta  
 0x559cb3  50   IA/caminho/combate   -   inofensivo/indeterminado  
 0x559ce5  139   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55a2be  88   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55a62f  137   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55a6b8  372   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55aab4  193   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55ab75  108   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55abe1  193   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55bb81  99   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55bbfd  296   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55bd25  163   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55bdc8  95   IA/caminho/combate   -   inofensivo/indeterminado  
 0x55be27  95   IA/caminho/combate   -   inofensivo/indeterminado  
 0x560d22  121   IA/caminho/combate   -   inofensivo/indeterminado  
 0x567340  43   IA/caminho/combate   APIs: GetPrivateProfileIntA   inofensivo/indeterminado  
 0x56736b  40   IA/caminho/combate   APIs: GetPrivateProfileIntA   inofensivo/indeterminado  
 0x567393  40   IA/caminho/combate   APIs: GetPrivateProfileIntA   inofensivo/indeterminado  
 0x5673e0  66   IA/caminho/combate   APIs: GetPrivateProfileStringA   inofensivo/indeterminado  
 0x567422  63   IA/caminho/combate   APIs: GetPrivateProfileStringA   inofensivo/indeterminado  
 0x567461  63   IA/caminho/combate   APIs: GetPrivateProfileStringA   inofensivo/indeterminado  
 0x5674a0  60   IA/caminho/combate   APIs: GetPrivateProfileStringA   inofensivo/indeterminado  
 0x5676c0  80   IA/caminho/combate   -   inofensivo/indeterminado  
 0x567735  431   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5678e4  45   IA/caminho/combate   -   inofensivo/indeterminado  
 0x567ff6  147   IA/caminho/combate   -   inofensivo/indeterminado  
 0x568089  49   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5684d0  83   IA/caminho/combate   -   inofensivo/indeterminado  
 0x568523  74   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56856d  126   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5685eb  90   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56866e  67   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5686b1  73   IA/caminho/combate   -   inofensivo/indeterminado  
 0x568723  78   IA/caminho/combate   -   inofensivo/indeterminado  
 0x568771  78   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5687bf  95   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56881e  148   IA/caminho/combate   -   inofensivo/indeterminado  
 0x568bcf  203   IA/caminho/combate   -   inofensivo/indeterminado  
 0x568dcd  235   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56920c  201   IA/caminho/combate   chama: @QueryPerformanceCounter; @QueryPerformanceCounter   inofensivo/indeterminado  
 0x569a80  226   IA/caminho/combate   -   inofensivo/indeterminado  
 0x569ce2  502   IA/caminho/combate   -   inofensivo/indeterminado  
 0x569ed8  151   IA/caminho/combate   -   inofensivo/indeterminado  
 0x569f6f  101   IA/caminho/combate   chama: @QueryPerformanceCounter; @QueryPerformanceCounter   inofensivo/indeterminado  
 0x56af4c  96   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56c937  41   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56cd81  142   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56d158  102   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56d7b5  155   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56d850  281   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56db41  48   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56db71  48   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56dc49  89   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56f111  420   IA/caminho/combate   -   inofensivo/indeterminado  
 0x56f2b5  477   IA/caminho/combate   -   inofensivo/indeterminado  
 0x570d77  171   IA/caminho/combate   -   inofensivo/indeterminado  
 0x570e22  97   IA/caminho/combate   -   inofensivo/indeterminado  
 0x570eda  81   IA/caminho/combate   -   inofensivo/indeterminado  
 0x570f50  181   IA/caminho/combate   -   inofensivo/indeterminado  
 0x571005  200   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5710d8  274   IA/caminho/combate   dados .rdata 0x5d1b98   construtor/overload não usado (inofensivo)  
 0x5715a0  687   IA/caminho/combate   strings: dbg_grp.txt; Region is (%d,%d)x(%d,%d).  ;  *   depuração/ferramenta  
 0x57184f  1022   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5720cc  533   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5722e1  298   IA/caminho/combate   -   inofensivo/indeterminado  
 0x57337b  267   IA/caminho/combate   -   inofensivo/indeterminado  
 0x573486  88   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5734de  128   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5735a6  59   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5735ec  248   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5736e4  47   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5737db  59   IA/caminho/combate   -   inofensivo/indeterminado  
 0x574316  283   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5756a1  1368   IA/caminho/combate   strings: World\Mission\scr_; .reg; SCRIPT: Cannot load script %s  — APIs: GetCurrentDirectoryA — chama: "2}["; "2}["   ferramenta (dados/scripts em texto)  
 0x575bf9  268   IA/caminho/combate   strings: Variable; Variables; Value   ferramenta (dados/scripts em texto)  
 0x575d05  1659   IA/caminho/combate   strings: Type; Param; Unit — chama: "not an int associated with    ferramenta (dados/scripts em texto)  
 0x576380  1476   IA/caminho/combate   strings: Type; Param; Unit — chama: "not an int associated with    ferramenta (dados/scripts em texto)  
 0x576944  955   IA/caminho/combate   strings: If; Instants; SelfDestruct — chama: "not an int associated with ; "hd~_"   ferramenta (dados/scripts em texto)  
 0x576e6b  163   IA/caminho/combate   -   inofensivo/indeterminado  
 0x576f0e  163   IA/caminho/combate   -   inofensivo/indeterminado  
 0x577982  404   IA/caminho/combate   -   inofensivo/indeterminado  
 0x5799d6  55   depurador/IA   -   inofensivo/indeterminado  
 0x579a0d  163   depurador/IA   -   inofensivo/indeterminado  
 0x579ab0  55   depurador/IA   -   inofensivo/indeterminado  
 0x579ae7  163   depurador/IA   -   inofensivo/indeterminado  
 0x579b8a  55   depurador/IA   -   inofensivo/indeterminado  
 0x579bcc  395   depurador/IA   -   inofensivo/indeterminado  
 0x57a245  194   depurador/IA   -   inofensivo/indeterminado  
 0x57a608  353   depurador/IA   -   inofensivo/indeterminado  
 0x57ada2  276   depurador/IA   chama: "%X"   inofensivo/indeterminado  
 0x57b4e0  60   depurador/IA   -   inofensivo/indeterminado  
 0x57b7c0  60   depurador/IA   -   inofensivo/indeterminado  
 0x57baa0  60   depurador/IA   -   inofensivo/indeterminado  
 0x57c0a0  117   depurador/IA   -   inofensivo/indeterminado  
 0x57c6e0  92   depurador/IA   dados .rdata 0x5d1c90   construtor/overload não usado (inofensivo)  
 0x57c760  81   depurador/IA   dados .rdata 0x5d1c90   construtor/overload não usado (inofensivo)  
 0x57c7c0  157   depurador/IA   só na vtable de classe morta   inofensivo/indeterminado  
 0x57c860  71   depurador/IA   dados .rdata 0x5d1ca8   construtor/overload não usado (inofensivo)  
 0x57c8b0  124   depurador/IA   dados .rdata 0x5d1ca8   construtor/overload não usado (inofensivo)  
 0x57c930  104   depurador/IA   só na vtable de classe morta   inofensivo/indeterminado  
 0x57cf50  43   depurador/IA   só na vtable de classe morta   inofensivo/indeterminado  
 0x57cf80  43   depurador/IA   só na vtable de classe morta   inofensivo/indeterminado  
 0x57cfe0  88   depurador/IA   -   inofensivo/indeterminado  
