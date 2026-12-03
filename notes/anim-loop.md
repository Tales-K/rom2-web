# Laços de animação no allods2.exe (frente RE-ANIM, 19/10)

Análise **estática** do `C:\GOG Games\Rage of Mages II\allods2.exe` (GOG, 2.157.568 bytes; capstone/pefile, sem executar nada).
Scripts de apoio ficaram fora do projeto (scratchpad); para refazer use `tools/disasm/x86tool.py` apontando para o exe acima.
Componente nosso: `game/src/ui/anim.ts` (`LoopAnim`, `RampLoop`, `StepClock`, `shopIdleDue`, `ORIG_TIMING`).

## Resposta curta

* **Não existe uma função genérica de laço com "espera antes de inverter".** Cada tela (loja, taverna, cidade) tem um *tick*
  (slot `+0x2c` da vtable) que conta quadros à mão com relógio `timeGetTime()` em variável estática e período fixo
  (`if (agora - t0 >= período) { passo; t0 = agora; }`).
* **Lojista de Plagat** (`movies\shopanim\Pose2-3`): o "ida e volta" está **gravado nos quadros** (1→7 vira o rosto, 7..24 quase
  parado ≈ 1,7 s, 24→29 volta; quadro k ≈ quadro 31−k). O código só anda para a frente: mostra `Pose2-3\2.bmp` .. `\28.bmp`
  (27 quadros a 100 ms = 2,7 s) e volta ao `1.bmp` parado; o 29 e o 30 nunca aparecem. **Não há espera para "inverter"**; a espera é
  entre gestos: a cada passo de 100 ms compara o tempo desde o fim do último gesto com `5000 + 1000·(rand() % 5)` ms, **sorteado de novo
  a cada passo** → 5,0–6,0 s em 89% das vezes (média 5,37 s; máx. 9 s).
* **O único laço invertido em código** é o do taverneiro de Plagat ("drink"): `CAnimSprite::StepOnce` até o último quadro e, no MESMO
  passo, `CAnimSprite::StepBack` até o 0 (sem quadro repetido, sem pausa no meio).
* A única "ferramenta" reutilizada é a classe `CAnimSprite` (nome nosso; `CArray<CBitmap*>` + índice), usada **só nas 3 tavernas**.

## Loja — lojista (classe da cena: vtable 0x5cf398 Plagat, 0x5cf6b8 Kaarg, 0x5cf570 acampamento)

| campo | uso |
|---|---|
| `+0x240` | bits: 1<<i = brilho da prateleira i; 0x10 = gesto ocioso; 0x20 = "yes"; 0x40 = "no" |
| `+0x254` | contador do gesto |
| `+0x12c` | quadro atual do ocioso (carregado do .bmp a cada passo) |
| `+0x128` | quadro de repouso (`Pose2-3\1.bmp`) |
| `+0x1e0[12]` / `+0x210[12]` | "yes"/"no": [0] = `Pose2-3\1.bmp`, [1..11] = `Yes\2..12.bmp` / `No\2..12.bmp` |
| `+0x130 + 0x2c·i` [11] | brilho da prateleira i = `graphics\interface\shopanim\%02d\%d.bmp` com pasta **4 − i** |
| `+0x244[i]` | quadro do brilho da prateleira i |

Tick (Plagat 0x4bb3d7; Kaarg 0x4c28c6 e acampamento 0x4bf908 iguais no relógio):

```ts
// t0 (0x627658) e tIdle (0x627650) são estáticos; 0x64 = 100 ms
if (now - t0 >= 100) {
  t0 = now;
  for (i of 0..3) if (bits & 1 << i) shelfStep(i);                 // 0x4bbe9d
  if (now - tIdle >= 5000 + 1000 * (rand() % 5) && !(bits & 0x70)) bits |= 0x10;
  if (bits & 0x10) { c = (c + 1) % 30; img = `Pose2-3\${c + 1}.bmp`; if (c == 28) { bits &= ~0x10; tIdle = now; c = 0; } }
  else if (bits & 0x20) { if (++c == 12) { bits &= ~0x20; tIdle = now; c = 0; } }   // desenha yes[c]
  else if (bits & 0x40) { if (++c == 12) { bits &= ~0x40; tIdle = now; c = 0; } }   // desenha no[c]
}
draw(bits & 0x10 ? img : bits & 0x20 ? yes[c] : bits & 0x40 ? no[c] : rest);  // em (frame.x + 0x71, frame.y + 0x70)
function shelfStep(i) { s[i]++; if (s[i] == 9) s[i] = 3; else if (s[i] == 10) { bits &= ~(1 << i); free(i); } }
// escolher prateleira (0x4bbd46): a anterior vai para s = 9 (mostra o 10º quadro um passo e some); a nova começa em 0
```

