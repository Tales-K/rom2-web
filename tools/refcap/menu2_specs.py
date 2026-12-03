"""Gera (idempotente) os cenarios do dialogo "Server" por botao e do fluxo do Multiplayer em tools/refcap/scenarios.json (frente MENU-2, 19/10).

    python tools/refcap/menu2_specs.py
    python tools/refcap/original/run_groups.py --group srv --group mp2_dbl --group mp2_enter --group mp2_misc   # ORIGINAL
    python tools/refcap/run_all.py --only <ids> -- --out docs/COMPARE/menu2 --shift 0                          # nosso + comparacao

`roi` = caixa de cada botao Ok/Cancel (SSIM so ali, sem deslocamento global). Coordenadas = pixels do cliente 1024x768.
Server (menu principal, botao em 655,333): janela 576x224; Ok = 167x24 em (304,440), Cancel = 167x24 em (553,440).
"""
from __future__ import annotations

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SC = os.path.join(HERE, "scenarios.json")
AWAY = [1012, 756]
OK_C, CA_C = (387, 452), (636, 452)
ROI_OK = [296, 432, 476, 472]
ROI_CA = [545, 432, 725, 472]
ROI_BOTH = [296, 432, 725, 472]
OPEN = [["click", 655, 333], ["wait", 1.0]]


def build():
    out = []

    def srv(sid, desc, pre, steps, mouse=AWAY, press=False, roi=None, extra=None):
        sc = dict(id=sid, desc=desc, scene="menu", pre=OPEN + pre, mouse=mouse, orig_group="srv", orig_start="menu", orig_steps=steps)
        if press:
            sc["press"] = True
        if roi:
            sc["roi"] = roi
        sc.update(extra or {})
        out.append(sc)

    op = "click:655,333 wait:1.5 "
    srv("srv_hover_ok", "Server: mouse sobre Ok", [["move", *OK_C]], op + f"move:{OK_C[0]},{OK_C[1]} wait:1.2", OK_C, roi=ROI_OK)
    srv("srv_press_ok", "Server: botao esquerdo apertado sobre Ok", [], f"rel move:1012,756 wait:0.4 down:{OK_C[0]},{OK_C[1]} wait:0.4",
        OK_C, press=True, roi=ROI_OK)
    srv("srv_hover_cancel", "Server: mouse sobre Cancel", [["move", *CA_C]], f"rel move:{CA_C[0]},{CA_C[1]} wait:1.2", CA_C, roi=ROI_CA)
    srv("srv_press_cancel", "Server: botao esquerdo apertado sobre Cancel", [], f"rel move:1012,756 wait:0.4 down:{CA_C[0]},{CA_C[1]} wait:0.4",
        CA_C, press=True, roi=ROI_CA)
    FOC = [["move", *CA_C], ["move", *AWAY]]   # no original o foco do mouse fica no ultimo botao visitado (Cancel, vindo de srv_press_cancel)
    srv("srv_idle", "Server: dialogo aberto, mouse longe (foco ficou em Cancel)", FOC, "rel move:1012,756 wait:1.0", roi=ROI_BOTH)
    srv("srv_tab1", "Server: depois de Tab (foco por teclado)", FOC + [["key", "Tab"]], "key:tab wait:0.8", roi=ROI_BOTH)
    srv("srv_tab2", "Server: depois de Tab, Tab", FOC + [["key", "Tab"], ["key", "Tab"]], "key:tab wait:0.8", roi=ROI_BOTH)
    srv("srv_field_typed", "Server: clique no campo da URL e 'x' digitado", FOC + [["key", "Tab"], ["key", "Tab"], ["click", 512, 361], ["type", "x"]], "click:512,361 wait:0.5 type:x wait:0.6",
        extra=dict(roi=[296, 340, 780, 380]))
    # clique em Cancel: volta ao menu; reabre e clica Ok (tentativa de baixar a lista: mostra o que o original faz sem rede)
    srv("srv_after_cancel", "Server: clique em Cancel (volta ao menu?)", [["click", *CA_C], ["wait", 1.2]], f"click:{CA_C[0]},{CA_C[1]} wait:1.5 move:1012,756 wait:0.6")
    srv("srv_after_ok", "Server: Ok clicado (3 s depois)", [["click", *OK_C], ["wait", 3.0]], op + f"click:{OK_C[0]},{OK_C[1]} wait:3 move:1012,756 wait:0.5")
    srv("srv_after_ok_late", "Server: Ok clicado (10 s depois)", [["click", *OK_C], ["wait", 10.0]], "wait:7 move:1012,756 wait:0.5")

    # Esc / Enter / digitacao depois de Tab (grupo srv2, sessao propria)
    def srv2(sid, desc, pre, steps, **kw):
        sc = dict(id=sid, desc=desc, scene="menu", pre=pre, mouse=AWAY, orig_group="srv2", orig_start="menu", orig_steps=steps)
        sc.update(kw)
        out.append(sc)

    srv2("srv_esc", "Server: Esc com o dialogo aberto", OPEN + [["key", "esc"], ["wait", 1.0]], op + "key:esc wait:1.5 move:1012,756 wait:0.6")
    srv2("srv_enter", "Server: Enter com o dialogo aberto (= Ok?)", OPEN + [["key", "enter"], ["wait", 1.5]], op + "key:enter wait:2 move:1012,756 wait:0.6")
    srv2("srv_tab_typed", "Server: Tab e 'x' digitado", OPEN + [["key", "Tab"], ["type", "x"]], "click:746,327 wait:1.5 " + op + "key:tab wait:0.4 type:x wait:0.6",
         roi=[296, 340, 780, 380])
    srv2("srv_tab_ok_enter", "Server: Tab,Tab (Ok) e Enter", OPEN + [["key", "Tab"], ["key", "Tab"], ["key", "Tab"], ["key", "enter"], ["wait", 1.5]],
         "click:746,327 wait:1.5 " + op + "key:tab key:tab key:enter wait:2 move:1012,756 wait:0.6")

    def mp2(sid, desc, grp, pre, steps, mouse=AWAY):
        out.append(dict(id=sid, desc=desc, scene="menu", mouse=mouse, pre=[["click", 368, 328], ["wait", 1.5]] + pre,
                        orig_group=grp, orig_start="menu", orig_steps=steps))

    boot = "click:368,328 wait:1.5 "
    mp2("mp2_click_row", "Multiplayer sem personagem: clique na linha New Character", "mp2_dbl", [["click", 512, 222]],
        boot + "click:512,222 wait:1 move:1012,756 wait:0.8")
    mp2("mp2_dblclick_row", "Multiplayer sem personagem: duplo clique na linha New Character", "mp2_dbl", [["dblclick", 512, 222], ["wait", 1.0]],
        "dblclick:512,222 wait:1.5 move:1012,756 wait:0.8")
    mp2("mp2_enter", "Multiplayer sem personagem: Enter", "mp2_enter", [["key", "enter"], ["wait", 1.0]],
        boot + "key:enter wait:1.5 move:1012,756 wait:0.8")
    mp2("mp2_cancel", "Multiplayer: Cancel volta ao menu", "mp2_misc", [["click", 746, 327], ["wait", 1.0]],
        boot + "click:746,327 wait:1.5 move:1012,756 wait:0.8")
    return out


