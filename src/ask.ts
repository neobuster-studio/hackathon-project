// "Ask someone you trust": share the HIDDEN version of a message with a relative and get their answer back live.
// Firestore holds only redacted text; the link carries an unguessable document id in the URL fragment (#id),
// which browsers never send to a server. Links expire after 7 days (enforced by the security rules).
import { db, user } from "./history";
import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import type { Verdict } from "./pipeline";

export type Answer = "scam" | "fine" | "call";
export interface Ask {
  redacted: string;
  verdict: Verdict;
  flags: string[];
  answer: Answer | null;
  note: string;
  expired: boolean;
}

const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function toAsk(x: Record<string, unknown>): Ask {
  const exp = x.expiresAt as Timestamp | undefined;
  return {
    redacted: String(x.redacted ?? ""),
    verdict: (x.verdict as Verdict) ?? "suspicious",
    flags: Array.isArray(x.flags) ? (x.flags as string[]) : [],
    answer: (x.answer as Answer | null) ?? null,
    note: String(x.note ?? ""),
    expired: !!exp && exp.toMillis() < Date.now(),
  };
}

/** Create a question. Accepts redacted text only — passing the original from anywhere is a design bug. */
export async function createAsk(x: { redacted: string; verdict: Verdict; flags: string[] }): Promise<string> {
  const u = await user();
  const ref = doc(collection(db, "asks"));
  await setDoc(ref, {
    owner: u.uid,
    redacted: x.redacted.slice(0, 4000),
    verdict: x.verdict,
    flags: x.flags.slice(0, 5).map((f) => f.slice(0, 200)),
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + TTL_MS),
    answer: null,
    note: "",
  });
  return ref.id;
}

// The extension runs on a chrome-extension:// origin, which a relative can't open: links always point at the web app.
const PUBLIC_ORIGIN = location.protocol.startsWith("http") ? location.origin : "https://hackathon-project-1672b.web.app";
export const askLink = (id: string) => `${PUBLIC_ORIGIN}/ask.html#${id}`;

/** Live updates for the asker. Returns an unsubscribe function. */
export function watchAsk(id: string, cb: (a: Ask | null) => void): () => void {
  let off = () => {};
  let stopped = false;
  user().then(() => {
    if (stopped) return;
    off = onSnapshot(doc(db, "asks", id), (s) => cb(s.exists() ? toAsk(s.data()) : null), () => cb(null));
  }).catch(() => cb(null));
  return () => { stopped = true; off(); };
}

export async function getAsk(id: string): Promise<Ask | null> {
  await user();
  try {
    const s = await getDoc(doc(db, "asks", id));
    return s.exists() ? toAsk(s.data()) : null;
  } catch {
    return null; // missing, expired (rules deny) or offline
  }
}

/** One answer per question (the rules refuse a second one). */
export async function answerAsk(id: string, answer: Answer, note: string): Promise<void> {
  await user();
  await updateDoc(doc(db, "asks", id), { answer, note: note.trim().slice(0, 300), answeredAt: serverTimestamp() });
}