* Comprar/vender (0x4b93cf / 0x4b935d, controlador comum às 3 lojas): sem dinheiro → bit 0x40, senão 0x20. Os bits não zeram o
  contador: se o ocioso estiver tocando, o "yes"/"no" espera ele acabar (`else if`).
* **Kaarg/acampamento** (passo 0x4c25ce / 0x4bf610): ocioso = `0x10 << random(2)` → `a1` ou `a2` (50%); contador `% 20` (Kaarg) /
  `% 30` (acampamento), mostra `a1%04d`/`a2%04d` de (contador+1) para contador 1..n−1 e volta ao repouso (`a10000.bmp` Kaarg,
  `a10001.bmp` acampamento ≈ `a30001`). O bit 0x20 do "yes" é o próprio `a2` (só se nada estiver tocando: o fim de `a1` limpa os dois
  bits); o bit 0x40 ("no") não tem animação. Antes nós usávamos a1 = yes e a2 = no (palpite) e nenhum ocioso.
* **Fogo da forja de Kaarg** (0x4c2a2c, escolha 0x4c2df2): 18 quadros (`fire\dark|select\lite,burn,cicle`), contador `+0x2fc`,
  direção `+0x300`. Parado: laço 0..5 (`c == 6 → 0`) ou 12..17 (`c >= 18 → 12`); escolher a prateleira 3 com c < 12 → direção +1
  até 17; outra prateleira com c > 0 → −1 até 0. Prateleira 3 escolhida desenha o conjunto `select`, senão `dark`.

## Taverna — `CAnimSprite` (métodos em 0x4014f1..0x4016ee)

| VA | nome nosso | efeito |
|---|---|---|
| 0x4014f1 | `Load` | carrega os quadros; índice = −1 |
| 0x4015c5 | `StepOnce` | se índice == último → devolve 0 (fica no último); senão índice++ |
| 0x401612 | `StepBack` | se índice == 0 → devolve 0; senão índice−− |
| 0x401658 | `StepLoop` | índice = (índice+1) % **(n − 1)** → o último quadro nunca aparece |
| 0x4016b5 / 0x4016ee | `DrawFrame(i,x,y)` / `Draw(x,y)` | desenha |
| 0x4a0f80 / 0x4a0fa0 | `SetIndex` / `GetIndex` | sem trocar a imagem atual |

Usuários (todas as referências cruzadas): só as três tavernas.

| tela (tick) | objeto | modo | tempo |
|---|---|---|---|
| Plagat 0x497adf | vela `+0x280`, caldeirão `+0x2b0` | StepLoop | 100 ms (0x497cc0) |
| Plagat | `breath` `+0x2e0` | StepOnce + SetIndex(0) | sem relógio próprio: um passo por quadro desenhado (o `cmp 0x53` = 83 ms compara com o FIM do gesto anterior); medido 12/s |
| Plagat | `drink` `+0x310` | **StepOnce até o fim + StepBack até 0** (ida e volta, inversão imediata) | idem |
| Plagat | escolha | espera `3000 + rand()/16` = 3000..5047 ms depois do fim; paridade da espera: ímpar = drink, par = breath (+2 sons) | — |
| acampamento 0x49cf22 | gota `+0x3d0` | StepLoop (+ som ao passar no 0) | 100 ms |
| acampamento | gestos `+0x400`, `+0x430` | StepOnce; gesto = (espera & 3)+1 (4→3; 3 = pausa curta 1000..3047 ms) | espera 3200 + rand()/16 |
| Kaarg 0x49f467 | 4 faixas `+0x3cc..+0x45c` + `+0x48c` (DrawFrame) | StepOnce + SetIndex(0), roteiro próprio | 100 ms |
| as 3 | cartões/unidades | quadro por tempo | 125 ms (`cmp 0x7d`) |

