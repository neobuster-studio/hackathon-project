// The page a relative opens from an "Ask someone you trust" link: see the hidden version, answer in one tap.
import "./styles/app.css";
import { getAsk, answerAsk, type Answer } from "./ask";
import { ANSWERS, VERDICT_WORD, PRODUCT } from "./ui/content";
import { LOGO } from "./ui/icons";
import { t } from "./i18n";

const app = document.getElementById("app")!;
const id = location.hash.slice(1);

app.innerHTML = `
<div class="shell">
  <header class="topbar"><div class="wordmark">${LOGO}<span>${PRODUCT.name}</span><small>${t(PRODUCT.tagline)}</small></div></header>
  <main class="ask-page">
    <div class="title-row">
      <h1>${t("Someone you know wants your opinion")}</h1>
      <p class="lede">${t("They received this message and aren't sure about it. Personal details were hidden on their device before it was shared with you.")}</p>
    </div>
    <section class="card" aria-labelledby="m-h">
      <h2 id="m-h">${t("The message")}</h2>
      <div class="text ask-text" id="a-msg"><span class="empty-note">${t("Loading…")}</span></div>
      <div id="a-app" class="ask-app" hidden>
        <p class="hint">${t("Second Look's first answer:")} <span id="a-pill" class="pill"></span></p>
        <ul class="reasons" id="a-flags"></ul>
      </div>
    </section>
    <section class="card" id="a-form" aria-labelledby="f-h" hidden>
      <h2 id="f-h">${t("What do you think?")}</h2>
      <div class="answer-list" role="radiogroup" aria-labelledby="f-h"></div>
      <label class="field-label" for="a-note">${t("Add a note (optional)")}</label>
      <textarea id="a-note" maxlength="300" rows="2" placeholder="${t("For example: I'll call you tonight")}"></textarea>
      <div class="actions"><button class="btn btn-primary" id="a-send" type="button" disabled>${t("Send my answer")}</button><span class="hint" id="a-hint"></span></div>
    </section>
  </main>
</div>`;

const $ = <T extends HTMLElement>(x: string) => document.getElementById(x) as T;
let choice: Answer | null = null;

function done(text: string) {
  $("a-form").replaceChildren(Object.assign(document.createElement("p"), { className: "ask-done", textContent: text }));
  $("a-form").hidden = false;
}

async function start() {
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) { $("a-msg").textContent = t("This link is incomplete. Ask them to send it again."); return; }
  const ask = await getAsk(id);
  if (!ask || ask.expired) { $("a-msg").textContent = t("This link has expired or doesn't exist. Questions are kept for 7 days."); return; }
  $("a-msg").textContent = ask.redacted;
  const pill = $("a-pill");
  pill.classList.add(ask.verdict);
  pill.textContent = VERDICT_WORD[ask.verdict];
  const ul = $("a-flags");
  ask.flags.forEach((f) => ul.append(Object.assign(document.createElement("li"), { textContent: f })));
  $("a-app").hidden = false;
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
