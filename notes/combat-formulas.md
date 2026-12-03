# Fórmulas de combate e magia do allods2.exe (frente LAB, leitura estática)

Fonte: desmontagem do `C:\GOG Games\Rage of Mages II\allods2.exe` (só leitura; capstone, `scratchpad/rx.py` = mesmo método de
`tools/data/x86exe.py`). **[exe]** = lido no código (endereço VA); **[med]** = medido no original rodando (ver notes/telemetry.md);
**[est]** = aproximação nossa. O combate físico, o herói, a experiência, a regeneração e o saque de ouro já estavam em docs/DATA.md
(seção DADOS, [exe]); aqui ficam as conferências e tudo o que faltava (magias, áreas, saco). Summon e Control Spirit (Animate Dead)
são da frente MAGIA-RE (notes/magic-original.md) e não foram decifrados aqui.

Convenções: `rand(n)` = `(rand() × (n+1)) >> 15` = inteiro uniforme 0..n inclusive [exe 0x51fa25]; `rand1(n)` = `1 + rand(n−1)`
= 1..n (com n = 0 devolve 1) [exe 0x51fa4e]; `int()` = truncamento (`_ftol` 0x582c0c);
`div` = divisão inteira; **tique** = tique do servidor. As durações do exe são guardadas em tiques e montadas como `segundos × 16`,
e o contador de tempo `[0x6044c4]+4` anda ~16/s (medido pela frente FIDELIDADE-RESTO): **16 tiques do servidor por segundo**
[exe+med: `[[0x6044c4]+4]` = 16,2/s na telemetria]. O contador `[[0x6044c4]+0]` (regeneração, sangria, corpos) anda 1×/s (§5).
Aleatoriedade: `rand()` do CRT MSVC (0x583290, `seed × 214013 + 2531011`, `(seed >> 16) & 0x7fff`), estado por thread em
_tiddata+0x14; o jogo tem UMA thread que usa o CRT (servidor e cliente juntos) — ver notes/telemetry.md.

## 1. Golpe físico (conferência de docs/DATA.md) — 0x516c1f → 0x516ceb → 0x516f6f
```ts
let dmg = min + rand(max - min);                         // Bless: chance% → max; Curse: chance% → min (chance = +0x40 do efeito, ver §3)
const r = rand(200) - 100;                               // −100..100
const hit = alwaysHit || r >= 90 || attack + r > defense; // defense do alvo cai pela metade enquanto morre
if (hit) { if (!alwaysHit) dmg = max(0, dmg - absorption);
           dmg = int(dmg * (100 - resistPhys[tipoArma]) / 100 + 0.75); }   // 0x516f6f (0,75 em 0x5d0898)
// vida −= dmg sem piso (0x516d98); vida ≤ 0 → morrendo; vida ≤ −10 → morte e saque (0x50f12c → 0x510a70) — §5
```

## 2. Poder e instância da magia — 0x519483 / 0x51951d / 0x5195b1
```ts
// poder de quem lança (0x519483): skill da esfera (+0xa8 + 2·esfera) + Mind (+0x88) − 30, limitado a 0..255
p = clamp(skill[esfera] + mind - 30, 0, 255);
// item/pergaminho (0x51951d): p = byte(poderDoItem + mind − 30) depois limitado — a soma é feita em BYTE (estoura acima de 255)
// instância (0x5195b1), colunas de data.bin Spells (índice = values[n]):
range = maxRange + (id === 23 /*Teleport*/ ? p div 3 : maxRange ? p div 30 : 0);       // byte
k = p / 30 + 1;
dmin = damageMin > 0 ? int(damageMin * k) & 0xff : 0;                                  // byte
dmax = dmin + (damageMax > 0 ? int(damageMax * k - dmin) & 0xff : 0);                   // delta em byte
dur16 = spellDuration > 0 ? (id === 12 ? p * 16                 // Invisibility: p segundos
                           : id === 18 ? int(p * 15 * 32 / 100)  // Stone Curse (valor de descrição; o real está em §3)
                           : int(1.025 ** p * spellDuration * 16))
      : areaDuration > 0 ? areaDuration * 16 + int(p * 16 / 10) : 0;                   // word, em tiques (÷16 = s)
```
Custo de mana = coluna Mana Cost, debitado em +0x9a só se a magia não vem de item (+0x68 = item em uso) [exe 0x519998].
Projétil (Delivery 2): tempo de voo = `int(dist / speed)` tiques, `dist` = distância em 1/256 de célula (0x516aae, raiz de dx²+dy²)
e `speed` = coluna Spell Effect Speed → células/s = speed/16 (Fire Arrow/Ice Missile/Diamond Dust 200 → 12,5; Fireball 384 → 24);
Lightning (10) e Prismatic Spray (11) chegam em **5 tiques** fixos (0,31 s) [exe 0x519b50].

