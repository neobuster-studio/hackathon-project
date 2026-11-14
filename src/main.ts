// Trang thử luồng riêng tư (chưa phải giao diện sản phẩm — thiết kế UI làm sau).
import { InferenceMode, anyModel } from "./firebase";
import { analyzeLocally, analyzeInCloud, type LocalResult } from "./analyze";
import type { Redaction } from "./redact";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLTextAreaElement>("input");
const log = $<HTMLPreElement>("log");
const original = $<HTMLDivElement>("original");
const outgoing = $<HTMLDivElement>("outgoing");
const consentBox = $<HTMLDivElement>("consent");
const consentBtn = $<HTMLButtonElement>("btn-cloud");
const print = (s: string) => (log.textContent += s + "\n");

let current: LocalResult | null = null;

/** Hiển thị văn bản, tô đậm các đoạn khớp (dùng DOM, không innerHTML → không XSS). */
function renderMarked(el: HTMLElement, text: string, marks: string[], cls: string) {
  el.replaceChildren();
  const parts = marks.filter(Boolean).sort((a, b) => b.length - a.length).map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!parts.length) return void (el.textContent = text);
  for (const piece of text.split(new RegExp(`(${parts.join("|")})`, "g"))) {
    if (!piece) continue;
    if (marks.includes(piece)) {
      const m = document.createElement("mark");
      m.className = cls;
      m.textContent = piece;
      el.append(m);
    } else el.append(document.createTextNode(piece));
  }
}

$("btn-download").addEventListener("click", async () => {
  // Phải chạy sau thao tác người dùng (Chrome user activation)
  print("Initializing on-device model…");
  try {
    await anyModel(InferenceMode.PREFER_ON_DEVICE).initializeDeviceModel((v) => print(`  download: ${Math.round(v * 10000) / 100}%`));
    print("On-device model ready.");
  } catch (e) {
    print("Could not initialize on-device model: " + String(e));
  }
});

$("btn-check").addEventListener("click", async () => {
  log.textContent = "";
  consentBox.hidden = true;
  print("Checking privately on this device…");
  current = await analyzeLocally(input.value);
  const r = current;
  renderMarked(original, r.original, r.redactions.map((x: Redaction) => x.original), "hidden-data");
  renderMarked(outgoing, r.redacted, r.redactions.map((x: Redaction) => x.placeholder), "placeholder");
  print(`Device model: ${r.deviceStatus} · privacy layers: ${r.privacyLayers} · hidden items: ${r.redactions.length}`);
  for (const x of r.redactions) print(`  ${x.placeholder} ← ${x.kind}`);
  if (r.triage) {
    print(`\nLocal verdict (${r.triage.source}, ${r.triage.ms} ms): ${r.triage.verdict.toUpperCase()} (${Math.round(r.triage.confidence * 100)}%)`);
    r.triage.red_flags.forEach((f) => print("  • " + f));
    print("  " + r.triage.summary);
  }
  r.notes.forEach((n) => print("NOTE: " + n));
  consentBox.hidden = false;
});

consentBtn.addEventListener("click", async () => {
  if (!current) return;
  consentBtn.disabled = true;
  print("\nSending ONLY the redacted text (right column) to the cloud…");
  try {
    const c = await analyzeInCloud(current.redacted);
    print(`Cloud verdict (${c.source}, ${c.ms} ms): ${c.verdict.toUpperCase()} (${Math.round(c.confidence * 100)}%)`);
    c.red_flags.forEach((f) => print("  • " + f));
    print("  " + c.summary);
  } catch (e) {
    print("Cloud analysis failed: " + String(e));
  } finally {
    consentBtn.disabled = false;
  }
});
