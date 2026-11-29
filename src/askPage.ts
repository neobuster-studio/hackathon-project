// The page a relative opens from an "Ask someone you trust" link: see the hidden version, answer in one tap.
//
// Trust model: anyone can create a question, so the verdict stored with it is only what the sender's app claimed.
// A scammer could create one with their own message marked "safe" and send the link to a victim. So this page
// never shows a "safe" claim: it shows the sender's warning only when there is one, and it runs the fixed checks
// (look-alike links, text aimed at AI checkers) again here, on this device, where nobody can fake them.
import "./styles/app.css";
import "./styles/ask.css";
import { getAsk, answerAsk, type Answer } from "./ask";
import { ANSWERS, VERDICT_WORD, PRODUCT, SIGNAL_TEXT } from "./ui/content";
import { combineVerdict, messageSignals, type Signal } from "./signals";
import { LOGO } from "./ui/icons";
import { t } from "./i18n";

const app = document.getElementById("app")!;
const id = location.hash.slice(1);

// Static frame: constant, translated strings only; everything from the question is set with textContent.
app.innerHTML = `
<div class="askp">
  <header class="askp-bar"><div class="wordmark">${LOGO}<span>${PRODUCT.name}</span></div></header>
  <main class="askp-main">
    <h1>${t("Someone you know wants your opinion")}</h1>
    <p class="askp-sub">${t("They received this message and aren't sure about it. Personal details were hidden on their device before it was shared with you.")}</p>
    <section class="askp-sheet" aria-labelledby="m-h">
      <div class="askp-sheet-head"><h2 id="m-h">${t("The message")}</h2></div>
      <div class="askp-msg" id="a-msg"><span class="askp-muted">${t("Loading…")}</span></div>
      <div class="askp-checks" id="a-app" hidden>
        <p class="askp-checks-head"><span id="a-label"></span> <span id="a-pill" class="pill"></span></p>
        <ul class="reasons" id="a-flags"></ul>
      </div>
    </section>
    <section class="askp-panel" id="a-form" aria-labelledby="f-h" hidden>
      <h2 id="f-h">${t("What do you think?")}</h2>
      <div class="answer-list" role="radiogroup" aria-labelledby="f-h"></div>
      <label class="field-label" for="a-note">${t("Add a note (optional)")}</label>
      <textarea id="a-note" maxlength="300" rows="2" placeholder="${t("For example: I'll call you tonight")}"></textarea>
      <div class="actions"><button class="btn btn-primary" id="a-send" type="button" disabled>${t("Send my answer")}</button><span class="hint" id="a-hint"></span></div>
    </section>
    <p class="askp-note">${t("Second Look never asks you to pay, call a number or sign in. Your answer goes only to the person who asked.")}</p>
  </main>
</div>`;

const $ = <T extends HTMLElement>(x: string) => document.getElementById(x) as T;
let choice: Answer | null = null;

function done(text: string) {
  $("a-form").replaceChildren(Object.assign(document.createElement("p"), { className: "ask-done", textContent: text }));
  $("a-form").hidden = false;
}

/** The hidden version, with placeholders shown as grey boxes like in the app ("phone 1"). */
const PH: Record<string, string> = {
  PHONE: t("phone"), EMAIL: t("email"), OTP: t("code"), CARD: t("card"), IBAN: t("bank account"),
  NUMBER: t("number"), ACCOUNT: t("account"), PERSON: t("name"), ADDRESS: t("address"), URL_QUERY: t("link details"),
};
function renderHidden(el: HTMLElement, text: string) {
  el.replaceChildren();
  let pos = 0;
  for (const m of text.matchAll(/\[([A-Z_]+)_(\d+)\]/g)) {
    if (m.index! > pos) el.append(document.createTextNode(text.slice(pos, m.index)));
    el.append(Object.assign(document.createElement("span"), { className: "chip-hidden", textContent: `${PH[m[1]] ?? t("hidden")} ${m[2]}` }));
    pos = m.index! + m[0].length;
  }
  if (pos < text.length) el.append(document.createTextNode(text.slice(pos)));
}

const signalLine = (s: Signal) => t(SIGNAL_TEXT[s.id], { host: s.host, brand: s.brand ?? "" });

async function start() {
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) { $("a-msg").textContent = t("This link is incomplete. Ask them to send it again."); return; }
  const ask = await getAsk(id);
  if (!ask || ask.expired) { $("a-msg").textContent = t("This link has expired or doesn't exist. Questions can be opened for 7 days."); return; }
  renderHidden($("a-msg"), ask.redacted);

  // Warnings only: the sender's claim if it is a warning, plus fixed checks run again here.
  const local = messageSignals(ask.redacted).filter((s) => s.strong);
  const shown = combineVerdict(ask.verdict, local).verdict;
  if (shown !== "safe") {
    $("a-label").textContent = t("Their quick check said:");
    const pill = $("a-pill");
    pill.classList.add(shown);
    pill.textContent = VERDICT_WORD[shown];
    const ul = $("a-flags");
    const lines = [...(ask.verdict === "safe" ? [] : ask.flags), ...local.map(signalLine)];
    [...new Set(lines)].slice(0, 6).forEach((f) => ul.append(Object.assign(document.createElement("li"), { textContent: f })));
    if (local.length) {
      ul.after(Object.assign(document.createElement("p"), { className: "askp-muted", textContent: t("Link and trick checks were run again on this device, with fixed rules.") }));
    }
    $("a-app").hidden = false;
  }
  if (ask.answer) { done(t("Already answered: “{a}” Thank you.", { a: ANSWERS[ask.answer].label })); return; }

  const list = app.querySelector(".answer-list")!;
  (Object.keys(ANSWERS) as Answer[]).forEach((k) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: `answer ${k}`, textContent: ANSWERS[k].label });
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", "false");
    b.addEventListener("click", () => {
      choice = k;
      list.querySelectorAll("button").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
      $<HTMLButtonElement>("a-send").disabled = false;
    });
    list.append(b);
  });
  $("a-form").hidden = false;
  $("a-send").addEventListener("click", async () => {
    if (!choice) return;
    const send = $<HTMLButtonElement>("a-send");
    send.disabled = true;
    $("a-hint").textContent = t("Sending…");
    try {
      await answerAsk(id, choice, $<HTMLTextAreaElement>("a-note").value);
      done(t("Thank you. They can see your answer now."));
    } catch (e) {
      console.error(e);
      send.disabled = false;
      $("a-hint").textContent = t("Couldn't send. Check your connection and try again.");
    }
  });
}
start().catch((e) => { console.error(e); $("a-msg").textContent = t("Couldn't load this question. Try again later."); });
