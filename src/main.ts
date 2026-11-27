// Second Look — main screen. One question: "Is this message safe?"
import "./styles/app.css";
import { InferenceMode, anyModel, deviceModelStatus } from "./firebase";
import { analyzeLocally, analyzeInCloud, warmUpDevice, warmUpOcr, readScreenshot, LeakBlocked, type LocalResult, type Step } from "./analyze";
import { restorePlaceholders } from "./pipeline";
import type { Triage } from "./pipeline";
import { tr, lang, LANGS, setLang, type Lang } from "./i18n";
import { ANSWERS, PRODUCT, SAMPLES, ADVICE, SCAM_ADVICE, STEP_TEXT, COLD_START_HINT, VERDICT_WORD, FAMILY, FAMILY_LABEL, SIGNAL_TEXT } from "./ui/content";
import { combineVerdict, type Signal } from "./signals";
import { LOGO, DEVICE, CLOUD, ARROW, SHIELD } from "./ui/icons";
import { loadSettings, settings, applyThresholds } from "./cloud";
const historyApi = () => import("./history");
const askApi = () => import("./ask");

type Fam = "contact" | "identity" | "money";
const app = document.getElementById("app")!;
document.title = `${PRODUCT.name} · ${tr(PRODUCT.tagline)}`;
const LANG_OPTIONS = (Object.keys(LANGS) as Lang[]).map((l) => `<option value="${l}"${l === lang ? " selected" : ""}>${LANGS[l]}</option>`).join("");

