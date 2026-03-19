import { config, features } from "./config";

/** Thin Cal.com v2 client: open slots + create booking. */

function headers(apiVersion: string) {
  return {
    Authorization: `Bearer ${config.calcom.apiKey}`,
    "cal-api-version": apiVersion,
    "Content-Type": "application/json",
  };
}

export interface CalEventType {
  id: number;
  title: string;
  length: number;
}

/** Fetch the operator's Cal.com event types so the user can pick one (no pasted ids). */
export async function getEventTypes(): Promise<CalEventType[]> {
  if (!config.calcom.apiKey) return [];
  try {
    const res = await fetch(`${config.calcom.baseUrl}/event-types`, {
      headers: { Authorization: `Bearer ${config.calcom.apiKey}`, "cal-api-version": "2024-06-14" },
    });
    const json = (await res.json().catch(() => ({}))) as { data?: unknown };
    if (!res.ok) return [];
    const data = json.data;
    // The API returns either a flat array or grouped event types depending on version.
    const arr: Array<Record<string, unknown>> = Array.isArray(data)
      ? (data as Array<Record<string, unknown>>)
      : ((data as { eventTypeGroups?: Array<{ eventTypes?: Array<Record<string, unknown>> }> })?.eventTypeGroups?.flatMap(
          (g) => g.eventTypes ?? [],
        ) ?? []);
    return arr
      .map((e) => ({
        id: Number(e.id),
        title: String(e.title || e.slug || `Event ${e.id}`),
        length: Number(e.lengthInMinutes || e.length || 0),
      }))
      .filter((e) => Number.isFinite(e.id) && e.id > 0);
  } catch {
    return [];
  }
}

function slotWindow(days = 7) {
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + days);
  return { startISO: start.toISOString(), endISO: end.toISOString() };
}

export interface SlotOption {
  start: string;
  label: string;
}

function flattenSlots(data: unknown): string[] {
  if (!data) return [];
  if (Array.isArray(data)) return data.map((s) => (typeof s === "string" ? s : s?.start || s?.time)).filter(Boolean);
  const out: string[] = [];
  for (const value of Object.values(data as Record<string, unknown>)) {
    if (Array.isArray(value)) for (const s of value) out.push((s?.start || s?.time) as string);
  }
  return out.filter(Boolean);
}

export async function getAvailableSlots(opts: { eventTypeId: number | null; timeZone: string; days?: number }): Promise<{ ok: boolean; slots: string[]; reason?: string }> {
  if (!features.calcom || !opts.eventTypeId) return { ok: false, slots: [], reason: "calcom_not_configured" };
  const { startISO, endISO } = slotWindow(opts.days ?? 7);
  const url = new URL(`${config.calcom.baseUrl}/slots`);
  url.searchParams.set("eventTypeId", String(opts.eventTypeId));
  url.searchParams.set("start", startISO);
  url.searchParams.set("end", endISO);
  url.searchParams.set("timeZone", opts.timeZone);
  try {
    const res = await fetch(url, { headers: headers(config.calcom.apiVersionSlots) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, slots: [], reason: `http_${res.status}` };
    return { ok: true, slots: flattenSlots(json?.data) };
  } catch {
    return { ok: false, slots: [], reason: "network_error" };
  }
}

export async function createBooking(opts: {
  eventTypeId: number | null;
  startISO: string;
  name: string;
  email: string;
  phone?: string;
  timeZone: string;
  notes?: string;
}): Promise<{ ok: boolean; booking?: { id: string | number; uid?: string; start: string }; reason?: string }> {
  if (!features.calcom || !opts.eventTypeId) return { ok: false, reason: "calcom_not_configured" };
  const body = {
    start: opts.startISO,
    eventTypeId: Number(opts.eventTypeId),
    attendee: {
      name: opts.name || "Lead",
      email: opts.email || "no-email@example.com",
      timeZone: opts.timeZone,
      language: "en",
      ...(opts.phone ? { phoneNumber: opts.phone } : {}),
    },
    ...(opts.notes ? { metadata: { notes: String(opts.notes).slice(0, 500) } } : {}),
  };
  try {
    const res = await fetch(`${config.calcom.baseUrl}/bookings`, { method: "POST", headers: headers(config.calcom.apiVersionBookings), body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, reason: `http_${res.status}` };
    const d = json?.data || {};
    return { ok: true, booking: { id: d.id, uid: d.uid, start: d.start || opts.startISO } };
  } catch {
    return { ok: false, reason: "network_error" };
  }
}

export function humanizeSlots(slots: string[], timeZone: string, limit = 4): SlotOption[] {
  const seen = new Set<string>();
  const out: SlotOption[] = [];
  for (const iso of slots) {
    if (out.length >= limit) break;
    const label = labelForSlot(iso, timeZone);
    if (label && !seen.has(label)) {
      seen.add(label);
      out.push({ start: iso, label });
    }
  }
  return out;
}

export function labelForSlot(iso: string, timeZone: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "short", day: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
  return `${day} at ${time}`;
}
