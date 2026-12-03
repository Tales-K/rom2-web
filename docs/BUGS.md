# BUGS achados pelo fuzzer (tools/fuzz)

Gerado por `node tools/fuzz/report.mjs` em 2026-10-19 21:40. 16 execuções, 20835 ações, 3478 s reais (15043 s de jogo), 16 achados únicos.
Os bugs NÃO são corrigidos pelo fuzzer: só reportados. Prioridade: P0 = quebra a jogabilidade/dados, P1 = erro grave, P2 = médio, P3 = baixo/divergência de documentação. `Status` é preservado ao regerar (edite à mão: novo, confirmado, corrigido, falso-positivo, divergência-do-README).

As linhas `KEY_NO_EFFECT` listam teclas do README (jogo de um jogador) sem o efeito esperado; teclas só de multiplayer (W, Ctrl+K, Ctrl+T) não são sondadas (`MP_ONLY_KEYS`, lib/rules.mjs). Em 19/10 (frente HOTKEYS) as 12 teclas achadas nas primeiras rodadas foram implementadas (status `corrigido`). `HERO_ATTACK_DROPPED`/`HERO_IDLE_WITH_ENEMY` com Heal escolhida e ninguém ferido são o comportamento FIEL do original (o mago fica parado, exe 0x56b059): status `falso-positivo`, e as regras agora ignoram esse caso. `SAVE_LOAD_DIFF|fog` é só a contagem de células exploradas (a névoa é recalculada ao carregar).

Como reproduzir: `node tools/fuzz/fuzz.mjs --replay <pasta-da-run> --until <ação>` (mesmas ações gravadas) ou refazer a run com a mesma semente (`--seed S --mission M --hero H --max-actions N`; o jogo roda em tempo virtual determinístico). Reduzir: `--minimize <pasta-da-run> --sig <ASSINATURA>`.

| Prio | Assinatura | Regra | Ocorrências | Status |
|---|---|---|---|---|
| P0 | `HERO_ATTACK_DROPPED|sel=24` | Herói perde a ordem de ataque com o inimigo no alcance (ex.: Heal escolhida + vida cheia) | 3 (3 runs) | falso-positivo (fiel ao original: Heal escolhida + ninguém ferido deixa o mago parado, exe 0x56b059; a regra agora ignora o caso) |
| P0 | `HERO_IDLE_WITH_ENEMY|sel=24` | Herói parado por > 3 s com inimigo vivo no alcance | 1 (1 run) | falso-positivo (fiel ao original: Heal escolhida + ninguém ferido deixa o mago parado, exe 0x56b059; a regra agora ignora o caso) |
| P2 | `ESC_NOT_CLOSING|menu:depth1` | Janela aberta que não fecha com Esc | 1 (1 run) | novo |
| P3 | `SAVE_LOAD_DIFF|fog` | Salvar e carregar muda o estado | 4 (4 runs) | novo |
| P3 | `KEY_NO_EFFECT|Ctrl+N@mission` | Tecla do README sem efeito | 4 (4 runs) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|Ctrl+O@mission` | Tecla do README sem efeito | 3 (3 runs) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|Ctrl+F@mission` | Tecla do README sem efeito | 3 (3 runs) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|Ctrl+W@mission` | Tecla do README sem efeito | 2 (2 runs) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|F1@mission` | Tecla do README sem efeito | 2 (2 runs) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|Ctrl+L@mission` | Tecla do README sem efeito | 2 (2 runs) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|q@mission` | Tecla do README sem efeito | 2 (2 runs) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|Ctrl+H@mission` | Tecla do README sem efeito | 1 (1 run) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|NumpadAdd@mission` | Tecla do README sem efeito | 1 (1 run) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|b@mission` | Tecla do README sem efeito | 1 (1 run) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|s@mission` | Tecla do README sem efeito | 1 (1 run) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |
| P3 | `KEY_NO_EFFECT|t@mission` | Tecla do README sem efeito | 1 (1 run) | corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos") |

## 1. [P0] Herói perde a ordem de ataque com o inimigo no alcance (ex.: Heal escolhida + vida cheia) — `sel=24`

