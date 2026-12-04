# F2 etapa 2: largar o `syncCombat` do passo (2026-11-06)

Commits 94d69d7 (o passo sem `syncCombat`) e 21e09e3 (vida/mana máximas do herói na subida de nível).

## O que o exe faz (lido do C, `port_status.py show`)
- O recálculo dos atributos é a vtable+0x58 da unidade: 0x51366b (humanos/herói), 0x5118be (monstro). **Não roda a cada tique**: no
  corpus executa 4 vezes (`exec` = 4). Chamadores no C: 0x5128cb (experiência, só quando uma habilidade sobe de nível), 0x51d436
  (efeito põe/tira), 0x50f065 (carga), 0x5290cc/0x529392 (arma), 0x5145d1/0x513546 (criação), 0x5175fc (`#modify +god`), 0x561bf9
  (carregador). Entre um evento e outro, os atributos ficam no registro.
- 0x51ce12 (o efeito com duração entra na unidade) chama a vtable+0x40 do efeito novo (0x51d175 → 0x51d436 → vtable+0x58) **antes**
  do AddTail na lista +0x20.
- 0x5128cb: na subida de nível, +1 em +0xa8 + 2·esfera e vtable+0x58. O 0x51366b refaz vida máx. +0x96 e mana máx. +0x9c pela
  experiência total +0x130 (nível = log₁,₁(exp/5000 + 1)) e prende vida/mana ao máximo (sem proporção).

## O que mudou no mundo
- `World.step` não chama mais `syncCombat`. O motor antigo escreve os atributos no registro só nos eventos dele: nascer (`spawn`),
  restaurar (`syncRecs` e, por cima, os atributos salvos), buffs/auras/Invisibility do roteiro, invocação (`necro.ts`), IA montada
  (`installMissionAi`: o livro), inventário/pergaminho (`MissionScene`), console (`+god`), importação do oráculo (fim do `applyState`).
  A experiência do herói só mexe nas habilidades (`syncSkills`) e, na subida de nível, refaz os derivados (abaixo).
- Gancho `recompute` (vtable+0x58):
  - unidade com `exeBase` (o registro da criação portada `exe/create.ts`, que o carregador da 9b dá às unidades do mapa): a porta,
    `exe/effects.ts unitVt58` → 0x51366b / 0x5118be;
  - as outras (herói da campanha, companheiros, invocações, unidades dos testes, importações do oráculo): a ponte `syncCombat`, como
    antes, e de novo no fim do passo (só para quem passou pelo gancho), porque a soma da ponte lê a lista +0x20 e o efeito que está
    entrando ainda não está nela. Sem isso, 4 janelas do golden (m10_mage, Shield da maga: absorção +0xc0 sem o efeito) pioravam.
- Save: o golpe +0xa6.. (com +0xa8), as proteções +0xc2.. e as resistências +0xce.. entram no `UnitRecJson` (`cb`); no restore,
  `unitCombatFromJson` devolve o salvo por cima do `syncCombat` (a unidade caída tinha a defesa ÷ 2 do exe, e a ponte a refazia
  pelos `stats`).
- Subida de nível do herói: `World.heroSkillUp` (golpe, magia e experiência de apoio) → gancho `heroLevelUp` (`mission/setup.ts
  levelUpHero`: `heroDerived`, que já é a conta do 0x51366b, com a experiência de agora; vida e mana só presas ao máximo) → `syncCombat`.
- Testes que mudam `stats` por fora depois de nascer (`ai.ts` Stone Curse do Troll.4, `downed.ts` voador e `alwaysHit`) sincronizam
  com `w.syncCombat(u)`, como o console.

## Medidas (antes → depois)
| | antes (1221f5d) | depois (21e09e3) |
|---|---|---|
| tickcmp --all reancorada | 100,0 / 100,0 / 100,0 % | igual |
| tickcmp sem reimportar, 1.ª divergência | T=322 / nenhuma / 740 | igual |
| m10_troll_x1 sem reimportar | 2481; por campo dip@2481 hpmax@2795 manamax@2795 mana@2807 hp@2887 alive@2951 …, 14 de 30 unidades divergem | 2481; **só dip@2481**, 1 de 30 |
| m10_hydun_x1 / m10_ogre_x1 sem reimportar | 2337 / nenhuma | igual |
| golden --ci | 79,74 % | 79,74 % (CI ok; mesmas regressões contra a referência de 79,43 %) |
| loadcmp --no-map / com MapRec | 46/46 / 44/46 | igual |
| test:sim, test:script (49/49), typecheck | verdes | verdes |

## O que sobra (resíduo nomeado)
- **m10_troll_x1 reancorada, T=2795** `hpmax|1`/`manamax|1` (1 tique): a importação do oráculo não traz a experiência por habilidade
  (o despejo só tem a total +0x130 e os níveis), então o passo reancorado não sobe de nível. Na corrida sem reimportar é igual ao original.
- **O caminho `exeBase` não é medido pelo tickcmp nem pelo golden**: as unidades importadas do oráculo e as janelas do golden não têm
  os atributos-base (+0x84..+0x8a), o bônus +0xd4.. nem a experiência no despejo. Para medir: `dump_ticks.py` exportar os bytes
  +0x84..+0x140 do registro, o importador montar o registro inteiro (`exeBase` = verdadeiro) e o gancho largar a ponte nelas. Hoje
  ele roda nas missões carregadas pelo nosso carregador (test:sim verde).
- **A ponte ainda existe**: o herói da campanha, os companheiros e as invocações nascem pelo motor antigo (`statsFor`/`heroStats`) e não
  têm o registro da criação portada. Para largá-la de vez falta a criação do herói pelo exe (atributos, itens pelo 0x5290cc/0x52846b/
  0x527a13, experiência +0x23c/+0x130) e a experiência portada (0x513128 Unit_XPOnHit e 0x5128cb, com o x87 do assembly;
  0x512f44, 0x542770, a tabela de abates +0x1a8), que substituiria `gainExp`/`levelUpHero`.
- `World.recomputeLater` (a ponte no fim do passo) sai junto com a ponte.
- Medido no despejo do m10_troll_x1: em T=2982 a mana máx. do herói vai de 101 a 102 sem subida de nível (a experiência fica em 8676),
  depois da 1.ª divergência (dip@2481). Não investigado.

# Fila da F2 depois do syncCombat (2026-11-06, mesma sessão)
Itens de `notes/bugs-2026-10-31-fase1.md` D/E, um commit cada, sem push.

| commit | item | o que mudou |
|---|---|---|
| f0e910e | 1. corrida livre do tickcmp | parte de `worldFromState(base)` (mundo novo), não do mundo da reancorada depois do `resetWorld` |
| bed8887 | 2. duração da queda | registro: modelo[0x21] do data.bin (`UnitStats.fallTicks`, `dyingTime`) na vtable+0x74 do monstro (0x50f048); era a animação (piso 14) |
| 22f4546 | (achado do item 2) | a vtable+0x58 do herói do motor antigo refaz vida/mana máx. pela experiência em TODO chamador (o Shield em T=1559 do m10_quest_x1 sobe a mana máx. 99 → 100 sem subida de nível) |
| 8082c8d | 3. script (parcial) | infraestrutura do script no pensamento (gancho 0x57485b, `World.scriptThink`, `ScriptRuntime.external`), desligada |
| — | 4. "Challenge winned" cedo | não começado |

Medidas (antes = 7d03d59; depois = 8082c8d):
| | antes | depois |
|---|---|---|
| tickcmp --all reancorada | 100,0 / 100,0 / 100,0 % | igual |
| tickcmp --all sem reimportar | 322 / nenhuma / 740 | **nenhuma / nenhuma / 740** (m20: mediana por unidade 775 → 793) |
| m10_quest_x1 sem reimportar (tickcmp e free_run.mts) | 1428 `rng` (sorteio do saque) | **1985 `dip|5,1`** ("Challenge starts", item 3) |
| m10_troll_x1 / m10_hydun_x1 / m10_ogre_x1 sem reimportar | 2481 / 2337 / nenhuma | igual |
| golden --ci | 79,74 % | **79,99 %** (0 janelas piores, 6 melhores) |
| loadcmp --no-map / com MapRec | 46/46 / 44/46 | igual |
| test:sim, test:script (49/49), typecheck | verdes | verdes |

O item 1 não mudou nenhum número (a livre do m10_quest_x1 já dava 1428 inteira e com --max 1500, igual ao free_run.mts); o free_run.mts
cai na m20 (`simcore` → `exeRebuildLists`), problema da ferramenta do espelho, não mexido.

## Script no pensamento (item 3, ligado em 973b145), item 4 e o free_run (2026-11-06, mesma sessão)
| commit | o que mudou |
|---|---|
| 973b145 | o script roda no pensamento (0x56fe4d → 0x57485b, 1×/s) com as distâncias de Chebyshev (valores 6, 7 e 15); sai o [est] do ritual da m77 |
| 6425a75 | item 4: a unidade caída conta no grupo e no jogador até a morte se consumar (0x52b459: ação 0x10 → 0x51618e) |
| 1e9100f | free_run.mts / espelho: `resetWorld` antes de aplicar o estado e `exeExact` só no 1.º passo (a m20 caía; o espelho nunca saía do estado importado) |

Evidência da m77 (antes de mudar os testes): o script não tem ação de invisibilidade; o exe só a dá pela magia, e o autocast 0x56bc7b
só lança Invisibility no nível 3 do AutoCasting (bit 0x20, "Maximum"; o padrão do New Game é 0x19). O buff de 16 s de `setup.ts`, o
IA+0x71 = 0 e a parada forçada em `world.ts` eram [est] nossos e saíram. A guarda (grupo 24) fica em campo enquanto 10 <= v73 < 20 =
10 ciclos = 10 s. O roteiro que o script pede: afastar os dois necromantes a <= 15 do túmulo, fora da vista da guarda (8 a 10), e trazer
o bom de volta depois que ela sai (falas 11 e 13 com v73 > 20). Medido no nosso sim sem o [est]: guarda de v73 = 10 a 19, Mission
Complete. Não gravado no original (o roteiro inteiro da m77 no oráculo é longo; fica como conferência futura).

Testes ajustados pela conta do script (o porquê está em cada um): m77 (ritual), m74 (o 1.º ciclo é o do 1.º pensamento), m85 (v72 > 15 =
~15 s), m101/m102 (2 ciclos; a Dina chega a Chebyshev 4 do druida e a conversa v71 é dela; contador de 5 ciclos), m41 e m32 (Chebyshev),
m63 (2 ciclos), m9x (o necromante some numa diagonal, Chebyshev).

| | antes (358f84c) | depois (1e9100f) |
|---|---|---|
| tickcmp --all reancorada / sem reimportar | 100/100/100; nenhuma/nenhuma/740 | igual |
| m10_quest_x1 sem reimportar | 1985 `dip|5,1` | **2416** `hpmax|1` (o `dip` sai da lista de campos) |
| m10_quest_x1 a partir do estado 4000 (free_run) | "Challenge winned" em 4048 (original 4066) | **4066** |
| m10_troll_x1 / m10_hydun_x1 / m10_ogre_x1 sem reimportar | 2481 / 2337 / nenhuma | **nenhuma** / 2337 / nenhuma |
| free_run.mts --mode import (m10_start, m10_mage, m20, quest, troll) | nenhuma, nenhuma, **erro**, 1985, 2481 | nenhuma, nenhuma, 740, 2416, nenhuma |
| golden --ci | 79,99 % | 79,99 % (CI ok) |
| loadcmp --no-map / com MapRec | 46/46 / 44/46 | igual |
| test:sim, test:script (49/49), typecheck | verdes | verdes |

Resíduo: m10_quest_x1 T=2416 `hpmax/manamax|1` 42/100 × 43/101 (a próxima subida de vida/mana máx. do herói); a partir de um estado do
meio (free_run --from) o script recomeça sem as variáveis (v71 etc. não vêm no despejo) — artefato da importação.

# Passagem (2026-11-06, fim desta sessão): o que está no main e o que vem a seguir
No main: 94d69d7 .. 4ca65f7 (push feito pelo coordenador) + esta passagem. Árvore: só as mudanças alheias de antes (setup.ts, host.ts,
behaviors.ts, testes de missão, ...); `mission/console.ts` (não versionado) tem 1 linha minha (`w.syncCombat(u)` depois do `+god`).
Medidas de referência agora: tickcmp --all 100/100/100, livre nenhuma/nenhuma/740; m10_quest_x1 livre 2416; m10_troll_x1 nenhuma;
m10_hydun_x1 2337; m10_ogre_x1 nenhuma; golden --ci 79,99 %; loadcmp 46/46 / 44/46; free_run.mts igual ao tickcmp nos 5 episódios.

## Item 1 da fila nova: resíduo T=2416 do m10_quest_x1 (hpmax/manamax do herói 42/100 × 43/101) — diagnosticado, NÃO corrigido
No original, em T=2417 a habilidade de fogo do herói sobe 20 → 21 (experiência total +0x130 = 8048) e o 0x51366b refaz 43/101. No nosso
ela não sobe: a experiência do herói é do motor antigo (`World.gainExp`/`supportExp`, ganchos `xpOnHit`/`xpOnCast`) e fica para trás.
Sonda (simcore, corrida sem reimportar), ganho acumulado desde T=0, original × nosso:
| tique | original | nosso | o que é |
|---|---|---|---|
| 693, 1558, 2106 | +8 cada | 0 | magia de apoio (Shield da maga; em 1559 o Shield entra): o 0x5131ef dá, o nosso `supportExp` não |
| 1303, 1429, 1464, 1497 | +28, +19, +17, +21 | 0 | golpe que mata (Bone Snakes): o nosso `hookXp` exige `t.alive` depois do dano |
| 1326..1558 (golpes comuns) | +8, +9, +9, +11, +11, +8, +10, +6, +6, +4 | +7, +8, +4, +10, +10, +1, +9, +3, 0, 0 | fórmula aproximada (`gainExp`: base × (Mind/30 + 0,25) × 10/(n+10), ÷8 fora do alinhamento) |
| 2259.. | iguais (+59, +54, +50, +45, +79, ...) | iguais | |
Total em 2417: original 8048, nosso 7901 (falta 147 = 139 dos ganhos + 8 da experiência inicial: a importação dá ao herói a experiência
padrão por escola de `heroFromState`/`heroStartSkillExp`, 7320, e o despejo tem só o total 7328 e os níveis).
**Correção certa: portar a experiência do exe** (lote próprio, x87 do assembly): 0x513128 Unit_XPOnHit (out hoje; o `CRT_ftol` sem
argumento = conta perdida no C), 0x5128cb (vtable+0x64; pending, exec 31: a tabela de abates +0x1a8 por tipo 0x41e1d0/0x402880, ÷8 fora
do alinhamento +0x23c, 0x512f44 teto por nível, +0x23c/+0x130, subida → vtable+0x58), 0x512f44 (pending, exec 31), 0x542770 (pending,
exec 31), 0x5131ef (experiência pela magia; out, "x87 perdido"). Pares do oráculo: `fnprobe.py` nos episódios com imagem (exec 31 no
corpus). Depois: `gainExp`/`supportExp`/`hookXp*`/`killsByType` saem, o herói passa a ter +0x23c/+0x130 no registro (hoje 0), e
`recomputeHero` lê +0x130. Para a reancorada/free_run --from: o despejo precisa trazer +0x23c (experiência por escola) e +0x130
(`dump_ticks.py`), senão a importação continua com a experiência padrão.