## 3. Aplicação (0x519db8, switch por id em 0x51becc; k = p/30+1, k2 = p/45+1)
| magia | regra [exe] |
|---|---|
| dano (todas com damageMin+Max > 0, menos Heal 24 e Drain 26) | objeto de dano 0x51e505 da esfera (fogo 0x543040, água 0x543070, ar 0x5430a0, terra 0x5430d0, astral 0x543100) com `dmin..dmax`; resistência da esfera em 0x516f6f: `int(d × (100−prot)/100 + 0,75)`; sem teste de acerto nem absorção |
| 24 Heal (0x51a2b8) | só se o alvo tem vida > −10 **e período de regeneração (+0x98) ≠ 0**; cura `dmin + rand1(dmax−dmin)` (= dmin+1..dmax) limitada a `vidaMax − vida` |
| 26 Drain Life (0x51a3f3) | `d = dmin + rand1(delta)`; `d = d × (100 − protAstral) div 100`; `d = min(d, vida+10)`; tira d do alvo e cura d em quem lança (0x510484) |
| 4/8/13/19 Proteções (0x51b385) | valor = `p div 2` (substitui o "+30" do texto de data.bin); duração `1,025^p × 15 s` |
| 27 Shield (0x51b484) | absorção `p div 10 + 3`; duração `1,025^p × 20 s` |
| 21 Haste / 29 Slow (0x51b589) | velocidade `±(p div 15 + 1)` (unidade bruta, ÷16 = células/s); duração `1,025^p × 10 s` |
| 20 Bless / 28 Curse (0x51b82c) | chance `20 + 4p div 5` (%) de dano máx./mín.; duração `1,025^p × 10 s` |
| 18 Stone Curse (0x51b6ae) | duração = `rand(int(p×15×16×m/100) × (100 − protTerra) div 100)` tiques, m = 2 (lançada pela unidade) ou 1 (de item); 0 → sem efeito |
| 12 Invisibility (0x51b927) | duração `p × 16` tiques (= p segundos) |
| 15 Light / 14 Darkness (0x51b239/0x51b2de) | visão `+(p div 30 + 1)` / `−1 − p div 30` enquanto na área |
| 6 Poison Cloud (0x51a206) | efeito do texto ("health=−2: continuous 8") com valor × k2 = `int(−2 × (p/45+1))` |
| 17 Wall of Earth | objeto sem valor (0x51ca4d); a área só põe parede onde não há unidade (0x518500) |
| 23 Teleport (0x51a554) | leva quem lança ao ponto (0x55a96c) |
| 11 Prismatic Spray (0x519c04) | `n = min(p div 20 + 2, 7)` alvos escolhidos por 0x579ddf no alcance; cada um recebe o dano cheio |
| 22/25 | Control Spirit / Summon — MAGIA-RE |

## 4. Distribuição e áreas (0x51baa0; objeto de área 0x517c1a, vtable 0x5d10e0, processo 0x517cfe)
- **Distribution 1** (alvo único): efeito preso ao alvo (0x5178d4).
- **Instantânea** (área sem duração, Fireball): todas as células do QUADRADO `[x−r..x+r]²` (r = coluna Radius; Fireball 3×3)
  recebem o efeito (unidades 0x55201a, estruturas 0x552079, objetos 0x559b7f) [0x518833]. Fireball divide o dano por `tamanho²` do
  alvo (vfunc +0x1c), porque a unidade grande é atingida uma vez por célula ocupada [0x5186e3]. Com fogo, também 0x5189b5/0x559c28
  (efeito no terreno/objetos: queima).
- **Persistente** (Area Effect Duration > 0): na ativação marca as células com `|dx|+|dy| ≤ r+1` dentro do quadrado r (0x5183a2;
  Poison Cloud r=2 → 21 células, Light/Darkness r=4 → 57) ou a **parede** (distribution 4, 0x5182b6); depois, a cada tique,
  `t = t − 1` e **quando `t mod 16 == 0` (1×/s)** aplica o efeito a quem está nas células; `t` começa em `areaDuration×16 + p×16 div 10`.
  Fim: desmarca (0x518594).
- **Parede** (Wall of Fire 3, Wall of Earth 17): 10 células = 2 fileiras de 5 perpendiculares à direção quem-lança→alvo, a do alvo e a
  seguinte (tabela 0x5f8400); em diagonal, 9 células em 2 diagonais (0x5f84a8). Direção (0x556b2c): 16 setores por |dx| vs 2|dy|,
  depois `d8 = ((s16 + (s16>0)) >> 1) & 7` (0 N, 1 NE, 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW); transformação por direção em 0x517ec3
  (N: y→−y; E/W: transposta; S/W/SW/NW: x→−x...). Células com bit 4 da célula ou (Wall of Earth) com unidade ficam de fora.
