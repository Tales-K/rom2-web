# Medir as áreas clicáveis do original (método reutilizável) — frente SHOP-FIDELIDADE, 19/10

**Não varra a tela com o mouse.** Os testes de acerto do allods2.exe são tabelas de retângulos (`RECT`: esquerda, topo, direita, base, meio-abertos como `PtInRect`)
guardadas nos objetos das classes de tela; dá para lê-las de uma vez da memória do processo e conferir a lógica no desmontador. Ordem de preferência usada:

1. **Estática (somente leitura, `tools/data/x86exe.py`)**: ache a classe da tela pela `vtable` (entrada 21 = clique, 19 = movimento) e leia o laço de teste. Ex. da loja:
   `0x4bbfa6` (Plagat), `0x4bfdf1` (acampamento), `0x4c2f57` (Kaarg) testam as 4 prateleiras na ordem 0..3 sobre `this + 0x60 + 16·i`; a dica é `0x4c3036`
   (prateleiras 0..3 e depois o lojista em `+0xe0`; texto = base + i); plaquetas `0x4bdbd1`; painel do herói `0x4ae232`. O que vale como **forma** está no código:
   a plaqueta Undo só vale dentro de B∪C e a Exit dentro de D∪E (cantos chanfrados), por isso `shop_hit_regions.json` guarda tipo `union`.
2. **Memória (`tools/refcap/original/shop_rects.py`)**: com a vtable (ou `--catalog`, que lista todo objeto com retângulo de janela em `+8` dentro de 640×480) acha o objeto no heap e
   despeja os inteiros; as tabelas de RECT aparecem como quádruplas em passo de 16 bytes. Brutos em `refs/original/shop_rects/*.json`. Cuidado com o alinhamento (+0x140, não +0x13c).
3. **Validação por clique real** (`shop_clicktest.py`): 25 pontos nas bordas das prateleiras de Plagat, 25/25 como o previsto (um pixel fora = nada).
4. (Não foi preciso) cópia do exe com overlay; varredura de bordas por bisseção.

**Armadilha da varredura por dica**: a etiqueta do mouse do original é semitransparente; detectá-la por "caixa escura" só funciona sobre fundo escuro (a primeira varredura achou
"formas" que eram o fundo da cena). Não use a etiqueta como medidor de geometria.

## Resultado (loja)
`tools/refcap/shop_hit_regions.json` (= `game/public/assets/ui/shop/hit.json`, gerado por `shop_hit_extract.py`): id, tipo (rect/union), retângulos, prioridade (menor vence), texto da
dica. Prateleiras (retângulos absolutos 640×480): Plagat armor (354,110,459,295), weapon (169,110,274,295), magic (314,5,454,105), potion (172,5,314,105), lojista (274,110,354,295);
Kaarg e acampamento em `shop_hit_regions.json`. **Textos por índice da prateleira**: Plagat 62+i, Kaarg 278+i, acampamento 274+i (Armors and weapons / Magic items / Scrolls… / Elven goods);
lojista = 61 ("Shopkeeper", só dica, sem clique). Painel do herói (480,238): livro (0,0,28,36) e olho (128,0,160,36) em coordenadas do painel, gemas anterior/próximo
(1,205,33,237) e (119,205,151,237) com dicas 52/53. Células: grade (1+80c, 31+80r), mesa (32+80i, 303..383), faixa (32+80i, 395..475); setas da grade (46,0,118,32)/(46,271,118,303),
da faixa (0,390,32,480)/(432,390,480,480). Dicas do original que divergiam: faixa esquerda = 54 "Scroll left", direita = 55 "Scroll right"; a célula do dinheiro mostra 58.
Sobreposições: só setas×células (1 px, setas primeiro) e Kaarg prateleira 3×lojista (prateleira primeiro).

## Overlay e despachante (frente OVERLAY, 19/10) — `tools/refcap/overlay/` (README)

