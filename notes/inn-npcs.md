# Taverna: frequentador → retrato, nome e template em missão (frente MERCS, 19/10)

Fontes: desmontagem do allods2.exe (`tools/data/x86exe.py`) e o original RODANDO (`tools/refcap/original/probe_inn.py`): estados
derivados, entrada na taverna, leitura das unidades do cliente (vtable 0x5cd5d0: id `+0x1dc` = npc, tipo `+0x24`, flags `+0x1b8`)
e clique em cada cartão; o sprite de cada cartão foi casado por NCC com os 8 quadros de todos os `inn/*/sprites.16a`
(`tools/refcap/inn_cards.py`, NCC 1,00 em todos). Capturas: `refs/original/inn_<estado>.png`, `innprobe_<estado>_<k>.png`.

## Regra (exe)
1. **Quem**: `ScenarioEnterInn` (DLL 0x1000286b) devolve os códigos `npc | fala<<16 | tipo<<28 | contratado<<31`.
2. **Servidor** (0x4f312a, chamado em 0x48ba81 com `vars[768]`): para cada código cria uma unidade com o template
   `10000+10·npc` se existir (tabelas 0x68f4f0 humanos / monstros), e então `10000+10·npc+estágio/10−2` se ele existir; senão o
   template `npc`. npc 21..30 (grupo) passa pelo ramo de herói (0x5143e4 com flag 1). A unidade guarda o npc em `+0x14c`.
3. **Cliente** (0x49abfe Plagat / 0x49c359 Kaarg / 0x49e451 acampamento): separa os códigos — tipo 1/2 (mercenário) → lista `+0xc0`,
   os demais → `+0xe8` (0x49af6c); acha a unidade pelo npc (0x41d9e1; sem unidade cria uma vazia de tipo 1, 0x41d8bb).
4. **Retrato** (0x499783): `graphics\interface\inn\Unit%d\sprites.16a` com `%d = unidade+0x24` (0x49987b / 0x4999b7); se
   `flags & 1` (grupo) → `HeroMage` (`flags & 2`) ou `HeroFighter`.
5. **Desenho** (Plagat 0x497adf): mercenários primeiro; 6 cartões por fileira em (176+48k, 416) do quadro 640×480, a 7ª em diante
   uma fileira ACIMA (y − 64); fundo `manback` (mercenário) / `manbacktalk` (demais); o cartão escolhido (`+0xb8`) avança
   `(i+1) % n` quando passaram > 125 ms (0x4980ad); os outros ficam no quadro em que pararam; ninguém é escurecido.
6. **Nome** (painel verde): linha 1 = `npcnames.txt[npc−1]`; linha vazia → humano "Mercenary" + 2ª linha = tipo (`unitname.txt`),
   monstro → só o tipo na 2ª linha. **Lido do exe (05/12)**: a ficha da unidade 0x46aa1d (a mesma da missão) com o nome +0xec vazio
   escreve a linha 2 = `unitname[tipo]` e, se `flags & 0x11`, a linha 1 = main.txt 84 "Mercenary" quando o dono não é hostil (bit 1 da
   diplomacia, 0x41e830) ou 83 "Enemy" quando é e o tipo < 0x40; nome não vazio → +0xec / +0xf8 (o nome do mapa partido no "|", ou
   `npcnames[npc−1]` quando vazio e npc ≠ 0: 0x40d9b2). Na taverna ninguém é hostil.

## Tabela (memória do original; ✔ = cartão casado na captura)
| npc | quem | template (serverId) | tipo +0x24 | flags | retrato | nome no painel | onde visto |
|---|---|---|---|---|---|---|---|
| 1 | arqueira (merc) | 10010 / 10011.. (2MercenaryXBowman) | 15 | 0x14 | Unit15 ✔ | MERCENARY | kaarg_30, kaarg_30i, kaarg_50d |
| 2 | espadachim (merc; também oferece a 51) | 10020 / 10021.. | 5 | 0x18 | Unit5 ✔ | MERCENARY | kaarg_30i, kaarg_50d |
| 3 | druida (merc) | 10030 / 10034.. | 100 | 0x0 | Unit100 ✔ | MERCENARY | druids_60, druids_60m |
| 4 | troll (merc) | 10040 / 10045.. | 102 | 0x0 | Unit102 ✔ | MERCENARY | druids_60m (sintético) |
| 5 | orc Ginsush (merc) | 10050 / 10054.. | 101 | 0x0 | Unit101 ✔ | MERCENARY | druids_60m |
| 6 | cavaleiro-mago (merc) | 10060 / 10064.. | 23 | 0x1a | Unit23 ✔ | MERCENARY | druids_60m, kaarg_50d |
| 7 | catapulta (merc) | 10070 / 10079 | 26 | 0x0 | Unit26 ✔ (5 quadros) | MERCENARY | druids_60m |
| 22 | Igles | 10220 Fighter_Hero | 5 | 0x9 (grupo) | **HeroFighter** ✔ | IGLES | kaarg_30 |
| 23 | Dina | 10230 Mage_Hero | 23 | 0xf (grupo, mago) | **HeroMage** ✔ | DINA | kaarg_50d |
| 207 | besteiro (conversa 9) | 207 NPC07_2 | 15 | 0x14 | Unit15 ✔ | MERCENARY / CROSSBOWMAN | plagat_start |
| 517 | mensageiro de Skrakan (missão 10) | 517 M141_MageTooth | 24 | 0x1e | Unit24 ✔ | MERCENARY / MAGE | plagat_start |
| 2108 | camponês (8, 31, 72) | 2108 2U_PeasantMale | 1 | 0x18 | Unit1 ✔ | PEASANT | plagat_start, kaarg_30 |
| 2110 | camponês (39) | 2110 2F_PeasantGuard | 10 | 0x18 | Unit10 ✔ | PEASANT | kaarg_30 |
| 2019 | viajante (53) | 2019 CH_AtamanRunaway | 9 | 0x18 | Unit9 ✔ | TRAVELER | kaarg_50d |
| 680 | "nosso druida" (70) | 680 Druid_Mercenary | 100 | 0x0 | Unit100 ✔ | — / DRUID | druids_60 |
| 681 | pregador druida (71, 91, 101) | 681 Druid_Preacher | 100 | 0x0 | Unit100 ✔ | — / DRUID | druids_60 |

