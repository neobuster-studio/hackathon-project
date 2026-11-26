// Second Look — main screen. One question: "Is this message safe?"
import "./styles/app.css";
import { InferenceMode, anyModel, deviceModelStatus } from "./firebase";
import { analyzeLocally, analyzeInCloud, warmUpDevice, warmUpOcr, readScreenshot, LeakBlocked, type LocalResult, type Step } from "./analyze";
import { restorePlaceholders } from "./pipeline";
import type { Triage } from "./pipeline";
import { ANSWERS, PRODUCT, SAMPLES, ADVICE, SCAM_ADVICE, STEP_TEXT, COLD_START_HINT, VERDICT_WORD, FAMILY, FAMILY_LABEL } from "./ui/content";
import { LOGO, DEVICE, CLOUD, ARROW, SHIELD } from "./ui/icons";
import { loadSettings, settings, applyThresholds } from "./cloud";
const historyApi = () => import("./history");
const askApi = () => import("./ask");

type Fam = "contact" | "identity" | "money";
const app = document.getElementById("app")!;
document.title = `${PRODUCT.name} · ${PRODUCT.tagline}`;

// ---------- static frame (icons are trusted constants; user text is only ever set via textContent) ----------
app.innerHTML = `
<div class="shell">
  <header class="topbar">
    <div class="wordmark">${LOGO}<span>${PRODUCT.name}</span><small>${PRODUCT.tagline}</small></div>
    <div class="top-actions">
      <span class="device-status" id="device-status" data-state="checking"><span class="dot"></span><span id="device-text">Checking on-device AI…</span>
        <button class="linkish" id="device-enable" hidden>Turn on</button></span>
      <div class="segmented" role="group" aria-label="View">
        <button type="button" data-mode="simple" aria-pressed="true">Simple</button>
        <button type="button" data-mode="detailed" aria-pressed="false">Detailed</button>
      </div>
    </div>
  </header>

  <main>
    <div class="title-row">
      <h1>Is this message safe?</h1>
      <p class="lede">Paste a text, email or link. It's checked on this device, and nothing leaves it unless you say so.</p>
    </div>

    <div class="grid">
      <section class="card span-7 input-card" aria-labelledby="in-h">
        <h2 id="in-h" class="visually-hidden">Message to check</h2>
        <div class="input-tabs" role="tablist" aria-label="How to add the message">
          <button type="button" role="tab" id="tab-text" aria-selected="true" aria-controls="pane-text">Type or paste text</button>
          <button type="button" role="tab" id="tab-shot" aria-selected="false" aria-controls="pane-shot">Screenshot</button>
        </div>
        <div id="pane-text" role="tabpanel" aria-labelledby="tab-text" class="pane">
          <label class="field-label" for="msg">The message</label>
          <textarea id="msg" placeholder="Paste or type the message here"></textarea>
          <p class="hint" id="ocr-note" hidden></p>
        </div>
        <div id="pane-shot" role="tabpanel" aria-labelledby="tab-shot" class="pane" hidden>
          <div class="dropzone" id="dropzone">
            <img id="shot-preview" alt="Your screenshot" hidden />
            <div id="shot-empty">
              <p class="drop-title">Add a screenshot of the message</p>
              <p class="hint">Choose a file, take a photo, paste it (Ctrl+V) or drag it here.</p>
              <label class="btn btn-secondary file-btn">Choose screenshot<input type="file" id="shot-file" accept="image/png,image/jpeg,image/webp" /></label>
            </div>
            <button type="button" class="linkish" id="shot-remove" hidden>Remove screenshot</button>
          </div>
          <p class="hint" id="shot-hint">Read on this device by Gemini Nano. The image is never uploaded or stored.</p>
        </div>
        <div class="samples"><span>Or try an example:</span></div>
        <div class="actions">
          <button class="btn btn-primary" id="check" type="button">${SHIELD}Check privately</button>
          <span class="hint" id="check-hint">Runs on this device.</span>
        </div>
      </section>

      <section class="card verdict span-5" id="verdict" aria-live="polite" aria-labelledby="v-h">
        <div class="verdict-head">
          <div class="light" aria-hidden="true"><i></i><i></i><i></i></div>
          <h2 id="v-h" class="verdict-word">No message checked yet</h2>
          <p class="verdict-advice" id="v-advice">Paste a message or pick an example, then press Check privately.</p>
        </div>
        <div class="verdict-body" id="v-body">
          <h3>What we look for</h3>
          <ul class="reasons">
            <li>Pressure to act right now</li>
            <li>Requests for codes, passwords or payment</li>
            <li>Links that imitate a real company</li>
            <li>Someone claiming to be family with a new number</li>
          </ul>
          <p class="privacy-promise">Your message is never stored, and the cloud only ever sees the hidden version.</p>
        </div>
        <div class="ask-box" id="ask-box" hidden>
          <button class="btn btn-secondary" id="ask-family" type="button">Ask someone you trust</button>
          <p class="hint" id="ask-status">Send a family member or friend a link to the hidden version. They can answer in one tap.</p>
          <div class="ask-link" id="ask-link" hidden><input id="ask-url" readonly aria-label="Link to share" /><button class="linkish" id="ask-copy" type="button">Copy link</button></div>
        </div>
      </section>

      <section class="card border-card span-12" aria-labelledby="b-h">
        <div class="border-head">
          <h2 id="b-h">What stays here, and what could leave</h2>
          <p class="sub" id="b-sub">Personal details are hidden on this device before anything can be sent.</p>
        </div>
        <div class="sides">
          <div class="side"><h3>${DEVICE}Stays on this device</h3><div class="text" id="side-device"><span class="empty-note">Your message will appear here.</span></div></div>
          <div class="line" aria-hidden="true"></div>
          <div class="side"><h3>${CLOUD}Would be sent if you ask</h3><div class="text" id="side-cloud"><span class="empty-note">The hidden version will appear here.</span></div></div>
        </div>
        <div class="crossing">
          <div>
            <div class="hint" id="cross-note">Nothing has been sent.</div>
            <div class="legend detailed-only" id="legend"></div>
          </div>
          <button class="btn btn-secondary" id="ask-cloud" type="button" disabled>Ask the cloud for a deeper explanation ${ARROW}</button>
        </div>
        <div class="receipt detailed-only" id="receipt" hidden>
          <h3>Privacy receipt</h3>
          <ol id="receipt-list"></ol>
        </div>
      </section>

      <section class="card span-12" aria-labelledby="h-h">
        <div class="history-head">
          <div>
            <h2 id="h-h">History</h2>
            <p class="sub">Off unless you turn it on. Only the hidden version is kept, never your original message.</p>
          </div>
          <label class="switch"><input type="checkbox" id="keep-history" /><span>Keep a history of my checks</span></label>
        </div>
        <div id="history-body"><p class="empty-note">History is off.</p></div>
      </section>

      <section class="card span-12" id="cloud-card" aria-live="polite" aria-labelledby="c-h" hidden>
        <h2 id="c-h">Deeper explanation</h2>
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
    available: "On-device AI ready",
    downloadable: "On-device AI not installed",
    downloading: "On-device AI downloading…",
    unavailable: "No on-device AI · pattern rules only",
  }[st];
  $("device-text").textContent = text;
  $<HTMLButtonElement>("device-enable").hidden = st !== "downloadable";
}
$("device-enable").addEventListener("click", async () => {
  $("device-text").textContent = "Downloading on-device AI… 0%";
  try {
    await anyModel(InferenceMode.PREFER_ON_DEVICE).initializeDeviceModel((v) => {
      $("device-text").textContent = `Downloading on-device AI… ${Math.round(v * 100)}%`;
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

function renderVerdict(t: (Triage & { source: string; ms: number }) | undefined, r: LocalResult) {
  const card = $("verdict");
  const word = $("v-h");
  const advice = $("v-advice");
  const body = $("v-body");
  body.replaceChildren();
  if (!t) {
    delete card.dataset.verdict;
    word.textContent = r.redactions.length ? `${r.redactions.length} personal details hidden` : "Ready to ask the cloud";
    advice.textContent = "This browser can't run the quick check on the device. You can ask the cloud, and only the hidden version below is sent.";
    return;
  }
  const verdict = applyThresholds(t.verdict, t.confidence);
  t = { ...t, verdict };
  card.dataset.verdict = verdict;
  word.textContent = VERDICT_WORD[verdict];
  advice.textContent = (verdict === "scam" && SCAM_ADVICE[t.kind]) || ADVICE[verdict];
  const h = document.createElement("h3");
  h.textContent = t.red_flags.length ? "Why" : "What we checked";
  const ul = document.createElement("ul");
  ul.className = "reasons";
  const flags = t.red_flags.length ? t.red_flags : ["No pressure, payment or code requests found"];
  flags.forEach((f, i) => {
    const li = document.createElement("li");
    li.textContent = f;
    if (i >= settings.max_reasons_simple) li.className = "detailed-only";
    ul.append(li);
  });
  const meta = document.createElement("div");
  meta.className = "meta detailed-only";
  for (const s of [
    `Confidence ${Math.round(t.confidence * 100)}%`,
    `Checked ${t.source === "on_device" ? "on this device" : "in the cloud"}`,
    `${(t.ms / 1000).toFixed(1)} s`,
  ]) {
    const sp = document.createElement("span");
    sp.className = "num";
    sp.textContent = s;
    meta.append(sp);
  }
  body.append(h, ul, meta);
  if (t.summary) {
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
      ? "Hidden on this device by pattern rules and the on-device AI (names and addresses)."
      : "Hidden on this device by pattern rules. Names and addresses need the on-device AI.";
  $("cross-note").textContent = `${n} ${n === 1 ? "detail" : "details"} hidden · nothing sent yet · ${r.redacted.length} characters would be sent`;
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
  $("v-h").textContent = "Checking on this device…";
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
    const step = loadingStep === "rules" ? "Hiding personal details first…" : STEP_TEXT[loadingStep];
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
    note.textContent = "From the text you selected. Checking it on this device now.";
    checkBtn.click();
  }).catch(() => undefined);
}

// ---------- privacy receipt: every step, where it ran, how long, what left the device ----------
let cloudLine: { what: string; ms: number; bytes: number } | null = null;
function renderReceipt(cloud?: { what: string; ms: number; bytes: number }) {
  if (!current) return;
  cloudLine = cloud ?? null;
  const rows: { where: "device" | "cloud"; what: string; ms: number; bytes: number }[] = [];
  if (shotMs) rows.push({ where: "device", what: "Gemini Nano read the screenshot (the image was never uploaded)", ms: shotMs, bytes: 0 });
  for (const s of current.steps) rows.push({ where: "device", what: s.what, ms: s.ms, bytes: 0 });
  if (cloudLine) rows.push({ where: "cloud", ...cloudLine });
  const list = $("receipt-list");
  list.replaceChildren();
  for (const r of rows) {
    const li = document.createElement("li");
    li.className = r.where;
    const where = Object.assign(document.createElement("span"), { className: "where", textContent: r.where === "device" ? "This device" : "Cloud" });
    const what = Object.assign(document.createElement("span"), { textContent: r.what });
    const nums = Object.assign(document.createElement("span"), {
      className: "num",
      textContent: `${(r.ms / 1000).toFixed(1)} s · ${r.bytes ? `${r.bytes.toLocaleString()} bytes sent, no personal details` : "0 bytes sent"}`,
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
    if (!shot) { $("check-hint").textContent = "Add a screenshot first, or switch to text."; return; }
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
      $("v-h").textContent = noModel ? "Can't read screenshots here" : "Couldn't read this screenshot";
      $("v-advice").textContent = noModel
        ? "Reading a screenshot needs Chrome's on-device AI, so the image never has to leave this device. Type or paste the text instead. Nothing was sent."
        : "Try a sharper screenshot of just the message, or type the text instead. Nothing was sent.";
      return;
    }
    msg.value = read;
    const note = $("ocr-note");
    note.hidden = false;
    note.textContent = "Read from your screenshot on this device. Check the text and fix anything misread.";
    setInput("text");
  }
  const text = msg.value.trim();
  if (!text) {
    $("check-hint").textContent = "Paste a message first, or pick an example.";
    msg.focus();
    return;
  }
  if (text.split(/\s+/).length < 4 || text.length < 20) {
    $("check-hint").textContent = "That's too short to judge. Paste the whole message.";
    msg.focus();
    return;
  }
  $("check-hint").textContent = "Runs on this device.";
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
      void remember({ verdict: applyThresholds(t.verdict, t.confidence), confidence: t.confidence, flags: t.red_flags, source: t.source });
    }
    if (current.notes.length) console.info("[Second Look]", current.notes.join(" | "));
  } catch (e) {
    stopLoading();
    $("v-h").textContent = "Couldn't check this message";
    $("v-advice").textContent = "Something went wrong on this device. Try again.";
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
  $("c-sub").textContent = `Sending only the hidden version (${current.redacted.length} characters)…`;
  body.replaceChildren();
  try {
    const c0 = await analyzeInCloud(current.redacted, current.redactions, settings.cloud_model);
    const c = { ...c0, verdict: applyThresholds(c0.verdict, c0.confidence) };
    void remember({ verdict: c.verdict, confidence: c.confidence, flags: c.red_flags, source: c.source });
    $("cross-note").textContent = `${current.redactions.length} details hidden · sent ${current.redacted.length} characters, no personal details`;
    $("c-sub").textContent = `Gemini in the cloud · ${(c.ms / 1000).toFixed(1)} s · received only the hidden version`;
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
      restored.textContent = "The real names and numbers in this answer were put back on this device. The cloud only saw placeholders.";
      left.append(restored);
    }
    renderReceipt({ what: "Gemini in the cloud explained the hidden version", ms: c.ms, bytes: c0.bytesSent });
    const right = document.createElement("div");
    const h = document.createElement("h3");
    h.textContent = "Warning signs";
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
      ? "Stopped before sending: a hidden detail was still in the text. Nothing was sent."
      : "Couldn't reach the cloud. Nothing was sent. Try again in a moment.";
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
  askStatus("Send a family member or friend a link to the hidden version. They can answer in one tap.");
}
async function follow(id: string) {
  const api = await askApi();
  const url = api.askLink(id);
  $<HTMLInputElement>("ask-url").value = url;
  $("ask-link").hidden = false;
  stopWatch?.();
  stopWatch = api.watchAsk(id, (a) => {
    if (!a || a.expired) { askStatus("This question has expired."); return; }
    if (a.answer) {
      askStatus(`Your contact ${ANSWERS[a.answer].short}.${a.note ? ` “${a.note}”` : ""}`, a.answer);
    } else {
      askStatus("Link ready. Waiting for their answer… It will appear here.");
    }
  });
  return url;
}
$("ask-family").addEventListener("click", async () => {
  if (!current) return;
  const btn = $<HTMLButtonElement>("ask-family");
  btn.disabled = true;
  askStatus("Creating a private link…");
  try {
    const t = current.triage;
    const id = await (await askApi()).createAsk({
      redacted: current.redacted,
      verdict: t ? applyThresholds(t.verdict, t.confidence) : "suspicious",
      flags: t?.red_flags ?? [],
    });
    try { localStorage.setItem("sl-last-ask", id); } catch { /* ignore */ }
    const url = await follow(id);
    if (navigator.share) {
      await navigator.share({ title: "Can you check this message for me?", text: "I got this message. Is it a scam? Personal details are hidden.", url }).catch(() => undefined);
    }
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    askStatus("Couldn't create the link. Check your connection and try again.");
  }
});
$("ask-copy").addEventListener("click", async () => {
  const input = $<HTMLInputElement>("ask-url");
  try { await navigator.clipboard.writeText(input.value); $("ask-copy").textContent = "Copied"; }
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
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "error", textContent: "Couldn't save to history. Your check still worked." }));
  }
}

async function renderHistory() {
  if (!keep.checked) {
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "empty-note", textContent: "History is off." }));
    return;
  }
  historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "empty-note", textContent: "Loading history…" }));
  try {
    const items = await (await historyApi()).listChecks(5);
    historyBody.replaceChildren();
    if (!items.length) {
      historyBody.append(Object.assign(document.createElement("p"), { className: "empty-note", textContent: "No saved checks yet. Your next check will appear here." }));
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
        textContent: `${it.createdAt ? it.createdAt.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Just now"} · ${it.hiddenCount} hidden · ${it.source === "on_device" ? "on device" : "cloud"}`,
      });
      li.append(pill, txt, when);
      ul.append(li);
    }
    const del = Object.assign(document.createElement("button"), { type: "button", className: "linkish", textContent: "Delete my history" });
    del.addEventListener("click", async () => {
      del.disabled = true;
      try { await (await historyApi()).clearHistory(); } catch (e) { console.error(e); }
      renderHistory();
    });
    historyBody.append(ul, del);
  } catch (e) {
    console.error(e);
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "error", textContent: "Couldn't load history. Try again later." }));
  }
}

keep.addEventListener("change", () => {
  try { localStorage.setItem("sl-history", keep.checked ? "on" : "off"); } catch { /* ignore */ }
  renderHistory();
});
renderHistory();
loadSettings();
