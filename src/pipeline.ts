// Pure logic (no Firebase calls) — testable in Node.
import type { Redaction } from "./redact";

export type Verdict = "safe" | "suspicious" | "scam";
export const KINDS = ["bank", "bill", "delivery", "family", "job", "investment", "prize", "tech_support", "romance", "other"] as const;
export type ScamKind = (typeof KINDS)[number];

export interface Triage {
  verdict: Verdict;
  confidence: number;
  /** what the message pretends to be; picks the advice shown to the user */
  kind: ScamKind;
  red_flags: string[];
  summary: string;
}

const PLACEHOLDER = /\[[A-Z_]+_\d+\]/g;

export const TRIAGE_PROMPT = (text: string, outLang = "English") =>
  `You are a scam-detection assistant. Analyze the MESSAGE.\n` +
  `Tokens in square brackets such as [PHONE_1] or [EMAIL_1] replace personal data that was hidden for privacy. ` +
  `They are NOT red flags. Describe behaviour instead.\n` +
  `Example: for "Call [PHONE_1] now or your account closes" a good red flag is "Pressure to call an unknown number immediately", ` +
  `NOT "[PHONE_1]".\n` +
  `In the summary, refer to a hidden detail by its token when it helps the reader act, e.g. "Do not call [PHONE_1]".\n` +
  `Rules:\n` +
  `- A message that only delivers a one-time code and warns not to share it, without asking you to reply with it, call, click or pay, is a normal security message: safe.\n` +
  `- Routine notices (shipping, appointments, receipts) that ask for nothing unusual are safe, even with numbers or a link to the company's own app.\n` +
  `- Job offers with high pay for little work, or that move you to WhatsApp or Telegram, are scams.\n` +
  `- Someone claiming to be family or a friend on a new number who asks for money is a scam.\n` +
  `- Demands for codes, passwords, payment, gift cards or crypto, threats of closure or fines, and look-alike links are scams.\n` +
  `Return JSON: verdict (safe|suspicious|scam), confidence (0-1), kind (${KINDS.join("|")}), ` +
  `red_flags (max 5 short phrases naming warning signs; an empty list if safe), summary (one sentence).\n` +
  `Write red_flags and summary in ${outLang}; keep the JSON keys and the verdict and kind values in English.\n\n` +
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

/** Replace placeholders with descriptive phrases, drop red flags that are only placeholders, dedupe, max 5. */
export function cleanFlags(flags: unknown): string[] {
  if (!Array.isArray(flags)) return [];
  const out: string[] = [];
  const seen: string[] = [];
  for (const f of flags) {
    if (typeof f !== "string") continue;
    const bare = f.replace(PLACEHOLDER, "").replace(/[^\p{L}\p{N}]+/gu, "");
    if (!bare) continue; // placeholder only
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
    kind: (KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as ScamKind) : "other",
    red_flags: cleanFlags(r.red_flags),
    summary: typeof r.summary === "string" ? r.summary.trim() : "",
  };
}

/**
 * Apply the model's (layer 2) entities to the regex-redacted text.
 * Only accepts entities that appear VERBATIM in the text (guards against hallucination), ≥ 3 chars, no placeholders.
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
  // longest first so "12 Nguyen Trai Street" is hidden before "Nguyen Trai"
  const list = entities
    .filter((e): e is { text: string; type: string } => !!e && typeof e.text === "string" && typeof e.type === "string")
    .map((e) => ({ text: e.text.trim(), kind: e.type === "ADDRESS" ? "ADDRESS" : "PERSON" }))
    .filter((e) => e.text.length >= 3 && !/[[\]]/.test(e.text) && plausible(e) && countOutside(text, e.text) > 0)
    .sort((a, b) => b.text.length - a.text.length);
  for (const e of list) {
    if (countOutside(text, e.text) === 0) continue; // already hidden by a longer entity
    const n = (counters[e.kind] = (counters[e.kind] ?? 0) + 1);
    const placeholder = `[${e.kind}_${n}]`;
    text = replaceOutside(text, e.text, placeholder);
    redactions.push({ kind: e.kind, original: e.text, placeholder });
  }
  return { text, redactions };
}

// Split into [plain, placeholder, plain, ...]: odd indices are existing placeholders and are never touched,
// so a model entity like "PHONE_1" can't turn "[PHONE_1]" into "[[ADDRESS_1]]".
const PH_SPLIT = /(\[[A-Z_]+_\d+\])/;
function countOutside(text: string, needle: string): number {
  return text.split(PH_SPLIT).filter((part, i) => i % 2 === 0 && part.includes(needle)).length;
}
function replaceOutside(text: string, needle: string, rep: string): string {
  return text.split(PH_SPLIT).map((part, i) => (i % 2 === 0 ? part.split(needle).join(rep) : part)).join("");
}

// Gemini Nano sometimes labels brands ("E-ZPass", "Vietcombank") as addresses and common nouns as names.
// Keep only entities that look like what they claim to be.
// Unicode-aware word edges (\b fails on "đường"); no lookbehind, which old Safari can't parse.
const STREET = /(?:^|[^\p{L}])(street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way|apt|suite|floor|calle|avenida|rue|straße|strasse|weg|platz|đường|phố|ngõ|ngách)(?![\p{L}])|丁目|番地/iu;
function plausible(e: { text: string; kind: string }): boolean {
  // ADDRESS: a street word, or a number together with a name ("12 Nguyen Trai"); a bare date like "11/28" is not one
  if (e.kind === "ADDRESS") return STREET.test(e.text) || (/\d/.test(e.text) && /\p{L}{2,}/u.test(e.text));
  // PERSON: every word capitalised (Linh Tran, Anna Lee); rejects "mamá", "Ngân hàng", "PHONE_1"
  const words = e.text.split(/\s+/).filter(Boolean);
  return words.length <= 5 && words.every((w) => /^\p{Lu}[\p{Ll}'’.-]*$/u.test(w) || /^\p{Lu}\.?$/u.test(w));
}

/**
 * Leak blocker, run right before anything is sent: every hidden original (≥ 3 chars) must be gone from the outgoing text.
 * Returns the originals that are still present; the caller refuses to send if the list is not empty.
 */
export function findLeaks(outgoing: string, redactions: Redaction[]): string[] {
  const low = outgoing.toLowerCase();
  return [...new Set(redactions.map((r) => r.original.trim()).filter((o) => o.length >= 3 && low.includes(o.toLowerCase())))];
}

/** Put the real details back into a cloud answer, on this device only. Unknown placeholders are left as they are. */
export function restorePlaceholders(text: string, redactions: Redaction[]): string {
  const map = new Map(redactions.map((r) => [r.placeholder, r.original]));
  return text.replace(/\[[A-Z_]+_\d+\]/g, (ph) => map.get(ph) ?? ph);
}
