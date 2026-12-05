# Visual das magias: original × nosso (F3.3, 2026-12-04)

Frente F3.3 de `docs/PLANO-FIDELIDADE-JOGO.md`: sprite, sequência de quadros, duração, camada, posição/âncora e som de cada magia lançada.
Antes só havia a regra do sprite (`game/src/campaign/test/fxaudit.ts`).

## Método

- Cena comum `tools/refcap/spellvis/scene.json`: estado m10_mage, semente 7, o herói anda até (23, 42), para no tique 150, lança no 160 e
  captura 64 tiques; alvo = a unidade 24597 (tipo 75, célula 27,42), ponto = (26, 42), "self" = o herói; habilidades 100, mana 2000.
- Original: `tools/refcap/spellvis/orig_spells.py`, cópia `a2_diff` (relógio virtual + rand fixo do a2_lab), 1 tique por passo
  (`vclock.step(1)` + `wait_gate`), recorte 848×768 por tique e o despejo dos efeitos do cliente (CMap view+0x9ec: tipo +0x24, posição
  +8/+0xc, z +0x10, tela +0x54/+0x58, altitude +0x6c, direção +0x70, quadro +0x74, contador +0x9c, passos +0xa8, rastro +0x144) e das
  listas +0x130 das unidades (view+0x9d0).
- Nosso: `tools/refcap/spellvis/ours_spells.mjs` (puppeteer no vite com o relógio congelado, 1 tique por passo; despeja `flying`,
  `shots`, `areas` e as partículas presas às unidades).
- Comparação: `tools/refcap/spell_visual_compare.py` (sprites e quadros por tique, duração, posição, SSIM da região que muda em relação
  à captura base sem magia) → `refs/spellvis/report.json`, `--md` para a tabela.

## O que o exe faz (cliente)

- **Criação**: pacotes 0x86 (alvo unidade) / 0x8b (célula) / 0x8c (tipo 0x1e com lista de pontos) criam o efeito do cliente (0x158
  bytes, vtable 0x5cd6f0; 0x46c0fa, 0x46025d) com o tipo = id × 2 + 8 (projectiles.reg) e os passos +0xa8 = tempo de voo; som 500 + tipo,
  salvo o tipo 0x17 (0x40d9b2).
- **Tique** 0x46c1d0 (uma vez por tique de 16/s, 0x40bcd8): ramo padrão anda linear pelos passos que faltam e o quadro é
  `(contador ÷ 2) % fases` — **1 fase a cada 2 tiques**; 0xd (fireexpl) igual e queima o chão (bit 0x2000) nos contadores 4 e 8; 0x17:
  quadro = contador, som 0x20b no 8; 0x1c/0x1e (raios): quadro em vaivém 4,3,2,1,0,1,2,1,0,1,2,3,4; 0x36 (Teleport): contador − 1;
  0x10, 0x14, 0x18, 0x22, 0x2c, 0x2e, 0x30, 0x32, 0x3e, 0x40, 0x42: prendem-se ao alvo (`tipo | 0xffff` em +0x130); 0x38/0x3c (Heal,
  Drain Life): `tipo | 0x20`; 10 (firebolt) e 12 (fireball): rastro das 6 últimas posições (+0x144).
- **Desenho** 0x46cb7b: centro em (tela x, tela y − altitude − z); direção (+0x70 − 8) & 15, espelhada com a bandeira da definição;
  quadro +0x74 + fases × direção; rastro: cada ponto i com o quadro i de smoke0 (tipo 10) / smoke1 (12), depois do projétil.
- **Partículas presas à unidade** (vtable+0x50 0x4676de, chamada pelo tique da unidade 0x46617c): a lista +0x130 `tipo << 16 | contador`
  vem do pacote 0x88 (0x5044ba: efeito com duração começou; o tipo = +0xe da carga = id × 2 + 8) e sai no 0x89 (0x504498); a cada tique
  refaz a lista +0x11c e desconta os contadores. Partícula 0x4c9ba0 = {x, y, z, sprite, quadro}; o desenho da unidade 0x4632a1 põe o
  centro em (x, y − z) a partir do centro da unidade, z > 0 antes do corpo e z ≤ 0 depois; ordem por y decrescente (0x4c7a79).
  - proteções 0x4c95e4: 1 partícula a 32 px acima, quadro contador % 6 — fogo 6 px à esquerda, água 6 à direita, ar 38 px acima,
    terra 26 (tabela de saltos 0x4c967b, bytes 0x4c968f);
  - Poison 0x4c96ae: 1 partícula 32 px acima, contador % 6;
  - Bless 0x4c92e2 / Curse 0x4c9463: 20 partículas num círculo de raio 20 a 32 px acima, girando 18° por tique (contador % 5), quadro
    4 − i/18 (rastro);
  - Heal 0x4c8a31 / Drain Life 0x4c8c01 (16, 8, 32): enquanto o contador ≥ 8 nascem rand % 3 + 3 partículas na elipse 16 × 8 (no chão /
    32 px acima); as do tique anterior com quadro < 7 avançam um quadro e sobem / descem ftol(32 ÷ 7 + 1) = 5 px;
  - Shield 0x4c9144 (11, 28.0, 16.0, contador % 90): os meridianos 0x4c8f9c (círculo de raio 16 de 4 em 4 passos, girado ph × 4°,
    y × 1,75, quadro |4 − |y| × 5/28|) e dois anéis à altura 11 ± h, h = ftol(|ph/45 − 1| × 28), raio ftol(sen(acos(h/28)) × 16),
    quadro 4 − |ph − 45|/9 (círculo de ponto médio 0x4c8dd5).
- **Duas formas do 0x86** (0x40d9b2): tipo par (id × 2 + 8) só marca o lançador (+0xa8 animação de lançar, +0xac = tipo, alvo) e o
  som 500 + tipo toca no quadro do lançamento (0x467da8, vtable+0x60 da unidade); tipo ímpar (id × 2 + 9) com sprite cria o efeito na
  célula com os passos do pacote +0xf e toca 500 + tipo (salvo 0x17). O 0x8b é a variante por célula e o 0x8c o tipo 0x1e.
- **Áreas** (Wall of Fire, Poison Cloud, Wall of Earth): o servidor (0x5045a5) manda o 0x87 (origem, tamanho, máscara de células,
  liga/desliga, tipo); o cliente (0x41c18c) põe o bit (tipo ÷ 2) − 4 = id da magia na máscara por célula view+0xa08 — o id 3 também
  queima o chão (0x2000, contador +0x49b8) e os ids 14/15 (Darkness/Light) só mudam o mapa de luz (0x50/0), sem sprite. O desenho
  0x40af69 (vista, x da célula + 16 relativo à câmera, y do chão, máscara, passe), só nas células de todo visíveis (névoa 0xc000):
  bit 3 Wall of Fire sprite 15 quadro |relógio/2 + sx·sy| % 5 + 3, passe 1; bit 0x20000 Wall of Earth sprite 43, passe 1; bit 0x40
  Poison Cloud sprite 21 quadro |relógio/2 + sx·sy| % fases, passe 0. O relógio é o contador de tiques da vista +0xa88 (0x40bcd8).
- **Fireball** no servidor (0x5045a5, id 2): em vez do 0x87 manda um 0x86 do tipo 13 (fireexpl) com 0x16 = 22 passos.
- **Áreas progressivas** (0x51806c, a cada 3 tiques; cada célula um 0x86 por 0x504524): Blizzard = 1 célula sorteada (±2) por pulso,
  32 pulsos, tipo 23 (0x17) com 0x10 passos — o meteoro: enquanto o contador < 8 o quadro 8 descendo de y − 28 + 4·contador, depois os
  quadros contador − 8 e o som 0x20b no 8; Acid Stream = as células do passo, tipo 27 com 0x12 passos.
- **Efeito criado no quadro de lançar** (0x46707e, depois do 0x86 par / 0x8a): parte da mão da unidade (+0x108 da definição por direção)
  e os passos +0xa8 são: 10/0x12/0x28 (Fire Arrow, Ice Missile, Stone Missile) distância/200, 0xc (Fireball) distância/0x180, 0x1c/0x1e
  (Lightning, Prismatic Spray) 0xd = 13, 0x36 (Teleport) 0x15 = 21 (e uma cópia no destino, 0x46c154), 0x38/0x3c 1, o resto 0.
- **Raios** (Lightning 0x1c, Prismatic Spray 0x1e): o efeito fica parado no ponto de lançar; quadro em vaivém pelo contador 1..13 =
  4,3,2,1,0,1,2,1,0,1,2,3,4; no fim de cada tique vtable+0x50 = 0x46d46a refaz os pontos +0x11c até o centro da unidade-alvo
  (+0x64, +0x68 − +0x6c − +0x10) por 0x4c8863: 0x4c819d deitado no comprimento (_hypot) — pontos de controle com desvio D ∈ [−3, 3] ×
  0,03·comprimento (rand % 7 com o sinal alternando, aceito se |·| > 2 e o passo rand % 50 × 0,01 > 0,15, até t ≥ 0,7), os pontos médios
  e as parábolas de 3 em 3 pontos (0x4c8069, amostra a cada 6 px), refeito se algum ponto passa de 0,15·comprimento — girado em torno do
  1.º ponto; cada ponto um sprite 28 (quadro) / 30 (quadro + cor × 5, cor = ordem do alvo % 7) centrado nele (0x46cb7b). O 0x8c (do
  ponto) cria o 0x1e com 13 passos e toca 530. A luz dos raios (0x46d0ef: quadro × 10 nas células dos pontos) não está implementada.
- **Ordem do desenho do quadro** (0x406f43): chão (+ áreas do passe 1 + o tile queimado com dirt.bmp) → sombras
  (DAT_005f17e8, vtable+0x2c) → todos os efeitos do cliente (CMap +0x27b = view+0x9ec, vtable+0x28) → áreas do passe 0 (Poison Cloud)
  → unidades e objetos (vtable+0x28, com as partículas presas), célula a célula: as unidades da célula, o vapor da água em brasa, o
  objeto (+ camada B) e a chama do objeto em brasa → sobreposições (vtable+0x30). Os efeitos ficam **sob** as unidades.
- **Sons** (data/reg/sfx.json): o de lançar é 500 + id × 2 + 8 (0x467da8); 514 (Wall of Fire), 522 (Poison Cloud) e 527 (Acid
  Stream) não existem — mudos; 513 "magic/explosion" na explosão da Fireball (0x86 ímpar); 523 "magic/blizzard" no 8º tique de cada
  meteoro (0x46c1d0, 0x20b); 90 "magic/firewall" é o som ambiente da área (0x41b311: laço com o
  volume da célula de fogo mais perto e o pan médio, varrendo 3 × 3 vistas) — já igual no nosso (`mission/ambient.ts`, as células das
  Walls of Fire pela `MissionScene.updateAmbience`).
- **Luz** — o mapa de sombra por célula do cliente (não existe no nosso: a noite é um sprite de multiplicar sobre a vista,
  `mission/daynight.ts`): 0x40403b refaz a cada quadro a luz por vértice view+0xa8 (0xff = sem luz) com as luzes das unidades
  (vtable+0x40), dos efeitos do cliente (0x46d0ef: 10/0x12/0x28 raio 0 valor 0x10; 0xc raio 1; 0xd raio e valor pelo quadro; 0x1c/0x1e
  quadro × 10 nas células dos pontos) e do chão queimado (+0xa94, valor pelo estado ÷ 2) por 0x40631e (círculo pela tabela 0x6218c0, só
  com a opção DAT_005f17f0); 0x404a2a faz a sombra por célula view+0xb0 (maior = mais escuro): o ambiente DAT_006226c4 >> 2 (0xe..0x20
  pela hora), Light (bit 0x8000) → 0, Darkness (0x4000) → 0xc, Wall of Fire (bit 8) pisca 0/0xc, e as células com luz ficam com
  min(ambiente, Σ(cantos − 0x20) >> 4). Transcrito (sem desenho) em `mission/lightmap.ts` com `lightmap_test.ts`:
  - as luzes das estruturas (0x462386; só elas — a vtable+0x40 das unidades e dos outros objetos é vazia): LightRadius / LightPulse do
    structures.reg (todas com raio 1: Tower 1 e 2 pulso 8, Well 2 sem pulso, Well 3 pulso 4, Campfire pulso 6), valor 0x20 ± pulso/2 em triângulo pelo
    tique, nos vértices x1 − 1 + R … x2 + R;
  - o círculo de 0x40631e: i² + j² < r·(r + 1) (tabela 0x6218c0 = i² + j², montada na partida, 0x470000+);
  - o chão (0x405cf4, só com alguma luz e a opção): a luz do vértice = min(L do relevo, luz) — L menor = mais claro;
  - os sprites (unidades, objetos, sombras; a unidade sob o cursor com 0 — 0x4632a1, view+0x994; a selecionada não): a paleta do nível k de 16 (0x42339e caso 2) =
    cor × 2·(16 − k)/16 — de dia (k = 3) × 1,625, de noite (k = 8) × 1, aceso (k = 0) × 2;
  - Light/Darkness também gravam o L do relevo nos 4 cantos: 0 / 0x50 (0x404910, chamado por 0x41d3b9).
  Na vista desde 04–05/12 (L2 partes 1–3, abaixo): a sombra por célula nos sprites, as luzes por vértice a cada quadro e o chão com
  min(L, luz); Light/Darkness gravam e refazem o L (0x41c18c, 0x404910).

