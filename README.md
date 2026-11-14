# Second Look · private scam check

**Ask an AI whether a message is a scam, without handing your personal details to anyone.**

Second Look checks a suspicious text, email or link for scam signs. Before anything can leave your device, it hides the personal details inside the message (names, addresses, phone numbers, emails, account and card numbers, one-time codes) using Chrome's built-in Gemini Nano and local pattern rules. You get a quick traffic-light verdict on the device. Only if you ask for a deeper explanation is the **hidden version** sent to Gemini in the cloud, and the screen shows you, side by side, exactly what would leave.

Built for the **#BuildHybridAI 2026** hackathon with the Firebase AI Logic Hybrid Inference SDK. Platform: **Web (Chrome)**, as a web app and a Chrome extension page that share one codebase.

![Verdict and the device/cloud border](docs/screenshots/detailed-verdict-border.jpg)

## Why hybrid matters here

Most hybrid apps use the on-device model as a fallback for when you're offline. Second Look gives it a different job: **it is the gatekeeper that decides what is allowed to leave the device.**

| Step | Where it runs | Inference mode |
|---|---|---|
| 1. Hide patterns (phone, email, card, IBAN, account, OTP, link tokens) | This device, plain TypeScript | n/a |
| 2. Hide names and street addresses | This device, Gemini Nano | `ONLY_ON_DEVICE` |
| 3. Quick verdict: safe / suspicious / scam + red flags | This device, Gemini Nano | `ONLY_ON_DEVICE` |
| 4. Deeper explanation, **only after the user presses the button** | Cloud, Gemini (via Firebase AI Logic) | `ONLY_IN_CLOUD` |

We deliberately do **not** use `PREFER_ON_DEVICE` in the product flow, because it falls back to the cloud silently. For a privacy tool, the user should always decide what is sent. If the device has no on-device model, step 1 still runs, the screen says that names and addresses could not be hidden, and the user decides whether to ask the cloud.

Other design decisions:

- **No hallucinated redactions.** An entity from Gemini Nano is only hidden if it appears verbatim in the message.
- **Placeholders are not evidence.** Red flags that only repeat a placeholder (`[PHONE_1]`) are filtered out and the rest are rewritten in plain words ("Call a phone number").
- **Never hangs.** Every on-device step has a timeout, and the model is warmed up on the first interaction to avoid a cold-start stall.

## Firebase products used

| Product | Use |
|---|---|
| **Firebase AI Logic** (hybrid inference) | Gemini Nano on the device, Gemini in the cloud, one JSON schema for both (`responseConstraint` / `responseJsonSchema`) |
| **App Check** | Required by AI Logic. reCAPTCHA Enterprise (Fraud Defense) in production, debug tokens in development |
| **Authentication** (anonymous) | A private, account-free identity for the optional history |
| **Cloud Firestore** | Optional history (the Auth + Firestore code is lazy-loaded only when history is turned on, so the first load stays small): **only the hidden version**, off by default, deletable by the user. Security rules restrict each user to their own documents and validate every field |
| **Remote Config** | Verdict thresholds (`scam_min_confidence`, `safe_min_confidence`), number of reasons in Simple mode, cloud model name. The template is versioned in `remoteconfig.template.json` and deployed with the app |
| **Hosting** | The public web app |

## Try it

1. Open the hosted app in **Chrome on desktop**. Pick one of the example messages, or paste your own, then press **Check privately**.
2. For the on-device path: Chrome 139+, enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart, then press **Turn on** next to "On-device AI" in the app. Chrome downloads Gemini Nano once. It needs about 22 GB free disk, and a GPU with more than 4 GB VRAM (or 16 GB RAM with 4 CPU cores), per Chrome's documentation. On-device input languages are currently English, Japanese, Spanish, German and French.
3. Without the on-device model, the app still hides the pattern-based details and lets you ask the cloud.

## Run locally

```bash
npm install
cp .env.example .env.local      # fill in your Firebase web config
npm run dev                      # http://localhost:5173
npm test                         # redaction and pipeline tests (Node 23+)
```

Register the App Check debug token printed in the browser console under *Firebase console → App Check → Apps → Manage debug tokens*.

**Chrome extension:** `VITE_APPCHECK_DEBUG=true npm run build:ext`, then load `dist-ext/` as an unpacked extension. The extension page is a separate origin and needs its own debug token.

**Deploy:** set `VITE_RECAPTCHA_SITE_KEY` (a Fraud Defense / reCAPTCHA Enterprise site key registered in App Check) in `.env.local`, then `npm run deploy` (builds, deploys Hosting, the Firestore rules and the Remote Config template).

## Project layout

```
src/redact.ts      layer 1: pattern redaction (with tests)
src/pipeline.ts    prompts, schemas, entity merge, red-flag cleanup (with tests)
src/analyze.ts     the privacy flow: on-device steps, consent-gated cloud call, timeouts, warm-up
src/firebase.ts    Firebase app, App Check, hybrid models
src/cloud.ts       Remote Config thresholds
src/history.ts     Auth (anonymous) + Firestore history, lazy-loaded
src/main.ts        the screen
firestore.rules    per-user history rules with field validation
extension/         Chrome extension (MV3) page and manifest
```

## Limits

- Pattern rules are tuned for common international formats. Unusual local formats may be missed. The cloud is only ever sent the version shown in the right-hand column, so the user can always see what would leave.
- Verdicts are advice, not a guarantee. When unsure, the app says "Be careful" rather than "Looks safe".

## Credits

Typeface: [Manrope](https://fontsource.org/fonts/manrope) (SIL Open Font License 1.1), self-hosted from `@fontsource/manrope`; see `public/fonts/OFL.txt`. Icons are drawn for this project. Developed with the help of AI coding tools.

## License

Apache License 2.0. See [LICENSE](LICENSE).