**Janelas.** Toda a interface é uma árvore de objetos-janela (MFC estática, build de depuração): `+0` vtable, `+8` RECT relativo ao
pai, `+0x1c` CPtrArray dos filhos (`+0x20` dados, `+0x24` quantidade), `+0x30` pai, `+0x34` janela com CAPTURA do mouse, `+0x38` foco,
`+4` id. Raiz = `[janela principal (vtable 0x5ce0d8) + 0xcc]` (vtable 0x5cfcd8, 1024×768). vtable[18] = WindowProc (0x4d4769): mouse →
`[+0x34]` se houver, senão 0x4d460b: filhos na ordem 0..n−1, o PRIMEIRO cujo retângulo contém o ponto recebe e a busca PARA (mesmo que
não faça nada); sem filho, a própria janela (vtable[19] movimento, [21] apertar, [22] soltar, [5] texto da dica, [11] passo).
Retângulo → tela: soma o canto de cada ancestral (0x4d3993). WindowFromPoint (0x4d42e8, usado pela dica no OnIdle 0x4268c4):
filhos do último para o 1º. Todo teste de retângulo passa por `CRect::PtInRect` = 0x41e3d0 (147 chamadas em 73 funções); bits de
máscara por 0x41e670 (`[bmp+0x10]+8`, cabeçalho {largura, altura}).
**Prioridade** = busca em profundidade, filhos antes do pai; o retângulo inteiro de um filho sombreia irmãos seguintes e o pai.
Botões com captura de hover (`+0x34` do diálogo aponta para o botão sob o mouse) não são telas modais.

**Regras por tela** (todas em `specs.py`, com a rotina do exe): menu `[+0xd0]` máscara 0x80+16k → botão k, hover `[+0xec]`
(varredura de 3810 pontos de borda/grade pela memória: 100% igual ao calculado); criação A `[+0x6c]` (movimento 0x434f15:
0x14/0x28/0x3c dificuldade, 0x50..0x8c vitrais; clique 0x436d48 também 0xa0/0xb4 = Ok/Cancel; o valor 200 NÃO é tratado: o campo do
nome é a janela-filha 0x5cb920 em (300,433)-(464,449) do quadro); criação B: coluna central máscara própria `[+0x64]` deslocada 160 px,
valores em `[+0x104..0x107]`; ficha `[+0xb4/+0xc4/+0xd4 + 0x30i]` (0x4296f2: só +/− agem; a caixa do valor é só dica); botões da direita
(criação/taverna) `[+0x90+16i]` em coordenadas do QUADRO; cidades `[+0x6c]` valor EXATO → bit (0x4cd9f1; Plagat só age com bits 1..0x10),
hover `[+0xb4]`; taverna: cartões `[+0x60+0x60(k/6)+16(k%6)]` (k < frequentadores) ou mercenários `[+0x180+0x30(k/3)+16(k%3)]`;
painel do herói 0x5cef00 (livro/olho/gemas) existe na loja, taverna, criação B e New Character; hall da fama: selo `[+0xa8]`;
New Character: placas `[+0x98+16i]` (quadro), ornamentos `[+0x80]`/`[+0x90]`; mapa-múndi: o movimento escolhe o local disponível
MAIS PRÓXIMO (distância², sem limite, inclui o atual) → `[+0x10c]`; clique viaja: células de Voronoi (conferido em 6 pontos).
Diálogos: botões/itens/listas/barras são janelas (lista = 1 janela de (largura+3)×(linhas·19+2); barra 24 px inteira; item do menu do
jogo 208×30; botões 1 px maiores que a caixa desenhada).

**Rastreador** (`hwtrace.py`): DR0 = 0x41e3d0 (e DR1/DR2 opcionais: 0x41e670, 0x41f350 = texto da dica) por Wow64SetThreadContext,
RF ao continuar, DRs zerados antes do DebugActiveProcessStop. ~3–6 mil eventos/s (o despachante testa todos os filhos a cada
mensagem); o jogo não caiu em nenhuma sessão. Dicas só disparam após ~0,5 s parado.

Código: `ui/hitmap.ts` (`RectUnion` = `hitArea` do Pixi, `RegionSet` = regiões por prioridade; estende o `HitMap`/`bindHitRegions` das máscaras de bitmap), `town/shophit.ts`, `town/heropanel.ts`.
Comparação: `tools/refcap/shop_hit_compare.py` → `docs/COMPARE/shop_hit_<cidade>.png` + `shop_hit.md` (o "depois" é o teste de acerto real do Pixi, `ShopScene.debugHitAt`, um ponto por pixel).
