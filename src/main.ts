// Second Look — main screen. One question: "Is this message safe?"
import "./styles/app.css";
import { InferenceMode, anyModel, deviceModelStatus } from "./firebase";
import { analyzeLocally, analyzeInCloud, warmUpDevice, type LocalResult } from "./analyze";
import type { Triage } from "./pipeline";
import { PRODUCT, SAMPLES, ADVICE, VERDICT_WORD, FAMILY, FAMILY_LABEL } from "./ui/content";
import { LOGO, DEVICE, CLOUD, ARROW, SHIELD } from "./ui/icons";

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
        <label class="field-label" for="msg">The message</label>
        <textarea id="msg" placeholder="Paste the message here"></textarea>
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
  b.addEventListener("click", () => { msg.value = s.text; msg.focus(); warmUpDevice(); });
  samplesEl.append(b);
}

// Nạp sẵn model khi người dùng bắt đầu nhập / dán (thao tác người dùng = được phép khởi tạo model)
msg.addEventListener("focus", () => { warmUpDevice(); }, { once: true });

// ---------- on-device status ----------
async function refreshDevice() {
  const st = await deviceModelStatus();
  const el = $("device-status");
  el.dataset.state = st;
  const text = {
    available: "On-device AI ready",
    downloadable: "On-device AI available to install",
    downloading: "On-device AI downloading…",
    unavailable: "On-device AI not available here · pattern rules only",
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
refreshDevice();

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
  card.dataset.verdict = t.verdict;
  word.textContent = VERDICT_WORD[t.verdict];
  advice.textContent = ADVICE[t.verdict];
  const h = document.createElement("h3");
  h.textContent = t.red_flags.length ? "Why" : "What we checked";
  const ul = document.createElement("ul");
  ul.className = "reasons";
  const flags = t.red_flags.length ? t.red_flags : ["No pressure, payment or code requests found"];
  flags.forEach((f, i) => {
    const li = document.createElement("li");
    li.textContent = f;
    if (i >= 3) li.className = "detailed-only";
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
    p.textContent = t.summary;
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

function renderLoading() {
  const card = $("verdict");
  delete card.dataset.verdict;
  $("v-h").textContent = "Checking on this device…";
  $("v-advice").textContent = "Hiding personal details first.";
  const body = $("v-body");
  body.replaceChildren();
  const a = document.createElement("span");
  a.className = "skeleton";
  const b = document.createElement("span");
  b.className = "skeleton short";
  body.append(a, b);
}

// ---------- actions ----------
checkBtn.addEventListener("click", async () => {
  const text = msg.value.trim();
  if (!text) {
    $("check-hint").textContent = "Paste a message first, or pick an example.";
    msg.focus();
    return;
  }
  $("check-hint").textContent = "Runs on this device.";
  checkBtn.disabled = true;
  askBtn.disabled = true;
  $("cloud-card").hidden = true;
  renderLoading();
  try {
    current = await analyzeLocally(text);
    renderVerdict(current.triage, current);
    renderBorder(current);
    if (current.notes.length) console.info("[Second Look]", current.notes.join(" | "));
  } catch (e) {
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
    const c = await analyzeInCloud(current.redacted);
    $("cross-note").textContent = `${current.redactions.length} details hidden · sent ${current.redacted.length} characters, no personal details`;
    $("c-sub").textContent = `Gemini in the cloud · ${(c.ms / 1000).toFixed(1)} s · received only the hidden version`;
    const left = document.createElement("div");
    const pill = document.createElement("span");
    pill.className = `pill ${c.verdict}`;
    pill.textContent = VERDICT_WORD[c.verdict];
    const p = document.createElement("p");
    p.style.margin = "12px 0 0";
    p.textContent = c.summary;
    left.append(pill, p);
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
    p.textContent = "Couldn't reach the cloud. Nothing was sent. Try again in a moment.";
    body.append(p);
    console.error(e);
  } finally {
    askBtn.disabled = false;
  }
});