// ---------- static frame (icons are trusted constants; user text is only ever set via textContent) ----------
app.innerHTML = `
<div class="shell">
  <header class="topbar">
    <div class="wordmark">${LOGO}<span>${PRODUCT.name}</span><small>${tr(PRODUCT.tagline)}</small></div>
    <div class="top-actions">
      <label class="lang-pick"><span class="visually-hidden">${tr("Language")}</span><select id="lang">${LANG_OPTIONS}</select></label>
      <span class="device-status" id="device-status" data-state="checking"><span class="dot"></span><span id="device-text">${tr("Checking on-device AI…")}</span>
        <button class="linkish" id="device-enable" hidden>${tr("Turn on")}</button></span>
      <div class="segmented" role="group" aria-label="${tr("View")}">
        <button type="button" data-mode="simple" aria-pressed="true">${tr("Simple")}</button>
        <button type="button" data-mode="detailed" aria-pressed="false">${tr("Detailed")}</button>
      </div>
    </div>
  </header>

  <main>
    <div class="title-row">
      <h1>${tr("Is this message safe?")}</h1>
      <p class="lede">${tr("Paste a text, email or link. It's checked on this device, and nothing leaves it unless you say so.")}</p>
    </div>

    <div class="grid">
      <section class="card span-7 input-card" aria-labelledby="in-h">
        <h2 id="in-h" class="visually-hidden">${tr("Message to check")}</h2>
        <div class="input-tabs" role="tablist" aria-label="${tr("How to add the message")}">
          <button type="button" role="tab" id="tab-text" aria-selected="true" aria-controls="pane-text">${tr("Type or paste text")}</button>
          <button type="button" role="tab" id="tab-shot" aria-selected="false" aria-controls="pane-shot">${tr("Screenshot")}</button>
        </div>
        <div id="pane-text" role="tabpanel" aria-labelledby="tab-text" class="pane">
          <label class="field-label" for="msg">${tr("The message")}</label>
          <textarea id="msg" placeholder="${tr("Paste or type the message here")}"></textarea>
          <p class="hint" id="ocr-note" hidden></p>
        </div>
        <div id="pane-shot" role="tabpanel" aria-labelledby="tab-shot" class="pane" hidden>
          <div class="dropzone" id="dropzone">
            <img id="shot-preview" alt="${tr("Your screenshot")}" hidden />
            <div id="shot-empty">
              <p class="drop-title">${tr("Add a screenshot of the message")}</p>
              <p class="hint">${tr("Choose a file, take a photo, paste it (Ctrl+V) or drag it here.")}</p>
              <label class="btn btn-secondary file-btn">${tr("Choose screenshot")}<input type="file" id="shot-file" accept="image/png,image/jpeg,image/webp" /></label>
            </div>
            <button type="button" class="linkish" id="shot-remove" hidden>${tr("Remove screenshot")}</button>
          </div>
          <p class="hint" id="shot-hint">${tr("Read on this device by Gemini Nano. The image is never uploaded or stored.")}</p>
        </div>
        <div class="samples"><span>${tr("Or try an example:")}</span></div>
        <div class="actions">
          <button class="btn btn-primary" id="check" type="button">${SHIELD}${tr("Check privately")}</button>
          <span class="hint" id="check-hint">${tr("Runs on this device.")}</span>
        </div>
      </section>

      <section class="card verdict span-5" id="verdict" aria-live="polite" aria-labelledby="v-h">
        <div class="verdict-head">
          <div class="light" aria-hidden="true"><i></i><i></i><i></i></div>
          <h2 id="v-h" class="verdict-word">${tr("No message checked yet")}</h2>
          <p class="verdict-advice" id="v-advice">${tr("Paste a message or pick an example, then press Check privately.")}</p>
        </div>
        <div class="verdict-body" id="v-body">
          <h3>${tr("What we look for")}</h3>
          <ul class="reasons">
            <li>${tr("Pressure to act right now")}</li>
            <li>${tr("Requests for codes, passwords or payment")}</li>
            <li>${tr("Links that imitate a real company")}</li>
            <li>${tr("Someone claiming to be family with a new number")}</li>
          </ul>
          <p class="privacy-promise">${tr("Your message is never stored, and the cloud only ever sees the hidden version.")}</p>
        </div>
        <div class="ask-box" id="ask-box" hidden>
          <button class="btn btn-secondary" id="ask-family" type="button">${tr("Ask someone you trust")}</button>
          <p class="hint" id="ask-status">${tr("Send a family member or friend a link to the hidden version. They can answer in one tap.")}</p>
          <div class="ask-link" id="ask-link" hidden><input id="ask-url" readonly aria-label="${tr("Link to share")}" /><button class="linkish" id="ask-copy" type="button">${tr("Copy link")}</button></div>
        </div>
      </section>

      <section class="card border-card span-12" aria-labelledby="b-h">
        <div class="border-head">
          <h2 id="b-h">${tr("What stays here, and what could leave")}</h2>
          <p class="sub" id="b-sub">${tr("Personal details are hidden on this device before anything can be sent.")}</p>
        </div>
        <div class="sides">
          <div class="side"><h3>${DEVICE}${tr("Stays on this device")}</h3><div class="text" id="side-device"><span class="empty-note">${tr("Your message will appear here.")}</span></div></div>
          <div class="line" aria-hidden="true"></div>
          <div class="side"><h3>${CLOUD}${tr("Would be sent if you ask")}</h3><div class="text" id="side-cloud"><span class="empty-note">${tr("The hidden version will appear here.")}</span></div></div>
        </div>
        <div class="crossing">
          <div>
            <div class="hint" id="cross-note">${tr("Nothing has been sent.")}</div>
            <div class="legend detailed-only" id="legend"></div>
          </div>
          <button class="btn btn-secondary" id="ask-cloud" type="button" disabled>${tr("Ask the cloud for a deeper explanation")} ${ARROW}</button>
        </div>
        <div class="receipt detailed-only" id="receipt" hidden>
          <h3>${tr("Privacy receipt")}</h3>
          <ol id="receipt-list"></ol>
        </div>
      </section>

      <section class="card span-12" aria-labelledby="h-h">
        <div class="history-head">
          <div>
            <h2 id="h-h">${tr("History")}</h2>
            <p class="sub">${tr("Off unless you turn it on. Only the hidden version is kept, never your original message.")}</p>
          </div>
          <label class="switch"><input type="checkbox" id="keep-history" /><span>${tr("Keep a history of my checks")}</span></label>
        </div>
        <div id="history-body"><p class="empty-note">${tr("History is off.")}</p></div>
      </section>

      <section class="card span-12" id="cloud-card" aria-live="polite" aria-labelledby="c-h" hidden>
        <h2 id="c-h">${tr("Deeper explanation")}</h2>
        <p class="sub" id="c-sub"></p>
        <div class="cloud-result" id="c-body"></div>
      </section>
    </div>
  </main>
</div>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const msg = $<HTMLTextAreaElement>("msg");
const checkBtn = $<HTMLButtonElement>("check");
const askBtn = $<HTMLButtonElement>("ask-cloud");
let current: LocalResult | null = null;

$<HTMLSelectElement>("lang").addEventListener("change", (e) => setLang((e.target as HTMLSelectElement).value as Lang));

// ---------- mode ----------
function setMode(mode: "simple" | "detailed") {
  document.body.dataset.mode = mode;
  document.querySelectorAll<HTMLButtonElement>(".segmented button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  try { localStorage.setItem("sl-mode", mode); } catch { /* storage may be blocked */ }
}
document.querySelectorAll<HTMLButtonElement>(".segmented button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode as "simple" | "detailed")));
let saved: string | null = null;
try { saved = localStorage.getItem("sl-mode"); } catch { /* ignore */ }
setMode(saved === "detailed" ? "detailed" : "simple");

// ---------- samples ----------
const samplesEl = app.querySelector(".samples")!;
for (const s of SAMPLES) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip-btn";
  b.textContent = s.label;
  b.addEventListener("click", () => { setInput("text"); $("ocr-note").hidden = true; msg.value = s.text; msg.focus(); warmUpDevice(); });
  samplesEl.append(b);
}

// Warm up the model when the user starts typing / pasting (a user gesture allows model initialisation)
msg.addEventListener("focus", () => { warmUpDevice(); }, { once: true });

// ---------- input: text or screenshot ----------
let inputMode: "text" | "shot" = "text";
let shot: Blob | null = null;
let shotUrl = "";
function setInput(mode: "text" | "shot") {
  inputMode = mode;
  $("tab-text").setAttribute("aria-selected", String(mode === "text"));
  $("tab-shot").setAttribute("aria-selected", String(mode === "shot"));
  $("pane-text").hidden = mode !== "text";
  $("pane-shot").hidden = mode !== "shot";
}
$("tab-text").addEventListener("click", () => setInput("text"));
$("tab-shot").addEventListener("click", () => setInput("shot"));

function setShot(file: Blob | null) {
  if (shotUrl) URL.revokeObjectURL(shotUrl);
  shot = file;
  shotUrl = file ? URL.createObjectURL(file) : "";
  const img = $<HTMLImageElement>("shot-preview");
  img.hidden = !file;
  if (file) img.src = shotUrl; else img.removeAttribute("src");
  $("shot-empty").hidden = !!file;
  $("shot-remove").hidden = !file;
  $<HTMLInputElement>("shot-file").value = "";
  if (file) { setInput("shot"); warmUpDevice(); warmUpOcr().catch(() => undefined); }
}
const isImage = (f: File | null | undefined): f is File => !!f && /^image\/(png|jpeg|webp)$/.test(f.type);
$<HTMLInputElement>("shot-file").addEventListener("change", (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (isImage(f)) setShot(f);
});
$("shot-remove").addEventListener("click", () => setShot(null));
// Paste a screenshot anywhere on the page
document.addEventListener("paste", (e) => {
  const f = [...(e.clipboardData?.files ?? [])].find(isImage);
  if (f) { e.preventDefault(); setShot(f); }
});
const dz = $("dropzone");
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("over"); });
dz.addEventListener("dragleave", () => dz.classList.remove("over"));
dz.addEventListener("drop", (e) => {
  e.preventDefault();
  dz.classList.remove("over");
  const f = [...(e.dataTransfer?.files ?? [])].find(isImage);
  if (f) setShot(f);
});

// ---------- on-device status ----------
async function refreshDevice() {
  const st = await deviceModelStatus();
  const el = $("device-status");
  el.dataset.state = st;
  const text = {
    available: tr("On-device AI ready"),
    downloadable: tr("On-device AI not installed"),
    downloading: tr("On-device AI downloading…"),
    unavailable: tr("No on-device AI · pattern rules only"),
  }[st];
  $("device-text").textContent = text;
  $<HTMLButtonElement>("device-enable").hidden = st !== "downloadable";
}
$("device-enable").addEventListener("click", async () => {
  $("device-text").textContent = tr("Downloading on-device AI… {p}%", { p: 0 });
  try {
    await anyModel(InferenceMode.PREFER_ON_DEVICE).initializeDeviceModel((v) => {
      $("device-text").textContent = tr("Downloading on-device AI… {p}%", { p: Math.round(v * 100) });
    });
  } catch { /* status below explains */ }
  refreshDevice();
});
// When the model is already installed, Chrome lets the page start it without a user gesture
// (a gesture is only needed to download it), so load it now instead of on the first check.
// warmUpDevice() checks availability itself and quietly does nothing otherwise.
void refreshDevice().then(() => warmUpDevice());

// ---------- rendering helpers ----------
function famOf(kind: string): Fam { return FAMILY[kind] ?? "money"; }

function renderMarked(el: HTMLElement, text: string, marks: { s: string; fam: Fam }[]) {
  el.replaceChildren();
  const list = marks.filter((m) => m.s).sort((a, b) => b.s.length - a.s.length);
  if (!list.length) { el.textContent = text; return; }
  const re = new RegExp(`(${list.map((m) => m.s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  for (const piece of text.split(re)) {
    if (!piece) continue;
    const m = list.find((x) => x.s === piece);
    if (m) {
      const mk = document.createElement("mark");
      mk.className = `h ${m.fam}`;
      mk.textContent = piece;
      el.append(mk);
    } else el.append(document.createTextNode(piece));
  }
}

function signalText(s: Signal): string {
  const brand = s.brand ? (s.brand.length <= 4 ? s.brand.toUpperCase() : s.brand[0].toUpperCase() + s.brand.slice(1)) : "";
  return tr(SIGNAL_TEXT[s.id], { host: s.host, brand });
}

/** Model verdict after thresholds, then raised by the fixed link checks if needed. */
function finalVerdict(t: Triage, r: LocalResult) {
  return combineVerdict(applyThresholds(t.verdict, t.confidence), r.signals);
}

/** Link warnings that may leave the device (history, ask link): only for sites still visible in the hidden version. */
function shareableSignals(r: LocalResult): string[] {
  const hidden = r.redacted.toLowerCase();
  return r.signals.filter((s) => hidden.includes(s.host)).map(signalText);
}

function signalsBlock(r: LocalResult): HTMLElement | null {
  if (!r.signals.length) return null;
  const box = document.createElement("div");
  box.className = "signals";
  const h = document.createElement("h3");
  h.textContent = tr("Link check");
  const note = document.createElement("p");
  note.className = "hint";
  note.textContent = tr("Fixed rules on this device, no AI");
  const ul = document.createElement("ul");
  ul.className = "reasons";
  for (const s of r.signals) {
    const li = document.createElement("li");
    li.textContent = signalText(s);
    if (s.strong) li.className = "strong";
    ul.append(li);
  }
  box.append(h, note, ul);
  return box;
}

function renderVerdict(t: (Triage & { source: string; ms: number }) | undefined, r: LocalResult) {
  const card = $("verdict");
  const word = $("v-h");
  const advice = $("v-advice");
  const body = $("v-body");
  body.replaceChildren();
  if (!t) {
    delete card.dataset.verdict;
    word.textContent = r.redactions.length ? tr("{n} personal details hidden", { n: r.redactions.length }) : tr("Ready to ask the cloud");
    advice.textContent = tr("This browser can't run the quick check on the device. You can ask the cloud, and only the hidden version below is sent.");
    // Without Gemini Nano the fixed link checks still give a first warning.
    if (r.signals.some((s) => s.strong)) {
      card.dataset.verdict = "suspicious";
      word.textContent = tr("Suspicious link found");
    }
    const sb = signalsBlock(r);
    if (sb) body.append(sb);
    return;
  }
  const { verdict, raised } = finalVerdict(t, r);
  t = { ...t, verdict };
  card.dataset.verdict = verdict;
  word.textContent = VERDICT_WORD[verdict];
  advice.textContent = (verdict === "scam" && SCAM_ADVICE[t.kind]) || ADVICE[verdict];
  const h = document.createElement("h3");
  h.textContent = t.red_flags.length ? tr("Why") : tr("What we checked");
  const ul = document.createElement("ul");
  ul.className = "reasons";
  const flags = t.red_flags.length ? t.red_flags : [tr("No pressure, payment or code requests found")];
  flags.forEach((f, i) => {
    const li = document.createElement("li");
    li.textContent = f;
    if (i >= settings.max_reasons_simple) li.className = "detailed-only";
    ul.append(li);
  });
  const meta = document.createElement("div");
  meta.className = "meta detailed-only";
  for (const s of [
    tr("Confidence {p}%", { p: Math.round(t.confidence * 100) }),
    t.source === "on_device" ? tr("Checked on this device") : tr("Checked in the cloud"),
    `${(t.ms / 1000).toFixed(1)} s`,
  ]) {
    const sp = document.createElement("span");
    sp.className = "num";
    sp.textContent = s;
    meta.append(sp);
  }
  body.append(h, ul, meta);
  const sb = signalsBlock(r);
  if (sb) {
    if (raised) {
      const p = document.createElement("p");
      p.className = "hint";
      p.textContent = tr("The AI found nothing wrong, but the link check did, so this is marked Suspicious.");
      sb.prepend(p);
    }
    body.append(sb);
  }
  // When the link check overruled a Safe answer, the model's reassuring summary would contradict the warning.
  if (t.summary && !raised) {
    const p = document.createElement("p");
    p.className = "detailed-only";
    p.style.margin = "12px 0 0";
    p.textContent = restorePlaceholders(t.summary, r.redactions);
    body.append(p);
  }
}

function renderBorder(r: LocalResult) {
  renderMarked($("side-device"), r.original, r.redactions.map((x) => ({ s: x.original, fam: famOf(x.kind) })));
  renderMarked($("side-cloud"), r.redacted, r.redactions.map((x) => ({ s: x.placeholder, fam: famOf(x.kind) })));
  const n = r.redactions.length;
  $("b-sub").textContent =
    r.privacyLayers === "regex+nano"
      ? tr("Hidden on this device by pattern rules and the on-device AI (names and addresses).")
      : tr("Hidden on this device by pattern rules. Names and addresses need the on-device AI.");
  $("cross-note").textContent = tr("{n} hidden · nothing sent yet · {c} characters would be sent", { n, c: r.redacted.length });
  const legend = $("legend");
  legend.replaceChildren();
  const counts: Record<Fam, number> = { contact: 0, identity: 0, money: 0 };
  r.redactions.forEach((x) => counts[famOf(x.kind)]++);
  (Object.keys(counts) as Fam[]).forEach((f) => {
    const span = document.createElement("span");
    const sw = document.createElement("i");
    sw.className = `swatch ${f}`;
    const b = document.createElement("b");
    b.className = "num";
    b.textContent = String(counts[f]);
    span.append(sw, `${FAMILY_LABEL[f]} `, b);
    legend.append(span);
  });
  askBtn.disabled = false;
}

// Loading state: name the step and count the seconds, so a slow first run reads as progress, not a hang.
let loadingTimer = 0;
let loadingStep: Step | "rules" | "read" = "rules";
function renderLoading() {
  const card = $("verdict");
  delete card.dataset.verdict;
  $("v-h").textContent = tr("Checking on this device…");
  const body = $("v-body");
  body.replaceChildren();
  const a = document.createElement("span");
  a.className = "skeleton";
  const b = document.createElement("span");
  b.className = "skeleton short";
  body.append(a, b);
  const t0 = performance.now();
  loadingStep = "rules";
  const tick = () => {
    const s = Math.floor((performance.now() - t0) / 1000);
    const step = loadingStep === "rules" ? tr("Hiding personal details first…") : STEP_TEXT[loadingStep];
    const slow = loadingStep === "start" && s >= 4 ? ` ${COLD_START_HINT}` : "";
    $("v-advice").textContent = `${step} ${s} s.${slow}`;
  };
  tick();
  clearInterval(loadingTimer);
  loadingTimer = window.setInterval(tick, 500);
}
function stopLoading() { clearInterval(loadingTimer); }

// ---------- Chrome extension: text handed over from the right-click menu ----------
type ExtStorage = { get(k: string): Promise<Record<string, unknown>>; remove(k: string): Promise<void> };
const extSession = (globalThis as unknown as { chrome?: { storage?: { session?: ExtStorage } } }).chrome?.storage?.session;
if (extSession) {
  extSession.get("pending").then(async (r) => {
    const text = typeof r.pending === "string" ? r.pending : "";
    if (!text) return;
    await extSession.remove("pending");
    setInput("text");
    msg.value = text;
    const note = $("ocr-note");
    note.hidden = false;
    note.textContent = tr("From the text you selected. Checking it on this device now.");
    checkBtn.click();
  }).catch(() => undefined);
}

// ---------- privacy receipt: every step, where it ran, how long, what left the device ----------
let cloudLine: { what: string; ms: number; bytes: number } | null = null;
function renderReceipt(cloud?: { what: string; ms: number; bytes: number }) {
  if (!current) return;
  cloudLine = cloud ?? null;
  const rows: { where: "device" | "cloud"; what: string; ms: number; bytes: number }[] = [];
  if (shotMs) rows.push({ where: "device", what: tr("Gemini Nano read the screenshot (the image was never uploaded)"), ms: shotMs, bytes: 0 });
  for (const s of current.steps) rows.push({ where: "device", what: s.what, ms: s.ms, bytes: 0 });
  if (cloudLine) rows.push({ where: "cloud", ...cloudLine });
  const list = $("receipt-list");
  list.replaceChildren();
  for (const r of rows) {
    const li = document.createElement("li");
    li.className = r.where;
    const where = Object.assign(document.createElement("span"), { className: "where", textContent: r.where === "device" ? tr("This device") : tr("Cloud") });
    const what = Object.assign(document.createElement("span"), { textContent: r.what });
    const nums = Object.assign(document.createElement("span"), {
      className: "num",
      textContent: `${(r.ms / 1000).toFixed(1)} s · ${r.bytes ? tr("{b} bytes sent, no personal details", { b: r.bytes.toLocaleString(lang) }) : tr("0 bytes sent")}`,
    });
    li.append(where, what, nums);
    list.append(li);
  }
  $("receipt").hidden = false;
}

// ---------- actions ----------
let shotMs = 0; // screenshot read time, for the receipt; 0 when the message was typed
checkBtn.addEventListener("click", async () => {
  shotMs = 0;
  if (inputMode === "shot") {
    if (!shot) { $("check-hint").textContent = tr("Add a screenshot first, or switch to text."); return; }
    checkBtn.disabled = true;
    renderLoading();
    loadingStep = "read";
    let read = "";
    const r0 = performance.now();
    try {
      read = await readScreenshot(shot);
      shotMs = Math.round(performance.now() - r0);
    } catch (e) {
      console.info("[Second Look] screenshot", e);
    }
    stopLoading();
    checkBtn.disabled = false;
    if (!read) {
      const noModel = (await deviceModelStatus()) !== "available";
      $("v-h").textContent = noModel ? tr("Can't read screenshots here") : tr("Couldn't read this screenshot");
      $("v-advice").textContent = noModel
        ? tr("Reading a screenshot needs Chrome's on-device AI, so the image never has to leave this device. Type or paste the text instead. Nothing was sent.")
        : tr("Try a sharper screenshot of just the message, or type the text instead. Nothing was sent.");
      return;
    }
    msg.value = read;
    const note = $("ocr-note");
    note.hidden = false;
    note.textContent = tr("Read from your screenshot on this device. Check the text and fix anything misread.");
    setInput("text");
  }
  const text = msg.value.trim();
  if (!text) {
    $("check-hint").textContent = tr("Paste a message first, or pick an example.");
    msg.focus();
    return;
  }
  if (text.split(/\s+/).length < 4 || text.length < 20) {
    $("check-hint").textContent = tr("That's too short to judge. Paste the whole message.");
    msg.focus();
    return;
  }
  $("check-hint").textContent = tr("Runs on this device.");
  checkBtn.disabled = true;
  askBtn.disabled = true;
  $("cloud-card").hidden = true;
  renderLoading();
  try {
    current = await analyzeLocally(text, (s) => { loadingStep = s; });
    stopLoading();
    renderVerdict(current.triage, current);
    renderBorder(current);
    renderReceipt();
    resetAsk();
    if (current.triage) {
      const t = current.triage;
      void remember({ verdict: finalVerdict(t, current).verdict, confidence: t.confidence, flags: [...shareableSignals(current), ...t.red_flags].slice(0, 5), source: t.source });
    }
    if (current.notes.length) console.info("[Second Look]", current.notes.join(" | "));
  } catch (e) {
    stopLoading();
    $("v-h").textContent = tr("Couldn't check this message");
    $("v-advice").textContent = tr("Something went wrong on this device. Try again.");
    console.error(e);
  } finally {
    checkBtn.disabled = false;
  }
});

askBtn.addEventListener("click", async () => {
  if (!current) return;
  const card = $("cloud-card");
  const body = $("c-body");
  card.hidden = false;
  askBtn.disabled = true;
  $("c-sub").textContent = tr("Sending only the hidden version ({c} characters)…", { c: current.redacted.length });
  body.replaceChildren();
  try {
    const c0 = await analyzeInCloud(current.redacted, current.redactions, settings.cloud_model);
    const c = { ...c0, verdict: combineVerdict(applyThresholds(c0.verdict, c0.confidence), current.signals).verdict };
    void remember({ verdict: c.verdict, confidence: c.confidence, flags: c.red_flags, source: c.source });
    $("cross-note").textContent = tr("{n} hidden · sent {c} characters, no personal details", { n: current.redactions.length, c: current.redacted.length });
    $("c-sub").textContent = tr("Gemini in the cloud · {s} s · received only the hidden version", { s: (c.ms / 1000).toFixed(1) });
    const left = document.createElement("div");
    const pill = document.createElement("span");
    pill.className = `pill ${c.verdict}`;
    pill.textContent = VERDICT_WORD[c.verdict];
    const p = document.createElement("p");
    p.style.margin = "12px 0 0";
    // Placeholders in the answer are filled back in with the real details here, on this device only.
    p.textContent = restorePlaceholders(c.summary, current.redactions);
    left.append(pill, p);
    if (p.textContent !== c.summary) {
      const restored = document.createElement("p");
      restored.className = "hint";
      restored.textContent = tr("The real names and numbers in this answer were put back on this device. The cloud only saw placeholders.");
      left.append(restored);
    }
    renderReceipt({ what: tr("Gemini in the cloud explained the hidden version"), ms: c.ms, bytes: c0.bytesSent });
    const right = document.createElement("div");
    const h = document.createElement("h3");
    h.textContent = tr("Warning signs");
    h.style.cssText = "font-size:var(--fs-body);margin:0 0 8px;font-weight:600";
    const ul = document.createElement("ul");
    ul.className = "reasons";
    c.red_flags.forEach((f) => { const li = document.createElement("li"); li.textContent = f; ul.append(li); });
    right.append(h, ul);
    body.append(left, right);
  } catch (e) {
    $("c-sub").textContent = "";
    const p = document.createElement("p");
    p.className = "error";
    p.textContent = e instanceof LeakBlocked
      ? tr("Stopped before sending: a hidden detail was still in the text. Nothing was sent.")
      : tr("Couldn't reach the cloud. Nothing was sent. Try again in a moment.");
    body.append(p);
    console.error(e);
  } finally {
    askBtn.disabled = false;
  }
});

// ---------- ask someone you trust (Firestore; hidden version only; answer comes back live) ----------
let stopWatch: (() => void) | null = null;
function askStatus(text: string, tone = "") {
  const el = $("ask-status");
  el.textContent = text;
  el.dataset.tone = tone;
}
function resetAsk() {
  stopWatch?.();
  stopWatch = null;
  $("ask-box").hidden = false;
  $<HTMLButtonElement>("ask-family").disabled = false;
  $("ask-family").hidden = false;
  $("ask-link").hidden = true;
  askStatus(tr("Send a family member or friend a link to the hidden version. They can answer in one tap."));
}
async function follow(id: string) {
  const api = await askApi();
  const url = api.askLink(id);
  $<HTMLInputElement>("ask-url").value = url;
  $("ask-link").hidden = false;
  stopWatch?.();
  stopWatch = api.watchAsk(id, (a) => {
    if (!a || a.expired) { askStatus(tr("This question has expired.")); return; }
    if (a.answer) {
      askStatus(ANSWERS[a.answer].short + (a.note ? ` “${a.note}”` : ""), a.answer);
    } else {
      askStatus(tr("Link ready. Waiting for their answer… It will appear here."));
    }
  });
  return url;
}
$("ask-family").addEventListener("click", async () => {
  if (!current) return;
  const btn = $<HTMLButtonElement>("ask-family");
  btn.disabled = true;
  askStatus(tr("Creating a private link…"));
  try {
    const t = current.triage;
    const id = await (await askApi()).createAsk({
      redacted: current.redacted,
      verdict: t ? finalVerdict(t, current).verdict : "suspicious",
      flags: [...shareableSignals(current), ...(t?.red_flags ?? [])].slice(0, 5),
    });
    try { localStorage.setItem("sl-last-ask", id); } catch { /* ignore */ }
    const url = await follow(id);
    if (navigator.share) {
      await navigator.share({ title: tr("Can you check this message for me?"), text: tr("I got this message. Is it a scam? Personal details are hidden."), url }).catch(() => undefined);
    }
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    askStatus(tr("Couldn't create the link. Check your connection and try again."));
  }
});
$("ask-copy").addEventListener("click", async () => {
  const input = $<HTMLInputElement>("ask-url");
  try { await navigator.clipboard.writeText(input.value); $("ask-copy").textContent = tr("Copied"); }
  catch { input.select(); }
});
// Resume the last question after a reload, so an answer that arrives later is not missed.
try {
  const last = localStorage.getItem("sl-last-ask");
  if (last) { $("ask-box").hidden = false; $<HTMLButtonElement>("ask-family").hidden = true; void follow(last); }
} catch { /* ignore */ }

// ---------- history (Auth anonymous + Firestore; hidden version only) ----------
const keep = $<HTMLInputElement>("keep-history");
const historyBody = $("history-body");
try { keep.checked = localStorage.getItem("sl-history") === "on"; } catch { /* ignore */ }

async function remember(r: { verdict: "safe" | "suspicious" | "scam"; confidence: number; flags: string[]; source: string }) {
  if (!keep.checked || !current) return;
  try {
    await (await historyApi()).saveCheck({ redacted: current.redacted, hiddenCount: current.redactions.length, ...r });
    await renderHistory();
  } catch (e) {
    console.error(e);
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "error", textContent: tr("Couldn't save to history. Your check still worked.") }));
  }
}

