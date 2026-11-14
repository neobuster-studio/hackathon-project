// Logic thuần (không gọi Firebase) — test được bằng Node.
import type { Redaction } from "./redact";

export type Verdict = "safe" | "suspicious" | "scam";

export interface Triage {
  verdict: Verdict;
  confidence: number;
  red_flags: string[];
  summary: string;
}

const PLACEHOLDER = /\[[A-Z_]+_\d+\]/g;

export const TRIAGE_PROMPT = (text: string) =>
  `You are a scam-detection assistant. Analyze the MESSAGE.\n` +
  `Tokens in square brackets such as [PHONE_1] or [EMAIL_1] replace personal data that was hidden for privacy. ` +
  `They are NOT red flags. Describe behaviour instead.\n` +
  `Example: for "Call [PHONE_1] now or your account closes" a good red flag is "Pressure to call an unknown number immediately", ` +
  `NOT "[PHONE_1]".\n` +
  `Return JSON: verdict (safe|suspicious|scam), confidence (0-1), red_flags (max 5 short phrases), summary (one sentence).\n\n` +
  `MESSAGE:\n"""\n${text}\n"""`;

export const ENTITY_PROMPT = (text: string) =>
  `List personal names of people and street addresses that appear verbatim in the TEXT. ` +
  `Copy each one exactly as written. Ignore company names, brands, websites and anything inside square brackets. ` +
  `Return JSON {"entities":[{"text":"...","type":"PERSON"|"ADDRESS"}]}. Return an empty list if there are none.\n\n` +
  `TEXT:\n"""\n${text}\n"""`;

export const ENTITY_SCHEMA = {
  type: "object",
  properties: {
    entities: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          type: { type: "string", enum: ["PERSON", "ADDRESS"] },
        },
        required: ["text", "type"],
      },
    },
  },
  required: ["entities"],
};

const DESCRIBE: Record<string, string> = {
  PHONE: "a phone number", EMAIL: "an email address", OTP: "a one-time code", CARD: "a card number",
  IBAN: "a bank account", ACCOUNT: "an account number", NUMBER: "an account number", PERSON: "a person's name", ADDRESS: "an address",
  URL_QUERY: "",
};

/** Thay ô che bằng cụm mô tả, bỏ red flag chỉ gồm ô che, gộp trùng, tối đa 5. */
export function cleanFlags(flags: unknown): string[] {
  if (!Array.isArray(flags)) return [];
  const out: string[] = [];
  const seen: string[] = [];
  for (const f of flags) {
    if (typeof f !== "string") continue;
    const bare = f.replace(PLACEHOLDER, "").replace(/[^\p{L}\p{N}]+/gu, "");
    if (!bare) continue; // chỉ là ô che
    const s = f
      .replace(PLACEHOLDER, (ph) => DESCRIBE[ph.slice(1, ph.lastIndexOf("_"))] ?? "personal data")
      .replace(/\s{2,}/g, " ")
      .trim();
    const key = s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (seen.some((k) => k === key || k.includes(key) || key.includes(k))) continue;
    seen.push(key);
    out.push(s);
    if (out.length === 5) break;
  }
  return out;
}

export function normalizeTriage(raw: unknown): Triage {
  const r = (raw ?? {}) as Partial<Triage>;
  const verdict: Verdict = r.verdict === "safe" || r.verdict === "scam" ? r.verdict : "suspicious";
  const c = Number(r.confidence);
  return {
    verdict,
    confidence: Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 0.5,
    red_flags: cleanFlags(r.red_flags),
    summary: typeof r.summary === "string" ? r.summary.trim() : "",
  };
}

/**
 * Áp kết quả model (lớp 2) lên văn bản đã che bằng regex.
 * Chỉ nhận thực thể xuất hiện NGUYÊN VĂN trong văn bản (chống model bịa), dài ≥ 3 ký tự, không chứa ô che.
 */
export function applyEntities(
  text: string,
  entities: unknown,
  existing: Redaction[],
): { text: string; redactions: Redaction[] } {
  const redactions = [...existing];
  if (!Array.isArray(entities)) return { text, redactions };
  const counters: Record<string, number> = {};
  for (const r of existing) counters[r.kind] = Math.max(counters[r.kind] ?? 0, Number(r.placeholder.match(/_(\d+)\]$/)?.[1] ?? 0));
  // dài trước để "12 Nguyen Trai Street" được che trước "Nguyen Trai"
  const list = entities
    .filter((e): e is { text: string; type: string } => !!e && typeof e.text === "string" && typeof e.type === "string")
    .map((e) => ({ text: e.text.trim(), kind: e.type === "ADDRESS" ? "ADDRESS" : "PERSON" }))
    .filter((e) => e.text.length >= 3 && !PLACEHOLDER.test(e.text) && text.includes(e.text))
    .sort((a, b) => b.text.length - a.text.length);
  PLACEHOLDER.lastIndex = 0;
  for (const e of list) {
    if (!text.includes(e.text)) continue; // đã bị che bởi thực thể dài hơn
    const n = (counters[e.kind] = (counters[e.kind] ?? 0) + 1);
    const placeholder = `[${e.kind}_${n}]`;
    text = text.split(e.text).join(placeholder);
    redactions.push({ kind: e.kind, original: e.text, placeholder });
  }
  return { text, redactions };
}
