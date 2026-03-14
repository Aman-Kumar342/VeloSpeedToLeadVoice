import crypto from "node:crypto";
import { config } from "./config";

function timingSafeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * Twilio request signature: HMAC-SHA1 over (url + sorted POST params), base64,
 * compared to the X-Twilio-Signature header. Skipped (ok) when no auth token.
 */
export function verifyTwilio(url: string, params: Record<string, string>, header: string | null, authToken: string): { ok: boolean; enforced: boolean } {
  if (!authToken) return { ok: true, enforced: false };
  if (!header) return { ok: false, enforced: true };
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = crypto.createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
  return { ok: timingSafeEqual(header, expected), enforced: true };
}

const UNSUB_SECRET = config.app.cronSecret || "velo-unsubscribe";

/** One-click unsubscribe token: `leadId.hmac` (CAN-SPAM). */
export function signUnsubToken(leadId: string): string {
  const hmac = crypto.createHmac("sha256", UNSUB_SECRET).update(leadId).digest("hex").slice(0, 32);
  return `${leadId}.${hmac}`;
}

export function verifyUnsubToken(token: string): string | null {
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const leadId = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expected = crypto.createHmac("sha256", UNSUB_SECRET).update(leadId).digest("hex").slice(0, 32);
  return sig.length === expected.length && timingSafeEqual(sig, expected) ? leadId : null;
}

/**
 * Typeform: header `Typeform-Signature: sha256=<base64 hmac-sha256(rawBody)>`.
 * Returns { ok, enforced }. Skips (ok:true, enforced:false) when no secret set.
 */
export function verifyTypeform(rawBody: string, header: string | null, secret: string): { ok: boolean; enforced: boolean } {
  if (!secret) return { ok: true, enforced: false };
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  return { ok: Boolean(header) && timingSafeEqual(header as string, expected), enforced: true };
}

/**
 * ElevenLabs: header `ElevenLabs-Signature: t=<ts>,v0=<hex hmac-sha256(`${ts}.${rawBody}`)>`.
 */
export function verifyElevenLabs(rawBody: string, header: string | null, secret: string): { ok: boolean; enforced: boolean } {
  if (!secret) return { ok: true, enforced: false };
  if (!header) return { ok: false, enforced: true };
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=").map((s) => s.trim())));
  const ts = parts.t;
  const v0 = parts.v0;
  if (!ts || !v0) return { ok: false, enforced: true };
  const expected = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`, "utf8").digest("hex");
  return { ok: timingSafeEqual(v0, expected), enforced: true };
}