### Chão queimado (exe; `mission/scorch.ts`)

- Bit 0x2000 do tile da célula no mapa do cliente = célula queimada. O desenho do chão (g_400000 ~2618) copia o tile das células
  queimadas fora da água (classe (id & 0x1fff) >> 6 de 8 a 11) e põe por cima os bytes não nulos (0x452bbd) da variante (x + 5·y) & 3
  de `graphics/terrain/dirt.bmp` (32 × 128; índices 200 e 254 = (15,13,11) e (26,26,26), a mesma cor nas 52 paletas de tiles); não
  depende de opção.
- Objetos (~4017): na célula queimada, o objeto com DeadObject (def +0x44 ≠ −1; objects.reg) é desenhado como o DeadObject, quadro 0
  do arquivo dele (def +0xc), sem animar; o centro sai do objeto original (+0x20 − +0x18/2, +0x24 − +0x1c/2) sobre o tamanho do
  sprite queimado. 58 objetos têm DeadObject (`world.json` ganhou `dead`).
- Brasas +0xa94 (célula → estado): 0x40c0b0 soma 1 por tique do cliente (antes de andar os efeitos) e tira no 0x16 = 22. Luz pelo
  estado ÷ 2 (`emberLight`). Na água, com estado < 0x12, o vapor: sprite 8 ("steam", 9 quadros 64 × 96) no quadro estado >> 1,
  centrado no centro da célula − altura (0x406f43 ~3978), só com a opção de luz DAT_005f17f0 (1 no .data do exe; o diálogo de opções
  0x440000 ~1752 a grava, controle 0x20, e a zera se a animação DAT_005f17ec, controle 0x21, está desligada).
- Quem queima: a explosão da Fireball (efeito 0xd, 0x46c1d0) nas 3 × 3 células em volta da dela — no contador 4 põe em brasa (estado 0)
  as ainda não queimadas que têm objeto com DeadObject ou são água; no contador 8 queima as que não são água ou têm qualquer objeto;
  a Wall of Fire (0x41c18c com param_5 = 3, quando o bit da área entra na célula) põe em brasa a célula não queimada com objeto
  queimável e queima a célula (mesmo água: o chão da água não muda).
- Objeto em brasa (0x406f43 ~4195, logo depois do objeto e da camada B, sem opção): a chama da Wall of Fire (sprite 15, 11 quadros)
  no quadro estado / 2, centrada no centro da célula − altura — a árvore pega fogo e o quadro anda 0..10 até a brasa sair no 22.

## Correções feitas (nosso)

| grupo | antes | depois | evidência |
|---|---|---|---|
| partículas presas à unidade (proteções, Poison, Bless, Curse, Heal, Drain Life, Shield) | só o Shield, 70 puffs aleatórios numa elipse 14 × 28 [est] lidos de `u.buffs` (vazio desde a porta dos efeitos: a aura não aparecia mais, s27 = 0 sprites); as outras 0 | `mission/unitfx.ts`: as funções do exe acima, 1 passo por tique, dentro do contêiner da unidade (atrás/na frente do corpo); m10_mage: o Shield do herói = 104–152 partículas por tique, o Bless + 20 | 0x4676de e folhas |
| cadência dos quadros | projétil e efeito de uma vez: 1 fase por tique (62,5 ms) | 1 fase a cada 2 tiques pelo tique da simulação (Teleport 1 por tique) | 0x46c1d0 |
| rastro da Fire Arrow / Fireball | nenhum | 6 pontos de smoke0/smoke1, quadro i, sobre o projétil | 0x46c1d0 +0x144, 0x46cb7b |
| aparência do Stone Curse / Invisibility | `unitLook` lia só `u.buffs` (vazio desde a porta dos efeitos): o alvo não ficava cinza nem transparente | lê também a lista +0x20 do registro da unidade (id em +0xc, sem o bit 0x80 de +0x3d); m10_mage: o filtro cinza na unidade 13 nos tiques 36–42 | lista de efeitos do exe |
| camadas | todos os efeitos e áreas por cima das unidades (`fx`) | `groundLayer` com o chão (Wall of Fire, Wall of Earth), `layer` (efeitos do cliente e Poison Cloud) entre as sombras e as unidades | 0x406f43 |
| áreas | sprite pela tabela de projéteis, âncora 0,75 nos grandes, 1 a cada 2 células, quadro (relógio de 62,5 ms + desvio) % fases, som ao criar | Wall of Fire 15 / Poison Cloud 21 / Wall of Earth 43 em toda célula, centro da célula − altura, quadro |tique/2 + sx·sy| (% 5 + 3 no 15); sem som ao criar | 0x41c18c, 0x40af69 |
| Blizzard | nada desenhado | meteoro do tipo 23 por pulso: quadro 8 caindo 4 px por tique por 8 tiques, depois quadros 0–8, som 523 no 8º | 0x51806c, 0x46c1d0, 0x46cb7b |
| explosões da Fireball / Acid Stream | (contador ÷ 2) % fases por fases × 2 tiques | 0x16 = 22 passos (Fireball) / 0x12 = 18 (Acid); som 513 na da Fireball | 0x5045a5, 0x51806c |
| Teleport / projéteis | quadro do Teleport pela regra padrão; o projétil começava no contador 0 | Teleport: contador − 1, 1 fase por tique; o projétil começa no contador 1 (incrementa antes do quadro) | 0x46c1d0 |
| raios do Lightning / Prismatic Spray | um sprite 28 / 30 voando como projétil pelo tempo de voo do sim (Lightning 9 tiques, quadro pela regra padrão) | `mission/rayfx.ts`: o raio de pontos refeito a cada tique do ponto de lançar ao alvo por 13 tiques, quadros 4,3,2,1,0,1,2,1,0,1,2,3,4 (+ cor × 5 no Prismatic); m10_mage: 31–36 pontos por tique | 0x46707e, 0x46c1d0, 0x46d46a, 0x4c8863, 0x4c819d, 0x4c8069, 0x46cb7b |
| sons de lançar | Wall of Fire 90, Blizzard 523 e outros pela tabela antiga; mais um som ao criar a área | 508 + id × 2 (500 + tipo; 514/522/527 mudos) | 0x467da8, 0x40d9b2 |
| camada B dos objetos e estruturas (fora das magias; pedida pelo coordenador) | `worldanim.add` escondia a camada B (filha do sprite) e `setChunk` nunca a mostrava: 509 sprites B, 0 visíveis | a B segue o sprite; m10_mage: 326 B visíveis na abertura, 35 979 px mudam no quadro 0 da Fireball (bordas das árvores suavizadas). O exe desenha a B depois do sprite com a opção DAT_00622768 (1 por padrão, 0x44131d; tecla 0x4f troca, 0x400000 ~5760) pela média 50 % (vtable+0x34 = 0x424980 → 0x454656: (fundo >> 1) + (cor >> 1)), igual ao alfa 0,5 nosso; objetos g_400000 ~4160, estruturas 0x461649/0x461890. A sombra da B (vtable+0x3c com DAT_006226d0 = metade de DAT_006226cc, que mudam com a hora: 0x470000 ~4094–4151) não está no nosso: o SHADOW_ALPHA medido nas capturas já soma as duas | g_400000 ~4120–4190, 0x424980, 0x454656 |
| camada do vapor | o vapor 8 em `Effects.layer` (sob unidades e objetos) | no contêiner ordenado, zIndex (y + 1)·32 − 7: depois das unidades da célula (centro y + 16) e antes do objeto dela (−6), como o laço por célula do exe | 0x406f43 ~3974–3995 |
| objeto em brasa | sem chama (cad78b9 só trocava pelo DeadObject) | sprite 15 no quadro estado / 2 na frente do objeto (`Scorch.flames`, `Effects.objLayer` = o contêiner ordenado, zIndex do objeto + 1); m10_mage: explosão em (13,38) → chamas em (12,38) e (14,38), quadro 0 | 0x406f43 ~4195 |
| chão queimado | nada: a Fireball e a Wall of Fire não deixavam marca | `mission/scorch.ts` (bit 0x2000 e brasas +0xa94); o tile com `dirt.png` (faixas 1–4 do atlas da malha; sprite por cima no terreno plano), o objeto vira o DeadObject, o vapor 8 na água; explosão em (3,2) num mapa de teste: 4 brasas no contador 4, 7 células queimadas no 8; brasa sai no tique 22, vapor até o 17 | 0x46c1d0 (0xd), 0x41c18c, 0x40c0b0, 0x406f43, 0x452bbd, g_400000 ~2618/~4017 |

## Veredito por magia

Pendente da captura do original (a trava `scratch/refcap.lock` de 03/12 13:12 ainda está lá; o lado nosso está capturado em
`refs/spellvis/ours`).

| id | magia | veredito |
|---|---|---|
| 1 | Fire Arrow | não capturada (original pendente) |
| 2 | Fireball | não capturada (original pendente); nosso: no ponto desenha o projétil 12 e a explosão 13 por 22 tiques (d7dbe4b da F2) |
| 3 | Wall of Fire | não capturada (original pendente) |
| 4 | Protection from Fire | não capturada (original pendente) |
| 5 | Ice Missile | não capturada (original pendente) |
| 6 | Poison Cloud | não capturada (original pendente) |
| 7 | Blizzard | não capturada (original pendente); nosso corrigido (meteoros pela regra do exe) |
| 8 | Protection from Water | não capturada (original pendente) |
| 9 | Acid Stream | não capturada (original pendente); nosso: um efeito 27 por célula do passo (d7dbe4b da F2) |
| 10 | Lightning | capturada (05/12, l3_orig_night): o raio 28 nos tiques 11–23 dos dois lados, as mesmas fases, partida a 0,5 px |
| 11 | Prismatic Spray | capturada (05/12): o raio 30 no original nos tiques 11–23, o nosso nos 4–16 (aberto, abaixo) |
| 12 | Invisibility | não capturada (original pendente) |
| 13 | Protection from Air | não capturada (original pendente) |
| 14 | Darkness | não capturada (original pendente); exe: sem sprite, só a sombra 0xc nas células (mapa de luz, não implementado no nosso) |
| 15 | Light | não capturada (original pendente); exe: sem sprite, só a sombra 0 nas células (mapa de luz, não implementado no nosso) |
| 16 | Stone Missile | não capturada (original pendente) |
| 17 | Wall of Earth | não capturada (original pendente) |
| 18 | Stone Curse | não capturada (original pendente) |
| 19 | Protection from Earth | não capturada (original pendente) |
| 20 | Bless | não capturada (original pendente) |
| 21 | Haste | não capturada (original pendente); exe: o tipo 0x32 vai para +0x130 mas 0x4676de não desenha nada para ele |
| 22 | Animate Dead | não capturada (original pendente) |
| 23 | Teleport | não capturada (original pendente) |
| 24 | Heal | não capturada (original pendente) |
| 25 | Summon | não capturada (original pendente) |
| 26 | Drain Life | não capturada (original pendente); nosso: a ordem no alvo a 6,5 células não saiu na cena |
| 27 | Shield | lançamento não capturado; a aura da abertura (u62, posta na carga do save) na cena do 10: igual (l3_orig_night × l5_ours_night) |
| 28 | Curse | não capturada (original pendente) |
| 29 | Slow | não capturada (original pendente); exe: o tipo 0x42 vai para +0x130 mas 0x4676de não desenha nada para ele |

## Fechamento da F3.3 (inventário, 04/12)

Tudo o que está abaixo foi transcrito do cliente do exe e conferido no nosso pelo despejo (`ours_spells.mjs`) e pelos testes
(`lightmap_test`, `scorch_test`); **nenhuma magia tem veredito por pixel**: a captura do original (`orig_spells.py`, a2_diff) segue
bloqueada pela trava `scratch/refcap.lock` de 03/12 13:12. Quando a trava sair: `orig_spells.py --spells 1`, depois todas,
`spell_visual_compare.py --md` e os vereditos da tabela acima.

