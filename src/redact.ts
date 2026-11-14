// Lớp 1 của cổng riêng tư: chạy trên mọi máy, không cần model.
// Che các mẫu dữ liệu nhạy cảm dễ nhận dạng trước khi bất cứ thứ gì rời khỏi máy.

export interface Redaction {
  kind: string;
  original: string;
  placeholder: string;
}

export interface RedactResult {
  text: string;
  redactions: Redaction[];
}

// Thứ tự quan trọng: mẫu cụ thể trước, mẫu chung sau.
const RULES: { kind: string; re: RegExp }[] = [
  { kind: "EMAIL", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // URL có tham số query (thường chứa token/mã phiên) — giữ domain, che phần query
  { kind: "URL_QUERY", re: /(?<=https?:\/\/[^\s?#]+)\?[^\s#]+/g },
  { kind: "IBAN", re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g },
  // Số thẻ: 4 nhóm 4 số (cách bằng dấu cách/gạch) hoặc 15–16 số liền
  { kind: "CARD", re: /\b(?:\d{4}[ -]){3}\d{4}\b|\b\d{15,16}\b/g },
  // OTP / mã xác thực đi kèm từ khoá
  { kind: "OTP", re: /\b(?:otp|code|pin|passcode|verification)\b[^\d\n]{0,20}(\d{4,8})\b/gi },
  // Số điện thoại quốc tế hoặc nội địa (≥ 9 chữ số)
  { kind: "PHONE", re: /(?:\+\d{1,3}[ .-]?)?(?:\(?\d{2,4}\)?[ .-]?){2,4}\d{3,4}\b/g },
  // Dãy số dài còn lại (số tài khoản, CCCD/SSN…)
  { kind: "NUMBER", re: /\b\d{8,}\b/g },
];

export function redact(input: string): RedactResult {
  const redactions: Redaction[] = [];
  const counters: Record<string, number> = {};
  let text = input;
  for (const { kind, re } of RULES) {
    text = text.replace(re, (match: string, ...args: unknown[]) => {
      const group1 = typeof args[0] === "string" ? args[0] : undefined;
      const offset = args.find((a) => typeof a === "number") as number;
      const whole = args.find((a, i) => typeof a === "string" && i > 0 && a.length >= match.length) as string | undefined;
      if (match.startsWith("[") && match.endsWith("]")) return match;
      // PHONE regex dễ ăn nhầm ngày tháng ngắn: bỏ qua nếu < 9 chữ số
      if ((kind === "PHONE" || kind === "NUMBER") && match.replace(/\D/g, "").length < 9) return match;
      // Ngữ cảnh: dãy số đứng sau "account / acct / card / iban" là số tài khoản, không phải SĐT
      let k = kind;
      if ((kind === "PHONE" || kind === "NUMBER") && whole !== undefined) {
        const before = whole.slice(Math.max(0, offset - 24), offset).toLowerCase();
        if (/\b(account|acct|a\/c|card|iban)\b[^\n]{0,12}$/.test(before)) k = "ACCOUNT";
      }
      const n = (counters[k] = (counters[k] ?? 0) + 1);
      const placeholder = `[${k}_${n}]`;
      if (kind === "OTP" && group1) {
        redactions.push({ kind, original: group1, placeholder });
        return match.replace(group1, placeholder);
      }
      redactions.push({ kind: k, original: match, placeholder });
      return placeholder;
    });
  }
  return { text, redactions };
}
