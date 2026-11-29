import { t } from "../i18n";

// Product name lives in ONE place — rename here only.
export const PRODUCT = { name: "Second Look", tagline: "private scam check" };

// Sample messages to try right away (made up; numbers/addresses are not real).
export const SAMPLES: { label: string; text: string }[] = [
  {
    label: t("Bank alert SMS"),
    text:
      "Hi Linh Tran, URGENT: your bank account 0123456789012 has been locked. Call +84 912 345 678 or email " +
      "support@secure-bank-verify.com now. Your OTP code is 482913. Verify here: " +
      "https://secure-bank-verify.com/login?session=abc123token",
  },
  {
    label: t("Parcel on hold"),
    text:
      "Parcel service: your parcel to 12 Nguyen Trai Street, Hanoi could not be delivered. Pay the 1.99 USD " +
      "redelivery fee within 24 hours or it will be returned: https://royalpost-redeliver.top/pay?id=88213",
  },
  {
    label: t("Message from family"),
    text:
      "Hi Mum, it's me. I dropped my phone in the sink so this is my new number. Can you send 450 USD to my " +
      "friend's account 9704 2290 1188 4521 today? I'll pay you back Friday. Don't call, the mic is broken.",
  },
  {
    label: t("Real appointment reminder"),
    text:
      "Reminder: your dental check-up with Dr. Anna Lee is on Tuesday 18 November at 10:30. Reply YES to " +
      "confirm or call the clinic on +84 24 3826 1234 to reschedule.",
  },
];

export const ADVICE = {
  scam: t("Don't reply, call, pay or click. If it says it's your bank, call the number on the back of your card."),
  suspicious: t("Check with the sender another way before you do anything it asks."),
  safe: t("No common scam signs found. Still, never share a one-time code with anyone."),
} as const;

// Advice for a likely scam, matched to what the message pretends to be ("kind" from the model).
export const SCAM_ADVICE: Record<string, string> = {
  bank: t("Don't reply, call or click. Call your bank on the number printed on your card."),
  bill: t("Don't pay from a link in a message. Open the official website or app yourself to check what you owe."),
  delivery: t("Don't pay or click. Track the parcel in the courier's own app or website."),
  family: t("Don't send money. Call them on the number you already have, or ask something only they would know."),
  job: t("Don't pay any fee or move the chat to WhatsApp or Telegram. Real jobs don't pay this much for so little."),
  investment: t("Don't send money or crypto. Guaranteed high returns are a classic scam sign."),
  prize: t("Don't pay a fee to claim a prize you never entered."),
  tech_support: t("Don't install anything or give anyone remote access. Close the page."),
  romance: t("Never send money to someone you have only met online."),
};

// Progress while checking on the device (the first check after opening Chrome loads the model).
export const STEP_TEXT = {
  read: t("Reading the screenshot on this device…"),
  start: t("Starting the on-device AI…"),
  hide: t("Hiding names and addresses…"),
  judge: t("Reading the message for scam signs…"),
} as const;
export const COLD_START_HINT = t("The first check after opening Chrome can take up to a minute while the on-device model loads. The next ones take a few seconds.");

export const VERDICT_WORD = { scam: t("Likely a scam"), suspicious: t("Be careful"), safe: t("Looks safe") } as const;

// Redacted data category → colour family
export const FAMILY: Record<string, "contact" | "identity" | "money"> = {
  PHONE: "contact", EMAIL: "contact",
  PERSON: "identity", ADDRESS: "identity",
  CARD: "money", IBAN: "money", ACCOUNT: "money", NUMBER: "money", OTP: "money", URL_QUERY: "money",
};
export const FAMILY_LABEL = { contact: t("Phone numbers and emails"), identity: t("Names and addresses"), money: t("Accounts, cards and codes") };

// "Ask someone you trust": the three answers a relative can give, as shown to both sides.
export const ANSWERS = {
  scam: { label: t("It's a scam. Don't reply, click or pay."), short: t("Your contact says it's a scam.") },
  fine: { label: t("It looks fine to me."), short: t("Your contact says it looks fine.") },
  call: { label: t("Call me before you do anything."), short: t("Your contact wants you to call them first.") },
} as const;

// Layer 0 fixed checks, no AI. {host} = the link's site, {brand} = the company it imitates.
export const SIGNAL_TEXT: Record<import("../signals").SignalId, string> = {
  lookalike: t("{host} uses the name {brand} but is not {brand}'s website"),
  homoglyph: t("{host} swaps letters for numbers to look like {brand}"),
  mixed_script: t("{host} mixes alphabets to imitate another website"),
  punycode: t("{host} uses hidden characters to imitate another website"),
  ip_link: t("The link goes to a bare number ({host}), not a company website"),
  userinfo: t("The link hides its real destination after an @ sign"),
  shortener: t("{host} is a short link that hides where it really goes"),
  risky_tld: t("{host} uses a cheap web address ending often seen in scams"),
  ai_instruction: t("The message gives orders to AI checkers, a trick to fool apps like this one"),
};