Lacunas que valem para várias magias:

- **L1 — ponto de partida dos efeitos do lançamento** (0x46707e): o exe cria o efeito na mão da unidade — x = +0x5c + (ShootOffset[i]
  − def+0x34)·8, y = +0x60 + (ShootOffset[i + 1] − def+0x38)·8, i = (direção − 8) & 0xe (ShootOffset do units.reg, 16 valores = 8
  direções × (x, y); sem ShootOffset ou no Teleport, o centro do sprite: +0x5c − def+0x34 + (def+0x8c − def+0x84)/2), z = +0x14 da
  unidade, e anda sozinho pelos passos (distância/200, /0x180, 13…) até o chão do alvo (+0x5c/+0x60 do alvo). O nosso desenha o projétil
  na posição do sim com a altura fixa FLY_H = 20 px [est], e o raio parte do ponto do sim + FLY_H. Afeta 1, 2, 5, 16 (projéteis), 10, 11
  (raios). Escala e campos conferidos (só leitura, 04/12):
  - +0x5c/+0x60 da unidade = o centro dela em 1/256 de célula (0x46025d: +0x5c = +0x2c − 0x80 + tamanho × 0x80; a tela +0x54 =
    (+0x2c >> 3) − câmera × 32, ou seja 8 unidades por px). O efeito usa a mesma escala (+8 = +0x2c). Logo (ShootOffset − Center)·8 é um
    deslocamento em **px** a partir do ponto do centro da unidade na tela.
  - def+0x34 = CenterX, +0x38 = CenterY, +0x30 = Height, +0x84/+0x88 = SelectionX1/Y1, +0x8c/+0x90 = SelectionX2/Y2, +0x108 =
    ShootOffset (carga do units.reg em 0x470000 ~7042–7225; ShootOffset vazio herda do pai). Os 16 valores = 8 pares (x, y); par
    k = ((+0x70 − 8) & 15) >> 1, a mesma ordem das direções do sprite (+0x70 − 8) & 15 reduzida a 8.
  - **O def do herói (05/12, lido):** o def é DAT_00622978[unidade+0x24] (o mapa por ID do units.reg: 0x47eee0(ID, def) na carga). O
    cliente põe em +0x24 o tipo do servidor (0x4699d2, pacote +0xe); o herói (tipo 0x20..0x3f) vira 1 com as bandeiras do tipo − 0x21
    (bit 1 → +0x1b8 |= 4, bit 2 → |= 2 = mago) em 0x46a0cd, e 0x46a215 troca pelo nome da pasta do sprite (+0x1c8: o nome da arma da
    tabela DAT_00621430 pelo tipo da arma +0x188 − 1, "_" com escudo +0x18c, o mago desarmado "mage", a classe +0x8c = 6 "unarmed"/
    "mage_st"): unarmed 1, unarmed_ 2, swordsman 3, swordsman_ 4, swordsman2h 5, axeman 7, axeman_ 8, axeman2h 9, clubman 10, clubman_ 11,
    pikeman 12, pikeman_ 13, archer/bowman 14, xbowman 15, mage_st 0x18, mage 0x17. Ou seja: o ShootOffset/CenterX/Y do herói é o do
    humano comum da mesma pasta (hero_mage → 23 Unarmed Mage, que tem ShootOffset; hero_mage_st → 24) — a chave hero_* do nosso
    units.json mapeia direto pelo sufixo. A sprite vem de heroes\<nome> (ou heroes_l\ pelo +0x1a4), só o def é o do humano.
  - Exemplo (units.json, CenterX 64, CenterY 78): Unarmed Mage, px por par k = 0..7: (−7, −3) (−19, −12) (−20, −25) (−12, −35)
    (4, −36) (16, −28) (17, −16) (9, −5); Human Archer: (−3, 12) (−28, 2) (−36, −20) (−24, −39) (1, −48) (21, −38) (32, −18) (23, 3).
    O FLY_H = 20 nosso cai no meio da faixa do mago (3 a 36 px acima do centro), mas não acompanha a direção nem o x.
  - Sem ShootOffset (ou no Teleport 0x36): x = +0x5c − CenterX + (SelectionX2 − SelectionX1)/2, y idem com +0x60/CenterY/SelectionY —
    o exe mistura px com 1/256 de célula aqui, então dá o centro da unidade com menos de 1 px de erro.
  - Destino: +0x8e (alvo) ≠ 0 → +0x5c/+0x60/+0x10 da unidade-alvo (o centro dela no chão); senão o ponto +0x90/+0x94/+0x98. O efeito
    anda em linha reta da mão ao destino pelos passos (+0xa8) e é desenhado em (tela x, tela y − altitude +0x6c − z): a altura da mão
    desce até o chão do alvo ao longo do voo.
  - Para portar: `Effects` precisa do tipo e da direção (+0x70) de quem lançou no tique de lançar (o sim já dá `p.from`), dos
    ShootOffset/Center do units.json e de uma interpolação própria (não a posição do sim) por dist/200 (10/0x12/0x28) ou dist/0x180 (0xc)
    passos; os raios partem do mesmo ponto.
  - **Portado (05/12, `mission/launch.ts`, `launch_test`):** `Effects` cria o voo do cliente nos projéteis 10/0xc/0x12/0x28 de magia
    (o def pelo `defKind`: o herói vai ao humano da pasta; a partida por `launchPoint` com a direção `Unit.dir` de quem lança no tique
    em que o projétil nasce; os passos por `launchSteps` da distância do centro de quem lança; um `flightStep` por tique desde o
    nascimento, com o destino refeito do centro da unidade-alvo). O efeito vive pelos passos dele e não pelo projétil do sim: o último
    passo (já no alvo) ainda se desenha depois do impacto, e com 0 restantes sai. Altura: o chão do ponto (z 0 → +0x10 do alvo não
    entra [est]; a altura da mão já está no ShootOffset). Os raios 0x1c/0x1e partem de `launchPoint` na altura do chão do ponto.
    Medido (cena p7, noite, `log.json` do original: sx, sy − alt): Fire Arrow 7 quadros, erro por passo 0,4–0,9 px (antes 18–24 px e 6
    quadros); Fireball 3 quadros, 0,0–0,8 px (antes 17–21 px e 2 quadros). Os raios (10, 11): capturados em 05/12 (abaixo).
    O que sobra fora do L1: o nosso projétil nasce 2 tiques depois (t16 194 × 192) e os lançamentos seguintes se afastam (218 × 213,
    226 × 220): o ciclo de lançar do sim nesta cena, não o desenho.
  - **O atraso era da cena, não do sim (05/12):** o episódio sintético m10_spellvis_s7 (`tools/re/oracle/synth_spellvis.py`: o
    m10_mage com a semente 7, as magias que faltam no livro, as habilidades 100 e o roteiro da cena) dá o tickcmp reancorado 100 % nos
    260 tiques, e a corrida livre do sim a partir do tique 0 dele lança como o exe (tarefa 13 no 161, 12 no 162, ação 13 e mana −3 no 163,
    o transporte no 171, o efeito no ponto no 178, a cobra morta no 179; os projéteis seguintes nos 192/210/230/252, os mesmos). O
    nosso da captura partia da criação do herói e da abertura da missão 10, não do estado do original. Agora
    `tools/refcap/spellvis/orig_state.mts` grava o tique 0 do episódio (importado como no tick_compare) como save de missão e o
    `ours_spells.mjs --state` o carrega. Faltava ao save o relógio: sem `World.t16base`/`clockPhase` o pensamento 1×/s caía 7 tiques
    depois do original (relógio ≡ 7), o sorteio saía outro e a guarda do grupo no Stand ground (0x57309d → 0x57240b) dava ao herói a
    cobra 13 no tique 153 (ataque em vez da magia: projéteis nos 162/182/204). O snapshot grava os dois quando não são os da missão
    nova (`clock`); com eles o herói fica parado como no original e o projétil nasce no tique 171 (t16 192) e some no 178, iguais.
    E o save não voltava inteiro: a importação (`applyState` → `exeSpellObjsFromJson(undefined)`) apagava do mapa das cargas os efeitos
    +0x20 dos itens (o cajado), e o `restoreWorld` parava em `exeItemsFromJson` ("carga ausente") — a MissionScene avisa no console e
    segue com o mundo pela metade (as listas do exe na ordem de criação: o sorteio do olhar em volta caía em outras unidades e a cobra
    virava para outro lado). A importação mantém as cargas dos itens e o orig_state.mts confere a volta num mundo recém-montado. Com
    isso o sorteio e o ângulo da cobra batem com o oráculo tique a tique até o lançamento, e as capturas de 1, 10, 11, 12 e 18 (noite)
    têm os mesmos tiques do original: Fire Arrow 11–56, a sobra do Lightning 39–63, Invisibility u32 12–46, Stone Curse u44 25–64.
  - **Os raios capturados (05/12; `orig_spells.py --spells 10,11,12,18 --minutes 1385` → refs/spellvis/l3_orig_night, o nosso com
    `--state`; `spell_visual_compare.py` agora conta os `rays` do nosso):** Lightning — o raio 28 nos tiques 11–23 nos dois lados, as
    fases 4 3 2 1 0 1 2 1 0 1 2 3 4 iguais, a partida a 0,5 px (máx. 1). Prismatic Spray — o original desenha o raio 30 nos tiques 11–23
    (as mesmas fases), o nosso nos 4–16. No oráculo (synth_spellvis.py --spell 11) o transporte 0x5d1120 já nasce no tique 163 (o do
        nosso projétil: tickcmp reancorado 100 %), e o Lightning no 171; o cliente do original mostra os dois raios no 171. Lido (sem porta):
    no cliente (0x40d9b2) o pacote 0x8a (Prismatic Spray: os alvos na CWordArray +0xb0, +0xac = 0x1e) e o 0x86 pelo ramo da animação só
    põem na unidade que lança +0xa8 = def+0x68 (tiques da animação de lançar), +0x8c = 8 e o tipo +0xac; o efeito nasce quando a
    animação acaba, em 0x46707e (o L1: a partida da mão) — 8 tiques depois do pacote. O nosso cria o raio no nascimento do projétil do
    sim (163/164). Porta: atrasar o efeito do ramo da animação até o fim de def+0x68 contado do pacote (o início do lançamento), e não
    do projétil — no Fire Arrow/Lightning os dois caem no mesmo tique (a carga do servidor também é de 8).
  - **O atraso do Prismatic Spray portado (05/12):** relido — o efeito não nasce no fim da animação (def+0x68 = a soma dos
    AttackAnimTime, 12 no "Human Mage"), e sim no estado 8 da unidade do cliente (0x46617c) quando o contador +0x9c chega ao
    ShootDelay do def (def+0x11c; vtable+0x5c → 0x46707e [est: a vaga]); 8 no "Human Mage" (24), o def do herói com cajado (0x46a215).
    O nosso: o raio do 0x8a nasce no tique em que o projétil apareceu + ShootDelay de quem lança, e a partida da mão é tomada nesse tique;
    o tique do projétil é o de quando ele apareceu, não o de quando o atlas terminou de carregar (era o 164 × 163 do sim: o pr_30 ainda
    carregando). Captura nova (l4_ours_night, 10 e 11): Prismatic 30 nos tiques 11–23, fases iguais, partida a 0,5 px (máx. 1); o
    Lightning segue 11–23. Sobra nos dois: o Shield u62 do original (o herói da cena ainda no Shield da abertura) não aparece no nosso.
  - **A túnica do herói (05/12):** verde no original, azul no nosso. 0x4632a1 escolhe a paleta pelo Palette do def (units.reg, def+0x98,
    lido em 0x479b1e): 0 = [DAT_00622960][+0xc do jogador], as 16 paletas de graphics/units/humans/human.pal (B, G, R, 0 por cor: 0x42339e
    lê o byte +2 como vermelho), 1 = a do def, 2+ = pelo nível +0x28. Todos os humanos e heróis têm Palette 0; a embutida dos sprites é a
    paleta 0 (túnica azul), e o herói do jogador 1 (cor 1 no .alm da m10) sai com a 1 (verde) — o +0xc do jogador = a cor do .alm [est].
    Portado: `human_pal.json` (tools/pipeline/anim_world.py `--only humanpal`) e a folha `<tipo>#c<cor>` na vista (a morte emprestada
    também). Pixels verdes/azuis no corpo do herói (caixa 50 × 70, com as barras): original de dia 273/96, nosso 96/267 → 274/96.
  - **O Shield da carga (05/12):** o servidor manda o 0x88 de cada efeito ativo (lista +0x20 da unidade, id +0xc ≠ 0) na primeira vez
    que manda a unidade a um jogador (Server_Event 0x502019: unidade+0x18 & jogador+0x30 = 0; 0x50d947 marca o bit) — no save carregado,
    todas as unidades. Na captura do original (l3_orig_night, m10_mage recarregado pelo F3) o herói e a unidade 24608 têm u62 com o
    contador 0xffff − 160 no tique 160 depois da carga: posto na carga. Portado: no início da cena os efeitos com id ≠ 0 entram na lista
    +0x130 (contador 0xffff). Captura nova (l5_ours_night): u62 nos tiques 0–64 nos dois, a aura igual; SSIM do quadro 0,788 → 0,803.
    Unidades vistas só depois: o contador conta da carga e não do 1.º avistamento [est].
  - **O azul da noite (05/12):** não falta azul. O "bem menos azul" era o quadro k0 das nossas capturas: o arnês põe a hora
    (`view.timeShift`) e a vista só a desenha depois do 1.º tique — do k1 em diante a razão B/R da vista é 1,59 (original 1,63),
    pixel a pixel (k30, m10, 23:05): N − O = +3,9 / +3,6 / +4,9 (R, G, B), e de dia +4,4 / +3,0 / +4,8 — a mesma sobra de dia e de
    noite. Parte dela é a tela de 16 bits do original (565: R e B em passos de 8,23, G de 4,05 — os valores 0, 8, 16, 24, 33, 41…
    da captura; o truncamento tira ~2,5 de R/B e ~1,5 de G em média), não portada.
  - **O brilho dos efeitos e a cor da hora por nível (05/12):** os .16a (todos os efeitos do cliente, Palette 1 no projectiles.reg)
    ganham a paleta própria em modo 4 (0x47cb3b → 0x42339e(0x10, 4, 0): cor × (n + 1)/16, sem a cor da hora e sem nível) e o blit
    0x45889b soma o fundo × (15 − n)/16 (a tabela DAT_0061f5b8, bloco 1 + n); todo desenho passa a paleta 0 a 0x427ef0 (a lista de
    efeitos 0x406f43 → +0x28(0, 0, 0) → 0x46cb7b → +0x18; Wall of Fire / Wall of Earth / Poison Cloud em 0x40af69; vapor e brasas no
    passe dos objetos; as partículas presas à unidade em 0x4632a1). O nosso desenhava × 1,55 (o ganho medido) mais a cor da hora: a
    Wall of Fire saía branca. Agora × 1 sem a cor (as partículas da unidade também sem o nível dela: o nível foi do contêiner para o
    sprite). A cor da hora saiu do filtro do mundo: soma-se nos contêineres dos objetos/unidades e do chão (filtro só quando ≠ 0), o
    terreno em malha a põe inteira antes do brilho, as sombras ficam sem ela (a tabela k sobre a tela) e o sprite de nível k ≠ ambiente
    ganha o que falta, tint·(kAmb − k)/16 (Light: a árvore acesa (93,5; 108,9; 102,8) → (93,5; 117,4; 137,1), original (92,2;
    117,6; 137,3)). Números (região / brilho N − O), p6 → p9: noite base 2,67 → 2,59; 1 19,9/−1,1 → 20,3/−0,6; 2 21,0/+0,2 →
    19,4/0,0; 3 25,6/+12,8 → 16,8/+2,0; 14 14,2/+10,4 → 12,2/+8,0; 15 22,6/−14,8 → 21,1/−13,8. Dia base 2,93 → 2,87; 1 21,7/+2,7 →
    19,4/+0,2; 2 19,7/+3,9 → 16,8/+0,9; 3 24,5/+13,6 → 16,6/+2,8; 14 12,8/+9,5 → 12,3/+9,0; 15 14,5/−4,2 → 14,0/−4,8. O que sobra na
    Darkness não é a cor: no original o escuro cai no k2–k4 (o efeito u36 no alvo 24597 já no k2), no nosso só no k16 — o momento da
    magia, a conferir; a Light de noite, idem (a área). **Resolvido (05/12, F3.2 parte 2):** era a cena — o original aplica 14/15
    por Spell_Apply direto (fora da tabela de magias do cliente 0x5f8120) e o nosso lançava por ordem; com o `spellApply` direto e o
    `--state` o u36 bate tique a tique (k2, some no k17, volta no k18) e a região da Darkness cai para 5,9 de noite / 5,1 de dia.