Os demais (2003..2111, 675, 677, 520) seguem a mesma regra pelo template (campaign.json `npcs[].portrait`/`innTitle`, gerados por
`tools/data/campaign.py`): 520 (sem uso no original) = Unit24 "Mercenary / Mage"; 675 Unit100 "— / Druid"; 677 Unit101 "— / Orc".

## Mercenário na missão
Template `10000+10n+estágio/10−2` quando existe, senão o base `10000+10n` (mesma busca do servidor; 0x4f36c0 → 0x4f37aa..0x4f383c).
Antes o nosso caía em templates inexistentes (druida no 50 → 10033; catapulta no 100 → 10078) e o mercenário não nascia. O tipo
(sprite em missão) é o mesmo do retrato em todos os estágios. Nome: a unidade nasce com id n e flags iguais às da taverna (0x4f3916) →
painel da missão `npcnames[n−1]` = "Mercenary" [est: não capturado numa missão com mercenário].

## GAME_DIFFS #17 (Kaarg 3 × 4)
Causa: o save derivado `kaarg_30` só tinha `vars[768]=30, [906]=[916]=1`; a vitória na 20 (DLL) também grava `vars[532]=1, [552]=2`
(arqueira livre em Kaarg). Com elas o original mostra 4 cartões (arqueira, Igles, 2108, 2110), como o nosso. `druids_60` idem (vazio →
druida, 680, 681). Os dois saves foram re-derivados (probe_inn.py); capturas antigas em `inn_kaarg_semvars.png`/`inn_druids_semvars.png`.

## Retrato oval do MONSTRO (GAME_DIFFS #71, resolvido 19/10; frente RETRATO-MONSTRO)
O painel esquerdo da taverna é o mesmo da missão (tratador 0x494832, ramo do cliente 0x494ec1): `unidade+0x1b8 & 0x11` decide.
- **flags & 0x11 != 0** (herói/grupo 0x1, humano 0x10: mercenários humanos 0x14/0x18/0x1a/0x1e, grupo 0x9/0xf): boneca (HumanBack + equipamento).
- **flags & 0x11 == 0** (monstros e catapulta, flags 0x0): `graphics\infowindow\<nome>.bmp` (0x49510c) com `<nome>` = InfoPicture do TIPO
  (`+0x24`; tabela 0x622978, string em `+0xf8`, units.reg) e, se a **face** da unidade (`+0x28`; a `face` do template em data.bin) for > 1, o número
  colado (`"%d"` → `strcat`, 0x49508e..0x4950c5). Nada a ver com nível/estágio: druida mercenária (10030/10034) e npc 680 têm face 4 → `druid4`;
  681 tem face 7 → `druid7`; troll mercenário (10040/10045) face 3 → `troll3`; orc bom (10050/10054) face 1 → `goodorc`; catapulta (10070/10079) → `catapult1`.
  Dump do cliente (probe_inn.py, `f28`): 680 = 4, merc 3 = 4, 681 = 7 — igual à `face` dos templates.
- Desenho: bitmap 160×240 (preto = transparente) **1:1** com o canto em (11,240) do quadro 640×480 = (203,384) na tela, sob a moldura oval. Medido: erro
  médio 2,2/255 sobre os pixels não pretos em refs/original/innprobe_druids_60_{0,1,2} e druids_60m_{0,1,2,4} contra os 160 bitmaps (o certo é sempre o
  melhor por margem ≥ 7; os demais ≥ 9).
- Nosso: `unit-templates.json` ganhou `face` nos monstros (tools/data/derive.py); `town/innview.ts:innInfoPicture` + `InnScene.monsterPicture`
  (bitmaps já exportados em `assets/ui/hud/info/`). Teste: `src/campaign/test/inn.ts`. SSIM do ROI do retrato (203,384,363,624), orig × nosso
  (`tools/refcap/inn_ssim.py`, cenários `innprobe_*` de `city_specs.py`): antes 0,51–0,73, depois 0,98–0,99.
- Não verificado: o retrato da janela de CONVERSA (Talk) com monstro (`speakerPortrait`: ainda usa boneca humana pelo template).
