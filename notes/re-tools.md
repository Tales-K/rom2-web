# Ferramentas de engenharia reversa (Ghidra + Unicorn) — frente RE-TOOLS, 2026-10-20

Regra do projeto (também em `docs/PLAN.md`): **ler primeiro o C decompilado, validar rotinas puras com o Unicorn, assembly só
quando o decompilado confundir.** Tudo é estático/offline: a instalação do jogo (`C:\GOG Games\Rage of Mages II`) não é tocada;
trabalhamos em cópias somente leitura em `C:\Users\TALES K\Games\re_inputs\` (`allods2.exe` SHA-256 0eaa9673…c7, `Scenario.dll`,
`ROM2 Map Editor.exe`). Origem, versões e SHA-256 dos downloads: `docs/DOWNLOADS.md`.

## Onde está cada coisa
| O quê | Onde |
|---|---|
| JDK 21 portátil (Temurin 21.0.12.1) | `C:\Users\TALES K\Tools\jdk21\jdk-21.0.12.1+1\` |
| Ghidra 12.1.4 | `C:\Users\TALES K\Tools\ghidra\ghidra_12.1.4_PUBLIC\` |
| Projeto Ghidra `allods2` (3 programas: `allods2.exe`, `Scenario.dll`, `ROM2 Map Editor.exe`) | `C:\Users\TALES K\Games\ghidra_proj\allods2.gpr` |
| **C decompilado** (fora do repo e do OneDrive; deriva do jogo original, não copiar para cá) | `C:\Users\TALES K\Games\allods2-decomp\` |
| Scripts Ghidra (versionados) | `tools/re/ghidra/` (`A2PreAnalysis.java`, `A2ApplyKnownNames.java`, `A2ExportDecomp.java`, `run_ghidra.cmd`) |
| Nomes conhecidos (VA, nome, frase, nota de origem) | `tools/re/known_functions.json` (342 funções, tiradas de `notes/*.md`) |
| Unicorn | `tools/re/unicorn_call.py` (+ `test_unicorn.py`, `ts_rng_check.ts`); pacote `unicorn` 2.1.4 no `.venv` |

## Pasta do decompilado (`allods2-decomp\`)
- `game\g_<base64K>.c`: funções com entrada em 0x401000–0x57d000 (código do jogo), um arquivo por faixa de 64 KB (`g_540000.c` =
  0x540000–0x54ffff). `rest\r_*.c`: o resto (CRT/MFC/bibliotecas, 0x57d000 em diante). `scenario_dll\` e `map_editor\`: o mesmo
  para `Scenario.dll` e `ROM2 Map Editor.exe` (sem separação jogo/resto: tudo em `game\`).
- `index.tsv`: `addr, name, file, line, size_bytes, status, desc` (8778 funções; `line` = linha do cabeçalho no arquivo `.c`).
- `callgraph.tsv`: `addr, name, n_callers, callers, n_callees, callees` (listas `0xADDR:nome`; só chamadas diretas — chamadas
  por vtable/ponteiro de função não aparecem; veja Limitações).
- `strings.tsv`: `addr, len, texto, referenced_by` (até 12 funções que referenciam a string). 3121 strings.
- Cada função começa com `/* ---- 0xADDR nome size=N : frase conhecida ---- */`.

## Como pesquisar (Grep / ctx_search)
```
# achar a função e abrir o trecho
Grep "^0x57a769" C:\Users\TALES K\Games\allods2-decomp\index.tsv        -> arquivo e linha
Read  C:\Users\TALES K\Games\allods2-decomp\game\g_570000.c  offset=<linha> limit=80
# quem chama / quem é chamado
Grep "^0x56acc8" ...\callgraph.tsv
# onde uma string é usada (ex.: o texto "Cheating detected!")
Grep -i "cheating" ...\strings.tsv
# achar quem usa um offset de estrutura ou constante no C
Grep "0x1c4" ...\game\g_56*.c
```
Para saídas grandes use `ctx_search`/`ctx_execute` sobre os `.tsv` (são tabelas simples). Os nomes `FUN_00xxxxxx` são funções sem nome:
renomeie em `tools/re/known_functions.json` o que for descoberto (VA, nome, frase) e reaplique (abaixo) para que o próximo
decompilado já saia nomeado. Um VA que cai no MEIO de uma função (rótulo de `case` etc.) ganha só um rótulo + comentário; o
relatório `apply_report.tsv` marca `MID(...)`.

Convenções do decompilado: `this` = `ECX` (thiscall); `param_N` com `+ 0x1c4` etc. são campos de estrutura (tipos não
reconstruídos: leia o offset, não o tipo); `FUN_0058a930` = `_getptd` (CRT multi-thread); `unaff_FS_OFFSET` = SEH do MSVC (ruído
de prólogo/epílogo). Divisões e módulos aparecem como `>> n` com ajuste de sinal; `_ftol` aparece como `ROUND`.

## Abrir o projeto no Ghidra (GUI)
`C:\Users\TALES K\Tools\ghidra\ghidra_12.1.4_PUBLIC\ghidraRun.bat` com `JAVA_HOME` apontando para o JDK extraído, só no processo
(não mexer no PATH do sistema). Em um prompt/PowerShell:
```
set "JAVA_HOME=C:\Users\TALESK~1\Tools\jdk21\jdk-21.0.12.1+1" & set "PATH=%JAVA_HOME%\bin;%PATH%"
"C:\Users\TALESK~1\Tools\ghidra\ghidra_12.1.4_PUBLIC\ghidraRun.bat"
```
File > Open Project > `C:\Users\TALES K\Games\ghidra_proj\allods2`. **Cuidado com o espaço em "TALES K"**: o `analyzeHeadless.bat`
quebra com caminhos com espaço; use sempre o nome curto 8.3 `C:\Users\TALESK~1\...` (o `run_ghidra.cmd` já faz isso).

## Reexecutar análise / exportação (headless)
`C:\Users\TALES K\Games\run_ghidra.cmd` (cópia em `tools/re/ghidra/run_ghidra.cmd`) define JAVA_HOME e chama o `analyzeHeadless.bat`.
```
# 1) importar + análise completa (≈3 min; já feito para os 3 programas)
run_ghidra.cmd C:\Users\TALESK~1\Games\ghidra_proj allods2 -import C:\Users\TALESK~1\Games\re_inputs\allods2.exe ^
  -processor x86:LE:32:default -cspec windows -scriptPath <repo>\tools\re\ghidra -preScript A2PreAnalysis.java