async function renderHistory() {
  if (!keep.checked) {
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "empty-note", textContent: tr("History is off.") }));
    return;
  }
  historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "empty-note", textContent: tr("Loading history…") }));
  try {
    const items = await (await historyApi()).listChecks(5);
    historyBody.replaceChildren();
    if (!items.length) {
      historyBody.append(Object.assign(document.createElement("p"), { className: "empty-note", textContent: tr("No saved checks yet. Your next check will appear here.") }));
      return;
    }
    const ul = document.createElement("ul");
    ul.className = "history";
    for (const it of items) {
      const li = document.createElement("li");
      const pill = Object.assign(document.createElement("span"), { className: `pill ${it.verdict}`, textContent: VERDICT_WORD[it.verdict] });
      const txt = Object.assign(document.createElement("span"), { className: "history-text", textContent: it.redacted.length > 110 ? it.redacted.slice(0, 110) + "…" : it.redacted });
      const when = Object.assign(document.createElement("span"), {
        className: "history-meta num",
        textContent: `${it.createdAt ? it.createdAt.toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) : tr("Just now")} · ${tr("{n} hidden", { n: it.hiddenCount })} · ${it.source === "on_device" ? tr("on device") : tr("cloud")}`,
      });
      li.append(pill, txt, when);
      ul.append(li);
    }
    const del = Object.assign(document.createElement("button"), { type: "button", className: "linkish", textContent: tr("Delete my history") });
    del.addEventListener("click", async () => {
      del.disabled = true;
      try { await (await historyApi()).clearHistory(); } catch (e) { console.error(e); }
      renderHistory();
    });
    historyBody.append(ul, del);
  } catch (e) {
    console.error(e);
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "error", textContent: tr("Couldn't load history. Try again later.") }));
  }
}

keep.addEventListener("change", () => {
  try { localStorage.setItem("sl-history", keep.checked ? "on" : "off"); } catch { /* ignore */ }
  renderHistory();
});
renderHistory();
loadSettings();
