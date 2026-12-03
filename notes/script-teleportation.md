# Condição de script V22 "Teleportation" (portal) — allods2.exe (leitura estática) × implementação

Frente PORTAL, 19/10. Método: desmontagem estática do `allods2.exe` (pefile + capstone, `tools/data/x86exe.py`; nada foi executado). Nenhuma das 57 `.alm` usa a
condição (notes/dead-code.md); o host de missão a implementa como um portal.

## O que o exe faz
Despachante de valores `0x574955` (tabela em `0x574b35`, caso 22 → `0x574add`) chama o handler **`0x5776fd`** com o nó do valor (`this` = motor de script;
o resultado de cada nó vai em `this[0xc784 + índice×4]`). Campos do nó: `+8` fromX, `+0xc` fromY, `+0x10` toX, `+0x14` toY (os dois últimos lidos como byte).

1. `0x55201a(fromY<<8 + fromX)`: se o byte `mapa[0x10000 + célula]` não tem o bit `0x20` ("há unidade") devolve 0; senão busca a unidade na tabela de
   ocupação (`0x55f3e0`) e devolve o ponteiro. **Não há raio**: só a célula exata. **Não olha dono, aliança nem tipo** (qualquer unidade que ocupe a célula; quem
   está fora do mapa/de fase ou morta não ocupa).
2. Sem unidade → resultado 0. Com unidade → chama **`0x55a96c(unidade, toX, toY)`** (a mesma rotina que a magia Teleport usa, `0x51a554`) e o resultado é **1
   sempre**, tenha ou não saído do lugar.
3. `0x55a96c`: (a) `0x55a928` testa a pegada da unidade (tamanho × tamanho, `0x55c5a0`) no destino nos dois planos (`mapa[0x10000..]` e `mapa[0x20000..]`) contra a máscara
   de passagem da unidade (`0x55c550` = AND com o byte `+5` do tipo). Se **bloqueado, devolve sem mover** (nada de busca de célula livre próxima: o destino precisa
   estar livre); (b) `0x553891` tira a unidade das células, (c) `0x54fbf7` grava a nova posição (x, y, índice y<<8+x), (d) `0x55020a` a coloca nas células novas,
   (e) `0x56dba1` atualiza o gerenciador de visão/névoa (`this+0x58d80`), (f) `0x502019` com o evento `0xffb` (efeito/animação de teleporte; a magia chama de novo
   com flag `0x10`). O salto é **instantâneo** (posição trocada no mesmo tique, sem caminhar).
4. O valor é reavaliado a cada ciclo de script: enquanto houver unidade na origem e destino livre ela salta (e a origem fica vazia no ciclo seguinte → 0).

## Nossa implementação
- `World.portalTeleport(fx, fy, tx, ty)` (sim/world.ts): `unitAtCell` (só `occ`) → 0 se vazia; destino fora do mapa/intransponível para a unidade (voador só barra a borda)/
  ocupado → 1 sem mover; senão `teleport()` exato (a célula já está livre) e evento `teleport` (o mesmo da magia: efeito `54` na origem e no destino em
  mission/effects.ts). A ordem em curso é descartada pelo `teleport()` (caminho zerado), como o exe troca a posição sob a unidade.
- `MissionHost.teleportation` (mission/host.ts) delega ao mundo. Teste: `src/sim/test/portal.ts` (script sintético V22 == 1 → mensagem; origem vazia, destino
  ocupado/bloqueado, fora de fase, voador).

## Aproximações [est]
- Pegada: nossas unidades ocupam 1 célula; o exe testa tamanho × tamanho (unidades grandes podem ser barradas onde nós deixaríamos).
- Som do efeito `0xffb`: não identificado por arquivo (o visual do Teleport já existe); falta conferir no original rodando se a magia e o portal soam igual.