# 2) aplicar nomes e exportar o C (≈2 min)
run_ghidra.cmd C:\Users\TALESK~1\Games\ghidra_proj allods2 -process allods2.exe -noanalysis -scriptPath <repo>\tools\re\ghidra ^
  -postScript A2ApplyKnownNames.java <repo>\tools\re\known_functions.json C:\Users\TALESK~1\Games\apply_report.tsv ^
  -postScript A2ExportDecomp.java C:\Users\TALESK~1\Games\allods2-decomp
```
Resultado da análise do `allods2.exe`: 162 s (Decompiler Parameter ID 44 s, Decompiler Switch Analysis 42 s, WindowsResourceReference
39 s, Stack 13 s); Function ID ativo, mas **não achou assinaturas** (as bibliotecas FID do Ghidra são VS2012+; o jogo é de ~2000, MSVC 6),
e **não há RTTI** a recuperar (os analisadores "Windows x86 PE RTTI/Exception Handling" não existem com esses nomes nesta versão; o
Ghidra imprime "could not be found" no pré-script e segue sem eles). `Scenario.dll`: 14 s; `ROM2 Map Editor.exe`: 26 s.

## Unicorn (`tools/re/unicorn_call.py`)
```
.venv/Scripts/python.exe tools/re/unicorn_call.py demo      # exemplos
.venv/Scripts/python.exe tools/re/test_unicorn.py            # testes (compara com a porta TS)
```
```python
import sys; sys.path.insert(0, "tools/re")
from unicorn_call import A2Emu, make_rand_emu
emu = A2Emu()                                         # PE mapeado em 0x400000.., importações = stubs, FS = TEB mínima
r = emu.call(0x551463, args=[10, 20, 13, 3])          # Grid_ChebyshevDist (cdecl): r.eax & 0xff == 17
obj = emu.alloc(0x400); emu.write(obj + 0x88, b"\x40\x00")        # prepara memória de uma estrutura
r = emu.call(0x516f6f, this=obj, args=[...], convention="thiscall")   # thiscall: ECX = this
emu.read(addr, n); emu.u32(addr); emu.set_u32(addr, v)            # lê/escreve memória
emu.hook(0x58a930, lambda e: ptd)                     # troca uma função interna (HLE) por Python
```
- Convenções: `cdecl`/`stdcall` (args na pilha), `thiscall` (`this` em ECX), `fastcall` (2 primeiros em ECX/EDX). Retorno em
  `CallResult.eax/edx/regs/insns`; `emu.unhandled` lista importações chamadas sem tratador (devolvem 0).
- **Exemplo validado**: `Rand_Inclusive` (0x51fa25, `rand(n) = (rand()·(n+1))>>15`) com a semente do CRT trocada (hook em
  `_getptd` 0x58a930; semente em `ptd+0x14`) dá a mesma sequência e a mesma semente final que `Rng.exe()` de `game/src/sim/rng.ts`
  (4 sementes × 200 sorteios) e que a fórmula em Python; `Grid_ChebyshevDist` bate com `max(|dx|,|dy|)` em 2916 casos.
- Rotinas que dependem de objetos de unidade/mundo (p.ex. dano 0x516f6f, `thiscall` com o objeto da unidade) exigem montar a
  estrutura em memória com os offsets lidos no decompilado; o mecanismo (`alloc`/`write`/`hook`) está pronto, mas não há ainda um
  teste dessas.

## Limitações
- Tipos de estrutura não existem: tudo é `*(int *)(p + 0x1c4)`; vtables/ponteiros de função (`(*DAT_0062729c)(...)`) não entram em
  `callgraph.tsv` (chame-os via a tabela em `.data`). Procure o offset da vtable com Grep no C.
- 2 funções não decompilam (`FUN_005845c9`, `FUN_005845d2`, na zona do CRT); `FUN_` são 93% do total (só 479 nomes na faixa do
  jogo: 285 dos nossos + os que o Ghidra deu sozinho, p.ex. wrappers de importação).
- Inferências do Ghidra erram às vezes: `undefined4`/`byte` em parâmetros que são `short`, `CONCAT31(...)` de registradores
  reutilizados, ordem de avaliação confusa em laços; quando algo não bater com as notas, confira o assembly (`capstone`).
- Código de 2000: sem PDB, sem RTTI, MSVC 6; `Decompiler Parameter ID` ajuda mas pode inventar parâmetros (`extraout_ECX`).
- Unicorn: sem DirectX/GDI/rede; importações viram stubs; sem threads/SEH real (a cadeia SEH fica em `fs:[0]` = -1); FPU sem
  como preencher `ST(0)` antes da chamada; velocidade de ~centenas de milhares de instruções por segundo (hook de contagem em Python).
- Validação feita com 3 funções contra as notas: `0x57a769` (Mind < 60 ou `rand(100) > 29` → sorteia entre magias do livro com
  `+0xa == 0` (ofensiva) e mana suficiente; senão chama o ataque `0x56acc8`), `0x54e58c` (volta pelos 8 vizinhos, limite de 1000
  ondas, distância 0xffff = sem rótulo, passo ortogonal custa dist+2 ou dist+peso de `0x55f9f0` conforme o modo) e `0x5776fd` (unidade na célula exata `y<<8+x` → `0x55a96c`
  TeleportTo; resultado 1/0 em `this + idx*4 + 0xc784`). Os três batem com `notes/ai-original.md`, `notes/differential-fuzz.md`
  e `notes/script-teleportation.md`.
