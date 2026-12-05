# Linha de base visual 2026-12 (F0)

Medida em 2026-12-05 sobre a f6-campaign depois da junção do main 1155cd3 (6078db3) e da F4 parte 6. Os dois lados foram
recapturados no mesmo dia:
- original: `run_city.py`, `run_mission.py`, `run_scenarios.py`, `run_menu.py` e `run_groups.py` (grupos gm_kaarg, gm_druids,
  mp_loader, mp_chargen, mp_char, srv, srv2, mp2_dbl, mp2_enter, mp2_misc), um por vez com a trava `scratch/refcap.lock`;
  386 cenários renovados, 21 antigos (lista abaixo), e os renovados batem com a cópia anterior (541 arquivos, nenhum com mais de 5 %
  dos pixels mudados);
- nosso: 451/451 cenários.

Comparação: `npm run visualcmp` (em `game/`; `tools/refcap/visualcmp.py`), que roda `run_all.py --skip-capture` (`--capture` para
recapturar o nosso) e `overlay/compare.py`, e põe cada região divergente no elemento do original pela árvore de janelas lida da
memória (`tools/refcap/hit_regions/<tela>.json`; na missão `mission_hud.json`, novo). Relatório completo em
`docs/COMPARE/visualcmp.md` e `visualcmp.json` (fora do git); esta nota guarda a lista ordenada.
Totais: 407 cenários comparados, 3104 regiões, 101 elementos.

## Famílias

| família | cenários | SSIM médio | SSIM da interface (roi) | pior cenário |
|---|---|---|---|---|
| briefing | 1 | 0,361 | — | `briefing_10` 0,361 |
| missão | 68 | 0,912 | 0,923 (65) | `mission_cursor_friend` 0,560 |
| taverna | 26 | 0,958 | — | `inn_seq` 0,947 |
| loja | 39 | 0,964 | 0,928 (35) | `shop_mage_druids` 0,940 |
| mapa-mundi | 56 | 0,975 | — | `gm_d_42` 0,969 |
| multijogador | 40 | 0,982 | 0,980 (10) | `mp2_dblclick_row` 0,661 |
| cidade | 95 | 0,985 | — | `town_druids_press_inn` 0,955 |
| menu | 40 | 0,991 | 0,994 (6) | `credits_late` 0,921 |
| criação | 42 | 0,996 | — | `chargen_a_typed_then_mage_f` 0,991 |

## Elementos por gravidade (a lista de trabalho)

Gravidade somada = soma, nos cenários, da gravidade das regiões que caem no elemento (cobertura ≥ 25 %, folha antes do contêiner).
Ruído conhecido que infla a soma: estoque sorteado da loja (`shop_grid`), frequentadores da taverna, gesto do dono, texto da dica
sorteada e a câmera/conteúdo da missão (que não é o mesmo momento nos dois lados).