## Cidade (Plagat: vtable 0x5cfac8, tick 0x4cb05d; Kaarg 0x5cfc28 / 0x4d1f6d; acampamento 0x5cfb78 / 0x4cf65a)

Passo quando passaram **mais de 67 ms** (`cmp 0x43; jbe`) ≈ 14,7/s em Plagat; cada animação tem a sua função de passo (vfunc `+0xa8`
= 0x4cd606 chama todas) com os quadros num `CArray` (0x401ca0 = GetAt) — não usam `CAnimSprite`.

| animação (recurso) | bit `+0x208` / função | modo | tempos |
|---|---|---|---|
| dervixe (`TownBirds\DERVISH%d`) | 0x400 / 0x4cd865 | laço `(i+1) % n`, ligado ao entrar | 67 ms |
| carroça (`TownBirds\HORSE%d\A%d`) | 0x200 / 0x4cd73b | uma vez; variante = random(n) | pausa 2000 + random(5000) ms contada do último quadro (0x4cda92); 1ª: 2000 + random(2000) |
| mulher (`TownBirds\BABA%d\A%d`) | 0x100 / 0x4cd7d0 | uma vez; sons nos quadros 1/8/14 conforme a variante | idem carroça |
| placa (`town\sign\V%02d`) | 0x40 / 0x4cd05b | uma vez, 10 quadros, som | começa com chance 5% por passo (`random(100) > 94`) → ~1,3 s médios |
| cata-vento (`town\fluger\F%02d`) | 0x20 / 0x4cd577 | uma vez, 8 quadros, som | chance 2% por passo (`> 97`) → ~3,3 s médios |
| estrelas da estátua (`town\stars\S%02d`) | 0x10 / 0x4cd2ac | uma vez, 9 quadros e **segura o último 10 passos** | — |
| taverna / lojista (`townbirds\tavern`, `\shopie`) | 0x2 / 0x4ccfbf, 0x1 / 0x4cd51c | uma vez (som) | — |
| portão (`town\door\T%02d`) | 0x8 / 0x4cd0ea | rampa ±1 até 0 ou 8 conforme o mouse (GateUp/GateDn) | só com a variável 0x301 do jogo |
| guardas (`TownBirds\Guards`) | 0x4cce81 | rampa ±1 com direção `+0xec` (sons Guard1/Guard2 ao virar) | — |
| pássaros (`TownBirds\Birds%d`) | 0x80 / 0x4cae28, 0x4caf00 | grupo random(3), 1..3 bandos | a cada 1000 + random(2000) ms |

## Missão

Unidades, estruturas e objetos usam tempos dos `.reg` (`IdleAnimTime/MoveAnimTime/AttackAnimTime`, `AnimationTime/AnimationFrame`
em 0x478eb6, `AnimTime/AnimFrame/AnimMask` em 0x47d8af), outro mecanismo (dados, não código por tela): `mission/anim*.ts` e
`worldanim.ts` não mudam.

## O que mudou no nosso código

* `ui/anim.ts` novo; `ShopScene`, `InnScene` e `TownScene` passam a usar `LoopAnim`/`RampLoop`/`StepClock` (as cópias de
  `t += dt; while (t >= 1/fps)` saíram).
* Loja de Plagat: lojista como acima (antes: 29 quadros indo e voltando a 12/s = 57 quadros, espera 5–11 s); só a prateleira escolhida
  brilha (antes as 4 em laço a 11/s). Kaarg/acampamento: ocioso a1/a2, comprar/vender = a2, sem dinheiro = nada; fogo com rampa
  (só o conjunto `dark` está exportado: com a prateleira 3 o original usa `select`).
* Taverna de Plagat: espera 3000..5047 ms (era 2–6 s); vela/caldeirão pela regra `% (n−1)`; ida e volta do "drink" pelo modo `pingpong`.
* Cidade: mesmo comportamento de antes (ANIM_CFG medido), agora sobre `LoopAnim`.
* SSIM (capturas nossas novas contra refs/original): shop_default 0,955 → 0,965; shop_tip 0,913 → 0,925; demais iguais dentro do ruído
  (±0,002, as pausas são aleatórias).
