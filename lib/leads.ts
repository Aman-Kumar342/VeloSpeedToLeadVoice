import { normalizePhone } from "./phone";
import { resolveVertical } from "./verticals";
import type { CountryCode } from "libphonenumber-js";

export interface RawLeadInput {
  name?: string;
  phone?: string;
  email?: string;
  service?: string;
  issue?: string;
  location?: string;
  urgency?: string;
  consent?: boolean | string | null;
  verticalHint?: string;
}

export interface NormalizedLead {
  name: string;
  first_name: string;
  phone: string;
  phone_valid: boolean;
  phone_country: string | null;
  email: string;
  service: string;
  issue: string;
  location: string;
  urgency: string;
  consent: boolean | null;
  vertical: string;
  status: string;
}

const clean = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());

function parseConsent(v: unknown): boolean | null {
  if (v === true || v === false) return v;
  if (v === undefined || v === null || v === "") return null;
  const s = String(v).toLowerCase();
  if (["yes", "true", "1", "on", "i agree", "agree"].includes(s)) return true;
  if (["no", "false", "0", "off"].includes(s)) return false;
  return null;
}

export function normalizeLead(input: RawLeadInput, defaultCountry: CountryCode = "US"): { lead: NormalizedLead; errors: string[] } {
  const errors: string[] = [];
  const name = clean(input.name) || "there";
  const firstName = name.split(/\s+/)[0] || "there";

  const phoneResult = normalizePhone(input.phone, defaultCountry);
  if (!phoneResult.ok) errors.push(`invalid_phone:${phoneResult.reason}`);

  const vertical = resolveVertical({ service: clean(input.service), hint: clean(input.verticalHint) });

  const lead: NormalizedLead = {
    name,
    first_name: firstName,
    phone: phoneResult.ok ? (phoneResult.e164 as string) : clean(input.phone),
    phone_valid: phoneResult.ok,
    phone_country: phoneResult.country ?? null,
    email: clean(input.email),
    service: clean(input.service),
    issue: clean(input.issue) || "No details provided.",
    location: clean(input.location),
    urgency: clean(input.urgency),
    consent: parseConsent(input.consent),
    vertical: vertical.key,
    status: phoneResult.ok ? "received" : "not_called",
  };

  return { lead, errors };
}
