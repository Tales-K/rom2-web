/**
 * Teclas de opção da missão (Ctrl+O/H/L/W/F/N/C): mudam os MESMOS campos de `state.settings` que a janela Game Options lê, e mostram a
 * mensagem do original no console (canto superior esquerdo, 2 s; textos de main.txt 0x5e..0x6b, e patch.txt "Standard/Alternative message
 * colors"). Sem PixiJS (testável). Exe: tratador 0x40c8a0, ramo "Ctrl+letra" (0x40cec6.. 0x40d1bc); rotinas 0x41f040 (formação), 0x41f090 (recuo),
 * 0x41f0e0 (vida), 0x41f120 (dano voador); valores medidos no original (harness): Ctrl+W Off→Low→High→Off, Ctrl+F Off→Auto→On→Off,
 * Ctrl+O/H/L/N/C alternam e a mensagem mostra o estado NOVO.
 */
export interface OptionSettings {
  smoothing: boolean;
  dayNight: boolean;
  showHealth: boolean;
  damagePoints?: boolean;
  altColors?: boolean;
  formationMode: "off" | "auto" | "on";
  retreatMode: "never" | "low" | "medium";
}
export type OptionKey = "smoothing" | "showHealth" | "flyingDamage" | "retreatMode" | "formationMode" | "dayNight" | "messageColors";

/** índices em main.txt (lines[]) */
export const OPTION_MSG = { retreat: 0x5e, formation: 0x61, showHealth: 0x64, flying: 0x66, dayNight: 0x68, smoothing: 0x6a } as const;
/** duração da mensagem (0x7d0 no exe) */
export const OPTION_MSG_MS = 2000;
/** cor das mensagens do sistema com "Alt. message colors" (medida no original: 231,85,123) */
export const ALT_MESSAGE_COLOR = 0xe7557b;

const FALLBACK: Record<number, string> = {
  0x5e: "Retreat mode Off", 0x5f: "Retreat mode Low", 0x60: "Retreat mode High", 0x61: "Formation is Off", 0x62: "Formation set to Auto", 0x63: "Formation is On",
  0x64: "Show Health Off", 0x65: "Show Health On", 0x66: "Flying damage is Off", 0x67: "Flying damage is On", 0x68: "Day/Night changes are Off",
  0x69: "Day/Night changes are On", 0x6a: "Smoothing is Off", 0x6b: "Smoothing is On",
};
export const COLORS_TEXT = ["Standard message colors", "Alternative message colors"] as const;

const FORMATION = ["off", "auto", "on"] as const;
const RETREAT = ["never", "low", "medium"] as const;

/** Aplica a tecla em `st` (muda o campo) e devolve o texto da mensagem; `lines` = main.txt (opcional). */
export function applyOptionKey(key: OptionKey, st: OptionSettings, lines?: readonly string[]): string {
  const msg = (i: number): string => lines?.[i] || FALLBACK[i] || "";
  switch (key) {
    case "smoothing": st.smoothing = !st.smoothing; return msg(OPTION_MSG.smoothing + (st.smoothing ? 1 : 0));
    case "dayNight": st.dayNight = !st.dayNight; return msg(OPTION_MSG.dayNight + (st.dayNight ? 1 : 0));
    case "showHealth": st.showHealth = !st.showHealth; return msg(OPTION_MSG.showHealth + (st.showHealth ? 1 : 0));
    case "flyingDamage": st.damagePoints = st.damagePoints === false; return msg(OPTION_MSG.flying + (st.damagePoints ? 1 : 0));
    case "formationMode": {
      const v = (FORMATION.indexOf(st.formationMode) + 1) % 3;
      st.formationMode = FORMATION[v]!;
      return msg(OPTION_MSG.formation + v);
    }
    case "retreatMode": {
      const v = (RETREAT.indexOf(st.retreatMode) + 1) % 3;
      st.retreatMode = RETREAT[v]!;
      return msg(OPTION_MSG.retreat + v);
    }
    case "messageColors": st.altColors = !st.altColors; return COLORS_TEXT[st.altColors ? 1 : 0];
  }
}