- **L2 — mapa de luz, passo 3** (`mission/lightmap.ts` pronto, sem desenho): trocar a noite de multiplicar da vista (`daynight.ts`)
  pela sombra por célula (+0xb0) nos sprites, o chão redesenhado com min(L, luz) e as luzes (estruturas, efeitos, brasas, Wall of Fire),
  respeitando DAT_005f17f0 (ligada por padrão: 1 no .data; o diálogo de opções a zera com a animação DAT_005f17ec desligada). Afeta a
  luz dos projéteis de fogo/gelo/pedra (1, 2, 5, 16), da explosão (2), dos raios (10, 11), o piscar da Wall of Fire (3), as brasas, e é
  **todo** o visual de 14 Darkness e 15 Light (o exe não tem sprite para elas).
  **Plano do passo 3 (04/12):** (1) **feita** — `MapView.updateShade`: a sombra por célula (`cellShade`) com o ambiente
  DAT_006226c4 = o `b` de `lightParamsAt` (14 de dia → k = 3, 32 de noite → k = 8; refeita a cada 20 minutos do jogo, como o terreno)
  e as áreas Light (k = 0) / Darkness (k = 0xc); o filtro do mundo passou a ×2 (a paleta k = 0) e cada sprite com nível leva o tint
  (16 − k)/16: unidades (pela célula; a selecionada k = 0 [errado: no exe é a sob o cursor, corrigido em 05/12] — o herói selecionado da m10 ficava tão claro quanto na
  captura do original), objetos e estruturas do worldanim (a célula do objeto; a estrutura pelo meio da linha de baixo da pegada
  [est]) e os sacos; o que não tem nível conhecido (efeitos, pontes e objetos rasos, terreno plano sem a malha) fica no ganho medido
  1,55 [est]. Saiu a camada de multiplicar da noite e a reescala do terreno para o plano de dia (`Relief.shade` = (96 − L)/32 com o L
  da hora: de noite o plano dá ×1). (2) as luzes no `VertexLight` a cada quadro: estruturas (LightRadius/LightPulse do structures.reg
  no world.json pelo tools/pipeline/anim_world.py, o tique da vista +0xa88), efeitos do cliente (0x46d0ef: projéteis 10/0x12/0x28/0xc,
  a explosão 0xd pelo quadro, os raios 0x1c/0x1e), brasas (+0xa94 do `scorch`) e o piscar da Wall of Fire, com a opção DAT_005f17f0;
  (3) o chão redesenhado com min(L, luz) por vértice (0x405cf4) na malha e o L 0/0x50 de Light/Darkness no relevo (0x404910).
  **Parte 2 feita (05/12):** `MapView.updateShade` refaz o `VertexLight` a cada quadro na ordem de 0x40403b, só com as opções
  "Dynamic lighting" (DAT_005f17f0, controle 0x20 do diálogo) e "Object animations" (DAT_005f17ec, 0x21; o diálogo zera a primeira
  com a segunda desligada): estruturas com LightRadius > 0 e vida > 0 (o `pulse` do structures.reg entrou no world.json; a vida do
  cliente +0x104 = a do servidor [est]: a fogueira tem vida 0 no sim e fica apagada), com o tique da vista +0xa88 = o tique do mundo
  [est] (0x40bcd8 soma 1 por tique de 16/s); os efeitos do cliente (`Effects.addLights`: projéteis pelo tipo, efeitos de uma vez pelo
  quadro, raios pelas células dos pontos) e as brasas (`emberLight` do estado); o piscar da Wall of Fire nas células da área. As
  células da vista (−4..+4 em x, −4..+8 em y) com algum canto aceso levam `cellShadeAt`; o resto fica na base.
  **Parte 3 feita (05/12):** a malha do terreno (`TerrainMesh.setLights`) refaz a cada quadro os blocos 16×16 com vértice aceso com
  o brilho (96 − min(L, luz))/32 (0x405cf4; os blocos que apagam voltam ao L); a malha passou a valer também no mapa plano (só WebGL).
  O L do relevo com as áreas: a célula que ganha Light/Darkness grava 0 / 0x50 nos 4 cantos e a que perde refaz os 2×2 cantos pela hora
  atual (0x41c18c → 0x4a5dd2(x, y, 2, 2): o canto vizinho de outra célula ainda com área também volta, como no exe); a troca da hora
  (0x41d3b9) refaz tudo e regrava as áreas (0x404910: Light antes de Darkness, pela ordem das células [est], o exe vai pela ordem do
  CMap +0xa08). `Relief.computeLightRegion`/`L`/`setL`; relief_test (2×2 = o recálculo inteiro, também na borda), lightmap_test
  (vértices escritos).
  **A cor da hora (05/12, achada nas capturas da noite):** 0x474d98 também grava DAT_006226c0..c2 (R, G, B) — 0 de dia, (0, 12, 48)
  de noite, rampas de 2 h no crepúsculo (vermelho até 24) — e 0x42339e (o 4.º argumento 1, terreno e sprites) soma isso a cada cor da
  paleta antes do nível: (cor + tint)·nível. Sem isso a noite nossa era marrom e a do original é azul. Na vista: `LightParams.tint`
  (relief.ts); o terreno soma o tint antes do brilho no shader (exato) e o filtro do mundo soma tint·2(16 − k)/16 com o k do ambiente
  a tudo (exato no ambiente; um pouco menos azul nas células acesas e na unidade selecionada, k = 0 [est]).
  **A hora (05/12):** minutos = (relógio de 16/s do servidor >> 4) + 0x168 (0x41d3b9 a luz, 0x41b311 o som; os dois únicos 0x168), o
  relógio vindo no pacote 100 (0x40d9b2 → app+0x408, enviado por 0x504bfa / 0x504ccc); o startTime do .alm não entra (m31_join: t16 = 1
  no tique 0 com startTime 720). `gameMinutes(World.absClock16())` em daynight.ts; o `--minutes` das capturas vira `view.timeShift`.
  **Capturas da luz (tools/refcap/spellvis `--minutes`):** a hora entra no original pelas mesmas chamadas de 0x41d3b9 com a opção
  "Day/Night changes" desligada na corrida (e a mensagem 0x404 da janela); a vista guarda o chão desenhado, então a hora nova só
  aparecia no que fosse redesenhado (a área nova, o fogo) — o arnês rola 20 células para longe, desenha e volta. `Rig.set_camera`
  espera um quadro quando a rolagem não anda (antes parava 1–3 células antes).
  **Diferença de pixels original × nosso (05/12)**, m10_mage (scene.json), 65 tiques depois do lançamento, `--minutes 725` (dia) e
  `1385` (23:05): média de |O − N| (0..255) na vista e na região que a magia muda no original (|quadro − base| > 24, dilatada 8 px),
  com o brilho N − O nela (< 0 = o nosso mais escuro). Antes = f758dfa (parte 1); p2 = 19530f8; p3 = 138af73; cor = a cor da hora.

  | noite | antes: vista / região / brilho | p2 | p3 | p3 + cor |
  |---|---|---|---|---|
  | base | 7,76 | 7,74 | 7,72 | **4,40** |
  | 1 Fire Arrow | 7,76 / 39,4 / −32,3 | 7,79 / 39,4 / −32,3 | 7,80 / 39,6 / −31,5 | 4,42 / **27,0** / −14,8 |
  | 2 Fireball | 9,02 / 51,2 / −43,1 | 9,00 / 50,9 / −42,0 | 8,67 / 46,8 / −34,9 | 5,40 / **35,6** / −14,5 |
  | 3 Wall of Fire | 10,57 / 70,8 / −57,6 | 10,52 / 69,9 / −55,8 | 9,79 / 59,4 / −42,5 | 6,38 / **47,3** / −22,6 |
  | 14 Darkness | 6,86 / 17,8 / −2,3 | 6,82 / 17,8 / −2,3 | 6,72 / 16,4 / −10,2 | 4,40 / **15,2** / +2,7 |
  | 15 Light | 15,83 / 97,4 / −96,2 | 15,84 / 97,4 / −96,2 | 12,87 / 71,1 / −67,7 | 7,69 / **42,7** / −36,2 |

  | dia | antes | p2 | p3 | p3 + cor |
  |---|---|---|---|---|
  | base | 4,66 | 4,64 | 4,51 | 4,66 |
  | 1 | 4,69 / 27,1 / −15,9 | 4,71 / 27,3 / −15,9 | 4,76 / 27,7 / −15,4 | 4,67 / 27,2 / −15,4 |
  | 2 | 5,28 / 31,5 / −17,4 | 5,25 / 31,1 / −17,3 | 5,11 / 29,4 / −13,0 | 5,30 / 31,5 / −12,8 |
  | 3 | 6,59 / 49,4 / −33,3 | 6,56 / 48,7 / −32,4 | 6,18 / 43,0 / −22,7 | 6,12 / 43,0 / −22,7 |
  | 14 | 5,83 / 25,7 / +18,4 | 5,77 / 25,7 / +18,4 | 4,56 / 13,3 / +2,9 | 4,54 / 13,0 / +2,6 |
  | 15 | 8,02 / 45,6 / −43,9 | 8,10 / 46,0 / −43,9 | 6,11 / 27,5 / −21,7 | 6,04 / 26,9 / −22,2 |

  **Depois (05/12, p4 = cursor/sombras):** noite base 4,09; 1 4,15 / 26,3 / −15,2; 2 5,19 / 34,8 / −14,9; 3 6,02 / 45,0 / −22,6; 14 4,24 /
  15,1 / +2,8; 15 7,31 / 41,1 / −35,7. Dia base 4,47; 1 4,53 / 26,8 / −14,8; 2 5,08 / 30,1 / −12,5; 3 5,94 / 42,6 / −22,1; 14 4,42 / 13,1 /
  +2,9; 15 5,77 / 25,7 / −20,6. O que mudou: (a) o nível 0 é da unidade sob o cursor (0x4632a1: view+0x994 == a unidade e app+0x3f4 = 0,
  sem item na mão), não da selecionada; (b) as sombras pelo sol: inclinação tan(0x4a4429(DAT_006226d8)) — o ângulo / 1,5, com ±0,05 perto
  de 0 — por px acima do pé (blits 0x45506f/0x456021 com tan·65536 por linha; objetos 0x406f43 ~0x408d38, unidades 0x464487, estruturas
  0x461890 pela linha ShadowY), escurecendo pela tabela k = DAT_006226cc (cor·(16 − k)/16; 4 de dia, 8 de noite, 6 no crepúsculo; a
  camada B com DAT_006226d0 = k/2, desde 05/12 também na vista: `shadowB`). Ao meio-dia a sombra some sob a árvore e às 23:05 inclina para a direita, como nas
  capturas. (c) Wall of Fire com 1 coluna e Light mais curta: é a cena, não o desenho — o nosso herói para em (20,5; 42,5) e o do
  original em (21,5; 42,5) (andando até `hero_to` e parando no tique 150), e a borda da névoa fica 31 px à esquerda: a coluna 27 da
  parede (células 26–27 × 40–44, iguais) e a borda da área de Light ficam sob a névoa. Falta igualar a parada do herói na cena.
  **A cena igual (05/12, p5):** o nosso tique 0 caía no 34 (as falas da abertura fechadas em tempo real, o mundo andando) e o original
  parte do estado m10_mage no t16 21 (o herói em (11, 41), ainda no Shield da abertura); o "stop" do original é a ordem 0x18 = tarefa
  0xc = o nosso "hold" (0x570b8b), igual. Agora o ours_spells para o relógio na carga, fecha as falas sem passar tempo e anda até
  `t16_start` = 21: o herói para em (21,5; 42,5) e lança no t16 181, como no original. A Wall of Fire aparece com as 2 colunas e a
  borda da névoa e da Light batem. Números (vista / região / brilho): noite base 2,69; 1 2,68 / 19,7 / −1,3; 2 3,28 / 21,5 / +0,4;
  3 3,79 / 25,2 / +12,9; 14 3,39 / 14,3 / +10,4; 15 4,44 / 22,6 / −14,7. Dia base 2,99; 1 2,99 / 21,7 / +2,7; 2 3,34 / 20,0 / +4,0;
  3 3,78 / 23,2 / +13,7; 14 3,51 / 12,9 / +9,6; 15 3,73 / 14,5 / −4,1. O que sobra visível: a Wall of Fire nossa mais clara e branca
  que a do original (firewall/sprites.16a: o blit de opacidade 0x45889b com a paleta do conjunto, a conferir), a Darkness mais clara
  (+10) e a Light ainda mais escura (−15 de noite).
  A parte 2 mexe pouco no número (só os sprites das células acesas; o chão aceso é a parte 3). O que sobra: o nosso ainda mais escuro
  na luz (a área de Light do original acende mais células; o fogo e a explosão iluminam um raio maior), a Wall of Fire do original com 2
  colunas de chama (a nossa com 1), o herói selecionado (k = 0) estourado no nosso e normal no original, e a partida do projétil (L1).
