# Estoque das lojas — como o original calcula (frente RE-ESTOQUE, 19/10)

Fontes: análise estática do `allods2.exe` do GOG (capstone; helper descartável no scratchpad, mesmo método de notes/anim-loop.md)
+ leitura da MEMÓRIA do original em 4 estados (`tools/refcap/original/shop_stock.py`, brutos em `refs/original/shop_stock/*.json`)
+ bloco de lojas dos saves da biblioteca (`refs/original/saves/*.sav`, 320 bytes logo depois de `vars[1024]`).
Implementação: `game/src/campaign/shops.ts`; candidatos: `tools/data/campaign.py` → `data/campaign-shops.json`; testes:
`src/campaign/test/run.ts` §5b.

## Resposta curta: por que o estoque do mago diferia
1. **O herói não entra na conta.** Nenhuma rotina de geração lê classe, nível ou sexo do herói; guerreiro e mago veem a mesma
   regra (as capturas `shop_default` × `shop_mage_default` diferem só pelo sorteio: `rand()` do MSVC semeado pelo relógio).
2. **Nossa decodificação da máscara tinha as categorias trocadas** (campaign.py antigo): lia 0x1000000 como armas e 0x400000 como
   armaduras, e 0x8000000 como "armaduras de mago". Na memória do original, 0x1000000 = armaduras, 0x400000 = armas e 0x8000000 =
   cajados de mago. Por isso a nossa 1ª prateleira de Plagat misturava armas com escudos e a prateleira 2 (cajados de mago) saía
   vazia.
3. **A ordem da grade não é por preço**: o cliente ordena por slot do item (escudo = 2 antes de elmo = 6, corpo 7/8…), por isso o
   topo da 1ª prateleira de Plagat e de Kaarg é sempre de escudos.
4. Capturas do acampamento: `druids_60`/`druids_mage` são saves DERIVADOS (só `vars[768]` e locais trocados); o bloco de lojas
   ficou o do New Game, em que a loja druida está zerada (0,0,0,0,0) → as 4 prateleiras vazias (memória: `[0,0,0,0]` itens). No
   jogo real a loja recebe a configuração ao vencer a 50 e tem itens. **A "grade vazia" do original é artefato do estado**, não regra.
   O mesmo vale para Kaarg nas capturas: configuração do New Game (máx. 5000, máscaras iniciais), não a do estágio 30.

## Endereços (VA)
| VA | o que é |
|---|---|
| 0x5228c2 | entrar na loja: se as prateleiras estão vazias (e < 250 clientes) gera |
| 0x522767 | `CShop::Generate`: só se ninguém estiver dentro (+4 == 0); limpa as 4 prateleiras (0x52272e); config = `GetShopAssortment()` (DLL ord 15, ptr 0x627474) ou a do servidor multiplayer; por prateleira chama Init + Gen e copia o byte da prateleira (+0x10) para o item +0x4d |
| 0x521083 / 0x4f674e | mensagem 0x3f (`0x41aaa5`) no single-player → regenera a loja; enviada em 0x487ef0 (volta à cidade) e 0x48dc63 (início/carga) |
| 0x522cca | multiplayer: regenera a cada 180 ticks de servidor (marca +8; aplica quando a loja está vazia de clientes) |
| 0x5254e7 | `Init(cfg)`: min (+0x34), max (+0x38), mask (+0x54); por categoria chama 0x524bca(tabela, (mask & ~0x0dc00000) \| cat) |
| 0x524bca | listas de shapes (bits 15..21) e materiais (bits 0..14, pula Bone); para shape × material: 0x400000 → tipo 2 (armas 0x68f540), 0x1000000 → tipo 1 (armaduras 0x68f52c), 0x800000 → tipo 7 (escudos 0x68f518), 0x8000000 com 0x20000000 → tipo 8 (armas 0x68f540); `magic` = mask & 0x20000000 só para os tipos 2 e 8 |
| 0x5247db | classes 1..n-1 da tabela: material permitido para o shape (u16 por shape); preço = ftol(classe × shape × material) [0x524891]; fora de [min,max] sai se não for `magic`; tipo 1 exclui (Common,Iron,2), (Common,Bronze,2), (Good,Gold,6); tipo 2 só sutableFor & 1; tipo 8 só !(sutableFor & 1); `magic`: sai se pow(min,0.4) > item+0x48 (MagCap shape × material) [0x524b33] |
| 0x524e31 | livros: magias 1..29 menos 9,14,15,24,28,29; escola por faixa (1-4 Fire, 5-8 Water, 10-13 Air, 16-19 Earth, 20-27 Astral); preço = bookCost (`spells[s].values[0x15]`) em [min,max]; depois pergaminhos: por magia `random1(2)==1` → Scroll (classe s+5) senão SuperScroll (s+34) (0x522ee0(14, classe)); preço = Price da tabela de itens mágicos; fica se em [min,max] |
| 0x525f67 | `Gen(count, qty, min, max, out)`: livros (tipo 5) todos; 6 poções fixas com `1+rand(49)+50` = 51..100; depois `count` sorteios (≤ 1000) `idx = rand(n-1)` uniforme, pula tipo 5 (até 1000 tentativas); mágica: 0x20000000 e 0x10000000 → encanta se rand(100) > 50, só 0x20000000 → sempre (0x526b5d); descarta se preço final ∉ [min,max] (até 10×count descartes); empilhável: `1+rand(qty)`, senão 1; junta repetidos (0x5259af); ordena (0x525844/0x52571c) |
| 0x51fa25 | `rand(n)` = `(rand()*(n+1))>>15` → 0..n inclusivo; `random1(n)` (0x51fa4e) = 1 + rand(n-1) |
| 0x52571c | ordem no servidor: bit 0 de sutableFor (desc), classe (+0x0c), preço |
| 0x4b6790 | **ordem da grade** (cliente, qsort em 0x4b6a3c ← 0x4b8443): flags & 2 (desc; não identificado), slot `(id>>8)&15`, grupo da arma (classes 1-6, 18-19, 15-17, 7-12, 20-22, resto), preço (0x4b6680) |
| 0x521d4c | venda ao lojista: tipo 5/4/3 → 0x4000000, tipo 2 (arma) → 0x400000, tipo 1 (armadura/escudo) → 0x1000000; procura a prateleira com a categoria (não mágica primeiro) |
| 0x525b41 / 0x525606 | variante MORTA (sem chamadores) com pesos gaussianos `exp(-x²)`, x ∈ [-1,6; 1,6] — os "pesos 1,6^k" das notas antigas; não usada |

