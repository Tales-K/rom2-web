# Gatilhos de áudio — original × nosso

Duas fontes: (1) leitura estática do `allods2.exe` do GOG (19/10; `pefile`+`capstone`+C decompilado) e (2) **medição no original rodando** (20/10, frente AUDIO-2).
Medição: cópia `C:\Users\TALES K\Games\a2_audio` (a partir de a2_run; o GOG não é tocado) com 8 ganchos em code cave (`tools/refcap/original/make_audio_runtime.py`)
que gravam, num anel de 16384 registros, **cada pedido de som** (arquivo/objeto, volume em centésimos de dB, pan, laço, prioridade, frequência e o endereço de QUEM
chamou), cada início/parada de voz e cada ajuste de volume/pan de laço. Leitor `audio_hook.py`; cenários `audio_scenarios.py`, `audio_idle.py`, `audio_hud.py`,
`audio_show.py`; gravações em `refs/audio/*.json` (m10 guerreiro e mago, Plagat/Kaarg/acampamento, lojas, tavernas, mapa-múndi). Nosso lado: `game.audio.sfxLog`
(`tag`, volume, pan, `prio`, resultado `play|busy|dup|missing|locked|full|cut`) e `src/mission/audio_test.ts` (valores medidos como asserções).
JSON equivalente da tabela estática: `tools/refcap/audio_triggers.json`. Registro único no jogo: `game/src/core/sounds.ts`. `[exe]` = lido no código; `[medido]` = visto
no original rodando; `[est]` = inferido.

## Motor de som do exe

| peça | VA | comportamento |
|---|---|---|
| objeto de som (um por arquivo) | ctor 0x45a1a2 | N cópias do buffer DirectSound (`[0x61f670]` = **16**, medido); se todas tocam, o pedido é descartado |
| tocar | 0x45aa2f(vol, pan, laço, prio, freq) | vol em centésimos de dB (≥ −10000), pan ±10000, laço 1 = repete, prio 0..255, freq ≠ 0 muda a frequência |
| **escolha da voz** | 0x45ab9c(prio) | tabela de 16 slots (16 B: prio, buffer, objeto). 1º slot livre ou terminado; senão a voz de **MENOR prioridade desde que estritamente menor** que a do pedido (varredura por índice, empate fica com o 1º) é parada (0x41f610) e reaproveitada; senão o pedido é DESCARTADO |
| está tocando / parar | 0x45a964 / 0x41f610, 0x4385b0 | |
| ajustar volume / pan de uma voz | 0x41f4a0 / 0x41f540 | usados pelos laços de rio/fogo a cada quadro |
| ajudante de interface | 0x438570 | **só toca se o mesmo som não estiver tocando**; vol = volume de efeitos `[0x622698]` (−700 padrão), pan 0, prio 0x80; é chamado TODO quadro em alguns gatilhos (carroça, drink) |
| laço de ambiente | 0x4a0ff0 | toca com laço, vol de efeitos, prio 0x80, se ainda não toca |
| sfx.reg | 0x4c4a47 | `Sfx<N>` → `sfx\<nome>.wav` no vetor 0x627740 (get 0x420eb0); sons citados no código mas SEM arquivo no sfx.res: Kin1, Kin2, Ddruid1/2, Dlizard1-4, Dtree4 (tocam em silêncio) |
| vozes de unidade | 0x4c5038 | conjunto `sfx\characters\<nome>\select|attack|move|swarm\N.wav` (até 4) + `retreat\1`, `defend\1`, `pickup\1`, `easy`, `hard`, `dead` |
| posição | 0x41b1f8 | vista = célula inteira do canto (`+0x5c/+0x60`), 27×24 células (`+0x64/+0x68`); cx = x + w/2; d = distância (células, em float); vol = ftol(100·(1 − e^(d/8))) (trunca, piso −10000); pan = ftol(dx·4000/w) (±10000); **prio = (10000 − |vol|)/100 do volume POSICIONAL** (medido: −729 → 99; −249 → 97) |
| volumes | `[0x622698]` efeitos, `[0x6226a0]` fala | vozes de unidade, dor/morte, `Shop\Start` e comentário do lojista vão no volume de **fala** |
| prioridades | — | interface 0x80, cliques/ibook/click04 e laços de ambiente 0xdc, mensagem de missão 0x64, posicional 0..100 |

