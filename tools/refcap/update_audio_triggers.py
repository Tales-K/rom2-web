"""Atualiza tools/refcap/audio_triggers.json com o resultado da medição no original (AUDIO-2, 20/10; notes/audio-triggers.md).
Uso (uma vez; idempotente): .venv\\Scripts\\python.exe tools/refcap/update_audio_triggers.py
"""
import json
import os

P = os.path.join(os.path.dirname(os.path.abspath(__file__)), "audio_triggers.json")
d = json.load(open(P, encoding="utf-8"))
d["source"] = "allods2.exe (GOG): leitura estática + medição no original rodando com anel de som (a2_audio, refs/audio/*.json); notes/audio-triggers.md"
d["engine"]["voices"] = {"slots": 16, "choose": "0x45ab9c: livre; senão a de MENOR prio estritamente menor que a do pedido (1º índice); senão descarta",
                         "prio": "interface 0x80, cliques/ibook/click04/laços 0xdc, mensagem 0x64, posicional (10000-|vol|)/100 do volume posicional"}
d["engine"]["positional"]["view"] = "célula inteira do canto da vista, 27x24 células; centro = canto + w/2, h/2; vol/pan truncados (ftol)"
upd = {
    "projectile explosion": ("ok(code)", "exe", "500+id do efeito (0x86/0x8b/0x8c, exceto id 0x17) posicional; efeitos.ts"),
    "river/fire tiles on screen (loop)": ("ok(measured river, code fire)", "measured", "mission/ambient.ts; rio −639/1223 em (8,29) medido"),
    "open/close panel (cmd 0x40e/0x40f)": ("ok(measured)", "measured", "mochila e livro: ibook ao abrir e fechar (0x41adc2/0x41ae4f/0x41af4a/0x41b077)"),
    "command 0x40c": ("ok(measured)", "measured", "click04 (8) prio 0xdc em qualquer botão da barra de comandos (msg 0x40c do HUD)"),
    "keeper idle gestures": ("ok(measured)", "measured", "Plagat: Povorot1 q1, step1 q10/14/18/22, Povorot2 q24; Kaarg/acamp.: Kman4/Ddruid5-6 no 1º quadro"),
    "hire accepted / refused": ("ok(measured+exe)", "measured", "0x49b812 toca Add também na recusa; 0x49b989 (dispensar) toca NoAdd"),
    "druid/kaarg ambience": ("ok(timers+measured counts)", "measured", "core/ambience.ts"),
    "tavern door": ("ok(measured)", "measured", "toca ao PASSAR o mouse (repete a cada 1,36 s)"),
    "cart / woman": ("ok(measured)", "measured", "cart: variante 0/1/2 por quadro (0x4cb05d); woman sem som"),
    "guards turn": ("ok(measured)", "measured", "Plagat portão fechado: Guard1 ao entrar, Guard2 ao sair"),
    "scroll up/down": ("unverified", "exe", "tratador de hover da lista +0x16c; sem som numa varredura do mapa"),
}
for t in d["triggers"]:
    u = upd.get(t["event"])
    if u:
        t["status"], t["confidence"] = u[0], u[1]
        t["note"] = u[2]
have = {t["event"] for t in d["triggers"]}
new = [
    ("mission", "ambient 600..658", "ambient ids 600-658", "0x41b311", "ok(measured)", "measured", "5000+rand/7 ms; objetos 3x3 vistas; pan medido 394/190/70"),
    ("mission", "hero panel buttons", "click00 (1) prio 0xdc", "0x4aebc8 / 0x4ae89e", "n/a (no HUD)", "measured", "msg 0x412 / 0x416"),
    ("mission", "voice limit/cut", "-", "0x45ab9c", "ok(code+browser)", "exe", "16 vozes, corte por prioridade"),
    ("town", "enter loop", "Crowd / Kvox1 / Dforest1 (loop)", "0x4a0ff0", "ok(measured)", "measured", ""),
    ("town", "hover inn/shop/statue/gate", "Point|Kenter1|Denter1 / Shop\\enter|Kenter2|Denter2 / Stars / Guard1-2|Kdoor1-2|Dout", "0x4ccfbf, 0x4cdbea, 0x4cfd58", "ok(measured)", "measured", ""),
    ("shop", "enter sequence", "depart|Dotdel|Kotdel, enter, loop InShop|Kvox5|Dforest2, Start (Plagat)", "0x4b8954, 0x4bbd46, 0x4b9088", "ok(measured)", "measured", ""),
    ("shop", "drop item on table", "Put_On + 30% speech\\shop\\s%02di%02dp%d", "0x4b5ffa", "ok(measured)", "measured", ""),
    ("inn", "select patron", "Town\\Inn\\Helper", "-", "ok(measured)", "measured", ""),
]
for area, ev, snd, exe, st, conf, note in new:
    if ev not in have:
        d["triggers"].append({"area": area, "event": ev, "sounds": [snd], "exe": exe, "mode": "", "bus": "", "priority": "", "throttleMs": "", "ours": "", "status": st, "confidence": conf, "note": note})
json.dump(d, open(P, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("ok", len(d["triggers"]))