- **Progressiva** (distribution 5, 0x51806c; pulso a cada 3 tiques): **Blizzard** = 32 pulsos, cada um numa célula sorteada
  `(rand(5)−2, rand(5)−2)` = −2..+3 em volta do centro (assimétrico: `rand` inclui o 5; o raio 4 de data.bin é ignorado), dano
  cheio em quem estiver na célula, **sem filtro de diplomacia** (0x518681 aplica a quem estiver na célula: aliado, neutro ou o próprio
  lado). Medido na 110 (druidas p = 128 → 52..158 por pulso; refs/trace/m110_idle*.jsonl): pulsos no herói parado de 52, 54, 59, 72,
  90, 116, 119, 127, 140 — todos na faixa;
  **Acid Stream** = 6 passos (fileiras de 1, 3, 5, 7, 9 células e um vazio) que se abrem a partir do ponto-alvo na direção
  quem-lança→alvo (tabelas 0x5f8550 retas / 0x5f8928 diagonais).
- Atingido por área (0x518681): a área conta como ataque de quem lançou (alvo.+0x40 = lançador), menos Light (nada) e Darkness.

## 5. Regeneração, inconsciência, sangria e morte — [exe] + [med] (refs/trace/d_hp.jsonl, tools/refcap/trace/probe_hp.py)
Há DOIS relógios: o contador `[[0x6044c4]+0]` anda **1×/s** (medido: 3 → 104 em 100,7 s) e o relógio de movimento/durações
`[[0x6044c4]+4]` anda 16×/s. A regeneração 0x50fc5a usa o de 1/s:
- vida > 0: no segundo em que `segundo % 4 == id % 4` (**1× a cada 4 s por unidade**): `vida += 2 × vidaMax × (100+bônus%) × k /
  (healthRegen × 100)`, fração acumulada, `k = 3` se a unidade não age há > 80 tiques de 16/s (5 s). Vale em combate.
  Medido: herói 142 PV parado +8/+9 a cada 4 s (40 → 142 em 46,6 s = 8,52 por chamada); cobra 30 PV +1 (k=1) e +3 (k=3).
  Sem regeneração com período +0x98 = 0 (catapultas) — e Heal também não age nelas.
- vida ≤ 0 (0x50f12c): a unidade CAI (tarefa 0, +0x13c = 1, defesa ÷ 2, animação de queda +0x6c); depois da animação, se +0x4a > 1
  (padrão 1 em 0x50e1e0; valor por tipo não decifrado — provável voador; o nosso trata `flying` assim e consuma a morte mesmo com vida 0)
  a vida vira −1000; **vida ≤ −10 → morte consumada** (+0x54 = 0x10, saque 0x510a70). Medido: vida −12 → morta em 0,8 s; −13 → 0,69 s.
- **vida exatamente 0 = inconsciente estável**: não sangra nem regenera (medido 100 s em 0); continua alvo de golpes (o herói
  bateu na cobra caída: −3 → −19).
- **vida < 0 sangra 1 ponto a cada 4 s** (0x50fecb, no segundo `% 4 == 0`): medido −3 → −4 (1,6 s) … −9 (21,6 s) → morte (25,6 s).
- Heal (0x51a2b8) levanta quem tem vida > −10 (0x510484 → 0x510534: +0x13c = 0, defesa × 2).
- Corpo (0x5110b8, chamado pela morte e 1×/s): −1 a cada 2 s (segundos pares); estados +0x13c: 2 (≤ −10), 3 (≤ −20), 4 (≤ −40),
  5 (≤ −600 → −10001, some); tipos 0x21..0x24 param em −60. Medido: −11 → −42 em 62 s.
