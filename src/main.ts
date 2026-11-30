// Second Look — main screen. One question: "Is this message safe?"
import "./styles/app.css";
import { InferenceMode, anyModel, deviceModelStatus } from "./firebase";
import { analyzeLocally, analyzeInCloud, warmUpDevice, warmUpOcr, readScreenshot, LeakBlocked, type LocalResult, type Step } from "./analyze";
import { restorePlaceholders, locateEvidence, findLeaks } from "./pipeline";
import type { Triage } from "./pipeline";
import { tr, lang, LANGS, setLang, type Lang } from "./i18n";
import { ANSWERS, PRODUCT, SAMPLES, ADVICE, SCAM_ADVICE, STEP_TEXT, COLD_START_HINT, VERDICT_WORD, FAMILY, FAMILY_LABEL, SIGNAL_TEXT } from "./ui/content";
import { combineVerdict, messageSignals, hasLink, type Signal } from "./signals";
import type { HistoryItem } from "./history";
import { LOGO, SHIELD } from "./ui/icons";
import "./styles/check.css";
import { loadSettings, settings, applyThresholds } from "./cloud";
const historyApi = () => import("./history");
const askApi = () => import("./ask");

type Fam = "contact" | "identity" | "money";
/** Longest message we check: longer texts overflow Gemini Nano's input, and history/questions keep 4000 characters. */
const MAX_MESSAGE = 4000;
const app = document.getElementById("app")!;
document.title = `${PRODUCT.name} · ${tr(PRODUCT.tagline)}`;
const LANG_OPTIONS = (Object.keys(LANGS) as Lang[]).map((l) => `<option value="${l}"${l === lang ? " selected" : ""}>${LANGS[l]}</option>`).join("");