## Missão

| evento | original (medido ou lido) | nosso agora | classe |
|---|---|---|---|
| golpe (quadro de ataque) | `Sound[0]` do units.reg (sword 100, snake attack 363) na posição do atacante, efeitos, prio posicional [medido] | idem (`MissionAudio.attack`, prio/pan posicionais) | IGUAL |
| golpe SEM perda de vida | `Sound[1]` do ALVO (metal1 200 na posição do herói) [medido, ret 0x467f5b] | idem | IGUAL |
| golpe com perda | dor `easy`/`hard` do alvo (hard se vida < máx/2) no volume de FALA, espera 1,5 s por unidade [medido: easy 360, hard 361, ret 0x46808e; consistente com 1,5 s] | idem | IGUAL |
| morte | `dead` (362), kind 3 [medido] | idem | IGUAL |
| selecionar unidade própria | voz `select/N` (1..3), vol −949 (= −249 posicional −700 fala), pan −1481, prio 97; 2ª/3ª seleções em 0,4 s/1,7 s caladas; a 2,04 s toca [medido] | idem (espera 2000 ms) | IGUAL |
| mover / atacar / enxame | voz `move/N` (espera 3 s: a 0,6 s calada, a 3,4 s toca), `attack/1` no clique no inimigo [medido] | idem (3000 ms) | IGUAL |
| retirada / defender / pegar | `retreat\1` / `defend\1` / `pickup\1` [exe 0x419f23/0x419e66/0x418f02]; as vozes do botão 3 e 7 da barra tocam junto do click04 [medido] | idem | IGUAL |
| **ambiente 600–658** | `0x41b311`: a cada 5000 + rand/7 ms (medido 5,7–9,3 s) se há objeto na área 3×3 vistas; categoria por contagem (600/620/640), +10 à noite, sorteio 0..10 repetindo até existir; vol = só efeitos (sem atenuação), pan = média ponderada, prio 0xdc [medido: pan 394/190/70] | `mission/ambient.ts` + `object-sound.json` | IGUAL (era FALTA) |
| **rio** | laço `sfx 50`, vol = max(peso−10000), pan médio ponderado; some sem célula; vol −1339 / pan 1223 em (8,29) [medido, 5 vistas] | idem (`AudioManager.playLoop`) | IGUAL (era FALTA) |
| **fogo** | laço `sfx 90` com o bit 8 do mapa de efeitos (Wall of Fire), mesma conta [exe] | idem (células das áreas da Wall of Fire) | IGUAL pelo código (não medido) |
| explosão (efeito id 13 = fireball) | `500 + id` posicional, prio (10000−|vol|)/100, exceto id 0x17 (0x40d9b2: casos 0x86/0x8b/0x8c) [exe] | `effects.ts`: posicional com pan/prio | IGUAL pelo código (não medido) |
| lançar magia | sfx `500 + efeito` (508+2·magia) ao criar o efeito/projétil | idem | IGUAL |
| abrir/fechar mochila e livro | `ibook` (7) nos 4 casos: 0x41adc2 / 0x41ae4f / 0x41af4a / 0x41b077, prio 0xdc [medido] | idem (era [est]) | IGUAL |
| botões da barra de comandos | `click04` (8) prio 0xdc em QUALQUER botão (msg 0x40c do HUD, 0x40c2b9) [medido nos 8]; antes eu supunha "poção" | `hud.ts`: `cmdButton` | IGUAL |
| painel do herói | `click00` (1) prio 0xdc: canto sup. dir. (msg 0x412, 0x4ae89e) e botão inf. dir. (msg 0x416, 0x4aebc8) [medido] | sem equivalente no HUD | — |
| mensagem de missão | `message` (15) prio 0x64 | idem | IGUAL |
| vitória / derrota | 14 mcomplet / 16 mfailed | idem | IGUAL |
| recolher ouro | nenhum som no exe; coleta não exercitada na medição | sem som | IGUAL (pelo código) |
| beber poção | nenhum literal no exe; não exercitado | `click04` [est] | NÃO VERIFICADO |
| vestir / tirar / rolar a barra | `put_on` ao SOLTAR o item numa casa (+30% de fala do lojista na loja), `put_off` ao tirar/devolver, `scroll` nas setas; param e recomeçam [medido na loja] | idem (agora também ao soltar na mesa) | IGUAL |
| 16 vozes | 0x45ab9c (acima) | `core/voiceslots.ts` + `AudioManager` (corte por prioridade, log `cut`/`full`) | IGUAL |

