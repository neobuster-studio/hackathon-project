# Devpost submission — Second Look (#BuildHybridAI 2026)

> Copy each section into the matching Devpost field. Platform to select: **Web (Chrome)**.
> Before submitting: make the GitHub repo public (LICENSE already Apache-2.0 → shows in "About"), upload the video as Public on YouTube.

---

## Project name
Second Look

## Tagline (≤ 200 chars)
Ask an AI whether a message is a scam, without handing your personal details to anyone. Gemini Nano hides them on your device first; the cloud only ever sees the hidden version.

## Links
- Live app: https://hackathon-project-1672b.web.app
- Code: https://github.com/neobuster-studio/hackathon-project
- Video: <YouTube link>

---

## Inspiration
Scam messages are written to make people act fast: *"Your account is locked. Call this number. Your code is 482913."* The safest thing is to ask someone before acting, and more and more people ask an AI chatbot. But pasting that message into a chatbot sends the very details a scammer wants (account numbers, phone numbers, one-time codes, names, home addresses) to a server you don't control.

We wanted the second opinion without the leak. On-device AI makes that possible for the first time in an ordinary browser.

## What it does
1. You paste a suspicious text, email or link (or pick one of four examples).
2. **On your device**, Second Look hides personal details: pattern rules catch phone numbers, emails, card and account numbers, IBANs, one-time codes and link tokens; **Gemini Nano** finds names and street addresses that rules can't.
3. **Still on your device**, Gemini Nano gives a traffic-light verdict (*Likely a scam / Be careful / Looks safe*) with plain-language reasons and what to do next.
4. A side-by-side view shows **what stays on this device** and **what would be sent if you ask**, colour-coded by kind of detail.
5. Only if you press *Ask the cloud for a deeper explanation* is the hidden version sent to Gemini in the cloud.
6. Optional history (off by default) keeps only the hidden version, never the original, and can be deleted in one click.

**Simple mode** uses larger type and at most three reasons, for older relatives. **Detailed mode** shows confidence, where each step ran and how long it took, for the family member helping them.

## How we built it
- **Firebase AI Logic Hybrid Inference SDK** (web, `firebase/ai`). One JSON schema drives both models: `responseConstraint` on device, `responseJsonSchema` in the cloud, so the UI never cares where an answer came from. `inferenceSource` is shown in Detailed mode.
- **Explicit inference modes instead of a silent fallback.** Local steps use `ONLY_ON_DEVICE`; the cloud call uses `ONLY_IN_CLOUD` and runs only after the user presses the button. We deliberately avoided `PREFER_ON_DEVICE` in the product flow: it falls back to the cloud silently, which is the wrong default for a privacy tool.
- **Layered privacy gate.** Layer 1 is deterministic TypeScript (with unit tests) and runs on every device. Layer 2 is Gemini Nano, and its output is only applied when an entity appears **verbatim** in the message, so a hallucinated name can't corrupt the text.
- **App Check** with Fraud Defense (reCAPTCHA Enterprise) in production, debug tokens in development.
- **Anonymous Authentication + Cloud Firestore** for the opt-in history, with security rules that validate every field and limit each user to their own documents. This code is lazy-loaded only when history is turned on (initial JS 137 kB instead of 673 kB).
- **Remote Config** holds the verdict thresholds and the cloud model name, versioned in the repo and deployed with the app.
- **Firebase Hosting**. The same code also builds as a **Chrome extension** (MV3) page.
- Vite + TypeScript, no UI framework. Self-hosted Manrope font; icons drawn for the project.

## Challenges we ran into
- **A model that repeats placeholders.** Gemini Nano listed `[PHONE_2]` as a "red flag". We added an example to the prompt and a post-filter that drops placeholder-only flags and rewrites the rest in plain words ("Call a phone number").
- **Cold start.** The first on-device call could stall while the model loaded into the GPU. We warm the model up on the user's first interaction (focusing the box or picking an example) and put a timeout on every local step, so the app never hangs and always says what it could and couldn't do.
- **Account numbers that look like phone numbers.** A 13-digit account number was labelled as a phone. The rules now read the words right before a number ("account", "card", "IBAN").
- **No on-device model.** Many visitors won't have Gemini Nano. Pattern redaction still runs, the screen says plainly that names and addresses couldn't be hidden, and the user decides whether to ask the cloud.

