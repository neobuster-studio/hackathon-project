// Trang thử kỹ thuật (chưa phải giao diện sản phẩm): kiểm chứng hybrid + App Check + cổng riêng tư.
import { makeModel, InferenceMode } from "./firebase";
import { redact } from "./redact";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLTextAreaElement>("input");
const log = $<HTMLPreElement>("log");
const modeSel = $<HTMLSelectElement>("mode");

const print = (s: string) => (log.textContent += s + "\n");

const PROMPT = (text: string) =>
  `You are a scam-detection assistant. Analyze the message below. Placeholders like [EMAIL_1] or [PHONE_1] ` +
  `are redacted personal data; do not treat them as suspicious by themselves. ` +
  `Return JSON with verdict (safe|suspicious|scam), confidence (0-1), red_flags (short phrases) and a one-sentence summary.\n\n` +
  `MESSAGE:\n"""\n${text}\n"""`;

$("btn-download").addEventListener("click", async () => {
  // Phải chạy sau thao tác của người dùng (Chrome user activation)
  const model = makeModel(InferenceMode.PREFER_ON_DEVICE);
  print("Bắt đầu tải/khởi tạo model trên máy…");
  try {
    await model.initializeDeviceModel((v) => print(`  tải: ${Math.round(v * 10000) / 100}%`));
    print("Model trên máy sẵn sàng.");
  } catch (e) {
    print("Không khởi tạo được model trên máy: " + String(e));
  }
});

$("btn-analyze").addEventListener("click", async () => {
  log.textContent = "";
  const { text, redactions } = redact(input.value);
  print(`Đã che ${redactions.length} mục: ${redactions.map((r) => r.placeholder).join(", ") || "(không có)"}`);
  print("--- Văn bản sẽ gửi cho model ---\n" + text + "\n");
  const mode = modeSel.value as (typeof InferenceMode)[keyof typeof InferenceMode];
  const t0 = performance.now();
  try {
    const res = await makeModel(mode).generateContent(PROMPT(text));
    const ms = Math.round(performance.now() - t0);
    print(`Nguồn suy luận: ${res.response.inferenceSource ?? "(SDK không trả về)"} · ${ms} ms`);
    print(JSON.stringify(JSON.parse(res.response.text()), null, 2));
  } catch (e) {
    print("LỖI: " + String(e));
  }
});
