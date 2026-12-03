# Multiplayer: como o original faz, o que a comunidade fez, e o plano para o rework (frente MULTI-PESQUISA, 19/10/2026)

Método: leitura de páginas públicas, READMEs e código-fonte no GitHub; strings e tabela de importação do
`C:\GOG Games\Rage of Mages II\allods2.exe` lidas **estaticamente** com pefile (nada executado; nenhum binário baixado);
`README.TXT` e `server.cfg` da pasta GOG. Marcas: **[exe]** = visto no binário; **[doc]** = README/manual; **[com]** = fonte
da comunidade; **[hip]** = hipótese.

## 1. Multiplayer do jogo original

### Transporte (camada `CLlDriver`, "low-level driver") [exe]
- Três protocolos na chave `protocol` do `server.cfg`: **`dplay_ipx`**, **`dplay_tcpip`** e **`wsock_tcpip`**. Modem/serial
  também via DirectPlay (strings `CLlDriver::GetPossibleModems`, `comportsettings`, `phonebooksize`, `COM1..COM4`, baud 14400..256000,
  `Unable to create DirectPlayLobby`). DirectPlay é criado por COM (`ole32!CoCreateInstance`; o exe não importa `dplayx.dll`),
  por isso o Windows 10/11 abre o diálogo "Recursos do Windows / DirectPlay" ao entrar no Multiplayer (ver notes/original-capture.md).
- Winsock puro (`WSOCK32`: `socket/bind/listen/accept/connect/send/recv`, **sem** `sendto/recvfrom`) ⇒ o modo `wsock_tcpip` é **TCP**,
  com threads `CLlDriverAcceptThreadTcp`, `CLlDriverRecvThreadTcp`, `CLlDriverPingThreadTcp`.
- Portas **8000 e 8001 fixas no código** [doc: README.TXT "RoM II TCP/IP (Internet) Ports"].
- Acima: `CHLDriver` ("high-level") com `CBufferManager::ReceiveData`, "Error during unpacking buffer" e **compressores estatísticos**
  `Packer1.dat`/`Packer2.dat` (`CHLDriver::InitCompressors`, `SaveCompressorsStatistics`) [exe]. Tabela de estatísticas de rede
  "Cmd|Packets|Avg Size|Total Size" (CTRL+T no jogo mostra "network statistic") [exe][doc].

### Modelo: cliente-servidor **autoritativo**, não lockstep [exe][com]
- O servidor manda **relatórios de estado** `GM_Report*`: `NewSegment, Money, UnitMove, UnitTurn, UnitChange, UnitAttack,
  RangedAttack, UnitDamaged, UnitHidden, UnitShown, ItemList, UnitWearItems, Sack, Effect, AreaEffect, EffectHang, EffectGone,
  EffectMultiTarget, EffectFrom, EffectMultiFrom, Message, NewPlayer, DeletePlayer, AshMap, EnemyEquipment, Diplomacy,
  CreatureKnowledge, PlayerQuests, InnQuests` [exe]. `UnitHidden/UnitShown` ⇒ o servidor filtra por visão (o cliente não recebe tudo).
- O cliente manda ordens; ordem inválida = "order error" no servidor (comentário do jewalky no UnityAllods, que cita o `a2server.exe`)
  [com]. Log do servidor: "Turn %d. %d players online" [exe]. Velocidade do servidor = `GameSpeed` (0..8, 4 = normal) [doc].
- O mesmo `allods2.exe` é servidor (`-startserver`, `-internetserver`, `-saveonserver`, `-cfg"server.cfg"`) [exe][doc]; depois veio o
  servidor dedicado `a2serv.exe` [com]. A comunidade relata que "o servidor contém também o código do cliente" (a2server_reassembly) [com].
- Bugs conhecidos do original [doc]: itens somem da loja com conexão ruim; pico de lag derruba a conexão (reabrir o jogo);
  aliados às vezes invisíveis; jogador preso em 0 HP. Nenhum fala de "desync" — coerente com servidor autoritativo.

### Personagens, servidor, limites [exe][doc][com]
- Personagem multiplayer = arquivo **`.a2c`** (`%u%u.a2c`; no servidor `chr\<login>\%u%u.a2c` + `lockflag`). A tela **New Character**
  do Multiplayer cria o `.a2c` local (notes/original-capture.md: sem `.a2c` abre em New Character; com um, em "Nome|Clã").
- Modo `-saveonserver`: "Characters created outside this server are not accepted", "Cheating detected! Player: %s file: %u%u.a2c",
  "Incorrect password", `chrbase` no cfg [exe].
