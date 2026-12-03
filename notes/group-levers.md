# Combate de grupo e puzzle das alavancas — original × nosso (frente GRUPO-ALAVANCAS, 20/10)

Pedidos D(1) e D(2) da docs/FILA.md. Ferramentas novas em `tools/refcap/original/build_m103.py` e `tools/refcap/diff/`
(`levers_probe.py`, `levers_audio.py`, `group_episodes.py`; `run_pair.py --episodes`, `original_episode.Session.setup/structures`,
pacotes `use`/`pick`/`patrol` em `vclock.CMD`). Medidas em `refs/trace/levers/m103.json`, `refs/audio/levers_m103*.json`,
`refs/trace/diff/group/`.

## Missão 103 no original (save derivado)
- `build_m103.py`: deriva `m103_town` de `plagat_mage` (estágio 100, 10..100 concluídas, locais [Plagat, missão 103 (575,362)]) e
  entra pelo portão; grava `m103_start`. O script da 103 cita Igles (10002) e Dina (10003): sem eles no grupo o carregador cai em
  "Can't resolve hero" (0x562274 → 0x562518: busca `+0x14c − 0x15 == n` nas unidades do jogador). **Remendo só na memória do
  processo** (`patch_heroes`): `sub ecx,0x2711` de 0x5622e4 → `xor ecx,ecx` (toda referência 10001..10003 resolve para o herói).
  Os gatilhos das alavancas (17..30) não citam 10002/10003. + remendo de desenho do retrato da Dina (`build_m110.patch_portrait`).
- Carregar um save de CIDADE pela tela de Load na cópia a2_diff não funciona hoje (o Ok não carrega; a2_run carrega): o save foi
  construído com `A2_RUN_DIR=a2_run`; saves de MISSÃO carregam normalmente na a2_diff.

## Como o clique na alavanca age (C decompilado + medição)
- **Cliente** 0x41a0b5 (cursor de uso `DAT_00626d18` sobre a estrutura `+0x9a8`): pacote **0x24** com `+0xe` = id da estrutura
  (0x6000 + id do mapa) para cada unidade selecionada; depois chama a vtable `+0x6c` da unidade do cliente — a MESMA da ordem de
  andar 0x418bc3 (voz `move`). Tipos de pacote corrigidos: 0x1d = PATRULHA (0x570d26 → 0x56d6b7, tarefa 0xa entre a célula atual e
  (x,y)), 0x21 = PEGAR o saco (0x419d8e, item +0xe), 0x24 = USAR.
- **Servidor**: 0x24 → 0x52bfa3 (estrutura pelo id) → 0x56d22b: tarefa 0xf, alvo `+0x68`, célula = célula da estrutura, alcance
  `+0x14` = 1 (tamanho 1/2), 2 (3/4) ou 3. Despachante 0x56dca2 modo 0xf → 0x56ecbc: anda (Unit_WalkNear) até Chebyshev ≤ alcance
  E virado para ela (0x55539a), então ação 0xf.
- **Ação 0xf** (Unit_ActionMachine 0x50f12c): `s = 0x52c129(posição da UNIDADE)` = **1ª estrutura da lista (ordem do mapa) com
  Chebyshev(célula da estrutura, (ux − 1, uy − 1)) ≤ 2** (0x52bfe7) — NÃO necessariamente a clicada. Classes especiais (0x5f90e0 →
  pacote 0x83, 0x5f91b8 → 0x84, 0x5f90b0 → evento de script `+0x6c`); tipo 0x42 com modo 4; **tipos 28/29/76/77 (Switch, Switch 2,
  Altar 1, Altar 2): vida `+0x42` alterna 0 ↔ 1** (vida máxima 1 no data.bin) e 0x503672 avisa os clientes. Depois, fonte (`+0x40`
  = 0xf cura, 0x10 mana) na posição da unidade.
- Vida: **1 = desligada, 0 = ligada**. O script lê a vida crua (0x5776d7: `short +0x42` da estrutura): 103 "off" = `> 0`, "on" = `== 0`;
  93-96 abrem o teleporte com `!= 1` nas duas. O nosso host já devolvia 1/0 (equivalente).
- Ordem da lista = ordem do mapa (ids 0x6001.. crescentes; tabela `pick` de 96 células bate).

### Medido (m103, a2_diff, relógio virtual, pacote 0x24 com o herói posto ao lado; `levers_probe.py`)
Anel do puzzle (ids do script, célula): 1 (28,73), 2 (28,78), 3 (25,81), 4 (19,81), 5 (19,76), 6 (22,73), 7 (25,73), 8 (28,75),
9 (28,81), 10 (22,81), 11 (19,78), 12 (19,73); 13..16 longe (12,20), (20,131), (131,116), (128,13).
- Alavanca efetivamente acionada conforme a célula da unidade (vizinhas da alavanca): **8 → sempre a 1**; **11 → sempre a 5**;
  **7 → a 6** se o herói está a oeste/em cima/embaixo-oeste, a 7 só pelo leste (26,72..74); **9 → a 2 ou a 3**, a 9 só de (29,82);
  **10 → a 4** pelo oeste/sul, a 10 só pelo leste (23,80..82); as outras acionam a si mesmas.
- Andando de longe (o herói para na 1ª célula a ≤ 1 e virado): de (20,73) clicar a 7 → para em (24,72) e liga a **6**; de (23,81)
  clicar a 9 → (27,82), liga a **3**; de (27,81) clicar a 10 → (23,82), liga a 10; de (33,81) a 9 → (29,82), liga a 9.
