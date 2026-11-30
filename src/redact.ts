// Layer 1 of the privacy gate: runs on every device, no model needed.
// Hides easily recognisable sensitive patterns before anything leaves the device.

export interface Redaction {
  kind: string;
  original: string;
  placeholder: string;
}

export interface RedactResult {
  text: string;
  redactions: Redaction[];
}

// Order matters: specific patterns first, generic ones last.
const RULES: { kind: string; re: RegExp }[] = [
  { kind: "EMAIL", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // URLs with query params (often tokens/session ids) — keep the domain, hide the query
  // (capture groups, not lookbehind: lookbehind is a SyntaxError on Safari < 16.4 and blanks the whole page)
  { kind: "URL_QUERY", re: /(https?:\/\/[^\s?#]+)(\?[^\s#]+)/g },
  { kind: "IBAN", re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g },
  // Card numbers: 4 groups of 4 digits (space/dash separated) or 15–16 consecutive digits
  { kind: "CARD", re: /\b(?:\d{4}[ -]){3}\d{4}\b|\b\d{15,16}\b/g },
  // OTP / verification codes next to a keyword. The digits must stand alone: "the code we sent to 0912 345 678"
  // is a phone number, and taking only "0912" as a code used to leave "345 678" visible.
  { kind: "OTP", re: /\b(?:otp|code|pin|passcode|verification)\b[^\d\n]{0,20}(\d{4,8})\b(?![ .-]?\d)/gi },
  // International or local phone numbers (≥ 9 digits).
  // The second form is a short local number with a separator, e.g. 555-0142 (bare 7-digit runs stay: often amounts).
  { kind: "PHONE", re: /(?:\+\d{1,3}[ .-]?)?(?:\(?\d{2,4}\)?[ .-]?){2,4}\d{3,4}\b|\b\d{3}[-.]\d{4}\b/g },
  // Remaining long digit runs (account numbers, national ID/SSN…)
  { kind: "NUMBER", re: /\b\d{8,}\b/g },
];

export function redact(input: string): RedactResult {
  const redactions: Redaction[] = [];
  const counters: Record<string, number> = {};
  let text = input;
  for (const { kind, re } of RULES) {
    text = text.replace(re, (match: string, ...args: unknown[]) => {
      const group1 = typeof args[0] === "string" ? args[0] : undefined;
      const offset = args.find((a) => typeof a === "number") as number;
      const whole = args.find((a, i) => typeof a === "string" && i > 0 && a.length >= match.length) as string | undefined;
      if (match.startsWith("[") && match.endsWith("]")) return match;
      // The PHONE regex can swallow short dates: skip if < 9 digits, except the short local form "555-0142"
      const shortLocal = kind === "PHONE" && /^\d{3}[-.]\d{4}$/.test(match);
      if ((kind === "PHONE" || kind === "NUMBER") && !shortLocal && match.replace(/\D/g, "").length < 9) return match;
      // Context: digits after "account / acct / card / iban" are an account number, not a phone number
      let k = kind;
      if ((kind === "PHONE" || kind === "NUMBER") && whole !== undefined) {
        const before = whole.slice(Math.max(0, offset - 24), offset).toLowerCase();
        if (/\b(account|acct|a\/c|card|iban)\b[^\n]{0,12}$/.test(before)) k = "ACCOUNT";
      }
      const n = (counters[k] = (counters[k] ?? 0) + 1);
      const placeholder = `[${k}_${n}]`;
      if (kind === "URL_QUERY") {
        const query = args[1] as string;
        redactions.push({ kind, original: query, placeholder });
        return group1 + placeholder;
      }
      if (kind === "OTP" && group1) {
        redactions.push({ kind, original: group1, placeholder });
        return match.replace(group1, placeholder);
      }
      redactions.push({ kind: k, original: match, placeholder });
      return placeholder;
    });
  }
  return { text, redactions };
}