- `server.cfg`: `RepopDelay` (20..500%), `GameSpeed`, `IPAddress`, `Description`, `SayRange` (256 tiles), `ShoutDelay`,
  **`MaxPlayers=16` (1..16)**, `[BannedPlayers]`, `bannedips`, `[ReportToWWW]`, `maps`, `logfile`, `serverid` [doc][exe].
- Modos: **um só modo de rede** = mapa multiplayer aberto (cooperativo e PvP ao mesmo tempo) com tavernas que dão missões aleatórias
  ("Tavern Quests", `GM_ReportInnQuests`), lojas que regeneram a cada 180 ticks, repop de monstros (bloco 10 do `.alm`, notes/alm-format.md);
  PvP/aliança por **diplomacia** (F3: Alliance/War/Neutrality/+Vision). Não há "deathmatch" nem campanha em rede no original.
  Os mapas MP de disco estão na pasta GOG (`Beach, CROSS2, Fury, Inout, Kids3, Muddle, Rivers, SHALLOW, Tier, sholotl, redhat.alm`).
  Modos `SOFTCORE` (2) e `SANDBOX` (4) aparecem no cliente patcheado da comunidade (a2mgr), não no original [com].
- Lista oficial de servidores (Monolith): o servidor fazia HTTP GET periódico (WININET) para
  `http://www.rageofmages.com/r2servers/server.asp` com
  `servername=%s&version=1.01&mapname=%s&mapsize=%dx%d&difficultylevel=%d&players=%d&ip=%s` [exe]; a lista era lida em
  `r2servers/text.asp` [doc]. Site extinto; o arquivo do archive.org não pôde ser consultado daqui.
- **Hat** = meta-servidor que liga vários servidores (um processo por mapa) numa conta só; personagens guardados no lado do servidor;
  chaves `hatip`/`ishat` no cliente [exe]. Era o "Allods Online" de 1999 (servidores da Nival na Rússia).

### Formato dos pacotes (documentação existente = código da comunidade) [com]
- a2mgr `network_protocol.cpp`: cabeçalho de recepção = **4 bytes de tamanho + 4 bytes de flags**; flags `0x80100000` = pacote "especial";
  pacote de autorização com 0x30 bytes de identidade/integridade (SHA-1 de `allods2.exe`, `a2mgr.dll`, `patch.res`, `world.res` → CRC32),
  sessão XOR `0xDEADBEEF`; buffer aumentado para 51200 bytes.
- a2mgr `network_crypt.cpp` / redhat `packet.hpp`: **ofuscação XOR** com chaves de 80 bytes por versão de protocolo (08, 10, 11, 15, 20).
- Não há especificação completa de mensagens publicada; o `a2server_reassembly` (Marisa-Chan) é a melhor fonte futura.

## 2. O que a comunidade fez

| Projeto | O que é | Link |
|---|---|---|
| **rom2.ru** | servidor online 24/7 (hat + ~10 servidores por dificuldade, mapas de disco rebalanceados, ladders Classic/Ironman/Pure/Legend), Discord ativo | https://rom2.ru/en/ , https://discord.gg/5tW79kb |
| **redhat** | meta-servidor (hat) em C++/MinGW + MySQL; dois listeners (servidores e clientes), tabela `logins` (SHA1) | https://github.com/igroglaz/redhat (orig. jewalky) |
| **srvmgr** | DLL injetada no `a2serv.exe` (patches, lojas, itens proibidos, crash fixes) | https://github.com/igroglaz/srvmgr |
| **a2mgr** | DLL do cliente (`allods2.exe`+`a2mgr.dll`): protocolo, entrada no hat, chat, OpenGL, correções | https://github.com/igroglaz/a2mgr |
| Guia do servidor | arquitetura (cliente / 1 instância por mapa / hat / MySQL), scripts de reinício, `ServerRotateMaps` | https://igroglaz.com/en/rom2/running-rage-of-mages-2-server |
| **a2server_reassembly** | servidor desmontado → C/C++ para modding sem injeção de DLL (2,4 mil commits) | https://github.com/Marisa-Chan/a2server_reassembly |
| **UnityAllods** (jewalky) | port aberto em Unity; **tem rede própria**: TCP + protobuf, servidor dedicado (`ServerBuild/AllodsServer`), comandos cliente→servidor (`AttackUnit{Tag,TargetTag}`…) validados no servidor ("bad desync" se a unidade não existe), **download do mapa `.alm` do servidor** (`MapDownloader`). Não interopera com o original | https://github.com/jewalky/UnityAllods |
| Allods2.eu | outro servidor de fãs (fórum, casa de leilões, cliente 3.5) | https://allods2.eu/en/about/ |
| Astral Ascension | mod do GOG; `dpfix`: proxy `smackw32.dll` que reescreve o IP do host para o IP Hamachi/Radmin (TCP/IP em VPN falhava) | https://github.com/Rage-of-Mages-Astral-Ascension/Rage-of-Mages-2-Astral-Ascension |
| Phantasia | lista histórica de hats de fãs (Hamachi, "only cooperative", PvP), requisitos | https://www.phantasia.nl/rom2/index.php?page=hatservers |

