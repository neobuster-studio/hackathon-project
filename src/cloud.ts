// Firebase Auth (anonymous) + Firestore (history — redacted text ONLY) + Remote Config (thresholds).
import { app } from "./firebase";
import { getRemoteConfig, fetchAndActivate, getValue } from "firebase/remote-config";
import type { Verdict } from "./pipeline";

// ---------- Remote Config ----------
export const RC_DEFAULTS = {
  scam_min_confidence: 0.7, // below this, "scam" is downgraded to "suspicious"
  safe_min_confidence: 0.8, // below this, "safe" is downgraded to "suspicious"
  max_reasons_simple: 3,    // number of reasons shown in Simple mode
  cloud_model: "gemini-3.5-flash-lite",
};
export type Settings = typeof RC_DEFAULTS;
export const settings: Settings = { ...RC_DEFAULTS };

export async function loadSettings(): Promise<Settings> {
  try {
    const rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 60_000 : 3_600_000;
    rc.defaultConfig = RC_DEFAULTS;
    await fetchAndActivate(rc);
    // Out-of-range or non-numeric values keep the default. 0 is a valid threshold, so no `|| default` here.
    const num = (key: "scam_min_confidence" | "safe_min_confidence" | "max_reasons_simple", min: number, max: number) => {
      const v = getValue(rc, key).asNumber();
      return Number.isFinite(v) && v >= min && v <= max ? v : RC_DEFAULTS[key];
    };
    settings.scam_min_confidence = num("scam_min_confidence", 0, 1);
    settings.safe_min_confidence = num("safe_min_confidence", 0, 1);
    settings.max_reasons_simple = Math.round(num("max_reasons_simple", 1, 10));
    settings.cloud_model = getValue(rc, "cloud_model").asString() || RC_DEFAULTS.cloud_model;
  } catch {
    /* offline or blocked: defaults stay */
  }
  return settings;
}

/** Apply Remote Config thresholds to the model verdict (cautious: when unsure, "suspicious"). */
export function applyThresholds(verdict: Verdict, confidence: number, s: Settings = settings): Verdict {
  if (verdict === "scam" && confidence < s.scam_min_confidence) return "suspicious";
  if (verdict === "safe" && confidence < s.safe_min_confidence) return "suspicious";
  return verdict;
}