- **L3 — aparências** (portadas em 05/12, abaixo): Stone Curse e Invisibility pela lista +0x20 do despejo e o desenho de 0x4632a1.
  **Lido (05/12, sem porta ainda; 0x4632a1 ~0x463f00–0x464450):**
  - Stone Curse (efeito 0x2c na lista da unidade, 0x460d4b) com +0x184 < 3: a paleta vira cinza — do conjunto do jogador
    (DAT_00622960, sem paleta própria) a de índice 0x10; com paleta própria, 0x42339e modo 5 com 16 níveis: cinza = (r + g + b)·2·(16 − k)
    /16/3, teto 255 (a média simples, não a luminância; o mesmo ganho por nível do modo 2). E o quadro fica o parado da direção
    ((+0x70 − 8) & 15, espelhado acima de 8 com def+0x128), não o da animação. O nosso: `ColorMatrixFilter.desaturate()` sobre o quadro
    animado.
  - Invisibility (efeito 0x20): o corpo e a camada B saem pelo vtable+0x34 (0x424980 → 0x454656 / 0x455617 espelhado), o blit de 50 %:
    dst = (pal[src] >> 1 & máscara) + (dst >> 1 & máscara). Só se o jogador local (view+0x9cc) tem o bit 8 da diplomacia com o dono da
    unidade (0x41e860: +0x38[jogador] & 8); senão a unidade não se desenha. O nosso: alfa × 0,5 para todos (o meio-termo certo para os
    aliados; os outros deviam sumir).
  - **Portado (05/12, `Effects.lookOf`/`invisSeen`/`stoneBias`, `MapView.updateSprite`):** a tabela +0x38 do cliente é a que o servidor
    manda (0x504e87, mensagem 0xb9): para o dono j, o byte dip[local][j] com o bit 8 somado quando dip[j][local] tem 0x10 (j divide a
    visão; o próprio jogador tem 0x12) — a invisível de quem não tem o bit não se desenha (corpo, camada B, sombra e barra); a vista, a
    50 %. Stone Curse: o quadro parado da direção (`still(dir)`, o mesmo do caso 5 de 0x4632a1) na unidade viva; o cinza é a média
    simples (`desaturate()` = saturate(−1), 1/3 por canal) e, como o modo 5 é montado sem a cor da hora (4.º argumento 0; o modo 2 das
    unidades a soma), o filtro do cinza desconta o deslocamento que o filtro do mundo soma. Medido (cena p8 com o estado do original,
    noite, a cobra 24597): mesmo quadro parado nos dois lados (antes: o da animação); a cor da pedra (67, 68, 69) × nossa (71, 71, 75)
    (antes (66, 78, 113), azulada); a mesma cobra antes da magia já vem +3 a +4 mais clara no nosso. A Invisibility vista (o herói, do
    jogador local) a 50 % nos dois; a invisível escondida não aparece nesta cena (alvo = o próprio herói).

Por magia (o que ainda não está fiel ao exe; "—" = nada pendente além da captura do original):

| id | magia | lacuna |
|---|---|---|
| 1 | Fire Arrow | L2 (luz raio 0, 0x10). Rastro, quadros e voo dist/200 = 7 tiques iguais; partida e passos (L1) a < 1 px |
| 2 | Fireball | L2 (luz do projétil raio 1 e da explosão pelo quadro; luz das brasas). Explosão 22 passos, som 513, chão queimado, chama e vapor iguais |
| 3 | Wall of Fire | L2 (piscar 0/0xc por célula). Sprite 15 por célula, som ambiente 90, chão queimado iguais |
| 4 | Protection from Fire | — |
| 5 | Ice Missile | L2 (luz raio 0); L1 portado sem captura |
| 6 | Poison Cloud | — |
| 7 | Blizzard | — |
| 8 | Protection from Water | — |
| 9 | Acid Stream | — |
| 10 | Lightning | L2 (quadro × 10 nas células dos pontos). Raio 28: tiques, fases e partida iguais ao original (05/12) |
| 11 | Prismatic Spray | L2 (como o 10). Raio 30: tiques 11–23, fases e partida (0,5 px, máx. 1) iguais ao original (05/12, o atraso do 0x8a portado) |
| 12 | Invisibility | — (L3 portado: 50 % para quem tem o bit 8 da tabela do cliente, oculta para os outros) |
| 13 | Protection from Air | — |
| 14 | Darkness | L2 (é todo o visual: sombra 0xc nas células e L = 0x50 no relevo) |
| 15 | Light | L2 (é todo o visual: sombra 0 e L = 0) |
| 16 | Stone Missile | L2 (luz raio 0); L1 portado sem captura |
| 17 | Wall of Earth | — |
| 18 | Stone Curse | — (L3 portado: cinza da média sem a cor da hora, quadro parado da direção) |
| 19 | Protection from Earth | — |
| 20 | Bless | — |
| 21 | Haste | — (o exe não desenha o tipo 0x32; o nosso também não) |
| 22 | Animate Dead | — (tipos 52/53 sem sprite no projectiles.reg: o exe não desenha efeito; o nosso também não) |
| 23 | Teleport | — (21 quadros nos dois pontos) |
| 24 | Heal | — |
| 25 | Summon | — (tipos 58/59 sem sprite, como o 22) |
| 26 | Drain Life | o nosso lado não lançou na cena (alvo a 6,5 células): refazer a cena antes da comparação |
| 27 | Shield | — |
| 28 | Curse | — |
| 29 | Slow | — (o exe não desenha o tipo 0x42; o nosso também não) |

Fora das magias, achado nesta frente e já corrigido: a camada B dos objetos/estruturas (9f8d6e3), a força da sombra pela hora
(DAT_006226cc, a210ddc) e a sombra da camada B (05/12): o contorno B de unidades, objetos e estruturas faz a sua sombra com o nível
DAT_006226d0, que 0x474d98 põe sempre na metade de DAT_006226cc, só com a suavização (DAT_00622768; sem ela a B nem existe) —
`worldanim.shadowB`, filha da sombra do sprite (a mesma inclinação, alfa × 0,5). Medido na corrida base (só os pixels em que p5 e p6
diferem): dia |O − N| 14,2 → 11,4 (31 861 px/quadro), noite 18,7 → 15,0 (4 613 px/quadro); vista inteira dia 2,99 → 2,93, noite
2,69 → 2,67.

Também fora das magias, o HUD da missão (os 2 itens da F4, 05/12; no PLANO, F3): (1) a etiqueta dos itens (`hud.hintBar`: barra de inventário, boneca sob o retrato,
livro) nascia como filha 2 da raiz, sob o painel (filha 3): agora nasce depois do painel e do minimapa, antes da fala. `m10_hover_portrait`
(IRON PLATE CUIRASS / DEFENSE +12 / ABSORPTION +2 sobre a boneca): a moldura em x 912–1022, y 304–369 nos dois, erro médio na caixa
1,06 (a captura antiga do nosso não tinha a caixa). (2) A ficha da unidade (0x46aa1d): com nome (+0xec), as linhas +0xec/+0xf8; sem
nome, a 2.ª linha = unitname[tipo] (0x474733) e, nos humanos (+0x1b8 & 0x11; 0x46a0cd: 0x18 nos tipos < 0x1a, 9 nos modelos de herói
0x20..0x3f, que passam a tipo 1), a 1.ª = main.txt 83 "Enemy" se o dono é hostil ao jogador local (bit 1, 0x41e830; tipo < 0x40) ou
84 "Mercenary" se não (`MissionScene.unitTitle`). Missão 20: "Enemy / Archer", "Enemy / Axeman", "Mercenary / Peasant", "Igles",
"Old Ogre", " / Wolf"; `mission_selected_enemy` (BONE SNAKE na 2.ª linha) segue igual (erro 2,7 na ficha). [est] "com nome" = o nome
da criação diferente de unitname[tipo] (o +0xec do mercenário contratado: o npcnames da taverna); o nível de informação local_7c.