## Itens 2 e 3 da fila nova (não começados)
- Resto da 8b: áreas de dano, Fireball, Wall of Earth, Teleport, Summon, Animate Dead, Drain Life, magia de chão da IA (Darkness: o
  resíduo T=2337 do m10_hydun_x1), dano de área em estruturas (#94). Provar com pares do oráculo ou `tools/re/oracle/synth_spells.py`.
- Armadilhas do MapRec (m76, m93): 0x55a96c Unit_TeleportTo, o conjurador 0x4f06ac e dependências (0x4f0832/0x4f086f, 0x51c29e,
  0x50dc2b, 0x519466, 0x51906d, 0x53a600), 0x55ba36 + 0x55b978 (registro +0x34) e tirar a imitação `setTrap` do host (carga e "Set trap"
  0x57847e). Meta: loadcmp com MapRec 46/46. Ver `notes/carregador.md` "Lote 3c".
- Se a m77 for mexida de novo: gravar o trecho do ritual no original (o veredito de 973b145 é pelo C e pelo script).

## Dicas de ferramenta desta sessão
- Commitar só os próprios trechos: montar o arquivo a partir do `git show HEAD:<arq>` com as mesmas trocas (âncoras ASCII ou lidas do
  arquivo: os acentos de um heredoc não chegam iguais ao Node neste shell) e `git hash-object -w --path=<arq>` + `update-index --cacheinfo`.
  Vários testes de missão estão em CRLF na árvore.
- `test:sim` leva ~7 min; os arquivos de teste rodam soltos com `npx tsx src/sim/test/<arq>.ts`.
- Sonda de experiência/estado sem reimportar: `simFromImport` + `step` do `tools/refcap/mirror/simcore.mts` (lendo
  `refs/golden/episodes/<id>/` e `refs/oracle/ticks/<id>.jsonl.gz`, com `prepState`).

# Atualização da passagem (2026-11-06, depois de ce2bb7c): item 1 da fila FECHADO
**Experiência do exe portada** (ce2bb7c; `game/src/sim/exe/xp.ts`, prova `game/src/sim/test/exe_xp.ts`, no `test:sim`): 0x513128
(vtable+0x6c), 0x512fcb (vtable+0x68, chamada no `consumeDeath` como o 0x52b459 da morte consumada), 0x5131ef (vtable+0x70), 0x5128cb
(vtable+0x64), 0x512f44, 0x542770 — 195 pares do oráculo iguais (m10_start, m10_mage, m20_start e m10_quest_x1 até 4070: subida de nível
de T=2417 e a morte do Troll1). Saíram `gainExp`/`heroSkillUp`/`hookXp*`/`killsByType` (o `supportExp` ficou só como ponte para o
0x5131ef nas magias que o motor antigo ainda resolve).
Achados (com evidência do original):
- [0x6044c4]+0x74 = 0 no jogo de um jogador (pares dos 4 episódios): `EXE_GLOBALS.f74` era 1 por suposição desde a 8a (o teto do
  ganho saía ÷ 5; também muda `death.ts:115` e `spells.ts:564`, que usam o mesmo campo).
- +0x4c bit 2 = humano com mana (o herói do oráculo tem 6): o Spell_Apply só chama a vtable+0x70 com ele (os comentários diziam
  "sem o bit 2"); o `syncCombat` o liga nos humanos do motor antigo com mana.
- +0x1a0 = bandeira 8 (sem experiência) da unidade do .alm (0x561bf9: +0x194/+0x198/+0x19c/+0x1a0 = bandeiras 1/4/2/8); o Hydun e os
  morcegos da m10 têm 1 no oráculo (também tira o saque deles em 0x510a70).
- O herói precisa de +0xe 0x21..0x24 no registro (era o `typeId`, 0) [est: 0x21 + 2 × mago + mulher; a Dina, maga, é 0x24].
- `dump_ticks.py` exporta +0x23c e os abates (só humanos: o registro do monstro é menor — ler +0x23c dele derrubava o despejo); os 9
  despejos de `refs/oracle/ticks/` foram refeitos.
| | antes (af994fa) | depois (ce2bb7c) |
|---|---|---|
| m10_quest_x1 sem reimportar | 2416 `hpmax\|1` | **4469** `act\|24599` (a IA do Hydun em guerra); +0x23c do herói igual ao original do início ao fim |
| m10_quest_x1 / m10_troll_x1 reancorada | 99,1 / 99,4 % | 99,4 / 99,5 % |
| m10_troll_x1 / m10_hydun_x1 / m10_ogre_x1 livre | nenhuma / 2337 / nenhuma | iguais |
| tickcmp --all, golden --ci, loadcmp | 100/100/100 (nenhuma/nenhuma/740), 79,99 %, 46/46 e 44/46 | iguais |
| test:sim, test:script (49/49), typecheck | verdes | verdes (test:sim com exe_xp) |
Fora (anotado): 0x51327b (vtable+0x50 do matador: ouro pela morte com [0x6044c4]+0x74 ≠ 0 — no jogo de um jogador não roda) e os
stubs de cliente (Server_SendMsg92, Server_Event 0xffb, 0x4e9e97). As magias antigas ofensivas (8b) não chamam a vtable+0x70: quando
forem portadas pelo Spell_Apply, chamam.

## Próximo (a fila continua)
1. ~~Experiência~~ (feito).
2. Resto da 8b em lotes (áreas de dano, Fireball, Wall of Earth, Teleport, Summon, Animate Dead, Drain Life, magia de chão da IA —
   o resíduo T=2337 do m10_hydun_x1 é o Darkness do morcego 24619 —, dano de área em estruturas #94). O m10_quest_x1 em 4469 (a IA do
   Hydun, 24599, em guerra) é o próximo resíduo dele: olhar antes de começar a 8b.
3. Armadilhas do MapRec (m76, m93): meta loadcmp com MapRec 46/46.

# Atualização (2026-11-06, b941164): 8b lote A — magia no chão da IA
Tarefa 9 do despachante portada (0x56ec3f; 0x55539a de frente + Chebyshev ≤ alcance; 0x56e986 começa a magia na célula) e a imitação
do motor antigo saiu; o livro espelhado nasce instanciado pelo poder de quem lança (0x51c3e4 → 0x519483 → Spell_Instance), como o do
exe (o alcance +9 que o pensamento copia para IA+0x14). Pares do m10_hydun_x1 6/6 (0x56e986 sem par: review).
m10_hydun_x1 sem reimportar: 2337 -> **nenhuma**; reancorada 98,8 -> 98,9 %. O resto igual (tickcmp --all, quest 4469, golden 79,99 %,
loadcmp 46/46 e 44/46, test:sim, test:script).
Próximo: o m10_quest_x1 em 4469 (Hydun 24599, ação 13 = magia em unidade, alvo o herói, depois da guerra de T=4436): provável magia de
chance 0x56a981 (motor antigo, `buffs`) ou a escolha de magia da IA; depois os outros itens da 8b e as armadilhas.

# Atualização (2026-11-06, depois do lote A): m10_quest_x1 sem divergência
O resíduo de 4469 era o motor antigo largando a tarefa do exe: a magia (Stone Curse de chance do Hydun) e o ataque (morcegos) no alvo
caído, e o act reescrevendo IA+0x14/+0x30 com o SpellDef antigo. Agora as ordens vindas da tarefa do exe ficam com o despachante.
**Corridas sem reimportar: m10_start, m10_mage, m10_quest_x1, m10_troll_x1, m10_hydun_x1, m10_ogre_x1 — nenhuma divergência; m20_start 740.**
Golden 79,99 %, loadcmp 46/46 e 44/46. Próximo: m20_start T=740 (act/dir16 de 24616 e 24660, rng) e os outros itens da 8b; armadilhas.

## m20_start T=740 — investigado, NÃO corrigido (para a próxima sessão)
- Sintoma (corrida sem reimportar): em 740, olhar em volta trocado entre 24616 e 24660 (um sorteia o rumo novo, o outro não); mesmo
  número de sorteios — é a **ordem** em que as unidades rodam (0x52b459 percorre a lista).
- Causa achada: a unidade **24609** (tipo 103, jogador 2) cai em T=727 (vida −4, sem morte consumada). No original ela fica na mesma
  posição de `[0x68d2dc]+4` (`lists.all`, posição 3 de 42); no nosso, em 728, ela vai para o fim de `lists.all` E da lista viva (mundo+4),
  com o mesmo endereço e `bodyDead` = false. O `stable(...)` do `exeSyncWorld` não deveria movê-la (`all` = não consumadas): falta achar
  quem refaz as duas listas nesse passo (sonda: posição em `exeWorld.lists.all.values()` e `liveUnits` antes/depois de cada função do passo).
- Desvio escondido à parte (sem efeito nos sorteios): desde T=384 unidades dormindo (24644, 24645, 24662; 24600 em 496) ficam com IA+8 = 0
  no nosso (o `act`, `case "none"`, chama `stop` quando `!awake`) e 0xb no original. Testado manter a IA+8: some o desvio escondido,
  o 740 continua; desfeito (sem prova do mecanismo).
- Ferramenta usada (refazer em `game/src/sim/test/_scratch_*.ts`, fora do commit): `simFromImport` + `step` do simcore, comparando
  `AI_FIELDS`/`WALK_FIELDS` do exe_recon com os bytes `o.exe.ai`/`o.exe.mv` do despejo, e `serverOrder()` com `exe.world.lists.all`.

# Atualização (2026-11-06, ef7d5e2): m20_start T=740 FECHADO — todas as corridas livres do oráculo sem divergência
Causa: `liveUnits` (mundo+4) e `lists.all` ([0x68d2dc]+4) são a mesma lista (apelido em exe/types.ts), mas o exeSyncWorld a filtrava
duas vezes — "vivas" tirava a unidade caída e "não consumadas" a punha de volta no fim. No exe ela fica no lugar até a ação 0x10
(0x52b459). A m50 do test:sim passou a esperar a morte consumada do enxame (40 tiques) antes do gatilho do grupo vazio.
**Corridas sem reimportar, nenhuma divergência: m10_start_s1, m10_mage_s102, m20_start_s203, m10_quest_x1 (4560), m10_troll_x1 (3200),
m10_hydun_x1 (2600), m10_ogre_x1 (1200).** Reancoradas 100/100/100 (as longas 99,4/99,5/98,9/97,9 %, artefatos da importação). Golden
79,99 %, loadcmp 46/46 e 44/46.

## Próximo (fila do coordenador)
- **8b, lotes seguintes** (áreas de dano, Fireball, Wall of Earth, Teleport, Summon, Animate Dead, Drain Life, dano de área em
  estruturas #94): o corpus não tem mais resíduo para guiar — cada lote precisa de pares sintéticos (`tools/re/oracle/synth_spells.py`,
  como no lote 5 da 8b: `notes/magias.md`) ou de um episódio novo do oráculo que lance a magia (gravar com o espelho/`to_oracle.py`, ou
  roteiro no oráculo como o m10_quest_x1). Ponto de partida: `exe/spells.ts spellApplyPorted` (os `case` que ainda vão ao gancho
  `spellApply` do motor antigo) e `port_status.py next --root 0x519db8 --n 15`.
- **Armadilhas do MapRec** (m76, m93; meta loadcmp com MapRec 46/46): ver "Itens 2 e 3 da fila nova" acima e `notes/carregador.md` "Lote 3c".
- Também útil antes da 8b: mais episódios longos do oráculo em outras missões (item 4 da F2 no PLANO: "tickcmp livre ≥ 99 % em ≥ 6
  missões"), porque hoje todos os episódios são das missões 10 e 20.

# Atualização (2026-11-06): 8b lote B — a explosão da Fireball e a Wall of Fire (portadas e provadas; ainda NÃO ligadas no jogo)
- Portadas: SpellArea_ApplyAll 0x518833 (modo 0 do 0x517cfe), a cópia 0x51e5db e o ramo da Fireball de 0x518681 (dano B ÷ lado²
  do alvo), Map_StructureAtCell 0x552079, SpellArea_Wall 0x5182b6 + SpellArea_DirTransform 0x517ec3 (tabelas 0x5f8400 reta/0x5f84a8
  diagonal lidas do exe).
- Prova: pares sintéticos `synth_spells.py --scene fire` (pasta `refs/oracle/pairs/synth_m10_fire`: Fireball e Wall of Fire no chão
  em t=200 da m10_mage_s102). exe_spells: 0x518833 3/3 (+1 em gancho: a explosão pega uma estrutura, #94), 0x518681 248/248,
  0x51e65b 11/11, 0x517cfe 82/82, 0x518024 2/2, 0x552079 36/36. Duas correções do arnês: a carga da área da Fireball entra com a
  vtable Effect_DirectDamage (0x51e5db não a lê, e sem ela o arnês não lia o dano), e as conferências de dano usam a experiência
  portada (exe/xp.ts), porque a cena sobe o nível do mago (+0x96 +1 em t=235). O replay do fnprobe (`--verify 10`) deu 9 de 97
  diferentes (reads/writes de 0x518833/0x51e65b e o edx de 0x518681), provavelmente o heap da morte/cliente fora do estado gravado; os
  pares em si são o que o original fez.
- Spell_Apply da Fireball/Wall of Fire (`spellApplyPorted`: dano com distribuição 3/4): com a porta liberada, os 6 pares batem (6/6),
  **mas fica no gancho do motor antigo**. No jogo, a explosão chegaria a estrutura (#94: 0x5201b2) e a objeto do mapa (árvore) na
  célula, e o passo da lista (0x52c279, `world.ts` ~1759) não tem rede para NotPorted. Liga-se junto com o #94.
- Importação das áreas: o despejo (`dump_ticks.py`) agora traz a carga +0x48 da SpellArea, e `spellObjsFromOrig` lê o modo +8,
  +0x4c..+0x4f e +0x50. Antes o modo vinha 0, e o m10_troll_chase caía em NotPorted 0x518833 (as áreas lá são o Darkness do morcego,
  modo 1, raio 4; não há Fireball nesse episódio).
- Medida (tick_compare): `scan` do nosso lado = `sightOf` (o +0xa5 do original já tem o Light/Darkness, 0x51d175), e os bits de efeito
  com a mesma máscara nos dois lados (+ Darkness/Light 0x4000/0x8000). Antes, os dois davam uma falsa divergência em T=2910 do
  m10_troll_chase, com o +0xa4 do herói (1280) igual ao do original.
- Medidas: **m10_troll_chase** (antes NotPorted) reancorada 97,5 %, livre **nenhuma** divergência; **m10_troll_chase_w** 98,3 %, livre
  **nenhuma**. As outras 7 continuam sem divergência (tickcmp --all 100/100/100; quest 99,4, troll 99,5, hydun 98,9, ogre 97,9).
  Golden 79,99 % (CI ok), loadcmp 46/46 `--no-map` e 44/46 com MapRec, test:sim, test:script 49/49 e typecheck verdes.
- Próximo da 8b: o #94 (dano em estrutura 0x5201b2 e objeto do mapa em 0x518681) → liberar a Fireball/Wall of Fire no
  `spellApplyPorted`; depois Blizzard (modo 2, 0x51806c), Wall of Earth, Teleport, Summon, Animate Dead e Drain Life.
- **Correção no mesmo dia**: a "estrutura" de Map_StructureAtCell (0x552079, ocupação +8) é a **unidade grande** nas células que ela
  cobre além da dela (o par t=239 é o monstro 0x12baa668, vtable 0x5d0eb0, de lado 3). O 0x518833 agora chama 0x518681 nela, e ela
  leva a explosão uma vez por célula, com o dano B ÷ lado². Pares 0x518833 **4/4** (sem gancho). O prédio fica na ocupação +0xc
  (`CellStructRec`, 0x559bc9) e continua NotPorted: no Effect_DirectDamage, vtable+0x2c = 0 e +0x34 ≠ 0 levam a 0x5201b2
  (dano = +0x13 + Rand(+0x14) − 5 na vida +0x42 do prédio, só com +0x44 ≠ 0; com o dano ≥ vida, tira da lista [0x6044c4]+0x7c+0x10
  o que estiver na posição dele). Faltam as vtables do prédio (+0x1c, +0x20, +0x2c, +0x34) e os pares de uma Fireball num prédio.
  **É o que falta para ligar a Fireball/Wall of Fire no `spellApplyPorted`.**
- **Prédio, medido no Unicorn (m10_mage_s102, tique 1; sonda de rascunho fora do git)**: os 16 prédios da m10 têm vtable 0x5d1268
  (um 0x5d1228), **vida +0x42 e máxima +0x44** (casas 100/100, um de 500/500, alguns 0/100 ou 0/0). Vtable 0x5d1268: +0x1c 0x541fe0,
  +0x20 0x541ff0, +0x2c 0x542010, +0x34 0x543390 (0x5d1228: igual, salvo +0x54 0x520137 × 0x520853). Ou seja, **a Fireball do original
  danifica e destrói prédios**. O nosso motor só guarda a vida dos prédios para o script (`mission/host.ts` `buildingHp`, "Health of
  building"), e o espelho tem `CellStructRec.f42` como a "máscara dos jogadores" do 0x55b507. Conferir isso antes do lote, porque no
  objeto do prédio o +0x42 é a vida.
  Lote do prédio (próximo da 8b): espelhar o prédio (vtable, +0x42/+0x44, lista [0x6044c4]+0x7c+0x10), portar 0x5201b2 e as
  entradas da vtable, ligar o `buildingHp` do script à vida do espelho, gravar pares de uma Fireball num prédio (`synth_spells.py
  --scene fire`, alvo na célula de um prédio) e só então liberar distribuição 3/4 no `spellApplyPorted`. O desenho do prédio
  destruído no cliente (0x504b1d) é à parte.

# Atualização (2026-11-06): armadilhas do MapRec — loadcmp com MapRec 44 → **46/46**
- Portadas: 0x55ba36 (a armadilha no registro de ocupação da célula: cria com 0x5508a0, copia, grava e reaplica a máscara; 0 se a
  célula já tinha armadilha ou tem o bit 1 de mapa+0x20000) e 0x55b978 (os 6 bytes em +0x34: magia, poder, ponto 1, ponto 2),
  Unit_TeleportTo 0x55a96c (+ Unit_CanPlaceAt 0x55a928, Unit_SetPosition 0x54fbf7; para e fica em Stand ground pelo 0x56dba1 do
  mundo de mapa+0x58d80; Server_Event é stub). A carga (o trecho de 0x564072: entrada do bloco 9 com célula ≠ (0,0) e modo < 4) está
  em `World.exeAddMapTraps`, que entra na base do MapRec; o "Set trap" do script (0x57847e: [magia, poder, origem, destino], ou o
  gatilho duas vezes se a origem x é 0) está em `World.exeSetTrap`. O `mission/host.setTrap` e o laço do `setup.ts` não usam mais o
  `world.addTrap`/`stepTraps` do motor antigo (fica só para saves antigos e testes).
- Prova: pares sintéticos `tools/re/oracle/synth_traps.py` (m10_start_s1, t=60: dois teleportes no caminho do herói;
  `refs/oracle/pairs/synth_m10_trap`): 0x55ba36 3/3, 0x55b978 3/3, 0x55a96c 12/12, 0x55a928 12/12, 0x54fbf7 6/6, 0x5503af 23/23;
  replay do fnprobe IDÊNTICO (42 chamadas).
- **PONTE**: a armadilha de magia (m76: Fireball/Ice Missile...) vai a 0x4f0832 → o conjurador 0x4f06ac (uma unidade de 0x208 bytes na
  lista +0x2c do mundo, livro 0x53a600, magia 0x51906d, poder em +0xa8, mind 0x1e, ação 0xd/0xe), que não está portado. O
  `WorldRec.trapCast` lança pelo motor antigo (`castFromPoint` do ponto 1 na unidade, com o poder da armadilha). Antes, as armadilhas
  de magia eram ignoradas.
- Mudança de comportamento, com evidência: no exe a armadilha dispara só para quem entra na célula dela (0x5503af), e não na zona
  de ±1 célula do motor antigo (estimativa). Ela também não entra na lista [0x6044c4]+0x7c+0x10 que o 0x57a47d percorre, então o
  gancho `traps` do pensamento (o sorteio 0x57a409 por armadilha) não sorteia mais por elas. Testes: missions_90s conta as armadilhas
  pelo MapRec (`exeTrapCount`) e, na m96, espera a unidade 6 (jogador 7, só de passagem) sair de (56,72) antes de pôr o herói no
  gatilho; missions_druids (m53) confere o registro em (15,121) (`exeTrapAt`).
- Medidas: loadcmp `--no-map` 46/46 e **com MapRec 46/46** (antes 44/46: m76, m93); as 9 corridas livres sem divergência; golden
  79,99 % (CI ok); test:sim, test:script 49/49 e typecheck verdes.
- Falta das armadilhas: o conjurador 0x4f06ac e família (0x50dc2b, 0x53a600, 0x51906d, 0x519466, 0x51c29e) no lugar da ponte; e a
  lista +0x10 do 0x57a47d (os objetos que lançam magia em quem chega perto: 0x57a307 escolhe o alvo), hoje o gancho `traps` sem uso.

# Item 4 da F2 (episódios desde a carga em ≥ 6 missões) — investigado, NÃO feito: falta o herói no oráculo
- **Sem herói o mundo dorme**: `load_mission.load(30)` seguido de `o.tick()` roda (200 tiques em 0,6 s; 124 → 117 unidades, o
  script tira algumas), mas nenhuma vida muda. Os grupos só acordam perto de jogador humano (0x55b5f1 e as máscaras dos humanos), e o
  despejo da carga não tem herói, porque o cliente o junta depois de 0x4eb715. Um episódio "desde a carga" só com o load_mission não
  exercita combate, magia nem grupos. Sonda de rascunho fora do git.
- **Saves de começo de missão** (`refs/original/saves/index.json`, tela `mission_hud`): só m10_start/m10_mage, m20_start/m20_mage e
  m103_start (este só com o remendo de heróis especiais). Há saves de cidade nos estágios 30 (Kaarg: m30/m31), 50, 60 (druidas:
  m60/m70), 100/103 e 110. Os episódios do m10/m20 vieram do `dump_state.py` (jogo real pelo harness, imagem no tique 0) e os do
  troll_chase do espelho (`tools/refcap/mirror/to_oracle.py`).
- Caminhos, do mais barato ao mais caro:
  1. **Jogo real** (uma instância, a trava `scratch/refcap.lock`; hoje o espelho a usa): entrar na missão a partir do save de cidade,
     salvar o `mission_hud` (como `m20_start` foi derivado via `m20_town`) e gravar o tique 0 com `dump_state.py` ou com o espelho
     (`mirror.py --state ...` + `to_oracle.py`). Depois, um roteiro de ordens por missão no oráculo (como o m10_quest_x1), o
     `dump_ticks.py` e `free_run.mts`. Missões candidatas pelos saves: 30, 31, 60, 70, 103, 110.
  2. **A junção do herói no oráculo** (o "lote 5" de notes/carregador.md): depois do `load_mission`, chamar o tratador do servidor que
     cria o herói do jogador. O candidato é 0x4f254b (1835 bytes; chama Human_CreateByName 0x5143e4, Hero_InitSkills 0x514f59, a
     colocação 0x54f9b9 e Server_Event; chamado por Server_PacketDispatcher 0x4f515d, 0x4f856a e 0x4ebd5f), com os dados do personagem
     que o cliente manda. Isso abre as 46 missões sem jogo real, e no nosso lado é o mesmo passo de "criar o herói pelo exe" (F2 item 2).
- Nada no git mudou por este item.

# Item 4 da F2: a junção do herói no oráculo FEITA; episódios desde a carga em 6 missões; o script do oráculo ainda incompleto
- **Junção** (`tools/re/oracle/join_episode.py`), feita como o cliente:
  1. o Igles de partida nova da imagem m10_start_s1 é serializado pelo próprio exe (0x4e9e97, a ficha .a2c de 296 bytes; só grava com
     [0x6044c4]+0x74 ≠ 0, posto só na chamada; vai para `refs/oracle/heroes/igles_m10.a2c`);
  2. `load_mission.load(N)`;
  3. o pacote 0xbe (+5 jogador, +9 tipo, +10 tamanho, +0xe a ficha: o 0x41c6b5 do cliente) e o pacote 4 (entrar: 0x4f1d9c → 0x4f2c83,
     ponto de entrada sorteado da lista +0xc0).
  [est] Com servidor+0x1a8 = 0 (o que a carga da campanha deixa), o caso 0xbe não desserializa e cria o personagem de reserva
  (0x4f254b, 0x19 em tudo: corpo 25, vida 75). O +0x1a8 é uma escolha da interface (0x46e/0x65, 0x44d135) e aqui vale 1 só no tique do
  0xbe. Resultado: o herói entra com 142 de vida e corpo 40, no ponto de entrada (m30: (12,14), o `heroEntry` do script).
  O roteiro é decidido no oráculo a cada 16 tiques (atacar o inimigo vivo mais perto, ou um monstro) e gravado. Sem imagem `<id>_t0`
  (o Unicorn depois da carga não se salva como imagem), o fnprobe não roda nesses episódios.
- **Episódios** (2400 tiques cada, `refs/`): m30_join, m31_join, m50_join, m60_join, m70_join, m110_join. Os de m30/m70/m110 passam de
  512 MB descompactados: `free_run.mts` e `tick_compare.mts` agora leem o .jsonl.gz em linhas (`gzLines`).
- **Correções com evidência**:
  - (1) `import_state.worldFromState` não roda o 1.º ciclo do script quando a base é desde a carga (`from_load`): o tique 0 é 2
    tiques depois da carga, antes do 1.º pensamento (os gatilhos "Start" do original andam no T=4). Antes, a m30/50/60/70 divergia
    no T=4 (o andar dos grupos do "Start" sumia).
  - (2) O tickcmp lê o comando do grupo nosso do registro do exe ([[unidade+0x70]+0x3c]+0x20, como o lado original), não de
    `groupState.cmd12`, que só a guarda da carga escreve.
  - O tickcmp --all, as 6 longas e o troll_chase continuam sem divergência; golden CI ok; test:sim e test:script verdes.
- **1.ª divergência na corrida livre** (modo importado):

  | episódio | 1.ª divergência |
  |---|---|
  | m30 | T=20, `dip 4→1` (o original entra em guerra) |
  | m31 | T=463, vida do 24708 (48 × 50) |
  | m50 | T=20, o 24619 anda no original |
  | m60 | T=99, o herói fica sem alvo no original |
  | m70 | T=20, rng e `dip 1↔6` = 2 (aliança no original) |
  | m110 | T=4, o caminho e o rumo do herói |

  O modo carregador diverge antes (o tipo/regeneração de mana do herói, os rumos sorteados).
- **Bloqueio: o script do oráculo não vê o herói.** No oráculo da m30, a lista de valores calculados do script ([0x66832c]+0xeaac,
  0x574899) tem só 18 valores, os sem referência especial (≥ 10001 no JSON; faixas 8000/9000 do .alm). Nenhum valor que cita o herói
  é calculado (gancho em 0x577268: só "From son to elder" por ciclo). O carregador do script (0x562745) roda dentro do Server_StartMap
  (g_4e0000.c:8297), antes de qualquer herói. Ou o jogo real resolve as especiais depois (passo de entrada que a minha junção não
  reproduz; o 0x4f1d9c roda e não resolve), ou os valores com especial vão para outra estrutura. Enquanto isso não fechar, os
  gatilhos do script que dependem do herói nunca disparam no oráculo, e as divergências do T=20 podem ser artefato. Próximo passo:
  achar onde o exe liga as referências 8000/9000 a unidades. Pistas: o laço da carga dos checks em g_560000.c ~1900–2000 (`local_154`,
  `local_130 = 0` → "Failed to create check"), 0x560d22 (procura no mapa +0xeab0 por +0x60/+0x68) e o resto do 0x562745.
- **Testado e desfeito** (no runtime do script, sem commit):
  - (a) valores com especial pendente valendo 0: quebra a kaarg (o "Elder to knight" dispara antes do "Elder to hero");
  - (b) calcular todos os valores no começo do ciclo, antes dos gatilhos, como o 0x57485b faz (0x574899 → 0x574ba1): bate com o C,
    mas quebra as missões 70/80/90 do test:sim de um jeito que não é só tempo. Precisa de estudo antes de ligar.

# Passo 1 do coordenador (a rotina das referências especiais): achada no C; a confirmação no jogo real ficou bloqueada (1.º plano)
- **A rotina**: as referências especiais são resolvidas NA CARGA DO SCRIPT, não depois. O carregador do mapa 0x5606aa chama as
  unidades (0x561bf9), o script (0x562745, param 1; o Server_StartMap chama via 0x4ec732 com param 0) e as armadilhas (0x564072).
  Cada referência de unidade passa por 0x562274:
  - < 10001: unidade do mapa (0x565080);
  - 10001..11000: 0x562518(id − 10001), que só no servidor local (+0x74 = 0) pega o 1.º jogador humano (0x53b930) COM herói (+0x38)
    e procura na lista dele (+0x24), depois em [0x68d2dc]+4, a unidade com `+0x14c − 0x15 == n` (o herói tem n = 0);
  - acima disso: 0x56236c (por nome).
  Sem a unidade, "Can't resolve hero %d", e o check não é criado. Na lista calculada (+0xeaac) ficam só os que resolveram; o
  0x574899 calcula cada um (0x574955) se +0x58 = 0.
- **O que isso explica**: na minha junção, o herói entra DEPOIS do Server_StartMap, então todo check com o herói ou o Igles é
  descartado (m30: 18 de ~37 na lista). No jogo real, o herói (e o grupo: Igles 10002, Dina 10003, pelo índice +0x14c) já está no
  jogador antes da carga do mapa. Já registrado em sessões anteriores no jogo real: `build_m20.py` ("as missões 30+ derivadas de saves
  sem Igles falham: Can't resolve hero 10002 + caixa de erro") e `build_m103.py` (o remendo `sub ecx,0x2711` → `xor ecx,ecx` em
  0x5622e4, para todo especial resolver no herói).
- **Falta**: a ordem real dos pacotes da entrada (quem cria o jogador humano e quando chega o 0xbe, em relação ao Server_StartMap).
  Logo depois do init (0x4eb356) não há jogador 1 (0x4f3ba9(1) = 0). O candidato a criá-lo é o caso 2 do despachante (0x4f0cbe, nome
  do jogador).
- **Sonda no jogo real** (`tools/refcap/original/join_order.py`: cópia a2_lab, janela, trava; cavernas de 5 bytes no despachante
  0x4f515d e na entrada de 0x4eb715/0x5606aa/0x562745; lê a lista +0xeaac depois): 3 tentativas com o `m20_town`, e o harness não
  conseguiu pôr a janela do jogo em 1.º plano (`input._guard` aborta a entrada; na 3.ª nenhum pacote foi tratado, então o portão não
  entrou). Jogo fechado e trava solta. **Precisa do desktop livre para o jogo ficar em 1.º plano.** A m30 em si não entra a partir
  dos saves de cidade que temos (sem o Igles no grupo, a carga do script para com a caixa de erro); para ela, a sonda serve na m20
  e mostra a ordem.
- **Próximo, depois da ordem real**: no `join_episode.py`, criar o jogador e juntar o herói (e o Igles, para a m30+) antes do
  Server_StartMap, no lugar do 0xbe depois da carga; regravar os 6 episódios; conferir o tique 0 com o do jogo real.

# Item 4: a junção refeita na ordem do jogo; provada por equivalência na m10/m20 (sem o jogo real)
- **A ordem do jogo** (pelo C do cliente):
  - O servidor da campanha PERSISTE entre as missões.
  - No fim de cada missão (mensagem 0x41d, g_480000.c ~2891), o cliente chama 0x4ebd5f (refaz o jogador: +0x40/+0x41 = 0) e
    `Server_InnNpcCreate(var 0x300 = estágio, o grupo)`, que cria os companheiros: o template é NPC × 10 + 10000, mais a variante do
    estágio NPC × 10 + 9998 + estágio/10, e o índice +0x14c recebe o NPC (Igles 22 → 0x16, Dina 23).
  - Na missão seguinte, o Server_StartMap 0x4eb715 roda NO MESMO servidor (0x48c8a3), e só depois vem o pacote 4 (0x41c50d).
  - A carga do script (0x5606aa → 0x562745) encontra o herói e o grupo já no jogador e resolve as especiais (0x562274 → 0x562518).
- **`join_episode.py`** agora faz exatamente isso no servidor da imagem m10_start_s1: 0x4ebd5f, InnNpcCreate com os companheiros que
  o script cita (m30: Igles; m50/m70: Igles e Dina; m60: Dina), StartMap e o pacote 4. A ficha .a2c e o pacote 0xbe saíram.
  Na m30: herói em (12,14) (o `heroEntry`), Igles (id 2, índice 0x16, vida 158) em (11,17), **33 valores do script calculados = os
  40 do JSON menos os 7 constantes** (FALSE, 1, 2, 3, 4, 10, que não entram na lista). Antes eram 18.
  Correção da nota anterior: os ids que faltam na lista da m10 real (1, 3, 5, 6, 7) são constantes, não valores do Igles.
- **Provado por equivalência** (sem a sonda no jogo real): a mesma sequência na imagem m10_start_s1 com "10.alm" e na m20_start_s203
  com "20.alm" dá a MESMA tabela de valores do script dos saves gravados no jogo real (m10: 15, m20: 13; ids, tipos e os 0x30 bytes
  de parâmetros) e o herói na mesma célula (m10 (11,41), m20 (41,67)). Depois de 19 tiques, as diferenças com o tique 0 dos saves
  são só sorteios (o rumo do olhar em volta; 2 unidades de patrulha na m20): a carga semeia pelo relógio, e o save real foi gravado
  com t16 = 21 e o rng do harness. As corridas livres antigas não mudam (o código do sim não mudou).
- **Episódios regravados**: m30, m31, m50, m60, m70, m110 (2400 tiques). 1.ª divergência na corrida livre (modo importado):

  | episódio | 1.ª divergência |
  |---|---|
  | m30 | T=240, caminho do 24699 (`walk_goal`) |
  | m31 | T=450, vida do 24708 (52 × 48) |
  | m50 | T=355, ação do herói (3 × 0) |
  | m60 | T=13, rng |
  | m70 | T=21, ação/rumo de 24694–24696 |
  | m110 | T=5, o caminho dinâmico do herói (`fy`) e a magia de 24695 |

  As do T=20 (m30, m50) eram artefato das especiais sem resolver.

# Item 4, divergências 1 e 2 corrigidas (C + oráculo): o "Suspend group" e a ordem da lista na entrada nova
- **"Suspend group"** (instantâneo 39 → 0x5781a7): o exe só faz `[[grupo]+0x3c]+0x48 = 0` (tira o "sempre acordado"). As unidades
  NÃO param: o 24695 (grupo 1 da m110), suspenso no 1.º ciclo, lança o Shield no pensamento do T=5 (gancho de escrita na IA+8 no
  oráculo: 0x56ff4d → AI_PlayerThink → AI_GroupThink 0x5700f3 → 0x5728fa → AI_Idle → AI_IdleAlt → AI_IdleCasterSupport → AI_CasterShield
  → AI_CastAtTarget). O `host.suspendGroup` congelava as unidades (`u.suspended` + "none"); agora chama `World.exeSuspendGroup`
  (+0x48 = 0 no registro do grupo; `exeAsleepGroups` vale para o registro criado depois e vai no save). O teste da m110 confere o
  +0x48, com o motivo anotado.
- **Ordem da lista das unidades** ([0x68d2dc]+4): numa entrada nova, o herói vai DEPOIS das unidades do mapa (0x4f2c83 → 0x52b22a no
  pacote 4; m110_join: herói em 259 de 260). A regra "herói à frente" do `exeSyncWorld` vem dos saves (m10/m20, golden). Agora há
  `World.heroListFront` (padrão true = a regra do save), e o estado importado desde a carga usa a ordem do despejo. Tirar a regra
  de todo mundo derruba o golden de 79,43 % para 73,32 %, porque ele é de saves. [est] A entrada nova do nosso jogo ainda segue a
  regra do save (follow-up: separar a entrada nova da carga de save no `buildMission`).
- Medidas: as 9 corridas antigas sem divergência; golden 79,99 % (CI ok); loadcmp 46/46; test:sim e test:script verdes.
  1.ª divergência livre:

  | episódio | antes | agora |
  |---|---|---|
  | m30 | T=240 | **T=1076** |
  | m31 | T=450 | **T=997** |
  | m50 | T=355 | **T=834** |
  | m60 | T=13 | T=13 (rng) |
  | m70 | T=21 | T=21 |
  | m110 | T=5 | T=5, agora só a perseguição do 24909/24910: o AI_CasterOffensiveSpell lança no 24893 fora do alcance; no nosso, a máquina põe a ação 1 mas o `unitActionChase` (0x56ea52) não monta o caminho, nem nos tiques seguintes — a próxima a ver |

# Próximo bloco (perseguição da m110): o livro na importação corrigido; a porta do 0x57a769 achada, mas desfeita (quebra a m103)
- **A causa da m110 T=5** (24909/24910 perseguindo no original, parados no nosso) tem duas partes:
  1. **O livro da importação**: o `exeSyncBook` refazia a instância do livro pelo poder atual de quem lança (sk 100, mind 63 →
     alcance +4: Stone Missile 11, e não os 7 do exe). O exe guarda a instância de quando o livro nasceu. **Corrigido**: o
     `import_state` passa a instância do despejo como `keep` (+9 alcance, +0xe, +0xf e +0x10 quando há), e o `bookApplyKeep` deixa
     o +0x10 calculado se o despejo não o traz. O `tools/refcap/diff/export_state.py` (não versionado; mudança local) agora lê também
     o +0x10. Com isso o 24910 bate.
  2. **AI_CasterOffensiveSpell 0x57a769 NÃO está portado**: ele fica num gancho do motor antigo (`casterOffensiveSpell` →
     `pickOffensive`). O exe (C lido, 444 bytes): com Mind (+0x88) < 60, ou o sorteio 0..99 (0x57afd0, sítio 0x57a7b8) acima de 29,
     monta a lista das magias do livro 1..28 com custo (+0xc) ≤ mana (+0x9a) e +0xa = 0, sorteia (sítio 0x57a862; índice além = a
     última; lista vazia = nada) e chama AI_CastAtTarget (IA+0x60 = 1); senão chama AI_Task_Attack, que reentra nele. Os sorteios
     do oráculo no T=5 da m110 (ganchos em Rand_Inclusive/Rand_One/0x57afc0/0x57afd0/0x57aff0) dão a mesma sequência de sítios
     até a escolha da magia; o exe chama o 0x57a769 para 18 conjuradores (24895–24912; o 24905 duas vezes, pela reentrada).
     **A porta literal leva a m110 do T=5 ao T=14** (rng) e deixa as 9 corridas antigas, o golden (79,99 %) e o loadcmp iguais.
     Mas quebra o test:sim na m103 ("Igles busca a pedra e a cabeça"): o Igles fica com a ação 0x1b (grupo dormindo) por centenas de
     tiques com a ordem de coletar, e não pega a cabeça. Com o gancho antigo, passa. Ajustes de cenário (desocupar o saco, "hold",
     tirar a pedra e o veneno) não resolveram. **Desfeita até achar por que o grupo do Igles dorme**: o +0x45 do grupo, escrito pelo
     0x55b5f1; a ação 0x1b vem do despachante com mundo+0xbbe8 = 0 e tipo+0x45 = 0. A porta está pronta para refazer: texto acima.
- Bateria verde com a correção do livro: 9 corridas sem divergência, golden 79,99 %, loadcmp 46/46, test:sim, test:script.
  Episódios regravados (o despejo com o +0x10 do livro); 1.ª divergência: m30 T=1076, m31 T=997, m50 T=834, m60 T=13, m70 T=21,
  m110 T=5.

# A porta do 0x57a769: a m103 resolvida (cenário); falta o Summon. Patch guardado, NÃO aplicado
- **(a)** `tools/refcap/diff/export_state.py` no git (49bdc17): só código, sem dado do jogo nem caminho do GOG. Ele importa o
  `original_episode`, o `orig_mem` e o `orig_trace`, que também estão fora do git (a pasta `tools/refcap/diff` tem ~20 arquivos fora).
- **(b) m103 "Igles busca a pedra e a cabeça"**: o grupo do Igles NÃO dorme. A ação 0x1b só aparece enquanto ele está petrificado; no
  fim, o +0x45 do grupo = 1. Ele não coleta porque a célula do saco (12,112) está coberta pela pegada 2×2 de um monstro de lado 2
  (tipo 66, jogador 7), parado atacando a 101: registro de ocupação +4 dele, legítimo (está no centro de (12,111)). Com a escolha de
  magia do exe as brigas mudam de lugar; nada indica que o exe deixaria a célula livre. O cenário passou a afastar quem cobre a célula
  do saco pela pegada (o teste é do fluxo do script), e a m9x passa (531 ok). O cenário no oráculo não foi montado: com essa causa
  (pegada legítima), a pergunta "o grupo dorme?" já se respondeu no próprio estado. Se quiser a prova no original, o roteiro do
  teste tem teleportes e mortes forçadas que o oráculo não tem.
- **ai.ts "giro de 180° antes de lançar"**: o `suspended` do motor antigo não desliga o pensamento portado, e o AI_CasterOffensiveSpell
  dava ao lich a tarefa de magia por conta própria (9 × 2 tiques). O teste passou o lich para o jogador 1, para medir só o giro da ordem.
- **Falta: necro.ts "druida inimigo invoca em combate"**. O gancho antigo lançava o Summon EM SI MESMO (`s.kind === "summon" ? r : t`).
  O C do 0x57a769 passa sempre o alvo (o inimigo) ao AI_CastAtTarget, e o Summon tem alcance 0 e é "Caster Only": o druida
  persegue e não lança em 40 s. O que o exe faz depende do alcance da instância do Summon (Spell_Instance) e do caso Summon de
  Spell_Apply 0x519db8 (não portado). Precisa de cenário sintético no oráculo (synth_spells: um conjurador de IA com só o Summon
  no livro e um inimigo perto, olhando a IA+0x14 e se ele lança).
- **Patch** (porta + os 3 ajustes de teste, 112 linhas):
  `side-session-notes/local_c595edc7-3cc5-4c16-8649-e63ff20be6a9/porta-0x57a769.patch`
  (`git apply` na raiz do repo). Com ele, as 9 corridas antigas seguem sem divergência, o golden fica em 79,99 % e a m110 vai do
  T=5 ao T=14; o único vermelho é o necro.ts acima. A árvore ficou no HEAD (bateria verde).

# A porta do AI_CasterOffensiveSpell 0x57a769 RELIGADA (com o Summon resolvido pelo oráculo)
- **Summon no exe** (cenário sintético, imagem m10_mage_s102; sonda de rascunho fora do git): um monstro com só o Summon no livro
  (0x53a600, 0x51906d, 0x51c29e), mana 1000, vida 30000, bit de livro em +0x4c, posto a 3 células da maga (Unit_TeleportTo).
  O 0x57a769 escolhe o Summon e o põe no ALVO INIMIGO (IA+8 = 8, IA+0x28 = a maga), com IA+0x14 = 0 (o alcance da magia, "Caster
  Only"). Ele é chamado uma vez em 640 tiques; o despachante 0x56ebc0 nunca acha o alvo ao alcance, e o monstro persegue e depois
  bate corpo a corpo (tarefas 5/6). Em 40 s não invoca nem gasta mana. A porta literal (sem o caso especial "Summon em si mesmo" do
  gancho antigo) faz o mesmo. O teste `necro.ts` passou a esperar isso, com o motivo anotado.
- Os outros dois ajustes de teste (m103: afastar quem cobre a célula do saco pela pegada; ai.ts: o lich do lado do jogador 1) são
  os da nota anterior.
- Bateria verde: 9 corridas sem divergência, golden 79,99 % (CI ok), loadcmp 46/46, test:sim, test:script. Corrida livre: m30 T=1076,
  m31 T=997, m50 T=834, m60 T=13, m70 T=21, **m110 T=5 → T=14** (rng).

# As dependências do export_state.py no git (passo 2 do coordenador)
- Lidos inteiros os 19 arquivos de `tools/refcap/diff` fora do git e os 2 de `tools/refcap/trace` que o export_state importa
  (`orig_mem.py`, `orig_trace.py`). Todos são código ou configuração da ferramenta, sem dado do jogo. O `causes.json` é a tabela de
  causas nomeadas do relatório do golden (texto nosso). Os caminhos absolutos que aparecem são das cópias de execução em
  `C:\Users\TALES K\Games\` (como em ~25 arquivos de `tools/` já no git). O `make_diff_runtime.py` cita "GOG" só em texto
  ("o GOG nunca é tocado", "allods2.exe GOG"), sem caminho.
- **Mudança local antes do commit**: a docstring do `orig_mem.py` trazia o caminho da instalação original como aviso ("nunca em
  C:\GOG Games"). Agora diz "nunca na instalação original". É o único caminho do GOG que havia nesses 21 arquivos.
- **No git**: `tools/refcap/diff/{causes.json, gen_script, golden_compare.mts, golden_ingest, golden_rerecord, golden_run.mjs,
  golden_worker.mts, group_episodes, levers_audio, levers_probe, make_diff_runtime, original_episode, rand_ablate, rand_sites,
  run_pair, show_window, test_randlog, tile_speed, vclock}` e `tools/refcap/trace/{orig_mem, orig_trace}.py`. Com isso, o
  export_state, o original_episode e o run_pair importam a partir de um clone limpo.
- **Ficaram de fora** (outra pasta, não fazem parte do pedido nem foram auditados): dependências de 2 dos arquivos commitados que
  continuam fora do git, então eles NÃO importam a partir de um clone limpo:
  - `make_diff_runtime.py` importa `tools/refcap/trace/make_lab_runtime.py`;
  - `levers_audio.py` importa `tools/refcap/original/{audio_hook, make_audio_runtime, build_m103, build_m110}.py`;
  - `levers_probe.py` importa `tools/refcap/original/{build_m103, build_m110}.py`.
  Também ficou de fora o resto de `tools/refcap` não versionado (hit_regions/*.json, overlay/, original/ e trace/ restantes), de
  outras frentes.
- Nada do sim mudou (a bateria do 89af147 vale; typecheck refeito).

# m110 T=14 → T=27: a Blizzard/Acid Stream do exe (0x51806c), o texto do efeito exato e a ação do grupo suspenso
- **T=14** (rng): os sorteios 0x51814a/0x51815c (a célula do passo da Blizzard) saíam no T=14 no nosso e no T=15 no original. A
  Blizzard ainda era o motor antigo (`stepAreas`, pulso estimado). **Portados**: Spell_AreaProgressive 0x51806c (modo 2: um passo a
  cada 3 tiques por +0x50; Blizzard 32 células sorteadas em ±2; Acid Stream 6 passos pelas tabelas 0x5f8550/0x5f8928 lidas do exe, na
  direção +0x4e por SpellArea_DirTransform), 0x54fca8 (a carga vai à célula, presa a 8..lado−9; só pulsa se não foi presa) e 0x517e80
  (embutida). O `spellApplyPorted` passou a cobrir a distribuição 5 (o ramo de Spell_Apply que monta a área de modo 2 já estava
  portado). Apresentação: `clientAreaPulse` (o 0x504524) faz o "blast" e, na Blizzard, o `onAreaCells` das alavancas, como o motor
  antigo. **PONTE (#94)**: o objeto do mapa da célula (o prédio, ocupação +0xc) vai ao gancho `areaHitObject`, que no mundo não faz nada
  (o dano 0x5201b2 é do lote do prédio); sem gancho, NotPorted 0x5201b2. Vtables do prédio (0x5d1268/0x5d1228): +0x2c 0x542010 → 0,
  +0x34 0x543390 → 1 (lidas do exe).
  Prova: `synth_spells.py --scene bliz` (pasta `refs/oracle/pairs/synth_m10_bliz`: Blizzard e Acid Stream no alvo e no chão, poder
  0..255): 0x51806c 310/310 (+4 em gancho: o prédio), 0x54fca8 146/146, 0x519db8 12/12, 0x517cfe 102/102, 0x518681 404/404,
  0x51e65b 12/12 (+4 no prédio). O arnês do 0x51806c pega o mapa pelo objeto da carga (+0x48 → +0x10 → +8) quando o [0x670e48] não
  foi lido (todas as células na borda).
- **T=16** (`absorb` do 24890: 7 × 12): a Stone Curse do 24796. O texto do efeito em data.bin é `"absorbtion=+5:duration 8,defence=-20:
  duration 8"` COM as aspas (lido na definição +0x1c no oráculo). O 0x51e8fa do exe não acha o nome `"absorbtion` e o efeito fica
  sem tipo (+0x3c = 0, +0x40 = 0); o nosso `spells.json` tirava as aspas (`derive.py`: `strip('"')`) e o efeito somava 5 na absorção.
  Correção: o `derive.py` (fora do git, `/tools/data/` no .gitignore) grava também `effectsRaw` (o texto exato; só a Stone Curse
  difere), e o `bookSpellRec` usa `effectsRaw ?? effects`. Os outros 5 arquivos que o derive.py gera saíram iguais byte a byte.
  **Quem tiver outro clone precisa regerar o `game/public/data/spells.json`** (`tools/data/derive.py`).
- **T=21** (`act` 13 × 27 em 8 lançadores do grupo suspenso): artefato da medida. O tickcmp punha 27 em toda unidade de grupo
  dormindo (regra do motor antigo); o despachante 0x56dca2 portado só põe 0x1b com a sub-ação IA+9 = 0, e no original os lançadores
  terminam a magia com a ação 0xd (act_cnt 6..1). Agora a medida é o `act` do registro.
- Medidas: as 9 corridas antigas sem divergência; golden 79,99 % (CI ok); loadcmp 46/46 (com e sem MapRec); test:sim, test:script
  49/49 e typecheck verdes. Corrida livre: m30 T=1076, m31 T=997, m50 T=834, m60 T=13, m70 T=21, **m110 T=14 → T=27**
  (`act` do 24910: 13 × 3).
- **T=27** (`act` do druida 24910: 13 × 3): no exe, o "Druid_Male2" (tipo 100) tem a arma do modelo "Wood Shaman Staff
  {castSpell=Ice_Missile:5}" em +0x74, com a magia +0x84 (Ice Missile, alcance 7). Gancho de escrita no oráculo: o despachante põe o
  golpe (ação 3, 0x56e8c3) e a máquina 0x50f12c (0x50f430) o troca pela magia da arma (ação 0xd, +0x64 = a magia, +0x68 = a arma). No
  nosso, só o herói tinha `weaponSpell`; o `weaponItemSync` zerava a magia da arma de toda unidade do mapa. Agora o `buildMission` dá às
  unidades do mapa criadas pelo modelo a magia da arma (o `castSpell`/`spellPower` do item do equipamento na posição da arma); a máquina
  portada decide pelo bit 4 de +0x4c (0x53a5a0). São 104 modelos com arma assim em data.bin (xamãs orcs, esqueletos magos, druidas,
  catapultas...). Bateria igual (9 corridas sem divergência, golden 79,99 %, loadcmp 46/46, test:sim, test:script); **m110 T=27 → T=49**
  (`flee_cell`/`hit_clock16`/`look_hit` do 24908).
- **T=49** (`look_hit`/`hit_clock16`/`flee_cell` do 24908): gancho de escrita no oráculo — 0x50f485 (máquina) → 0x519998 → 0x519c04
  **Spell_PrismaticSpray** → 0x579ddf → 0x56e6b8 (o aviso ao alvo). O Prismatic Spray ainda era o motor antigo (`spellPrismatic`).
  **Portados**: 0x519c04 (raios = min(poder ÷ 20 + 2, 7), poder pela esfera 0x511913 ou pelo efeito 0x29 do item em uso), 0x579ddf
  Spell_PrismaticTargets (avisa o alvo; AI_GroupVisibleEnemies do grupo de quem lança; os de pé e os caídos com 0x579d62 ≤ alcance ×
  0x100, rascunho em mundo+0xc74; os `n` menores, o alvo primeiro, e RemoveTail 0x57b080 até `n`), 0x579d62 (AI_UnitDistance × 0x100 +
  AI_AngleTiebreak) e o +0x138 = relógio do 0x504391 (o resto do pacote é stub: `clientPrismatic`, que começa a apresentação; os raios
  são os projéteis de Spell_Apply em cada alvo). Prova: `tools/re/oracle/join_pairs.py` (novo: grava pares do fnprobe num episódio da
  junção, a partir de `join_episode.start` e do roteiro do ep.json; sem replay, por falta da imagem) — pasta `m110_prism`, lançamentos
  reais da IA da m110 nos tiques 40..700: 0x519c04 20/20, 0x579ddf 20/20, 0x579d62 99/99; e `synth_spells.py --scene prism` 6/6. O
  arnês do exe_spells pega o mundo de `this` (thiscall do mundo) e o mapa de mundo+0xa50 quando o [0x670e48] não está no par.
  **Testes** (missions_90s, com o motivo anotado): o Prismatic do exe pega sempre o alvo e os inimigos que o grupo vê. Na m90, o raio do
  necromante mata a Dina de 26 PV ao lado do herói; nos santuários 95/96, o dragão mata o herói mago de 29 PV. O "imortal" dos pilotos
  (vida 100000) não valia para o herói: a vida +0x94/+0x96 é short e o recálculo 0x51366b refaz a máxima pelo corpo. Agora há
  `makeImmortal` (pilot.ts): 30000 PV, e o `keep` repõe a máxima a cada tique.
  Bateria igual (9 corridas sem divergência, golden 79,99 %, loadcmp 46/46, test:sim, test:script); **m110 T=49 → T=85** (rng).

# m60 T=13 (rng): do episódio, não do motor — a importação não criava os companheiros; agora T=33
- Gancho no rand() cru do CRT (0x583290, com `ctl_flush_tb`; os ganchos nos envoltórios não viam este): no T=13 o original sorteia 3
  vezes, o nosso 2. O 3.º é o Rand_Inclusive(3) de 0x50f7b7 (a espera da fase 7 da máquina 0x50f12c) da **Dina** (id 2 do original,
  jogador 1, tipo 0x24, 26 PV), que lança desde o T=5. No nosso mundo importado a Dina não existia: a junção cria os companheiros pelo
  Server_InnNpcCreate antes do StartMap, e o `worldFromState` só montava o mapa e o herói. O `spawnUnmatched` também não a criava (não
  há modelo de tipo 0x24 no unit-templates). Faltava também o livro: o companheiro nasce do modelo sem magias.
- **Correção (só a importação, `game/src/sim/test/import_state.ts`)**: com `from_load`, os companheiros nascem do modelo
  (`spawnCompanions`: Igles 10002 para o tipo 0x21, Dina 10003 para o 0x24) pelas unidades do jogador 1 do original além do herói, sem o
  `attachFollowers` dos pilotos. As magias do livro do despejo que a unidade não tem (contando as de chance e a da arma, que também
  vão ao livro espelhado) entram em `u.spells`; a instância continua vindo do despejo (`keep`). m30/m50/m70 ganham o Igles; m60 a Dina.
- Medidas: **m60 T=13 → T=33** (`turn` do herói: 19 × 16); m30 1076, m31 997, m50 834, m70 21 e m110 85 iguais; as 9 corridas
  antigas sem divergência; golden 79,99 % (CI ok); loadcmp 46/46; test:sim e test:script verdes.

# m70 T=21: causa achada (o "Phase out unit" do exe tira a unidade do contentor); a porta deixa a m70 SEM divergência, mas ficou de fora
- Sorteios no T=21: o original chama AI_CasterShield 0x57a999 (sítio 0x57aad9) 6 vezes, o nosso 7. A chamada a mais é do dragão
  24699 (jogador 6), que o script põe fora de fase no T=6 ("Phase Out dragon"; no original ele some do despejo nesse tique). No exe,
  "Phase out unit" (instante 16 → 0x57821e → **0x5102a3**): com +0x4c sem o bit 8, Unit_RemoveFromCells, +0x4c |= 8 e **sai de
  [0x68d2dc]+4** (`lists.all`: não pensa, não age, não regenera); "Phase in" (17 → 0x578236 → **0x5103ae**): a colocação 0x510089,
  AddTail no contentor (0x52b22a) e +0x4c &= ~8. O nosso `phaseOut` só tirava das células: a unidade fora de fase seguia pensando.
- **A porta** (3 trechos em `world.ts`: `phaseOut` tira de `lists.all` e liga o bit 8; `phaseIn` volta ao fim e apaga o bit; o
  `stable(w.lists.all, …)` do `exeSyncWorld` exclui as fora de fase) **leva a m70 a nenhuma divergência em 2400 tiques** e deixa as 9
  corridas, o golden (79,99 %), o loadcmp e o test:script iguais. **Desfeita** porque quebra um teste do test:sim:
  missions_druids m60 "e atacam a maga (Dina)". Os morcegos do grupo 9 voltam de fase e recebem "Attack unit" no mesmo tique (153).
  Com a porta, o `applyTaskOrder` do pensamento lê a IA+8 = 0 e apaga a ordem antes de ela virar a tarefa 5 (sem a porta, a IA+8 já
  é 5 no mesmo tique). A unidade volta ao fim da lista, e a passagem que converte a ordem do motor antigo em tarefa do exe
  (world.ts ~2158) já tinha passado.
- **Próximo**: achar, no C, quando o exe processa o "Attack unit" (o instante e a IA+8 que ele escreve) de uma unidade recém-voltada
  de fase, e fazer a conversão ordem → tarefa não depender da posição na lista. Depois religar os 3 trechos acima.

# m70 T=21 FECHADO: o Phase out/in do exe religado; a m70_join sem divergência em 2400 tiques
- **Evidência do oráculo para o teste da m60** (sonda de rascunho, fora do git: `join_episode.start(60)`, 60 tiques, Dina e herói
  teleportados por 0x55a96c para (72,92)/(73,93)): os morcegos do grupo 9 ficam FORA de [0x68d2dc]+4 com +0x4c = 0x18 (bit 8) enquanto
  estão fora de fase. No tique do "Phase In bats" + "Bats attack mage", eles voltam à lista com +0x4c = 0x10, classe 3, alvo IA+0xc =
  Dina, **IA+8 = 0 e ação 0x1b por 16 tiques**, e só no pensamento seguinte vão para IA+8 = 5 e ação 1. Com a porta, o nosso faz o mesmo
  (tique 153 → 169). Sem a porta, a tarefa 5 aparecia no mesmo tique. O teste "e atacam a maga (Dina)" (missions_druids) passou a
  esperar 1 s antes de conferir, com o motivo anotado.
- Religados os 3 trechos de `world.ts` (`phaseOut` 0x5102a3: fora de `lists.all`, +0x4c |= 8; `phaseIn` 0x5103ae: AddTail, +0x4c &= ~8;
  `stable` sem as fora de fase). port_status: 0x5102a3, 0x5103ae, 0x57821e, 0x578236.
- Medidas: **m70_join livre: nenhuma divergência** (antes T=21); m30 1076, m31 997, m50 834, m60 33, m110 85 iguais; as 9 corridas
  antigas sem divergência; golden 79,99 % (CI ok); loadcmp 46/46 (com e sem MapRec); test:sim, test:script e typecheck verdes.

# m110 T=85 → T=517: a morte consumada sai do grupo (0x52b459 → 0x51618e)
- Sorteios do T=85: o original tem 16+9 sorteios de AI_CasterOffensiveSpell (0x57a862/0x57a7b8), o nosso 17+10. Pelos chamadores
  (gancho em 0x57a769 no oráculo e no nosso), o nosso chama a magia para o 24911, que já está morto (ação 0x10, vida −34, nos dois).
- No exe, 0x52b459 (o laço das unidades) faz, com a ação 0x10: 0x51618e = 0x52afd2 (sai da lista de membros do grupo, +0x70 = 0),
  e o grupo vazio de dono humano (dono+0x2c = 0) sai da lista do dono (0x539d50). Depois tira de [0x68d2dc]+4. O nosso
  `consumeDeath` só trocava de lista; o pensamento do grupo seguia rodando o morto. Agora ele sai do grupo, e o `exeGroupSync` não
  põe de volta quem tem a morte consumada. A lista de unidades do dono (+0x24) não é espelhada.
- Medidas: **m110 T=85 → T=517** (`player` de 24895–24897: 3 × 1 — troca de dono); **m31 T=997 → T=1840**; **golden 79,99 % →
  80,75 %** (1 janela pior, 14 melhores; CI saiu com 0); m70 e as 9 corridas antigas sem divergência; m30 1076, m50 834, m60 33
  iguais; loadcmp 46/46; test:sim, test:script e typecheck verdes.

# derive.py e databin.py no git (passo 2)
- `tools/data/derive.py` (gera o `game/public/data/*.json`, que continua fora) e `tools/data/databin.py` (o leitor do data.bin, que ele
  importa) lidos inteiros: são código. Há só rótulos e nomes de campo, os tetos de atributo do exe (0x5136a5) e as descrições das
  fórmulas, escritas por nós. A pasta `/tools/data/` está no .gitignore; os dois entram rastreados mesmo assim (os outros arquivos da
  pasta continuam fora).
- O único caminho do GOG era a fonte dos .alm de multijogador em `build_map_units` (só leitura). Agora é a cópia de execução
  `C:\Users\TALES K\Games\a2_run`: os 9 .alm são iguais byte a byte aos da instalação, e os 6 JSON gerados saíram idênticos aos
  de antes. Com a mudança do `effectsRaw` (o texto exato do efeito, com as aspas da Stone Curse).

# Os imports que faltavam ao tools/refcap/diff (passo 3)
- Lidos inteiros e commitados (código; sem dado do jogo e sem caminho do GOG — só docstrings que dizem que o GOG nunca é tocado):
  `tools/refcap/original/{audio_hook, make_audio_runtime, build_m103, build_m110}.py` e `tools/refcap/trace/make_lab_runtime.py`.
  As constantes são endereços e assinaturas de 3 a 9 bytes do exe para conferir o remendo. Os caminhos absolutos são das cópias de
  execução (`a2_audio`, `a2_diff`, `a2_run`, `a2_lab`). Com isso, `make_diff_runtime`, `levers_audio` e `levers_probe` importam a
  partir de um clone limpo.
- Aviso: `audio_hook`/`build_m103` escolhem a cópia pela variável `A2_RUN_DIR`, que o `launch.py` só lê numa mudança local de outra
  sessão, ainda não commitada (o mesmo vale para os pontos novos de `states.py` e o `dblclick` de `run_steps.py`). Sem ela, eles
  importam, mas rodam na `a2_run`.

# m60 T=33 → T=98: o giro do recálculo 0x51366b (= velocidade) e a medida do giro/velocidade pelo registro
- **T=33** (`turn` do herói: 19 × 16): o Bless da Dina no herói passa por 0x51d436 → vtable+0x58 (0x51366b), que faz giro = velocidade
  (19). Duas partes:
  - (a) Medida: o tickcmp lia o giro dos dados (`stats.turnSpeed`) e a velocidade efetiva de `stats.speed`. Agora lê os dois do
    registro (+0x1c0+0xa e +0x90).
  - (b) Motor: o gancho `recompute` dos humanos sem `exeBase` não mexia no giro, e a máquina o refazia pelos dados a cada tique. Agora
    o recálculo marca `turnFromRecompute` (giro = velocidade; fora do tique exato, "−1": a velocidade com o Haste/Slow só entra no
    registro na máquina, que então fixa o giro), e a máquina usa esse giro até o próximo recálculo. Nas `exeBase`, ele vem da porta.
- **T=1** (com a medida nova; `turn` da Dina: 16 × 18): a Dina do despejo tem giro 16 e velocidade 18 (o 0x51366b ainda não rodou
  desde que a velocidade mudou). A importação passou a guardar o giro do original em `turnFromRecompute`.
- **T=52** (`speed_eff`/`turn` da Dina: 20 × 18, o Haste nela): resolvido pelo "−1" acima.
- Medidas: **m60 T=33 → T=98** (o herói larga o alvo no original: `act` 0 × 1, `target` 0 × 24641, a mesma assinatura da m30 em 1076 e
  da m50 em 834 — a próxima a ver). As outras iguais (m70 e as 9 antigas sem divergência; m30 1076, m31 1840, m50 834, m110 517);
  golden 80,75 % (sai com 0); loadcmp 46/46; test:sim, test:script e typecheck verdes.

# m60 T=98, m30 T=1076, m50 T=834: a ordem do cliente acaba quando o despachante larga a tarefa
- Assinatura comum (`act` 0 × 1, `target` 0 × alvo, `walk_static` vazio × caminho): no original o herói, ao lado do alvo que anda, fica
  parado. Gancho de escrita (m60_join T=97): na perseguição (0x55574d → 0x555ace), o caminho dinâmico até a célula final (a dele) sai
  vazio, e walk+0x98 = 1 (0x555f47). Na cauda do despachante 0x56dca2, com a classe 3, vem IA+8 = 0 (0x56e341) e 0x56ed4e. A IA+8 fica
  0 até a ordem seguinte. Os pares do fnprobe gravados nesse trecho por `join_pairs.py` (pasta `m60_chase`) batem com a porta
  (0x56dca2 855/855, 0x55574d 1/1): o nosso fazia o mesmo no tique, mas o laço de ordens do motor antigo ("lado humano pelo porte")
  repunha a tarefa 5 no tique seguinte, a partir da ordem `attack` que seguia em `u.order`.
- **Correção** (`World.machine`): numa unidade do lado humano com a tarefa do exe, quando a máquina/despachante leva a IA+8 de 5 a 0
  com a ordem `attack` apresentada, a ordem acaba (`none`). No exe, a ordem do cliente vale uma vez (o pacote põe a tarefa).
- Medidas: **m50_join livre: nenhuma divergência** (antes 834); **m30 1076 → 2037**; **m60 98 → 282** (o `speed_eff`/`turn` da Dina:
  18 × 20, o fim do Haste); m70 e as 9 antigas sem divergência; m31 1840 e m110 517 iguais; golden 80,75 % (sai com 0); loadcmp
  46/46; test:sim, test:script e typecheck verdes.

# m31 T=1840 → nenhuma; m60 T=282 → T=302: o giro e a velocidade no próprio tique do recálculo
- m31 T=1840 (`turn` do herói 19 × 16): a subida de nível no golpe passa pelo recálculo 0x51366b no meio da máquina, e o giro vira a
  velocidade no mesmo tique. O "−1" adiava para a máquina seguinte. Agora o gancho já põe giro = velocidade do registro.
- m60 T=282 (`speed_eff`/`turn` da Dina 18 × 20): o fim do Haste (0x51cc9f tira da lista +0x20 e recalcula) e a velocidade do motor
  antigo só voltava na máquina seguinte. Agora o gancho refaz a velocidade (`speedOf`, que já não conta o efeito que saiu) fora do
  tique exato; o "−1" continua para o efeito que entra (o Haste novo só aparece na lista depois do recálculo).
- Medidas: **m31_join livre: nenhuma divergência** (antes 1840); m60 282 → 302 (`manamax` da Dina 187 × 186). As 9 antigas, m50 e m70
  continuam sem divergência; m30 2037 e m110 517 iguais; golden 80,75 % (sai com 0); loadcmp 46/46; test:sim, test:script e
  typecheck verdes.
- **Meta "tickcmp livre ≥ 99 % em ≥ 6 missões"**: sem divergência em 2400 tiques (ou no episódio inteiro) estão as missões 10 (6
  episódios longos + tickcmp), 20 (m20_start_s203), 31, 50 e 70 = 5 missões. A m30 está em 2037/2400 (84,9 %), a m110 em 517 e a
  m60 em 302. Obs.: o tickcmp reancorado (`--episode mXX_join`) quebra na m30/m60/m70 (CList::GetNext com POSITION nula em 0x5692d5,
  a patrulha importada na janela) — o modo reancorado dos episódios da junção não estava na bateria; a medida da meta é a corrida
  livre.

# m30 T=2037: do episódio (lixo de pilha no oráculo), não do motor — o limite [est] do destino fica
- Sintoma: `walk_goal` 0 × 0x808 em 24714–24717. Ganchos no oráculo: 0x5728fa (comando 0x12) → AI_MoveTo(IA+0x9c = 0), e o despachante
  manda 0x555411 andar para a célula 0. A onda até (0,0) dá caminho estático vazio, então destino 0 e fim de caminho no mesmo passo
  (walk+0x98 = 1), e a IA+8 volta a 0xb. Os pares do trecho (`join_pairs.py`, pasta `m30_walk`: 0x555411 4/4, 0x56dca2 218/218)
  batem com a porta.
- O nosso diverge pelo [est] do `World.order` (case "move"): o destino fora da área útil é limitado a 8..lado−9. Esse [est] vem de
  medida no JOGO REAL (m20_mage_s404, 24639, T=288: o original anda para oeste); no exe, a volta do caminho até a célula 0 lê lixo de
  pilha (0x54e886). Testado sem o limite: a m30 fica sem divergência em 2400 tiques, mas o golden cai de 80,75 % para 79,76 % (17
  janelas piores, todas de saves do jogo real). O lixo de pilha do Unicorn não é o do jogo, então o que o oráculo faz aqui é do
  episódio. **Desfeito; o limite fica.**
- Meta "livre ≥ 99 % em ≥ 6 missões": 5 missões sem divergência (10, 20, 31, 50, 70). A m30 para em 2037/2400 por esse artefato. Para
  a 6.ª: a m60 (T=302) ou a m110 (T=517), ou um episódio da m30 sem a fuga para a célula 0.

# Próximo (m60 T=302)
- `manamax` da Dina 187 × 186: no original, a experiência do lançamento (11455 → 11462 no T=302) sobe o nível, e o recálculo seguinte
  dá +1 de mana máx. O nosso companheiro (sem `exeBase`, sem `heroInfo`) fica com a mana máx. do motor antigo. Testado e desfeito:
  `exeBase` no companheiro importado — sem efeito (falta ver se a experiência do lançamento e a subida de nível rodam para ele: o
  `xpOnCast` → `exeXp` e o 0x5128cb).

# 6.ª missão: m60 e m110 travadas por blocos de trabalho (investigado, NÃO corrigido)
- **m60 T=302** (mana máx. da Dina 186 → 187 no original): a experiência do lançamento (0x5131ef → 0x513128/0x5128cb) roda para o
  companheiro pela porta (`exeXp` chama a porta em toda unidade), mas o registro dele não tem a experiência +0x23c nem as
  habilidades-base +0x116: o `import_state` só põe o `xp` do despejo na `heroInfo` do herói. E o recálculo vtable+0x58 do companheiro
  sem `exeBase` é o `syncCombat` do motor antigo (mana máx. dos dados). Testado e desfeito: importar +0x23c/+0x116/+0x130 e ligar
  `exeBase` no companheiro. Aí o 0x51366b portado refaz tudo pelos atributos-base (que o despejo não traz inteiros: corpo/mente-base,
  bônus) e dá mana máx. 24, e a Dina morre no T=14. **Bloco**: o companheiro precisa do registro da criação portada (0x5145d1 pelo
  modelo de herói do estágio, como o `createMapUnit` faz para o mapa) ou do despejo dos atributos-base.
- **m110 T=517** (o dono de 24895–24897, 3 × 1): o gatilho "Some followers dead" (v70 > 0 → "Make knights ours") dispara no nosso no
  T=517 e no original no T=534 (o ciclo seguinte do script). O v70 vem de "Druids dead" ("How many units contains this group" 12 ==
  0). Os 14 druidas estão na ação 0x10 nos dois desde o T=506 (morte consumada). O valor do exe ainda não é 0 no ciclo de 517. Falta
  achar o que o exe conta (a lista do grupo do script, +0x60 do valor, e quando a unidade sai dela) ou se os valores do ciclo são
  calculados antes da morte. Ver também a nota de 31/10 (`bugs-2026-10-31-fase1.md` §3) e o item (b) do "script do oráculo" acima
  (valores no começo do ciclo, 0x574899).
- Meta: continua em 5 missões (10, 20, 31, 50, 70).

# Incidente (2026-11-10): o `git checkout HEAD -- game/src/mission/host.ts` desta sessão apagou mudanças de outra sessão
- Para tirar um log de rascunho, restaurei o host.ts do HEAD. Isso apagou as mudanças não commitadas que já estavam lá (useTarget/
  useFrom/areaHitStructures/exists/wake/teleportation...). O coordenador foi avisado na hora, e o arquivo foi restaurado por outra
  sessão. Conferido contra a última compilação em cache do tsx antes do incidente (`%TEMP%\tsx-TALES K\17940-e497…`, 06/11 23:26):
  idêntico, salvo `groupUnits` (`this.exists(u)` antes × `u.alive` no restaurado) — avisado.

# buildMission: a entrada nova × a carga de save (ordem da lista das unidades)
- Missão nova (`buildMission`): `World.heroListFront = false`. O herói entra DEPOIS das unidades do mapa em [0x68d2dc]+4, como o
  pacote 4 do exe (0x4f2c83 → 0x52b22a, AddTail; m110_join: herói em 259 de 260). Carga de save (`restoreMission`): a regra do save
  vai no snapshot (`heroListFront`), e o save antigo fica com a regra dos saves (herói à frente, despejos m10/m20). A importação do
  golden/tickcmp: `heroListFront = !from_load`.
- Testes (missions_80s, com o motivo anotado): dois combates reais "imortais" (vida 5000) perdiam o herói num golpe com a ordem nova.
  O recálculo 0x51366b refaz a vida máx. do herói, e o `keep` local só repunha a vida até ela; passaram a usar `makeImmortal` e o
  `keep` do pilot.ts.
- Bateria: as 9 antigas, m31, m50 e m70 sem divergência; m30 2037, m60 302 e m110 517 iguais; golden 80,75 % (sai com 0); loadcmp
  46/46; test:sim, test:script e typecheck verdes.

# Lote do prédio (#94): a vida +0x42/+0x44 e o dano da Fireball, da Blizzard e do Acid Stream; Fireball/Wall of Fire pela porta
- **Prédio no espelho** (`CellStructRec`): vtable 0x5d1268, vida +0x42 e máxima +0x44, e o id do script (`sid`). O +0x42 era tido como
  "máscara dos jogadores" (o 0x55b507 escreve o +0x42 dos objetos de MAGIA, não dos prédios). A vida máx. vem de data.bin (Buildings,
  coluna 3, como o 0x51ff33 a lê): `tools/export_structures.py` grava `health` no structures.json. A vida inicial é a máx. × a vida do
  mapa ÷ 100 (casas 100/100, 0/100 com 0, casa dos ogros 500/500, esfinge/torre 0/0 = indestrutível). O save guarda a vida (`sh`); o
  `sf` antigo fica ignorado.
- **Portados**: 0x5201b2 (dano B = +0x13 + Rand(+0x14) − 5, só com a faixa ≠ 0; 0 com a vida máx. 0); o ramo do prédio do 0x51e65b
  (`fn_0x51e65bStruct`: vida −= dano, mín. 0); o 0x518681 no prédio (`spellAreaHitStructure`; Fireball pela cópia 0x51e5db; a carga
  "Effect" num prédio fica NotPorted). Ligados no 0x51806c (Blizzard/Acid Stream: sai o gancho `areaHitObject`) e no 0x518833 (a
  explosão da Fireball: sai o NotPorted do objeto). **PONTE**: com o dano ≥ a vida, o exe tira da lista [[0x6044c4]+0x7c]+0x10 os
  objetos na célula do prédio; essa lista não é espelhada.
- **Spell_Apply**: as distribuições 3 (Fireball) e 4 (Wall of Fire) com dano saíram do gancho do motor antigo (`spellApplyPorted`).
- Prova: `synth_spells.py --scene bldg` (pasta `refs/oracle/pairs/synth_m10_bldg`: Fireball/Blizzard/Acid Stream no chão nas células
  da casa 27 e da casa dos ogros da m10): 0x5201b2 19/19 (todos com dano > 0), 0x51e65b 22/22 e 0x518681 231/231 (o arnês confere a
  vida +0x42/+0x44 dos prédios tocados), 0x518833 3/3, 0x51806c 110/110, 0x519db8 7/7. Os pares antigos de bliz/fire também passam
  agora sem gancho.
- No jogo: a vida do prédio do exe vai ao "Health of building" do script (`World.onStructHp` → `host.setBuildingHealth`; [est] o
  valor do script lê o +0x42 cru). PONTE [est, como no motor antigo]: a Wall of Fire, a explosão da Fireball e a Blizzard do exe
  dissipam as nuvens (camada 2) do motor antigo (o enigma da m95).
- Também no commit:
  - O despachante de tarefas do lado humano na classe 8 (0x5696e8, não portado) passa por um gancho `castClass` (PONTE: a ordem
    `cast` do motor antigo segue pondo a tarefa 8). Com a ordem da entrada nova, o saveroundtrip (m20) chegava lá e caía em
    NotPorted — **o commit 241737e deixou o test:sim vermelho por isso** (eu só tinha rodado a missions_80s depois do ajuste).
  - O restore do projétil prefere a cópia guardada da magia (`flightTime` do exe).
- Testes (com o motivo anotado):
  - ai.ts conta o dano da magia portada pelo gancho `clientSpellHit` (o 0x51e65b não passa por `World.damage`).
  - ai.ts lança o Poison Cloud depois do fim da Wall of Fire: a área com fogo do exe anula a nuvem nas células dela.
- Bateria: test:sim, test:script 49/49 e typecheck verdes; as 9 antigas, m31, m50 e m70 sem divergência; golden 80,75 % (sai com 0);
  loadcmp 46/46 com e sem MapRec.

# tickcmp reancorado dos episódios da junção: a patrulha importada; `tickcmp --joins` na bateria
- Erro `CList::GetNext com POSITION nula` em 0x569b62 (aiTaskPatrol) na m30/m60/m70: o ponto corrente da patrulha (IA+2) vem do
  despejo, mas a lista IA+0xb4 não (o despejo para em IA+0xb4, REC_N). A nossa lista era a A↔B da ordem do motor antigo, ou vazia
  (24629 da m70: a classe 0xa no original, sem patrulha no nosso). A importação agora põe o ponto corrente no fim da lista, quando ele
  falta [est: a lista real não vem no despejo; para fechar, despejar a CList de IA+0xb4 no `dump_ticks`].
- `npm run tickcmp -- --joins` roda os 6 episódios da junção (reancorado + corrida livre). Medida de hoje: m30 99,1 % (livre 2037),
  m31 99,9 % (livre sem divergência), m50 96,5 % (livre sem), m60 93,1 % (livre 302), m70 93,8 % (livre sem), m110 87,6 % (livre 517).
  O reancorado fica abaixo do livre nas que não divergem: a janela importada não traz tudo (as listas de patrulha, os gatilhos já
  disparados do script).

# Fechamento da F2 (2026-11-10)
- Critérios do plano, conferidos: loadcmp 46/46 ✓; golden `--ci` ✓ (80,75 %); livre ≥ 99 % em ≥ 6 missões: 5 de 6 (10, 20, 31, 50,
  70); sem divergência nomeada do motor antigo: não. A lista do que ficou de fora está no `docs/PLANO-FIDELIDADE-JOGO.md` (F2) e as
  pontes/estimativas no `docs/GAPS.md` ([F2] Fechamento). Para a 6.ª missão: o companheiro criado pelo exe (m60) ou a contagem do grupo
  do script (m110).

# Valores do script no começo do ciclo (m110 de T=517 para 533)
- O exe calcula todos os valores da lista +0xeaac no começo do ciclo (0x57485b: 0x574899 → 0x574955) e só depois avalia os gatilhos
  (0x574ba1). A ação de um gatilho (v70++, fala, diplomacia) só aparece nas condições do ciclo seguinte. Oráculo da m110_join: "Druids
  dead" no ciclo 517, "Some followers dead" (v70 > 0) só no 533. `ScriptRuntime` com `valuesAtCycleStart` (padrão true): os
  valores ficam num mapa que só vale dentro do ciclo (fora dele não é estado; o snapshot comparava o mapa).
- `World.setDiplomacy` escreve também na tabela do exe (mundo+0xa8bc), que é a diplomacia do exe. Antes, o `syncDiplomacyBack` do
  mesmo passo lia a guerra velha da cópia e a reabria (m53: "Self to Beasts became neutral" desfeito no tique).
- Testes (motivo anotado em cada um): os cenários esperam um ciclo a mais (`CYC1 = TICKS_PER_SEC`) em cada gatilho que reage a outro.
  Na m7x, os três "crown to …" disparam no mesmo ciclo (Igles e Dina saem de perto do elfo). Na m53, a paz com o herói é conferida pela
  ação do script, porque uma fera que já golpeava alguém do grupo reabre a guerra no mesmo tique (0x56e6b8 → 0x57977a, flag 0).
- Commit só dos meus trechos. Nos testes kaarg, 80s e druids, a troca de `20 *` por `TICKS_PER_SEC` é de outra sessão e ficou fora; a
  versão commitada é HEAD + o diff de refs/backup/wip-2026-11-10 para a árvore, com o "um ciclo a mais" escrito sobre os números do HEAD.
- Bateria: test:sim, test:script 49/49 e typecheck verdes; golden `--ci` 80,75 %; loadcmp 46/46 com e sem MapRec; tickcmp `--all` sem
  divergência; `--joins`: m30 2037, m31/m50/m70 sem divergência, m60 302, m110 **533**. Próxima na m110: post/mana/act de 24895/24896 e
  g_radius do G11 (o=0, n=19) depois da troca de dono.

# Troca de dono pelo exe (0x4f0568): m110 de T=533 para 560
- "Change group's owner" (0x5782ba) e "Change unit's owner" (0x578291) chamam o 0x4f0568 em cada unidade. A unidade sai do grupo
  (0x52afd2), passa ao dono novo e entra sozinha num grupo novo dele, com AI_NewGroupStandGround (0x570f2b). O grupo antigo fica vazio
  com o dono antigo (oráculo m110_join: G11 com raio 0). `fn_0x4f0568` (exe/orders.ts) e `World.changeOwner`, chamada por
  `MissionHost.setOwner`, que antes ligava `attachFollowers` (o motor antigo punha a unidade seguindo o herói).
- Testes (m63 Xara, m77 o bom necromante, m110 os druidas): a unidade que passa ao jogador fica no grupo dela, em Stand ground (`hold`,
  comando 3), e o jogador manda ela andar. Na m63, a fala final mantém o herói ao lado da Xara: a tarefa de andar do exe que sobrou da
  ordem de pegar o saco o leva embora (era assim antes; passava porque a Xara o seguia).
- Bateria verde: test:sim, test:script, typecheck, golden 80,75 %, loadcmp 46/46 ×2, tickcmp `--all`; `--joins` igual, com a m110 em
  **560**: o 24897 (druida que passou ao jogador) lança magia no exe (act 0xd, mana 238 → 233) e no nosso não. Suspeita: a classe 8 do
  lado humano (0x5696e8, ponte da fila) ou o AutoCasting do jogador.

# m110 sem divergência (6 de 6): a magia do AI_Autocast se repete (2026-12-02)
- Em T=560 o 24897 (druida que passou ao jogador, Stand ground) já está lançando de novo no oráculo (IA+8 = 8, IA+9 = 2, fase 5,
  mana 238 → 233) logo depois do fim do Heal anterior. O AI_Autocast 0x56bc7b põe IA+0x60 = 1, então o 0x56e906 não chama o 0x56dbc6
  e a tarefa 8 fica: a magia se repete no alvo assim que a espera acaba, sem esperar o pensamento. Não era a classe 8 (0x5696e8).
- O nosso cancelava: o `hookDone` (fim da espera, +0x136 = 1) dava a ordem `none` a quem tinha a ordem `cast` da mesma magia,
  inclusive a ordem que só espelha a tarefa 8/9 do pensamento (`exe: true`), e isso zerava a IA+8. Agora a ordem `exe` fica, e quem
  para é o exe (0x56e906 com IA+0x60 = 0 → 0x56dbc6). A ordem do jogador (sem `exe`) continua acabando como antes.
- Bateria verde: test:sim, test:script 49/49, typecheck, golden 80,75 %, loadcmp 46/46 ×2, tickcmp `--all` sem divergência;
  `--joins`: m30 2037, m60 302, **m31/m50/m70/m110 sem divergência**. Critério da F2 "livre ≥ 99 % em ≥ 6 missões": 6 de 6
  (docs/PLANO-FIDELIDADE-JOGO.md). Fica: o herói e os companheiros pelo 0x5145d1 (m60), as pontes e a formação #25.

# Companheiros criados pelo exe (0x4f312a → 0x5145d1): m60 sem divergência (2026-12-02)
- No exe, o Server_InnNpcCreate 0x4f312a cria Igles/Dina (NPC 22/23, 0x15..0x1e) por Human_CreateByName 0x5143e4 → 0x5145d1 com
  herói = 1, no modelo NPC × 10 + 10000 (10220 "Fighter_Hero", 10230 "Mage_Hero"; a variante do estágio NPC × 10 + 9998 + estágio ÷ 10
  só vale quando há modelos NPC × 10 + 10001..10009, e os dados exportados não têm nenhum). Depois: +0x14c = o NPC, o dono, um grupo
  novo próprio e AI_NewGroupStandGround.
- `spawnCompanions` (mission/setup.ts) agora cria pela criação portada (`spawnFromTemplate` com `exe`: `createMapUnit`, tipo +0xe
  0x21..0x24, `applyCreatedRec`, `exeBase`) e põe +0x14c = NPC. O recálculo vtable+0x58 do companheiro passa a ser o 0x51366b portado
  (atributos-base e experiência do registro), e a subida de nível do lançamento dá a mana máx. 187 do original (m60 T=302).
- Testes: `makeImmortal` (sim/test/pilot.ts) desliga o `exeBase` da unidade, porque o recálculo portado refaz a vida máx. no meio do
  passo e o golpe seguinte a matava antes do `keep` (m103, a Dina parada longe na marcha do xamã). O piloto forçado da campanha
  (campaign/test/e2e_pilot.ts) usa o `makeImmortal`: a vida 1e6 virava 32767 no registro e o recálculo a refazia. **O test:campaign já
  estava vermelho no HEAD** (m110 forçada, causa 2: o herói morria), e agora fica verde (41/41).
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,75 %, loadcmp 46/46 ×2, tickcmp `--all` sem
  divergência; `--joins` sem divergência em m31, m50, **m60**, m70 e m110 (m30 2037, artefato). O reancorado da m60 caiu de 93,1 % para
  92,8 %: a mana máx. da Dina diverge depois de T=302 porque a importação de cada tique não traz a experiência +0x23c.
- Falta no item 2: o herói pelo exe (o recálculo dele ainda é o `heroRecompute`/`syncCombat` do motor antigo).

# Unidades com `exeBase`: o registro é a fonte dos atributos (2026-12-02)
- O `syncCombat` roda para todas as unidades a cada passo e reescrevia no registro ataque, dano, defesa, absorção, proteções e perícias
  a partir de `u.stats`, também nas unidades da criação portada (`exeBase`). Com isso o recálculo vtable+0x58 (0x51366b/0x5118be)
  era desfeito no passo seguinte (subida de nível, efeito que entra ou sai).
- Agora, com `exeBase`, esses campos só vão ao registro quando o objeto `stats` da unidade foi trocado por fora (estado importado do
  oráculo, testes, polimorfia). Fica um `WeakMap` na World, fora do snapshot, e na primeira vez só se anota, porque o registro veio
  da criação ou do save. O resto (bits de +0x4c, modelo, saque, regeneração, arma, efeitos) segue no `syncCombatRest`.
- Importação (sim/test/import_state.ts): a caída com `exeBase` leva a defesa do despejo ao registro. A máquina 0x50f12c a corta pela
  metade na queda, e o motor antigo a refazia pela metade no `defenseOf` (m20_start_s203 T=740, lobo caído com 30 × 15 no reancorado).
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,75 % (assinaturas iguais), loadcmp 46/46 ×2,
  tickcmp `--all` sem divergência (m20 reancorado 100 %), `--joins` igual (só a m30 em 2037).
- Próximo: o herói pela criação do exe (Start_XX, 0x4ea6ab), com `exeBase`; levantamento na nota partilhada
  heroi-pelo-exe-levantamento.md.

# Herói criado pelo exe (0x4ea6ab): item 2 fechado (2026-12-02)
- O exe cria o herói da ficha em 0x4ea6ab: Human_CreateByName("Start_MF"/"Start_MM"/"Start_FF"/"Start_FM", herói = 1) → 0x5145d1,
  e por cima Body/Reaction/Mind/Spirit (+0x84..+0x8a), rosto +0x4b, +0x23c[0] e a experiência das habilidades, habilidades pela
  experiência (0x512870; aqui `skillFromExp`), total +0x130, vtable+0x58, livro, mochila nova (+0x7c, peso dos carregados), os vestidos
  pela vtable+0x44 (0x512573), 0x5105e6, vida e mana cheias, vtable+0x58 e +0x4c &= ~8. Na entrada no mapa, o pacote 4 (0x4f2c83) refaz
  o registro de andar (Unit_Construct 0x551346): o giro volta a 0x10 (o original começa com giro 16 e velocidade 19).
- `heroCreate` (sim/exe/create.ts), `createHeroUnit` (mission/unitcreate.ts) e `createHeroRec` (mission/setup.ts) no `buildMission`.
  O herói fica com `exeBase`, e o `refreshHero` (inventário, com o mundo) refaz o registro pela ficha nova.
- A vista do herói (`stats`, lida pela interface e pelo motor) segue o registro: base = registro − efeitos (`buffSum`: os do motor e os
  da lista +0x20). O `heroRecompute` a espelha no mesmo objeto, depois de cada vtable+0x58, no fim de cada passo e no `syncRecs` (o
  restore). Ela é função só do registro: o recálculo da Haste roda dentro do 0x51ce12 antes de o efeito entrar na lista, e o da
  restauração roda com o registro pela metade.
- O `machine` não reescreve a velocidade nas unidades com `exeBase`: o registro já a tem com os efeitos. Antes, a Haste contava duas
  vezes (m60_join T=76, herói 23 × 21).
- Evidência: em 144 heróis variados (4 classes, experiência, equipamento e mochila), o caminho novo dá o mesmo registro que o antigo,
  salvo o tipo de arma do mago (o original: 3 no herói mago com cajado, m10_hydun_x1; o antigo dava 0), o ataque pela perícia da escola
  desse tipo e ±1 de arredondamento em ataque, defesa, velocidade e proteções. A porta segue o 0x51366b literal (pares 4/4).
- [est] Regeneração 100/50 e visão fracionária do herói pelos dados (o modelo não as traz). Falha da importação reancorada: o
  efeito importado não repõe os bônus do registro (m10_mage_s102 reancorado 100 % → 96,7 %, a corrida livre passa) — docs/GAPS.md.
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, inventory_test 23/23, typecheck, golden **80,95 %** (era 80,75 %, +3
  janelas limpas), loadcmp 46/46 ×2, tickcmp `--all` e `--joins` sem divergência na corrida livre (só a m30 em 2037).

# A classe 8 do exe (defender a unidade): ponte `castClass` fora (2026-12-03)
- A classe +0x50 = 8 não é "magia na unidade". É "defender a unidade IA+0x10": o comando de grupo 0x570c84 (comando 10 do script em
  0x577cee, pacote 0x1b do cliente) → 0x56d5b9 (classe 8, IA+0x10 = alvo, IA+0x70 = alcance, 3 por padrão) → no despachante 0x569321,
  o 0x5696e8. Além do alcance, persegue (0x56c960: IA+8 = 4). Perto, quem tem livro tenta o Heal no alvo ferido (0x569968), e quem não
  tem ataca o inimigo mais perto do alvo (0x56a73b, por 0x567945 → 0x567911/0x567f49). A menos de 2 células, anda para o ponto fino de
  Grid_FineCoordCentroid. A magia numa unidade do cliente é a classe 0xd (0x5702be → 0x56d3e6), e o `taskClass` passou a dar 0xd.
- O corpus não executa nenhuma dessas funções (exec 0). Os pares vêm de um cenário sintético no oráculo: `join_pairs.py 60 1 400
  0x5696e8,... --out m60_defend --extra '[{"t": 1, "do": "defend", "unit": 2, "target": "hero"}]'`, com a Dina defendendo o herói na
  m60. Foi preciso o "defend" no `vclock.CMD` (tipo 0x1b) e no `resume.apply_action`. Resultado (exe_tasks.ts): 0x570c84 1/1, 0x56d5b9
  1/1, 0x5696e8 25/25, 0x56c960 18/18, 0x569968 7/7, 0x56a73b 7/7, 0x567945 7/7, 0x567911 7/7, 0x567f49 7/7.
- O gancho `castClass` saiu (ThinkHooks e World). O caso 8 do despachante chama a porta. O IA+0x70 entrou no `AiRec` e nas tabelas
  de campos (recio e recon); o loadcmp passou a comparar também esse campo e continua 46/46.
- Falta (próxima ponte do mesmo bloco): o modo "defend" do motor antigo (`attachFollowers` dos companheiros nos pilotos, o comando de
  grupo 10 do script) ainda pensa no motor antigo (`legacyAi`). Ligá-lo ao 0x570c84 muda como os companheiros acompanham o herói nos
  cenários, então é um passo à parte.
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,95 %, loadcmp 46/46 ×2, tickcmp `--all` e `--joins`
  sem divergência na corrida livre (só a m30 em 2037).
- O levantamento do herói (feito em 0e688b9) foi para notes/heroi-pelo-exe-levantamento.md.

# Drain Life pelo exe (Spell_Apply 0x1a) (2026-12-03)
- O `case` 0x1a de Spell_Apply (0x51a3f3, lido também no assembly): o alvo precisa ter vtable+0x2c ≠ 0. Dano = (mín. +0xe +
  Rand_One(faixa +0xf), sítio 0x51a42a) × (100 − proteção astral +0xcc do alvo) ÷ 100, limitado à vida do alvo + 10. Com dano > 0:
  vtable+0x6c (experiência: alvo, dano, id), 0x56e6b8 se os dois têm dono, a vida do alvo cai, +0x40 = quem lançou, +0x48 = id,
  Unit_AddHeal 0x510484 em quem lança, e dois Server_Event ao cliente (gancho `clientDrain`: brilho, golpe e cura na apresentação).
  O `spellApplyPorted` passou a incluir o 0x1a; a Drain Life do motor antigo (`drainLife`) não é mais chamada pela porta.
- Pares sintéticos: `synth_spells.py --scene drain` (refs/oracle/pairs/synth_m10_drain). Quem lança é o aliado (24608), em monstros, no
  mago e em si, com poderes 0..255, mais a varredura de poder 0..255 do mago num monstro. Resultado: Spell_Apply 25/25, Unit_AddHeal 8/8.
  O `exe_spells.ts` passou a usar o gancho de experiência portado (`HX`) também no Spell_Apply; as outras pastas continuam 100 %.
- **Em aberto**: com o MAGO lançando na cena (a 1.ª versão da cena), 5 de 24 pares divergem, todos depois de uma subida de nível dentro do
  lançamento: o alcance +0x9 da instância trocada da cena sai 11 no nosso e 7 no original (o recálculo 0x51c3e4 pelo poder da esfera).
  Não está provado se é coisa da cena (a instância do livro com a definição e o poder trocados) ou da porta (0x5128cb/0x51366b/0x51c3e4).
  Próximo passo: comparar as escritas em +0xa8/+0x116 do mago nesse par.
  **Resolvido (2026-12-03): era do arnês de teste, não da porta.** Nas escritas do original o alcance da instância vai 7 → 11 → 7: a
  subida de nível (astral 10 → 11, +0xb2/+0x120) refaz o livro (0x51c3e4) e a instância volta a 7. O `runSp` do exe_spells.ts criava a
  magia `this` com um `spellFrom` próprio, e o livro de quem lança (`bookFrom`) criava outro objeto para o mesmo endereço; o recálculo
  atualizava a cópia do livro e a conferência lia a outra. Agora a magia `this` é a do livro (`bookAlias`, um objeto só, como no jogo).
  A cena com o mago lançando fica em `--scene drainmage` (refs/oracle/pairs/synth_m10_drain_mage, com 0x513128/0x5128cb/0x51366b/
  0x51c3e4): Spell_Apply 8/8; todas as pastas do 0x519db8 continuam 100 %.
- Teste (ai.ts): o dano por magia é contado também pelo `clientDrain`, porque a Drain avisa o cliente por Server_Event, não por 0x504b1d.

# Teleport pelo exe (Spell_Apply 0x17) (2026-12-03)
- O `case` 0x17 (0x51a554): Unit_TeleportTo 0x55a96c de quem lança para a célula do ponto/alvo (`local_24`). Destino que não serve
  (0x55a8f8 recusa) não move e não para; o que serve passa por 0x56dba1 (parar + Stand ground). Depois vem o Server_Event 0x10 ao
  cliente (gancho `clientTeleport`, que é o salto na apresentação). O motor antigo fazia ainda `command(none)` e um "+0x64 = 0" [est];
  nenhum dos dois é do exe, e a máquina segue com o registro.
- Pares sintéticos: `synth_spells.py --scene tele` (refs/oracle/pairs/synth_m10_tele): o mago e o aliado saltam para células em volta,
  livres e ocupadas, com poderes 0..255. Spell_Apply 7/7; as outras pastas do 0x519db8 continuam 100 %.
- Teste (m91, patrulheiro orc): o grupo usa `makeImmortal`. O herói nasce pelo exe e os 5000 de vida postos uma vez caíam no recálculo
  (causa 2); passou a aparecer com o fluxo novo de sorteios.
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,95 %, loadcmp 46/46 ×2, tickcmp `--all` e `--joins`
  sem divergência na corrida livre (só a m30 em 2037).

# Wall of Earth (Spell_Apply 0x11): a meio, NÃO commitada (2026-12-03)
- O `case` 0x11 só cria a carga "Effect" zerada (Spell_WallObject 0x51ca4d) e segue para a distribuição em área (SpellArea_Wall 0x5182b6;
  a parede só nas células sem unidade, 0x551edb). A porta é curta (patch abaixo). Os pares da cena sintética nova
  (`synth_spells.py --scene earth`, refs/oracle/pairs/synth_m10_earth) batem 100 % COM a porta: Spell_Apply 8/8, 0x517c1a 6/6,
  0x517cfe 526/526, 0x518681 978/978, 0x55a8f8 2425/2425, 0x542d50 3/3.
- O que impede o commit: o enigma da m94 (missions_90s, "Spell on Tile (camada 3)") falha. O roteiro pede paredes horizontais em
  y=113 e y=117 (de 63 a 67) e o pilar em x=65 com (63,115)/(66,115) livres. Com a parede do exe, a camada 3 depois dos três
  pergaminhos fica assim (x 60..70):
    y=113..115 ....##.....   (2 × 3 em x=64..65)
    y=116..117 ...#####...   (5 × 2)
  A 1.ª parede (65,113, lançada de (65,118)) não aparece, e as outras saem com 2 de espessura. O traçado está provado pelos pares;
  falta ver os dados de entrada da cena do teste: de onde e para onde o herói lança (`scroll`), o alcance, a direção de quem lança e a
  duração da parede (f50 = definição[0xb] × 16 + poder × 16 ÷ 10: a 1.ª pode acabar antes da 3.ª). E ver como o enigma se resolve no
  jogo de verdade.
- O patch (game/src/sim/exe/spells.ts):
```diff
diff --git a/game/src/sim/exe/spells.ts b/game/src/sim/exe/spells.ts
index fe52d35..c81b3ec 100644
--- a/game/src/sim/exe/spells.ts
+++ b/game/src/sim/exe/spells.ts
@@ -411,7 +411,7 @@ export function fn_0x518d1e(wd: WorldRec, param_1: SpellObjRec, param_2: MapObjR
  *  ≠ 0) é o do exe; aqui vale o da definição ([0x10] ou [0x11] > 0 ⇒ instância ≠ 0, salvo o byte que dá a volta: NotPorted). */
 export function spellApplyPorted(s: BookSpellRec): boolean {
   const id = s.id & 0xff;
-  if (id === 0x18 || id === 0x1b || id === 0x1a || id === 0x17) return true;
+  if (id === 0x18 || id === 0x1b || id === 0x1a || id === 0x17 || id === 0x11) return true;
   if (EFFECT_CASES.has(id)) return true;   // lote 5: as cargas "Effect" (no alvo e em área: SpellArea)
   if (id === 0x1a || id === 0) return false;
   // dano preso ao alvo (distribuição 1), em área de uma vez ou com duração (3: Fireball → SpellArea_ApplyAll 0x518833; 4: Wall of Fire →
@@ -498,6 +498,11 @@ export function spellApply(wd: WorldRec, s: BookSpellRec, param_1: UnitRec, para
         }
         return;
       }
+      case 0x11:
+        // Wall of Earth: a carga "Effect" zerada (Spell_WallObject 0x51ca4d) e a distribuição em área (SpellArea_Wall 0x5182b6 marca só as
+        // células sem unidade, 0x551edb)
+        local_48 = spellWallObject(wd);
+        break;
       case 0x17: {
         // Teleport (0x51a554): Unit_TeleportTo 0x55a96c de quem lança para a célula do ponto/alvo (local_24); destino que não serve não
         // move (e não para); Server_Event 0x10 ao cliente (`clientTeleport`)
```

# Onde parei (2026-12-03, 00:57; parada combinada às 03:10)
- Feito hoje, cada um provado e com a bateria verde: a classe 8 (38d5c05), a Drain Life (d7988d5) e o Teleport (6ae1e5e); a cena earth
  da Wall of Earth (f867fe1, a porta fica no patch acima).
- Próximos, na ordem:
  1. Wall of Earth: entender a forma da parede no enigma da m94 (ver a seção acima) e aplicar o patch.
  2. Summon (0x19) e Animate Dead (0x16): criam unidade (0x50e173 → modelo; dono, grupo novo, AI_NewGroupStandGround, 0x55b5f1).
     São grandes: pela criação portada (`createMapUnit`) com cena sintética.
  3. trapCast (0x4f0832/0x4f086f → 0x4f06ac) junto com a lista [[0x6044c4]+0x7c]+0x10: 0x4f06ac cria um objeto que lança (0x208
     bytes, 0x50dc2b, livro com a magia, tarefa 0xd/0xe) e o põe na lista +0x2c do mundo. É a mesma peça das duas pontes. Para os
     pares: uma armadilha de magia num mapa (bloco 9 do .alm), ou uma cena sintética que chame 0x4f0832 no oráculo.
  4. O modo "defend" do motor antigo pela classe 8 portada (0x570c84): `attachFollowers` e o comando 10 do script.
  5. A formação do grupo (#25).

# Wall of Earth pelo exe: aplicada (2026-12-03, 01:20)
- A porta do patch acima entrou. O enigma da m94 se resolve com a parede do exe. Ela tem 2 fileiras de 5 (a tabela reta do
  SpellArea_Wall: paredes em 112–113 e 116–117, coluna em x = 64..65, (63,115) e (66,115) livres) e com o pergaminho de poder 50 dura
  pouco: a 1.ª já acabou quando o teste conferia, depois da espera do script. O roteiro vê as três (o "enigma resolvido" passava). A
  conferência das células foi para logo depois do 3.º pergaminho (missions_90s, `solve` da 94).
- Apresentação: a área 0x11 do exe vira `kind: "wall"` e bloqueia a grade do motor (`BLOCK_SPELL`) nas células dela; isso é desfeito
  quando as células mudam ou a área acaba. O `applyWall` não escreve mais os bits das grades do exe numa área do exe (`a.exe`): lá o
  bloqueio é a própria ocupação, e o restore do save escrevia por cima do registro restaurado.
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,95 %, loadcmp 46/46 ×2, tickcmp `--all` e `--joins`
  sem divergência na corrida livre (só a m30 em 2037).

# Onde parei (2026-12-03, 01:22)
- Feito depois das 00:57: as divergências da Drain Life com o mago eram do arnês (9672402) e a Wall of Earth entrou (9b749c5).
- Próximos: Summon (0x19) e Animate Dead (0x16), que criam unidade pelo exe (Monster_CreateByName 0x50e173 → criação portada; 0x510089
  coloca, lista do mundo, dono, grupo novo com AI_NewGroupStandGround, 0x55b5f1) e precisam ligar a unidade do motor ao registro criado
  (hoje é o `summonFactory` do motor antigo). Depois: trapCast + a lista +0x10 (a mesma peça), o modo "defend" pela classe 8, a
  formação #25 e a importação repor os bônus dos efeitos (m10_mage_s102 reancorado → 100 %).

# Importação reancorada e os efeitos (m10_mage_s102, 96,7 %): investigado, NÃO corrigido (2026-12-03, 01:45)
- O campo "absorb" do tickcmp é `stats.absorption + exeFxSum(absorção)`. Em T=836, o Shield do herói (id 27, tipo 0x10, +0x3d = 1, valor
  5) vem do despejo com +0x42 = 0. O `exeFxSum` trata isso como "a duração acabando agora" e não o conta, e o `syncCombat` (com o stats
  importado) escreve +0xc0 = 0. Com o herói da criação portada, o espelho do fim do passo leva o 0 à vista. Antes (herói pelo motor
  antigo) o recálculo do motor refazia +0xc0 e o reancorado dava 100 %.
- Testado e desfeito: repor os blocos de bônus (+0xe6/+0xfe/+0xd8/+0xe4) na importação, a partir dos da criação mais os efeitos da
  lista (a conta do 0x51d436 com +1). Os bônus ficam certos (bdef.abs 5), mas o número não muda: o que falta é o +0xc0 da importação e
  a regra do +0x42 = 0. Nenhuma aplicação de efeito ocorre no passo 836 (rastreado no 0x51d436).
- Próximo passo: ver no despejo o +0xc0 do herói (o derivado) e importá-lo direto no registro da unidade com `exeBase`. E conferir se
  o efeito com +0x42 = 0 do despejo ainda vale no tique importado (0x51cc9f só o tira no laço da máquina).

# Levantamento: Summon (0x19) e Animate Dead (0x16) pelo exe (2026-12-03)
- Summon (Spell_Apply 0x19, 0x51a595): reaproveita da lista [0x672f64] (unidades guardadas fora do mapa) a primeira com +0x13c > 4
  (corpo já desfeito: 0x53afb0 a tira da lista [[0x6044c4]+0x7c]+0xc); sem ela, `new` 0x208 + 0x50dc2b (construtor de monstro) e
  0x52b22a na [0x672f64]. Depois: vtable+0x34 da unidade (limpa); sorteio Rand_One(3) do modelo, "Squirrel"/"Turtle"/"Foot_Animated", com
  o sufixo ".N", N = poder ÷ 25 + 1 em 1..4 (o poder é o +0x3a da magia: param_1[0xe]+2); Monster_CreateByName 0x50e173 (criação
  portada: `monsterCreate`); +0x1a0 = 1 (invocada); 0x510089 coloca na célula de quem lança com raio 6; se coube: 0x52b246 na lista do
  mundo [0x68d2dc], dono = o de quem lança, +0x148 = quem lançou, 0x52b22a na lista de unidades do dono, grupo novo (0x52ae43 +
  0x53d690 + 0x52af8c), Vision_UpdateManager 0x56dba1, AI_GroupCmd_Guard(grupo, 0), 0x55b5f1 (setores) e Server_Event 0xa31fffff.
- Animate Dead (0x16, 0x51a91f): o corpo da célula (ou o alvo) por tipo vira "F_Zombie.N"/"F_Skeleton.N"/"Ghost" (0x50e173). O
  fantasma copia metade de Reaction/Body etc. de quem morreu. Mesma colocação 0x510089 (raio 0), +0x1a0 = 1, lista do mundo, dono,
  grupo novo, AI_NewGroupStandGround (não Guard), 0x55b5f1 e Server_Event.
- No nosso: o `summonFactory` (mission/setup.ts) cria a unidade do motor pelo modelo e o mundo espelha o registro (`spawn`). A porta
  precisa (1) da criação pelo exe (`createMapUnit` já faz 0x511959 para os modelos do mapa; falta resolver o NOME do modelo, como
  "Squirrel.3", e o caminho 0x50e173 com o +0xc/+0x3c), (2) de ligar a unidade do motor ao registro criado (`spawn` com o registro
  pronto em vez de criar um: hoje o `spawn` faz `new UnitRec` e o `syncCombat`), (3) da lista [0x672f64] de reaproveitamento e do
  sorteio Rand_One(3) na mesma ordem, e (4) do grupo novo com Guard/StandGround pela porta. Prova: cena sintética no synth_spells.py
  (Summon com vários poderes; Animate Dead sobre corpos de tipos diferentes), com pares de 0x519db8, 0x50e173, 0x510089 e 0x52ae43.

# m10_mage_s102 reancorado de volta a 100 % (2026-12-03, 01:50)
- A causa não era o +0x42 = 0 nem os bônus (as duas hipóteses da nota anterior estavam erradas; o rastreio mostrou o Shield com
  +0x42 = 465 e nenhuma escrita no +0xc0 durante o passo). Era a ordem da importação: o `applyState` chama o `syncCombat` (+0xc0 = base +
  efeitos da lista) ANTES de o `unitFxFromOrig` carregar a lista do despejo. A lista ainda é a do retrato do tique 0 (vazia), e o +0xc0
  fica 0. Com a vista do herói espelhando o registro (0e688b9), esse 0 virava −5 + 5 na conferência. Antes do herói pelo exe, a
  conferência (`stats` + efeitos) não via o registro.
- Correção (sim/test/import_state.ts e World): o `unitFxFromOrig` reescreve os atributos das unidades com `exeBase` depois de carregar a
  lista, e o `applyState` marca o `stats` como trocado por fora (`World.statsReplaced`). Sem isso, o mundo restaurado a cada tique via a
  unidade "pela primeira vez", e o `syncCombat` só anotava.
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,95 %, loadcmp 46/46 ×2, tickcmp `--all` (m10_mage
  reancorado 100 %) e `--joins` sem divergência na corrida livre (só a m30 em 2037).

# Summon (Spell_Apply 0x19) pelo exe (2026-12-03, 10:35)
- Porta em `exe/spells.ts` (case 0x19 + `fn_0x510089`, a colocação com raio): o objeto novo sorteia o rumo DUAS vezes (0x50dc2b chama
  o 0x50e173 sem nome e o Spell_Apply chama de novo com o nome; 0x50e2b6 nos dois), depois Rand_One(3) do modelo (0x51a698) e a
  colocação (0x51010c y, 0x510134 x; até raio²÷2 + 2 tentativas, depois o quadrado). O nível usa o +0xb2 (habilidade Astral) DEPOIS da
  experiência do lançamento (vtable+0x70): no herói o 0x51366b refaz as habilidades antes do case (nos pares, o mago sai sempre nível 1).
  Depois: [0x68d2dc] (0x52b246), dono, +0x148 = +4 de quem lança, grupo novo (0x52ae43, 0x53d690, 0x52af8c), 0x56dba1, Guard(0),
  0x55b5f1.
- Motor: `summonCreate` cria a unidade pela criação portada do modelo pelo nome (`summonFactoryFor(data)(…, exe)` → `createMapUnit`,
  `exeBase`); ela só entra em `units` no `summonPlaced` (posição pela célula do registro, grupo e Guard já aplicados: as assinaturas
  `groupCmdApplied`/`humanScriptCmd` pré-gravadas para o `exeGroupSync` não repetir o Guard). A fábrica dos testes (sem a criação
  portada) cria a unidade pelos atributos do motor.
- Fica no motor antigo: o ramo de reaproveitamento (o 1.º objeto de [0x672f64]+4 com +0x13c > 4; vai inteiro ao gancho, testado antes de
  qualquer sorteio) e o id 0x4f8d90.
- Prova: `synth_spells.py --scene summon` (7 lançamentos, poderes 0..255, mago e aliado; pasta synth_m10_summon) → exe_spells
  0x519db8 7/7 e 0x510089 7/7. O arnês usa o estado final do 0x50e173 nomeado (par seq + 2) como o objeto que o gancho devolve e como
  o "antes" do objeto novo; mutações (+0x1a0 = 0, Guard(3)) são pegas. O replay do próprio oráculo (`--verify`) não refaz o 0x519db8
  do Summon numa imagem nova (o `new` dá outro endereço de heap): é do replay, não da porta.
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,95 % (as assinaturas `spawn|t74/t75/t76|ours_only`
  trocam entre si pelo sorteio a mais do construtor; total igual), loadcmp 46/46 ×2, tickcmp `--all` 100 % e `--joins` sem divergência
  na corrida livre (só a m30 em 2037).
- Próximo: Animate Dead (0x16, 0x51a91f; mesma colocação, raio 0, StandGround) e depois o trapCast + a lista +0x10.

# Levantamento: trapCast (0x4f0832/0x4f086f → 0x4f06ac) (2026-12-03, 10:45; não começado no código)
- 0x4f06ac (thiscall; `this` = o dono da lista +0x2c, x, y, id da magia, poder u16): `new` 0x208 + 0x50dc2b (o construtor do monstro:
  o 0x50e173 sem nome, com o sorteio do rumo 0x50e2b6), +4 = 0, 0x53d840 na lista `this`+0x2c, objeto de mapa na célula (0x54f9b9 com
  [0x670e48]), livro novo (`new` 0x1c + 0x53a600) em +0x140, magia (`new` 0x14 + 0x51906d(id)), Mind +0x88 = 0x1e, habilidade da esfera
  +0xa8 + 2 × 0x519466(magia) = o poder (logo poder do lançamento = habilidade − 30 + Mind = o poder do ponto), Unit_AddSpellToBook,
  +0x64 = a magia, +0x134 = 1 (charge), +0x135 = 1 (relax). Não vai ao mapa (sem 0x510089) nem às listas do mundo.
- 0x4f0832 (o caminho do 0x5503af, ocupação de tipo ≠ 0x17): +0x54 = 0xd (ação "magia na unidade") e +0x5c = a unidade que pisou.
  0x4f086f: +0x54 = 0xe (magia no chão), +0x60/+0x61 = x, y. Os dois também são chamados pelo script (0x578440/0x5783be).
- Quem roda o objeto: a máquina de ação 0x50f12c sobre a lista +0x2c (o laço dela não foi achado ainda: procurar quem percorre o
  `this`+0x2c do 0x5503af e quem apaga o objeto depois da fase 7). É a "lista [[0x6044c4]+0x7c]+0x10" da fila? Conferir: o 0x5503af
  passa o `this` dele; ver no assembly de quem é esse `this` antes de juntar as duas peças.
- No nosso: `WorldRec.trapCast` (gancho em walk_action.ts fn_0x5503af) → o motor antigo lança pela armadilha. A porta precisa de uma
  unidade-fantasma (UnitRec sem `Unit` do motor, fora do mapa) que a máquina 0x50f12c portada rode (fases 5/7 de 1 tique, gasto e
  Spell_Apply com ela como quem lança: `xpOnCast`/`clientCast` sem unidade do motor) e de onde o mundo a percorre e a apaga.
  Prova: cena sintética (unidade pisando na célula com a armadilha de magia da m76/m93, pares de 0x4f06ac, 0x4f0832, 0x50f12c).

# Animate Dead (Spell_Apply 0x16) pelo exe (2026-12-03, 11:00)
- Porta em `exe/spells.ts` (case 0x16 + 0x54fa73): o corpo de [[0x6044c4]+0x7c]+0xc (+4) na célula do ponto, estado 2, depois 3, depois
  4, tipo fora de 0x52..0x62; o corpo vira −10001 e estado 5 (no motor a vida é o +0x94, então já é o CORPSE.CONSUMED). O objeto novo como
  no Summon (dois sorteios do rumo), "F_Zombie.1"/"F_Skeleton.1"/"Ghost", os atributos do corpo (Body só no 2 e, ÷2+1, no 3; Reaction
  ÷2+1; Mind, Spirit; vida máx. inteira no 2 e ÷2 no 3 e 4, vida = máx.; toHit +0xa6; defesa +0xbe, que já é a metade da queda),
  colocação 0x510089 na célula do corpo com raio 0 (sem sorteio); colocado: +0x1a0 = 1, [0x68d2dc], dono, +0x148 = 0, grupo novo,
  0x56dba1, AI_NewGroupStandGround, 0x55b5f1. Não colocado (a célula ocupada): o corpo já foi consumido e nada nasce.
- [[0x6044c4]+0x7c]+0xc = o contentor das unidades [0x68d2dc] + 0x40: a lista +4 dele são os cadáveres (`lists.corpses`). O arnês
  (exe_recon `worldRec`) monta as listas por ali quando o par não leu o [0x68d2dc].
- Motor: `summonPlaced(…, standGround)` dá o modo `hold` e não liga o `summoner`; a vista `stats` (ataque, defesa) segue o registro.
  A unidade da invocação tem `exeBase` também com a fábrica dos testes.
- Prova: `synth_spells.py --scene animate --t0 1600` e `--t0 2400` (corpos nos estados 2, 3 e 4, um lançamento sem corpo e um com a
  célula ocupada) → exe_spells 0x519db8 7/7 e 6/6, 0x510089 4/4 e 5/5; a mutação do Reaction (÷2 sem +1) é pega.
- Bateria: test:sim, test:script 49/49, test:campaign 41/41, typecheck, golden 80,95 % (assinaturas iguais às da corrida anterior),
  loadcmp 46/46 ×2, tickcmp `--all` 100 % e `--joins` sem divergência na corrida livre (só a m30 em 2037).
- Fica: o reaproveitamento de [0x672f64] (os dois casos vão inteiros ao motor antigo: `summonCreature`/`raiseDead`) e o id 0x4f8d90.

# trapCast: o laço e o fim da unidade-fantasma (2026-12-03, 13:45; pelo oráculo)
- O `this` do 0x4f0832/0x4f086f é o registro [[0x6044c4]+0x7c] (0x68e218 na imagem da m10_mage): o 0x5503af passa
  `*(DAT_006044c4 + 0x7c)`, e a fantasma entra na CList embutida em registro+0x2c. NÃO é a [[0x6044c4]+0x7c]+0x10: essa é outra estrutura
  (um mapa, percorrido por 0x5434c0 em 0x57a47d e 0x5200xx; os objetos que lançam em quem chega perto e o fim do prédio destruído).
- Quem percorre: Server_WorldTick 0x4f04cf (fastcall, `param_1` = o registro; exec 2880 no corpus, mas a lista sempre vazia), chamado
  pelo Server_ClockTick 0x4f8521. Para cada fantasma da lista +0x2c: vtable+0x18 (= Unit_ActionMachine 0x50f12c nas duas vtables de
  unidade, 0x5d0eb0 e 0x5d0fb8) e, se +0x136 ≠ 0 depois dela, 0x53ca10 (tira da lista com 0x53afb0 e chama o destrutor virtual
  vtable+4(1)). Depois, no mesmo tique: 0x52c279 (objetos de magia, registro+4, já portado) e 0x52b321 (registro+0xc = contentor das
  unidades + 0x40).
- Medida (sonda de rascunho: 0x4f086f com Fireball, poder 50, a 6 células do mago, na imagem do tique 200, leituras/escritas ganchadas
  no objeto): tique 1 = a máquina com 0x53a5a0, 0x5106d2, Spell_SpendMana 0x519998 e o pacote 0x5042ba; tique 2 = Spell_Apply 0x519db8
  (e 0x543130, Dir_FromDelta16); tiques 3..14 = só a máquina (a espera da fase); tique 15 = o destrutor (0x50ed7b, 0x50ee14, 0x542150,
  0x5421b0, 0x401950...) e a fantasma sai da lista. A ação +0x54 continua 0xe até o fim.
- No nosso: o mundo já chama o 0x52c279 no lugar do Server_WorldTick (world.ts, "Server_ClockTick 0x4f8521 → Server_WorldTick 0x4f04cf");
  o laço da lista +0x2c entra ali, antes dele, com a máquina portada (`unitActionMachine`) direto no registro da fantasma (sem `Unit`).
- A fantasma (0x4f06ac): 0x50dc2b (o 0x50e173 sem nome, com o sorteio do rumo 0x50e2b6), +4 = 0, objeto de mapa na célula, livro novo
  (0x53a600: CArray vazio), a magia (0x51906d: +8 id, +9 = 1, +0xa = 0, +4 = a definição por 0x51922e), Mind +0x88 = 30, habilidade
  +0xa8 + 2 × esfera (0x519466 = coluna 2 da definição) = o poder, Unit_AddSpellToBook no índice do id, +0x64 = a magia, +0x134 =
  +0x135 = 1. O chamador põe +0x54 = 0xd e +0x5c = a unidade (0x4f0832) ou +0x54 = 0xe e +0x60/+0x61 = x, y (0x4f086f).

# trapCast pelo exe: a unidade-fantasma das armadilhas (2026-12-03, tarde)
- Porta em `exe/trap.ts`: 0x4f06ac (a fantasma), 0x4f0832 (ação 0xd), 0x4f086f (ação 0xe), 0x50dc2b, 0x50e173 só sem nome, Unit_Construct
  0x551346, 0x51906d/0x51922e (a magia própria, a definição pela tabela: `WorldRec.spellDefCol` e o texto `spellDefText`), 0x519466,
  Unit_AddSpellToBook 0x51c29e, 0x53ca10 e Server_WorldTick 0x4f04cf (o laço da lista +0x2c com a máquina 0x50f12c, depois 0x52c279 e
  0x52b321, este só stub do servidor de rede). A fantasma é um `UnitRec` sem `Unit` do motor: fica em `WorldRec.phantoms` (+0x2c) e em
  `map.units` pelo endereço (o registro destruído continua lá: memória liberada do exe [est]). Dono +0x14 = 0, então o 0x52c279 zera o
  +0x3c do objeto de magia dela no 1.º passo (`hasOwner` agora lê o dono, como o exe).
- Mundo: 0x5503af chama `fn_0x4f0832` direto (a ponte `WorldRec.trapCast` saiu); o laço entra no lugar do 0x52c279 (world.ts,
  `serverWorldTick`). Apresentação: o projétil da fantasma sai do ponto dela (unidade virtual, como a ponte antiga); um `case` de
  Spell_Apply fora da porta lançado por ela vai à ponte `castFromPoint`. Save: `SpellObjsJson.ph` (registro, andar, IA, objeto de mapa,
  habilidades e a instância da magia; a definição volta da tabela). Conferido: save na m76 com a fantasma viva, ida e volta, os dois
  mundos levam o mesmo dano e os snapshots finais são iguais (rascunho fora do git).
- Prova: `synth_spells.py --scene trap` (pasta synth_m10_trap: 8 fantasmas por 0x4f0832/0x4f086f entre os tiques 200 e 221, Fire Arrow,
  Fireball, Ice Missile, Poison Cloud, Heal e 0x13; os pares de 0x50f12c só das fantasmas) → exe_spells 0x4f06ac 8/8, 0x4f0832 5/5,
  0x4f086f 3/3, 0x4f04cf 50/50 (o laço inteiro: as máquinas, o fim de cada fantasma e os objetos de magia), 0x519db8 10/10, 0x519d7f 7/7;
  exe_combat 0x50f12c 106/106 e 0x519998 11/11. Mutações pegas: Mind 31, relax +0x135 = 2, a fantasma que não sai da lista.
- Fumaça na m76: o herói pisa na armadilha de Fire Arrow (91,33), a fantasma nasce e ele cai de 142 para 123.
- Bateria: tsc, test:sim, test:script 49/49, test:campaign 41/41, golden 80,95 % (CI ok), loadcmp 46/46 ×2, tickcmp `--all` 100 % e
  `--joins` (só a m30 em 2037).
- Fica: os chamadores do script (0x578440 "Cast spell", 0x5783be) e o 0x57a47d (a lista +0x10) ainda não chamam a fantasma; o
  0x50e173 com nome (Human_Create pelo modelo) segue na fábrica do motor. Próximo da fila: o modo "defend" ligado à classe 8, depois a
  formação #25.

# Levantamento: o modo "defend" e a classe 8 (2026-12-03, fim da tarde; antes de mexer no código)
- No exe só dois caminhos chamam 0x570c84 (defender a unidade → 0x570e83 e 0x56d5b9 em cada membro → classe 8, IA+0x10 = alvo,
  IA+0x70 = alcance, 3 quando o parâmetro é 0):
  1. **Script**: AI_GroupCommandDispatch 0x577cee, `case 10` (o comando 11 do script, `GroupCommandCode.Defend`, "Const 11" do nosso
     runtime): `0x570c84(mundo, grupo do script +0x60, unidade +0x5c, alcance = parâmetro +0xc)`. O grupo é o do script, sem regrupar.
  2. **Cliente**: Server_PacketDispatcher 0x4f515d, pacote de ordem com +9 = 0x1b (sub-comando 9): monta um grupo NOVO com as unidades
     da seleção (+0x12 quantas, +0x13.. os ids; 0x52b06f → 0x52af8c + 0x510745 em cada uma → 0x53d690 na lista do dono), acha o alvo
     pelo id +0xe e chama `0x570c84(mundo, grupo novo, alvo, 0)`, ou seja alcance 3. Quem manda o 0x1b é o 0x418fc1 do cliente
     (seleção +0x9d0, alvo = id), e os dois chamadores dele são cliques da interface com o cursor de defender (0x4175c7 no mapa,
     0x4ad00e no minimapa).
- **O original nunca põe "defend" sozinho nos companheiros.** O Server_InnNpcCreate 0x4f312a cria Igles/Dina num grupo próprio com
  AI_NewGroupStandGround, e nenhum caminho do servidor nem do cliente manda o 0x1b sem clique. O `attachFollowers` (os companheiros
  defendem o herói com alcance 4 ao entrar na missão: MissionScene, loader dos testes) é uma escolha nossa [est]. Ligado à classe 8, ele
  passa a ser o equivalente do jogador clicar "Defend" no herói com os companheiros selecionados: o caminho 2, com alcance 0 → 3.
- No nosso hoje: o `AiMode` "defend" (attachFollowers, PartyControl "defend", o host do script) e a ordem "defend" do herói pensam no
  motor antigo (`legacyAi`/`legacyOrder`). O `orders.ts` ainda tem um 0x570c84 que dá NotPorted, cópia do portado em `tasks.ts`.
- Plano: (a) o comando 11 do script → 0x570c84 no grupo do script com o alcance dele (jogador de IA pelo `exeApplyGroupCmd`; lado
  humano pelo mesmo ponto do Guard do script); (b) a ordem do cliente (PartyControl, attachFollowers, ordem "defend" do herói) →
  `clientOrder` com o sub-comando 9 (grupo novo [est: um por unidade, como as outras ordens do cliente], alcance 0); (c) sai o
  "defend" do motor antigo e a cópia NotPorted do orders.ts.

# O modo "defend" pela classe 8 do exe (2026-12-03, noite)
- Feito como no plano acima. (a) Script: o `exeGroupCmdKey` dá `d:<unidade>,<alcance>` para o `AiMode` "defend" e o
  `exeApplyGroupCmd` chama o 0x570c84 no grupo com o alcance cru do script (o host não faz mais `max(1, …)`: 0x56d5b9 troca 0 por 3).
  Vale no jogador de IA (grupo do script) e no lado humano, pelo mesmo ponto do Guard do script (`humanScriptCmd`, uma vez por mudança
  da unidade). (b) Cliente: `ClientOrder.Defend` = 9 no `clientOrder` (0x570c84 com alcance 0). O `command` manda a ordem "defend" por
  ele, e o PartyControl e o `attachFollowers` passam a mandar essa ordem como mensagem do cliente. Quando o `AiMode` é o mesmo defender,
  o `command` marca a assinatura como aplicada, e o `exeGroupSync` não repõe por cima o Defend do script com o alcance do `AiMode`.
  (c) O "defend" saiu do `legacyAi`/`legacyOrder`, do `legacyThink` e do `heroLegacy` (ai.ts), do `act` (andar até o líder) e do
  `taskClass`. Saiu também a cópia NotPorted do 0x570c84 no orders.ts, que agora importa a de tasks.ts.
- A tarefa 4 (perseguir, 0x56c960 → 0x56ea52) só nasce da classe 8 e não tem ordem do motor antigo: o `act` roda o despachante
  quando a unidade pelo porte tem IA+8 = 4. A ordem "defend" do cliente também só roda o despachante até o pensamento, e a ordem
  apresentada vira a da tarefa (`applyTaskOrder`).
- Prova: os pares do m60_defend (pacote 0x1b, alcance 0) seguem 1/1, 1/1, 25/25 e 18/18. Para o alcance do script (≠ 0, que o corpus
  e o m60_defend não têm), há o `tools/re/oracle/synth_defend_range.py`: re-executa 0x570c84 e 0x56d5b9 no Unicorn com a memória do
  par do m60_defend. Com alcance 0 ele reproduz exatamente o par gravado, e grava os pares com alcance 5, 0xff e 1
  (refs/oracle/pairs/synth_defend_range): exe_tasks 3/3 e 3/3, só o IA+0x70 muda.
- Testes mudados, com a evidência anotada no próprio teste:
  - ai.ts "[aliados]": não há formação na classe 8. O teste passou a medir Chebyshev ≤ 3 (o alcance 0 → 3) com 40 s. O 612 perde uns
    5 s preso atrás do 608 (perseguição bloqueada, 0x55574d) e chega aos ~27 s.
  - missions_70s m71: o trigger "Exit" usa a métrica do próprio script (valor 29 "Hunters near elder", Chebyshev ≤ 4). Ele fecha a
    missão com o caçador em (59,19), a ~5 no ponto fino, e o teste passou a usar essa métrica.
- Bateria: tsc, test:sim, test:script 49/49, test:campaign 41/41, golden 80,95 % (CI ok), loadcmp 46/46 ×2, tickcmp `--all` 100 % e
  `--joins` (só a m30 em 2037).
- Fica: o `attachFollowers` continua [est] (o original não faz os companheiros defenderem o herói sozinhos). Próximo da fila: a
  formação #25.

# Levantamento: a formação do grupo, #25 (2026-12-03, noite; antes de mexer no código)
- **O original tem formação, e só no comando de andar do grupo.** AI_GroupCmd_Move 0x5703c0 e AI_GroupCmd_Swarm2 0x57063e (o mesmo
  corpo, `groupCmdWalk` no orders.ts) leem a formação do dono, [jogador+0x34]+0x1f:
  - 0: todos andam para a célula do clique (0x56d032).
  - 2: o grupo anda em formação só se nenhum membro está a mais de mundo+0xa724 células do centroide (AI_GroupMaxScanRange
    0x56f850).
  - Outro valor ≠ 0: sempre em formação.
  - Em formação, cada membro guarda o deslocamento até o centroide em IA+0x24/+0x26 e anda para destino + deslocamento. O grupo anda
    na menor velocidade dos membros (+0x44 do grupo, lido por 0x55915a e pelo 0x573198).
  - O IA+0x24/+0x26 só é escrito ali: nada no exe o relê para refazer a formação durante a marcha. Não há posto atrás do líder, e
    nenhuma formação existe fora do comando 4/5.
- **Quem põe o byte:**
  - Ctrl+F (cliente 0x41f040: +0xab0 = (+0xab0 + 1) % 3, mensagem 0x61 + valor) manda o pacote 0x46 sub 2 com o valor (0x41a617).
    O servidor (0x4f515d, `case 0x46`, sub 2) traduz cliente → byte: Off 0 → 0, Auto 1 → **2**, On 2 → **1**, e chama 0x5737ba
    (`[jogador+0x34]+0x1f = valor`).
  - O script "Set formation" (0x577c8d → 0x5737ba) põe o byte cru.
- **O movimento de grupo do clique:** o cliente 0x418bc3 manda UM pacote 0x16 com a célula clicada e os ids de toda a seleção
  (+0x9d0), sem espalhar destinos. O servidor (0x4f515d sub 4) faz um grupo novo com todos e chama 0x5703c0 uma vez.
- **No nosso hoje:**
  - (1) O `PlayerRec.formation` nasce 2 e nunca muda: a opção Formation Mode não chega ao exe. O `applyAiSettings` grava
    `playerAi.formation` com outro código (off 0, auto 1, on 2), e só o `formationCell` do motor antigo o lê.
  - (2) O `orderMove` da MissionScene espalha os destinos (`spreadTargets`, nosso) e dá uma ordem por unidade, cada uma no seu grupo
    [est]. Assim o 0x5703c0 nunca vê mais de um membro.
  - (3) A formação do motor antigo (`formationCell`, `formationSlot` do `attachFollowers`, a ordem "follow") é invenção nossa [est
    notes/ai-behaviors.md]: uma fila atrás do líder pelo rumo dele.
  - O script "Set formation" não faz nada (host.ts).
  - Os pares do 0x5703c0 no corpus são todos do herói sozinho (deslocamento 0). O ramo com vários membros e os valores 0 e 1 não têm
    par.
- **Plano:**
  - (a) A opção Formation Mode e o script "Set formation" passam pelo 0x5737ba no `PlayerRec` (o Ctrl+F com a tradução do 0x46 sub 2).
  - (b) O clique de andar/enxamear com vários selecionados vira UMA ordem do cliente com todos (`clientOrder` com a seleção inteira e
    a célula clicada); sai o `spreadTargets`.
  - (c) Sai a formação do motor antigo (`formationCell`, `formationSlot`, `playerAi.formation`).
  - (d) Pares: um cenário sintético na m60 (herói + Dina) com o pacote 0x46 (Off/Auto/On) e andar com os dois, sondando 0x5703c0 e
    0x5737ba.

# A formação do grupo pelo exe, #25 (2026-12-03, noite)
- Feito como no plano acima:
  - (a) `World.setFormation(p, v, client)`: Formation Mode (`applyAiSettings`) → `clientFormation`, a tradução do 0x46 sub 2 do
    0x4f515d (0 → 0, 1 → 2, 2 → 1, outro → 2) → 0x5737ba no `PlayerRec`. O script "Set formation" (host) põe o byte cru.
  - (b) `World.commandGroup`: andar com vários selecionados vira UM `clientOrder` com todos e a célula clicada, num grupo só (o 0x5703c0
    anda em formação pelo byte). Cada unidade segue o resto do `command` como antes, e a fila do cliente guarda a seleção inteira.
    O `PartyControl.orderMany` troca o `AiMode` dos aliados e chama o `commandGroup`. O `orderMove` da MissionScene passou a usá-lo, e
    o `spreadTargets` saiu (com o teste dele no hotkeys.ts).
  - (c) Saíram o `formationCell`, o `formationSlot` e o `playerAi.formation`. O "follow" do motor antigo anda até o líder, sem posto
    em fila.
- Oráculo:
  - O `resume.apply_action` ganhou a ação "formation" (`Oracle.option`): o pacote 0x46 como o cliente 0x41a617, no pacote estático
    0x68f610. No de comando, a contagem de unidades da ordem anterior ficava e o tique seguinte caía em 0x4936ea.
  - Cenário `m60_formation`: On, andar herói + Dina; Off, andar; Auto, andar; andar de novo. A sonda grava 0x5703c0 5/5 (três com os
    dois membros e o deslocamento real) e 0x5737ba 3/3 (confirma a tradução 2 → 1, 0 → 0, 1 → 2).
  - A mutação no deslocamento (dx + 1) cai: m60_formation 2/5.
- Teste novo, ai.ts "[formação]": a opção dá os bytes 0/2/1; a seleção vira um grupo; em On cada um anda para destino + deslocamento;
  em Off os dois vão à célula do clique.
- Bateria: tsc, test:sim, test:script 49/49, test:campaign 41/41, golden 80,95 % (CI ok), loadcmp 46/46 ×2, tickcmp `--all` 100 % e
  `--joins` (só a m30 em 2037).
- Fica:
  - O enxame com vários selecionados ainda vai como andar (o `command` não distingue o pacote 0x1a → 0x5709b8 → Swarm2) [est, como
    antes].
  - O cliente ajusta a célula clicada bloqueada para a livre mais próxima (`nearestFree` no `orderMove`) [est].
  - A ordem dos membros é a da nossa seleção; o original percorre o CMap +0x9d0 [est].

# O que falta para "sem divergência nomeada do motor antigo" (2026-12-03, noite)
- A fila da F2 acabou; a lista completa e atual das pontes do motor antigo e dos [est] da partida real está no PLANO (estado da F2),
  em 14 itens do menor/mais isolado ao maior. Cada item sai num commit com pares e a bateria, e é riscado lá. O que sobrar sem como
  provar pelo exe (funções com exec 0 sem cenário que as execute) fica justificado aqui.
- Levantamento por grep nas pontes: `hookRelease`/`castFromPoint` (só o ramo de [0x672f64] no Summon/Animate), `releaseSpell`
  (script), `stepTraps` (0x57a47d), `poisonTick` e `applyBuffs` (efeitos fora da lista +0x20), `legacyAi`/`legacyOrder`/`legacyThink`
  (modos e ordens sem `case` executado), `syncCombat` nas unidades sem `exeBase`, e os 32 [est] do world.ts.
- Começo pelo enxame (pacote 0x1a → 0x5709b8).

# Enxame pelo pacote 0x1a (item 1 da lista; 2026-12-03, noite)
- Original, cliente: o clique na vista (0x4175c7) escolhe o pacote pelo cursor (0x41e6b0(0x604500)). Cursor de enxame
  (`graphics\cursors\swarm`, [0x626cc0]: o modo Swarm, comando 6, ou Ctrl no chão sem unidade, pela escolha do cursor em g_400000) → 0x418d78: pacote
  0x1a com a célula (+0xa/+0xc) e a seleção +0x9d0, com ou sem unidade sob o cursor. Cursor de ataque ([0x626cc4]) → na unidade o 0x19
  (0x418cb3), no chão o 0x16 (0x418bc3, andar): o "atacar no chão" do original é andar, não enxame. No minimapa (0x4ad00e) o cursor
  de ataque dá 0x19 na unidade e 0x1a no chão.
- Servidor: 0x1a − 0x12 = caso 8 do 0x4f515d → 0x5709b8(grupo, x, y) → AI_GroupCmd_Swarm2 0x57063e (o corpo de `groupCmdWalk`, comando
  5) → no pensamento do grupo 0x572e1e: inimigos vistos → alvos e ataque; nenhum → o andar do grupo (0x573198).
- Porta: `ClientOrder.Swarm = 8` no `clientOrder`; o `command` manda o 0x1a para `move` com `attackMove` (uma unidade ou a seleção do
  `commandGroup`, um pacote só). O ataque a cada 4 tiques do motor antigo no `act` (enxame do motor) só vale fora do porte
  (`!u.exeTask`). MissionScene: o modo de ataque no chão passou a andar (`attackMove: false`), como o 0x418bc3.
- Oráculo: ação "swarm" (`vclock.CMD["swarm"] = 0x1a`; `resume.apply_action`). Cenário m60_swarm (formação On com herói + Dina, Off,
  herói só, Dina só) → 0x5709b8 4/4, 0x57063e 4/4, 0x572e1e 28/28. Mutação (comando 5 → 4 no Swarm2) cai 0/4.
- Teste ai.ts "[enxame]": um grupo com as duas e o comando 5; no caminho o grupo ataca o orc que vê. Com andar no lugar do enxame, os
  dois checks falham.
- Bateria: tsc, test:sim, test:script 49/49, test:campaign 41/41, golden 80,95 % (CI ok), loadcmp 46/46 ×2, tickcmp `--all` 100 % e
  `--joins` (só a m30 em 2037).

# A ordem da seleção e a célula do clique (item 2 da lista; 2026-12-03, noite)
- Original, cliente: 0x418bc3/0x418d78 percorrem o mapa +0x9d0 da vista (0x420140 início, 0x420160 GetNextAssoc) e põem no pacote o id
  +4 de cada objeto com +0x80 ≠ 0 (0x41eb40: selecionado). O mapa é um CMapWordToPtr (construtor 0x41ff30: 17 baldes; hash 0x422210 =
  `(id & 0xffff) >> 4`; SetAt põe a entrada nova na cabeça do balde; 0x41fff0 a tira) com TODAS as unidades que o cliente conhece,
  chaveadas pelo id. Ordem: balde crescente, no balde a mais nova primeiro.
- Conferido no oráculo (rascunho fora do git: varre a memória pela vtable 0x5cb1b8 e percorre os baldes): na imagem m10_start_s1 o
  mapa tem 46 unidades, o herói (id 1) selecionado e só ele no balde 0; no balde 6 a ordem é 24591, 24590, 24589, 24585, 24584, 24583,
  24581, 24588, ... — a ordem em que o cliente as recebeu (pela rede/visão), não a dos ids. O mapa é o mesmo em qualquer missão e
  tique da junção (o cliente da imagem não processa os pacotes do servidor), então essa ordem não tem prova no oráculo: [est] com a ordem
  de criação no mundo (`World.units`), que para as unidades do jogador (sempre vistas) é a de chegada.
- A célula: 0x417f31 só converte o y da tela na linha pelo relevo; o cliente manda a célula do cursor mesmo bloqueada. O `nearestFree`
  do `orderMove` saiu; quem resolve é o andar do servidor (0x56d032).
- Porta: `World.commandGroup` ordena a seleção (balde do id +4 `rec.f04`, depois a mais nova); teste ai.ts "[seleção]" (ids 2, 1 no
  balde 0 e 16 no balde 1 → 2, 1, 16; sem o balde daria 16, 2, 1).

# Regeneração e visão do herói pelo registro (item 3 da lista; 2026-12-03, noite)
- O caminho do exe: 0x4ea6ab → Human_CreateByName → 0x50e173 → 0x50ec60 (padrões: +0x98 = 100, +0x9e = 0x32) → o leitor do modelo
  humano 0x514cf2, que lê Body/Reaction/Mind/Spirit, vida, mana, velocidade, giro, visão, defesa e as habilidades, mas NÃO as colunas
  healthregeneration/manaregeneration (o 0x5114f3 dos monstros também não). Então 100/50 é o padrão do construtor, em qualquer classe:
  os despejos m10_start_s1 (lutador) e m10_hydun_x1 (maga) dão 100/50. A visão: o 0x51366b põe +0xa4 (i16) = ftol(((Mind + Reaction)
  ÷ 25 + 4) × 256) — 1648 no original; o byte +0xa5 é a parte inteira.
- Antes: o `createHeroRec` punha por cima os dados do herói (`heroStats`: mana 0 no lutador; visão 6,44 sem o truncamento ÷ 256) e o
  `recomputeHero` os mantinha. Agora: nada por cima; `recStats` lê a visão de +0xa4 ÷ 256 (nos monstros o byte baixo é 0: a mesma
  visão inteira), o `recomputeHero` a tira do registro menos os efeitos (`buffSum` "sight", como o ataque), e o `applyCreatedRec`
  copia o +0xa4 do registro criado (o mundo só reescreve o byte alto pelo `sightOf`).
- Conferido: lutador e maga com +0x98/+0x9e = 100/50 e +0xa4 = 1648 (vista 6,4375) depois de 40 tiques; inventory_test ganhou a
  verificação (25/25).
- Bateria: tsc, test:sim, test:script 49/49, test:campaign 41/41, golden 80,95 % (CI ok), loadcmp 46/46 ×2, tickcmp `--all` 100 % e
  `--joins` (só a m30 em 2037).

# Os ids do servidor na partida real (item 4 da lista, ampliado; 2026-12-03, noite)
- Achado: o id +4 de toda unidade da partida real era o `nextId` do motor (contador comum a sacos e projéteis). Só os estados
  importados traziam o do original (`regenSlot`), e por isso o tickcmp `--joins` (que importa o T=0) não o via. O id entra na trava
  `segundo % 4 == id % 4` da regeneração (0x50fc5a), na ordem do servidor dos cadáveres e na seleção do cliente (o balde do item 2).
- Original:
  - 0x52b281 (a unidade do mapa entra na lista): +4 = +8 (id do .alm) + 0x6000. O 0x52c1be faz o mesmo para outro tipo de objeto.
  - 0x52b246 (a dinâmica: invocada, criada) e os outros chamadores de 0x4f8d90 (0x4f254b herói, 0x4f312a companheiros, 0x4f36c0, o
    pacote do cliente, a trapaça 0x4f89d1): o menor id livre do mapa de bits [0x6c9628] (0xc00 bytes, 0x6000 ids). 0x4f8cc9 o zera na
    troca de mapa, com o 0 ocupado.
  - O id volta (0x4f8d3d): no Corpse_Decay quando o corpo some (tipo +0x4a < 2), no 0x52b459 quando quem some ao morrer (tipo > 1) sai
    da lista, no 0x4f312a (os companheiros anteriores) e nos destrutores 0x5200bd/0x52a7fc. A carga do save (0x52cf8d) marca o id de
    cada objeto.
  - O saco também tira id (Sack_Add 0x52ab07 → 0x52a683/0x52a71d → 0x52a780; o destrutor 0x52a7fc o devolve).
- Porta: exe/ids.ts com as quatro funções. O mapa de bits fica em `WorldRec.idBits`. O `World.spawn` dá +4 = `init.serverId` (o
  carregador passa 0x6000 + scriptId) ou 0x4f8d90. O `regenSlot` e a reescrita de +4 no `syncCombat` saíram. O `corpseDecay` libera
  o id, e a morte consumada de quem tem tipo > 1 também. `World.rebuildIds` (0x4f8cc9 + 0x4f8cec de cada unidade) roda no fim do
  `restoreWorld` e do `applyState` importado.
- Prova:
  - `tools/re/oracle/synth_ids.py` roda os quatro no Unicorn sobre 39 mapas de bits (vazios, palavras cheias, bits soltos, o bit 31,
    ids em 0x5fff/0x6000/0xffff): 851 casos em refs/oracle/synth_ids. O exe_ids.ts (novo, no test:sim) dá 0x4f8d90 37/37, 0x4f8cec
    407/407 e 0x4f8d3d 407/407. A mutação do bit (`& 0xf`) cai: 301/407.
  - Na partida: os ids das unidades de `buildMission` nas missões 30, 31, 50, 60, 70 e 110 são exatamente os dos despejos das
    junções. Só falta o 2, o companheiro, que o rascunho não criava; no teste, com a Dina, herói 1 e Dina 2.
- A invocada (Summon/Animate Dead) não passa pelo `spawn`: o `summonPlaced` lhe dá o 0x4f8d90 no lugar do 0x52b246. necro.ts
  confere herói 1, 1.ª invocada 2, as vivas sem repetir e o mapa de bits igual aos ids em uso. No teste, a 1.ª se desgasta e some
  durante os lançamentos, e a 9.ª nasce com o 2 de volta. As que sumiram ficam com +4 = 0 e o bit livre.
- Fica, com o item 9: os sacos não tiram id (o nosso saco é do motor antigo). Também não se sabe se os sacos no chão do mapa
  (21, 41...) vêm antes do herói na carga; nenhuma junção tem um.
- Bateria: tsc, test:sim, test:script 49/49, test:campaign 41/41, inventory_test 25/25, golden 80,95 % (CI ok), loadcmp 46/46 ×2,
  tickcmp `--all` 100 % e `--joins` (só a m30 em 2037).

# O reaproveitamento de [0x672f64] no Summon e no Animate Dead (item 5 da lista; 2026-12-03, noite)
- Original (Spell_Apply 0x519db8, casos 0x19 0x51a595 e 0x16 0x51a91f): antes do `new`, o laço em [0x672f64]+4 (= contentor+0x24)
  pega o 1.º objeto com +0x13c > 4 (corpo desfeito), o tira da lista dos cadáveres [[0x6044c4]+0x7c]+0xc (+4 = contentor+0x44; 0x53afb0)
  e o usa no lugar do novo: sem o `new` 0x208 + 0x50dc2b (e sem o 1.º sorteio do rumo, o do 0x50e173 sem nome), sem o 0x52b22a (ele
  já está na [0x672f64], no mesmo lugar). Depois, igual nos dois: vtable+0x38 (0x50ee14 no monstro: solta +0x68/+0x64, +0x1c0, +0x1c4,
  +0x7c, +0x78, +0x74, +0x140), o 0x50e173 com o nome, a colocação e o 0x52b246 (o id novo). O objeto de mapa +0x10 fica (nem o
  0x50ee14 nem o 0x50e173 o tocam).
- No Animate Dead o reaproveitado pode ser o próprio corpo: o corpo vai ao estado 5 antes do laço, e se ele é o 1.º desfeito de
  [0x672f64] (um levantado que morreu e virou corpo), os atributos que o caso copia do corpo saem do objeto já refeito pelo 0x50e173.
  Só acontece com Ghost (0x45): zumbis e esqueletos (0x52..0x62) não se levantam de novo. A invocação do Summon nunca vira corpo
  levantável (+0x148 ≠ 0 → vida −10000 no Unit_Die → estado 5 no Corpse_Decay seguinte).
- Porta: `summonReusable` faz o laço e a retirada; os casos 0x19/0x16 pulam o sorteio e o AddTail quando há reaproveitado e passam o
  endereço ao gancho `summonCreate(nome, quem lança, reaproveitado)`. A ponte (`hookRelease` quando havia reaproveitável) saiu. No
  mundo, `summonCreate` tira a unidade desfeita (`dropUnit`: lista, `byId`, espelho) e a nova fica com o endereço dela; o save guarda o
  endereço das dinâmicas fora do sintético (`dyn.addr`); a vista some com a unidade que saiu do mundo.
- Junto, no `syncCombatRest`: +0x148 da invocação do motor antigo passa a ser o id +4 de quem invocou (o exe guarda param_1+4; é a chave
  do CMap do desgaste 0x50fc5a, cuja ordem decide os sorteios), não o endereço sintético; a invocação portada (`exeBase`) fica com o do exe.
- Prova: cena nova `synth_spells.py --scene reuse --t0 1600` (pasta synth_m10_reuse): duas invocações; no tique 1 Unit_Die nelas
  (estado 5 no 2.º segundo); no tique 60 Summon e Animate Dead em (40,38) reaproveitam as duas e um 3.º Summon cria objeto novo; depois
  um Animate Dead em (35,39) (o corpo posto no estado 4: Ghost), o Ghost com vida −11 e Unit_Die (corpo, estado 2) e o Animate Dead
  de novo nele: reaproveita a si mesmo. 0x519db8 8/8 (o replay do fnprobe é idêntico nos reaproveitamentos; nos `new` ele não
  refaz, como no synth_m10_summon). O exe_spells passou a conferir as três listas do contentor no Summon/Animate (a lista que o original
  não escreveu fica igual à do "antes"). O par do 0x50e173 nomeado é o seq + 1 no reaproveitado (o seq + 2 no novo). As chaves do mapa
  dos pares nomeados ganharam o episódio (`RUN.ep`): os seq da cena nova coincidiam com os do synth_m10_animate_t1600. Mutações: o sorteio
  descartado no reaproveitado cai (5/6), a retirada dos cadáveres cai (cadáveres +0x44.count 6 ≠ 5), o AddTail repetido cai. O
  `src` (os atributos do próprio corpo) não tem como cair no arnês: lá o "antes" do objeto já é o refeito; vale pela leitura do C.
- necro.ts: a 9.ª invocação (o id 2 de volta) fica no endereço da 1.ª, que saiu do motor, no 1.º lugar da [0x672f64] e fora dos
  cadáveres; o save/load do teste já passa pela invocação reaproveitada.

# Os chamadores do script pela fantasma (item 6 da lista; 2026-12-03, noite)

- Exe: "Cast spell to unit" (ação 24 = 0x18, 0x578440) chama 0x4f0832(mundo, de x, de y, unidade, magia, (short)poder) e "Make spell
  effect" (21 = 0x15, 0x5783be) chama 0x4f086f(mundo, de x, de y, para x, para y, magia, poder; poder 0 → 99). Os dois criam a
  unidade-fantasma 0x4f06ac, que lança no tique seguinte (Spell_Apply 0x519db8), como as armadilhas. Ordem dos parâmetros da ação
  conferida no oráculo: na m96 as três fantasmas nascem com a magia 0x12 e os poderes 0x64, 0x8000, 0x8000.
- Porta: `World.scriptCastOnUnit`/`scriptSpellEffect` (exe/trap.ts `fn_0x4f0832`/`fn_0x4f086f`); `host.castSpellOnUnit` e
  `host.spellEffect` saem de `castAtPoint`/`castFromPoint`/`releaseSpell` do motor antigo. As magias do script nos mapas são
  Blizzard (m53), Poison Cloud (m60/m95), Wall of Earth (m71) e Stone Curse (m96): todas são `case` portados do Spell_Apply.
- O que muda na partida (m96, oráculo `join_episode.py --mission 96 --ticks 400 --id m96_join`, +0x144 das estátuas): só a estátua 20
  (poder 100) vira pedra, no tique 7, e a pedra acaba no 98. A 21 e a 22 (poder 0x8000 = −32768 como short) não viram pedra. A 21
  (kind 105) lança Shield (27) em si no 13 e Invisibility na 22 no 50, que fica invisível até o fim (820). O motor antigo petrificava
  as três e o teste esperava isso. No enigma, Invisibility na 20 e na 21 já abre o teleporte no original (a 22 está invisível pela 21).
  O teste da m96 passou a conferir esse estado e a tentativa errada passou a ser só a 20.
- Prova: m96_join entrou no `tickcmp --joins`. A corrida livre bate até o T=116 (a pedra, o Shield e a Invisibility nos mesmos
  tiques). No T=117 o rng diverge: os 3 sorteios do 0x57afd0 (sítio 0x57aad9: o apoio da 21) são os do original (fnprobe, args
  0/4/0), e depois deles o nosso faz 5 do olhar em volta (0x56e629), que o fnprobe não traçou no original. O passo reancorado do T=117
  é idêntico, então a causa é estado que o tickcmp não compara (item 11). Os reancorados
  T=6/38/42 são da importação: o applyState não traz as fantasmas nem a magia escolhida (+0x78, não modelada).
- Save: o script lança agora em missões com save no meio (saveroundtrip m10/m77...), e as fantasmas já destruídas ficam no espelho
  das unidades (0x53ca10 não as tira [est], desde as armadilhas). O snapshot passou a guardá-las (`spellObjs.pd`, mesmo formato das
  vivas, fora da lista +0x2c). Reconhecidas pelo id +4 = 0, que nenhuma unidade tem (o 0 do mapa de bits é reservado pelo 0x4f8cc9).

# A lista [[0x6044c4]+0x7c]+0x10 e o `stepTraps` (item 7 da lista; 2026-12-03, noite)

- O 0x57a47d (no pensamento 0x56fe4d, depois dos jogadores) anda a lista +0x10. Cada objeto tem +0x40 → [magia, poder, x, y], +0x3c
  raio e +0x14. Ele escolhe um alvo pelo 0x57a307 e lança pela fantasma (0x4f086f / 0x4f0832). O 0x5201b2 (prédio destruído) tira dela
  os objetos da célula. No corpus o laço nunca rodou (0x57a307 exec 0).
- Varredura do .text (`tools/re/scan_field_refs.py --ptr 0x7c --field 0x10`): só 0x4ec95e/0x4eced5 (o Serialize do save: CObList
  0x53bbd0, que devolve a lista salva), 0x520243/0x52027a (0x5201b2) e 0x57a493 (0x57a47d). Pelo `this`, os métodos do registro
  (0x4f01ce construtor, 0x4f0246/0x4f02a0/0x4f03e9 destruição e RemoveAll) e as funções chamadas com ecx = [x+0x7c] (0x4f0548,
  0x4f0568, 0x4f0832, 0x4f086f, 0x4f04cf, 0x529ac2.., 0x52da4d, 0x53de20) não tocam this+0x10 para acrescentar. Nada põe objeto
  na lista, que fica vazia em todo estado alcançável. Não confundir com as armadilhas do MapRec (+0x34 da célula, 0x55ba36), que
  são outra coisa.
- Porta: `WorldRec.castObjs` (CListPtr vazia), `fn_0x57a47d` no lugar do gancho `traps` (que sorteava 0x57a409 por armadilha do
  motor antigo) e o laço do 0x5201b2. O corpo dos dois laços é NotPorted (0x57a307 `out`). Saíram `World.traps`/`stepTraps`/
  `addTrap`/`inTrapZone` (mortos desde o f85ed80, quando o "Set trap" passou ao MapRec). O save antigo com `traps` migra no restore
  para `exeSetTrap` (snapshot.ts, teste em test/snapshot.ts).

# Os valores/ações do script sobre os efeitos e a dissipação das nuvens (item 8 da lista; 2026-12-03)

- Os 4 do script que tocam os efeitos de magia (`exe/script.ts`): 0x5777d3 "Spell on Tile" (valor 0x19: a vaga `camada` do registro
  da célula pelo 0x55a82c ≠ 0), 0x577857 "Spell on Unit" (0x1a: o bit `1 << magia` do +0x144), 0x578696 "Tile Spell Duration" (ação
  0x1d: nas 6 vagas, a área cujo +0xc é a magia recebe +0x50 = duração) e 0x57871f "Unit Spell Duration" (0x1e: na lista +0x20, o
  efeito cujo +0xc é a magia recebe +0x42 = duração, sem limite nem filtro). Os valores escrevem em mundo + 4·índice + 0xc784.
- Pares: `tools/re/oracle/script_pairs.py` (a missão desde a carga, a sonda nas 4 funções; o `ctl_flush_tb` depois de ligar a sonda é
  obrigatório, senão os blocos já traduzidos do CMap::Lookup não registram leituras). m93/m94/m95: Spell on Tile 312; m96: Spell on
  Unit 39; m71/m95: Tile Spell Duration 3. O 0x57871f só aparece no m96, num gatilho que nunca dispara (v73 == 2; o incremento está
  num gatilho desligado com v73 < 0): 5 chamadas sintéticas nas estátuas.
- A dissipação: SpellArea_FireExtra 0x5189b5 (já portado pelo Light×Darkness) com os ramos do fogo (2/3 tiram as vagas 2 e 1) e do
  veneno (6 sai onde há fogo na vaga 0) provados pela cena `cloud` do synth_spells.py (synth_m10_cloud: MarkCells, Wall, ApplyAll da
  Fireball e Spell_Apply). Só as células cobertas perdem a nuvem: a "dissipação" do motor antigo tirava a nuvem inteira se o círculo
  encostasse [est], e o piloto da 95 passou a lançar uma Wall of Fire por linha de verificação.
- Arnês: a vtable da nuvem não é lida no 0x518833 (só +0xc, +0x42 e o raio +0x4d); o `spellObjFrom` reconhece a SpellArea pelo byte
  +0x4d..+0x4f lido sem o +0x4c (as outras classes têm u32 em +0x4c).
- Saíram `World.setBuffDuration`/`setAreaDuration`/`dispelledBy` e as pontes `dispelClouds` do pulso da Blizzard e do gancho da
  área. `poisonTick`/`applyBuffs`/`stepAreas` ficam, mas só agem sobre `buffs`/`areas` do motor antigo, que na partida real não
  nascem: os 29 `case` do Spell_Apply estão portados (a ponte `hookRelease` não é alcançada) e as áreas espelhadas do exe são inertes
  no `stepAreas` (sem dano, sem efeitos, `until` infinito). Sobram os saves antigos, os testes do motor antigo e a absorção da poção
  (item 12, uso de item 0x24).

# Morte: mochila, item, saco e loja (item 9 da lista; levantamento, 2026-12-03)

Estruturas (C do exe; nenhuma espelhada ainda: o `UnitRec` só tem `f7c: Obj7cRec` com o peso +0x20, e `f74`/`f78` como `ItemRec` parcial):
- **Mochila** (+0x7c da unidade; 0x24 bytes, construtor 0x5299b3): CObList (0x544930 → 0x544950, bloco 10; contagem +0xc lida por
  0x53de20 → 0x53de40), +0x1c índice de inserção (0x7fff = no fim), +0x20 peso = Σ contagem (+0x42) × peso (+0x4a). Destrutor com
  delete 0x493480 (→ 0x5299dd: RemoveAll 0x544c20 e o CObList 0x544d20).
- **Pack_AddItem** 0x529ac2 → 0x529ae2(pack, índice +0x1c, item): zera o byte +0x4d do item; se o item empilha (vtable+0x50 ≠ 0),
  procura na lista um de mesmo id (+0x40 u16, 0x544160) que também empilhe: soma a contagem +0x42, faz OR das flags +8, soma o peso e
  destrói o item novo (vtable+4 com 1). Senão insere na posição do índice (0x544d40 × índice, 0x544d70) ou no fim (0x544a50), e soma o
  peso.
- **Item** (classe com vtable; criado por Item_FactoryByName 0x4fba5f, 0x524070(min, max) dos sacos aleatórios ou pela loja): +8
  flags, +0x1c valor (o preço; Sack_UpdateValue soma), +0x3c modelo, +0x40 id u16 (classe (id >> 8) & 0xf, 0x53bff0), +0x42 contagem,
  +0x4a peso, +0x4d byte, +0x20 lista dos efeitos mágicos (já espelhada em `ItemRec.magic`), +0x84 magia da arma.
- **Saco** (0x50 bytes, vtable 0x5d1530, base de objeto de mapa 0x50d549; construtores 0x52a683 (mochila nova vazia) e 0x52a71d (a
  mochila recebida), ambos → 0x52a780): +4 id do mapa de bits dinâmico (0x4f8d90; o destrutor 0x52a7fc o devolve por 0x4f8d3d e
  destrói a mochila), +0x10 objeto de mapa (centro da célula: 0x551383, senão 0x54fca8), +0x1c valor, +0x3c ouro, +0x40 mochila,
  +0x44 "do herói" (o 4.º argumento), +0x48/+0x4a = 0, +0x4c = 0xffff (cliente).
- **Contentor dos sacos**: [[0x6044c4]+0x7c]+8 (0x1c bytes, 0x53ab10, criado na carga se não existe); o save o serializa por 0x52d5b2
  (junto do 0x53bbd0 da lista +0x10).

Quem faz o quê:
- **Sack_Add** 0x52ab07(contentor, célula, mochila, ouro, do herói): acha o saco da célula (0x553ab3 → 0x553ad1). Sem saco: `new 0x50`
  com a mochila recebida (0x52a71d) ou com uma vazia (0x52a683), posto no mapa por 0x52ad3d (0x5538c7; se não cabe, destrói o saco,
  devolvendo o id, e retorna 0). Com saco e mochila: tira e repõe o saco no contentor (0x53cbf0/0x544ed0) e junta a mochila recebida
  na dele (0x529e5b). Depois: ouro += , +0x44 |= do herói, valor refeito (Sack_UpdateValue 0x52a895 = ouro + Σ item+0x1c); se
  ⌊log10(valor)⌋ mudou, aviso ao cliente (0x503672) ou +0x4c = 0xffff no multijogador (+0x74). Conta em x87 (0x584de4 = log10,
  CRT_ftol): desmontar.
- **Sack_Create** 0x52acf6 = Sack_Add + aviso ao cliente. **Unit_DeathLoot** 0x5109f5 = Sack_Create na célula de unidade+0x10.
- **Unit_Die** 0x510a70 (já portado até os ganchos): +0x78 → mochila (vtable+0x48 faz o item; exec 0); +0x74 (arma) se o modelo do
  item [0xf] ≠ 0 (exec 0); vtable+0x4c (humanos: 0x512697, as 12 vagas de equipamento +0x20c..+0x238 → mochila, uma a uma); NPC ("NPC"
  no nome do modelo) ou +0x1a0: a mochila é destruída e nasce vazia; monstro (+0xe ≥ 0x40) sem +0x1a0: ouro (modelo 0x26..0x28) e
  item (0x29..0x2c: Shop_Init 0x5254e7 com {min, max, 100, 1, máscara}, Shop_Gen 0x525f67(100, 1, min, max, saída), um sorteado por
  Rand_Inclusive(n − 1), contagem 1, Pack_AddItem). Se a mochila tem itens ou há ouro: Unit_DeathLoot(mochila, ouro, dono+0x38 ==
  unidade) e a unidade fica com uma mochila nova. **O herói morto deixa saco no exe** (com +0x44 = 1); no motor antigo, não [est].
- **"Drop all"** (ação 0x14 do script, 0x578330): Unit_DeathLoot(mochila, 0, 0) SEMPRE (mesmo vazia: Sack_Add põe saco de valor 0) e
  mochila nova. O host (`MissionHost.dropAll`) hoje sai cedo sem itens nem ouro.
- **Sacos da carga**: o leitor do mapa 0x564072 (2765 bytes; Pack_AddItem para as unidades com `bags`) e os aleatórios 0x564b5a
  (0x524070, multijogador). O `buildMission` põe as `bags` em `u.items`/`u.gold` ou em `World.loot`.

O motor antigo hoje (ganchos de `DieHooks` em world.ts): `packDrop` zera `u.items/u.gold`; `lootItem` sorteia do `itemPool` por
preço, sem a máscara [est] (a loja não está portada; o sorteio do índice tem o consumo certo, GAME_DIFFS #84); `packCount` conta o
ouro como item [est: no exe o ouro carregado da carga é da mochila? a decifrar no 0x564072]; `sackDrop` → `World.addLoot` (um saco
por célula, sem id do mapa de bits: as invocadas que vêm depois ganham ids diferentes do exe); `onDieHuman` nada. O save guarda
`World.loot` (snapshot.ts) e `u.items`.

Corpus: nada disso roda nos 3 episódios-base; a m30_join (2400 tiques, 8 mortes) só chama o 0x53de20 (mochilas vazias, sem saco).
Ordem da porta: (2) cenas sintéticas com saco (unidade com itens morta por dano, monstro com ouro, dois sacos na mesma célula, o
herói, o "Drop all") e a mochila/saco espelhados com os pares de Sack_Add/Sack_Create/0x529ae2/0x52a780/Sack_UpdateValue;
(3) a loja (Shop_Init/Shop_Gen, máscara) com os pares; (4) o mundo lê os sacos do exe (apresentação, recolher, save) e sai o
`World.loot`.

## Item 9, etapa 2: a mochila e o saco pelo exe (2026-12-03)

- `sim/exe/sack.ts`: PackRec (+0x7c: CObList dos itens, +0x1c índice de inserção 0x7fff, +0x20 peso), SackRec (vtable 0x5d1530, os
  campos do levantamento), `WorldRec.sacks` (o contentor) / `sackObjs` / `items`. Portadas: 0x5299b3 (packNew), 0x493480
  (packDelete), 0x5234c2, 0x529ae2, Pack_AddItem 0x529ac2, 0x529e5b, 0x52a895, 0x52a780, 0x52a71d, 0x52ad3d, Sack_Add 0x52ab07 (o
  ⌊log10⌋ em x87 pelo `Math.log10` em double e truncamento; aviso ao cliente no gancho `SackHooks.clientSack`), Sack_Create 0x52acf6,
  Unit_DeathLoot 0x5109f5, "Drop all" 0x578330. Review: 0x52a683 (saco com mochila vazia: sem pares, as mochilas das unidades nunca
  são nulas) e 0x529fb6 (o item partido, contagem > pedida, faz clone pela vtable+0x40: NotPorted). MFC: CListPtr.addHead (0x544df0)
  e insertBefore (0x544d70).
- Pares: `tools/re/oracle/synth_sacks.py` (m10_mage_s102 a partir do tique 200: monstro com 2 itens morto, o dragão (+0x1a0), o
  aliado humano, três "Drop all" do herói na mesma célula (saco novo, junta, vazio), o herói morto com itens, os monstros com saque
  24581/24600/24583). `exe_sacks.ts` (no test:sim): 0x529ae2 43/43, 0x52a895 8/8, 0x52a780 5/5, 0x52a71d 5/5, 0x52ab07 8/8, 0x52acf6
  8/8, 0x5109f5 8/8, 0x529e5b 3/3, 0x578330 3/3; o arnês confere o mapa de bits dos ids, a mochila +0x7c de cada unidade tocada, os
  sacos vistos (campos, objeto de mapa, mochila), os itens vivos e a lista do contentor. `exe_combat.ts`: Unit_Die 0x510a70 4/4 nos
  pares de saco (o monstro com itens vira saco pela porta), +3 em gancho: o aliado e o herói (o item +0x78 que sai pela vtable+0x48
  → item vtable+0x3c 0x527b21/0x529392/0x528581/0x523754, o refazer dos atributos: ~4000 leituras no par; NotPorted 0x51266e e o
  0x512697) e a 24581 (a loja, etapa 3).
- Arnês: o 0x54fca8 lê o mapa por objeto+8 e a porta por `wd.map`; quando o par não leu [0x670e48] (0x52a780/0x52a71d), o mapa do
  teste vem do objeto de mapa.
- `death.ts`: sem os ganchos `packDrop`/`packCount`/`sackDrop` (o mundo ainda os passa), a morte usa a porta.

## Item 9, etapa 3: os itens e a loja pelo exe (2026-12-03)

- `sim/exe/items.ts`: as tabelas de itens lidas pelos endereços (`WorldRec.data`, ExeData: shapes 0x68f504, materiais 0x68f4f0,
  armaduras 0x68f52c, escudos 0x68f518, armas 0x68f540, itens mágicos 0x68f554, parâmetros 0x68f568); `ItemRec` com todos os campos
  da base e os bytes da classe (+0x54..). Portadas: os construtores (armadura 0x5275d2/0x52765b, escudo 0x528084/0x52810d, arma
  0x528a07/0x528a9b/0x528c92, mágico pelo nome 0x522fab e pela classe 0x522ee0 com 0x523148/0x523913/0x51e78e), o preço (vtable+0x4c:
  0x527862, 0x52823a, 0x528e04 com o "castSpell" 0x51f48d, 0x52340f; 0x51e318, 0x51e41a = ftol((1,5^(Σ/70) + 1) × Σ × 50)), a cópia
  de uma unidade (vtable+0x40: 0x527bba, 0x52959a, 0x5283df, 0x523839 com 0x5232bb) e a igualdade para juntar (0x52350b).
- `sim/exe/shop.ts`: a loja da Unit_Die (ShopRec: a prateleira +0x20, +0x34/+0x38/+0x54; os pesos gaussianos do +0 não têm leitor).
  Portadas: 0x52469e, 0x524768, 0x52545e, Shop_Init 0x5254e7, 0x524bca, 0x5247db (o preço sem +0,5; mágico e (short)+0x48 <
  pow(mínimo, 0,4) → destruído), Shop_BookList 0x524e31, Shop_Gen 0x525f67, 0x5259af, 0x525844 com o qsort do CRT (0x583a80, shortsort
  0x583c30, swap 0x583c90), 0x52571c, Shop_EnchantShelves 0x526b5d, 0x526ec4, 0x52714f, 0x51f7d3, 0x51f6af, 0x52397e, 0x527273.
  `death.ts`: sem o gancho `lootItem` (o mundo ainda o passa) a morte monta a loja, sorteia o item (0x510ddf) e o põe na mochila; os
  outros itens da saída ficam vivos sem dono (o destrutor do CArray 0x420ce0 só libera o vetor: vazamento do exe).
- A pilha não inicializada (justificado [est]): o 0x52571c, quando o 2.º item não é do tipo 1/2/7, zera local_14 em vez de local_10 e
  compara 0 com o [ebp−0xc] que estava na pilha. No qsort do VC6 esse endereço é Q−0x1c (comparador chamado pelo qsort) ou Q−0x40
  (chamado pelo shortsort), Q = esp do qsort depois do prólogo. Escrevem neles, durante a ordenação: o próprio comparador (local_10
  quando o 2.º é 1/2/7), o push edi do shortsort (Q−0x1c = o lo dele) e o push ecx do 0x421310 que o 0x41e7e0 do comparador do nível
  do qsort chama (Q−0x40 = o CArray das colunas); o swap e o resto não chegam lá (contado instrução a instrução). Antes do qsort elas têm
  o que sobrou das chamadas de antes: no emulador, CRT 0x58b88e/0x58c0d3/0x58b8c9 (pow/log do encantamento) em Q−0x1c e o comparador da
  ordenação ANTERIOR em Q−0x40 (persiste de uma morte para a outra). A porta modela as escritas (`QsortStack`) e guarda o par entre
  ordenações (`WorldRec.qsortStack`, 0/0 no começo); o valor inicial depende de código que não é da loja e não tem como ser provado.
  Só importa com 0x4000000 (poções e livros na saída) e muda a ordem da saída, logo o item sorteado.
- Pares: `tools/re/oracle/synth_shop.py` (m10_mage_s102 a partir do tique 200: as oito configurações (min, max, máscara) do saque dos
  modelos de monstro, um tique entre elas; ~37 s) e `dump_item_tables.py` (refs/oracle/item_tables.json: as tabelas inteiras da
  imagem, para o que o par não leu); `qsort_stack.jsonl`: as duas palavras na entrada de cada qsort. `exe_shop.ts` (no test:sim,
  ~33 s): os construtores 859/12/476/87/87, os preços 860/12/1158/366, as cópias 4028/97/1843/373, 0x52350b 2962, 0x51e318 25,
  0x51e41a 2030, 0x51e78e 105, 0x52545e 16, 0x524768 8, Shop_Init 8/8, 0x524bca 18, 0x5247db 1419, 0x524e31 3, Shop_Gen 8/8, 0x5259af
  567, 0x525844 8/8, 0x52571c 2960 (o resultado dos pares com a palavra não inicializada é conferido pela ordenação inteira), 0x526b5d
  4955, 0x526ec4 3898, 0x52714f 1064, 0x51f7d3 43736, 0x52397e 683, 0x527273 16. `exe_combat.ts`: o Unit_Die 0x510a70 do monstro
  24581 (a loja) passa pela porta (5/5 em synth_m10_sack, +2 em gancho: o humano).
- Arnês (exe_recon.ts): as leituras de 8 bytes do par vêm como u64 no JSON e o `JSON.parse` perde os bits baixos (1,3 → 1,29999999999995):
  os doubles das tabelas vêm do despejo; a lista de efeitos do item com só a contagem lida ganha efeitos desconhecidos; num item novo, os
  bytes que o original não escreveu depois da alocação são o resto do bloco (o mesmo bloco serve de vetor do CArray entre duas vidas
  de item); o `allocsOf` classifica cada escrita do CList embutido (construtor 0x5d1d74 → 0x5d0e60, destrutor 0x5d0e60 → 0x5d1d74) em
  vez de excluir o endereço para sempre.

## Item 9: o item que sai da unidade pelo exe (2026-12-03)

- `sim/exe/equip.ts` (o lado de vestir continua em create.ts sobre `CreateItem`): vtable+0x48 da unidade 0x51266e (humano/herói) e
  0x5108c6 (monstro; a vtable+0x5c 0x5423c0 só lê +0x1c), a vtable+0x4c dos humanos 0x512697 (lugares 1..12 → vtable+0x48 →
  Pack_AddItem; lugar vazio → nada), a vtable+0x3c do item: 0x527b21 armadura (só com equipamento: peso −, defesa − no bônus +0xfe e
  na unidade +0xbe, o lugar do byte +0x54 zerado, +0x150 |= 0xc000, efeitos), 0x528581 escudo (+0x78 = 0), 0x529392 arma (golpe −
  pela classe [5] < 10 / 0xb / 0xc, ataque −, tipo 0, vtable+0x58, alcance − (+0x54 − 1), charge 8 / relax 4, peso −, +0x150 |=
  0x34000, a magia +0x84 destruída — vtable+4 = 0x543010 → 0x51937b, só o destrutor de CObject —, +0x74 = 0), 0x523754 mágico (só o
  "Unknown item takeoff" no registro: stub); 0x5237c9 (vtable+0x44 de cada efeito do item, `fxVt44`) e 0x515746 (o bloco de defesa
  subtraído). `UnitRec.slots` = os ponteiros +0x208 + 4i (i = 1..12). Fora do fecho do port_status.tsv (só chamadas por vtable).
- `death.ts`: o escudo +0x78 e a arma +0x74 (modelo do item [0xf] ≠ 0) saem pela vtable+0x48 para a mochila; a vtable+0x4c recebe a
  porta quando o mundo não passa `onDieHuman`. `vt4c` (vtables.ts) recebe o tratador do humano do chamador.
- Provas: `exe_sacks.ts` 0x512697 2/2 (o aliado humano: armadura com efeitos, ~1000 escritas; o herói); `exe_combat.ts` Unit_Die
  0x510a70 7/7 em synth_m10_sack sem gancho nenhum (saem `packCount` e `effectsOnDie` do arnês: a mochila e os efeitos +0x20 pela
  porta) e 4/4 + 1/1 no corpus; `exe_regen.ts` (World_SecondTick → Unit_Die) sem ganchos e sem HOOKED. Mutações conferidas: sem zerar o
  lugar → slots[4] diverge; sem o 0x515746 na unidade → +0xbe diverge no herói.
- Arnês: `unitFrom` lê os lugares do corpo dos humanos e do herói (o mesmo endereço = o mesmo `ItemRec` entre +0x68/+0x74/+0x78 e os
  lugares; no monstro +0x208.. não é lugar, o objeto é menor: lá aparecem valores como 0x4b0091) e o `checkUnit` confere cada lugar
  só na unidade remontada da memória da própria chamada. A criação (create.ts: 0x527a13/0x52846b/0x5290cc sobre `CreateItem`) ainda
  não põe o item no lugar: os pares do Summon, do reaproveitamento e da armadilha (0x519db8, 0x510089, 0x4f04cf) mostram o lugar
  escrito na criação. Fica para a etapa 4 (o item da criação vira `ItemRec` e vai para o lugar), junto com ligar a morte no mundo.

## Item 9, etapa 4a: as tabelas de itens do mundo (2026-12-03)

- `tools/data/item_tables.py` (o `derive.py` também o chama): da data.bin (databin.parse) as tabelas na ordem do exe, com o registro 0
  vazio de armaduras/escudos/armas/mágicos (o exe não o serializa; 31/10/28/97 registros, shapes 7, materiais 16, parâmetros 50) →
  `game/public/data/item-tables.json` (fora do git, como o resto de public/data).
- `sim/exe/itemdata.ts`: `exeDataFromTables` monta a imagem: cabeçalhos dos CArray nos globais 0x68f4f0.. (+4 dados, +8 quantidade) e
  os registros num heap sintético em 0x60000000, nos deslocamentos do exe (shape/material: +4 nome, +0x20 os 9 doubles; parâmetro: +4,
  +8 colunas; armadura/escudo/arma: +4, +8 colunas, +0x1c os 14 bytes; mágico: +4, +8, +0x1c o byte da data.bin em u32, +0x40 o texto).
  `mission/setup.ts` a põe no `WorldRec.data` (por ora sem leitor no mundo: a morte ainda passa os ganchos).
- Prova: `test/exe_itemdata.ts` (no test:sim) compara a imagem com o despejo da imagem do exe (refs/oracle/item_tables.json) por tudo o
  que exe/items.ts e exe/shop.ts leem: 239 registros iguais (nomes com o NUL, colunas, os 14 bytes, os doubles bit a bit, o byte e o
  texto dos mágicos).

## Item 9, etapa 4b-1: o item pelo id (2026-12-03)

- `exe/items.ts`: 0x4fbf01 `itemById` (thiscall, o `this` só é repassado; ret 4): slot = bits 8..11 do id; slot 0xe → classe = o byte
  baixo, shape/material 0; senão shape bits 5..7, material 12..15, classe 0..4; e 0x4fbf99 `itemFactory` (slot 1 arma, 2 escudo,
  3..0xd armadura, 0xe mágico pela classe; outro → 0). O id do items.json é o +0x40 do exe (0x544120), então este é o caminho do
  mundo do id para o `ItemRec` (a carga dos sacos do mapa 0x564072 e o script 0x57800b também o usam).
- Pares: `tools/re/oracle/synth_itemid.py` (m10_mage_s102, tique 200: 0x4fbf01 com cada id do items.json e os ids 0 e 0xf00; 2 s;
  replay 10/10 + 10/10). `exe_shop.ts`: 0x4fbf01 514/514, 0x4fbf99 514/514.
- O que o items.json (tools/data/derive.py) diz e o exe não, nos 512 ids, pela porta sobre a imagem do mundo (item-tables.json):
  420 iguais em id, preço (+0x1c) e peso (+0x4a); 58 pergaminhos com outro preço (o exe: 100, 1000, 5000.. = a coluna da tabela;
  o items.json: 41, 58, 83..), livros e poções com +0x4a = 1 (o items.json: 10, 5, 2, 3), os 19 itens de missão com preço −1 (0 no
  items.json). Diferença de dados da apresentação (loja da campanha, peso no inventário), não da porta: fica para quando o inventário
  e a loja lerem o `ItemRec` (seguimento, não corrigido aqui).

## Item 9, etapa 4b-2: a mochila no mundo (2026-12-03)

- Toda unidade do mundo nasce com a mochila +0x7c (`World.adopt`: o 0x50e173 a cria no construtor de toda unidade, new 0x24 +
  0x5299b3; a criação portada só a criava no herói); `WorldRec.allocPack` dá endereços sintéticos 0x25000000.. O herói nasce com a
  do perfil (0x4ea6ab): os itens carregados do `HeroState.inventory` pelo id (0x4fbf01), um por unidade da contagem, pela
  Pack_AddItem (empilham) — o peso +0x20 sai deles (2 poções = 2: +0x4a = 1 nas poções, o items.json diz 2); os vestidos ficam fora
  (vtable+0x44). Sem as tabelas na partida fica o peso da ficha.
- `Unit.items` é a vista da mochila (`packIds`: o +0x40 de cada item, repetido pela contagem +0x42). Escrever (`packSetIds`): o que
  sobra sai do primeiro item de mesmo id pelo 0x529fb6 (o ramo do item partido portado: +0x42 −= n − 1 e a vtable+0x40) e é
  destruído; o que falta entra pelo 0x4fbf01 + Pack_AddItem. Os 512 ids do items.json voltam iguais pelo `itemById` (o +0x40 de
  cada um). Cena e inventário: o espelho (`HeroInventory.mirror`) é só a mochila. Save: os itens inteiros de `WorldRec.items` (campos,
  bytes da classe, os efeitos +0x20 pelas cargas já guardadas) e a mochila de cada unidade pelos endereços (`ItemsJson`,
  `World.exeItemsToJson`), o próximo endereço de mochila e a pilha do comparador da loja (`qsortStack`); save antigo: os ids do
  campo `items` da unidade refazem as mochilas pelo setter.
- Morte: sem os ganchos `packDrop`, `lootItem`, `packCount` e `onDieHuman` — o NPC perde a mochila (0x493480 + nova), o saque é a
  loja do exe (Shop_Init/Shop_Gen, muitos sorteios no lugar do 1 do motor antigo), a contagem é a da mochila e o 0x512697 roda (os
  lugares do corpo ainda vazios: a criação não os enche). O `sackDrop` fica: o saco do motor antigo (`World.loot`, ids) recebe os ids
  da mochila, que é destruída e trocada por uma nova (como depois da Unit_DeathLoot).
- Carga 0x564072 (um jogador): o item do saco com dono (+0x3c) vai para a mochila da unidade (ou é vestido pela vtable+0x44 quando
  o u16 do item ≠ 0: nenhum dos 46 itens dos sacos dos mapas tem) e o dinheiro do saco (+0x48) só é lido no saco sem dono (Sack_Add):
  o da unidade se perde. O único caso é o marcador 79 da 92 (10000): o prêmio larga só o item. Os 24 itens com magia do bloco 9 ainda
  entram sem ela (seguimento: a porta do 0x564072).
- Testes: formulas.ts (ids do items.json no lugar de "a"/"b", com as tabelas), inventory_test (o espelho = 2 poções, sem vestidos),
  missions_70s (as runas contadas à parte das poções do perfil), missions_90s (o prêmio da 92 sem ouro), missions_druids 53 (Igles e
  Dina, deixados entre os lagartos, vão para junto do herói antes da armadilha: a luta é do sorteio e a loja do saque o mudou);
  saveroundtrip igual (75/75) com as mochilas e itens salvos; necro.ts e downed.ts com as tabelas no mundo sintético (o saque dos
  monstros dos modelos é a loja), e o `kill` do downed.ts força o saco com uma espada na mochila (o ouro da unidade era o `packCount`).
  golden 80.95 %, loadcmp 46/46, tickcmp 960/960 e as junções sem mudança (m30 2037, m96 117).

## Item 9, etapa 4b-3: o saco do exe no mundo (2026-12-03)

- `World.loot` é a vista do contentor [[0x6044c4]+0x7c]+8 (`WorldRec.sacks`, na ordem dele): id = endereço do `SackRec`, x/y = célula
  do objeto de mapa +0x10, ouro +0x3c, itens = ids da mochila +0x40, `value` = +0x1c (Sack_UpdateValue: ouro + Σ preço +0x1c; a cena
  desenha o quadro por ele). Saiu o saco do motor antigo (`addLoot` com ids e `World.exeSyncBags`, que punha endereços falsos
  0x30000000.. nas células): `addLoot` (cena, console, sacos do chão da carga) é mochila nova + itens pelo id + Sack_Add (junta com o
  saco da célula), `sackSetItems` (o "tirar de todos" do script) reescreve a mochila e refaz o valor, o "Drop all" do script é a porta
  0x578330 e o `exeResync` repõe os sacos nas células (0x5538c7). Saem também `World.itemPrice`/`sackValue`.
- Morte sem o gancho `sackDrop`: Unit_DeathLoot → Sack_Create. O saco leva o ouro sorteado do modelo (local_14 da Unit_Die), não a
  bolsa `gold` do motor antigo; o herói morto deixa saco (+0x44 = 1).
- Pegar (`World.pickupAt`/`pickupSack`, o "#pickup all"): o caso 2 da 0x50f12c — o saco da célula 0x553ab3, fora da célula 0x5539e5,
  fora do contentor 0x53cbf0 e Sack_PickupAll 0x5108fa: ouro > 0 → Cheat_CreateGold 0x516238 no dono (+0x3c, campo novo
  `PlayerRec.f3c`; o aviso 0x505347 é cliente), cada item com +8 = 1, a mochila do saco na da unidade (0x529e5b), o peso (0x50f065),
  o saco destruído (vtable+4 0x52a7fc: o id volta ao mapa de bits). O "#pickup all" do cheat 0x4f3d68 faz o mesmo para cada saco do
  contentor com o herói. O gatilho do pegar continua o do motor antigo (o herói pisa na célula; a ordem 0x22 é o item 12); o ouro
  recolhido ainda vai também para `money`/`gold` do motor antigo (a loja da campanha lê o deles).
- Achado do Server_Event 0x502019 (unidade, 0, 0x282000) no fim do Sack_PickupAll: o envio é do cliente, mas na vez do dono o
  0x503236 (0x200000, dono = jogador, modelo +0xe em 0x21..0x3f) manda a mochila inteira pelo 0x5241bf, que põe o bit 0x40 ("novo")
  no pacote e +8 = 0 no item. Os pares mostram +8: 0 → 1 → 0 na mesma chamada; a porta faz o +8 = 0 (`serverEventPackSent`, com a
  máscara 0x800000db da vtable+0x30 = 0). [est] no multijogador a vez do dono pode só acumular os bits (+0x1a4 & jogador+0x30 = 0) e o
  +0x18 |= jogador+0x30 (0x50d947) fica de fora, como nas outras chamadas do Server_Event.
- Prova: tools/re/oracle/synth_pickup.py (pasta synth_m10_pickup; o 0x553ab3 → 0x5539e5 → 0x53cbf0 → 0x5108fa do caso 2, um saco só
  de ouro do aliado e o "#pickup all" de dois sacos; replay 20/20 idêntico) em exe_sacks.ts: 0x553ab3 11/11, 0x5539e5 4/4, 0x5108fa
  4/4, 0x516238 2/2 (o `PLAYER_FIELDS` do exe_recon passa a conferir o +0x3c).
- Save: `ItemsJson.sk` (campos, objeto de mapa e mochila de cada saco) e `sl` (a ordem do contentor); a célula vem do MapRec salvo.
  Save antigo (sem `sk`): os registros de saco das células saem (0x5539e5) e cada `loot` volta pela `addLoot`. O mapa de bits dos ids
  refeito na carga (0x52cf8d) marca também os sacos.
- Testes: formulas.ts (o saco de dois mortos na mesma célula com ouro 0 — a bolsa não cai — e o valor = Σ preço do exe dos itens),
  missions_90s 80 (a vista é refeita a cada leitura: o saco se compara pelo endereço). golden 80.95 %, loadcmp 46/46, tickcmp
  960/960 e as junções sem mudança (m30 2037, m96 117).

## Item 9: a magia do bloco 9 nos sacos do mapa (0x564072) (2026-12-03)

- O registro do bloco 9 do .alm em memória (leitor 0x534ad4, caso 9: new 0x2e + 0x536ea3; desmontado em 0x5360ba..): com versão
  ≥ 0x3de o 1.º u32 do arquivo vai para +0, depois +8 x, +0xc y, 6 bytes em +0x10 (modo u16 e alvo u32 em +0x12), 4 em +0x16 (p1, p2),
  a contagem e as entradas (6 bytes: u16 tipo, i32 valor) no CArray +0x1a. O +4 NÃO vem do arquivo: o leitor do bloco 8 (0x535ff9)
  escreve nele o saco que cita o registro por um item (e no +0 o item). Por isso o teste "+4 = 0 → larga o item" do 0x564072 não pega
  nenhum item citado: o que larga o item (vivo, sem dono) é o registro de armadilha (x ou y ≠ 0).
- A carga (`mapBagLoad` em exe/sack.ts, `World.exeMapBag`): por saco, na ordem do bloco 8 — sem dono, mochila nova; cada item pelo id
  (0x4fbf01); a magia em cargas "Effect" (0x51ca4d) no fim da lista +0x20 com o preço refeito a cada uma (vtable+0x4c): modo ≠ 0 →
  +0x3c = modo + 0x2b e os bytes 0 e 2 do alvo em +0x40/+0x41; p1 ≠ 0 → +0x3c = 0x2a (classe +0x44 = 5, livro) ou 0x29, +0x40 = p1,
  +0x42 = p2; cada entrada → +0x3c = 0x31 (tipo 0x29) ou o tipo, +0x40 = o valor. O item vai para a mochila nova ou para a da dona
  (vestido: vtable+0x44, NotPorted — nenhum dos 46 itens tem); o saco sem dono entra pela Sack_Add com o dinheiro.
- O preço do livro (0x52340f: definição[0x15] da magia do 1.º efeito) precisa da tabela Spells já na carga: o exe a tem desde o
  começo do servidor; `World.spellTable` passa a vir no setup (antes vinha só no installMissionAi, depois da carga: os livros da
  93..96 saíam com preço 0).
- Prova: tools/re/oracle/load_bags.py (refs/oracle/load/bags.json: as mochilas das unidades do mapa e os sacos do tique 0 do carregador
  do exe no Unicorn, nas 25 missões com sacos) em exe_mapbags.ts: tudo igual (id, contagem, preço e efeitos de cada item; célula,
  ouro, valor e itens de cada saco).

## Item 9: as ações de item do script (2026-12-03)

- O leitor do script (0x562745, caso 8 do tipo de argumento) grava o argumento de item no registro da ação +0x6c como
  (short)(valor + 0xe18): o id +0x40 do exe. Os scripts das missões só usam 54..71; o `gameItem` do host (+3608 abaixo de 1000) dá o
  mesmo nessa faixa.
- 0x529ee5 (o 1.º item da mochila com o id) e 0x529f3f (o tira: contagem < 2 sai da lista, senão a vtable+0x40 parte UMA unidade; a
  mochila perde o peso do devolvido). 0x503236 (o envio da mochila ao jogador, 0x20 < modelo +0xe < 0x40): no servidor só o +8 = 0 dos
  itens enviados (0x5241bf); o pacote e o Server_SendStats são cliente. O `serverEventPackSent` do Sack_PickupAll passa a chamá-lo.
- "Add item" 0x57800b: o item pelo id (0x4fbf01; sem fábrica, nada) na mochila e o envio. "Remove item" 0x578066: 0x529f3f e o item
  destruído — uma unidade só (o motor antigo tirava todas). "Give item" 0x577f8d: 0x529f3f de quem dá, o envio; achado, na mochila de
  quem recebe e o envio (o motor antigo dava mesmo sem o item). "Remove item from everybody" 0x5780de: cada unidade do contentor
  [mapa+0xa456c]+4, um item cada; os sacos no chão não (o motor antigo também os limpava). "Give all" 0x5785cb: 0x529e5b(mochila de
  quem recebe, a de quem dá) e quem dá fica com mochila nova; o ouro não passa (o motor antigo passava a bolsa `gold`).
- Prova: tools/re/oracle/synth_scriptitems.py (synth_m10_scriptitems: itens do gerador dos sacos, poção empilhada, ids sem fábrica e
  sem item, Remove from everybody com o objeto de script falso +0xa50 = mapa) em exe_sacks.ts, tudo igual; o arnês confere as mochilas
  das unidades tocadas pelo peso +0x20 e os nós a partir da cabeça (`packsAfter`: o 0x529ee5 não lê a contagem +0xc, que é o que o
  `done` usa para conferir a mochila) — a mutação "tirar a pilha inteira" falha em 0x529f3f, 0x578066 e 0x5780de.

## Item 9: a criação nos lugares do corpo (2026-12-03)

- Os itens da criação saem pelo nome, como o exe os constrói: 0x528808 arma, 0x527e23 escudo, 0x5273f0 armadura, com 0x4fa6c6 (o
  nome até "{" com TrimRight e a especificação entre as chaves), 0x4fa437/0x4fa583 (shape e material pelo nome nas tabelas 0x68f504/
  0x68f4f0, de trás para a frente; strstr tira o achado e o caractere seguinte), 0x4fa7e1 ("Soft "/"Wooden " pelo material de couro/
  madeira) e 0x53eb10 (a classe pelo nome exato, do fim até 1). O escudo corta o texto em " Shield" (posição > 0); o monstro escolhe
  escudo quando o texto tem "Shield", senão arma. Prova: tools/re/oracle/item_names.py (o construtor no Unicorn com cada texto de
  rawItems, refs/oracle/load/itemnames.json) em exe_itemnames.ts, 432/432.
- Vestir (vtable+0x38 do item): 0x5290cc arma (o castSpell 0x29 → 0x529986/0x5298d3: a magia +0x84; duas mãos tira o escudo para a
  mochila; +0x74), 0x52846b escudo (+0x78), 0x527a13 armadura (+0x208 + 4 × lugar, o lugar pela coluna 0x54 da classe). O devolvido
  vai para a mochila pela vtable+0x44 do monstro (0x510883) ou do humano (0x512638 → 0x512573, a conferência de uso).
- Prova da carga inteira: tools/re/oracle/load_equip.py (o carregador do exe no Unicorn; refs/oracle/load/equip.json) em
  exe_mapequip.ts: arma, escudo, os 13 lugares (humanos) e a mochila de cada unidade do mapa iguais ao original nas 46 missões.
  Achado: a catapulta (modelo 26) é monstro (vtable 0x5d0eb0) no original; o `syncCombat` a punha como humano pelo modelo < 0x40 —
  a unidade da criação portada fica com a vtable do exe (`applyCreatedRec`).
- O cajado inicial do herói mago é o texto do Hero_InitSkills 0x514f59: "Wood Staff {castSpell=<escola>:20}" (Fire_Arrow, Ice_Missile,
  Lightning, Diamond_Dust, Drain_Life pela escola principal; "Uncommon Wood Staff" só com 0x53a5c0 = 0, que não é o herói mago).
  A especificação "castSpell=1,spellPower=1" dos dados da classe não é entendida pelo 0x523913 (o cajado ficava sem o efeito 0x29).
- Mundo: a arma real +0x74 não é mais reescrita pela ponte do `syncCombat` (só a magia +0x84 vira a do livro espelhado, que a máquina
  do motor antigo reconhece pelo endereço); o save guarda os vestidos por endereço (`ItemsJson.eq`) e a magia +0x84 inteira
  (`spf`); o herói refeito (`refreshHero`) tira os vestidos velhos do mundo e põe os novos.

## Item 11 (parte A): seguir, parado e catar (2026-12-04)

- A interface do original (0x4004xx, a tecla pelo código): P (0x50) → 0x419f2a → pacote 3 tipo 0x13; L (0x4c) → 0x419ffd → tipo 0x12.
  No servidor (0x4f515d, `case` tipo − 0x12): 0 → 0x570bde (grupo: 0x570e83, 0x56d572 em cada membro, comando 0x13), 1 → 0x56dafe na
  variável do laço do regrupamento — a ÚLTIMA unidade procurada da seleção (0x4f3a19), não todas.
- L: 0x56d572 põe a tarefa 0x17 (o `default` do despachante 0x569321: ação 0 e AI_Idle 0), o posto IA+0 = a célula; o comando 0x13 do
  grupo vai a 0x57311c (AI_IdleAlt em cada unidade), então o despachante por unidade não roda enquanto ele vale.
- P: a tarefa 0x1a (0x56a909) chama 0x559eed(mapa, unidade, 1): a lista CList<WORD> mapa+0xa4510 (RemoveAll, AddHead 0x55f170 — o
  último achado é a cabeça) das células com saco (0x553ad1) que a unidade alcança (0x55cd50): a própria célula; senão os anéis 1..visão
  +0xa5, em cada anel para d = −r..r a linha +r e a −r e, fora dos cantos, as colunas +r e −r, parando no fim do d em que achou. Vazia →
  AI_StandGroundAt; senão IA+0xa = a cabeça e IA+8 = 0xc.
- Follow do script (comando 15, case 0xe de 0x577cee): 0x570cd5 = 0x570e83 (comando 0) e 0x56d638 em cada membro (o líder: Stand
  ground 0x56dba1; senão tarefa 0x11, IA+0x10 = líder, IA+8 = 0, alcance IA+0x70 = o parâmetro, 0 → 3). A tarefa 0x11 (0x569857):
  Chebyshev > alcance → perseguir (0x56c960); < 2 → o ponto fino de Grid_FineCoordCentroid em volta do líder; senão AI_Idle 0.
- Prova: tools/re/oracle/synth_follow.py (synth_m10_follow; o herói com dois sacos no anel 1 para a ordem da lista) em exe_tasks.ts;
  a mutação AddTail falha em 0x559eed/0x56a909.

## Item 11 (parte B): a fuga por magia (2026-12-04)

- 0x56cb8c (Wimpy com Teleport pagável, de AI_FleeAction 0x56c9bc) e 0x56cef3 (Withdraw idem, de AI_WithdrawAction 0x56ce0f): inimigos
  (0x56cb8c: AI_EnemiesAroundPost, anéis até andar+8, conta os de pé; 0x56cef3: Grid_UnitsInRings 2 + AI_EnemyFilter 0); nenhum →
  AI_Idle 0 / AI_Task_StandGround; senão o ponto Grid_FineCoordCentroid(AI_FleePoint, visão +0xa5 + 1 / − 1) e: Teleport (0x17)
  pagável → IA+0x60 = 1, AI_TeleportCast; senão Invisibility (0xc) pagável e +0x144 & 0xc = 0 → IA+0x60 = 1, AI_CastAtTarget em si;
  senão AI_MoveTo. Os dois chamadores só entram com o Teleport pagável: Invisibility e andar só por chamada direta (pares sintéticos).
- O motor antigo da fuga (`exeFlee`, `World.fleeTask`, ganchos `fleeTeleport`/`withdrawTeleport`) saiu; `World.exeFleePoint` fica só
  para o teste formulas.ts.
- A ordem apresentada da fuga agora é a da tarefa 9 do exe (`exe: true`, escrita pelo `applyTaskOrder`), e o `act` deixou de reescrever
  IA+8 = 9 nas ordens `exe` de magia no chão: depois do pouso o exe deixa IA+8 = 0 até o pensamento seguinte, e a reescrita com o ponto
  antigo lançava um Teleport a mais para o mesmo lugar (wimpy_mage.ts: o 2º salto saía 3,7 s depois do 1º em 3 sementes; o original
  1,4–1,7 s). Antes a ordem era a do motor antigo, que o `hookDone` fechava no fim do lançamento.
- Prova: tools/re/oracle/synth_flee.py (synth_m10_flee: livro do herói, de um conjurador da IA e do aliado com Teleport/Invisibility
  postos; o herói chega aos monstros de (27, 38..42)) em exe_think.ts; mutações pegas: bits 0xc → 4, ramo da Invisibility → andar,
  visão + 1.

## Item 12 (parte A): Guard e Recuar do cliente (2026-12-04)

- Os botões do cliente (0x418a02, modo 1..8; 9 e 10 viram 5): 3 → 0x418e51 (pacote 0x17: `case` 5 de 0x4f515d, AI_GroupCmd_Guard(g, 0)),
  7 → 0x418f09 (0x18, Stand ground), 8 → 0x419e72 (0x14: `case` 2, 0x570c31). Os cliques no mapa (0x4175c7): 0x4190be (0x1d, patrulha),
  0x41918e (0x1f, magia no chão), 0x419d8e (0x21, pegar na célula), 0x41a0b5 (0x24, usar).
- Recuar: 0x570c31 = 0x570e83 e 0x56da4f em cada membro (0x56dbfb, +0x50 = 0x16, IA+8 = 0), comando 0. No despachante 0x569321 a
  classe 0x16 é AI_FleeAction 0x56c9bc a cada pensamento: foge dos inimigos a ≤ andar+8+5 (com Teleport pagável, 0x56cb8c); sem
  nenhum, AI_Idle 0. A classe fica até a ordem seguinte — o motor antigo andava para uma célula de fuga e devolvia a unidade ao Guard
  (`PartyControl.retreating`, [est]); a party não suspende mais a unidade (o `AiMode` "retreat" não tem comando de grupo).
- Guard do herói: a classe 0xb (0x569cc9) no pensamento ataca quem entra no raio e volta ao posto IA+0; a ordem apresentada é a da
  tarefa (ai.ts do teste: "volta ao posto" confere a célula, a classe 0xb e o posto 0x1414). Os companheiros já guardavam pelo
  comando de grupo do `AiMode` (raio 8 = MinimalGuardRange: o mesmo raio que o 0 do cliente).
- Prova: tools/re/oracle/synth_groupcmds.py (synth_m10_groupcmds) em exe_orders.ts; a mutação do meio-passo de 0x56d4ba falha.

## Item 12 (parte B): magia no chão do cliente (2026-12-04)

- O clique 0x41918e (pacote 0x1f): no `case` 3 de 0x4f515d, com magia (0x1e/0x1f), unidade+0x44 = Unit_GetBookSpell por membro e
  `local_28` = a última achada (sem nenhuma o exe lê +4 de nulo; o cliente só manda com magia). `case` 0xd: 0x51941a(local_28) (a coluna
  4 da definição, alvo, == 2) → 0x57033d (0x570e83; por membro sem +0x44 → 0x56dba1, senão 0x56d446; +0x44 = 0; comando 0).
  0x56d446: 0x56dbfb, +0x50 = 0xe, IA+0x3c = y << 8 | x, IA+0x30 = magia, IA+0x14 = alcance (+9), IA+8 = 0; no pensamento a classe
  0xe é AI_TeleportCast 0x56c5d1 (tarefa 9).
- Magias de chão (coluna 4 == 2) na data.bin: 2, 3, 6, 7, 9, 14, 15, 17, 22, 23, 25, 27.
- Mundo: a ordem "cast" sem alvo do lado humano vai por `ClientOrder.CastGround`; o `act` não reescreve IA+8 = 9 (a classe a escreve). A
  ordem apresentada acaba no começo da magia (0x56e986 → 0x56dbc6: a classe vira 0xc com IA+9 = 2), como a magia na unidade; antes ela
  ia até o fim do quadro de lançamento — o mundo é o mesmo (m103, Fireball na alavanca: começo T=13, alavanca T=25, fim T=38 nos dois).
  O `castAt` dos testes espera o fim do lançamento.
- Os pergaminhos (`scroll:*`) ainda entram no livro espelhado com o poder de quem lança (`exeSyncBook`): o exe cria a instância à parte
  (`case` 0x13/0x14: 0x51906d com o poder do item, Spell_Instance com +0x42) — pendente no item 12.
- Prova: tools/re/oracle/synth_groundcast.py (synth_m10_groundcast) em exe_orders.ts: 0x51941a 28/28, 0x57033d 6/6, 0x56d446 5/5.
- Golden (81,01 %, era 80,95 %): o `diff_window` repete a última ordem de magia no começo da janela; para a classe 0xe ele devolve o IA+8
  importado depois do `command` (o 0x56d446 o zera). No m10_mage_s604, T=800 (Fireball com 27 de mana), o original tenta e não lança
  (classe 12, ação 14 por um quadro, mana intacta); o caminho antigo relançava com a mana recuperada (32 → 2). A porta bate com isso, e a
  janela 800-880, que já divergia ("task|hero|o:idle/n:cast"), agora mostra primeiro o hp do t74 (`hp|t74|ours_higher`, já resolvida no
  histórico): o `--ci` acusa "REAPARECEU" sem a janela piorar (3 limpas no episódio, antes e depois).
