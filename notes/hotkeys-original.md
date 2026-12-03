# Atalhos de teclado do original — allods2.exe + original rodando (frente HOTKEYS, 19/10)

Fonte: README.TXT ("Hotkeys"), `text/help.txt` (janela F1), leitura estática de `allods2.exe` e o harness (`scratch/hk/x1..x5.py`, `probe_magic.py eval`; mensagens e
cores medidas em 1024×768). Implementação: registro único `game/src/ui/hotkeymap.ts`; efeitos em `MissionScene.runHotkey` (missão) e `ui/hotkeys.ts` (F1/F2/F3/F10).
Testes: `game/src/sim/test/hotkeys.ts`.

## Onde o exe trata as teclas
- `0x484a76` (janela principal, WM_KEYDOWN, tabela de salto `0x484f96`/bytes `0x484fe2`, índice = VK−8): Pause `0x13` (caixa "Game paused", só solo), Esc `0x1b`,
  F1 `0x70` (mensagem 0x434), F2 `0x71` (0x416 salvar), F3 `0x72` (0x418 carregar em solo, 0x43c diplomacia em multiplayer), Ctrl `0x11` liga `[0x6227d8]`,
  Shift `0x10` liga `[0x6227dc]`, Alt = `[0x6227e0]` (WM_SYSKEY), Keypad 0–9 viram dígitos, **Keypad+ `0x6b` / Keypad− `0x6d`** (0x484d58/0x484e2f), letras A–Z repassadas à vista.
- `0x40c8a0` (vista do jogo, mesmo WM_KEYDOWN; tabelas `0x40d297`/`0x40d2b7` VK, `0x40d32b`/`0x40d357` letras sem Ctrl, `0x40d36b`/`0x40d3af` letras com efeito de Ctrl).
  Só age com o jogo em andamento (`[0x404] == 1`) e sem janela modal (`[0xc0]`).
- Modo de jogo `[0x5d8]`: 2 = um jogador (W e Ctrl+K "não fazem nada" nele; Ctrl+T só liga um contador de rede sem mensagem).