F3.2 parte 3 (o giro), 05/12: o pacote 'm' (0x6d) de 0x50ff2d (a unidade parada na posição fina com o rumo desejado
mudado; gancho `clientTurn` → evento "turn") e o do passo 'k' (0x6b, `clientStep` → "step") passam por cima do estado do cliente
(o 0x412xxx só registra "Overriding ... by Turn/Move") com +0xa8 = os tiques; no giro +0x8c = 5, +0xc4 = +0x70 << 4, e 0x46617c caso
5 soma a cada tique (alvo × 16 − +0xc4, em −127..128) / +0xa8 a +0xc4 e desenha o parado de +0xc4 >> 4 (0x4632a1 caso 5). Golpe e
magia só começam com +0xa8 = 0, então o giro e o passo os seguram. No nosso: o parado da direção integrada sobre o "andar" do servidor
(ação 1 no lugar) — o k61 do s01 era um quadro de andar e agora é o parado virado (o anim_match ainda o dá como diferente: a barra de
mana do original passa da caixa e cobre o cajado: orig_spells.py põe a mana em 2000 e o máximo volta ao recalculado, o nosso fica
em 2000/2000 — diferença da cena; à vista os dois quadros são iguais). [est] o +0x70
do cliente no começo do giro = a direção do servidor no pacote. Falta da parte 3: o quadro do andar (caso 1: +0x74 = +0x9c >> 4 com
+0x9c da distância andada).

F3.2 parte 3 (o andar), 05/12: a unidade do cliente inteira num emulador (`mission/clientunit.ts`, sem Pixi): os pacotes 'k'/'m'
(`clientStep`/`clientTurn` → eventos "step"/"turn"), o golpe 0x71 (com a direção fn_0x5514ce(walk.dir) de 0x504ab8, 3) ou o
0x72 (7) pelo gancho `clientStrike` de unitStrikeExtra, e a magia (8) pelo evento "cast"; 0x46617c anda 1 vez por tique do mundo
(`view.clientAdvance`, antes de cada evento e no update). Caso 1 (0x4663ca–0x46640e): dx/dy = o que falta / +0xa8 (truncado),
+0x9c = ftol(+0x9c + √(dx² + dy²)) (0x582b64 é o sqrt), +0x74 = +0x9c / 16, e 0x4632a1 desenha def+0x3c[+0x74 % def+0x50]
depois das MoveBeginPhases (`animTiming.moveTable`: cada MoveAnimFrame repetido MoveAnimTime vezes). Ócio: +0xa8 = 0 → +0x9c++ e
def+0x6c[+0x9c % def+0x80] (`idleTable`); sem IdlePhases, o parado de +0x70. Cena: `scene_walk.json` (scratch; a de sempre com
cast_at 30 e sem stop_at: o herói anda para leste em y 41,5 do k0 ao k64; orig_spells.py agora não passa do stop_at quando ele
vem depois do cast_at). Posições do herói no log iguais a ±0,06 célula (k0 12,953 × 12,969; k64 17,344 × 17,402).
anim_match ganhou `--follow hero` (a janela anda com a unidade), a borda preta (a janela passa da tela: o herói começa em x 30 px)
e `--frames` (só os quadros pedidos, com busca do deslocamento de 1 em 1 px: a de 2 em 2 errava o deslocamento ímpar (40, 45) e
com a folha toda e as partículas do efeito 62 em volta dava quadros de ataque, margem < 50 em quase todo tique). Com
`--frames 0-15,66-95 --follow hero`: base 65/65 iguais (81 82 83×2 84×2 85 78×2 ... com os ×1 da distância por tique nos mesmos
tiques), margens 55–371; o quadro do nosso (o `hero.frame` novo do log, `UnitView.drawn`) é o mesmo nos 65. s01 (o mesmo andar)
65/65. A cena do lançamento (l2_orig3_day/s01 × l2_p11_day/s01, `--frames 0-15,96-143`): 64/65, o k61 de antes.
`ours_spells.mjs` parte agora do estado do original por padrão (refs/spellvis/state_m10_spellvis_s7.json quando existe;
`--no-state` volta à criação do herói).

F3.2 parte 4 (morrer, ossos, ócio), 05/12: o despejo da unidade do cliente nos dois lados — orig_spells.py lê a CMap vista+0x9D0
(+0x24 tipo, +8/+0xc, +0x8c, +0x78, +0xa8, +0x9c, +0x74, +0x70, +0x184) e ours_spells.mjs o `view.client` — e a comparação
campo a campo por tique (scratch animcmp.py: pares pelo tipo e a célula no k0). A atualização da unidade (0x6c/0x6e/0x6f/0x70 no
laço do cliente) põe +0x184 pelo HP +0x104 (< −600 5, < −40 4, < −20 3, < −10 2, < 1 1); ao entrar em 1 vindo de 0: +0xa8 = 2 ×
DyingPhases do tipo def+0x94, +0x8c = 6, +0x9c = 0; 0x46617c caso 6 +0x74 = +0x9c++; 0x4632a1 caso 6 a fase +0x74 / 2 do morrer,
caso 0 com +0x184 = 1 a última fase, com 2..4 e ossos a fase +0x184 − 2 dos ossos, 5 nada. O corpo que cai direto em 2+ (o
Fireball: 30 → −21) não anima. No nosso: `ClientUnit.hp` pelo HP visto (vivo `hp`, caído `corpseHp`) antes do tique, e o desenho
pela unidade do cliente também nas mortas. A +0x70 inicial é fn_0x5514ce(rumo) ((rumo + 8) >> 4): com `Unit.dir` (rumo >> 4)
1607 de 2015 direções iguais no s01, agora todas. Resultado (die_orig_day × die_p2_day, s01 Fire Arrow e s02 Fireball, 30 unidades
× 65 tiques): +0x78, +0x74, +0x70, +0x9c e +0xa8 iguais em 1950/1950 nas duas — o morrer da cobra (k19–k28), o corpo, o ócio dos
4 morcegos (+0x9c 160.. contínuo desde a carga) e o andar/golpe do herói. Pelos pixels (anim_match --sheet 75 --at 27.5 42.5
--frames 0-8,74-113): s01 65/65 (parado 2 ×19, morrer 79–82 × 2, 83 ×31, ossos 103 ×7 no k58 com o HP −25); s02 53/65 — os k19–30
são a explosão do Fireball por cima (no original mais a noroeste e ~4 tiques mais longa: F3.3), os ossos 103 nos dois. Fora
(não visto no original): o ramo "+0x184 = 1 com o anterior 1" (+0xa8 = 4, +0x9c = 2 × DyingPhases − 4) — o HP do corpo 0 → −9 no
k40 do s01 não o dispara no original; [est] o HP do corpo chega por outro pacote. O s03 (Wall of Fire) não serve: no original as
unidades já viraram antes do k0 (o a2_lab ainda sorteia o olhar em volta), então o mundo dele diverge do nosso desde o começo.
[est] sem ossos o exe desenha o parado da unidade com +0x184 ≥ 2; o nosso fica na última fase do morrer.

F3.2 parte 5 (a mordida 0x71 por tique), 05/12: a cena de sempre com 200 tiques (scratch scene_melee.json, s01): as cobras chegam
ao herói e mordem. A 1.ª rodada do original divergiu antes do k0 (unidades já viradas; nenhuma mordida); a 2.ª (melee_orig2_day) ×
o nosso (melee_p2_day): 30 unidades × 201 tiques, +0x78/+0x74/+0x70/+0x9c/+0xa8/+0x184 iguais em 6030/6030 — 33 tiques de mordida
(st 3; a 1.ª, no k109, cortada no 6.º tique pela morte da cobra: +0x8c = 6 passa por cima, como no original),
24 de morrer, 191 de andar, 63 de giro, a magia do cajado do herói (8) 120, e o ócio de morcegos e dragão. O HP do herói fica em
42 nos dois.

Overlay de cliques da missão (debugHitAt na MissionScene), 05/12: `#debug=hit` agora cobre a missão (cenário hit_mission_hud,
missão 10; o lado original é tools/refcap/hit_regions/mission_hud.json, a árvore de janelas lida da memória no m10_start).
compare.py ganhou o modo de tela inteira (FULL: papéis action + container, sem root/right_panel). Antes 90.54 %, depois 99.86 %:
a janela da vista vai até x 864 (o original: map_view [0,0,864,768], por baixo dos 16 px da esquerda do painel; o nosso parava
no 848); as janelas inertes do painel de x 864 (cristal 0x5cee10 0..158, barra 0x5cee88 158..238, retrato 238..480, rodapé
0x5cef88 480..768) param o clique como no original; o "olho" [992,238,1024,274] (textos 12/13, TAB) é uma área sem ícone [est];
o disquete (diskette.png, 32×32 em (990,444), erro médio 2.44 contra o original) agora é desenhado — era o "panel_next_hero
faltando" da linha de base. Sobra (1070 px): o original chama de prev/next hero (textos 52/53) os retângulos que coincidem com a
mochila e o disquete; o balão do disquete medido no original é "Main Menu" (14), então os nomes da tabela 0x4ae232 não batem
com o uso — deixado como está.

A tela parada da missão (05/12): com fala aberta, menu (e as subjanelas), Pause ou o resultado, o original desenha a tela inteira
escurecida: cada canal 565 × 13 >> 4 (o painel de m10_menu, m10_paused, mission10_start, m10_defeat, mission_game_options = o de
mission_hud_full assim em 99,2 % dos pixels; o retângulo branco do minimapa vira (206,207,206) = (25,51,25) em 565). A função do exe
não foi achada [est]. O nosso: `Hud.setPauseDim` (preto a 0,23 por baixo da fala/resultado e dos menus da cena — o melhor fator linear
contra o 565 truncado é 0,77: |d| médio no painel 2,30, com 13/16 exato 3,28); o menu da missão e as subjanelas não escurecem de novo
(gamemenu.ts `subDim`). As capturas das ferramentas param o mundo por `MissionScene.toolFrozen` (sem a tela escurecida); antes usavam a
pausa do jogador. SSIM antes → depois: m10_menu 0,908 → 0,936, mission10_start 0,926 → 0,950, m10_paused 0,924 → 0,949, m10_defeat
0,842 → 0,866, mission_game_options 0,933 → 0,956, m10_menu_save 0,948 → 0,951; o painel |d| 12,3 → 3,9.

Cenas fixas da missão para o visualcmp (05/12): tools/refcap/spellvis/scene_fight.json (a cena das magias — m10_mage, semente 7,
câmera [12,30] — com o Fire Arrow e 200 tiques, a corrida da F3.2 parte 5) ganhou `shots`: telas inteiras 1024×768 em tiques fixos
nos dois lados (orig_spells.py / ours_spells.mjs, mesmos argumentos `--spells 1 --no-base --scene .../scene_fight.json`), gravadas em
refs/original|ours/mfix_*.png e listadas no scenarios.json com `orig_by`/`ours_by` (capture.mjs pula os `ours_by`). O mouse na mesma
posição de tela nos dois lados (célula − câmera) × 32, 16 px acima do pé; `select` = botão direito no terreno e clique na unidade (no
original — com o mouse parado um quadro em cima e o servidor andando 1 tique (`step`) — o clique esquerdo ainda não seleciona:
"No units selected" nos dois cliques; por isso a cena ficou sem as telas de seleção [aberto: o clique de seleção no relógio virtual]). A cena das telas não dá os 2000 de mana ao
herói (`mana: false`: no original a barra de mana saía 20× mais longa, mana > máxima) e o nosso herói leva o nome da criação.
Medido (vista 848×768, câmera e tique iguais): SSIM da vista 0,904–0,906 em todos os tiques (k0..k200, |d| > 24 em 2,9 % dos pixels)
— era 0,56–0,62 nos cenários de câmera e momento livres. O que sobra na vista: a luz do chão (o original tem uma faixa mais escura
em x < 90 e sombras do relevo em blocos; o nosso mostra anéis de relevo que o original não tem) e a borda da névoa.

