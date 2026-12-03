# Console de mensagens e trapaças (comandos `#`) — allods2.exe (GOG)

Frente CHEATS. Desmontagem estática do `C:\GOG Games\Rage of Mages II\allods2.exe` (só leitura; `.venv` + capstone; helper em
scratchpad). Endereços são VA. Implementação no rework: `game/src/mission/console.ts` (lógica) + `game/src/ui/consolelog.ts` (tela).

## Caminho de uma linha digitada
1. Cliente: Enter abre a entrada (README "Entering console messages"); o texto vai ao servidor como mensagem de chat. Em solo o
   jogo roda um servidor local, então tudo abaixo vale em solo.
2. Servidor, despachante de pacotes `0x4f515d` (chat em `0x4f6bc1`): registra `"%s: %s"` (nome: texto) no log do servidor
   (`0x43a0a8`, só aparece no modo servidor dedicado, `+0x5d8 == 3`); **se o 1º caractere é `#`** chama `0x4f3d68(jogador, texto)`.
3. `0x4f3d68` = parser dos comandos. Prefixos comparados com `CString::Find(prefixo) == 0` (`0x59e063` = strstr → índice):
   **sensível a maiúsculas e exige o espaço** que faz parte do prefixo (`"#create "`). Depois do prefixo: `Mid(n)` (`0x59de4c`) e
   `TrimLeft` (`0x59e49c`).

## Quem pode / como habilitar
- Objeto servidor (`this` de `0x4f3d68`): `+0x74` ≠ 0 = **servidor que grava personagens** (`-saveonserver`; mesmo flag usado
  em `0x4f7854`/`0x4f7d2f` com `%schr\%s\%u%u.a2c` e "Cheating detected!"). Nesse modo **só** os comandos de administrador
  (`#kick`, `#locate`, `#set latency`, `#show latency`) existem e as trapaças ficam desligadas. Os de administrador exigem que o
  cliente do jogador tenha `+0x29c` ≠ 0 (`0x53ddd0`; flag de operador/host, não decifrado).
- Fora desse modo (solo, LAN, servidor sem save): jogador trapaceiro = byte `+0xa78 > 50` (`0x53dd90`; zerado no construtor
  `0x515dd9`; escrito por `0x53ddb0`). Enquanto NÃO é trapaceiro, toda linha `#...` só é testada contra a senha e descartada.
- **Senha: `##Coward`** (sensível a maiúsculas). Tabela em `servidor+8`, montada em `0x5674dc`: chave
  `39 20 59 7c 02 11 5d 40 46 00`, entrada 1 = alvo − chave para `"##Coward  "`, depois truncada no 8º byte (`+0x11 = 0`).
  `0x567618(texto)` devolve o índice i (1..99) cuja entrada casa com o PREFIXO do texto (compara só os bytes da entrada, ≥ 3) →
  na prática basta o texto começar com `##Cowar`. Só i == 1 habilita. Não há outra senha (entradas 2..99 vazias).
- Senha certa: `+0xa78 = 0xff`, log do servidor `"Player <nome> enable cheating."`, e pacote `0x92` código 5 a todos. Não há
  mensagem para senha errada (o código 6 é usado para erros dos comandos).
- O flag vive no objeto jogador da sessão (não está no .a2c nem no save). Nada no exe olha o flag para o Hall da Fama, conquistas
  ou gravação: **trapacear não marca nem bloqueia o Hall da Fama**. Outros usos do flag (só multiplayer, loja do servidor
  `0x5325ee`): loja gerada mesmo sem preço-teto; poções de atributo (Body/Mind/Spirit/Reaction) oferecidas sem exigir XP >
  18.000.000 e teto ≥ 1.000.000. E o depurador do servidor por Alt-teclas (`0x578910`, abaixo).

## Mensagens de resposta (pacote `0x92`, `0x5052d2(código, idJogador)`; cliente `0x40e21d`)
Cliente monta `"%s %s %s"` = texto main[N], nome do jogador `+0xe`, texto main[N+1], e põe na lista de mensagens da tela
(`0x4021fe(texto, cor [0x5f17f4], 5000 ms)` em `jogo+0xa28`), com som 0xf se o som de mensagens estiver ligado (`+0x404 & 1`).
Vai para TODOS os jogadores (texto em `public/data/texts/main.json`):