## Accomplishments that we're proud of
- On a real sample, the on-device path hid 6 details (person, account, two contacts, one-time code, link token) and returned a verdict in about 4 seconds; the cloud explanation took about 2.5 seconds and received only the hidden text.
- The privacy promise is visible, not just claimed: every detail that was hidden is highlighted in both columns, and the character count that would leave the device is shown before anything is sent.
- It works for people who won't change Chrome flags: the app degrades honestly instead of breaking.

## What we learned
- Hybrid inference is most convincing when the on-device model has a job the cloud can't do for you. Here that job is deciding what is allowed to leave.
- Small models need guard rails more than bigger prompts: schemas, verbatim checks and post-filters made Gemini Nano reliable enough for a safety feature.

## What's next for Second Look
- More on-device languages as Chrome adds them (today: English, Japanese, Spanish, German, French). Vietnamese is our first target.
- A context-menu action in the extension: right-click any message on a page → check it privately.
- Screenshot input (on-device image + text) for scams that arrive as images.

## Built with
firebase-ai-logic, gemini-nano, gemini, firebase-app-check, firebase-authentication, cloud-firestore, firebase-remote-config, firebase-hosting, chrome-built-in-ai, typescript, vite, chrome-extension

## How we used Firebase AI Logic (short answer field)
Hybrid inference is the core of the app. Gemini Nano runs on the device through Firebase AI Logic with `ONLY_ON_DEVICE` to hide names and addresses and to give a quick verdict with structured JSON output; Gemini in the cloud runs with `ONLY_IN_CLOUD` only after explicit consent, on the redacted text. Both share one JSON schema, and `inferenceSource` tells the user where each answer came from.

---

# Video script (≤ 3:00, English subtitles, screen recording only)

Record at 1440×900 in Chrome with Gemini Nano installed. Use Detailed mode unless noted. No face or voice needed: on-screen captions, or a synthetic voice reading the lines.

| Time | Screen | Caption / voice-over |
|---|---|---|
| 0:00–0:12 | A phone-style SMS: the "Bank alert" message | "Your account is locked. Call now. Your code is 482913." Messages like this are built to make you act fast. |
| 0:12–0:25 | A generic chatbot box with the same text pasted, then a red highlight over the account number, phone, OTP, name | Asking an AI is smart. But pasting this sends your account number, phone, one-time code and name to someone else's server. |
| 0:25–0:35 | Second Look home screen, title "Is this message safe?" | Second Look gives you the second opinion without the leak. |
| 0:35–1:05 | Click "Bank alert SMS", press "Check privately". Verdict turns red: *Likely a scam*, reasons. | Gemini Nano runs inside Chrome. It reads the message on this device and answers in about four seconds: likely a scam, and why. |
| 1:05–1:35 | Scroll to the two columns. Hover the colour-coded marks. | Before anything can leave, personal details are hidden on the device. Rules catch numbers, emails and codes. Gemini Nano finds names and addresses. You see exactly what stays and what would be sent. |
| 1:35–1:55 | Press "Ask the cloud…". Deeper explanation appears; caption under it: "received only the hidden version". | Want more detail? Only now, and only the hidden version, goes to Gemini in the cloud. That's the point of hybrid here: the on-device model decides what is allowed to leave. |
| 1:55–2:10 | Switch to Simple mode: bigger text, three reasons. | Simple mode is for parents and grandparents: big text, a clear answer, what to do next. |
| 2:10–2:25 | Pick "Real appointment reminder" → *Looks safe*. | It doesn't cry wolf: a real reminder comes back safe. |
| 2:25–2:40 | Turn on History; show the saved entry with placeholders; click "Delete my history". | History is off by default. If you turn it on, only the hidden version is stored, and you can delete it any time. |
| 2:40–2:55 | Quick cut: the extension page; then a slide listing Firebase AI Logic · App Check · Auth · Firestore · Remote Config · Hosting | Built with Firebase AI Logic hybrid inference, App Check, anonymous Auth, Firestore, Remote Config and Hosting. Web app and Chrome extension, one codebase. |
| 2:55–3:00 | Logo + URL | Second Look. Check privately. |

Checklist before recording: close other tabs; warm the model once (click into the box) so the first check is fast; set the browser zoom to 100%; hide bookmarks bar.
