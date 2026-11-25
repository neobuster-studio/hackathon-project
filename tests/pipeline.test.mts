// Run: node tests/pipeline.test.mts
import assert from "node:assert/strict";
import { cleanFlags, normalizeTriage, applyEntities } from "../src/pipeline.ts";
import { redact } from "../src/redact.ts";

// 1. Filter red flags that are only placeholders (real Gemini Nano output from 2026-11-14)
const nano = [
  "URGENT", "bank account locked", "Call [PHONE_2]", "[PHONE_2]", "email [EMAIL_1]", "[EMAIL_1]",
  "OTP code [OTP_1]", "Verify here: https://secure-bank-verify.com/login[URL_QUERY_1]",
];
const cleaned = cleanFlags(nano);
console.log("cleanFlags:", cleaned);
assert.ok(!cleaned.some((f) => /\[[A-Z_]+_\d+\]/.test(f)), "placeholder left in a red flag");
assert.ok(!cleaned.includes("[PHONE_2]"));
assert.ok(cleaned.length >= 1 && cleaned.length <= 5);

// Dedupe
assert.deepEqual(
  cleanFlags(["Pressure to act immediately", "pressure to act immediately!", "Asks for a one-time code"]),
  ["Pressure to act immediately", "Asks for a one-time code"],
);

// 2. normalizeTriage tolerates bad data
const t = normalizeTriage({ verdict: "SCAM??", confidence: 7, red_flags: "x", summary: 1 });
assert.equal(t.verdict, "suspicious");
assert.equal(t.confidence, 1);
assert.deepEqual(t.red_flags, []);
assert.equal(t.summary, "");

// 3. applyEntities: verbatim entities only, longest first, no duplicate indices
const base = redact("Hi John Smith, your parcel to 12 Nguyen Trai Street, Hanoi is held. Call +84 912 345 678. - Nguyen Trai Post");
const out = applyEntities(base.text, [
  { text: "John Smith", type: "PERSON" },
  { text: "12 Nguyen Trai Street, Hanoi", type: "ADDRESS" },
  { text: "Nguyen Trai", type: "ADDRESS" },
  { text: "Jane Doe", type: "PERSON" },          // hallucinated → dropped
  { text: "[PHONE_1]", type: "PERSON" },         // placeholder → dropped
  { text: "Jo", type: "PERSON" },                // too short → dropped
], base.redactions);
console.log("applyEntities:", out.text);
assert.ok(!out.text.includes("John Smith"));
assert.ok(!out.text.includes("12 Nguyen Trai Street"));
assert.ok(out.text.includes("[PHONE_1]"));
assert.ok(!out.redactions.some((r) => r.original === "Jane Doe"));
assert.equal(new Set(out.redactions.map((r) => r.placeholder)).size, out.redactions.length, "duplicate placeholder");
console.log("All pipeline checks passed.");