## Cidade

| evento | original (medido) | nosso agora | classe |
|---|---|---|---|
| laço ao entrar | Plagat `Town\Crowd`, Kaarg `Kvox1`, acampamento `Dforest1` (laço, ret 0x4a0ff0) | `townLoop` | IGUAL (era FALTA) |
| Plagat: placa / cata-vento | `Flag` (~1,9 s) / `Flugel` (~3,6 s) no 1º quadro de cada execução (0x4cd05b / 0x4cd577) | idem | IGUAL |
| Plagat: carroça (0x4cb05d) | ajudante chamado todo quadro: variante 0 → Horse2 no quadro 14; 1 → Horse2 nos 8 e 14; 2 → Horse1 no 1 e Horse2 no 14 (Horse3 não é usado) | variante sorteada por execução, som por quadro | IGUAL |
| Plagat: pássaros | `Birds1` (1 ave) / `Birds2` (2–3) a cada voo | idem | IGUAL |
| taverna: mouse em cima | Plagat `Point` (repete a cada 1,36 s), Kaarg `Kenter1`, acampamento `Denter1` | `townInnHover` (+repetição) | IGUAL (era "Point ao abrir [est]") |
| loja: mouse em cima | `Shop\enter`, `Kenter2`, `Denter2` | `townShopHover` | IGUAL |
| estátua (Plagat) | `Stars` só com o mouse em cima (repete a cada 1,23 s) | idem | IGUAL |
| portão | Plagat fechado: Guard1 ao entrar / Guard2 ao sair; aberto (var 769): GateUp/GateDn; Kaarg Kdoor1/Kdoor2; acampamento Dout só ao entrar | idem | IGUAL |
| mulher / School\Point / Crowd extra | sem som medido em 60 s; School\Point não soou | — | IGUAL |
| Kaarg: A, B, 45 s, caminhada | A (2–4 s) Kvox2/3/4, B Kbird1..4, `Kman1` 45 s, caminhada de 72 passos de 67 ms com Ksteps nos passos 5,9,13,17,21,23,31,47,51,55,59,63,69 (0x4d26a4) | `core/ambience.ts` | IGUAL (contagens medidas em 60 s) |
| acampamento: A, B, 60 s, insetos | A Dbird1..3, B Dtree1..4 (Dtree4 sem arquivo), `Dwolf1` 60 s, Dbug1..3 a cada 10–20 s (0x4d00de); Ddruid1/2 e lagarto sem arquivo | idem | IGUAL |
| clique no ponto (471,481) de Kaarg | cai numa moradora: fala `speech\town\0090f030p01` (kaargwoman) | já existia (região `person`) | IGUAL |

## Loja (Plagat 0x4b995b, acampamento 0x4be1ac, Kaarg 0x4c09c2)

