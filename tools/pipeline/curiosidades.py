#!/usr/bin/env python
"""Gera a pagina `docs/curiosidades.html` (curiosidades do Rage of Mages II / Allods 2 com arte e som) e `docs/curiosidades_assets/`.

Mostra o que tem imagem e toca o que tem som: recursos cortados, sem uso ou fora dos mapas (ver notes/dead-code.md e docs/CURIOSIDADES.md).
A pagina e autocontida (HTML + CSS inline, sem rede, sem bibliotecas); so os arquivos de midia ficam em docs/curiosidades_assets/.
Como ela usa arte e som do jogo original (copyright Nival/Monolith), `docs/curiosidades_assets/` e `docs/curiosidades.html` estao no
.gitignore e NAO podem ser redistribuidos: regere localmente com uma instalacao propria.

Entrada (somente leitura): a pasta extraida do jogo (padrao C:\\Users\\TALES K\\Games\\allods2-extracted, ver tools/ya1.py) e os JSONs
ja exportados em game/public/data (items, units, unit-templates, structures, campaign, texts/*.json). Se faltar um JSON o cartao
correspondente perde so os detalhes dele. Nada e executado do jogo (nem namemake.exe: so se lista nome e tamanho).

Uso: .venv\\Scripts\\python.exe tools/pipeline/curiosidades.py [--extracted <pasta>] [--no-ogg]
  --no-ogg    copia os WAV como estao em vez de converter para OGG (usa o ffmpeg do pacote imageio-ffmpeg, o mesmo de media.py)
  --external  em vez de embutir tudo no HTML (data URIs, arquivo unico que funciona em qualquer visualizador, o padrao),
              grava a pasta docs/curiosidades_assets/ e a pagina a referencia por caminhos relativos
"""
import argparse
import base64
import html
import json
import os
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import reg  # noqa: E402
import sprites  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

DEFAULT_EXTRACTED = Path(r"C:\Users\TALES K\Games\allods2-extracted")
DATA = ROOT / "game" / "public" / "data"
OUT = ROOT / "docs" / "curiosidades_assets"
PAGE = ROOT / "docs" / "curiosidades.html"
BIG = 20000  # pixels: acima disso grava WebP sem perda (fundos pintados), abaixo PNG


# ------------------------------------------------------------------ utilitarios
def jload(rel):
    p = DATA / rel
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        print("  [aviso] sem", p)
        return {}


def save_img(img, rel):
    """Grava `img` em OUT/rel (extensao conforme o tamanho) e devolve o caminho relativo a docs/ usado no HTML."""
    p = OUT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    if img.width * img.height >= BIG:
        p = p.with_suffix(".webp")
        img.save(p, "WEBP", lossless=True, method=4)
    else:
        p = p.with_suffix(".png")
        img.save(p, optimize=True)
    return "curiosidades_assets/" + p.relative_to(OUT).as_posix()


def scaled(img, scale):
    return img if scale == 1 else img.resize((img.width * scale, img.height * scale), Image.NEAREST)


def sprite_tiles(path, idx=None):
    """Quadros RGBA de um .256/.16a (decodificador comum tools/sprites.py; .16a: indice bits 1..8 + opacidade bits 9..12)."""
    pal, frames, wide = sprites.read_sprite(str(path))
    out = []
    for n, (w, h, rows) in enumerate(frames):
        if idx is not None and n not in idx:
            continue
        im = Image.new("RGBA", (w, h))
        im.putdata(sprites.to_rgba(rows, pal, wide, "idx_alpha", True))
        out.append(im)
    return out, len(frames)


