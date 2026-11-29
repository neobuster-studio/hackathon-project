import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ENTITY_SCHEMA, KINDS } from "./pipeline";
import { deviceLang } from "./i18n";

const env = import.meta.env;

export const app = initializeApp({
  apiKey: env.VITE_FB_API_KEY,
  authDomain: env.VITE_FB_AUTH_DOMAIN,
  projectId: env.VITE_FB_PROJECT_ID,
  storageBucket: env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FB_MESSAGING_SENDER_ID,
  appId: env.VITE_FB_APP_ID,
});

// App Check (required for Firebase AI Logic).
// Dev: debug token → the SDK prints a token to the console; register it in the Firebase console.
// VITE_APPCHECK_DEBUG=true: used for the extension build (reCAPTCHA does not work on chrome-extension:// origins).
if (env.DEV || env.VITE_APPCHECK_DEBUG === "true") {
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}
initializeAppCheck(app, {
  // In debug mode the provider is not called; production uses a Fraud Defense (reCAPTCHA Enterprise) site key.
  provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY || "debug-placeholder"),
  isTokenAutoRefreshEnabled: true,
});

const ai = getAI(app, { backend: new GoogleAIBackend() });

// One JSON schema shared by on-device (responseConstraint) and cloud (responseJsonSchema)
export const TRIAGE_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["safe", "suspicious", "scam"] },
    confidence: { type: "number" },
    kind: { type: "string", enum: [...KINDS] },
    red_flags: { type: "array", items: { type: "string" } },
    evidence: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
  required: ["verdict", "confidence", "kind", "red_flags", "evidence", "summary"],
};

type Mode = (typeof InferenceMode)[keyof typeof InferenceMode];

function build(mode: Mode, schema: { [key: string]: unknown }, cloudModel = "gemini-3.5-flash-lite", image = false): GenerativeModel {
  const text = { type: "text" as const, languages: [...new Set(["en", deviceLang])] };
  return getGenerativeModel(ai, {
    mode,
    onDeviceParams: {
      // Declare the user's language so Nano answers in it (only languages it supports; others fall back to English).
      // Only the screenshot reader asks for image input: declaring it makes Chrome load the vision part of the
      // model too, which is heavy on the GPU and made the whole machine stall for seconds on every page open.
      createOptions: {
        expectedInputs: image ? [text, { type: "image" as const }] : [text],
        expectedOutputs: [{ type: "text", languages: [deviceLang] }],
      },
      promptOptions: { responseConstraint: schema },
    },
    inCloudParams: {
      model: cloudModel,
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
    },
  });
}

// Privacy: do NOT use PREFER_ON_DEVICE in the product flow — it falls back to the cloud without asking.
// On device = ONLY_ON_DEVICE; cloud = ONLY_IN_CLOUD, called only after the user consents.
export const deviceTriageModel = () => build(InferenceMode.ONLY_ON_DEVICE, TRIAGE_SCHEMA);
export const deviceEntityModel = () => build(InferenceMode.ONLY_ON_DEVICE, ENTITY_SCHEMA);
export const cloudTriageModel = (cloudModel?: string) => build(InferenceMode.ONLY_IN_CLOUD, TRIAGE_SCHEMA, cloudModel);
export const anyModel = (mode: Mode) => build(mode, TRIAGE_SCHEMA);

// Screenshot reading: ONLY_ON_DEVICE, never a cloud fallback. A screenshot can't be redacted before it is read,
// so the image must never leave the device; only the text read from it goes through the privacy gate.
export const OCR_SCHEMA = {
  type: "object",
  properties: { message: { type: "string" } },
  required: ["message"],
};
export const deviceOcrModel = () => build(InferenceMode.ONLY_ON_DEVICE, OCR_SCHEMA, undefined, true);

/** Is the on-device model ready? Check first so ONLY_ON_DEVICE doesn't block for minutes on a model download.
 *  Never waits more than 5 s: in some Chrome set-ups availability() never settles, which used to leave the
 *  screenshot check spinning forever. No answer in time counts as "unavailable". */
export async function deviceModelStatus(): Promise<"available" | "downloadable" | "downloading" | "unavailable"> {
  const LM = (globalThis as unknown as { LanguageModel?: { availability: () => Promise<string> } }).LanguageModel;
  if (!LM) return "unavailable";
  try {
    const s = await Promise.race([
      LM.availability(),
      new Promise<string>((resolve) => setTimeout(() => resolve("unavailable"), 5_000)),
    ]);
    return s === "available" || s === "downloadable" || s === "downloading" ? s : "unavailable";
  } catch {
    return "unavailable";
  }
}

export { InferenceMode };