// ---------- static frame (icons are trusted constants; user text is only ever set via textContent) ----------
// Layout "the examining desk": the message sits on the left as the evidence, the answer on the right.
app.innerHTML = `
<div class="check" id="check-root" data-state="input">
  <header class="cbar">
    <div class="wordmark">${LOGO}<span>${PRODUCT.name}</span></div>
    <span class="device-status" id="device-status" data-state="checking"><span class="dot"></span><span id="device-text">${tr("Checking on-device AI…")}</span>
      <button class="linkish" id="device-enable" hidden>${tr("Turn on")}</button></span>
    <div class="segmented" role="group" aria-label="${tr("View")}">
      <button type="button" data-mode="simple" aria-pressed="true">${tr("Simple")}</button>
      <button type="button" data-mode="detailed" aria-pressed="false">${tr("Detailed")}</button>
    </div>
    <label class="lang-pick"><span class="visually-hidden">${tr("Language")}</span><select id="lang">${LANG_OPTIONS}</select></label>
  </header>

  <main class="split">
    <section class="desk" aria-labelledby="desk-h">
      <h1 id="desk-h">${tr("Is this message safe?")}</h1>
      <p class="desk-sub" id="desk-sub">${tr("Paste a text, email or link. It's checked on this device, and nothing leaves it unless you say so.")}</p>

      <div id="desk-input">
        <div class="input-tabs" role="tablist" aria-label="${tr("How to add the message")}">
          <button type="button" role="tab" id="tab-text" aria-selected="true" aria-controls="pane-text">${tr("Type or paste text")}</button>
          <button type="button" role="tab" id="tab-shot" aria-selected="false" aria-controls="pane-shot">${tr("Screenshot")}</button>
        </div>
        <div id="pane-text" role="tabpanel" aria-labelledby="tab-text" class="pane">
          <div class="sheet">
            <div class="sheet-head"><label for="msg">${tr("The message")}</label><span>${tr("Ctrl+V works here, also for pictures")}</span></div>
            <textarea id="msg" maxlength="${MAX_MESSAGE}" placeholder="${tr("Paste or type the message here")}"></textarea>
          </div>
          <p class="desk-note" id="ocr-note" hidden></p>
        </div>
        <div id="pane-shot" role="tabpanel" aria-labelledby="tab-shot" class="pane" hidden>
          <div class="sheet dropzone" id="dropzone">
            <img id="shot-preview" alt="${tr("Your screenshot")}" hidden />
            <div id="shot-empty">
              <p class="drop-title">${tr("Add a screenshot of the message")}</p>
              <p class="hint">${tr("Choose a file, take a photo, paste it (Ctrl+V) or drag it here.")}</p>
              <label class="btn btn-dark file-btn">${tr("Choose screenshot")}<input type="file" id="shot-file" accept="image/png,image/jpeg,image/webp" /></label>
            </div>
            <button type="button" class="linkish" id="shot-remove" hidden>${tr("Remove screenshot")}</button>
          </div>
          <p class="desk-note" id="shot-hint">${tr("Read on this device by Gemini Nano. The image is never uploaded or stored.")}</p>
        </div>
        <div class="actions">
          <button class="btn btn-light" id="check" type="button">${SHIELD}${tr("Check privately")}</button>
          <span class="desk-note" id="check-hint">${tr("Runs on this device.")}</span>
        </div>
        <div class="samples"><span>${tr("Or try an example:")}</span></div>
      </div>

      <div id="desk-result" hidden>
        <div class="sheet">
          <div class="sheet-head"><span id="sheet-src"></span><span class="num" id="sheet-when"></span></div>
          <div class="sheet-body" id="side-device"></div>
          <div class="sheet-foot" id="sheet-foot"></div>
        </div>
        <div id="link-cmp"></div>
        <div class="actions">
          <button class="btn btn-light" id="again" type="button">${tr("Check another message")}</button>
          <button class="btn btn-ghost-dark" id="edit" type="button">${tr("Edit this message")}</button>
        </div>
      </div>

      <p class="promise" id="promise"><i aria-hidden="true"></i><span id="promise-text">${tr("Gemini Nano runs inside Chrome on this device. Names, numbers and codes are hidden before any cloud help, and only if you ask for it.")}</span></p>

      <section class="desk-panel history-panel" aria-labelledby="h-h">
        <div class="history-head">
          <div>
            <h2 id="h-h">${tr("History")}</h2>
            <p class="sub">${tr("Off unless you turn it on. Only the hidden version is kept, never your original message.")}</p>
          </div>
          <label class="switch"><input type="checkbox" id="keep-history" /><span>${tr("Keep a history of my checks")}</span></label>
        </div>
        <div id="history-body"><p class="empty-note">${tr("History is off.")}</p></div>
      </section>
    </section>

    <section class="answer-col" aria-label="${tr("The answer")}">
      <section class="vcard" id="verdict" aria-live="polite" aria-labelledby="v-h">
        <div class="vhead">
          <span class="shape" aria-hidden="true"></span>
          <h2 id="v-h" class="vword">${tr("What happens when you press Check")}</h2>
          <p class="vadvice" id="v-advice" hidden></p>
        </div>
        <div class="vmeta detailed-only" id="v-meta"></div>
        <div class="vacts" id="v-acts" hidden>
          <button class="btn btn-dark" id="ask-family" type="button">${tr("Ask someone you trust")}</button>
          <button class="btn btn-soft" id="ask-cloud" type="button" disabled>${tr("Explain more (cloud, hidden version)")}</button>
        </div>
        <div class="ask-box" id="ask-box" hidden>
          <p class="hint" id="ask-status">${tr("Send a family member or friend a link to the hidden version. They can answer in one tap.")}</p>
          <div class="ask-link" id="ask-link" hidden><input id="ask-url" readonly aria-label="${tr("Link to share")}" /><button class="linkish" id="ask-copy" type="button">${tr("Copy link")}</button></div>
        </div>
        <div class="vbody" id="v-body"></div>
      </section>

      <section class="panel" id="cloud-card" aria-live="polite" aria-labelledby="c-h" hidden>
        <h2 id="c-h">${tr("Deeper explanation")}</h2>
        <p class="sub" id="c-sub"></p>
        <div class="cloud-result" id="c-body"></div>
      </section>

      <div class="lower">
        <section class="panel receipt" id="receipt" aria-labelledby="r-h" hidden>
          <h2 id="r-h">${tr("Privacy receipt")}</h2>
          <ol id="receipt-list"></ol>
          <div class="receipt-total num" id="receipt-total"></div>
        </section>
        <section class="panel detailed-only" id="cloud-view" aria-labelledby="cv-h" hidden>
          <h2 id="cv-h">${tr("What the cloud would see")}</h2>
          <p class="sub" id="b-sub"></p>
          <div class="cloud-text" id="side-cloud"></div>
          <p class="hint" id="cross-note">${tr("Nothing has been sent.")}</p>
          <div class="legend" id="legend"></div>
        </section>
      </div>

    </section>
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
// Tabs follow the usual keyboard pattern: left/right arrows move between them.
app.querySelector(".input-tabs")!.addEventListener("keydown", (e) => {
  const k = (e as KeyboardEvent).key;
  if (k !== "ArrowLeft" && k !== "ArrowRight") return;
  e.preventDefault();
  const next = inputMode === "text" ? "shot" : "text";
  setInput(next);
  $(next === "text" ? "tab-text" : "tab-shot").focus();
});

function setShot(file: Blob | null) {
  // A screenshot pasted or dropped while a result is on screen starts a new check (clear first, then take the file).
  if (file && $("check-root").dataset.state === "result") backToInput(true);
  if (shotUrl) URL.revokeObjectURL(shotUrl);
  shot = file;
  shotUrl = file ? URL.createObjectURL(file) : "";
  const img = $<HTMLImageElement>("shot-preview");
  img.hidden = !file;
  if (file) img.src = shotUrl; else img.removeAttribute("src");
  $("shot-empty").hidden = !!file;
  $("shot-remove").hidden = !file;
  $<HTMLInputElement>("shot-file").value = "";
  if (file) {
    setInput("shot");
    warmUpDevice();
    warmUpOcr().catch(() => undefined);
  }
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
  // Only promise Gemini Nano where it really runs.
  $("promise-text").textContent = st === "available"
    ? tr("Gemini Nano runs inside Chrome on this device. Names, numbers and codes are hidden before any cloud help, and only if you ask for it.")
    : tr("Your message is checked on this device with fixed rules. Names, numbers and codes are hidden before any cloud help, and only if you ask for it.");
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
// The model starts on the first sign of use (focus on the message, an example, a pasted screenshot), not on page
// open. Measured on a mid-range PC: a cold load of Gemini Nano keeps the GPU busy for ~20 s and makes the page and
// the machine stutter (main-thread stalls up to 0.8 s); creating a session that also accepts images added ~11 s more.
// Opening the app must feel instant, so that cost is paid only when the person is about to check something.
void refreshDevice();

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
  return tr(SIGNAL_TEXT[s.id], { host: s.host, brand: s.brand ?? "" });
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

// ---------- page state: input → loading → result ----------
type PageState = "input" | "loading" | "result";
function setPage(state: PageState) {
  $("check-root").dataset.state = state;
  const result = state === "result";
  $("desk-input").hidden = result;
  $("desk-result").hidden = !result;
  $("desk-h").textContent = result ? tr("Your message, checked") : tr("Is this message safe?");
  $("desk-sub").textContent = result
    ? tr("The marked parts are what gave it away. Grey boxes are details that were hidden.")
    : tr("Paste a text, email or link. It's checked on this device, and nothing leaves it unless you say so.");
}

/** The right column before any check: what will happen, in four plain steps. */
function renderIntro() {
  const card = $("verdict");
  delete card.dataset.verdict;
  $("v-h").textContent = tr("What happens when you press Check");
  $("v-advice").hidden = true;
  $("v-acts").hidden = true;
  $("v-meta").replaceChildren();
  const ol = document.createElement("ol");
  ol.className = "steps";
  for (const [b, s] of [
    [tr("Your details are hidden"), tr("Phone numbers, emails, codes, names and addresses become placeholders.")],
    [tr("The links are checked"), tr("Fixed rules spot sites that borrow a company's name. No AI, no internet.")],
    [tr("Gemini Nano gives its view"), tr("On this device, in a few seconds. You see why, point by point.")],
    [tr("You decide what's next"), tr("Ask someone you trust, or the cloud, with the hidden version only.")],
  ]) {
    const li = document.createElement("li");
    li.append(Object.assign(document.createElement("b"), { textContent: b }), Object.assign(document.createElement("span"), { textContent: s }));
    ol.append(li);
  }
  $("v-body").replaceChildren(ol);
}

// ---------- the marked message (left) and the numbered reasons (right) ----------
type Reason = { n: number; text: string; source: "ai" | "rules" | "trick" | "saved"; mark?: { start: number; end: number; kind: "pressure" | "link" } };

const PH_LABEL: Record<string, string> = {
  PHONE: tr("phone"), EMAIL: tr("email"), OTP: tr("code"), CARD: tr("card"), IBAN: tr("bank account"),
  NUMBER: tr("number"), ACCOUNT: tr("account"), PERSON: tr("name"), ADDRESS: tr("address"), URL_QUERY: tr("link details"),
};
function chipLabel(ph: string): string {
  const m = ph.match(/^\[([A-Z_]+)_(\d+)\]$/);
  return m ? `${PH_LABEL[m[1]] ?? tr("hidden")} ${m[2]}` : ph;
}

function buildReasons(t: Triage | undefined, r: LocalResult): Reason[] {
  const out: Reason[] = [];
  const text = r.redacted;
  const lower = text.toLowerCase();
  const fromRules = (s: Signal) => {
    const at = lower.indexOf(s.host);
    const kind = s.id === "ai_instruction" ? "pressure" : "link";
    const source = s.id === "ai_instruction" ? "trick" as const : "rules" as const;
    out.push({ n: out.length + 1, text: signalText(s), source, mark: at >= 0 ? { start: at, end: at + s.host.length, kind } : undefined });
  };
  // Strong fixed-rule evidence first (a fake link, a trick aimed at AI): it is the surest, and Simple mode only
  // shows the first few reasons. Then the model's reasons, then weaker notes such as a short link.
  r.signals.filter((s) => s.strong).forEach(fromRules);
  if (t) t.red_flags.forEach((f, i) => {
    const at = locateEvidence(text, t.evidence[i] ?? "");
    out.push({ n: out.length + 1, text: f, source: "ai", mark: at ? { ...at, kind: "pressure" } : undefined });
  });
  r.signals.filter((s) => !s.strong).forEach(fromRules);
  return out;
}

/** Draws the hidden version of the message with placeholders as grey chips and numbered marks on the evidence. */
function renderSheet(r: LocalResult, reasons: Reason[]) {
  const text = r.redacted;
  type Range = { start: number; end: number; kind: "ph" | "pressure" | "link"; n?: number };
  const ranges: Range[] = [];
  for (const m of text.matchAll(/\[[A-Z_]+_\d+\]/g)) ranges.push({ start: m.index!, end: m.index! + m[0].length, kind: "ph" });
  // Links before the model's quotes: fixed rules are the surer evidence.
  for (const kind of ["link", "pressure"] as const) {
    for (const re of reasons) {
      if (re.mark?.kind !== kind) continue;
      const { start, end } = re.mark;
      if (ranges.some((x) => start < x.end && end > x.start)) { re.mark = undefined; continue; }
      ranges.push({ start, end, kind, n: re.n });
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  const body = $("side-device");
  body.replaceChildren();
  let pos = 0;
  for (const g of ranges) {
    if (g.start > pos) body.append(document.createTextNode(text.slice(pos, g.start)));
    const piece = text.slice(g.start, g.end);
    if (g.kind === "ph") {
      body.append(Object.assign(document.createElement("span"), { className: "chip-hidden", textContent: chipLabel(piece), title: tr("Hidden on this device") }));
    } else {
      const mk = document.createElement("mark");
      mk.className = g.kind === "link" ? "m-link" : "m-pressure";
      // In Simple mode only the first reasons are listed; their numbers are the only ones pinned on the message.
      const pinClass = g.n && g.n > settings.max_reasons_simple ? "pin detailed-only" : "pin";
      mk.append(Object.assign(document.createElement("b"), { className: pinClass, textContent: String(g.n) }), document.createTextNode(piece));
      body.append(mk);
    }
    pos = g.end;
  }
  if (pos < text.length) body.append(document.createTextNode(text.slice(pos)));

  // Foot: a key for what is on the sheet, and the count of hidden details
  const foot = $("sheet-foot");
  foot.replaceChildren();
  const key = (cls: string, label: string) => {
    const s = document.createElement("span");
    s.className = "key";
    s.append(Object.assign(document.createElement("i"), { className: cls }), document.createTextNode(label));
    foot.append(s);
  };
  if (ranges.some((x) => x.kind === "pressure")) key("k-pressure", tr("Warning sign"));
  if (ranges.some((x) => x.kind === "link")) key("k-link", tr("Fake link"));
  if (r.redactions.length) key("k-hidden", tr("{n} hidden", { n: r.redactions.length }));
  else foot.append(Object.assign(document.createElement("span"), { textContent: tr("No personal details found") }));

  $("sheet-src").textContent = shotMs ? tr("Screenshot · read on this device") : fromExtension ? tr("Selected text") : tr("Pasted or typed");
  $("sheet-when").textContent = new Date().toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" });

  // The look-alike link next to the real one
  const cmp = $("link-cmp");
  cmp.replaceChildren();
  for (const s of r.signals.filter((x) => x.id === "lookalike" || x.id === "homoglyph").slice(0, 2)) {
    const h = Object.assign(document.createElement("h2"), { className: "desk-h2", textContent: tr("The link, side by side") });
    const row = document.createElement("div");
    row.className = "cmp";
    const bad = document.createElement("div");
    bad.className = "bad";
    bad.append(Object.assign(document.createElement("small"), { textContent: tr("In this message") }), Object.assign(document.createElement("b"), { textContent: s.host }));
    const ne = Object.assign(document.createElement("div"), { className: "ne", textContent: "≠" });
    ne.setAttribute("role", "img");
    ne.setAttribute("aria-label", tr("is not"));
    const good = document.createElement("div");
    good.className = "good";
    good.append(
      Object.assign(document.createElement("small"), { textContent: tr("The real {brand}", { brand: s.brand ?? "" }) }),
      Object.assign(document.createElement("b"), { textContent: s.home ?? tr("Not a {brand} address", { brand: s.brand ?? "" }) }),
    );
    row.append(bad, ne, good);
    if (!cmp.childElementCount) cmp.append(h);
    cmp.append(row);
  }
}

function renderReasons(reasons: Reason[], verdict: "safe" | "suspicious" | "scam" | undefined, t: Triage | undefined, r: LocalResult) {
  const body = $("v-body");
  body.replaceChildren();
  const h = document.createElement("h3");
  const ol = document.createElement("ol");
  ol.className = "why";
  if (reasons.length) {
    // A "Looks safe" answer can still come with notes (a short link, say): they are not reasons for alarm.
    h.textContent = verdict === "safe" ? tr("Worth knowing") : tr("Why");
    reasons.forEach((re, i) => {
      const li = document.createElement("li");
      if (i >= settings.max_reasons_simple) li.className = "detailed-only";
      const n = Object.assign(document.createElement("b"), { className: re.mark ? "n" : "n quiet", textContent: String(re.n) });
      const txt = document.createElement("span");
      const label = re.source === "ai" ? tr("Gemini Nano")
        : re.source === "rules" ? tr("Link check, fixed rules, no AI")
        : re.source === "trick" ? tr("Trick check, fixed rules, no AI") : "";
      txt.append(re.text);
      if (label) txt.append(Object.assign(document.createElement("small"), { textContent: label }));
      li.append(n, txt);
      ol.append(li);
    });
  } else {
    h.textContent = tr("What we checked");
    const ok = [tr("No pressure, payment or code requests found"), hasLink(r.original) ? tr("Links checked: none borrow a company's name") : tr("No links to check")];
    for (const s of ok) {
      const li = document.createElement("li");
      li.append(Object.assign(document.createElement("b"), { className: "n ok", textContent: "✓" }), Object.assign(document.createElement("span"), { textContent: s }));
      ol.append(li);
    }
  }
  body.append(h, ol);
  if (verdict && t?.summary) {
    const p = document.createElement("p");
    p.className = "vsummary detailed-only";
    p.textContent = restorePlaceholders(t.summary, r.redactions);
    body.append(p);
  }
}

function renderVerdict(t: (Triage & { source: string; ms: number }) | undefined, r: LocalResult) {
  const card = $("verdict");
  const word = $("v-h");
  const advice = $("v-advice");
  const meta = $("v-meta");
  meta.replaceChildren();
  advice.hidden = false;
  $("v-acts").hidden = false;
  const reasons = buildReasons(t, r);
  renderSheet(r, reasons);
  if (!t) {
    // Without a verdict from Gemini Nano the fixed checks still give a first warning.
    const strong = r.signals.some((s) => s.strong);
    if (strong) card.dataset.verdict = "suspicious"; else delete card.dataset.verdict;
    const tricked = r.signals.some((s) => s.id === "ai_instruction");
    const modelHere = r.deviceStatus === "available";
    word.textContent = tricked ? VERDICT_WORD.suspicious
      : strong ? tr("Suspicious link found")
      : modelHere ? tr("The on-device check didn't finish") : tr("No quick check on this device");
    advice.textContent = modelHere
      ? tr("Try again, or ask the cloud: only the hidden version is sent.")
      : tr("This browser can't run the quick check on the device. You can ask the cloud, and only the hidden version is sent.");
    renderReasons(reasons, undefined, undefined, r);
    return;
  }
  const { verdict, raised } = finalVerdict(t, r);
  card.dataset.verdict = verdict;
  word.textContent = VERDICT_WORD[verdict];
  advice.textContent = raised
    ? tr("The AI said it looks fine, but the fixed checks found a warning sign, so this is marked Be careful.")
    : (verdict === "scam" && SCAM_ADVICE[t.kind]) || ADVICE[verdict];
  for (const s of [
    tr("Confidence {p}%", { p: Math.round(t.confidence * 100) }),
    t.source === "on_device" ? tr("Gemini Nano on this device") : tr("Checked in the cloud"),
    `${(t.ms / 1000).toFixed(1)} s`,
  ]) meta.append(Object.assign(document.createElement("span"), { className: "num", textContent: s }));
  // When the link check overruled a Safe answer, the model's reassuring summary would contradict the warning.
  renderReasons(reasons, verdict, raised ? undefined : t, r);
}

function renderBorder(r: LocalResult) {
  $("cloud-view").hidden = false;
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
  setPage("loading");
  const card = $("verdict");
  card.dataset.verdict = "loading";
  $("v-h").textContent = tr("Checking on this device…");
  $("v-advice").hidden = false;
  $("v-acts").hidden = true;
  $("ask-box").hidden = true;
  $("v-meta").replaceChildren();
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
let fromExtension = false;
type ExtStorage = { get(k: string): Promise<Record<string, unknown>>; remove(k: string): Promise<void> };
const extSession = (globalThis as unknown as { chrome?: { storage?: { session?: ExtStorage } } }).chrome?.storage?.session;
if (extSession) {
  extSession.get("pending").then(async (r) => {
    const text = typeof r.pending === "string" ? r.pending : "";
    if (!text) return;
    await extSession.remove("pending");
    fromExtension = true;
    setInput("text");
    msg.value = text.slice(0, MAX_MESSAGE);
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
  const sent = cloudLine?.bytes ?? 0;
  $("receipt-total").replaceChildren(
    Object.assign(document.createElement("span"), { textContent: tr("Sent to the cloud") }),
    Object.assign(document.createElement("b"), { textContent: tr("{b} bytes", { b: sent.toLocaleString(lang) }) }),
  );
  $("receipt-total").dataset.sent = String(sent > 0);
  $("receipt").hidden = false;
}

// ---------- one check at a time ----------
// Every new check, "check another", "edit" and re-opening a saved check starts a new run. Answers that arrive for an
// older run (a slow model or cloud call) are dropped instead of overwriting what is on screen now.
let run = 0;

/** Show a problem in the answer column: no spinner, no leftover result, a plain next step. */
function renderProblem(title: string, advice: string) {
  stopLoading();
  const card = $("verdict");
  delete card.dataset.verdict;
  $("v-h").textContent = title;
  const a = $("v-advice");
  a.hidden = false;
  a.textContent = advice;
  $("v-meta").replaceChildren();
  $("v-acts").hidden = true;
  $("ask-box").hidden = true;
  $("v-body").replaceChildren();
}

// ---------- back to the input ----------
function backToInput(clear: boolean) {
  run++;
  stopLoading();
  if (clear) {
    msg.value = "";
    fromExtension = false;
    setShot(null);
    setInput("text");
    $("ocr-note").hidden = true;
  }
  setPage("input");
  renderIntro();
  $("ask-box").hidden = true;
  $("receipt").hidden = true;
  $("cloud-view").hidden = true;
  $("cloud-card").hidden = true;
}
$("again").addEventListener("click", () => { backToInput(true); msg.focus(); });
$("edit").addEventListener("click", () => { backToInput(false); setInput("text"); msg.focus(); });
renderIntro();

// ---------- actions ----------
let shotMs = 0; // screenshot read time, for the receipt; 0 when the message was typed
checkBtn.addEventListener("click", async () => {
  shotMs = 0;
  const myRun = ++run;
  if (inputMode === "shot") {
    if (!shot) { $("check-hint").textContent = tr("Add a screenshot first, or switch to text."); return; }
    checkBtn.disabled = true;
    renderLoading();
    loadingStep = "read";
    let read = "";
    const r0 = performance.now();
    try {
      read = (await readScreenshot(shot)).slice(0, MAX_MESSAGE);
      shotMs = Math.round(performance.now() - r0);
    } catch (e) {
      console.info("[Second Look] screenshot", e);
    }
    checkBtn.disabled = false;
    if (myRun !== run) return; // the person moved on while the screenshot was being read
    stopLoading();
    if (!read) {
      setPage("input");
      const noModel = (await deviceModelStatus()) !== "available";
      renderProblem(
        noModel ? tr("Can't read screenshots here") : tr("Couldn't read this screenshot"),
        noModel
          ? tr("Reading a screenshot needs Chrome's on-device AI, so the image never has to leave this device. Type or paste the text instead. Nothing was sent.")
          : tr("Try a sharper screenshot of just the message, or type the text instead. Nothing was sent."),
      );
      return;
    }
    msg.value = read;
    const note = $("ocr-note");
    note.hidden = false;
    note.textContent = tr("Read from your screenshot on this device. Check the text and fix anything misread.");
    setInput("text");
  }
  const text = msg.value.trim().slice(0, MAX_MESSAGE);
  if (!text) {
    $("check-hint").textContent = tr("Paste a message first, or pick an example.");
    msg.focus();
    return;
  }
  // Japanese and Chinese have no spaces between words, so they are measured in characters instead.
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
  if (cjk ? text.replace(/\s/g, "").length < 12 : text.split(/\s+/).length < 4 || text.length < 20) {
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
    const result = await analyzeLocally(text, (s) => { if (myRun === run) loadingStep = s; });
    if (myRun !== run) return; // an older check finishing late must not replace what is on screen now
    current = result;
    stopLoading();
    setPage("result");
    $("edit").hidden = false;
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
    if (myRun === run) {
      setPage("input");
      renderProblem(tr("Couldn't check this message"), tr("Something went wrong on this device. Try again."));
    }
    console.error(e);
  } finally {
    checkBtn.disabled = false;
  }
});

askBtn.addEventListener("click", async () => {
  if (!current) return;
  const forCheck = current;
  const myRun = run;
  const card = $("cloud-card");
  const body = $("c-body");
  card.hidden = false;
  askBtn.disabled = true;
  $("c-sub").textContent = tr("Sending only the hidden version ({c} characters)…", { c: forCheck.redacted.length });
  body.replaceChildren();
  try {
    const c0 = await analyzeInCloud(forCheck.redacted, forCheck.redactions, settings.cloud_model);
    if (myRun !== run || current !== forCheck) return; // the person moved on to another message
    const c = { ...c0, verdict: combineVerdict(applyThresholds(c0.verdict, c0.confidence), forCheck.signals).verdict };
    // History gets one entry per message: the device's answer when there was one, otherwise the cloud's.
    if (!forCheck.triage) void remember({ verdict: c.verdict, confidence: c.confidence, flags: c.red_flags, source: c.source });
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
    console.error(e);
    if (myRun !== run || current !== forCheck) return;
    $("c-sub").textContent = "";
    const p = document.createElement("p");
    p.className = "error";
    p.textContent = e instanceof LeakBlocked
      ? tr("Stopped before sending: a hidden detail was still in the text. Nothing was sent.")
      : tr("Couldn't get an answer from the cloud. Only the hidden version was ever sent. Try again in a moment.");
    body.append(p);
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
    if (!a || a.expired) {
      askStatus(tr("This question has expired."));
      // Forget it, so the note does not come back every time the app opens.
      try { if (localStorage.getItem("sl-last-ask") === id) localStorage.removeItem("sl-last-ask"); } catch { /* ignore */ }
      return;
    }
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
  // Same guard as the cloud call: if a hidden detail is somehow still in the text, nothing is shared.
  if (findLeaks(current.redacted, current.redactions).length) {
    askStatus(tr("Stopped: a hidden detail was still in the text, so nothing was shared."), "scam");
    return;
  }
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
  if (findLeaks(current.redacted, current.redactions).length) {
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "error", textContent: tr("Not saved: a hidden detail was still in the text.") }));
    return;
  }
  try {
    await (await historyApi()).saveCheck({ redacted: current.redacted, hiddenCount: current.redactions.length, ...r });
    await renderHistory();
  } catch (e) {
    console.error(e);
    historyBody.replaceChildren(Object.assign(document.createElement("p"), { className: "error", textContent: tr("Couldn't save to history. Your check still worked.") }));
  }
}

/** Re-open a saved check. Only the hidden version was ever stored, so names and numbers stay hidden here too. */
function showSaved(it: HistoryItem) {
  run++; // a check still running in the background must not replace this view
  stopLoading();
  current = null;
  const redactions = [...it.redacted.matchAll(/\[([A-Z_]+)_\d+\]/g)].map((m) => ({ kind: m[1], original: m[0], placeholder: m[0] }));
  const signals = messageSignals(it.redacted);
  const r = {
    original: it.redacted, redacted: it.redacted, redactions, privacyLayers: "regex", deviceStatus: "available",
    notes: [], steps: [], signals,
  } as unknown as LocalResult;
  // The saved warning signs already include the link check's own lines; mark the link on the sheet when it matches one.
  const reasons: Reason[] = it.flags.map((f, i) => ({ n: i + 1, text: f, source: "saved" as const }));
  const lower = it.redacted.toLowerCase();
  for (const sg of signals) {
    const at = lower.indexOf(sg.host);
    if (at < 0) continue;
    const mark = { start: at, end: at + sg.host.length, kind: sg.id === "ai_instruction" ? "pressure" as const : "link" as const };
    const same = reasons.find((x) => x.text === signalText(sg));
    if (same) same.mark = mark;
    else reasons.push({ n: reasons.length + 1, text: signalText(sg), source: sg.id === "ai_instruction" ? "trick" : "rules", mark });
  }
  setPage("result");
  renderSheet(r, reasons);
  const when = it.createdAt ? it.createdAt.toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) : tr("Just now");
  $("sheet-src").textContent = tr("From your history");
  $("sheet-when").textContent = when;
  $("desk-sub").textContent = tr("Only the hidden version was saved, so names and numbers stay hidden here too.");
  const card = $("verdict");
  card.dataset.verdict = it.verdict;
  $("v-h").textContent = VERDICT_WORD[it.verdict];
  const advice = $("v-advice");
  advice.hidden = false;
  advice.textContent = ADVICE[it.verdict];
  const meta = $("v-meta");
  meta.replaceChildren(...[
    tr("Checked {when}", { when }),
    tr("Confidence {p}%", { p: Math.round(it.confidence * 100) }),
    it.source === "on_device" ? tr("Gemini Nano on this device") : tr("Checked in the cloud"),
  ].map((t) => Object.assign(document.createElement("span"), { className: "num", textContent: t })));
  $("v-acts").hidden = true;
  $("ask-box").hidden = true;
  $("edit").hidden = true;
  $("receipt").hidden = true;
  $("cloud-view").hidden = true;
  $("cloud-card").hidden = true;
  renderReasons(reasons, it.verdict, undefined, r);
  $("check-root").scrollIntoView({ behavior: "smooth", block: "start" });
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
      const open = document.createElement("button");
      open.type = "button";
      open.className = "history-row";
      // The visible content stays the accessible name; a hidden prefix says what the button does.
      const say = Object.assign(document.createElement("span"), { className: "visually-hidden", textContent: `${tr("Show this check again")}: ` });
      open.append(say, pill, txt, when);
      open.addEventListener("click", () => showSaved(it));
      li.append(open);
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
