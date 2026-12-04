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

## Correções feitas (nosso)

| grupo | antes | depois | evidência |
|---|---|---|---|
| partículas presas à unidade (proteções, Poison, Bless, Curse, Heal, Drain Life, Shield) | só o Shield, 70 puffs aleatórios numa elipse 14 × 28 [est] lidos de `u.buffs` (vazio desde a porta dos efeitos: a aura não aparecia mais, s27 = 0 sprites); as outras 0 | `mission/unitfx.ts`: as funções do exe acima, 1 passo por tique, dentro do contêiner da unidade (atrás/na frente do corpo); m10_mage: o Shield do herói = 104–152 partículas por tique, o Bless + 20 | 0x4676de e folhas |
| cadência dos quadros | projétil e efeito de uma vez: 1 fase por tique (62,5 ms) | 1 fase a cada 2 tiques pelo tique da simulação (Teleport 1 por tique) | 0x46c1d0 |
| rastro da Fire Arrow / Fireball | nenhum | 6 pontos de smoke0/smoke1, quadro i, sobre o projétil | 0x46c1d0 +0x144, 0x46cb7b |

## Veredito por magia

Pendente da captura do original (a trava `scratch/refcap.lock` de 03/12 13:12 ainda está lá; o lado nosso está capturado em
`refs/spellvis/ours`).

| id | magia | veredito |
|---|---|---|
| 1 | Fire Arrow | não capturada (original pendente) |
| 2 | Fireball | não capturada (original pendente); nosso: lançada no ponto não desenha nada (sem projétil nem explosão) |
| 3 | Wall of Fire | não capturada (original pendente) |
| 4 | Protection from Fire | não capturada (original pendente) |
| 5 | Ice Missile | não capturada (original pendente) |
| 6 | Poison Cloud | não capturada (original pendente) |
| 7 | Blizzard | não capturada (original pendente); nosso: nada desenhado |
| 8 | Protection from Water | não capturada (original pendente) |
| 9 | Acid Stream | não capturada (original pendente) |
| 10 | Lightning | não capturada (original pendente) |
| 11 | Prismatic Spray | não capturada (original pendente) |
| 12 | Invisibility | não capturada (original pendente) |
| 13 | Protection from Air | não capturada (original pendente) |
| 14 | Darkness | não capturada (original pendente) |
| 15 | Light | não capturada (original pendente) |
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
| 27 | Shield | não capturada (original pendente) |
| 28 | Curse | não capturada (original pendente) |
| 29 | Slow | não capturada (original pendente); exe: o tipo 0x42 vai para +0x130 mas 0x4676de não desenha nada para ele |
