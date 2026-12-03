# Overlay das áreas clicáveis (original × nosso)

Desenha as BORDAS das áreas clicáveis por cima do allods2.exe lendo as tabelas da MEMÓRIA do processo (somente leitura),
e o mesmo para o nosso jogo no navegador (`#debug=hit`). Método e endereços: `notes/hitareas.md`.

## Original (Python do projeto: `.venv\Scripts\python.exe`)
```
python tools/refcap/overlay/overlay.py [--trace] [--fps 6]      # ao vivo, sobre um allods2.exe já aberto (Ctrl+C sai)
python tools/refcap/overlay/session.py [--group menu,plagat,...] [--sweep]
python tools/refcap/overlay/compare.py [tela ...]
python tools/refcap/overlay/probe.py <estado> <pasta> "<passos>"  # tree:nome / trace:nome,x,y;... / diff:... / objs:...
```
- `overlay.py`: janela própria WS_EX_LAYERED|TRANSPARENT|NOACTIVATE|TOOLWINDOW|TOPMOST (o TOPMOST é do overlay, nunca do jogo), cliques
  atravessam, fora das capturas BitBlt (WDA_EXCLUDEFROMCAPTURE). Mostra: contorno de cada região (cor pelo nome; amarelo = só dica;
  cinza pontilhado = janela que recebe o clique e não faz nada; azul pontilhado = contêiner), rótulo, a região VENCEDORA sob o cursor
  (lógica do despachante do exe) e a variável de hover que o próprio jogo guarda (menu `[+0xec]`, cidades `[+0xb4]`). `--trace` liga o
  breakpoint de HARDWARE (DR0, nada é escrito no código) em `CRect::PtInRect` (0x41e3d0) e desenha os retângulos que o jogo testou no
  último meio segundo.
- `session.py`: abre o original pelo harness (trava `scratch/refcap.lock`; minimiza e restaura as janelas pelo winguard; fecha tudo no
  fim), visita as telas de `GROUPS` e grava `tools/refcap/hit_regions/<tela>.json` (regiões em ordem de prioridade; máscaras em
  corridas) e `docs/COMPARE/overlay/<tela>.png` (jogo + overlay) e `<tela>_raw.png`. `--sweep`: nas telas com variável de hover, move
  o cursor (SetCursorPos, sem clique) por bordas ±1 px e uma grade, lê a variável e compara com a região calculada.
- `compare.py`: original × `refs/ours/hit/<tela>.hit.json` → `docs/COMPARE/overlay/report.md`, `report.json`, `<tela>_diff.png`.

Módulos: `uitree.py` (árvore de janelas), `specs.py` (regras por classe/vtable), `regions.py` (prioridade, mapa de rótulos),
`render.py` (desenho), `hwtrace.py` (rastreador), `hitcmp.py` (leitura dos dois mapas).

## Nosso
`#debug=hit` na URL (ou `__hitdebug.enabled = true`): camada `game/src/ui/hitdebug.ts`; `__hitdebug.labelMap()`.
Mapas: `node tools/refcap/ours/capture.mjs --only hit_menu,hit_town_plagat,...` (Vite em 127.0.0.1:5173) →
`refs/ours/hit/<tela>.hit.json` e `docs/COMPARE/overlay/<tela>_ours.png`.

Nada foi baixado: só Python/ctypes/numpy/PIL/capstone já instalados.
