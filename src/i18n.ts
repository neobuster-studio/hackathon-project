// Tiny i18n: English text is the key, so the source stays readable and a missing translation falls back to English.
// The language is fixed at page load (switching reloads), so module-level constants can use t() directly.
import { es } from "./i18n/es";
import { ja } from "./i18n/ja";
import { de } from "./i18n/de";
import { fr } from "./i18n/fr";
import { vi } from "./i18n/vi";

export const LANGS = { en: "English", es: "Español", ja: "日本語", de: "Deutsch", fr: "Français", vi: "Tiếng Việt" } as const;
export type Lang = keyof typeof LANGS;
const DICTS: Partial<Record<Lang, Record<string, string>>> = { es, ja, de, fr, vi };

/** Languages Gemini Nano can read and write on the device (Chrome docs, updated 2026-10-21). Others use English on device. */
const DEVICE_LANGS: Lang[] = ["en", "es", "ja", "de", "fr"];
/** Language names as written into model prompts. */
const PROMPT_NAME: Record<Lang, string> = { en: "English", es: "Spanish", ja: "Japanese", de: "German", fr: "French", vi: "Vietnamese" };

function detect(): Lang {
  try {
    const saved = localStorage.getItem("sl-lang");
    if (saved && saved in LANGS) return saved as Lang;
  } catch { /* storage may be blocked */ }
  for (const l of navigator.languages ?? [navigator.language]) {
    const p = l.slice(0, 2).toLowerCase();
    if (p in LANGS) return p as Lang;
  }
  return "en";
}

export const lang: Lang = detect();
document.documentElement.lang = lang;
/** Output language for the on-device model, and for prompts. */
export const deviceLang: Lang = DEVICE_LANGS.includes(lang) ? lang : "en";
export const devicePromptLang = PROMPT_NAME[deviceLang];
export const cloudPromptLang = PROMPT_NAME[lang];

export function setLang(l: Lang) {
  try { localStorage.setItem("sl-lang", l); } catch { /* ignore */ }
  location.reload();
}

/** Translate; {name} placeholders are filled from vars. */
export function t(en: string, vars?: Record<string, string | number>): string {
  let s = DICTS[lang]?.[en] ?? en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
export const tr = t;