- Wrappers: dgVoodoo/DDwrapper resolvem gráfico/cursor/lag de render, não rede. Não achei shim de DirectPlay específico do RoM2;
  o caminho prático da comunidade é `wsock_tcpip` + IP real ou VPN (Hamachi/Radmin/ZeroTier) + hacks como o dpfix.
- Mapas custom: feitos no `ROM2 Map Editor.exe` (na pasta GOG; ajuda em `Help/*.htm`), distribuídos como `.alm` soltos; nos servidores
  de fãs ficam **no servidor** (rotação de mapas), não há repositório central ativo encontrado. UnityAllods baixa o mapa do servidor.
- Lições: (1) o original e todos os revivals são **autoritativos** e confiam no servidor para anti-cheat (personagens persistentes);
  (2) integridade por hash de arquivos (CRC/SHA-1 de exe e `.res`); (3) a dor histórica é NAT/VPN, não desync.

## 3. Opções técnicas para o nosso multiplayer

### Situação do código (verificada)
- `World` é determinístico: passo fixo 50 ms, `Rng` mulberry32 com estado no snapshot, `Map` com ordem de inserção.
- **Riscos entre navegadores** na simulação (`src/sim`, sem testes): `Math.hypot` ×15, `Math.sin/cos` ×2 (tabela de desvio
  `[0, ±0.6, ±1.2, ±1.8]`), `Math.atan2`, `Math.log` ×2, `Math.pow` ×3. A especificação ECMA-262 só *recomenda* fdlibm; V8, SpiderMonkey
  e JSC divergem no último bit (há relato de simulação divergindo Node×Chrome só por sin/cos). `Math.sqrt`, `+ - * /`, `Math.imul`,
  `Math.floor` são exatos. Correção: `hypot(x,y)` → `Math.sqrt(x*x+y*y)`; sin/cos de constantes → tabela literal; atan2/log/pow →
  tabela ou implementação própria só com operações exatas. Fora do sim: `mission/*` usa `Math.random`/`performance.now` só em
  view/hud/som/efeitos (ok), `campaign` usa `Date.now` (não pode entrar no estado de jogo em rede).
- Ordens: a UI chama `world.command` diretamente (~18 chamadas em `mission/` e `scenes/`). Para rede, tudo precisa passar por uma
  fila `Cmd{tick, player, unit, order}`.
- Não existe hash de estado barato: os testes comparam `JSON.stringify(snapshotWorld)` (bom para teste, caro a 20 Hz).

### (a) Lockstep determinístico (só ordens)
- Banda mínima (ordens de poucos bytes), replays grátis (log de ordens), reaproveita o sim inteiro.
- Atraso de entrada 2–4 ticks (100–200 ms) — aceitável para um RPG/RTS de clique; o original já tinha essa sensação.
- Contras: o mais lento dita o ritmo; **todo cliente tem o estado inteiro** (maphack trivial, ruim para PvP); exige determinismo bit a bit
  entre motores JS; entrar no meio = mandar snapshot (já temos).
- Transporte: WebSocket com relay (simples, TCP, funciona em qualquer rede) ou WebRTC DataChannel (P2P, precisa sinalização + STUN/TURN;
  ganho de latência pequeno para 2–4 jogadores). Referência web: NetplayJS (lockstep/rollback sobre WebRTC, servidor de sinalização).

### (b) Servidor autoritativo em Node com a mesma simulação
- É o modelo do original (GM_Report*) e do UnityAllods. Anti-cheat e filtro por visão; persistência de personagem no servidor (como o hat).
- Precisa de protocolo de estado (deltas de unidades/projéteis/áreas), interpolação e previsão no cliente: mais trabalho (o sim é
  reaproveitado, mas a "camada de replicação" é nova).

### Híbrido recomendado para começar: **lockstep via servidor-árbitro Node**
- O servidor Node (ws) define o tick oficial, carimba as ordens (`tick + atraso`), retransmite o pacote por tick e **roda o mesmo `World`
  headless** como árbitro. Clientes mandam hash a cada N ticks; divergência ⇒ servidor manda snapshot (`snapshotWorld`/`restoreWorld`) e o
  cliente ressincroniza. Reconexão = snapshot + ordens desde então. Evolui naturalmente para (b) se um dia houver PvP/servidor persistente.

