# Herói criado pelo exe (F2 item 2, parte do herói): levantamento (2026-12-02)

> Feito no commit 0e688b9 (ver notes/largar-synccombat.md, "Herói criado pelo exe"). Fica como o levantamento de antes da porta.

Feito antes: companheiros pelo exe (commit 92304cd). A m60 fica sem divergência; 7 missões livres.

## Como o exe cria o herói da ficha (0x4ea6ab, g_4e0000.c:7073)
1. 0x4ee7cb analisa o pacote da ficha (local_18 = cabeçalho, local_24 = atributos/perícias, local_64, local_54 = itens vestidos,
   local_58 = mochila).
2. Modelo por (sexo, classe) = byte +0x2c & 0xc0: 0 "Start_MF" (10210), 0x40 "Start_MM" (10212), 0x80 "Start_FF" (10211),
   0xc0 "Start_FM" (10213). Criação por Human_CreateByName(…, herói = 1, 0) → 0x5145d1 (ramo já portado: `humanCreate`).
3. Por cima: +0x84 = corpo, +0x86 = reação, +0x88 = mente, +0x8a = espírito (bytes da ficha), +0x4b = rosto, +0x240..+0x250 = a
   experiência das 5 perícias, +0x23c = byte +0x2e do cabeçalho.
4. +0xa8+2i = 0x512870(exp_i) (perícia pela experiência, 60 bytes, pendente); +0x116+2i = igual; +0x130 = soma das experiências.
5. vtable+0x58 (0x51366b). Com mana: +0x4c |= 6, livro novo pelos bits de local_24[6] (0x51906d + Unit_AddSpellToBook); IA+0x78 =
   local_24[7].
6. Nome, ouro (+0x3c / +0xa48..), itens: vtable+0x4c, os 2 de +0x74/+0x78 para a mochila, depois 12 vestidos por 0x4ed5f5 →
   vtable+0x44 (equipa) e a mochila (Pack_AddItem).
7. Registros novos de andar e IA, objeto de mapa novo, 0x5105e6, vida = máx. (+0x94 = +0x96), mana = máx., +0x13c = 0, vtable+0x58,
   +0x4c &= ~8, +0x18 = 0, +0x1a4 = jogador+0x30.

## O que mudar no nosso
- `buildMission`: criar o registro do herói pelo `createMapUnit` do modelo Start_XX e aplicar o HeroState (atributos, experiência
  das perícias, livro, itens vestidos por 0x512573), com `exeBase` = true.
- Trocar o recálculo do herói no meio da missão (`heroRecompute`/`recomputeHero`, subida de nível, efeitos) pelo `unitVt58`, e a troca
  de equipamento na missão (`refreshHero`, inventário/poções) por vtable+0x44/+0x48. São 18 pontos em world.ts, mission/* e scenes/*.
- O HUD e o save leem `heroInfo` (experiência, perícias): manter a vista a partir do registro.
- Portar 0x512870 (perícia pela experiência) e 0x5105e6.

## Medida
Não há divergência atual que dependa disso: as corridas livres das 7 missões passam com o herói pelo `syncCombat`, e o loadcmp 46/46
já bate o herói no tique 0. O ganho é largar a ponte, e o risco é grande (inventário, save, HUD). Prova: loadcmp 46/46 (o herói no
tique 0), as corridas livres e o golden.
