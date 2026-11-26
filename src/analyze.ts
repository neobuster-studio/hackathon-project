// Private flow: redact on device → judge on device → (only with consent) deeper analysis in the cloud.
import { redact, type Redaction } from "./redact";
import { applyEntities, normalizeTriage, TRIAGE_PROMPT, ENTITY_PROMPT, type Triage } from "./pipeline";
import { deviceEntityModel, deviceTriageModel, cloudTriageModel, deviceModelStatus } from "./firebase";

export interface LocalResult {
  original: string;
  redacted: string;
  redactions: Redaction[];
  /** "regex" = layer 1 only; "regex+nano" = plus layer 2 that hides names/addresses */
  privacyLayers: "regex" | "regex+nano";
  deviceStatus: Awaited<ReturnType<typeof deviceModelStatus>>;
  triage?: Triage & { source: string; ms: number };
  notes: string[];
}

/** Never let the app hang: on timeout, throw so the caller can fall back. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms)),
  ]);
}

// Create the model once and initialise the on-device model once (ONLY_ON_DEVICE waits forever if it was never initialised).
let deviceModels: { entity: ReturnType<typeof deviceEntityModel>; triage: ReturnType<typeof deviceTriageModel> } | null = null;
async function getDeviceModels() {
  if (!deviceModels) {
    const entity = deviceEntityModel();
    const triage = deviceTriageModel();
    await withTimeout(Promise.all([entity.initializeDeviceModel(), triage.initializeDeviceModel()]), 20_000, "On-device model start");
    deviceModels = { entity, triage };
  }
  return deviceModels;
}

/** Warm up the on-device model (called on first user interaction) so the first check is not a cold start. */
let warming: Promise<void> | null = null;
export function warmUpDevice(): Promise<void> {
  if (!warming) {
    warming = (async () => {
      if ((await deviceModelStatus()) !== "available") { warming = null; return; }
      const m = await getDeviceModels();
      // a tiny prompt to load the weights onto the GPU
      await withTimeout(m.entity.generateContent(ENTITY_PROMPT("Hello from the warm-up.")), 90_000, "Warm-up").catch(() => undefined);
    })().catch(() => { warming = null; });
  }
  return warming ?? Promise.resolve();
}

export type Step = "start" | "hide" | "judge";

/** `ms` in the result is the whole wait the user saw (model start + hiding + verdict), not just the verdict call. */
export async function analyzeLocally(input: string, onStep: (s: Step) => void = () => {}): Promise<LocalResult> {
  const t0 = performance.now();
  const notes: string[] = [];
  const r1 = redact(input);
  const deviceStatus = await withTimeout(deviceModelStatus(), 5_000, "Device check").catch(() => "unavailable" as const);
  let { text, redactions } = r1;
  let privacyLayers: LocalResult["privacyLayers"] = "regex";

  let models: Awaited<ReturnType<typeof getDeviceModels>> | null = null;
  if (deviceStatus === "available") {
    onStep("start");
    try {
      await withTimeout(warmUpDevice(), 60_000, "On-device warm-up").catch(() => undefined);
      models = await getDeviceModels();
    } catch (e) {
      notes.push("Could not start the on-device model: " + String(e));
    }
  }

  if (models) {
    // Layer 2: Nano finds person names / addresses. Input is text ALREADY redacted by regex.
    onStep("hide");
    try {
      const res = await withTimeout(models.entity.generateContent(ENTITY_PROMPT(text)), 30_000, "Name/address detection");
      const parsed = JSON.parse(res.response.text()) as { entities?: unknown };
      ({ text, redactions } = applyEntities(text, parsed.entities, redactions));
      privacyLayers = "regex+nano";
    } catch (e) {
      notes.push("On-device name/address detection failed; only pattern-based redaction was applied. " + String(e));
    }

    // Quick verdict on device
    onStep("judge");
    try {
      const res = await withTimeout(models.triage.generateContent(TRIAGE_PROMPT(text)), 30_000, "On-device check");
      const triage = normalizeTriage(JSON.parse(res.response.text()));
      return {
        original: input, redacted: text, redactions, privacyLayers, deviceStatus, notes,
        triage: { ...triage, source: res.response.inferenceSource ?? "on_device", ms: Math.round(performance.now() - t0) },
      };
    } catch (e) {
      notes.push("On-device check failed: " + String(e));
    }
  } else {
    notes.push(`On-device model is ${deviceStatus}. Only pattern-based redaction ran; a quick local verdict is not available.`);
  }
  if (!models && deviceStatus === "available") notes.push("Only pattern-based redaction ran.");
  return { original: input, redacted: text, redactions, privacyLayers, deviceStatus, notes };
}

/** Call only after the user has consented. Sends redacted text only. */
export async function analyzeInCloud(redacted: string, cloudModel?: string) {
  const t0 = performance.now();
  const res = await cloudTriageModel(cloudModel).generateContent(TRIAGE_PROMPT(redacted));
  return { ...normalizeTriage(JSON.parse(res.response.text())), source: res.response.inferenceSource ?? "in_cloud", ms: Math.round(performance.now() - t0) };
}