- **Cliques REAIS do mouse** (`levers_audio.py --click`, tempo real depois do teleporte no servidor): idem — 7 pelo oeste liga a 6,
  9 pelo oeste liga a 3, 10 pelo leste liga a 10.
- Solução do script: 4, 6, 7, 9 ligadas e as outras 8 desligadas → gatilhos 23, 24, 25 e 27 disparam (bytes `+0xe6c4+i`), o 27 é
  "Drop all(132)" (marcador 132, humano fora de fase em (24,77)). Desligar a 4 depois não desfaz (o 27 é "once").
- **Numeração do usuário**: contando no sentido horário a partir da alavanca de baixo à esquerda (19,81): 4→1, 11→2, 5→3, 12→4,
  6→5, 7→6, 1→7, 8→8, 2→9, 9→10, 3→11, 10→12. As "1, 5, 6, 10" do usuário = 4, 6, 7, 9 do script (a solução), e as "6 e 10 que
  precisam de Fireball" = **7 e 9, justamente as que o clique quase sempre não aciona** (aciona a 6, a 2 ou a 3).
- **Magias**: Fireball sobre a 6, a 10 ou a 1 → só ela liga (1 → 0; 3×3 não alcança a vizinha a 3 células); Blizzard sobre a 6 →
  liga; Wall of Fire sobre a 10 → nada. Fireball de novo numa ligada → continua 0 (não fica negativa); usar depois → 1 (desliga).
  As alavancas 8 e 11 só ligam por magia e depois NÃO há como desligá-las (o uso aciona a 1/a 5): o puzzle fica sem solução.
- **Áudio** (ganchos de áudio instalados em tempo de execução na a2_diff, `levers_audio.py`; `refs/audio/levers_m103*.json`):
  NENHUM som ao alternar a alavanca (nem pelo pacote, nem pelo clique real); a Fireball toca `fireball` 512 + `explosion` 513 como
  sempre. A voz da ordem (vtable +0x6c = `move`) não apareceu no anel nesta cópia (nem a de seleção): fica pela leitura do código.

### Nosso motor (corrigido)
- `MissionHost.structOrder/useTarget/useFrom` (regra da ação 0xf), `areaHitStructures` (Fireball 3×3 e pulsos de Blizzard ligam
  alavancas/altares; `World.onAreaCells`), `buildingHealth` 1/0 também para altares 76/77. `WalkThenUse` anda rumo à PRÓPRIA estrutura
  (como Unit_WalkNear) e a ação recebe a unidade (`useFrom(u.cx, u.cy)`): chegadas idênticas às do original — de (20,73) clicar a 7 →
  (24,72) liga a 6; de (23,81) a 9 → (27,82) liga a 3; de (27,81) a 10 → (23,82) liga a 10. Clique = voz `move`, sem som ao alternar.
- Teste: `missions_90s.ts` 103 (tabela de 122 células medida no original, 3 cliques andando, Fireball ×2 + usar). Navegador
  (`#cena=mission&mission=103`, cliques reais no pane): 7 pelo oeste → liga a 6 em (24,72); 9 pelo oeste → liga a 3 em (27,82);
  `sfxLog` = só `voice:move`.

## Combate de grupo (pedido D(1))
- `group_episodes.py` + `run_pair.py --episodes` + `Session.setup` (livro: objeto 0x14 B por operator new 0x401880 + construtor
  0x51906d + Unit_AddSpellToBook 0x51c29e pela caixa de correio; experiência +0x130 e recálculo 0x51366b para subir a mana máx. —
  escrever mana 3000 direto é desfeito no 1º recálculo, medido 3000 → 99) + `Session.structures/read_structures` (vtable 0x5d1268,
  vida +0x42 de todas as estruturas a cada 16 tiques no `states`).
- Iterações: v1 (mana 3000, desfeita), v2 (alvos a 15–20 células: o herói só lançou a última), v3 (Summon no PONTO nunca sai: alcance 0 +
  0x55539a "virado para o ponto"), **v4** (Summon na unidade = si mesmo; alvos ao alcance): 4 ep. (m20_mage s601/602, m10_mage s603/604),
  ingeridos no golden (tags group/area/summon/teleport/structures).
- Medido no original (v4): lançamentos no mesmo tique nos dois motores (mana: 132/340/564/772 na m20); 3 invocações por episódio (esquilos
  t74/t75/t76 conforme o sorteio), guardam (tarefa 11) e atacam os inimigos vizinhos (modo 5); Leg's House 27/28/29 da m10 feridas por
  Fireball (−24..−33, −12/−13 com a casa já ferida) e por pulsos de Blizzard (−9..−35); nenhuma destruída em 60 s. Teleport da m10: herói
  em (23,43) logo depois; o da m20 gastou a mana sem mover.
- Golden: 113 → 117 ep., 34,5 % → 34,04 % (os 113 antigos inalterados, 661 limpas; os de grupo 13–29 %). Assinaturas dos de grupo:
  `hp|t75`, `mana|hero` (sorteio/tempo do lançamento automático Heal/Shield), `target|hero`, `pos|hero|parado` (célula de parada do
  andar), `task|hero|o:idle/n:cast`. Corrigidos no comparador: tarefa 0xe (magia no ponto em curso) retomada na janela; invocações do
  original criadas na janela (`spawnUnmatched`, ignorando o objeto id 0 em (0,0)); `resetWorld` tira as unidades nascidas na janela.