O minimapa e o painel em 16 bits (05/12): o minimapa do exe (0x4ab96c) tira a cor de cada célula de graphics/interface/MiniMapData.bmp
(52 × 14: coluna = tile >> 4, linha = tile & 15 de cima para baixo — a outra ordem erra o croma 0,138 × 0,095) × (0x60 − média das 4
luzes) >> 5 por canal 565; o nosso usava a média dos pixels do tile (`Hud.minimapColor`). A névoa no minimapa (0x4ac414): o OU dos bits
0xc000 das 4 células — nenhuma vista: o cristal; alguma vista agora (0x4000, posto pela visão 0x460b76 em blocos 2×2 e limpo a cada
volta por 0x40c129): a cor cheia; só exploradas (0x8000): (a >> 1) + (b >> 1) com o cristal (aqui alfa 0,5). O retângulo da câmera
(0x4569a3) vai de (câmera − 8) × k a + células × k − 1: 54 × 48 px como no original (o nosso tinha 49 de altura). Minimapa de
mission_hud_full: SSIM 0,939 → 0,975, |d| 4,0 → 2,5. Os pontos: o herói sai verde (84e752) numas capturas e azul noutras no original
[aberto]. E o painel: o original mostra tudo em RGB565 (o roxo do cristal 16,4,24 e não 19..23,5,24..30); o pipeline do HUD
(tools/pipeline/mission.py export_hud) passa os bitmaps por menu.q565 como o menu e as janelas já faziam (menos o MiniMapData, que é
tabela): |d| do painel mission_hud_full 2,59 → 0,73, mission_cursor_terrain 2,41 → 0,54, m10_menu 3,90 → 2,33.
Nas telas mfix o painel do herói difere pela importação, não pelo HUD: `heroFromState` (sim/test/import_state.ts) dá ao mago o
equipamento fixo da criação (cajado 33037 e armaduras) — o herói do m10_mage do original carrega outro cajado (ponta laranja, DMG 8–16,
ABSORB 5, peso 2,2; o nosso DMG 0–0, ABSORB 0, ATTACK 4, peso 2,1). O estado do oráculo não traz os itens do herói [aberto: gravá-los no
synth_spellvis para a importação].
As telas mfix ficaram 4: mfix_k000_friend (mouse no herói), mfix_k000_hud, mfix_k120_fight, mfix_k200_hurt. A do cursor de ataque
(mouse na cobra no k60) saiu: no original o mouse no centro da célula da cobra ainda dá a mão (nenhuma unidade sob o cursor no
relógio virtual) e numa das corridas o original divergiu (o efeito 50 na lista das unidades, a cobra noutro lugar) — o nosso mostra
a espada e a cobra no painel (a MissionScene mostra a unidade sob o cursor no painel, "como no original" [conferir: no original fixo
o painel ficou com o herói]). Aberto: o mouse/clique do arnês no relógio virtual (seleção e hover).

A Fireball (s02, die_orig_day × o nosso): a explosão 0xd está no mesmo lugar (centro dos pixels claros no k20: 463,7/372,3 ×
465,2/372,1) e dura o mesmo (k15..k36, 22 tiques); o +0x74 lido no original é contador >> 1 com o contador 0 no k15 (o nosso desenha
(contador + 1) >> 1 — trocar piorou os pixels, |d| da região 7,74 → 8,13: o quadro desenhado é o do contador seguinte). O que era de
fato diferente: no último tique o nosso voltava ao quadro 0 (contador 22 % 11) — agora fica no último quando os passos ≤ 2 × quadros
(k36 |d| 9,5 → 6,0). O "mais a noroeste e ~4 tiques mais longa" da rodada passada não se confirma na captura do mesmo estado.

Os pontos das unidades no minimapa (05/12): 0x4ac414 percorre a lista de unidades do cliente (CMap +0x9d0) e chama a vtable +0x34
(0x465f3f na unidade 0x5cd5d0). Desenha só com +0x184 < 2 (viva ou caindo), sem a flag 0x80 de +0x1b8, com o efeito 0x20 ausente ou
visto (0x41e860), e com as 4 células (x..x+1, y..y+1) com 0xc000 (vistas agora); quadrado de 1 << escala (2 × 2 no m10). A cor é
[DAT_00622960][+0xc do jogador] → tabela 8 (0x41e650: +8 + 8 × 0x200) → +0x148: a cor 164 da human.pal do jogador sem ganho
(0x479b1e monta 16 tabelas por 0x42339e caso 2: c × 2 × (16 − t) / 16; a 8 é a própria cor). m10: herói cor 1 (132,231,82) — a
MM_OWN de antes era essa por acaso —, as cobras cor 3 (231,113,82), não o vermelho. Medido nas mfix: herói e cobras na mesma cor e no
mesmo lugar; as cobras do k0 não aparecem mais no nosso (no original as 4 células não estão vistas). Sobra: o original tem 16
unidades do cliente a mais que o servidor (46 × 30 na lista +0x9d0: tipos 23/26/38/55/60/74 — esquilo na (14,40) com cor 8, e os
tipos 26 perto das cobras), que o nosso não tem; e no k120 uma cobra noutra célula (26,39 × 26,41) [aberto].

As "16 unidades só do cliente" (05/12) são as 16 estruturas do mapa: a lista +0x9d0 da vista guarda unidades e estruturas
(CStructure, vtable 0x5cd520, ids 0x6000 + id da estrutura; o +0x24 é o tipo da estrutura: 55 torre, 38 ponte, 60 esfinge, 23 casa
de ogro, 26 casa de Leg, 74 placa). O nosso já as desenha na vista; faltava o minimapa: a +0x34 delas (0x46213e) pinta o retângulo
tw × th do tipo (vtable +0x20/+0x24 = def +0x10/+0x14) << escala, do canto, na cor do dono (a placa da (14,40) é do jogador 8, cor 8).
O teste da névoa (nas duas, unidade e estrutura) é o OU das 4 células & 0xc000 == 0xc000: ALGUMA das 4 vista agora (antes li "as 4").
Os bits do cliente: 0x460b76 marca 0xc000 em 2 × 2 a partir de cada célula vista da janela 41 × 41 de 0x403ca0 (a célula, a da
direita, a de baixo e a diagonal). O nosso Fog.visible é a janela; o minimapa agora usa o 2 × 2. Medido: orig_spells/ours_spells
gravam a névoa no json de cada tiro (`fog`: uma linha por y, bits >> 14; no original da vista +0x80 (+0xc dados), +0x84/+0x88): com
o 2 × 2, as células vistas são as mesmas nos dois (172/172 no k0 e no k120; 19 exploradas a mais no nosso na coluna 6).
mfix k120/k200: a placa e as 2 casas no mesmo lugar e cor; minimapa |d| 0,562 → 0,389 e 0,546 → 0,373. No k0 o original não mostra
casas nem cobras apesar de as células estarem vistas no despejo: o minimapa do original no k0 é anterior à chegada (0x4ac414 só
redesenha com +0xa88 vencido e a vista mudada) [est]; o nosso mostra (|d| 0,757 → 0,954 nesse tiro).

A luz do chão na vista (05/12): a "faixa escura em x < 90" do original é a névoa explorada. O exe põe por vértice da vista um nível
(+0xa0/+0xa4: 0 vista, 8 explorada, 0x10 nunca vista, pelos bits da célula; 0x406f43) e, depois do chão, escurece: a célula toda
em 8 com pixel >> 1 & máscara (0x4582bc, a metade em cada canal 565), toda em 0x10 preta (0x457944/0x457a4d), as mistas pela tabela
de 16 níveis DAT_0061f5b8 interpolada por coluna (0x457da7/0x457f5b). O nosso usava alfa 110 (0,43, sem fonte): agora 128. E o
original desenha tudo numa superfície 565 (cada cópia trunca): a vista do nosso ficava ~3 níveis mais clara no visível e na faixa.
`MapView.root` ganhou um filtro que trunca cada canal ao 565 no fim (c << 3 | c >> 2), e floor(floor(v/8)/2) = floor((v/2)/8) dá o
>> 1 & máscara exato (modelo 27,39 × original 27,31 na faixa do mfix_k120). mfix (vista 848 × 768): SSIM 0,9085 → 0,9116 (k0),
0,9044 → 0,9078 (k120), 0,905 → 0,9075 (k200); |d| 2,61 → 1,90; a faixa x < 64 34,9 → 27,8 (original 27,4). Cenários de câmera livre
(map_view, as capturas antigas do nosso × novas): m10_hud 0,9465 → 0,9506, mission_cursor_terrain 0,9449 → 0,9487, m10m_hud 0,9438 →
0,947, mission_hud_full 0,9486 → 0,9498 (|d| ~1,5 → ~1,15). A borda da névoa fica no mesmo lugar nos dois (perfis por coluna/linha
iguais até 1 px). Os "anéis do relevo" não aparecem na diferença filtrada do mfix (o que sobra são as cobras em outro lugar, os
números de dano e as barras) [aberto: conferir numa cena com relevo forte, m20].

Hover e seleção no relógio virtual (05/12). O hover do cliente (0x4180c6) não é pela célula: o desenho (0x406f43 → 0x404d99) guarda
o retângulo de seleção de cada unidade em vista +0x10c (16 bytes; ids i16 em +0x120, quantas em +0x134) — o SelectionX1/Y1/X2/Y2 da
definição (+0x84..+0x90) no ponto desenhado menos CenterX/CenterY, a altura (+0x6c) e +0x10 — e o hover cruza a caixa 3 × 3 do mouse
(0x604510/14) do ÚLTIMO desenhado para o primeiro. O tiro antigo (16 px acima do pé) ficava 1 px abaixo do herói [288,341,320,383]:
por isso o cursor de amigo/inimigo não saía no arnês (app +0x404 = 1, o mouse da vista estava ligado). Agora os dois arneses miram 38 px
acima do pé (o centro do retângulo) e `MapView.pickAmong` usa o mesmo retângulo (as bordas da barra, Y2 − Y1 da definição) e o maior
na ordem de desenho. O clique: o soltar do botão (0x4175c7) com a vista +0x140 == 0 (nada selecionado) vai direto à seleção do
retângulo 0x417986 — sem Shift tira a seleção e marca a última unidade desenhada sob o clique, de QUALQUER dono (não estrutura,
0x5cd398), no próprio quadro (select_dbg: +0x140 0 → 1 no clique, sem passo do servidor; o "No units selected" de antes era o mouse
fora do retângulo). O cursor com nada selecionado (0x40b2b8): o de seleção (graphics/cursors/select, DAT_00626ccc) sobre unidade e o
normal (default, DAT_00626cb8) no resto. O nosso dava ordem de ataque/andar sem seleção; agora só seleciona, e os comandos (e as
cabeças no lugar deles) seguem a seleção, não o hover; a cobra selecionada mostra a barra verde e o herói não. Cenas novas:
mfix_k120_enemy (mouse sobre a cobra viva mais perto: hover 24598 nos dois, cursor de ataque) e mfix_k120_selected (botão direito,
clique na cobra; `reselect: "hero"` devolve o herói para o k200). Painel: 0,9976 e 0,9968 (SSIM, 176 × 768); o k200_hurt segue com o
herói selecionado. [est] a seleção que morre: o nosso volta à ativa; o original não conferido. A cobra no k200 tem +0x184 = 1 (HP < 1,
caindo): o "enemy" do shot_pos usa só +0x184 == 0.

