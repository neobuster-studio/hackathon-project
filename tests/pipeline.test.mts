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

// 4. Model entities never edit inside an existing placeholder, and implausible entities are dropped
{
  const r = applyEntities("Please call [PHONE_1] to confirm by 11/28. Your E-ZPass from Vietcombank. Hola mamá, Ngân hàng. Hi Linh Tran at 12 Nguyen Trai Street.", [
    { text: "PHONE_1", type: "ADDRESS" },
    { text: "E-ZPass", type: "ADDRESS" },
    { text: "Vietcombank", type: "ADDRESS" },
    { text: "mamá", type: "PERSON" },
    { text: "Ngân hàng", type: "PERSON" },
    { text: "Linh Tran", type: "PERSON" },
    { text: "12 Nguyen Trai Street", type: "ADDRESS" },
    { text: "11/28", type: "ADDRESS" },
  ], [{ kind: "PHONE", original: "+84 912 345 678", placeholder: "[PHONE_1]" }]);
  assert.ok(!r.text.includes("[["), "nested placeholder: " + r.text);
  assert.ok(r.text.includes("[PHONE_1]"), "existing placeholder damaged: " + r.text);
  for (const keep of ["E-ZPass", "Vietcombank", "mamá", "Ngân hàng", "11/28"]) assert.ok(r.text.includes(keep), `wrongly hidden "${keep}": ${r.text}`);
  for (const hide of ["Linh Tran", "12 Nguyen Trai Street"]) assert.ok(!r.text.includes(hide), `not hidden "${hide}": ${r.text}`);
  console.log("applyEntities guard:", r.text);
}
console.log("All pipeline guard checks passed.");

// 5. Scam kind: unknown values fall back to "other", known ones pass through
assert.equal(normalizeTriage({ verdict: "scam", confidence: 0.9, kind: "weird", red_flags: [], summary: "" }).kind, "other");
assert.equal(normalizeTriage({ verdict: "scam", confidence: 0.9, kind: "job", red_flags: [], summary: "" }).kind, "job");
console.log("All scam-kind checks passed.");

// 6. Leak blocker and local restore
{
  const { findLeaks, restorePlaceholders } = await import("../src/pipeline.ts");
  const reds = [
    { kind: "PHONE", original: "+84 912 345 678", placeholder: "[PHONE_1]" },
    { kind: "PERSON", original: "Linh Tran", placeholder: "[PERSON_1]" },
  ];
  assert.deepEqual(findLeaks("Hi [PERSON_1], call [PHONE_1]", reds), []);
  assert.deepEqual(findLeaks("Hi linh tran, call [PHONE_1]", reds), ["Linh Tran"]);
  assert.equal(restorePlaceholders("[PERSON_1] should not call [PHONE_1] or [EMAIL_9].", reds), "Linh Tran should not call +84 912 345 678 or [EMAIL_9].");
  console.log("All leak/restore checks passed.");
}

// Dates and times are not addresses (Gemini Nano once hid "2 Dec" in an appointment reminder as an address)
{
  const msg = "Your appointment is on Tuesday 2 Dec at 9:30, or December 3rd. Clinic at 12 Nguyen Trai Street. ngày 2 tháng 12";
  const r = applyEntities(msg, [
    { text: "2 Dec", type: "ADDRESS" },
    { text: "December 3rd", type: "ADDRESS" },
    { text: "9:30", type: "ADDRESS" },
    { text: "ngày 2 tháng 12", type: "ADDRESS" },
    { text: "12 Nguyen Trai Street", type: "ADDRESS" },
  ], []);
  assert.ok(r.text.includes("Tuesday 2 Dec at 9:30"), "date or time hidden as an address: " + r.text);
  assert.ok(r.text.includes("December 3rd"), r.text);
  assert.ok(r.text.includes("ngày 2 tháng 12"), r.text);
  assert.ok(r.text.includes("[ADDRESS_1]") && !r.text.includes("Nguyen Trai"), "a real address must still be hidden: " + r.text);
  console.log("Date-vs-address checks passed.");
}

// A brand is not a person (Gemini Nano once hid "Vietcombank" as a name, and the leak blocker then refused
// every message whose link contained "vietcombank").
{
  const r = applyEntities("Vietcombank: verify at vietcombank-xacthuc.com. Bank of America and Linh Tran.", [
    { text: "Vietcombank", type: "PERSON" },
    { text: "Bank of America", type: "PERSON" },
    { text: "Linh Tran", type: "PERSON" },
  ], []);
  assert.ok(r.text.startsWith("Vietcombank:"), r.text);
  assert.ok(r.text.includes("Bank of America"), r.text);
  assert.ok(r.text.includes("[PERSON_1]") && !r.text.includes("Linh Tran"), r.text);
  console.log("Brand-vs-person checks passed.");
}
