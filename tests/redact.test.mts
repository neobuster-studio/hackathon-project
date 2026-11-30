// Run: node tests/redact.test.mts  (Node ≥ 23 strips TypeScript types natively)
import assert from "node:assert/strict";
import { redact } from "../src/redact.ts";

function check(input: string, mustHide: string[], mustKeep: string[]) {
  const r = redact(input);
  for (const s of mustHide) assert.ok(!r.text.includes(s), `not hidden "${s}" in: ${r.text}`);
  for (const s of mustKeep) assert.ok(r.text.includes(s), `wrongly hidden "${s}" in: ${r.text}`);
  console.log("OK:", r.text);
}

check(
  "URGENT: Your bank account 0123456789012 has been locked. Call +84 912 345 678 or email support@secure-bank-verify.com now. Your OTP code is 482913. Verify here: https://secure-bank-verify.com/login?session=abc123token",
  ["0123456789012", "912 345 678", "support@secure-bank-verify.com", "482913", "abc123token"],
  ["URGENT", "https://secure-bank-verify.com/login"],
);
check(
  "Card 4111 1111 1111 1111 exp 12/27. Meeting on 2026-11-14 at 10:30, room 204.",
  ["4111 1111 1111 1111"],
  ["2026-11-14", "10:30", "room 204", "12/27"],
);
check(
  "Your package 12345 ships on 14/11/2026. Price $1,299.99. Call 0912.345.678",
  ["0912.345.678"],
  ["12345", "14/11/2026", "$1,299.99"],
);
check("IBAN DE89 3704 0044 0532 0130 00 please transfer today", ["3704 0044", " 00 "], ["please transfer today"]);
{
  const r = redact("Your bank account 0123456789012 is locked. Call +84 912 345 678 or 0912345678.");
  const kinds = r.redactions.map((x) => x.kind);
  assert.ok(r.text.includes("[ACCOUNT_1]"), "account number must be labelled ACCOUNT: " + r.text);
  assert.equal(kinds.filter((k) => k === "PHONE").length, 2, "2 phone numbers: " + r.text);
  console.log("OK:", r.text);
}
// URL query is hidden, domain kept
{
  const r = redact("Verify at https://secure-bank.example/login?session=abc123&uid=42 today");
  assert.ok(r.text.includes("https://secure-bank.example/login[URL_QUERY_1]"), "URL query: " + r.text);
  assert.ok(!r.text.includes("abc123"), "URL token leaked: " + r.text);
  assert.equal(r.redactions.find((x) => x.kind === "URL_QUERY")?.original, "?session=abc123&uid=42");
}
// No regex lookbehind anywhere in src/ (Safari < 16.4 can't parse it, and the whole page goes blank)
{
  const fs = await import("node:fs");
  const dir = new URL("../src/", import.meta.url);
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".ts"));
  for (const f of files) {
    const src = fs.readFileSync(new URL(String(f).replaceAll("\\", "/"), dir), "utf8");
    assert.ok(!src.includes("(?<=") && !src.includes("(?<!"), "lookbehind found in src/" + f);
  }
}
console.log("All redaction checks passed.");

// Short local numbers with a separator are phone numbers; dates and prices are not.
{
  const { redact } = await import("../src/redact.ts");
  const a = redact("Reply to 555-0142 now").text;
  if (!a.includes("[PHONE_1]")) throw new Error("555-0142 not hidden: " + a);
  const b = redact("fee of $1.99 on 11/28 at 9:30, 2026-11-28").text;
  if (b.includes("[")) throw new Error("date or price hidden: " + b);
  console.log("Short phone checks passed.");
}

// A phone number right after the word "code" is a phone number, not a code followed by leftover digits.
{
  const { redact } = await import("../src/redact.ts");
  const r = redact("Verify now and enter the code we sent to 0912 345 678.").text;
  if (/\d{3}/.test(r)) throw new Error("digits left visible: " + r);
  const otp = redact("Your OTP code is 482913. Don't share it.").text;
  if (!otp.includes("[OTP_1]")) throw new Error("OTP not hidden: " + otp);
  console.log("Code-vs-phone checks passed.");
}
