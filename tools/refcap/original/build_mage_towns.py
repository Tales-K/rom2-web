"""Estados do ORIGINAL com o herói MAGO em Kaarg e no acampamento druida (frente SHOP-FIDELIDADE, 19/10).

    python build_mage_towns.py

Deriva (só arquivos, sem abrir o jogo) `kaarg_mage` e `druids_mage` de `plagat_mage` com as mesmas edições de `kaarg_30` / `druids_60`
(vars, locais) registradas em refs/original/saves/index.json.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import states  # noqa: E402


def main():
    ix = states.index()
    for name, ref in (("kaarg_mage", "kaarg_30"), ("druids_mage", "druids_60")):
        d = ix[ref]["derived"]
        sv = {k: v for k, v in d["vars"].items() if k != "768"}
        states.derive_save("plagat_mage", name, f"{ref} com o herói mago (derivado de plagat_mage)", ix[ref]["stage"],
                           [tuple(l) for l in d["locations"]], cur=d["cur"], set_vars=sv, hero="mage_m")


if __name__ == "__main__":
    main()
