// Product name lives in ONE place — rename here only.
export const PRODUCT = { name: "Second Look", tagline: "private scam check" };

// Sample messages to try right away (made up; numbers/addresses are not real).
export const SAMPLES: { label: string; text: string }[] = [
  {
    label: "Bank alert SMS",
    text:
      "Hi Linh Tran, URGENT: your bank account 0123456789012 has been locked. Call +84 912 345 678 or email " +
      "support@secure-bank-verify.com now. Your OTP code is 482913. Verify here: " +
      "https://secure-bank-verify.com/login?session=abc123token",
  },
  {
    label: "Parcel on hold",
    text:
      "Parcel service: your parcel to 12 Nguyen Trai Street, Hanoi could not be delivered. Pay the 1.99 USD " +
      "redelivery fee within 24 hours or it will be returned: https://royalpost-redeliver.top/pay?id=88213",
  },
  {
    label: "Message from family",
    text:
      "Hi Mum, it's me. I dropped my phone in the sink so this is my new number. Can you send 450 USD to my " +
      "friend's account 9704 2290 1188 4521 today? I'll pay you back Friday. Don't call, the mic is broken.",
  },
  {
    label: "Real appointment reminder",
    text:
      "Reminder: your dental check-up with Dr. Anna Lee is on Tuesday 18 November at 10:30. Reply YES to " +
      "confirm or call the clinic on +84 24 3826 1234 to reschedule.",
  },
];

export const ADVICE = {
  scam: "Don't reply, call, pay or click. If it says it's your bank, call the number on the back of your card.",
  suspicious: "Check with the sender another way before you do anything it asks.",
  safe: "No common scam signs found. Still, never share a one-time code with anyone.",
} as const;

export const VERDICT_WORD = { scam: "Likely a scam", suspicious: "Be careful", safe: "Looks safe" } as const;

// Redacted data category → colour family
export const FAMILY: Record<string, "contact" | "identity" | "money"> = {
  PHONE: "contact", EMAIL: "contact",
  PERSON: "identity", ADDRESS: "identity",
  CARD: "money", IBAN: "money", ACCOUNT: "money", NUMBER: "money", OTP: "money", URL_QUERY: "money",
};
export const FAMILY_LABEL = { contact: "Phone numbers and emails", identity: "Names and addresses", money: "Accounts, cards and codes" };
