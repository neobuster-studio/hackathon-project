// Run: node tests/signals.test.mts
import assert from "node:assert/strict";
import { linkSignals, combineVerdict } from "../src/signals.ts";

const ids = (t: string) => linkSignals(t).map((s) => `${s.id}:${s.host}${s.brand ? ":" + s.brand : ""}`);

// Look-alikes, with and without a scheme
assert.deepEqual(ids("USPS: unpaid fee $1.99. Pay at usps-redeliver-help.com now"), ["lookalike:usps-redeliver-help.com:USPS"]);
assert.ok(ids("Verify: https://secure-paypal.account-check.top/login?id=9").includes("lookalike:secure-paypal.account-check.top:PayPal"));
assert.ok(ids("Verify: https://secure-paypal.account-check.top/login?id=9").includes("risky_tld:secure-paypal.account-check.top"));
assert.ok(ids("Vietcombank: tai khoan bi khoa, vao vietcombank-xacthuc.com").includes("lookalike:vietcombank-xacthuc.com:Vietcombank"));
assert.ok(ids("E-ZPass toll unpaid: https://e-zpass-toll.com/pay").some((x) => x.startsWith("lookalike:e-zpass-toll.com")));
assert.ok(ids("Log in at paypa1-help.com").includes("homoglyph:paypa1-help.com:PayPal"));

// Real company domains and lookalike-free text: no signals
assert.deepEqual(ids("Your USPS package arrives today. Track at https://tools.usps.com/go/TrackConfirmAction"), []);
assert.deepEqual(ids("Amazon: your order shipped. amazon.co.jp/orders"), []);
assert.deepEqual(ids("Your code is 482913. Don't share it. — Google"), []);
assert.deepEqual(ids("Fresh pineapple.com deals, see you at 11/28, price $1.99, e.g. Mr.Smith"), []);
assert.deepEqual(ids("Join our groups.io list or read upstream.dev"), []);
assert.deepEqual(ids("Mail me at an@example.com"), []);

// Other tricks
assert.ok(ids("Open http://192.168.10.5/bank now").includes("ip_link:192.168.10.5"));
assert.ok(ids("Go to https://apple.com@evil.example/login").some((x) => x.startsWith("userinfo:")));
assert.ok(ids("Check http://xn--pple-43d.com").some((x) => x.startsWith("punycode:")));
assert.ok(ids("Check аpple.com today").some((x) => x.startsWith("mixed_script:"))); // Cyrillic "а"
assert.deepEqual(ids("Details: bit.ly/3xYz"), ["shortener:bit.ly"]);
assert.deepEqual(ids("Win big at lucky-prize.xyz"), ["risky_tld:lucky-prize.xyz"]);
assert.deepEqual(ids("Xem tại ví-dụ.vn"), []); // Vietnamese accents are not a disguise

// Expanded brand table: real sites in many countries stay quiet…
for (const ok of [
  "https://www.google.de/maps", "https://accounts.google.com.vn", "https://www.amazon.co.uk/gp/your-account",
  "https://s3.amazonaws.com/x", "https://www.royalmail.com/track", "https://www.gov.uk/hmrc", "https://www.impots.gouv.fr",
  "https://www.correos.es", "https://www.sparkasse.de", "https://www.kuronekoyamato.co.jp", "https://www.sagawa-exp.co.jp",
  "https://www.post.japanpost.jp", "https://www.vietcombank.com.vn", "https://viettelpost.com.vn", "https://www.mbbank.com.vn",
  "https://www.t-mobile.com", "https://www.ezpassnj.com", "https://www.credit-agricole.fr", "https://mabanque.bnpparibas",
  "https://www.youtube.com/watch", "https://youtu.be/abc", "https://x.com/someone", "https://www.chase.com",
  "https://www.bankofamerica.com", "https://zalo.me/123", "https://www.dhl.de", "https://www.deutsche-bank.de",
]) assert.deepEqual(ids(ok).filter((x) => !x.startsWith("risky_tld")), [], `false alarm on ${ok}`);

// …and innocent words that only look like brands do not trigger.
for (const ok of ["applebees.com", "upstream.dev", "groups.io", "chasefield.org", "weather-outlook.com", "grabfood-recipes"]) {
  assert.ok(!ids(ok).some((x) => x.startsWith("lookalike") || x.startsWith("homoglyph")), `false alarm on ${ok}`);
}

// …while imitations across regions are caught, with readable names.
const caught: [string, string][] = [
  ["bankofamerica-alert.com", "Bank of America"], ["royalmail-redelivery.uk.com", "Royal Mail"], ["hmrc-refund.org.uk", "HMRC"],
  ["correos-envio.info", "Correos"], ["sparkasse-sicherheit.net", "Sparkasse"], ["laposte-colis.info", "La Poste"],
  ["sagawa-exp.top", "Sagawa Express"], ["smbc-card.co.jp.verify.top", "SMBC"], ["mbbank-hotro.com", "MB Bank"],
  ["vneid-capnhat.com", "VNeID"], ["evn-thanhtoan.vn", "EVN"], ["ezpass-toll.com", "E-ZPass"], ["amazon.tk", "Amazon"],
  ["appleid-verify.com", "Apple"], ["g00gle-security.com", "Google"],
];
for (const [host, name] of caught) {
  const s = linkSignals(`visit ${host} now`).find((x) => x.id === "lookalike" || x.id === "homoglyph");
  assert.equal(s?.brand, name, `missed ${host}`);
}

// Speed: a long message full of links still checks in well under a millisecond per run.
const long = Array.from({ length: 40 }, (_, i) => `see https://site${i}-paypal-help.top/x and bit.ly/a${i} and www.example${i}.com`).join(" ");
const t0 = performance.now();
for (let i = 0; i < 200; i++) linkSignals(long);
const per = (performance.now() - t0) / 200;
console.log(`linkSignals on a ${long.length}-char message with 120 links: ${per.toFixed(2)} ms per run`);
assert.ok(per < 50, "link check is too slow");

// Verdict combination: only raises Safe, never lowers anything
const strong = linkSignals("pay at usps-redeliver-help.com");
const weak = linkSignals("see bit.ly/x");
assert.deepEqual(combineVerdict("safe", strong), { verdict: "suspicious", raised: true });
assert.deepEqual(combineVerdict("safe", weak), { verdict: "safe", raised: false });
assert.deepEqual(combineVerdict("scam", []), { verdict: "scam", raised: false });
assert.deepEqual(combineVerdict("suspicious", strong), { verdict: "suspicious", raised: false });

console.log("signals tests passed");
