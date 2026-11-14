// Chạy: node tests/pipeline.test.mts
import assert from "node:assert/strict";
import { cleanFlags, normalizeTriage, applyEntities } from "../src/pipeline.ts";
import { redact } from "../src/redact.ts";

// 1. Lọc red flag là ô che (lấy đúng output Nano thật ngày 2026-11-14)
const nano = [
  "URGENT", "bank account locked", "Call [PHONE_2]", "[PHONE_2]", "email [EMAIL_1]", "[EMAIL_1]",
  "OTP code [OTP_1]", "Verify here: https://secure-bank-verify.com/login[URL_QUERY_1]",
];
const cleaned = cleanFlags(nano);
console.log("cleanFlags:", cleaned);
assert.ok(!cleaned.some((f) => /\[[A-Z_]+_\d+\]/.test(f)), "còn ô che trong red flag");
assert.ok(!cleaned.includes("[PHONE_2]"));
assert.ok(cleaned.length >= 1 && cleaned.length <= 5);

// Gộp trùng
assert.deepEqual(
  cleanFlags(["Pressure to act immediately", "pressure to act immediately!", "Asks for a one-time code"]),
  ["Pressure to act immediately", "Asks for a one-time code"],
);

// 2. normalizeTriage chịu được dữ liệu xấu
const t = normalizeTriage({ verdict: "SCAM??", confidence: 7, red_flags: "x", summary: 1 });
assert.equal(t.verdict, "suspicious");
assert.equal(t.confidence, 1);
assert.deepEqual(t.red_flags, []);
assert.equal(t.summary, "");

// 3. applyEntities: chỉ nhận thực thể có nguyên văn, dài trước ngắn sau, không trùng số thứ tự
const base = redact("Hi John Smith, your parcel to 12 Nguyen Trai Street, Hanoi is held. Call +84 912 345 678. - Nguyen Trai Post");
const out = applyEntities(base.text, [
  { text: "John Smith", type: "PERSON" },
  { text: "12 Nguyen Trai Street, Hanoi", type: "ADDRESS" },
  { text: "Nguyen Trai", type: "ADDRESS" },
  { text: "Jane Doe", type: "PERSON" },          // bịa → bỏ
  { text: "[PHONE_1]", type: "PERSON" },         // ô che → bỏ
  { text: "Jo", type: "PERSON" },                // quá ngắn → bỏ
], base.redactions);
console.log("applyEntities:", out.text);
assert.ok(!out.text.includes("John Smith"));
assert.ok(!out.text.includes("12 Nguyen Trai Street"));
assert.ok(out.text.includes("[PHONE_1]"));
assert.ok(!out.redactions.some((r) => r.original === "Jane Doe"));
assert.equal(new Set(out.redactions.map((r) => r.placeholder)).size, out.redactions.length, "trùng placeholder");
console.log("Tất cả kiểm tra pipeline đều qua.");