# ROI por botao (classicMenuItem) dos cenarios EXISTENTES com captura original: so acrescenta o campo `roi` (frente MENU-2, 19/10)
OKL, DEL, CAN = [337, 508, 443, 540], [459, 508, 565, 540], [581, 508, 687, 540]
SV_OK, SV_CAN = [337, 487, 443, 519], [581, 487, 687, 519]
ROIS = {
    "load_game_hover_ok": OKL, "load_game_press_ok": OKL, "load_game_hover_cancel": CAN, "load_game_hover_delete": DEL,
    "load_game_delete_confirm": [402, 436, 621, 468], "mp_char_delete_confirm": [402, 436, 621, 468],
    "town_save_hover_ok": SV_OK, "town_save_press_ok": SV_OK, "town_save_hover_cancel": SV_CAN, "town_save_press_cancel": SV_CAN,
    "town_sound_hover_ok": [305, 490, 421, 522], "town_sound_press_ok": [305, 490, 421, 522], "mission_sound_options": [305, 490, 522, 522],
    "mission_game_options": [301, 536, 723, 568], "menu_server_dialog": ROI_BOTH,
    "m10_drop_hover_ok": [165, 682, 332, 714], "m10_drop_hover_cancel": [165, 682, 332, 714], "m10_drop_press_ok": [165, 682, 332, 714],
}


def main():
    d = json.load(open(SC, encoding="utf-8"))
    new = build()
    ids = {s["id"] for s in new}
    d["scenarios"] = [s for s in d["scenarios"] if s["id"] not in ids] + new
    for sc in d["scenarios"]:
        if sc["id"] in ROIS:
            sc["roi"] = ROIS[sc["id"]]
    json.dump(d, open(SC, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"{len(new)} cenarios gerados; total {len(d['scenarios'])}")


if __name__ == "__main__":
    main()