**Implementado (frente VIDA-ZERO, game/src/sim/world.ts `fall`/`consumeDeath`/`knockOut` + sim/necro.ts `stepCorpses`; teste sim/test/downed.ts).** A divergência
antiga (MAGIA-RE: sangria de 16/s em rajadas nos segundos múltiplos de 4) foi resolvida pela medição limpa acima (d_hp.jsonl: passos
de 1 ponto, 4 s de intervalo; nenhum salto): sangria = −1 no 1º tique do segundo múltiplo de 4. A rajada vinha de uma inferência do código
(rotina chamada a cada tique de 16/s com o contador parado no segundo); o dado medido manda. Na morte consumada o corpo leva o 1º desgaste
de 0x5110b8 na hora (−10 → −11; d_hp.jsonl: −9 → −11 numa amostra).
**Golpe fatal [exe + med] (frente RE-DANO):** quem subtrai a vida é o chamador, não 0x516f6f: golpe `0x516d98: vida(word) −= vfunc+0x54(...)`
e objeto de dano de magia/área `0x51e69c` (idem); 0x516f6f (vfunc +0x54 do herói/humano/monstro) só calcula o dano (acerto, absorção,
resistência) e **nunca lê a vida** — não há piso: a vida fica negativa (aritmética de word). A queda não é na hora do golpe: o tique da
unidade 0x50f12c (vida ≤ 0) põe +0x13c = 1 no tique seguinte; acabada a animação (+0x6c), `+0x4a > 1 → vida −1000` e `vida ≤ −10 →`
morte consumada (+0x54 = 0x10, 0x510a70). Levantar (0x510484 → 0x510534) só se a cura leva a vida de ≤ 0 a > 0; 0x510534 ainda força
vida ≥ 1. Medido no original (refs/trace/m10_fight_seed7_A.jsonl, 8/s): cobra 5 → **−13** num golpe de 18 e morte consumada 0,69 s
depois (−13 → −14 = 1º desgaste); lab_fight_seed7_A: 11 → −4 (cai e sangra); m110_idle: herói 142 → 52 → 6 por pulsos de Blizzard.
Um golpe grande deixa o corpo direto em ossos/pó. Ainda [est]: (b) saque, abate (`killsByType`), hall da fama e `death` só na morte consumada (0x50f12c → 0x510a70);
experiência continua por golpe em vivo (0x513128) e não vem de golpe em caído; (c) o herói/Igles/Dina/VIP caído = falha da missão já na
queda (no original o herói com vida zerada dá "Mission Failed" ~3 s depois: run_defeat.py); (d) o script vê quem sangra como morto e o
inconsciente (vida exatamente 0) como vivo com vida 0; (e) a paz solta o caído (ordem de ataque comum e golpe em curso não reabrem a guerra
por um corpo; só o ataque forçado).

## 6. Morte, saque e saco (0x510a70 → 0x5109f5 → 0x52acf6 → 0x52ab07)
```ts
if (templateName.includes("NPC") || unit[0x1a0]) pack = new Pack();       // NPCs ("NPC" no nome) e +0x1a0 não deixam o que carregam
if (type >= 0x40 /*monstro*/ && !unit[0x1a0]) {
  if (goldChance > rand(100)) gold = goldMin + rand(goldMax);
  if (itemChance > rand(100)) pack.add(randomItem(price in [itemMin, itemMax], mask));   // 0x525f67; máscara não decifrada [est]
}
if (pack.count > 0 || gold) dropSack(cellOf(unit.mapObj /*+0x10: x,y da célula âncora*/), pack, gold);
// 0x52ab07: UM saco por célula (bit 0x20 da célula, 0x553ad1): se já há saco na célula, os itens e o ouro entram NELE (não empilha)
sack.gold += gold; sack.value = sack.gold + Σ item.valor(+0x1c);            // 0x52a895
if (int(log10(valorAntes)) !== int(log10(valorDepois))) avisaCliente();     // o desenho muda
// cliente 0x4b1fa9: quadro = min(int(log10(valor)), nQuadros−1) de graphics/backpack/sprites.256 (6 quadros 32×32; spritesb = sombra)
```
Unidades grandes [med, refs/trace/b_drop.json]: o objeto de mapa (+0x10) fica na célula do CANTO SUPERIOR ESQUERDO da pegada
(Ogre/Troll 2×2 em (x..x+1, y..y+1), Dragon 3×3 em (x..x+2, y..y+2): bit 0x20 das células = ocupação), então o saco cai nessa
célula âncora (o canto de cima à esquerda), não no centro do corpo.
Ou seja: **o saco cresce com a ordem de grandeza do valor** (ouro + valor dos itens): 1–9 → quadro 0, 10–99 → 1, 100–999 → 2,
1 000–9 999 → 3, 10 000–99 999 → 4, ≥ 100 000 → 5. Não depende do número de itens. Fica na célula âncora da unidade (o canto do
objeto de mapa; para unidades grandes — Ogre/Troll 2, Dragon 3, `tokenSize` — a verificar no original qual célula é).

## 6b. Casos medidos no original × nosso (etapa D; docs/COMPARE/lab/report.md)
Herói padrão (Aldor, m10_start, espada) contra a cobra (Bone Snake, defesa 30), vida do alvo reposta após cada golpe, 150 s:
original 110 golpes (0,73/s), dano 12..19 uniforme, média 15,29; nosso 111 golpes (0,74/s), 12..19, média 15,31 (158 tentativas,
70% de acerto; a fórmula dá 73,6%). Fórmulas de dano e de acerto conferem.

## 7. Implementação no nosso motor
`game/src/sim/spells.ts` (`buildSpell`: alcance, dano em byte, durações, magnitudes, velocidades), `game/src/sim/world.ts`
(Heal/Drain/Stone Curse/Prismatic, áreas: quadrado/losango/parede/pulsos, saque e saco), `game/src/mission/view.ts` (sprite do saco
por valor). Testes: `game/src/sim/test/formulas.ts` (cada caso cita o endereço).