| evento | original (medido) | nosso agora | classe |
|---|---|---|---|
| abrir | depart/Dotdel/Kotdel (prateleira inicial), enter/Din2/Kin2(sem arquivo), laço InShop/Dforest2/Kvox5, e em Plagat `Shop\Start` (voz de fala) | idem | IGUAL (antes só enter) |
| gesto ocioso do lojista (Plagat 0x4b978f) | quadro 1 Povorot1, 10/14/18/22 step1 (0,4 s), 24 Povorot2; repete ~8 s | idem (`keeperFrameSound`) | IGUAL (era "quadros não decifrados") |
| `Start` periódico (Plagat) | quando passam 30 s + rand(30 s) desde o último e o lojista não fala (0x4b988d) | idem | IGUAL |
| Kaarg / acampamento: gesto a1/a2 | 1º quadro: Kman4 / Ddruid5 e Ddruid6 (+0xb4/+0xb8) | `shopGestureA/B` | IGUAL |
| Kaarg / acampamento: A e B | A (2–4 s) Kvox6/7/8 ou Dbird4/41/42, B Ktools1..4 ou Dtools1..4 (0x4c09c2 / 0x4be1ac) | `core/ambience.ts` | IGUAL |
| escolher prateleira | depart/Dotdel/Kotdel (também ao abrir) | idem | IGUAL |
| soltar item na mesa | `Put_On` + 30% de uma fala `speech\shop\s02i01p3` (0x4b5ffa; volume de fala) | idem | IGUAL |
| tirar da mesa / sair com a mesa cheia | `Put_Off` | idem | IGUAL |
| setas das prateleiras | `Scroll` (restart) | idem | IGUAL |
| Buy com dinheiro / sem dinheiro / Sell | `Town\buy` / `nofit` / `sell` + gesto yes/no (0x4b93cf, 0x4b935d) | idem | IGUAL |
| Undo / Exit | `Undo` (ao apertar) / `Out`; no Exit sai o laço da loja e volta o da cidade | idem | IGUAL |

## Taverna (Plagat 0x49bb47, acampamento 0x49c05f, Kaarg 0x49ecf7)

| evento | original (medido) | nosso agora | classe |
|---|---|---|---|
| entrar | `Inn\enter` / `din1` / `Kin1`(sem arquivo) + laço (`Inn\water` / `Dforest2` / `Kvox5`) | idem | IGUAL |
| escolher frequentador | `Town\Inn\Helper` (só quando o usuário escolhe; a seleção inicial é muda) | idem | IGUAL (era FALTA) |
| Talk | `Talk` junto da 1ª fala (volume de fala, ret 0x4dcf97) | idem | IGUAL |
| contratar (aceito ou recusado) | `Add` + fala accept/reject (0x49b812) | `innHire` também na recusa | IGUAL (corrigido) |
| dispensar | `NoAdd` (0x49b989) | idem | IGUAL (era [est]) |
| sair | `Out` + volta o laço da cidade | idem | IGUAL |
| Plagat: ambiente | steam a cada 10 s, drink no quadro 30 na IDA e na VOLTA do vai-e-vem (2 plays ~1,5 s), glotok ao voltar a 0, chair+breath ao começar o gesto | `drink` por quadro (corrigido) | IGUAL |
| Kaarg / acampamento: A e B | Kaarg A Kvox6/7/8 (imediato), B Kdish1..4; acampamento A Dbird4x, B DWater1..4 | `core/ambience.ts` | IGUAL |
| Kaarg: Kman2/3, acampamento: DDruid3/4/41 | ligados à animação escolhida por `Rand_Inclusive(20)` | — | NÃO VERIFICADO |

## Mapa-múndi (classe 0x46edf2)

| evento | original | nosso | classe |
|---|---|---|---|
| bolinhas da viagem | `Point2`,`Point1` alternados, 0,4 s cada (só troca quando o atual acabou; começa em Point2) [medido] | idem | IGUAL |
| ScrollUp / ScrollDn | tratador de hover da lista `+0x16c` (estado `[item+0x20]`); nenhum som na varredura | — | NÃO VERIFICADO |

## Menus e criação de personagem (já ligados por outras frentes)
ChrGen: `+_-`, Click_Ok, Sbros, Back (0x42e676); skill FSword..MAstral (0x42d027); Level1..3, Char, Ok, Letter1..3 (0x4364f7). Load/Save: Click_Ok, Rename,
Delete, Undo (0x431939). Botões de diálogo: `click01` (id 2) prio 0xdc ao abrir/fechar (0x4d5c41), medido nas falas.

## O que a medição NÃO cobriu
Wall of Fire e Fireball (o save de mago só tem Heal e uma esfera), 16 vozes ocupadas (o corte vem do código), coleta de ouro/saco, beber poção, Kman2/3 e DDruid3/4/41 da
taverna, ScrollUp/ScrollDn do mapa. Botões 0x412/0x416 do painel do herói não existem no nosso HUD.
