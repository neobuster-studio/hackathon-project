import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";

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
// Dev: bật debug token → SDK in token ra console, đăng ký token đó trong Firebase console.
// VITE_APPCHECK_DEBUG=true: dùng cho bản extension thử nghiệm (origin chrome-extension:// không dùng được reCAPTCHA).
if (env.DEV || env.VITE_APPCHECK_DEBUG === "true") {
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}
initializeAppCheck(app, {
  // Ở chế độ debug, provider không được gọi; production cần site key reCAPTCHA Enterprise thật.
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

export function makeModel(mode: (typeof InferenceMode)[keyof typeof InferenceMode]) {
  return getGenerativeModel(ai, {
    mode,
    onDeviceParams: { promptOptions: { responseConstraint: TRIAGE_SCHEMA } },
    inCloudParams: {
      model: "gemini-3.5-flash-lite",
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: TRIAGE_SCHEMA },
    },
  });
}

export { InferenceMode };
