import type { Channel } from "./types";

/**
 * Per-channel quiet hours. SMS + voice respect a local window (default 09:00-20:00);
 * email is allowed anytime. Outside the window we DEFER (push the touch to the next
 * window open), never drop. POC keys off the org timezone (approximation vs per-lead tz).
 */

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

export interface QuietOpts {
  timezone: string;
  quietStart: string; // "09:00"
  quietEnd: string; // "20:00"
}

/** Is `at` inside the allowed window for this channel? Email is always allowed. */
export function isAllowedNow(channel: Channel, opts: QuietOpts, at: Date = new Date()): boolean {
  if (channel === "email") return true;
  const cur = minutesOfDayInTz(at, opts.timezone);
  const start = hhmmToMinutes(opts.quietStart);
  const end = hhmmToMinutes(opts.quietEnd);
  return start <= end ? cur >= start && cur < end : cur >= start || cur < end;
}

/**
 * If `dueAt` falls outside the window for this channel, return the next time the
 * window opens; otherwise return `dueAt` unchanged. Email is never deferred.
 */
export function deferForQuietHours(channel: Channel, dueAt: Date, opts: QuietOpts): Date {
  if (channel === "email" || isAllowedNow(channel, opts, dueAt)) return dueAt;
  const cur = minutesOfDayInTz(dueAt, opts.timezone);
  const start = hhmmToMinutes(opts.quietStart);
  let addMinutes: number;
  if (cur < start) addMinutes = start - cur;
  else addMinutes = 1440 - cur + start; // past end → tomorrow's open
  return new Date(dueAt.getTime() + addMinutes * 60_000);
}