## Inventário (original → nosso)
| Tecla | Original (exe + medido) | Nosso |
|---|---|---|
| Esc | menu do jogo | igual |
| F1 | janela "Hotkeys:" (texto de `help.txt`, rolável, botão Ok; 480×352) | `ui/helpwin.ts` (`data/texts/help.json`) |
| F2 / F3 | salvar / carregar (solo) | igual (já existia) |
| ~ / I | abre/fecha a mochila (`0x40e`), também com Ctrl | igual |
| Q / B | abre/fecha o livro (`0x40f`) | igual (só com magias) |
| W | quest log, só multiplayer | sem efeito (N/A solo) |
| Espaço | `0x40cd6e`: nada aberto → abre mochila e livro; algum aberto → fecha os abertos (+ "voltar ao jogo" após morrer, multiplayer) | igual (antes centrava a câmera; agora `Home`) |
| Tab | alterna estatísticas/figura do painel de informações (hints main.txt 12/13 "Switch to Picture/Stats <TAB>"); com o herói selecionado nada muda na tela (medido) | alterna `hud.infoPictureOnly` (painel de outras unidades mostra só o retrato) — PARCIAL |
| Ctrl+O | `[0x622768]` liga/desliga; mensagem main 0x6a/0x6b "Smoothing is Off/On" (2 s) | `Settings.smoothing` (rolagem suave; o filtro dos sprites só vale ao carregar a missão) |
| Ctrl+H | `[+0xab8]`; main 0x64/0x65 "Show Health Off/On" | `Settings.showHealth` (barras sobre as unidades) |
| Ctrl+L | `[+0xabc]`; main 0x66/0x67 "Flying damage is Off/On" | `Settings.damagePoints` ("Display damage points") |
| Ctrl+W | `[+0xab4]` 0→1→2→0 (`0x41f090`); main 0x5e..0x60 "Retreat mode Off/Low/High" | `Settings.retreatMode` never→low→medium (a janela diz Never/Low/Medium Health) |
| Ctrl+F | `[+0xab0]` 0→1→2→0 (`0x41f040`); main 0x61..0x63 "Formation is Off / set to Auto / is On" (medido de Auto: On, Off, Auto) | `Settings.formationMode` off→auto→on |
| Ctrl+N | `[0x622770]`; main 0x68/0x69 "Day/Night changes are Off/On" | `Settings.dayNight` |
| Ctrl+U | `0x41a54a`; patch.txt "Autocasting is set to minimum/average/maximum" | feito por outra frente (não mexido) |
| Ctrl+A | só sobre a célula do livro (`0x4c74b1`) | feito por outra frente |
| Ctrl+C | `0x4756c3`; patch.txt 0x55/0x56 "Standard/Alternative message colors" — **vale em solo**; com Alternative as mensagens do sistema ficam rosa (231,85,123) | `Settings.altColors` ("Alt. message colors"); `ConsoleLog.altColors` |
| Ctrl+K / Ctrl+T | só multiplayer (nomes/clãs; estatística de rede) | sem efeito (N/A solo) |
| Keypad+ / Keypad− | `0x48bfaa`: nível 0..8 (normal 4 = padrão do ctor; registro `GameSpeed`, save `GameOptions/Speed`) → Hz nominal 8,10,12,14,16,20,24,28,32; intervalo inteiro `1000/Hz` ms em this+0x418 (125,100,83,71,62,50,41,35,31) usado por `Game_SoloLoop` 0x488aa1; MEDIDO em tempo real no nível 4 = 16,128 tiques/s, nível 6 = 24,32, nível 8 = 32,19, nível 2 = 12,06, nível 0 = 8,00 (scratch/speed_measure.py); mensagem main 0x6c+nível "Game Speed is ..." no console (nos limites 0/8: o mesmo texto por 5 s em vez do aviso do servidor) | `mission/gamespeed.ts`: 9 níveis (fator da sim a 16/s = (1000/intervalo)/16; normal = 1,0081); a janela Game Options usa o mesmo controle de 9 posições |
| Backspace | `0x4021d2`: apaga todas as mensagens do console | `ConsoleLog.clear()` |
| M A G D C S T R | comandos 2,1,3,4,5,6,7,8 (`0x418a02`); só sem Ctrl, com seleção; C só com o livro fechado | os mesmos; **A/S/D sem Shift** (antes Shift+A/S/D); WASD deixou de rolar a câmera (setas e borda) |
| P | `0x419f2a`: comando 0x13 para cada selecionado que seja herói (flag `+0x1b8 & 1`), depois a voz "pegar"; README: nem sempre pega todos | `PickupAllQueue`: o herói visita os sacos num raio de 12 células, o mais próximo primeiro [est] |
| L | `0x419ffd`: comando 0x12 → tarefa **0x17** (medido: T = 0xc, G = 0xb, L = 0x17): para e não ataca | ordem `still` (`sim/ai.ts`); aliados `ai = still` |
| E | `0x416717`: seleciona as unidades do jogador (herói e mercenários, sem invocadas `+0x1b8 & 0x80`) e desseleciona o resto; também com Ctrl | `selectAllParty` |
| Ctrl+1..9 | `0x4164cd`: tira o bit n de todos e dá às selecionadas a máscara `1<<n` | `GroupBook.save` (+ Ctrl+Alt+n, o Chrome reserva Ctrl+n) |
| Ctrl+Shift+1..9 | `0x416571`: idem, mas as selecionadas ficam com `máscara |= 1<<n` (multigrupo) | `GroupBook.save(multi)` |
| 1..9 | `0x41644e`: seleciona quem tem o bit n e desseleciona o resto | `restoreGroup` |
| Shift+1..9 | o mesmo sem desselecionar o resto (acrescenta) | `restoreGroup(add)` |
| Alt+1..9 | `0x416615`: seleciona o grupo e centraliza a vista na média das posições | `restoreGroup(center)` |
| Ctrl+F4..F12 | `0x40ca16` + tratador 0x417 do livro (`0x4c72f5`): grava a magia sob o ponteiro (livro aberto) na posição (jogo+0x4dc, 12 bytes, tipo 1) e a tira das outras | `QuickKeys` em `HeroState.quickKeys` |
| Shift+F4..F12 | idem para o item sob o ponteiro na mochila (tipo 2) | idem |
| F4..F12 | usa o atalho: magia → `0x418a02(9|10)` (entra no modo de lançamento; área × alvo único), item → mensagem 0x417 à mochila | `selectSpell` / `itemUi.activate` |
| Alt+clique | força mover (ignora o que há sob o cursor) | `clickKind` |
| Ctrl+clique | força ataque/enxame (no chão = swarm; numa unidade = ataque forçado) | idem |
| Shift+clique | inclui/retira a unidade da seleção | idem |
| Enter | abre o console (multiplayer: mensagem) | já existia |
| Alt+F4 | sistema | N/A no navegador |

## Medido no original (harness)
- Mensagens no console (canto superior esquerdo, x=8, passo 17 px, fonte pequena, branco): ver colunas acima. Ctrl+O/H/L/N/C alternam e a mensagem mostra o estado NOVO;
  no estado do harness (arquivo m10_mage) a 1ª pressão disse Smoothing Off, Show Health On, Flying damage Off, Day/Night Off, Alternative colors (padrões do registro
  daquele perfil; os nossos padrões não foram mudados, salvo `altColors` → desligado).
- Teclas fora do solo (Ctrl+K, Ctrl+T, W) não deixam mensagem.
- Velocidade: Keypad+ de Normal → "Above Normal" → "Fast"; Keypad− volta; o console empilha as linhas (máx. ~6 visíveis).
- F1: janela "Hotkeys:" com o texto de help.txt (rolagem pela barra à direita).
