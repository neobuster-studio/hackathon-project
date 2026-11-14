import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ENTITY_SCHEMA } from "./pipeline";

const env = import.meta.env;

export const app = initializeApp({
  apiKey: env.VITE_FB_API_KEY,
  authDomain: env.VITE_FB_AUTH_DOMAIN,
  projectId: env.VITE_FB_PROJECT_ID,
  storageBucket: env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FB_MESSAGING_SENDER_ID,
  appId: env.VITE_FB_APP_ID,
});

// App Check (bắt buộc với Firebase AI Logic).
// Dev: debug token → SDK in token ra console, đăng ký token đó trong Firebase console.
// VITE_APPCHECK_DEBUG=true: dùng cho bản extension (origin chrome-extension:// không dùng được reCAPTCHA).
if (env.DEV || env.VITE_APPCHECK_DEBUG === "true") {
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}
initializeAppCheck(app, {
  // Ở chế độ debug, provider không được gọi; production dùng site key Fraud Defense (reCAPTCHA Enterprise).
  provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY || "debug-placeholder"),
  isTokenAutoRefreshEnabled: true,
});

const ai = getAI(app, { backend: new GoogleAIBackend() });

// JSON schema dùng chung cho cả trên máy (responseConstraint) và cloud (responseJsonSchema)
export const TRIAGE_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["safe", "suspicious", "scam"] },
    confidence: { type: "number" },
    red_flags: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
  required: ["verdict", "confidence", "red_flags", "summary"],
};

type Mode = (typeof InferenceMode)[keyof typeof InferenceMode];

function build(mode: Mode, schema: { [key: string]: unknown }, cloudModel = "gemini-3.5-flash-lite"): GenerativeModel {
  return getGenerativeModel(ai, {
    mode,
    onDeviceParams: { promptOptions: { responseConstraint: schema } },
    inCloudParams: {
      model: cloudModel,
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
    },
  });
}

// Riêng tư: KHÔNG dùng PREFER_ON_DEVICE trong luồng sản phẩm — nó tự chuyển lên cloud mà không hỏi.
// Trên máy = ONLY_ON_DEVICE; cloud = ONLY_IN_CLOUD và chỉ gọi sau khi người dùng đồng ý.
export const deviceTriageModel = () => build(InferenceMode.ONLY_ON_DEVICE, TRIAGE_SCHEMA);
export const deviceEntityModel = () => build(InferenceMode.ONLY_ON_DEVICE, ENTITY_SCHEMA);
export const cloudTriageModel = (cloudModel?: string) => build(InferenceMode.ONLY_IN_CLOUD, TRIAGE_SCHEMA, cloudModel);
export const anyModel = (mode: Mode) => build(mode, TRIAGE_SCHEMA);

/** Model trên máy đã sẵn sàng chưa — kiểm tra trước để ONLY_ON_DEVICE không đứng chờ tải model nhiều phút. */
export async function deviceModelStatus(): Promise<"available" | "downloadable" | "downloading" | "unavailable"> {
  const LM = (globalThis as unknown as { LanguageModel?: { availability: () => Promise<string> } }).LanguageModel;
  if (!LM) return "unavailable";
  try {
    const s = await LM.availability();
    return s === "available" || s === "downloadable" || s === "downloading" ? s : "unavailable";
  } catch {
    return "unavailable";
  }
}

export { InferenceMode };
