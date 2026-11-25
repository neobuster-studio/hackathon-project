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
console.log("All redaction checks passed.");