| # | familia | elemento | gravidade somada | cenarios | categoria principal | pior caso |
|---|---|---|---|---|---|---|
| 1 | missao | map_view | 218.99 | 68 | estilo/forma diferente | `m10_fight_seq` |
| 2 | mapa-mundi | globalmap | 68.79 | 56 | estilo/forma diferente | `gm_d_t2` |
| 3 | briefing | (tela inteira) | 61.93 | 1 | extra no nosso | `briefing_10` |
| 4 | loja | shop_grid | 55.08 | 27 | extra no nosso | `shop_mage_default` |
| 5 | taverna | inn_plagat | 34.61 | 18 | estilo/forma diferente | `inn_seq` |
| 6 | cidade | town_plagat | 29.34 | 46 | estilo/forma diferente | `town_press_inn` |
| 7 | multijogador | mp_newchar | 27.31 | 2 | estilo/forma diferente | `mp2_dblclick_row` |
| 8 | loja | shop | 16.46 | 20 | estilo/cor diferente | `shop_tip` |
| 9 | loja | shop_druids | 13.36 | 4 | estilo/forma diferente | `shop_mage_druids_book` |
| 10 | taverna | w5d02e8 | 12.52 | 6 | estilo/forma diferente | `inn_card3_selected_hover_talk` |
| 11 | missao | root | 8.75 | 21 | estilo/forma diferente | `mission_cursor_friend` |
| 12 | criacao | chargen_a | 8.48 | 23 | estilo/cor diferente | `chargen_a_typed_then_mage_f` |
| 13 | cidade | town_kaarg | 7.90 | 13 | estilo/forma diferente | `town_kaarg_press_inn` |
| 14 | cidade | (fundo da tela) | 7.84 | 44 | estilo/cor diferente | `town_kaarg_talk_kaargwoman2_hover_ok` |
| 15 | cidade | town_druids | 7.11 | 10 | estilo/forma diferente | `town_druids_press_inn` |
| 16 | menu | credits#1110 | 5.98 | 1 | estilo/forma diferente | `credits_late` |
| 17 | taverna | inn_cards | 5.56 | 15 | sem animacao onde o original anima | `inn_kaarg_seq` |
| 18 | missao | right_panel/w5cee10 | 5.01 | 53 | estilo/forma diferente | `mission_selected_enemy` |
| 19 | multijogador | mp_left#1122 | 4.64 | 13 | estilo/forma diferente | `mp_char_home` |
| 20 | missao | right_panel/w5cef88 | 4.57 | 30 | extra no nosso | `m10_fight_seq` |
| 21 | taverna | inn_kaarg | 3.94 | 2 | estilo/forma diferente | `inn_kaarg_seq` |
| 22 | multijogador | mp_center/char_list | 3.45 | 23 | estilo/forma diferente | `mp_char_rename_done` |
| 23 | loja | shop_plaques | 3.33 | 23 | estilo/cor diferente | `shop_tip` |
| 24 | loja | shop_grid/grid | 3.21 | 28 | estilo/forma diferente | `shop_mage_kaarg` |
| 25 | menu | hall_of_fame | 2.95 | 3 | estilo/forma diferente | `hall_of_fame` |
| 26 | missao | right_panel/hero_panel/panel_next_hero | 2.74 | 41 | faltando no nosso | `mission_cursor_terrain` |
| 27 | missao | right_panel/hero_panel | 2.54 | 15 | estilo/forma diferente | `m10_fight_seq` |
| 28 | taverna | (fundo da tela) | 1.98 | 21 | estilo/forma diferente | `inn_messenger_talk` |
| 29 | multijogador | mp_buttons/mp_btn1 | 1.88 | 19 | estilo/forma diferente | `mp_char_delete_confirm` |
| 30 | multijogador | mp_buttons/mp_btn2 | 1.71 | 18 | estilo/forma diferente | `mp_press_rename` |
| 31 | missao | right_panel | 1.70 | 24 | estilo/forma diferente | `mission_selected_enemy` |
| 32 | multijogador | hero_panel | 1.50 | 11 | estilo/forma diferente | `mp_hover_accept` |
| 33 | multijogador | (fundo da tela) | 1.46 | 19 | estilo/forma diferente | `srv_after_ok` |
| 34 | multijogador | mp_buttons/mp_btn3 | 1.34 | 20 | estilo/forma diferente | `mp_press_cancel` |
| 35 | cidade | list#3 | 1.32 | 3 | estilo/cor diferente | `town_esc_press_save` |
| 36 | taverna | inn_cards/card | 1.16 | 14 | estilo/forma diferente | `innprobe_druids_60m_1` |
| 37 | cidade | dlg_escmenu | 1.15 | 3 | estilo/cor diferente | `town_esc_menu` |
| 38 | menu | dlg_load | 1.15 | 12 | estilo/cor diferente | `load_game_delete_confirm` |
| 39 | taverna | inn_left#1101 | 1.11 | 19 | faltando no nosso | `inn_druids` |
| 40 | criacao | chargen_b | 1.11 | 9 | extra no nosso | `chargen_b_mage_f` |
| 41 | multijogador | dlg_server | 1.04 | 12 | estilo/forma diferente | `srv_after_ok` |
| 42 | loja | hero_panel | 1.03 | 15 | estilo/forma diferente | `shop_mage_hover_eye` |
| 43 | loja | shop_table/table | 1.00 | 9 | estilo/forma diferente | `shop_dblclick_grid` |
| 44 | loja | shop_grid/grid_up | 0.87 | 27 | extra no nosso | `shop_mage_kaarg_shelf3` |
| 45 | menu | (fundo da tela) | 0.86 | 19 | estilo/forma diferente | `menu_cutscenes` |
| 46 | multijogador | mp_buttons/mp_btn0 | 0.84 | 20 | estilo/cor diferente | `mp_press_accept` |
| 47 | taverna | inn_left/portrait | 0.82 | 19 | estilo/cor diferente | `innprobe_druids_60m_2` |
| 48 | menu | label#2 | 0.71 | 11 | estilo/cor diferente | `load_game_hover_ok` |
| 49 | loja | shop_kaarg | 0.71 | 5 | estilo/cor diferente | `shop_mage_kaarg_shelf3` |
| 50 | loja | shop_scene_plagat/shelf2 | 0.67 | 13 | estilo/cor diferente | `shop_click_table` |
| 51 | cidade | w5d02e8 | 0.56 | 19 | estilo/cor diferente | `town_kaarg_talk_kaargwoman2` |
| 52 | loja | shop_bar/bar | 0.52 | 39 | estilo/cor diferente | `shop_tip` |
| 53 | menu | menu | 0.50 | 1 | estilo/forma diferente | `menu_multiplayer` |
| 54 | loja | shop_table/table_right | 0.47 | 15 | estilo/cor diferente | `shop_mage_druids_book` |
| 55 | loja | (fundo da tela) | 0.42 | 30 | faltando no nosso | `shop_tip` |
| 56 | cidade | dlg_abort | 0.38 | 1 | estilo/cor diferente | `town_esc_hover_abort` |
| 57 | menu | list#3 | 0.35 | 12 | estilo/cor diferente | `load_game_hover_row2` |
| 58 | multijogador | edit#2 | 0.33 | 9 | estilo/forma diferente | `srv_field_typed` |
| 59 | multijogador | mp_center/scroll | 0.31 | 7 | estilo/cor diferente | `mp_char_delete_confirm` |
| 60 | taverna | inn_buttons/talk | 0.27 | 17 | estilo/forma diferente | `inn_tip` |
| 61 | missao | right_panel/hero_panel/panel_eye | 0.24 | 5 | estilo/forma diferente | `m10_drop_money` |
| 62 | criacao | chargen_b_center | 0.22 | 3 | faltando no nosso | `chargen_b_fighter_m_hover_blade` |
| 63 | loja | shop_plaques/exit | 0.21 | 3 | estilo/cor diferente | `shop_kaarg` |
| 64 | multijogador | label#-1 | 0.20 | 4 | estilo/forma diferente | `srv_after_ok` |
| 65 | loja | shop_scene_druids/keeper | 0.20 | 4 | estilo/forma diferente | `shop_mage_druids` |
| 66 | taverna | inn_buttons/exit | 0.19 | 13 | estilo/forma diferente | `inn_press_exit` |
| 67 | loja | shop_plaques/undo | 0.19 | 3 | estilo/cor diferente | `shop_kaarg` |
| 68 | loja | shop_bar/bar_right | 0.18 | 27 | posicao deslocada | `shop_tip` |
| 69 | loja | hero_panel/panel_next_hero | 0.17 | 13 | estilo/forma diferente | `shop_mage_stats_hover_fire` |
| 70 | criacao | mp_newchar | 0.16 | 1 | estilo/cor diferente | `mp_chargen_b_tip` |
| 71 | loja | shop_scene_kaarg/shelf3 | 0.15 | 3 | estilo/cor diferente | `shop_mage_kaarg` |
| 72 | criacao | name_edit#1124 | 0.15 | 20 | estilo/cor diferente | `mp_chargen_a_tip` |
| 73 | taverna | inn_buttons/hire | 0.14 | 6 | estilo/forma diferente | `inn_kaarg` |
| 74 | criacao | mp_center/char_list | 0.13 | 1 | estilo/cor diferente | `mp_chargen_b_tip` |
| 75 | criacao | hero_panel/panel_next_hero | 0.12 | 2 | faltando no nosso | `mp_chargen_b_tip` |
| 76 | loja | shop_scene_plagat/shelf0 | 0.10 | 3 | estilo/cor diferente | `shop_mage_book_hover_book` |
| 77 | loja | shop_table/table_left | 0.09 | 30 | estilo/cor diferente | `shop_mage_kaarg_book` |
| 78 | criacao | hero_panel | 0.09 | 2 | estilo/forma diferente | `chargen_b_mage_m` |
| 79 | criacao | chargen_b_stats/value_body | 0.09 | 7 | estilo/forma diferente | `chargen_b_mage_f` |
| 80 | loja | shop_scene_plagat/shelf1 | 0.09 | 1 | estilo/forma diferente | `shop_mage_shelf3_cell3` |