Números de dano, a ficha do herói e a seleção que morre (05/12).
(1) O "11" do k120 que o original não mostrava: o número do cliente (CArray vista +0x3f54, 0x24 bytes, 0x45c4ea) vive 1000 ms de
timeGetTime REAL (0x45c6cd: agora − nascido < 1001) — o relógio virtual só mexe no tempo do servidor —, então no arnês ele some
pelo tempo que os tiros e as esperas levam (numa corrida o "11" do k114 vai até o k120, na seguinte nem aparece; o "13" do k96 vai
até o k117). Diferença do arnês, não do jogo. O que era do jogo: o lugar, o andar e a fonte. orig_spells grava `nums` por tique
(valor, dx, dy, nascido, lado, selo, a unidade +0x64/+0x68/+0x6c): nasce em (∓16 × tamanho, −48 × tamanho) do ponto da unidade
(+0x64, +0x68 − altura +0x6c; a vtable +0x20 tida como o tamanho [est]), anda (∓1, −2) a cada tique (0x401 → 0x40bcd8 → 0x45c7c5 →
0x45c67b), também no tique em que nasce (dx −17, dy −50 no k114), segue a unidade, soma ao da mesma unidade com o mesmo selo (o
tique, app +0x408; 0x45c801) e é desenhado em font2 (DAT_00620500, não font3). O nosso: `MapView.damageNumber` com isso; o texto do
font2 desce 1 px a mais que 0x45d536 (topo do "11" no y 291 do original). Os "Skill up!"/escudo seguem como antes.
(2) A ficha (0x46aa1d) copia o bloco do servidor (0x4699d2): ataque +0xa6, dano +0xb4/+0xb5, defesa +0xbe, absorção +0xc0. O mago
(+0x1b8 & 2) não tem a linha Attack, e a DMG dele é a da magia da ARMA (o slot 0 +0x188: o castSpell 0x29 do cajado, Spell_Instance
0x5195b1 com o poder do efeito) — sem a linha se não há magia ou o dano é 0. O nosso lia os stats antigos (DMG 0-0, absorção 0,
Attack 4); agora, com o registro do exe, os campos dele (hero_srv nos dois: [16, 5, 0, 0, 4] do load ao k200) e o `weaponSpell` do
mago (Wood Staff, Fire Arrow 20 → 8-16). Abertos: o peso 2.2 × 2.1; a mana 100/99 do original no k200 (99/99 no nosso).
(3) A selecionada que morre: o pacote da unidade, com o +0x184 novo em 2..5 (vida < −10), tira a seleção dela (vtable +0x14(0)) e
refaz a seleção das que sobram (0x4167c2); a caída (+0x184 = 1) continua selecionada. Tiros: mfix_k120_seldown (clique na cobra
caída: selecionada nos dois) e mfix_k140_seldead (a mesma morta: "No units selected" nos dois; o select_dbg do original: +0x140 = 0).
O nosso voltava à ativa; agora tira a seleção (a de outro dono pelo clique sem seleção) ou refaz das próprias que sobram; o alvo do
clique de ataque (só no painel) ainda volta à ativa. [est] o herói fica selecionado (a derrota).

**O golpe e o passo do cliente (scene_melee.json, 05/12).** A cena de golpe: o guerreiro Aldor do m10_start (semente 1, t16 21;
o estado refs/spellvis/state_m10_start_s1.json pelo orig_state.mts) ataca a cobra 24597 (tipo 75, célula 27,42) no tique 0, 260
tiques, sem magia (`--spells none`; o setup do original só dá o livro com magias na cena, o guerreiro não tem livro). O herói chega
no k168 e golpeia em ciclos de 11 tiques com 2..5 de folga: o estado do cliente é o 3 (+0x8c), o do pacote 0x71 — o corpo a corpo do
humano é o MESMO pacote das mordidas; o 0x72 (estado 7) é o à distância e pede um arqueiro, que o m10 não tem [est]. A unidade do
cliente (estado, desenhado, tiques, contador, índice, direção, +0x184) já batia nos 260 tiques do herói e nas 2600 das cobras; o que
não batia era a POSIÇÃO no meio do passo: o original desenha no +8/+0xc do cliente, que o 0x46617c anda o que falta (+0x90/+0x94) /
+0xa8 inteiro a cada tique (23, 23, …, 24, 24 num passo de 11 tiques; 19.. num de 13), e o nosso desenhava na unidade do servidor
(25 por tique) — até 2 px à frente. Agora `ClientUnit.stepPos` (a partida + o vetor − o que falta) e `MapView.drawPos` no sprite, na
sombra, na ordem, nas barras/seleção, no número de dano e na altura do relevo: as 7800 linhas do cliente das unidades que os dois têm
iguais nos 260 tiques, posição incluída (as 16 só do cliente seguem de fora). [est] a partida é o centro da célula do servidor no
pacote 'k' (o +8 do original é contínuo). Tiros mfix_melee_k140 (andando) e mfix_melee_k200 (golpeando).
O peso da ficha: 0x46aa1d escreve o +0x10e do cliente ("%d.%d" com /10 e %10), que 0x4699d2 copia do +0x90 do servidor (a carga; o
pacote com o bit 0x2000 também). Medido na carga viva do original: mago 22/22/22 (+0x8e, +0x90, cliente +0x10e), guerreiro
236/236/236. A ficha agora usa o +0x90 do registro; a diferença que sobra nas cenas fixas é do estado importado (o orig_state.mts dá
+0x90 = 21 no mago e 237 no guerreiro: 2.1 e 23.7 contra 2.2 e 23.6) [est: o estado do episódio do oráculo × a carga do jogo].
O w5cef88 (a ficha, [864,480,1024,768]) nas cenas fixas: só o peso difere (81 px; no k120_enemy/selected, 0 px). O "extra no nosso" da linha de base era o m10_fight_seq,
referência antiga (7211 px no quadro 0, 47..76 no 20/39), não refeita; e o nome no arnês (`hero_name` da cena: o estado não traz o nome).

**As sobras da ficha, o abate da fama e a F7 (05/12).** O cajado da criação: o Hero_InitSkills (0x514f59) dá "Wood Staff
{castSpell=…:20}" (0x5fe448) quando 0x53a5c0 é 1 — o tipo +0xe é 0x22/0x24, a heroína (0x5145d1: 0x21 + mulher, + 2 no mago) — e
"Uncommon Wood Staff {…}" (0x5fe468) ao herói: o mago homem leva o 0x812d (33069; boneca 0801113, o cristal pêssego no retrato, peso
6), a maga o 0x810d (33037; boneca 0801013, a bola branca, peso 5). O nosso dava o 33037 aos dois: a cor da bola no retrato e o peso
do mago (2.1 × 2.2) eram o mesmo erro. Agora `heroStartStaffId`/`startItemOf` (mission/setup.ts), o chargenData e o heroFromState;
o estado do mago refeito dá +0x8e = +0x90 = 22 e a ficha 0 px. O guerreiro segue +0x90 = 237 × 236 vivo: o termo da mochila
((+0x7c+0x20)/2) vem das 2 poções do herói padrão do episódio [est]. O MANA 100/99: a sonda viva dá cliente +0x148/+0x14a = 99/99 no
k200 (servidor 99/99; 96 no k3) e as refs atuais já batem — era uma captura antiga; fechado. O arnês (orig_spells.py) agora grava o
+0x8e/+0x90/+0x9a/+0x9c do herói, o +0x10e e o mana do cliente; o orig_state.mts lê só a 1.ª linha dos tiques (em fluxo: o m40_walk
passava do tamanho de string do node). A cena 0x72 (arqueiro): o m10 não tem arqueiro, os do m20 (tipo 14) são do jogador 5, aliado
(o servidor recusa o ataque); o m40_walk tem arqueiros hostis (24650/24649, jogador 3, ~17 células), mas não há save da 40 em
refs/original/saves — fica para quando houver [est].
O abate do hall da fama (g_400000 ~7160–7180, o pacote da unidade com o +0x184 novo): estágio novo 2, 3 ou 4 (vida < −10) vindo de
< 2 e 0x41e830 (a diplomacia do jogador local com o dono) ≠ 0 → IncrementEnqueuedTaskCounter(hall+0x598), o +8; o caso 5 (< −600
direto) e a queda (1) não contam. O nosso contava no evento `death` do servidor; agora `MapView.onClientStage` (no passo do cliente,
clientAdvance) e a MissionScene conta pela mesma regra (hostil ao jogador do herói).
Os vídeos (0x48f919): "video\%s%02d.smk" das partes 1..99 (pula as ausentes; para se o 0x48fc2e devolve 0); todos têm só a 01 e um
.reg ao lado, que o 0x4c3ff1 lê (Common startx/starty/nFadings/nPanaramings; Fading%d startframe/endframe/startfade/endfade): o
Fading1 é 0→1,0 nos quadros 0–5 e o Fading2 1,0→0 nos 5 últimos (intro 767–772, teleport 161–166, stars 180–185, crown 228–233,
druids 536–541; knights sem fade). O 0x4c4561 liga o fade no quadro do startframe (0x4c4840: passo (endfade − startfade) / quadros,
+0x34 = 1). O nosso (core/video.ts, mp4) toca sem fade; a captura antiga da abertura dizia "sem fade" — os 5 quadros podem ter
escapado dela [est]. Não mexido.
O save (.sav): o Server_StartMap (0x4eb715) carrega game0000.sav pelo 0x4e9b95 ("Bsg&", versão ≥ 0xbad0002, o blob comprimido pelo
0x53a330 num CArchive); a ordem do 0x4ec732: o valor 1..3 (+0xd8), os jogadores (0x52d16b → 0x52d1c5: dinheiro, diplomacia e uma
tabela de 0xa00 bytes no +0x44, que o pacote 0xba manda ao cliente +0x3f70 e que é lida pelo +0x1dc do item — o conhecimento dos itens
[est]), as unidades (0x52d5cb), o mapa (recarregado do .alm do +0x90 e só as células com o byte +0x20000 > 0xf gravadas, 0x550008), a
IA (0x568c9a/0x57468d), 0x52d5b2, 0x53bbd0 e 0x562745. A névoa explorada VOLTA ao carregar (medido depois, parágrafo
seguinte; o "não está no save" que estava aqui era errado); o nosso grava a névoa explorada (`ui.fog` da MissionScene) e a câmera.
Os atalhos (0x484a76 = a tecla da janela do app; 0x48509b = a tecla de sistema; 0x40c8a0 = a da vista da missão). A janela só repassa à
vista 8, 9, Enter, Espaço, PgUp..Home, setas, Ins, Del, dígitos, F4..F9/F11/F12, ` e as letras; o F10 vem pelo 0x48509b; o teclado
numérico 0..9 vira dígito; Keypad+/− mudam a velocidade (+0x41c; com Ctrl, o +0x434); F1 = 0x434, F2/F3 = 0x41a/0x418 (save/load [est]).

| tecla | original | nosso |
|---|---|---|
| F10 | 7.º atalho de magia/item (0x79 − 0x73 = 6, como F4..F12) | igual (`quickUse` 6); antes abria o menu |
| Home | repassada à vista, mas 0x40c8a0 não tem caso 0x24: nada | igual (nada); antes centrava no herói |
| = e − (teclado principal) | não repassadas (0xbb/0xbd fora da lista): nada | igual (nada); antes dava zoom (a roda do mouse ainda dá) |
| H sem Ctrl | só Ctrl+H (barras de vida, 0x41f0e0): nada | igual (nada); antes poção rápida |
| F sem Ctrl | só Ctrl+F (formação, 0x41f040): nada | igual (nada); antes ligava/desligava a névoa |
| E | seleciona as próprias unidades vivas (0x416717: dono local, estágio ≤ 1, sem o bit 0x80) | igual (`selectMercs`) |
| I e ` | inventário (msg 0x40e) | igual |
| E/I na janela de saves | não existe | exportar/importar save (ui/saveui.ts) |

Em 05/12 o usuário pediu os atalhos iguais ao original, menos o exportar/importar da janela de saves (fica).

**A névoa no save e os fades dos vídeos, medidos no original (05/12).** (1) tools/refcap/original/probe_fogsave.py (a2_diff, F3): o
m10_start carrega com 155 células exploradas e 0 vistas (antes do 1.º tique); o herói anda 20 células (11,41 → 31,41) em 400 tiques:
337 exploradas, 182 vistas; Esc → Save Game (game0001.sav, guardado como refs/original/saves/m10_fogsave.sav); recarregado pelo F3:
337 exploradas e 0 vistas, e 182 vistas 8 tiques depois; num PROCESSO NOVO (`--fresh`, pelo menu principal) o m10_fogsave também
abre com 337 exploradas. O .sav guarda a névoa explorada (o caminho exato no 0x4ec732 não foi lido: as células do 0x550008 são a
candidata [est]); o nosso já faz o mesmo (`ui.fog`), nada a mudar. (2) tools/refcap/original/probe_video.py: a Intro pela galeria,
o brilho médio do retângulo 640×360 a cada ~7 ms: o último quadro parado (31,7) cai a 23,9 / 17,3 / 10,9 / 4,4 / 0 em 5 quadros e
só então volta o diálogo (22,1) — o Fading2 (767–772, 1,0 → 0) é real; o fade de entrada (0–5) não se vê na Intro porque o conteúdo já
é preto nesses quadros. Os .reg (doubles 0/1,0): intro 0–5 e 767–772, teleport 0–5 e 161–166, stars 0–5 e 180–185, crown 0–5 e
228–233, druids 0–5 e 536–541, knights e logos_publisher sem fade, logos_nival 159–164 (1,0 → 0; os logos passam pelo mesmo 0x48fc2e).
Agora core/video.ts `VIDEO_FADES`/`videoFade` (filtro brightness por quadro a 15/s); conferido no navegador: 0 / 0,2 / … / 1 nos
quadros 0–5 e 0,8 / 0,6 / 0,4 / 0,2 / 0 a partir de 51,2 s. [est] a curva linear (o medido fica ~0,05 abaixo).