| código | quando | texto |
|---|---|---|
| 5 | senha certa | `Player <nome> has decided to become super-lame and cheat!` (main 221/222) |
| 6 | erro: `#create` com o herói em estado de corpo (`+0x13c` > 0), item desconhecido; `#set latency` fora de 50..10000 | `Player <nome> is grasping at straws! This is not a code...try again.` (223/224) |
| 7 | comando executado | `Player <nome> has succesfully entered a cheat code!` (225/226; "succesfully" sic) |

`#kill <nome>` manda o código 7 com o id da VÍTIMA (aparece "Player <vítima> has succesfully entered a cheat code!").

## Comandos (ordem do despachante; todos depois de habilitar, exceto os de admin)
| comando | sintaxe | efeito exato | resposta |
|---|---|---|---|
| `#kick ` | `#kick <jogador>` | admin (+0x74): desconecta o cliente pelo nome (`0x516851` busca jogador; `0x505697`) | — |
| `#locate ` | `#locate <jogador>` | admin: texto `"%s (%d,%d)"` com a célula do herói do jogador (pacote 0x91 só para quem pediu) | texto |
| `#set latency ` | `#set latency <ms>` | admin: 50..10000 (0 = automático) | 6 se fora da faixa |
| `#show latency` | | admin: `"%s: latency %dms, packet loss %d.%03d%%"` | texto |
| `#create ` | `#create [n] Gold` | ouro do JOGADOR += n (`0x516238`, pacote 0x67); n opcional (1º token numérico > 0, senão 1); "Gold" sem caixa | 7 |
| | `#create [n] <item>` | item pelo nome (fábrica `0x68f4f0`→`0x4fba5f`, validade `0x52393e`), quantidade = n (pilha `+0x42`), vai para a mochila do herói (`0x529ac2`), recalcula (`0x50f065`) | 7 / 6 se nome inválido ou herói morto (+0x13c) |
| `#modify ` | `#modify self +god` | herói: proteções de bônus `+0x102+2i` (i=0..5; fogo..astral, bloco de bônus = atributos+0x40) = 100 e resistências físicas de bônus `+0x10e+i` (i=0..5) = 100, recalcula (`0x5175fc`) → imune a dano de magia e físico (dano = int(d·0/100+0,75) = 0). Não mexe em vida | 7 |
| | `#modify army +god` | o mesmo para TODAS as unidades do jogador (lista `jogador+0x24`) | 7 |
| | `#modify self +spell <n>` | põe a magia n (1 ≤ n < nº de magias) no livro do herói (`+0x140`, `0x51c29e`); só se o herói tem livro | 7 |
| | `#modify self +spells` | magias 1..29 (0x1d) no livro do herói | 7 |
| | `#modify self\|army +knowledge` | só REENVIA a tabela de conhecimento do jogador (pacote 0xba, `jogador+0x44`, 0xa00 bytes) — não altera nada | — |
| | (`army` com `+spell`/`+spells` não faz nada; sem `self`/`army` o comando é ignorado) | | |
| `#summon ` | `#summon [n] <tipo>` | n unidades (`0x4f89d1`): o nome é tentado como monstro (`0x50dd41`), senão como humano (`0x5143e4`); pertencem ao jogador do herói, num grupo novo, em célula livre a ≤ 3 da posição do herói (`0x510089`); nome inválido = nada | — (nenhuma) |
| | `#summon hero <classe>` | 1 herói (n forçado a 1), humano com flag de herói | — |
| `#killall` / `#kill all` | | todo jogador com diplomacia "inimigo" (bit 1 de `diplo[p][eu]`) tem todas as unidades com vida = −50 (`0x516104`) | 7 |
| `#kill cheaters` | | todo OUTRO trapaceiro perde o flag e todas as unidades | — |
| `#kill ` | `#kill <jogador>` | todas as unidades do jogador com esse nome morrem | 7 (com o nome da vítima) |
| `#pickup all` | | todos os sacos do mapa vão para o herói (`0x5108fa`), log "All sacks picked up" (só servidor) | 7 |
| `#show map` | | pacote 0xaa=1: cliente liga `[0x62280c]` e marca todo o mapa visto+visível (bits 0xC000); com o flag a névoa não é recalculada (`0x40bd2b`) e o "conhecimento" de toda criatura vira 7 (informação completa, `0x46aafb`) | 7 |
| `#hide map` | | pacote 0xaa=0: desliga `[0x62280c]` (a névoa volta a ser recalculada) | 7 |
| `#victory` | | pacote 0xaa=2 → mensagem 0x430 = a mesma da vitória da lógica (pacote 0xb5 "Logic - Mission Complete"): janela de missão cumprida | — |
| `#event ` | `#event <n>` | pacote 0xb6 → mensagem 0x433(n): n=0xff falha (0x431), 0xfe/0xfd/0xfa sons/mensagem especiais, outro n = toca o vídeo `event<n>` (cutscene do mapa) | — |

