// Layer 0: fixed link checks that run on the device with no AI.
// They give the person concrete evidence next to the model's opinion, and still work in browsers without Gemini Nano.
// Pure functions (no DOM, no i18n) so they can be unit tested in Node.

import { BRAND_LIST } from "./brands.ts";

export type SignalId = "lookalike" | "homoglyph" | "mixed_script" | "punycode" | "ip_link" | "userinfo" | "shortener" | "risky_tld";
export interface Signal {
  id: SignalId;
  host: string;
  /** Display name of the imitated company, e.g. "Bank of America". */
  brand?: string;
  /** strong = enough on its own to make a message at least Suspicious. */
  strong: boolean;
}

interface Brand { word: string; name: string; official: RegExp; extra: readonly string[] }

/** Free or abused country endings that a brand would not use for its real site. */
const NOT_OFFICIAL_CC = "tk|ml|ga|cf|gq|cc|ws|su";

const BRANDS: Brand[] = BRAND_LIST.map(([word, name, extra = []]) => ({
  word,
  name,
  extra,
  // brand.com/.net/.org, brand.<country>, brand.co.uk / .com.vn / .co.jp / .gov.uk / .gouv.fr ..., plus any subdomain.
  official: new RegExp(`(?:^|\\.)${word}\\.(?:(?:com|co|ne|or|gov|gouv|gob|go)\\.)?(?:com|net|org|(?!(?:${NOT_OFFICIAL_CC})$)[a-z]{2})$`),
}));

const SHORTENERS = new Set([
  "bit.ly", "bitly.com", "tinyurl.com", "t.co", "is.gd", "v.gd", "cutt.ly", "cutt.us", "rb.gy", "ow.ly", "buff.ly",
  "shorturl.at", "s.id", "t.ly", "tiny.cc", "tiny.one", "rebrand.ly", "goo.gl", "qrco.de", "short.gy", "bit.do",
  "soo.gd", "adf.ly", "shorte.st", "clck.ru", "u.to", "qr.ae", "surl.li", "urlz.fr", "y2u.be", "lnkd.in",
  "shorturl.asia", "tinylink.net", "rotf.lol", "linktr.ee", "t2m.io", "2no.co", "gg.gg", "did.li", "1url.com",
]);

/** Domain endings that are cheap and common in SMS scams. Weak on their own. */
const RISKY_TLDS = new Set([
  "top", "xyz", "icu", "buzz", "cyou", "click", "sbs", "cfd", "rest", "bond", "lol", "mom", "quest", "monster",
  "vip", "work", "fun", "tk", "ml", "ga", "cf", "gq", "zip", "mov", "support", "help", "live", "shop", "online", "site",
  "loan", "win", "bid", "racing", "date", "download", "stream", "party", "review", "trade", "webcam", "men", "kim",
  "country", "cricket", "science", "gdn", "bar", "best", "beauty", "hair", "skin", "makeup", "autos", "boats",
  "homes", "yachts", "motorcycles", "pics", "lat", "uno", "asia", "ink", "life", "world", "today", "space", "store",
  "website", "tech", "pw", "cc", "su", "ws",
]);

const LOOKALIKE_DIGITS: Record<string, string> = { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b" };

/** Domain-like tokens, with or without http(s)://. Letters only in the last label, so prices like "$1.99" never match. */
const HOST_RE = /(https?:\/\/)?([^\s/@:]*@)?((?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]+|\p{L}{2,24}))(?![\p{L}\p{N}-])/giu;
const IP_RE = /https?:\/\/(\d{1,3}(?:\.\d{1,3}){3})(?![\d.])/gi;

function owns(host: string, b: Brand): boolean {
  return b.official.test(host) || b.extra.some((d) => host === d || host.endsWith("." + d));
}

function brandIn(host: string): Brand | undefined {
  // Parts split on dots and hyphens, plus each dot-label with hyphens removed ("e-zpass-toll" -> "ezpasstoll").
  const parts = [...host.split(/[.-]/), ...host.split(".").map((l) => l.replace(/-/g, ""))];
  for (const b of BRANDS) {
    const w = b.word;
    // Short words like "ups" must be a whole part, otherwise "upstream" would match.
    // Longer ones may start a part ("paypalsecure") or sit inside a long one ("mypaypal").
    if (parts.some((p) => p === w || (w.length > 5 && p.includes(w)))) return b;
  }
  return undefined;
}

export function linkSignals(text: string): Signal[] {
  const out: Signal[] = [];
  const seen = new Set<string>();
  const add = (s: Signal) => {
    const key = `${s.id}|${s.host}`;
    if (!seen.has(key)) { seen.add(key); out.push(s); }
  };

  for (const m of text.matchAll(IP_RE)) add({ id: "ip_link", host: m[1], strong: true });

  for (const m of text.matchAll(HOST_RE)) {
    const scheme = m[1];
    const userinfo = m[2];
    const raw = m[3].toLowerCase().replace(/^www\./, "");
    const labels = raw.split(".");
    const tld = labels[labels.length - 1];
    if (labels.length < 2) continue;

    if (scheme && userinfo) add({ id: "userinfo", host: raw, strong: true });
    if (/[^\x00-\x7f]/.test(raw)) {
      // Latin mixed with Cyrillic or Greek is a classic disguise ("аpple" with a Cyrillic "а").
      // Vietnamese or French accents are normal Latin letters and are not flagged.
      if (/[a-z]/.test(raw) && /[Ͱ-ϿЀ-ӿ]/.test(raw)) add({ id: "mixed_script", host: raw, strong: true });
      continue; // The rest of the checks assume ASCII.
    }
    if (labels.some((l) => l.startsWith("xn--"))) add({ id: "punycode", host: raw, strong: true });
    if (SHORTENERS.has(raw)) { add({ id: "shortener", host: raw, strong: false }); continue; }

    const brand = brandIn(raw);
    if (brand && !owns(raw, brand)) {
      add({ id: "lookalike", host: raw, brand: brand.name, strong: true });
    } else if (!brand) {
      const plain = raw.replace(/[0-9]/g, (d) => LOOKALIKE_DIGITS[d] ?? d);
      const b2 = plain !== raw ? brandIn(plain) : undefined;
      if (b2 && !owns(raw, b2)) add({ id: "homoglyph", host: raw, brand: b2.name, strong: true });
    }
    if (RISKY_TLDS.has(tld)) add({ id: "risky_tld", host: raw, strong: false });
  }
  return out;
}

type Verdict = "safe" | "suspicious" | "scam";

/** Fixed rules can raise a Safe verdict to Suspicious, never lower one. Scam stays the model's call. */
export function combineVerdict(model: Verdict, signals: Signal[]): { verdict: Verdict; raised: boolean } {
  if (model === "safe" && signals.some((s) => s.strong)) return { verdict: "suspicious", raised: true };
  return { verdict: model, raised: false };
}