### (c) Interoperar com o protocolo original
- Navegador não abre TCP cru ⇒ ponte WebSocket↔TCP; cabeçalho 8 bytes + XOR por versão + compressão estatística `Packer1/2.dat` + ~30
  `GM_Report*` sem especificação + autenticação com CRC de `allods2.exe`/`world.res` + formato `.a2c` + o nosso sim teria de ser idêntico ao
  servidor deles (repop, quests de taverna). Esforço: meses, alto risco técnico e de ToS/legais com rom2.ru. **Não recomendado**; no máximo,
  ler o código do a2mgr/srvmgr/a2server_reassembly como referência de regras do modo MP (lojas, repop, quests de taverna).

### Campanhas customizadas
- Pacote = `manifest.json` (id, versão, ordem das missões, textos) + `.alm` + recursos próprios; identificado por **SHA-256**; o servidor
  distribui e todos conferem o hash antes de começar (como o CRC do original e o `MapDownloader` do UnityAllods).
- Os scripts do `.alm` são dados (gatilhos/condições), não código ⇒ seguros; validar tamanho, versão do formato e ids. Nunca executar JS
  de terceiros. Assets originais não são redistribuíveis: o pacote referencia os recursos que o usuário já tem (GOG).

## 4. Caminho para TESTAR (ordem, esforço)
1. **Determinismo endurecido** (1–2 d): trocar hypot/sin/cos/atan2/log/pow no `src/sim`; função `hashWorld(world)` (FNV-1a/xxhash32 sobre
   campos inteiros/float64 em ordem fixa: tick, rng, unidades por id, projéteis, áreas, sacos, diplomacia, script vars).
2. **Fila de comandos** (1–2 d): `CommandQueue` + `Cmd` serializável; single-player usa a mesma fila com atraso 0; gravar replay.
3. **Teste headless** (1 d): dois `World` da mesma missão, mesma semente, mesmo roteiro de ordens (inclui magias, morte, loot,
   script) → `hashWorld` igual em **todo** tick; terceiro mundo restaurado de snapshot no meio → mesmo hash; teste de fuzz com ordens aleatórias
   semeadas; rodar também no Chromium/Firefox (Playwright) para comparar hashes com o Node.
4. **Servidor local Node + ws** (3–4 d): `game/server/` (tsx), sala única, relógio 20 Hz, atraso 3 ticks, retransmissão por tick, mundo
   árbitro, hash a cada 20 ticks, ressincronização por snapshot; simulador de latência/jitter/perda.
5. **Dois navegadores no mesmo PC** (1 d): duas abas/janelas no Vite contra `ws://localhost`; cada uma controla um herói.
6. **Missão para 2+ heróis** (5–10 d): jogadores no `buildMission` (dono/diplomacia por jogador, vários heróis, HUD por jogador), começando
   por um mapa MP de disco (`Muddle.alm` ou `Beach.alm`); depois tavernas/lojas/repop do modo MP.
7. **Lobby, salas, reconexão** (2–3 d); **WebRTC** só depois, se a latência via servidor incomodar.
Total até "dois jogadores na mesma missão no mesmo PC": ~8–12 dias; até modo MP de mapa aberto: +1–2 semanas.

Referências de jogo: os mapas MP de disco + regras do servidor original (repop, lojas a cada 180 ticks, quests de taverna, diplomacia),
servidor rom2.ru (para observar comportamento jogando como usuário normal), UnityAllods (estrutura de rede de um port moderno).

## Fontes
- README.TXT, server.cfg e strings do allods2.exe (pasta GOG, leitura estática)
- https://en.wikipedia.org/wiki/Rage_of_Mages_II:_Necromancer (16 jogadores)
- https://rom2.ru/?p=38 , https://rom2.ru/en/
- https://igroglaz.com/en/rom2/running-rage-of-mages-2-server
- https://github.com/igroglaz/a2mgr (network_protocol.cpp, network_crypt.cpp, notes/notes1.txt), https://github.com/igroglaz/redhat (listener.cpp, packet.hpp), https://github.com/igroglaz/srvmgr
- https://github.com/Marisa-Chan/a2server_reassembly
- https://github.com/jewalky/UnityAllods (Assets/Network/*)
- https://github.com/Rage-of-Mages-Astral-Ascension/Rage-of-Mages-2-Astral-Ascension
- https://www.phantasia.nl/rom2/index.php?page=hatservers , https://allods2.eu/en/about/
- https://lan-gaming.codeberg.page/games/rage-of-mages-2-necromancer
- https://codeberg.org/perplexdotgg/bounce/issues/8 , https://esdiscuss.org/topic/es6-accuracy-of-special-functions , https://macwright.com/2020/02/14/math-keeps-changing
- https://www.npmjs.com/package/netplayjs
