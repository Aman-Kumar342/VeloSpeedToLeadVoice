import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

export interface PhoneResult {
  ok: boolean;
  e164?: string;
  country?: string;
  reason?: string;
}

/** Normalize a phone string to E.164. Defaults to US/Canada. */
export function normalizePhone(raw: string | undefined | null, defaultCountry: CountryCode = "US"): PhoneResult {
  if (!raw || typeof raw !== "string") return { ok: false, reason: "empty" };
  try {
    const parsed = parsePhoneNumberFromString(raw.trim(), defaultCountry);
    if (!parsed || !parsed.isValid()) return { ok: false, reason: "invalid" };
    return { ok: true, e164: parsed.number, country: parsed.country || defaultCountry };
  } catch {
    return { ok: false, reason: "parse-error" };
  }
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = String(hhmm).split(":").map((n) => parseInt(n, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function minutesOfDayInTz(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return (h % 24) * 60 + m;
}

const TZ_TO_COUNTRY: Record<string, CountryCode> = {
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "Asia/Dubai": "AE",
  "Asia/Singapore": "SG",
  "Europe/London": "GB",
  "Australia/Sydney": "AU",
  "America/Toronto": "CA",
};

/** Best-effort default phone country for parsing local numbers, from a timezone. */
export function countryFromTimezone(tz?: string): CountryCode {
  if (tz && TZ_TO_COUNTRY[tz]) return TZ_TO_COUNTRY[tz];
  return "US";
}

export interface CallWindowResult {
  allowed: boolean;
  enforced: boolean;
  localTime?: string;
  window?: string;
}

/** Is `now` within the org's allowed calling window for `timezone`? */
export function callWindowGuard(
  opts: { timezone: string; start: string; end: string; enforce: boolean },
  now: Date = new Date(),
): CallWindowResult {
  if (!opts.enforce) return { allowed: true, enforced: false };
  const cur = minutesOfDayInTz(now, opts.timezone);
  const startMin = hhmmToMinutes(opts.start);
  const endMin = hhmmToMinutes(opts.end);
  const within = startMin <= endMin ? cur >= startMin && cur < endMin : cur >= startMin || cur < endMin;
  const localTime = new Intl.DateTimeFormat("en-US", { timeZone: opts.timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: true }).format(now);
  return { allowed: within, enforced: true, localTime, window: `${opts.start}-${opts.end}` };
}