## Os piores cenários

| cenário | SSIM | % divergente | o que é |
|---|---|---|---|
| `briefing_10` | 0,361 | 67,7 | em [0,104,832,624] o nosso é mais claro e texturado (cor média #5a4124 × #1e1814), e falta o painel direito [840,0,1024,768] (nosso preto); o comparador ainda achou deslocamento −8,−8 |
| `mission_cursor_friend` | 0,560 | 44,9 | `map_view` com estrutura diferente (corr. de bordas −0,27): câmera/cena não é a mesma |
| `m10_fight_seq` | 0,576 | 47,5 | idem, mais `right_panel/w5cef88` extra no nosso; referência antiga |
| `mission_hero_hurt`, `mission_cursor_enemy`, `mission_selected_enemy` | 0,61–0,62 | 44–45 | idem (ROI da interface 0,87–0,96) |
| `mp2_dblclick_row` | 0,661 | 39,1 | estado diferente na área da ficha `mp_newchar` [184,128,844,632] (cor média #48402c × #2f2d23); conferir o que o duplo clique abre |
| `m10_defeat` | 0,844 | 11,9 | referência antiga; 13 regiões |
| `m10_menu*`, `m20_menu`, `m20_dialog*` | 0,90–0,91 | 7–9 | o mapa atrás do menu (ROI 0,86–0,95) |
| `credits_late` | 0,921 | 8,7 | posição da rolagem; referência antiga |

## Áreas clicáveis (overlay/compare.py)

100 % em 26 das 27 telas (menu, Load, servidor, vídeos, fama, créditos, criação A/B, ficha nova do multijogador, as 3 cidades, o
Esc e suas 4 janelas, falas, taverna de Plagat, as 3 lojas, mapa-mundi; `globalmap` 2 px e `mp_chargen_a` 3 px de borda). A exceção é
`inn_kaarg` 91,42 %: o nosso tem um `card_3` a mais, 3072 px em [320,416,368,480].

Missão: o grupo `mission` do `overlay/session.py` captura a árvore do HUD do original (`hit_regions/mission_hud.json`: `map_view`
[0,0,864,768], `right_panel/w5cee10` minimapa [864,0,1024,158], `w5cee88` [864,158,1024,238], `hero_panel` com livro/olho/anterior/
próximo, `w5cef88` [864,480,1024,768]), mas a `MissionScene` não implementa `debugHitAt` (`game/src/ui/hitdebug.ts`). Sem o mapa do
nosso, a missão entra só pelo comparador de pixels com os nomes do original; o `debugHitAt` fica com a frente da missão.

## Referências do original antigas (21) e sem par

Antigas (anteriores a 05/12; `--fresh-since` as lista): `credits_start`, `credits_late`, `hall_of_fame` (×3), `menu_cutscenes`,
`menu_multiplayer`, `menu_server_dialog`, `mission_game_options`, `mission_quest_objectives`, `mission_sound_options`, `m10_defeat`,
`m10_fight_seq`, `dr_inn` (×3), `town_druids_seq`, `innprobe_druids_60m_*` (×4; o estado `druids_60m` não existe mais na biblioteca).
Sem original (13): `chargen_a_pick_*` (3), `town_anim_long`, `inn_kaarg_anim_long`, `gm_k_10`, `gm_d_10`, `vid_*_6` (3),
`shop_hit_*` (3). Sem o nosso: os 31 `hit_*` (são do overlay, não de pixels).

## Por frente

1. **Missão** (outra frente): `map_view` 219 em 68 cenários é quase tudo câmera/momento; para medir de verdade, cenários com câmera
   e tique fixos dos dois lados. Na interface: `right_panel/w5cee10` (minimapa, 5,0 em 53), `w5cef88` (4,6, extra no nosso em 30),
   `panel_next_hero` (faltando no nosso, 2,7 em 41), `hero_panel` (2,5); menus da missão (0,86–0,89 de ROI); `debugHitAt` para o
   overlay.
2. **Mapa-mundi**: `globalmap` 68,8 em 56 cenários (0,969–0,98; pior `gm_d_t2`, `gm_d_42`).
3. **Briefing**: `briefing_10` 0,361, uma tela só mas a pior; painel direito ausente e conteúdo do quadro diferente.
4. **Loja e taverna** (F4, fechada fora do sorteio): `shop_grid` 55 (estoque sorteado), `inn_plagat` 34,6 e `w5d02e8` 12,5
   (frequentadores), `inn_cards` sem animação (5,6 em 15), `card_3` extra em Kaarg (overlay), a taverna dos druidas (espera save).
5. **Cidades**: `town_plagat` 29,3 em 46 (ritmo das animações sorteadas), `town_druids_press_inn` 0,955.
6. **Multijogador**: `mp2_dblclick_row` (estado diferente depois do duplo clique na linha), `mp_left` 4,6, `char_list` 3,5, botões 1,3–1,9.
7. **Menu/créditos/fama**: `credits#1110` 6,0, `hall_of_fame` 3,0 (referências antigas; recapturar antes de mexer).

## Segunda medida (05/12, depois de ff74fee e 0a1b00a)

O nosso recapturado inteiro (451/451) no 0a1b00a e as referências antigas do original renovadas: 14 cenários pelos grupos novos do
`run_groups.py` (`stale_menu`, `stale_server`, `stale_credits`, `stale_m10`, `stale_druids`; os quadros batem com os de 19/10, 0–0,6 %
dos pixels, os créditos tardios 3,5 % pela rolagem), `m10_defeat` (`run_defeat.py`, quadro 06, igual ao antigo) e `m10_fight_seq`
(`run_combat.py --full --frames 40 --ms 100`). Antigas agora: só as 7 da taverna dos druidas (`dr_inn*`, `innprobe_druids_60m_*`;
o save derivado derruba o original e o estado `druids_60m` não está na biblioteca).

| item | antes | depois | o que era |
|---|---|---|---|
| `briefing_10` | 0,361 | 0,916 | o par estava errado: o original não tem tela de briefing na missão 10 (o "briefing" dele é Esc > Quest Objectives); o nosso ia ao atalho `#cena=briefing` |
| mapa-mundi (56) | 0,975, gravidade 68,8 | 0,980, 46,4 | a descrição: quebra e centragem pela regra do texto do exe (largura em (317, 320], 320 [est]); a missão 20 sem texto, como no original; o resto é a fase das bandeiras (sorteada) |
| `mp2_dblclick_row` | 0,661 | 0,993 | nosso "duplo clique = Accept" (extra); o original fica na lista |
| multijogador (40) | 0,982 | 0,990 | idem |
| giro do cartão da taverna | 24 trocas em 47 × 83 ms | 31/32/31 (original 31) | o acumulado era zerado (166 ms nas capturas, 133 ms a 60 quadros/s); `inn_cards` segue na lista pela fase do quadro, não pela cadência |
| overlay `inn_kaarg` | 91,42 % | 100 % | a árvore do original era de um estado com 3 cartões; recapturada tem o `card_3` |

Topo da lista agora: `map_view` da missão 224,8 (outra frente), `shop_grid` 47,8 (estoque sorteado), `globalmap` 46,4 (fase das
bandeiras), `inn_plagat` 34,4 e `town_plagat` 28,3 (frequentadores e animações sorteadas), loja 13,8, `shop_druids` 13,4. Fora da
missão, abaixo de 0,95 ficam só `credits_late` 0,912 (a rolagem, 9,3 % divergente), `briefing_10` 0,916 (a janela sobre o mapa da
missão) e a loja dos druidas 0,940–0,944 (estoque sorteado). Overlay de cliques: 100 % nas 27 telas.