<!-- sig: HERO_ATTACK_DROPPED|sel=24 -->
- **Regra violada:** `HERO_ATTACK_DROPPED` (Herói perde a ordem de ataque com o inimigo no alcance (ex.: Heal escolhida + vida cheia)).
- **Detalhe:** ordem de ataque em Wolf#106 virou 'none' (estado idle) com o alvo vivo a 3.6 células (alcance 7); magia escolhida=24, mana 99/99, vida 42/42
- **Cena/herói:** mission (missão 70), herói `mage`, tique 358.
- **Passos mínimos para reproduzir:** semente `304`, ação nº 121 (achado aos 73.0 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-1202371-304 --until 121`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 70 --hero mage --seed 304 --max-actions 121`
  - sequência mínima (5 ações, `tools/fuzz/runs/batch-1202371-304/minimized-HERO_ATTACK_DROPPED.json`): key c → move → key Control+a → poke → click enemy@784,284
- **Trecho do log (últimas ações até o achado):**
  ```
  #116 {"t":"key","k":"a","mods":["Control"],"f":6} → mission hero hp42 mana89 (135,126) none
  #117 {"t":"key","k":"Escape","mods":[],"f":4} → mission hero hp42 mana89 (135,126) none
  #118 {"t":"poke","o":{"mana":1},"f":4} → mission hero hp42 mana99 (135,126) none
  #119 {"t":"poke","o":{"tele":"enemy","idx":0},"f":6} → mission hero hp42 mana99 (130,108) none
  #120 {"t":"key","k":" ","mods":[],"f":4} → mission hero hp42 mana99 (130,108) none
  #121 {"t":"click","x":784,"y":284,"b":"left","mods":[],"f":71,"why":"enemy","expect":{"kind":"attack","target":106,"actor":141}} → mission hero hp42 mana94 (130,108) attack
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-1202371-304/shots/002-HERO_ATTACK_DROPPED.jpg`
- **Estado no achado:** `{"hero":{"hp":42,"maxHp":42,"mana":99,"maxMana":99,"cx":130,"cy":108,"state":"idle","order":"none","selSpell":"24","range":7},"mode":null,"spell":"24","windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":781,"`
- **Status:** falso-positivo (fiel ao original: Heal escolhida + ninguém ferido deixa o mago parado, exe 0x56b059; a regra agora ignora o caso)

## 2. [P0] Herói parado por > 3 s com inimigo vivo no alcance — `sel=24`

<!-- sig: HERO_IDLE_WITH_ENEMY|sel=24 -->
- **Regra violada:** `HERO_IDLE_WITH_ENEMY` (Herói parado por > 3 s com inimigo vivo no alcance).
- **Detalhe:** parado desde 3 s com Turtle#2 a 3.2 células (alcance 7); magia escolhida=24, mana 63
- **Cena/herói:** mission (missão 10), herói `mage`, tique 2505.
- **Passos mínimos para reproduzir:** semente `300`, ação nº 275 (achado aos 97.0 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800853-300 --until 275`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 10 --hero mage --seed 300 --max-actions 275`
- **Trecho do log (últimas ações até o achado):**
  ```
  #270 {"t":"click","x":570,"y":392,"b":"left","mods":[],"f":32,"why":"ground"} → mission hero hp42 mana59 (31,42) none
  #271 {"t":"cheat","text":"#pickup all","f":19} → mission hero hp42 mana59 (31,42) none
  #272 {"t":"cheat","text":"#modify self +spell 19","f":9} → mission hero hp42 mana59 (31,42) none
  #273 {"t":"poke","o":{"tele":"enemy","idx":1},"f":6} → mission hero hp42 mana59 (15,61) none
  #274 {"t":"key","k":" ","mods":[],"f":4} → mission hero hp42 mana63 (15,61) none
  #275 {"t":"click","x":331,"y":548,"b":"left","mods":[],"f":97,"why":"enemy","expect":{"kind":"attack","target":5,"actor":30}} → mission hero hp42 mana75 (15,61) none
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800853-300/shots/004-HERO_IDLE_WITH_ENEMY.jpg`
- **Estado no achado:** `{"hero":{"hp":42,"maxHp":42,"mana":63,"maxMana":99,"cx":15,"cy":61,"state":"idle","order":"none","selSpell":"24","range":7},"mode":null,"spell":"24","windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":329,"y"`
- **Status:** falso-positivo (fiel ao original: Heal escolhida + ninguém ferido deixa o mago parado, exe 0x56b059; a regra agora ignora o caso)

## 3. [P2] Janela aberta que não fecha com Esc — `menu:depth1`

<!-- sig: ESC_NOT_CLOSING|menu:depth1 -->
- **Regra violada:** `ESC_NOT_CLOSING` (Janela aberta que não fecha com Esc).
- **Detalhe:** Esc não fechou a janela do topo (profundidade 1) na cena menu; ação anterior {"t":"move","x":445,"y":435,"f":5}
- **Cena/herói:** menu (missão 1), herói `warrior`.
- **Passos mínimos para reproduzir:** semente `400`, ação nº 87 (achado aos 5.3 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-2323316-400 --until 87`
  - ou `node tools/fuzz/fuzz.mjs --scene menu --mission 1 --hero warrior --seed 400 --max-actions 87`
- **Trecho do log (últimas ações até o achado):**
  ```
  #82 {"t":"click","x":613,"y":451,"b":"left","mods":[],"f":18,"why":"ui"} → menu
  #83 {"t":"move","x":580,"y":654,"f":5} → menu
  #84 {"t":"click","x":638,"y":365,"b":"left","mods":[],"f":19,"why":"ui"} → menu
  #85 {"t":"click","x":373,"y":449,"b":"right","mods":[],"f":22,"why":"ui"} → menu
  #86 {"t":"move","x":445,"y":435,"f":5} → menu
  #87 {"t":"probe_esc"} → menu
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-2323316-400/shots/001-ESC_NOT_CLOSING.jpg`
- **Estado no achado:** `{"scene":"menu","modal":1}`
- **Status:** novo

## 4. [P3] Salvar e carregar muda o estado — `fog`

<!-- sig: SAVE_LOAD_DIFF|fog -->
- **Regra violada:** `SAVE_LOAD_DIFF` (Salvar e carregar muda o estado).
- **Detalhe:** salvar+carregar mudou: fog: 1331 -> 1342
- **Cena/herói:** mission (missão 40), herói `warrior`, tique 3051.
- **Passos mínimos para reproduzir:** semente `303`, ação nº 92 (achado aos 41.0 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-1202363-303 --until 92`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 40 --hero warrior --seed 303 --max-actions 92`
- **Trecho do log (últimas ações até o achado):**
  ```
  #87 {"t":"click","x":337,"y":13,"b":"left","mods":[],"f":10,"why":"ground"} → mission hero hp142 mana0 (21,63) move
  #88 {"t":"click","x":234,"y":728,"b":"left","mods":[],"f":10,"why":"ui"} → mission hero hp142 mana0 (20,62) move
  #89 {"t":"click","x":452,"y":146,"b":"left","mods":["Alt"],"f":34,"why":"ground"} → mission hero hp142 mana0 (19,61) move
  #90 {"t":"click","x":244,"y":650,"b":"left","mods":["Control"],"f":65,"why":"ground"} → mission hero hp142 mana0 (17,58) move
  #91 {"t":"key","k":"h","mods":["Control"],"f":28} → mission hero hp142 mana0 (16,57) move
  #92 {"t":"saveload","slot":39} → mission hero hp142 mana0 (16,57) move
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-1202363-303/shots/001-SAVE_LOAD_DIFF.jpg`
- **Estado no achado:** `{"hero":{"hp":142,"maxHp":142,"mana":0,"maxMana":0,"cx":16,"cy":57,"state":"move","order":"move","selSpell":null,"range":1},"mode":null,"spell":null,"windows":{"modal":false,"inv":true,"book":true,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":240,"y":6`
- **Status:** novo

## 5. [P3] Tecla do README sem efeito — `Ctrl+N@mission`

<!-- sig: KEY_NO_EFFECT|Ctrl+N@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "Ctrl+N" (README: CTRL+N - day/night changes on/off) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 10), herói `warrioress`, tique 4113.
- **Passos mínimos para reproduzir:** semente `301`, ação nº 134 (achado aos 52.4 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800860-301 --until 134`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 10 --hero warrioress --seed 301 --max-actions 134`
- **Trecho do log (últimas ações até o achado):**
  ```
  #129 {"t":"move","x":793,"y":481,"f":8} → mission hero hp60 mana0 (16,68) move
  #130 {"t":"key","k":"i","mods":[],"f":6} → mission hero hp60 mana0 (16,67) move
  #131 {"t":"cheat","text":"#create 5 Small Potion of Healing","f":8} → mission hero hp60 mana0 (16,67) move
  #132 {"t":"drag","x0":994,"y0":394,"x1":214,"y1":736,"f":11,"conserve":true} → mission hero hp60 mana0 (16,66) move
  #133 {"t":"drag","x0":252,"y0":702,"x1":573,"y1":749,"f":17,"conserve":true} → mission hero hp60 mana0 (16,65) move
  #134 {"t":"probe_key","k":"Ctrl+N"} → mission hero hp60 mana0 (16,64) move
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800860-301/shots/001-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":60,"maxHp":123,"mana":0,"maxMana":0,"cx":16,"cy":64,"state":"move","order":"move","selSpell":null,"range":1},"mode":null,"spell":null,"windows":{"modal":false,"inv":true,"book":true,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":569,"y":74`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 6. [P3] Tecla do README sem efeito — `Ctrl+O@mission`

<!-- sig: KEY_NO_EFFECT|Ctrl+O@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "Ctrl+O" (README: CTRL+O - smoothing on/off) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 70), herói `warrior`, tique 2091.
- **Passos mínimos para reproduzir:** semente `305`, ação nº 151 (achado aos 55.3 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-1202441-305 --until 151`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 70 --hero warrior --seed 305 --max-actions 151`
- **Trecho do log (últimas ações até o achado):**
  ```
  #146 {"t":"poke","o":{"tele":"enemy","idx":1},"f":6} → mission hero hp142 mana0 (112,121) move
  #147 {"t":"key","k":" ","mods":[],"f":4} → mission hero hp142 mana0 (112,121) move
  #148 {"t":"click","x":480,"y":548,"b":"left","mods":[],"f":164,"why":"enemy"} → mission hero hp142 mana0 (121,122) attack
  #149 {"t":"key","k":"c","mods":[],"f":4} → mission hero hp142 mana0 (121,122) attack
  #150 {"t":"click","x":820,"y":731,"b":"left","mods":[],"f":49,"why":"ground"} → mission hero hp142 mana0 (122,125) attack
  #151 {"t":"probe_key","k":"Ctrl+O"} → mission hero hp142 mana0 (122,125) attack
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-1202441-305/shots/002-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":142,"maxHp":142,"mana":0,"maxMana":0,"cx":122,"cy":125,"state":"move","order":"attack","selSpell":null,"range":1},"mode":null,"spell":null,"windows":{"modal":false,"inv":true,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":816,`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 7. [P3] Tecla do README sem efeito — `Ctrl+F@mission`

<!-- sig: KEY_NO_EFFECT|Ctrl+F@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "Ctrl+F" (README: CTRL+F - change formation mode) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 40), herói `mageress`, tique 632.
- **Passos mínimos para reproduzir:** semente `302`, ação nº 409 (achado aos 275.0 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800866-302 --until 409`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 40 --hero mageress --seed 302 --max-actions 409`
- **Trecho do log (últimas ações até o achado):**
  ```
  #404 {"t":"cheat","text":"#create 1 Meteoric Mace","f":25} → mission hero hp29 mana157 (33,129) none
  #405 {"t":"cheat","text":"#modify self +god","f":19} → mission hero hp29 mana157 (33,129) none
  #406 {"t":"probe_key","k":"l"} → mission hero hp29 mana147 (33,129) none
  #407 {"t":"key","k":"c","mods":[],"f":4} → mission hero hp29 mana147 (33,129) none
  #408 {"t":"cheat","text":"#modify self +spells","f":13} → mission hero hp29 mana147 (33,129) none
  #409 {"t":"probe_key","k":"Ctrl+F"} → mission hero hp29 mana147 (33,129) none
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800866-302/shots/003-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":29,"maxHp":29,"mana":147,"maxMana":157,"cx":33,"cy":129,"state":"idle","order":"none","selSpell":null,"range":7},"mode":null,"spell":null,"windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":957,`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 8. [P3] Tecla do README sem efeito — `Ctrl+W@mission`

<!-- sig: KEY_NO_EFFECT|Ctrl+W@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "Ctrl+W" (README: CTRL+W - change retreat mode) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 70), herói `mage`, tique 22.
- **Passos mínimos para reproduzir:** semente `304`, ação nº 54 (achado aos 35.7 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-1202371-304 --until 54`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 70 --hero mage --seed 304 --max-actions 54`
- **Trecho do log (últimas ações até o achado):**
  ```
  #49 {"t":"click","x":386,"y":376,"b":"left","mods":[],"f":149,"why":"enemy","expect":{"kind":"attack","target":108,"actor":141}} → mission hero hp0 mana99 (117,109) none
  #50 {"t":"click","x":327,"y":62,"b":"left","mods":[],"f":28,"why":"ground"} → mission hero hp0 mana99 (117,109) none
  #51 {"t":"click","x":450,"y":617,"b":"right","mods":[],"f":89,"why":"ground"} → mission hero hp0 mana99 (117,109) none
  #52 {"t":"cheat","text":"#show map","f":20} → mission hero hp0 mana99 (117,109) none
  #53 {"t":"enter","scene":"mission","mission":70,"win":4,"town":1,"reason":"herói morto","fresh":true} → mission hero hp42 mana89 (131,125) none
  #54 {"t":"probe_key","k":"Ctrl+W"} → mission hero hp42 mana92 (131,125) none
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-1202371-304/shots/001-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":42,"maxHp":42,"mana":92,"maxMana":99,"cx":131,"cy":125,"state":"cast","order":"none","selSpell":null,"range":7},"mode":null,"spell":null,"windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":false,"x":0,"y`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 9. [P3] Tecla do README sem efeito — `F1@mission`

<!-- sig: KEY_NO_EFFECT|F1@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "F1" (README: F1 - help menu) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 70), herói `warrior`, tique 1180.
- **Passos mínimos para reproduzir:** semente `305`, ação nº 88 (achado aos 41.5 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-1202441-305 --until 88`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 70 --hero warrior --seed 305 --max-actions 88`
- **Trecho do log (últimas ações até o achado):**
  ```
  #83 {"t":"click","x":601,"y":408,"b":"left","mods":[],"f":128,"why":"enemy"} → mission hero hp142 mana0 (112,134) attack
  #84 {"t":"click","x":653,"y":513,"b":"left","mods":["Alt"],"f":78,"why":"ground"} → mission hero hp142 mana0 (114,133) attack
  #85 {"t":"key","k":"c","mods":[],"f":4} → mission hero hp142 mana0 (114,133) attack
  #86 {"t":"hold","k":"ArrowLeft","f":53} → mission hero hp142 mana0 (114,133) attack
  #87 {"t":"click","x":538,"y":587,"b":"left","mods":[],"f":74,"why":"ground"} → mission hero hp142 mana0 (111,136) move
  #88 {"t":"probe_key","k":"F1"} → mission hero hp142 mana0 (111,136) move
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-1202441-305/shots/001-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":142,"maxHp":142,"mana":0,"maxMana":0,"cx":111,"cy":136,"state":"move","order":"move","selSpell":null,"range":1},"mode":null,"spell":null,"windows":{"modal":false,"inv":true,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":536,"y`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 10. [P3] Tecla do README sem efeito — `Ctrl+L@mission`

<!-- sig: KEY_NO_EFFECT|Ctrl+L@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "Ctrl+L" (README: CTRL+L - flying damage on/off) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 10), herói `warrioress`, tique 546.
- **Passos mínimos para reproduzir:** semente `301`, ação nº 341 (achado aos 119.1 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800860-301 --until 341`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 10 --hero warrioress --seed 301 --max-actions 341`
- **Trecho do log (últimas ações até o achado):**
  ```
  #336 {"t":"key","k":"Escape","mods":[],"f":13} → mission hero hp123 mana0 (7,20) none
  #337 {"t":"key","k":"-","mods":[],"f":12} → mission hero hp123 mana0 (7,20) none
  #338 {"t":"probe_esc"} → mission hero hp123 mana0 (7,20) none
  #339 {"t":"poke","o":{"mana":0},"f":6} → mission hero hp123 mana0 (7,20) none
  #340 {"t":"hold","k":"ArrowRight","f":54} → mission hero hp123 mana0 (7,20) none
  #341 {"t":"probe_key","k":"Ctrl+L"} → mission hero hp123 mana0 (7,20) none
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800860-301/shots/003-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":123,"maxHp":123,"mana":0,"maxMana":0,"cx":7,"cy":20,"state":"idle","order":"none","selSpell":null,"range":1},"mode":null,"spell":null,"windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":508,"y":`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 11. [P3] Tecla do README sem efeito — `q@mission`

<!-- sig: KEY_NO_EFFECT|q@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "q" (README: Q or B - open/close spellbook) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 40), herói `mageress`, tique 22.
- **Passos mínimos para reproduzir:** semente `302`, ação nº 565 (achado aos 358.4 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800866-302 --until 565`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 40 --hero mageress --seed 302 --max-actions 565`
- **Trecho do log (últimas ações até o achado):**
  ```
  #560 {"t":"click","x":471,"y":332,"b":"left","mods":[],"f":30,"why":"ui"} → mission hero hp29 mana157 (24,131) move
  #561 {"t":"key","k":" ","mods":[],"f":13} → mission hero hp29 mana157 (24,131) move
  #562 {"t":"click","x":499,"y":396,"b":"left","mods":[],"f":8,"why":"ui"} → mission hero hp29 mana157 (24,131) move
  #563 {"t":"wait","f":80} → menu
  #564 {"t":"enter","scene":"mission","mission":40,"win":3,"town":1,"reason":"saiu da missão (cena menu)","fresh":true} → mission hero hp29 mana147 (25,129) none
  #565 {"t":"probe_key","k":"q"} → mission hero hp29 mana153 (25,129) none
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800866-302/shots/006-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":29,"maxHp":29,"mana":153,"maxMana":157,"cx":25,"cy":129,"state":"cast","order":"none","selSpell":null,"range":7},"mode":null,"spell":null,"windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":false,"x":0,"`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 12. [P3] Tecla do README sem efeito — `Ctrl+H@mission`

<!-- sig: KEY_NO_EFFECT|Ctrl+H@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "Ctrl+H" (README: CTRL+H - show health on/off) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 40), herói `warrior`, tique 969.
- **Passos mínimos para reproduzir:** semente `303`, ação nº 744 (achado aos 326.7 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-1202363-303 --until 744`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 40 --hero warrior --seed 303 --max-actions 744`
- **Trecho do log (últimas ações até o achado):**
  ```
  #739 {"t":"key","k":"s","mods":[],"f":4} → mission hero hp98 mana0 (28,103) none
  #740 {"t":"click","x":374,"y":170,"b":"left","mods":[],"f":58,"why":"ground"} → mission hero hp98 mana0 (32,103) move
  #741 {"t":"click","x":994,"y":188,"b":"left","mods":[],"f":28,"why":"ui"} → mission hero hp101 mana0 (32,103) guard
  #742 {"t":"key","k":"c","mods":[],"f":4} → mission hero hp101 mana0 (32,103) guard
  #743 {"t":"hold","k":"w","f":29} → mission hero hp101 mana0 (32,103) guard
  #744 {"t":"probe_key","k":"Ctrl+H"} → mission hero hp101 mana0 (32,103) guard
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-1202363-303/shots/003-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":101,"maxHp":142,"mana":0,"maxMana":0,"cx":32,"cy":103,"state":"idle","order":"guard","selSpell":null,"range":1},"mode":null,"spell":null,"windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":990,"`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 13. [P3] Tecla do README sem efeito — `NumpadAdd@mission`

<!-- sig: KEY_NO_EFFECT|NumpadAdd@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "NumpadAdd" (README: Keypad+ - change game speed) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 70), herói `mage`, tique 360.
- **Passos mínimos para reproduzir:** semente `304`, ação nº 260 (achado aos 163.8 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-1202371-304 --until 260`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 70 --hero mage --seed 304 --max-actions 260`
- **Trecho do log (últimas ações até o achado):**
  ```
  #255 {"t":"key","k":" ","mods":[],"f":25} → mission hero hp42 mana99 (131,125) none
  #256 {"t":"probe_esc"} → mission hero hp42 mana99 (131,125) none
  #257 {"t":"wait","f":122} → mission hero hp42 mana99 (131,125) none
  #258 {"t":"key","k":"d","mods":[],"f":15} → mission hero hp42 mana99 (131,125) none
  #259 {"t":"key","k":"2","mods":[],"f":6} → mission hero hp42 mana89 (131,125) cast
  #260 {"t":"probe_key","k":"NumpadAdd"} → mission hero hp42 mana89 (131,125) cast
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-1202371-304/shots/003-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":42,"maxHp":42,"mana":89,"maxMana":99,"cx":131,"cy":125,"state":"cast","order":"cast","selSpell":null,"range":7},"mode":null,"spell":null,"windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":false,"x":0,"y`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 14. [P3] Tecla do README sem efeito — `b@mission`

<!-- sig: KEY_NO_EFFECT|b@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "b" (README: Q or B - open/close spellbook) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 10), herói `mage`, tique 2940.
- **Passos mínimos para reproduzir:** semente `300`, ação nº 1048 (achado aos 329.7 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800853-300 --until 1048`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 10 --hero mage --seed 300 --max-actions 1048`
- **Trecho do log (últimas ações até o achado):**
  ```
  #1043 {"t":"click","x":882,"y":175,"b":"left","mods":[],"f":21,"why":"ui"} → mission hero hp42 mana8 (18,19) none
  #1044 {"t":"cheat","text":"#modify army +god","f":24} → mission hero hp42 mana12 (18,19) none
  #1045 {"t":"poke","o":{"tele":"enemy","idx":3},"f":6} → mission hero hp42 mana12 (36,15) none
  #1046 {"t":"key","k":" ","mods":[],"f":4} → mission hero hp42 mana12 (36,15) none
  #1047 {"t":"click","x":721,"y":161,"b":"left","mods":[],"f":62,"why":"enemy"} → mission hero hp42 mana24 (36,15) none
  #1048 {"t":"probe_key","k":"b"} → mission hero hp42 mana24 (36,15) none
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800853-300/shots/007-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":42,"maxHp":42,"mana":24,"maxMana":99,"cx":36,"cy":15,"state":"idle","order":"none","selSpell":"24","range":7},"mode":null,"spell":"24","windows":{"modal":false,"inv":true,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":719,"y":`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 15. [P3] Tecla do README sem efeito — `s@mission`

<!-- sig: KEY_NO_EFFECT|s@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "s" (README: S - swarm (move & attack)) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 10), herói `warrioress`, tique 6553.
- **Passos mínimos para reproduzir:** semente `301`, ação nº 309 (achado aos 106.9 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800860-301 --until 309`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 10 --hero warrioress --seed 301 --max-actions 309`
- **Trecho do log (últimas ações até o achado):**
  ```
  #304 {"t":"drag","x0":950,"y0":354,"x1":716,"y1":755,"f":18,"conserve":true} → mission hero hp118 mana0 (13,67) attack
  #305 {"t":"drag","x0":94,"y0":698,"x1":81,"y1":138,"f":20,"conserve":true} → mission hero hp113 mana0 (13,67) none
  #306 {"t":"click","x":121,"y":749,"b":"left","mods":[],"f":17,"why":"bar","conserve":true} → mission hero hp113 mana0 (13,67) none
  #307 {"t":"poke","o":{"mana":1},"f":6} → mission hero hp113 mana0 (13,67) none
  #308 {"t":"click","x":569,"y":404,"b":"left","mods":[],"f":47,"why":"ground"} → mission hero hp115 mana0 (15,68) move
  #309 {"t":"probe_key","k":"s"} → mission hero hp115 mana0 (16,68) move
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800860-301/shots/002-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":115,"maxHp":123,"mana":0,"maxMana":0,"cx":16,"cy":68,"state":"move","order":"move","selSpell":null,"range":1},"mode":null,"spell":null,"windows":{"modal":false,"inv":true,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":567,"y":`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

## 16. [P3] Tecla do README sem efeito — `t@mission`

<!-- sig: KEY_NO_EFFECT|t@mission -->
- **Regra violada:** `KEY_NO_EFFECT` (Tecla do README sem efeito).
- **Detalhe:** tecla "t" (README: T - stand ground) sem efeito observável na cena mission
- **Cena/herói:** mission (missão 40), herói `mageress`, tique 685.
- **Passos mínimos para reproduzir:** semente `302`, ação nº 411 (achado aos 275.4 s reais).
  - `node tools/fuzz/fuzz.mjs --replay tools/fuzz/runs/batch-800866-302 --until 411`
  - ou `node tools/fuzz/fuzz.mjs --scene mission --mission 40 --hero mageress --seed 302 --max-actions 411`
- **Trecho do log (últimas ações até o achado):**
  ```
  #406 {"t":"probe_key","k":"l"} → mission hero hp29 mana147 (33,129) none
  #407 {"t":"key","k":"c","mods":[],"f":4} → mission hero hp29 mana147 (33,129) none
  #408 {"t":"cheat","text":"#modify self +spells","f":13} → mission hero hp29 mana147 (33,129) none
  #409 {"t":"probe_key","k":"Ctrl+F"} → mission hero hp29 mana147 (33,129) none
  #410 {"t":"click","x":757,"y":606,"b":"left","mods":[],"f":41,"why":"ground"} → mission hero hp29 mana153 (33,129) none
  #411 {"t":"probe_key","k":"t"} → mission hero hp29 mana153 (33,129) none
  ```
- **Captura (baixa resolução):** `tools/fuzz/runs/batch-800866-302/shots/004-KEY_NO_EFFECT.jpg`
- **Estado no achado:** `{"hero":{"hp":29,"maxHp":29,"mana":153,"maxMana":157,"cx":33,"cy":129,"state":"idle","order":"none","selSpell":null,"range":7},"mode":null,"spell":null,"windows":{"modal":false,"inv":false,"book":false,"dialog":false,"overlay":false,"console":false,"dragging":false},"cursor":{"visible":true,"x":755,`
- **Status:** corrigido (19/10, frente HOTKEYS: tecla implementada; ver docs/GAME_DIFFS.md "Atalhos")

> DIFF-FUZZ fase 5 (20/10): a tabela abaixo é da bateria pair5 (regerada pelo run_pair). Visão geral atual = `npm run golden` (113 ep.,
> 29,67 % janelas limpas, referência regravada); causas e o que foi corrigido em notes/differential-fuzz.md "Fase 5".
> DIFF-FUZZ fase 6 (20/10): golden 32,52 % limpas com replay dos sorteios do original (31,55 % sem); corrigidos: golpe físico fora da
> máquina de ação (12,5/s, sem rand(0..3)), dano elemental extra ausente, rand do ouro só com ouro no template. Abertos: tempo do golpe
> (−8..+8 tiques), Heal do jogador 1 tique antes, apoio do conjurador (lista) — notes/differential-fuzz.md "Fase 6".
> DIFF-FUZZ fase 7 (20/10): sim a 16/s (tique do exe), fim do ciclo de golpe/magia com o tique de soltar o pedido, magia 1 tique
> depois da ordem/chegada, herói confere a sub-tarefa todo tique. Golden 34,50 % estrito / 35,33 % ±1 tique / 36,27 % ±2 / 51,51 % só
> ordem dos eventos; ±32 tiques só 46,8 %: o resto é lógica (rota, alvo, dano), não fase — notes/differential-fuzz.md "Fase 7".
> GRUPO-ALAVANCAS (20/10, notes/group-levers.md): **corrigido** — clique na alavanca acionava a clicada (o original aciona a 1ª estrutura a ≤ 2
> de (x−1, y−1): na 103 a 7 pelo oeste liga a 6, a 9 pelo oeste liga a 3) e tocava `click` (o original é mudo; a voz é a de andar);
> Fireball/Blizzard não ligavam alavancas. **Corrigido no comparador**: herói a caminho de magia no ponto (tarefa 0xe) ficava ocioso no início
> da janela; invocações do original no meio do episódio não existiam no nosso lado (spawnUnmatched/resetWorld). **Aberto** (FILA I): dano de
> área em casas, magia de ponto fora do alcance (original pendente), Summon por ponto, Teleport, posição da invocação. Golden com 4 episódios
> de grupo: 117 ep., 34,04 % (113 antigos inalterados: 661 limpas).

<!-- DIFF-FUZZ:BEGIN -->
## Diverge do original (teste diferencial, tools/refcap/diff/run_pair.py)

Gerado em 2026-10-20 13:13: 24 episódios, 416 janelas de ≤ 5 s com ressincronização, 300 janelas divergentes, 45 assinaturas únicas. Cada janela parte do estado do original (export_state.py) e roda as mesmas ações nos dois motores; assinatura = `campo|unidade|detalhe` (o = original, n = nosso).
Reproduzir: `.venv\Scripts\python.exe tools/refcap/diff/run_pair.py --reuse refs/trace/diff/pair5` (nosso lado) ou o episódio inteiro com o roteiro de `refs/trace/diff/pair5/<ep>_ep.json`.

| # | Assinatura | Ocorrências | Episódios | 1º exemplo | Causa provável / status |
|---|---|---|---|---|---|
| 1 | `hp|hero|ours_higher` | 30 | 16 | e01_m20_start_s402 jan. 800–880, t = 50.25 s, unidade 1: o 136 × n 140 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 2 | `pos|t103|o:anda/n:anda` | 26 | 11 | e01_m20_start_s402 jan. 400–480, t = 27.50 s, unidade 24609: o [66.2265625, 64.2265625] × n [65.6171875, 63.6171875] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 3 | `pos|t1|o:anda/n:anda` | 25 | 14 | e00_m20_mage_s401 jan. 240–320, t = 18.75 s, unidade 24613: o [54.2421875, 45.7578125] × n [52.8828125, 45.8828125] | m20: camponeses na patrulha do script (tarefa 0xa, 0x569b62: lista de pontos +0x1c4+0xb4, ponto atual +2) — importada como patrulha A↔B; resto: ponto da lista com mais de 2 pontos [FILA I] |
| 4 | `hp|t103|ours_higher` | 23 | 13 | e01_m20_start_s402 jan. 560–640, t = 35.75 s, unidade 24603: o 26 × n 30 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 5 | `hp|hero|ours_lower` | 19 | 10 | e01_m20_start_s402 jan. 592–640, t = 37.50 s, unidade 1: o 139 × n 135 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 6 | `pos|t103|o:parado/n:anda` | 17 | 11 | e03_m20_mage_s404 jan. 640–720, t = 41.25 s, unidade 24640: o [31.5, 55.5] × n [30.65625, 54.65625] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 7 | `pos|hero|o:anda/n:anda` | 15 | 12 | e01_m20_start_s402 jan. 688–720, t = 44.00 s, unidade 1: o [57.6953125, 56.6953125] × n [58.26953125, 57.26953125] | caminho do herói: o andar do exe (inundação 0x54d76e, estático + dinâmico por célula) já é reproduzido (135/140 ordens célula a célula); o que sobra são unidades que se mexem durante o andar, o fim de ordem em tique diferente e o alvo automático [FILA I] |
| 8 | `pos|t74|o:anda/n:anda` | 14 | 3 | e05_m10_start_s406 jan. 320–400, t = 20.75 s, unidade 24590: o [11.5, 30.4375] × n [12.4453125, 29.5] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 9 | `target|hero|o:none/n:unit` | 12 | 10 | e01_m20_start_s402 jan. 80–160, t = 6.50 s, unidade 1: o 0 × n 24610 | herói engaja antes: o nosso alvo automático (hold/guard) dispara num pensamento em que o original ainda não [FILA I] |
| 10 | `target|hero|o:unit/n:none` | 8 | 7 | e01_m20_start_s402 jan. 928–960, t = 59.00 s, unidade 1: o 24610 × n 0 | herói não engaja: revide do Stand ground (modo 6) no fim de uma ordem de andar e alvo do pensamento 1×/s [FILA I] |
| 11 | `pos|hero|o:parado/n:anda` | 8 | 6 | e02_m10_start_s403 jan. 640–720, t = 40.75 s, unidade 1: o [27.5, 40.5] × n [28.44921875, 39.55078125] | caminho do herói: o andar do exe (inundação 0x54d76e, estático + dinâmico por célula) já é reproduzido (135/140 ordens célula a célula); o que sobra são unidades que se mexem durante o andar, o fim de ordem em tique diferente e o alvo automático [FILA I] |
| 12 | `target|hero|o:unit/n:unit` | 8 | 8 | e02_m10_start_s403 jan. 880–960, t = 58.25 s, unidade 1: o 24597 × n 24596 | escolha do alvo automático do herói entre vários inimigos (o original prefere o anterior/o de menor vida?) [FILA I] |
| 13 | `target|t103|o:none/n:hero` | 7 | 4 | e07_m20_start_s408 jan. 240–320, t = 17.00 s, unidade 24611: o 0 × n 1 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 14 | `hp|t69|ours_higher` | 6 | 4 | e03_m20_mage_s404 jan. 880–960, t = 55.25 s, unidade 24642: o 27 × n 37 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 15 | `pos|t74|o:parado/n:anda` | 6 | 3 | e05_m10_start_s406 jan. 240–320, t = 18.25 s, unidade 24592: o [11.5, 24.5] × n [11.12890625, 25.87109375] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 16 | `pos|t76|o:anda/n:anda` | 6 | 2 | e08_m10_start_s409 jan. 400–480, t = 28.75 s, unidade 24585: o [20.30859375, 60.69140625] × n [20.5, 59.85546875] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 17 | `hp|t103|ours_lower` | 5 | 5 | e01_m20_start_s402 jan. 720–800, t = 47.00 s, unidade 24609: o 40 × n 28 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 18 | `mana|hero|ours_lower` | 5 | 4 | e03_m20_mage_s404 jan. 80–160, t = 8.00 s, unidade 1: o 99 × n 94 | mana: custo/autocast e regeneração (corrigida para 1×/s) [FILA I] |
| 19 | `target|t74|o:none/n:hero` | 5 | 2 | e11_m10_start_s412 jan. 320–400, t = 20.25 s, unidade 24591: o 0 × n 1 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 20 | `pos|hero|o:parado/n:parado` | 4 | 4 | e00_m20_mage_s401 jan. 0–80, t = 4.75 s, unidade 1: o [44.5, 68.5] × n [43.5, 68.5] | caminho do herói: o andar do exe (inundação 0x54d76e, estático + dinâmico por célula) já é reproduzido (135/140 ordens célula a célula); o que sobra são unidades que se mexem durante o andar, o fim de ordem em tique diferente e o alvo automático [FILA I] |
| 21 | `target|t1|o:unit/n:none` | 4 | 1 | e00_m20_mage_s401 jan. 800–880, t = 50.25 s, unidade 24613: o 24609 × n 0 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 22 | `pos|t75|o:anda/n:anda` | 4 | 3 | e02_m10_start_s403 jan. 720–800, t = 48.00 s, unidade 24597: o [23.75, 41.5] × n [26.05078125, 40.94921875] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 23 | `pos|t103|o:parado/n:parado` | 4 | 4 | e03_m20_mage_s404 jan. 912–960, t = 57.75 s, unidade 24662: o [21.5, 49.5] × n [22.04296875, 50.04296875] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 24 | `pos|t103|o:anda/n:parado` | 4 | 4 | e06_m20_mage_s407 jan. 512–560, t = 32.75 s, unidade 24662: o [27.5703125, 53.4296875] × n [28.4453125, 52.5546875] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 25 | `target|t103|o:unit/n:unit` | 3 | 1 | e00_m20_mage_s401 jan. 560–640, t = 36.00 s, unidade 24603: o 24618 × n 24661 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 26 | `mana|hero|ours_higher` | 3 | 3 | e00_m20_mage_s401 jan. 672–720, t = 42.25 s, unidade 1: o 92 × n 96 | mana: custo/autocast e regeneração (corrigida para 1×/s) [FILA I] |
| 27 | `hp|t75|ours_higher` | 3 | 2 | e02_m10_start_s403 jan. 832–880, t = 52.50 s, unidade 24596: o 18 × n 30 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 28 | `pos|t69|o:anda/n:anda` | 3 | 3 | e03_m20_mage_s404 jan. 720–800, t = 47.75 s, unidade 24642: o [29.375, 50.375] × n [28.13671875, 50.49609375] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 29 | `target|t103|o:hero/n:none` | 2 | 2 | e01_m20_start_s402 jan. 320–400, t = 23.00 s, unidade 24603: o 1 × n 0 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 30 | `hp|t69|ours_lower` | 2 | 2 | e06_m20_mage_s407 jan. 672–720, t = 42.75 s, unidade 24644: o 38 × n 29 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 31 | `task|hero|o:move/n:idle` | 2 | 2 | e14_m10_start_s415 jan. 0–80, t = 2.75 s, unidade 1: o 1 × n none | tarefa do herói: fim da ordem de andar/atacar em tique diferente [FILA I] |
| 32 | `pos|t76|o:parado/n:anda` | 2 | 2 | e14_m10_start_s415 jan. 560–640, t = 39.25 s, unidade 24589: o [17.5, 65.5] × n [16.8125, 64.8125] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 33 | `target|t69|o:none/n:hero` | 2 | 2 | e16_m20_start_s417 jan. 800–880, t = 50.25 s, unidade 24645: o 0 × n 1 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 34 | `pos|t74|o:parado/n:parado` | 2 | 1 | e17_m10_start_s418 jan. 400–480, t = 28.00 s, unidade 24590: o [12.5, 27.5] × n [12.5, 26.515625] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 35 | `target|t1|o:unit/n:unit` | 1 | 1 | e00_m20_mage_s401 jan. 720–800, t = 46.00 s, unidade 24613: o 24610 × n 24603 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 36 | `target|t103|o:unit/n:none` | 1 | 1 | e00_m20_mage_s401 jan. 912–960, t = 57.25 s, unidade 24603: o 24618 × n 0 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 37 | `pos|hero|o:anda/n:parado` | 1 | 1 | e01_m20_start_s402 jan. 0–80, t = 3.50 s, unidade 1: o [44.3203125, 66.6796875] × n [43.5, 67.5] | caminho do herói: o andar do exe (inundação 0x54d76e, estático + dinâmico por célula) já é reproduzido (135/140 ordens célula a célula); o que sobra são unidades que se mexem durante o andar, o fim de ordem em tique diferente e o alvo automático [FILA I] |
| 38 | `alive|t75|ours_dead` | 1 | 1 | e02_m10_start_s403 jan. 672–720, t = 43.75 s, unidade 24598: o 4 × n 0 | morte em outro momento: consequência do dano/sorteio (ver hp|) [FILA I] |
| 39 | `pos|t75|o:anda/n:parado` | 1 | 1 | e05_m10_start_s406 jan. 800–880, t = 50.75 s, unidade 24596: o [31.34375, 35.34375] × n [30.59375, 34.59375] | monstro em perseguição (0x55574d + célula de aproximação 0x557f08, reproduzidos): divergências que sobram vêm do alvo/pensamento (ver target|t) e de unidades que se cruzam [FILA I] |
| 40 | `hp|t74|ours_higher` | 1 | 1 | e05_m10_start_s406 jan. 592–640, t = 37.25 s, unidade 24591: o 7 × n 20 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 41 | `alive|t69|orig_dead` | 1 | 1 | e16_m20_start_s417 jan. 912–960, t = 57.50 s, unidade 24643: o -3 × n 10 | morte em outro momento: consequência do dano/sorteio (ver hp|) [FILA I] |
| 42 | `target|t69|o:hero/n:none` | 1 | 1 | e18_m20_mage_s419 jan. 880–960, t = 55.25 s, unidade 24644: o 1 × n 0 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 43 | `target|t76|o:hero/n:none` | 1 | 1 | e20_m10_start_s421 jan. 720–800, t = 46.75 s, unidade 24585: o 1 × n 0 | modo da IA do monstro: o original passa por modo 11 (ocioso da guarda) por 1 pensamento entre golpes e às vezes anda com modo 1 para a célula 0 (vai a (8,8)) mantendo o alvo; o nosso continua no ataque (raio/visão do grupo já são os do exe) [FILA I] |
| 44 | `hp|t76|ours_higher` | 1 | 1 | e20_m10_start_s421 jan. 768–800, t = 48.75 s, unidade 24584: o 52 × n 60 | dano e sorteios: a ordem/quantidade de rand() diverge depois do 1º golpe (o rng é copiado no início da janela) e a regeneração de vida a cada 4 s depende do relógio de 1/s [FILA I] |
| 45 | `task|hero|o:attack/n:idle` | 1 | 1 | e23_m10_start_s424 jan. 880–960, t = 58.75 s, unidade 1: o 3 × n none | tarefa do herói: fim da ordem de andar/atacar em tique diferente [FILA I] |

<!-- DIFF-FUZZ:END -->
