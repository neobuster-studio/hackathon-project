// Firebase Auth (ẩn danh) + Firestore (lịch sử — CHỈ bản đã che) + Remote Config (ngưỡng).
import { app } from "./firebase";
import { getRemoteConfig, fetchAndActivate, getValue } from "firebase/remote-config";
import type { Verdict } from "./pipeline";

// ---------- Remote Config ----------
export const RC_DEFAULTS = {
  scam_min_confidence: 0.7, // dưới ngưỡng này, "scam" hạ thành "suspicious"
  safe_min_confidence: 0.8, // dưới ngưỡng này, "safe" hạ thành "suspicious"
  max_reasons_simple: 3,    // số lý do hiện ở chế độ Simple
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
    settings.scam_min_confidence = getValue(rc, "scam_min_confidence").asNumber() || RC_DEFAULTS.scam_min_confidence;
    settings.safe_min_confidence = getValue(rc, "safe_min_confidence").asNumber() || RC_DEFAULTS.safe_min_confidence;
    settings.max_reasons_simple = getValue(rc, "max_reasons_simple").asNumber() || RC_DEFAULTS.max_reasons_simple;
    settings.cloud_model = getValue(rc, "cloud_model").asString() || RC_DEFAULTS.cloud_model;
  } catch {
    /* offline or blocked: defaults stay */
  }
  return settings;
}

/** Áp ngưỡng Remote Config lên kết luận của model (thận trọng: không chắc thì "suspicious"). */
export function applyThresholds(verdict: Verdict, confidence: number, s: Settings = settings): Verdict {
  if (verdict === "scam" && confidence < s.scam_min_confidence) return "suspicious";
  if (verdict === "safe" && confidence < s.safe_min_confidence) return "suspicious";
  return verdict;
}
