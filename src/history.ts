// History: Firebase Auth (anonymous) + Firestore — redacted text ONLY. Lazy-loaded when the user turns history on.
import { app } from "./firebase";
import { getAuth, signInAnonymously, type User } from "firebase/auth";
import {
  getFirestore, collection, addDoc, getDocs, query, orderBy, limit, serverTimestamp, writeBatch, type Timestamp,
} from "firebase/firestore";
import type { Verdict } from "./pipeline";

// ---------- Auth + Firestore history ----------
export const auth = getAuth(app);
export const db = getFirestore(app);
let userP: Promise<User> | null = null;

export function user(): Promise<User> {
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

/** Save ONE check. Accepts redacted text only — passing the original from anywhere is a design bug. */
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

/** Delete every saved check. Firestore batches hold at most 500 writes, so delete in rounds until none are left. */
export async function clearHistory(): Promise<number> {
  const u = await user();
  let total = 0;
  for (;;) {
    const snap = await getDocs(query(collection(db, "users", u.uid, "checks"), limit(400)));
    if (snap.empty) return total;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    total += snap.size;
  }
}
