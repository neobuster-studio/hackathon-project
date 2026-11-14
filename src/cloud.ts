// Firebase Auth (ẩn danh) + Firestore (lịch sử — CHỈ bản đã che) + Remote Config (ngưỡng).
import { app } from "./firebase";
import { getAuth, signInAnonymously, type User } from "firebase/auth";
import {
  getFirestore, collection, addDoc, getDocs, query, orderBy, limit, serverTimestamp, writeBatch, type Timestamp,
} from "firebase/firestore";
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

// ---------- Auth + Firestore history ----------
const auth = getAuth(app);
const db = getFirestore(app);
let userP: Promise<User> | null = null;

function user(): Promise<User> {
  if (!userP) {
    userP = signInAnonymously(auth).then((c) => c.user).catch((e) => { userP = null; throw e; });
  }
  return userP;
}

export interface HistoryItem {
  id: string;
  redacted: string;
  verdict: Verdict;
  confidence: number;
  flags: string[];
  source: string;
  hiddenCount: number;
  createdAt: Date | null;
}

const MAX_TEXT = 4000;

/** Lưu MỘT lần kiểm tra. Chỉ nhận văn bản đã che — gọi nơi khác truyền bản gốc là lỗi thiết kế. */
export async function saveCheck(item: Omit<HistoryItem, "id" | "createdAt">): Promise<void> {
  const u = await user();
  await addDoc(collection(db, "users", u.uid, "checks"), {
    redacted: item.redacted.slice(0, MAX_TEXT),
    verdict: item.verdict,
    confidence: Math.round(item.confidence * 100) / 100,
    flags: item.flags.slice(0, 5).map((f) => f.slice(0, 200)),
    source: item.source === "on_device" ? "on_device" : "in_cloud",
    hiddenCount: item.hiddenCount,
    createdAt: serverTimestamp(),
  });
}

export async function listChecks(n = 5): Promise<HistoryItem[]> {
  const u = await user();
  const snap = await getDocs(query(collection(db, "users", u.uid, "checks"), orderBy("createdAt", "desc"), limit(n)));
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id, redacted: x.redacted, verdict: x.verdict, confidence: x.confidence, flags: x.flags ?? [],
      source: x.source, hiddenCount: x.hiddenCount ?? 0, createdAt: (x.createdAt as Timestamp | null)?.toDate() ?? null,
    };
  });
}

export async function clearHistory(): Promise<number> {
  const u = await user();
  const snap = await getDocs(collection(db, "users", u.uid, "checks"));
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return snap.size;
}