Comandos desconhecidos: ignorados sem resposta. Texto sem `#`: chat normal.

## Depurador por Alt-teclas (só trapaceiros, `0x578910`, chamado de `0x4f6a3d`)
Ajuda (Alt-h): `<Alt-h> This help`, `<Alt-q> Safe mode on/off`, `<Alt-t> Script tracing on/off`, `<Alt-i> Last turn full info`,
`<Alt-d> Turn timings debug`, `<Alt-u> XP statistics`; respostas "Safe mode turned on/off.", "Script tracing turned on/off.",
"Turn tracing turned on/off.", estatísticas de turno e "Mission units stats" (XP por tipo de monstro). Não implementado no rework.

## Pseudocódigo de `0x4f3d68`
```
if (srv.saveOnServer /*+0x74*/) {
  if (client(p).isAdmin /*+0x29c*/) { #kick / #locate / #set latency / #show latency }
  return
}
if (!p.cheater /*+0xa78>50*/) {
  if (srv.codes.match(text) == 1 /*"##Coward"*/) { p.cheater = 0xff; log("Player "+name+" enable cheating."); notifyAll(5, p) }
  return
}
n = leadingCount(rest)            // 0x4f5083: "N resto" com atoi(N) > 0, senão 1
switch prefix { ... tabela acima ...; respostas notifyAll(7|6, p) }
```

## Conferido no original (harness, missão 10, solo; `refs/original/console/c*.png`)
`run_steps.py m10_start refs/original/console "..."` (Enter, texto, Enter):
- Enter abre a linha (c01: só o cursor). Linha de entrada no canto INFERIOR esquerdo: x=0, topo dos glifos y=751, branca, sem prompt;
  cursor = traço 15×2 px na linha de base (y 761–762). UP traz a última linha (c12).
- Lista no canto superior esquerdo: x=8, topo dos glifos y=11, passo 17 px, fonte pequena do jogo sem sombra; cada linha some
  ~5 s depois (c05_pw_000..007, 1 quadro/s). Sistema = branco; chat "Aldor: hello" = verde (132,231,82); "Picked up 1000 gold"
  (o pacote de ouro do `#create N Gold`) = cinza (214,211,214).
- `#create 100 Gold` antes da senha: nada (c04). `##Coward` → "Player Aldor has decided to become super-lame and cheat!" (c05).
- `#create 1000 Gold` → "Picked up 1000 gold" + código 7 (c06). `#create Excalibur` e `#create 2 Long Sword` → código 6 (c07, c07b).
- `#show map` → mapa todo revelado (c08). `#modify self +god` → código 7 e a ficha passa a mostrar proteção 78 em todas as escolas
  (base 8, Spirit 17: o recálculo do herói limita a 70 + Spirit/2), c10b.
- `#summon 2 Squirrel` → 2 esquilos do jogador ao lado do herói, sem mensagem (c10b); `#summon 2 Goblin` não criou nada.
- `#killall` → código 7, inimigos mortos (o script da 10 respondeu com a fala "Wow! What a chore!", c13).
- `#victory` → janela "Mission Completed / Victory! / Continue" (c16).
- Não conferidos (a fala do `#killall` desalinhou os passos seguintes): `#event`, `#hide map`, `#pickup all`, `+spell(s)`.