def strip(tiles, scale=1, gap=4):
    """Junta quadros de tamanhos diferentes numa faixa: cada um centrado na horizontal e alinhado embaixo (como em tools/export_units.py)."""
    cw, ch = max(t.width for t in tiles), max(t.height for t in tiles)
    sheet = Image.new("RGBA", (len(tiles) * cw + gap * (len(tiles) - 1), ch))
    for i, t in enumerate(tiles):
        sheet.alpha_composite(t, (i * (cw + gap) + (cw - t.width) // 2, ch - t.height))
    return scaled(sheet, scale)


def even(n, k):
    """k indices distribuidos de 0 a n-1."""
    if n <= k:
        return list(range(n))
    return [round(i * (n - 1) / (k - 1)) for i in range(k)]


def esc(s):
    """Escapa HTML e converte `codigo` em <code>."""
    return re.sub(r"`([^`]+)`", r"<code>\1</code>", html.escape(str(s), quote=False))


# ------------------------------------------------------------------ modelo de cartao
class Card:
    def __init__(self, cid, title, tags, res, text, links=()):
        self.cid, self.title, self.tags, self.res = cid, title, tags, res
        self.text = [text] if isinstance(text, str) else list(text)
        self.links = list(links)
        self.images = []  # (src, rotulo, classe)
        self.audios = []  # (src, rotulo)
        self.videos = []  # (src, rotulo)
        self.extra = []   # html ja escapado (tabelas pequenas etc.)

    def img(self, src, label="", cls=""):
        self.images.append((src, label, cls))
        return self

    def aud(self, src, label):
        self.audios.append((src, label))
        return self

    def kind(self):
        a, s = bool(self.images), bool(self.audios or self.videos)
        return "ambos" if a and s else "imagem" if a else "som" if s else "texto"


SECTIONS = []  # (id, titulo, intro, [cards])


def section(sid, title, intro):
    SECTIONS.append((sid, title, intro, []))
    return SECTIONS[-1][3]


# ------------------------------------------------------------------ ffmpeg / audio
def ffmpeg_exe():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:  # noqa: BLE001
        return None


class Audio:
    def __init__(self, ext, want_ogg):
        self.ext, self.ff = ext, (ffmpeg_exe() if want_ogg else None)
        self.n_ogg = self.n_wav = 0

    def add(self, rel, out_rel):
        """Converte (ou copia) extracted/<rel> para OUT/audio/<out_rel>. Devolve (src relativo a docs/, duracao em s ou None, tamanho)."""
        src = self.ext / rel
        if not src.exists():
            return None, None, None
        dur = None
        try:
            with wave.open(str(src)) as w:
                dur = w.getnframes() / float(w.getframerate())
        except Exception:  # noqa: BLE001
            pass
        dst = OUT / "audio" / out_rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if self.ff:
            ogg = dst.with_suffix(".ogg")
            r = subprocess.run([self.ff, "-y", "-loglevel", "error", "-i", str(src), "-ac", "1", "-c:a", "libvorbis", "-q:a", "4", str(ogg)],
                               capture_output=True)
            if r.returncode == 0 and ogg.exists():
                self.n_ogg += 1
                return "curiosidades_assets/audio/" + ogg.relative_to(OUT / "audio").as_posix(), dur, src.stat().st_size
        wav = dst.with_suffix(".wav")
        shutil.copyfile(src, wav)
        self.n_wav += 1
        return "curiosidades_assets/audio/" + wav.relative_to(OUT / "audio").as_posix(), dur, src.stat().st_size


# ------------------------------------------------------------------ icones de itens (replica de game/src/town/items.ts resolveIcon)
def make_icon_resolver(ext):
    names = sorted(p.stem for p in (ext / "graphics" / "inventory").glob("*.16a"))
    have = set(names)

    def resolve(item):
        iid = int(item["id"])
        lo, sl, mat = iid & 0xFF, (iid >> 8) & 0xF, (iid >> 12) & 0xF
        p = lambda a, b, c: "%02d%02d%03d" % (a, b, c)  # noqa: E731
        for cand in (p(mat, sl, lo), p(mat, sl, lo + 100), p(0, sl, lo), p(0, sl, lo + 100), p(mat, sl, lo + 200)):
            if cand in have:
                return cand, cand == p(mat, sl, lo)
        best, score_best, slot = "0014001", 1e9, "%02d" % sl
        for ic in names:
            if ic[2:4] != slot:
                continue
            score = abs((int(ic[4:]) % 100) - (lo % 100)) + (0 if ic[:2] == "%02d" % mat else 3)
            if score < score_best:
                best, score_best = ic, score
        return best, False
    return resolve


# ------------------------------------------------------------------ construcao do conteudo
def build(ext, want_ogg):
    items = jload("items.json")
    tpl = jload("unit-templates.json")
    camp = jload("campaign.json")
    town_txt = (jload("texts/town.json") or {}).get("sections", {})
    audio = Audio(ext, want_ogg)
    resolve_icon = make_icon_resolver(ext)
    gfx = ext / "graphics"
    inter = gfx / "interface"

    def bmp(rel, scale=1):
        return scaled(Image.open(ext / rel).convert("RGB"), scale)

    icon_cache = {}

    def icon_src(name):
        if name not in icon_cache:
            tile = sprite_tiles(gfx / "inventory" / (name + ".16a"), {0})[0][0]
            icon_cache[name] = save_img(scaled(tile, 2), "icons/%s" % name)
        return icon_cache[name]

    def item_card_icons(card, ids):
        for iid in ids:
            it = items.get(str(iid))
            if not it:
                continue
            name, exact = resolve_icon(it)
            card.img(icon_src(name), "%s (%d)%s" % (it["name"], int(it["id"]), "" if exact else " ~"), "px icon")

    # ---------------- 1. Escola de Magia e arte de interface sem uso
    cs = section("arte", "Arte e interface sem uso",
                 "Imagens que o executável não carrega (ou carrega só para uma tela que ficou vazia). Fundo xadrez = transparência; sprites pequenos ampliados 2x ou mais.")

    c = Card("escola-realce", "Escola de Magia: realce `trener_l.bmp`", ["exe", "orig"], "graphics/interface/town/trener_l.bmp (140x116)",
             ["Realce que acende ao passar o mouse na Escola de Magia e Artes Marciais de Plagat. O bitmap, o texto \"Train\" (`main.json`, linha 231), a etiqueta \"School of Magic and Martial Arts\" e o som `Point.wav` são usados pelo código vivo; o que falta é o clique, que cai num handler vazio (`0x4cace7`, bit 4 da região 192)."],
             [("../notes/dead-code.md", "notes/dead-code.md, conclusão 1"), ("CURIOSIDADES.md", "CURIOSIDADES.md")])
    c.img(save_img(bmp("graphics/interface/town/trener_l.bmp", 2), "art/trener_l"), "trener_l.bmp (2x)", "px")
    for nm in ("shop_l", "tavern_l"):
        c.img(save_img(bmp("graphics/interface/town/%s.bmp" % nm, 2), "art/%s" % nm), "%s.bmp: realces vizinhos, esses sim com ação (2x)" % nm, "px")
    cs.append(c)

    mask = np.array(Image.open(inter / "town" / "townmask.bmp"))
    main = Image.open(inter / "town" / "townmain.bmp").convert("RGBA")
    reg192 = mask == 192
    tint = np.zeros((*mask.shape, 4), np.uint8)
    tint[reg192] = (255, 40, 200, 150)
    over = Image.alpha_composite(main, Image.fromarray(tint, "RGBA")).convert("RGB")
    c = Card("escola-regiao", "Escola de Magia: região 192 da máscara de Plagat", ["exe", "orig"],
             "graphics/interface/town/townmask.bmp, valor 192 (%d px)" % int(reg192.sum()),
             ["A região 192 da máscara de clique (em rosa) é a Escola de Magia em Plagat; em Kaarg o mesmo código 192 é a moça (`kaargwoman`). As três cidades têm a região, mas nenhuma tem tela de treino: não há dados de preços, magias ou habilidades. Hipótese: recurso parado na etapa de casca [hip]."],
             [("../notes/dead-code.md", "notes/dead-code.md")])
    c.img(save_img(over, "art/plagat_regiao192"), "Plagat com a região 192 em rosa")
    c.tags.append("hip")
    cs.append(c)

    c = Card("inn-botoes", "Taverna: botões `lbutton*` / `rbutton*`", ["exe"], "graphics/interface/inn/lbuttonon.bmp, lbuttonoff.bmp, rbuttonon.bmp, rbuttonoff.bmp (32x28)",
             "Setas esquerda e direita (ligada e desligada) da taverna sem referência no executável; a taverna usa os conjuntos `ldover`/`luover`/`ruover`/`rdover` e `button1..3`.")
    for nm in ("lbuttonoff", "lbuttonon", "rbuttonoff", "rbuttonon"):
        c.img(save_img(bmp("graphics/interface/inn/%s.bmp" % nm, 3), "art/inn_" + nm), nm, "px")
    cs.append(c)

    c = Card("tav09", "Taverna: faixa `tav_09.bmp`", ["exe"], "graphics/interface/inn/tav_09.bmp (16x242)",
             "Faixa vertical de 16x242 px sem referência. Parece um pedaço de moldura da taverna de uma versão anterior da tela [hip].")
    c.img(save_img(bmp("graphics/interface/inn/tav_09.bmp", 2), "art/tav_09"), "tav_09.bmp (2x)", "px")
    c.tags.append("hip")
    cs.append(c)

    c = Card("rollstatsl", "Criação de personagem: `rollstatsl.bmp`", ["exe"], "graphics/interface/chrgen/rollstatsl.bmp (160x238)",
             "Painel de \"rolagem de atributos\" (rollstats) sem referência: a criação final usa pontos distribuídos em vez de rolar dados. Sobra de uma versão que sorteava os atributos [hip].")
    c.tags.append("hip")
    c.img(save_img(bmp("graphics/interface/chrgen/rollstatsl.bmp", 2), "art/rollstatsl"), "rollstatsl.bmp (2x)", "px")
    cs.append(c)

    c = Card("cursor-ru", "Cursor `ru.256`", ["exe"], "graphics/cursors/ru.256 (1 quadro 32x32)",
             "Cursor de rolagem \"direita-cima\" (ru) sem referência. É o que falta no conjunto de setas de rolagem do mapa [hip].")
    c.tags.append("hip")
    t = sprite_tiles(gfx / "cursors" / "ru.256")[0]
    c.img(save_img(strip(t, 6), "art/cursor_ru"), "ru.256 (6x)", "px")
    cs.append(c)

    c = Card("logos", "Logotipos `monolith.bmp` e `buka.bmp`", ["exe"], "main.res: graphics/logo/monolith.bmp (360x100), buka.bmp (320x100)",
             "Logotipos da Monolith e da Buka (a distribuidora russa) dentro do `main.res`, sem nenhuma referência no executável nem na DLL. O jogo mostra os logos Nival e da editora em vídeo (`logos/nival.smk`, `logos/publisher.smk`).")
    for nm in ("monolith", "buka"):
        c.img(save_img(bmp("main/graphics/logo/%s.bmp" % nm), "art/logo_" + nm), nm + ".bmp")
    cs.append(c)

    # frames-fonte da animacao do lagarto dos druidas
    lz = sorted((inter / "town_druid" / "lizard").glob("a1*.bmp"))
    lz = [p for p in lz if not p.name.startswith("a_")]
    pick = [lz[i] for i in even(len(lz), 8)]
    c = Card("lizard", "Acampamento druida: quadros-fonte do lagarto", ["exe"], "graphics/interface/town_druid/lizard/a1*.bmp (%d quadros 100x120)" % len(lz),
             ["Os %d quadros-fonte `a1NNNN.bmp` da animação do lagarto (e outros nas pastas `man`/`woman`) estão no `graphics.res` mas o executável usa os `sprites.16a` já montados. Amostra de 8 quadros em tira." % len(lz),
              "A nota `dead-code.md` conta 83; na pasta extraída há %d com esse padrão (a diferença pode ser contagem sem os 2 de teste)." % len(lz) if len(lz) != 83 else ""],
             [("../notes/dead-code.md", "notes/dead-code.md, .res sem referência")])
    c.img(save_img(strip([Image.open(p).convert("RGBA") for p in pick], 1, 4), "art/lizard_amostra"), "8 de %d quadros: %s ... %s" % (len(lz), pick[0].name, pick[-1].name))
    cs.append(c)

    # heroes_l
    c = Card("heroes-l", "Heróis em `heroes_l`", ["exe", "orig"], "graphics/units/heroes_l/*/sprites.256",
             "Versão alternativa (\"l\") dos sprites dos heróis, ao lado de `heroes`. Fica na lista de pastas sem dono mas o executável a monta, então não é órfã; amostra de 8 quadros (as 8 direções) de quatro classes.")
    for nm in ("swordsman", "archer", "pikeman", "unarmed"):
        p = gfx / "units" / "heroes_l" / nm / "sprites.256"
        if p.exists():
            tiles, n = sprite_tiles(p, set(range(8)))
            c.img(save_img(strip(tiles, 2), "art/heroes_l_" + nm), "heroes_l/%s (%d quadros, 8 mostrados, 2x)" % (nm, n), "px")
    cs.append(c)

    # arquivos que nao sao imagem nem som
    def size_of(rel):
        p = ext / rel
        return p.stat().st_size if p.exists() else None
    nm_size = size_of("main/text/namemake.exe")
    c = Card("namemake", "`namemake.exe` dentro do `main.res`", ["exe"], "main.res: text/namemake.exe (%s bytes)" % nm_size,
             ["Um executável Windows dentro do pacote de dados, sem referência no jogo: provavelmente o gerador de nomes de personagens/NPCs usado na produção (o arquivo vizinho `npcnames.txt` guarda os nomes). Só listado; por segurança não foi aberto nem executado.",
              "Vizinhos sem referência: `itemserv.txt` (%s bytes) e `sites.txt` (%s bytes)." % (size_of("main/text/itemserv.txt"), size_of("main/text/sites.txt"))])
    c.tags.append("hip")
    cs.append(c)

    # ---------------- 2. Magias, projeteis
    ms = section("magias", "Magias e projéteis sem uso",
                 "Sprites de projéteis que não aparecem em `projectiles.reg` e a história do nome \"Diamond Dust\".")
    c = Card("diamond", "Diamond Dust", ["exe", "hip"], "data.bin (Scroll/SuperScroll, castSpell=Diamond_Dust); graphics/projectiles/diamonddust/sprites.16a (5 quadros 32x32)",
             ["Conferido nos dados: \"Diamond Dust\" é o nome interno da magia 16, exibida como **Stone Missile** (Terra, nível 3). Os pergaminhos `Scroll Diamond Dust` (3605) e `SuperScroll Diamond Dust` (3634) são os pergaminhos da Stone Missile, ou seja, a magia NÃO está cortada: está renomeada [hip]. Isso corrige a entrada antiga das notas, que a dava como magia à parte.",
              "O que sobra de verdade é a arte `projectiles/diamonddust` (5 quadros que encolhem, uma nuvem de poeira cintilante de gemas, fiel ao nome), sem registro em `projectiles.reg`: a Stone Missile usa `p_earth` (id 46). Não há ícone de magia próprio além do pergaminho. Só os pergaminhos (ícones abaixo) e essa poeira existem como arte."],
             [("../notes/dead-code.md", "notes/dead-code.md, data.bin"), ("../docs/GAPS.md", "docs/GAPS.md [MOTOR-A]")])
    item_card_icons(c, (3605, 3634))
    tiles, n = sprite_tiles(gfx / "projectiles" / "diamonddust" / "sprites.16a")
    c.img(save_img(strip(tiles, 3), "sprites/diamonddust"), "projétil diamonddust, %d quadros (3x)" % n, "px")
    ms.append(c)

    for folder, nm, extra in (("freeze", "freeze", "som `magic/freeze.wav`"), ("smallxpl", "smallxpl", None)):
        tiles, n = sprite_tiles(gfx / "projectiles" / folder / "sprites.16a")
        sel = even(n, 8)
        tiles = [tiles[i] for i in sel]
        c = Card("proj-" + folder, "Projétil `%s`" % folder, ["exe"], "graphics/projectiles/%s/sprites.16a (%d quadros %dx%d)" % (folder, n, tiles[0].width, tiles[0].height),
                 "Sprite de projétil/efeito sem entrada em `projectiles.reg`. Amostra de %d quadros." % len(sel) + (" Combina com o som órfão `magic/freeze.wav`, que toca abaixo." if folder == "freeze" else ""))
        c.img(save_img(strip(tiles, 1), "sprites/" + folder), "%s: %d quadros distribuídos" % (folder, len(sel)), "px")
        if folder == "freeze":
            src, dur, sz = audio.add("sfx/magic/freeze.wav", "magic/freeze")
            if src:
                c.aud(src, "magic/freeze.wav (%.1f s)" % dur if dur else "magic/freeze.wav")
        ms.append(c)

    # ---------------- 3. Unidades
    us = section("unidades", "Unidades sem sprite e sprites sem dono",
                 "Os templates vêm de `unit-templates.json`; os sprites, de `graphics/units`. Tipo = id em `units.reg`.")

    def hp_line(t):
        return "template `%s`, tipo %s, vida %s, ataque %s, dano %s–%s" % (t["template"], t["typeId"], t["health"], t["attack"], t["damage"]["min"], t["damage"]["max"])

    t17, t18, t20 = tpl.get("17", {}), tpl.get("18", {}), tpl.get("20", {})
    for cid, tid, t, folder, owner in (("cav-sword", 18, t18, "cavalrysword", "19 \"Hero of the Sword\""), ("cav-pike", 20, t20, "cavalrypike", "21 \"Hero of the Lance\"")):
        c = Card(cid, "Templates %d (%s) e sprite `%s`" % (tid, "cavaleiro de espada" if tid == 18 else "lanceiro", folder), ["exe", "hip"],
                 "unit-templates.json %d; graphics/units/humans/%s/sprites.256 (224 quadros)" % (tid, folder),
                 ["O template %d (%s) aponta para o tipo %d, que não existe em `units.reg`. O sprite `%s` tem dono, ao contrário do que a nota antiga dizia: é o do tipo %s (a variante com escudo). Por isso, o tipo sem escudo provavelmente usaria o mesmo corpo [hip]." % (tid, hp_line(t) if t else "sem dados", tid, folder, owner),
                  "Mostrados os 8 primeiros quadros (as 8 direções paradas), 2x."])
        tiles, n = sprite_tiles(gfx / "units" / "humans" / folder / "sprites.256", set(range(8)))
        c.img(save_img(strip(tiles, 2), "sprites/" + folder), "%s, 8 direções (2x)" % folder, "px")
        us.append(c)
    us.append(Card("tpl17", "Template 17 (cavaleiro desarmado)", ["exe"], "unit-templates.json 17",
                   ["Template `ManHorse_Unarmed` (tipo 17): %s. Nenhum sprite de cavaleiro desarmado existe em `graphics/units`, e o tipo 17 não está em `units.reg`." % (hp_line(t17) if t17 else "sem dados")]))
    t676 = tpl.get("676", {})
    us.append(Card("root78", "Template 78 \"Root\" / \"Plant\"", ["exe"], "unit-templates.json 676 (tipo 78)",
                   ["Planta/raiz: nome \"Plant\", template `Root` (id 676, tipo 78), tipo 78 ausente de `units.reg`: %s. Sem sprite em `graphics/units/monsters`." % (hp_line(t676) if t676 else "sem dados")]))

    un = jload("units.json")
    for cid, key, folder, title, expl in (
            ("cat2", "27", "humans/catapult2", "Tipo 27 \"Catapult 2\"", "Tem sprite (152 quadros) e entrada em `units.reg`, mas nenhum template o usa: as catapultas dos mapas são do tipo 26 (`Catapult`, template 999). Sobram também 11 sons `units/catapult/*` (ver Sons)."),
            ("unarmed2", "2", "humans/unarmed", "Tipo 2 \"Unarmed Fighter with Shield\"", "Tem sprite (compartilhado com o desarmado) e entrada em `units.reg`, mas nenhum template usa o tipo 2.")):
        c = Card(cid, title, ["exe"], "units.reg tipo %s; graphics/units/%s/sprites.256" % (key, folder), expl)
        tiles, n = sprite_tiles(gfx / "units" / folder / "sprites.256", set(range(8)))
        c.img(save_img(strip(tiles, 2), "sprites/" + folder.split("/")[-1] + "_tipo" + key), "8 direções (2x), de %d quadros" % n, "px")
        us.append(c)

    # ---------------- 4. Itens
    its = section("itens", "Itens fora de mapas, bolsas e lojas",
                  "Ícones de `graphics/inventory`, escolhidos como o catálogo do jogo faz (`game/src/town/items.ts`): id do item → AAXXCCC (material, tipo, variante). \"~\" = ícone aproximado (não existe o do próprio id).")
    c = Card("ring", "Anel `Ring` (0x0e60)", ["exe"], "items.json 3680 (Quest Ring, preço 0)",
             "Item de missão sem dono: um anel genérico (\"Quest Ring\") que nenhum mapa, bolsa, script ou loja contém.")
    item_card_icons(c, (3680,))
    its.append(c)
    c = Card("pocoes-1m", "Poções de atributo de 1.000.000 de ouro", ["exe"], "items.json 3648..3652",
             "Antipoison, Body, Reaction, Mind e Spirit custam 1.000.000 cada e nunca aparecem em mapas, scripts ou lojas.")
    item_card_icons(c, (3648, 3649, 3650, 3651, 3652))
    its.append(c)
    c = Card("pocoes-bonus", "Poções de Fighter Bonus e Mage Bonus", ["exe"], "items.json 3659, 3660 (5000 de ouro)",
             "Dois itens de bônus por classe, também fora de qualquer mapa, script ou loja.")
    item_card_icons(c, (3659, 3660))
    its.append(c)
    skel = sorted((it for it in items.values() if "Skeleton" in it["name"]), key=lambda x: (x["slot"], x["price"]))
    c = Card("skeleton", "Equipamento \"Skeleton\"", ["exe"], "items.json (%d itens com \"Skeleton\" no nome)" % len(skel),
             "Armas e armaduras \"Skeleton\" (variante \"Good\" ou \"Bad\" de materiais já usados) que as lojas nunca vendem e os mapas não contêm. Amostra dos %d primeiros." % min(len(skel), 12))
    item_card_icons(c, [s["id"] for s in skel[:12]])
    its.append(c)

    # ---------------- 5. Estruturas
    sts = section("estruturas", "Estruturas fora de todos os mapas",
                  "Sprites de `graphics/structures`, montados como em `tools/export_structures.py` (fase 0).")
    tree, _ = reg.parse((gfx / "structures" / "structures.reg").read_bytes())
    by_id = {o["ID"]: o for k, o in tree.items() if k.startswith("Structure") and "ID" in o}

    def structure_img(sid):
        o = by_id[sid]
        pal, frames, _ = sprites.read_sprite(str(gfx / "structures" / (o["File"].replace("\\", os.sep) + ".256")))
        tw, fh = o.get("TileWidth", 1), o.get("FullHeight", o.get("TileHeight", 1))
        im = Image.new("RGBA", (tw * 32, fh * 32))
        for i in range(min(len(frames), tw * fh)):
            fw, fhh, rows = frames[i]
            tile = Image.new("RGBA", (fw, fhh))
            tile.putdata(sprites.to_rgba(rows, pal, False, "idx_alpha", True))
            im.alpha_composite(tile, ((i % tw) * 32, (i // tw) * 32))
        return im

    def struct_card(cid, sid, title, text, others=()):
        c = Card(cid, title, ["exe"], "structures.reg ID %d (%s)" % (sid, by_id[sid]["File"].replace("\\", "/")), text)
        c.img(save_img(scaled(structure_img(sid), 2 if structure_img(sid).width <= 64 else 1), "sprites/estrutura_%d" % sid), "ID %d, %s" % (sid, by_id[sid]["DescText"]), "px")
        for o in others:
            c.img(save_img(structure_img(o), "sprites/estrutura_%d" % o), "ID %d, %s (para comparar, usada em mapas)" % (o, by_id[o]["DescText"]), "px")
        sts.append(c)

    struct_card("st37", 37, "Estrutura 37: ponte de madeira horizontal",
                "\"Horisontal Wooden Bridge\" (1x1 tile, plana, indestrutível) não é colocada em nenhum dos mapas; o tipo vertical (33) aparece. O nome tem o erro de digitação \"Horisontal\" no original.",
                (33,))
    struct_card("st50", 50, "Estrutura 50: Training School 2",
                "Segunda de três variantes de \"Training School\" (`building.json` lista \"Training School\" três vezes). Só a 49 e a 51 aparecem em mapas; a 50 não. Os três sprites têm 96x128 e 2 fases, o que reforça a ideia de que a Escola era para ser um prédio de mapa também [hip].",
                (49, 51))
    struct_card("st54", 54, "Estrutura 54: Skrakan Tower 1",
                "Primeira torre de Skrakan (3x3 tiles, 6 de altura), fora de todos os mapas; a torre 2 (ID 55) é a usada. O texto \"Skrakan's tower\" aparece duas vezes em `building.json`.",
                (55,))

    # ---------------- 6. Missoes e NPCs
    ns = section("missoes", "Missões inexistentes e seus personagens",
                 "A campanha vai da missão 10 à 110 (estágio 120 = fim). Os NPCs abaixo existem em `data.bin`/`Scenario.dll`, mas nenhuma taverna os oferece. Retratos: sprite de taverna do tipo da unidade (`inn/unitN`), ou seja, genérico, não necessariamente o rosto original [hip].")
    npc_cfg = [
        (520, "M130_Veglud", "Missão 130 (inexistente)"),
        (524, "M120_BrigandChief", "Missão 120 (inexistente)"),
        (521, "M151_Lord", "Missão 151 (inexistente)"),
        (518, "M91_ShopperDaughter", "nome de missão 91, que existe"),
        (519, "M61_VolcanoDweller", "nome de missão 61, que existe"),
        (522, "M71_PoorGuy", "nome de missão 71, que existe"),
        (523, "M40_Hima", "nome de missão 40, que existe"),
        (2011, "CH_HeraldFromSkrakan", "personagem de campanha"),
        (2012, "CH_HeraldFromLayrisha", "personagem de campanha"),
        (2013, "CH_FriendOfKnight", "personagem de campanha"),
        (2002, "CH_BrigandsBoss", "personagem de campanha"),
    ]
    for sid, name, what in npc_cfg:
        t = tpl.get(str(sid), {})
        c = Card("npc%d" % sid, "NPC %d: `%s`" % (sid, name), ["exe"], "unit-templates.json %d (tipo %s); inn/unit%s" % (sid, t.get("typeId", "?"), t.get("typeId", "?")),
                 ["Vestígio: %s. Unidade \"%s\", nível %s, vida %s. Nenhuma oferta de taverna da `Scenario.dll` traz o número %d." % (what, (t.get("name") or "?"), t.get("level", "?"), t.get("health", "?"), sid)])
        tid = t.get("typeId")
        pp = gfx / "interface" / "inn" / ("unit%s" % tid) / "sprites.16a"
        if tid is not None and pp.exists():
            tiles, n = sprite_tiles(pp, {0})
            c.img(save_img(scaled(tiles[0], 2), "sprites/retrato_tipo%s" % tid), "retrato genérico do tipo %s (inn/unit%s, 2x)" % (tid, tid), "px")
        if sid == 520:
            talks = town_txt.get("npc520talk7") or []
            c.text.append("Fala `npc520talk7` (existe em `town.json`, tipo conversa, mas nenhum código da DLL a põe na taverna):")
            c.extra.append("<blockquote>" + "<br>".join(esc(x.get("text", "")) for x in talks) + "</blockquote>" if talks else "")
        ns.append(c)

    def last_stage():
        stages = camp.get("stages")
        return stages if isinstance(stages, dict) else {}

    for mid, npc, who in ((120, "524 `M120_BrigandChief` (Axeman, vida 573)", "O chefe dos bandidos"),
                          (130, "520 `M130_Veglud` (Mage, vida 170)", "Veglud, que seria o enviado do Grande Mago"),
                          (151, "521 `M151_Lord` (Peasant, vida 384)", "Um Lord")):
        ns.append(Card("missao%d" % mid, "Missão %d (nunca saiu)" % mid, ["exe", "hip"], "ausente de scenario/*.alm, main/text/mission%d.txt e da tabela de missões" % mid,
                       ["Não existe mapa (`scenario/%d.alm`), texto de missão (`mission%d.txt`) nem entrada em `campaign.json`. Só resta o NPC %s, que é o único vestígio. %s teria algum papel nela [hip]. A numeração passa do fim da campanha (110, estágio 120 = fim), o que sugere missões de uma campanha mais longa ou de uma expansão [hip]." % (mid, mid, npc, who)]))

    # ---------------- 7. Sons
    ss = section("sons", "Sons sem uso",
                 "Efeitos de `sfx` e falas de `speech` que o executável não referencia. Convertidos de WAV para OGG (mono) quando o ffmpeg do projeto está disponível.")

    def snd_card(cid, title, tags, res, text, files):
        c = Card(cid, title, tags, res, text)
        for rel, label in files:
            src, dur, sz = audio.add(rel, rel.rsplit(".", 1)[0].replace("sfx/", "", 1) if rel.startswith("sfx/") else rel.rsplit(".", 1)[0])
            if src:
                c.aud(src, "%s%s" % (label, " (%.1f s)" % dur if dur else ""))
            else:
                c.extra.append("<p class=\"sem\">arquivo ausente: %s</p>" % html.escape(rel))
        ss.append(c)

    cat = sorted((ext / "sfx" / "units" / "catapult").glob("*.wav"))
    snd_card("catapult", "Catapulta: `sfx/units/catapult/*`", ["exe"], "sfx/units/catapult/*.wav (%d arquivos)" % len(cat),
             "Vozes de ataque, dor, morte e movimento da catapulta. As catapultas dos mapas usam outro conjunto; a nota antiga contava 7 órfãos, a pasta extraída tem %d arquivos." % len(cat),
             [("sfx/units/catapult/" + p.name, p.name) for p in cat])
    wolf = sorted((ext / "sfx" / "monsters" / "wolf" / "pitchup").glob("*.wav"))
    snd_card("wolf-pitchup", "Lobo: `sfx/monsters/wolf/pitchup/*`", ["exe"], "sfx/monsters/wolf/pitchup/*.wav (%d arquivos)" % len(wolf),
             "Conjunto de sons do lobo \"pitchup\" (afinados mais agudos?) ao lado do conjunto normal. Sem referência [hip].",
             [("sfx/monsters/wolf/pitchup/" + p.name, p.name) for p in wolf])
    ss[-1].tags.append("hip")
    snd_card("mess", "`mess_in.wav` e `mess_out.wav`", ["exe"], "sfx/mess_in.wav, sfx/mess_out.wav",
             "Provável som de mensagem entrando e saindo (do chat do multiplayer ou de avisos) [hip]. O jogo usa `message.wav`.",
             [("sfx/mess_in.wav", "mess_in.wav"), ("sfx/mess_out.wav", "mess_out.wav")])
    ss[-1].tags.append("hip")
    snd_card("print", "`print.wav`", ["exe"], "sfx/print.wav", "Som de \"impressão\" (máquina de escrever?) sem referência, talvez para texto aparecendo letra a letra [hip]; ao lado dele existem `letter1..3.wav`.",
             [("sfx/print.wav", "print.wav")])
    ss[-1].tags.append("hip")
    snd_card("sheep", "Ovelha: `sheep2.wav` e `sheep3.wav`", ["exe"], "sfx/monsters/sheep/sheep2.wav, sheep3.wav",
             "Só `sheep1.wav` é usado; as outras duas variantes nunca tocam.",
             [("sfx/monsters/sheep/sheep2.wav", "sheep2.wav"), ("sfx/monsters/sheep/sheep3.wav", "sheep3.wav")])
    snd_card("birds", "Pássaros: `bird1.wav` e `bird2.wav`", ["exe"], "sfx/ambient/bird1.wav, bird2.wav",
             "Sons de ambiente de pássaros sem referência (a cidade de Plagat usa `town/birds1.wav` e `birds2.wav`).",
             [("sfx/ambient/bird1.wav", "bird1.wav"), ("sfx/ambient/bird2.wav", "bird2.wav")])
    snd_card("sacrifice", "`magic/sacrifice.wav`", ["exe"], "sfx/magic/sacrifice.wav",
             "Som de \"sacrifício\" sem referência: nenhuma das 29 magias tem esse nome. Parece de uma magia cortada de necromancia [hip]; cf. Animate Dead.",
             [("sfx/magic/sacrifice.wav", "sacrifice.wav")])
    ss[-1].tags.append("hip")
    snd_card("s01i9p2", "Fala `shop/s01i9p2.wav`", ["exe"], "speech/shop/s01i9p2.wav",
             "Fala de lojista cujo nome não corresponde ao esquema de nomes do executável, portanto inalcançável (erro de digitação no arquivo [hip]).",
             [("speech/shop/s01i9p2.wav", "s01i9p2.wav")])
    ss[-1].tags.append("hip")
    snd_card("school-point", "Escola de Magia: `Point.wav`", ["exe", "hip"], "executável: SFX\\Town\\School\\Point.wav; extraído: sfx/town/point.wav",
             "Som de passar o mouse sobre a Escola de Magia: carregado pelo código vivo, mas o clique não faz nada; é o único som \"usado\" que leva a uma tela vazia. No pacote extraído o arquivo está em `sfx/town/point.wav`; assumo que seja o mesmo (a subpasta `School` não existe no `.res`) [hip].",
             [("sfx/town/point.wav", "point.wav")])

    # ---------------- 8. Videos
    vs = section("videos", "Vídeos",
                 "Os oito vídeos Smacker do jogo (`logos/nival`, `logos/publisher`, `intro`, `teleport`, `stars`, `crown`, `knights`, `druids`) são todos tocados pelo código. Nenhum vídeo órfão foi encontrado nas notas ou no executável.")
    vs.append(Card("sem-video", "Vídeo sem uso", ["exe"], "extracted/video/**/*.smk",
                   "Nenhum vídeo sem uso identificado. Se algum aparecer, o gerador aceita acrescentar um `<video controls>`; os vídeos convertidos do jogo ficam em `game/public/assets/video` e não foram duplicados aqui."))
    return audio


# ------------------------------------------------------------------ HTML
CSS = """
:root{--bg:#0f1115;--panel:#181b22;--panel2:#1f232c;--line:#2c313c;--txt:#e4e6ea;--mut:#9aa3b2;--acc:#e0b050;--exe:#6aa9ff;--orig:#69d28a;--hip:#e08a5c}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--txt);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--acc)}code{background:#262b36;padding:1px 5px;border-radius:4px;font-size:.9em;word-break:break-word}
header.top{padding:28px 16px 12px;max-width:1200px;margin:0 auto}
h1{margin:0 0 6px;font-size:1.7rem;color:var(--acc)}header.top p{margin:4px 0;color:var(--mut)}
.legend{display:flex;flex-wrap:wrap;gap:10px;margin:10px 0 0;font-size:.9rem}
nav.idx{position:sticky;top:0;z-index:5;background:rgba(15,17,21,.95);backdrop-filter:blur(6px);border-bottom:1px solid var(--line)}
nav.idx ul{display:flex;gap:6px 14px;flex-wrap:wrap;list-style:none;margin:0 auto;padding:8px 16px;max-width:1200px}
nav.idx a{text-decoration:none;font-size:.9rem}
main{max-width:1200px;margin:0 auto;padding:0 16px 40px}
section{margin-top:30px;scroll-margin-top:50px}section>h2{border-bottom:1px solid var(--line);padding-bottom:6px;margin-bottom:6px}
.intro{color:var(--mut);margin:0 0 14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:14px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;min-width:0;display:flex;flex-direction:column;gap:8px}
.card h3{margin:0;font-size:1.02rem}
.tag{display:inline-block;font-size:.78rem;font-weight:700;padding:0 6px;border-radius:5px;border:1px solid currentColor;margin-left:4px}
.tag.exe{color:var(--exe)}.tag.orig{color:var(--orig)}.tag.hip{color:var(--hip)}
.fig{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;justify-content:flex-start;padding:10px;border-radius:8px;overflow:auto;
 background-color:#14161b;background-image:linear-gradient(45deg,#1d2027 25%,transparent 25%,transparent 75%,#1d2027 75%),linear-gradient(45deg,#1d2027 25%,transparent 25%,transparent 75%,#1d2027 75%);
 background-size:16px 16px;background-position:0 0,8px 8px}
figure{margin:0;display:flex;flex-direction:column;gap:3px;max-width:100%}
figure img{max-width:100%;height:auto;display:block}figure.px img{image-rendering:pixelated}
figcaption{font-size:.76rem;color:var(--mut);max-width:260px}
.aud{display:flex;flex-direction:column;gap:2px;font-size:.85rem;color:var(--mut)}audio{width:100%;height:36px}video{width:100%;border-radius:6px}
.card p{margin:0}.card .res{font-size:.8rem;color:var(--mut)}.sem{color:var(--hip);font-style:italic;font-size:.88rem}
blockquote{margin:0;padding:6px 10px;border-left:3px solid var(--acc);background:var(--panel2);font-style:italic;font-size:.92rem}
.links{font-size:.82rem}.links a{margin-right:10px}
footer.end{max-width:1200px;margin:0 auto;padding:0 16px 40px;color:var(--mut);font-size:.85rem}
@media(max-width:560px){header.top{padding-top:18px}h1{font-size:1.35rem}.card{padding:10px}}
"""


EMBED = True
MIME = {".png": "image/png", ".webp": "image/webp", ".ogg": "audio/ogg", ".wav": "audio/wav", ".mp4": "video/mp4"}


def asset_url(src):
    """Caminho relativo a docs/ (EXTERNAL) ou data URI com o conteudo do arquivo (padrao)."""
    if not EMBED:
        return src
    p = ROOT / "docs" / src
    return "data:%s;base64,%s" % (MIME[p.suffix.lower()], base64.b64encode(p.read_bytes()).decode("ascii"))


def render_card(c):
    tags = "".join('<span class="tag %s">[%s]</span>' % (t, t) for t in dict.fromkeys(c.tags))
    out = ['<article class="card %s" id="%s">' % (c.kind(), html.escape(c.cid)), "<h3>%s %s</h3>" % (esc(c.title), tags)]
    if c.images:
        out.append('<div class="fig">')
        for src, label, cls in c.images:
            out.append('<figure class="%s"><img src="%s" alt="%s" loading="lazy">%s</figure>' % (
                cls, asset_url(src), html.escape(label or c.title), "<figcaption>%s</figcaption>" % esc(label) if label else ""))
        out.append("</div>")
    for src, label in c.audios:
        out.append('<div class="aud"><span>%s</span><audio controls preload="metadata" src="%s"></audio></div>' % (esc(label), asset_url(src)))
    for src, label in c.videos:
        out.append('<div class="aud"><span>%s</span><video controls preload="metadata" src="%s"></video></div>' % (esc(label), asset_url(src)))
    for t in c.text:
        if t:
            out.append("<p>%s</p>" % re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", esc(t)))
    out.extend(x for x in c.extra if x)
    if not c.images and not c.audios and not c.videos:
        out.append('<p class="sem">sem arte</p>')
    out.append('<p class="res">Recurso: %s</p>' % esc(c.res))
    if c.links:
        out.append('<p class="links">%s</p>' % " ".join('<a href="%s">%s</a>' % (html.escape(h), esc(t)) for h, t in c.links))
    out.append("</article>")
    return "\n".join(out)


def write_page():
    total = sum(len(cards) for _, _, _, cards in SECTIONS)
    parts = ['<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
             "<title>Curiosidades do Rage of Mages II</title><style>%s</style></head><body>" % CSS,
             '<header class="top"><h1>Curiosidades do Rage of Mages II / Allods 2</h1>',
             "<p>Recursos cortados, sem uso ou fora dos mapas, com a arte e o som que sobraram. Complementa <a href=\"CURIOSIDADES.md\">CURIOSIDADES.md</a>; detalhes técnicos em <a href=\"../notes/dead-code.md\">notes/dead-code.md</a>.</p>",
             '<div class="legend"><span><span class="tag exe">[exe]</span> lido no código do <code>allods2.exe</code> (análise estática)</span>'
             '<span><span class="tag orig">[orig]</span> confirmado no original rodando</span>'
             '<span><span class="tag hip">[hip]</span> hipótese nossa</span></div>',
             "<p>Gerada localmente por <code>python tools/pipeline/curiosidades.py</code>. Usa arte e som do jogo original (Nival/Monolith) e por isso não vai para o repositório. %d cartões.</p></header>" % total,
             '<nav class="idx"><ul>%s</ul></nav><main>' % "".join('<li><a href="#%s">%s</a></li>' % (sid, esc(t)) for sid, t, _, _ in SECTIONS)]
    for sid, title, intro, cards in SECTIONS:
        parts.append('<section id="%s"><h2>%s <small style="color:var(--mut);font-weight:400">(%d)</small></h2><p class="intro">%s</p><div class="grid">' % (sid, esc(title), len(cards), esc(intro)))
        parts.extend(render_card(c) for c in cards)
        parts.append("</div></section>")
    parts.append('</main><footer class="end">Página autocontida (HTML e CSS inline, sem rede). Imagens ampliadas sem suavização. %s</footer></body></html>' % ("Mídia embutida na página (arquivo único)." if EMBED else "Os arquivos de mídia ficam em <code>docs/curiosidades_assets/</code>."))
    PAGE.write_text("\n".join(parts), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--extracted", default=str(DEFAULT_EXTRACTED))
    ap.add_argument("--no-ogg", action="store_true")
    ap.add_argument("--external", action="store_true")
    a = ap.parse_args()
    global EMBED
    EMBED = not a.external
    ext = Path(a.extracted)
    if not (ext / "graphics").is_dir():
        sys.exit("pasta extraida nao encontrada: %s (veja tools/ya1.py)" % ext)
    OUT.mkdir(parents=True, exist_ok=True)
    audio = build(ext, not a.no_ogg)
    write_page()
    if EMBED:  # a pasta so serviu de intermediario
        shutil.rmtree(OUT, ignore_errors=True)
    cards = [c for _, _, _, cs in SECTIONS for c in cs]
    cnt = {k: sum(1 for c in cards if c.kind() == k) for k in ("imagem", "som", "ambos", "texto")}
    n_img = sum(1 for c in cards if c.images)
    n_snd = sum(1 for c in cards if c.audios or c.videos)
    print("%s: %d cartoes; com imagem %d, com som %d, so texto %d (imagem+som: %d); audio: %d ogg, %d wav"
          % (PAGE.relative_to(ROOT), len(cards), n_img, n_snd, cnt["texto"], cnt["ambos"], audio.n_ogg, audio.n_wav))
    print("tamanho do HTML: %.2f MB (%s)" % (PAGE.stat().st_size / 1e6, "embutido" if EMBED else "externo"))


if __name__ == "__main__":
    main()