Item do servidor: +0x0c classe, +0x1c preço, +0x40 id, +0x42 quantidade, +0x44 tipo (1 armadura/escudo, 2 arma, 3 poção, 4 pergaminho,
5 livro), +0x45 shape, +0x46 material, +0x48 MagCap. `CShop` = `[0x68ff30+0x6c]`; prateleira i = CPtrArray em +0x14 + i×0x1c.

## Pseudocódigo
```
para cada prateleira i (cfg = DLL shops[cidade][i] = {min,max,count,qty,mask}):
  cands = []
  se mask & 0x400000: cands += armas(sutableFor&1)  × shapes × materiais da máscara, preço∈[min,max] (mágica: ignora faixa, MagCap ≥ min^0.4)
  se mask & 0x8000000 e mask & 0x20000000: cands += cajados (sem sutableFor&1), idem
  se mask & 0x1000000: cands += armaduras (todas as classes, exclusões), preço∈[min,max]
  se mask & 0x800000:  cands += escudos, preço∈[min,max]
  se mask & 0x4000000: livros(bookCost∈faixa) + 1 pergaminho/magia (variante 50%, Price∈faixa) + 6 poções
  estoque = livros (1 un.) + poções (51..100)
  repete count vezes: c = cands[rand(n-1)] (não livro)
     mágica? encanta (sempre / 49% com 0x10000000); preço ∉ [min,max] → descarta e repete (≤ 10×count)
     qtd = empilhável ? 1 + rand(qty) : 1;  junta com igual
grade = ordena por (slot, grupo da arma, preço)
```

## Tabela por cidade (configuração do DLL; o herói não muda nada)
| cidade / estágio | prat. 0 | prat. 1 | prat. 2 | prat. 3 |
|---|---|---|---|---|
| Plagat (New Game, máx. 1500) | `0x1381cc03` armaduras + escudos Iron/Bronze/Leather/HL/None C/U, 100×, qtd 2 → topo = escudos | `0x10418103` armas de guerreiro Iron/Bronze/Wood C/U, 100× | `0x28018100` cajados de mago Wood C/U, mágicos, 20× (preço com encantamento ≤ 1500) | `0x04000000` 5 livros de 1000 (Fire Arrow, Ice Missile, Lightning, Diamond Dust, Drain Life) + pergaminhos ≤ 1500 + 6 poções |
| Kaarg (New Game: máx. 5000; 30 → 10 000 … 110 → 10 M; mín. 12 000/40 000 em 90/100) | `0x1383c305` (muda em 30/40/60/80/90) armaduras + escudos → topo = escudos | `0x2bc3c304` mágica: armas + armaduras + escudos + cajados | `0x04000000` livros/pergaminhos/poções | `0x10438305` armas de guerreiro |
| Acampamento (após vencer a 50; mín. 499) | `0x13c7d318` armas + armaduras + escudos (Silver/Gold/Wood/MW/Dragon/None, C..VR) | `0x2bc7d318` mágica (todas) | `0x04000000` livros/pergaminhos/poções | `0x2bc042f0` mágica Gold/Mithril/Adam./Meteoric/MW/None, sem shape até a conversa 675/78 ligar Elven (0x80000) |

Conferência na memória (estado → itens distintos por prateleira, todos dentro dos nossos candidatos): plagat_start 59/36/20/23,
plagat_mage 56/40/20/19, kaarg_mage 47/20/23/31, druids_60 0/0/0/0 (configuração zerada do save derivado).
Unidades: 100 sorteios com qtd 2 → ~200 unidades (1..3 cada); cajados mágicos 1 cada, não juntam (encantamentos diferentes).

## Reposição
O original sorteia de novo ao receber a mensagem 0x3f (chegada à cidade depois de missão/mapa e início/carga de jogo); o estoque
NÃO vai no save (o save só tem a configuração). No nosso jogo a semente é estável por save + cidade + estágio + nº de missões
concluídas: reabrir na mesma visita mostra o mesmo estoque, e ele é reposto depois de cada missão vencida (determinístico).

## Lacunas
- Encantamento das prateleiras mágicas (0x526b5d) não decifrado: nossos itens mágicos entram com o preço/nome base e se juntam.
- Bit `flags & 2` do item do cliente (1ª chave da ordem da grade) não identificado (não aparece nos itens comuns de Plagat).
- Preço exibido dos pergaminhos: o filtro usa o Price da tabela de itens mágicos (100/1000…), o items.json tem outro preço (41/263…);
  o preço que a grade do original mostra para pergaminhos não foi lido.
- O momento exato do envio da 0x3f (0x487ef0 está numa função de transição de tela; 0x48dc63 na de início/carga) foi lido só
  estaticamente.
