# Editor de mapas original (ROM2 Map Editor.exe) — como abrir e o que ele mostra

Abrir: `python tools/refcap/original/run_editor.py --watch` (mapa da missão 10; `--map 20`, `--map Rivers.alm`, `--map none`).
Ele roda em `C:\Users\TALES K\Games\a2_editor` (cópia **sem music.res**: se o arquivo existir o editor mostra "Piracy Check: RIP
Detected" e sai), com `templates.bin` mínimo gerado pelo script (a GOG não o traz; sem ele o editor cai em 0x4190c6), dgVoodoo2 e
`__COMPAT_LAYER=16BITCOLOR` (sem isso: "DirectDraw can't start ... Hi-Color"). O mapa é aberto pelo File > Open depois de a janela
aparecer (na linha de comando o editor cai). O monitor continua em 3440x1440 (vigia a cada 100 ms); pode maximizar a janela.

- **Janela**: MDI ("Allods Map Editor - mission10.alm - 64 x 64"), barra de ferramentas à esquerda (instrumentos), paleta de
  terrenos à direita (Grass 1, Land 2, Savanna 3, Sand 4, Platenau 5, Rocks 6, Flowers 7, High rock 8, Water 9, Road 0), grade vermelha.
- **File**: New Ctrl+N, Open Ctrl+O, Close Ctrl+F4, Save Ctrl+S, **Save As = Ctrl+A** (não é "selecionar tudo"). Salvar grava só a
  cópia em `a2_editor\editor_maps\` (refeita a cada execução: salve com outro nome se quiser guardar).
- **Edit**: Undo Ctrl+Z, Select Ctrl+B, Cut/Copy/Paste Ctrl+X/C/V; o que entra na cópia: Copy Tiles / Altitudes / Objects.
- **Instruments**: Draw Space, Change tile Shift+R, Altitude Shift+A, Special tiles Shift+T, Objects Shift+O, Structures Shift+S,
  Bridges Shift+B, Units Shift+U, Items Shift+I, **Logic Shift+G** (gatilhos/ações do script), Locate Unit/Structure Shift+L,
  Define Music Shift+M / Default music Ctrl+M, Randomize Entire Map Ctrl+E, Randomize Altitude Ctrl+Shift+R.
- **Players**: diplomacia/cores/dinheiro dos jogadores do mapa. **Settings**: Grid Ctrl+G, Light Ctrl+L, Altitude smoothing
  Ctrl+Shift+A, Show Group/Unit ID Ctrl+Shift+I, Show view ranges Ctrl+Shift+V, mapa inteiro sobe/desce 10 pts PageUp/PageDown,
  Global description and settings Ctrl+Shift+G.
- **Window**: MiniMap on/off Ctrl+Shift+M, zoom 1:2 / 1:1 / 2:1 = Ctrl+1 / Ctrl+2 / Ctrl+3. **Help > Keyboard Shortcuts** lista tudo.
- **Limitação**: o `templates.bin` gerado é vazio (1 modelo humano zerado): o instrumento Units não tem a lista real de modelos;
  ver/editar terreno, objetos, estruturas, jogadores e lógica funciona. `--ddraw system` usa o DirectDraw do Windows (cores trocadas).
