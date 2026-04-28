import { config, features } from "./config";
import { createAdminClient } from "./supabase/admin";
import type { Lead, Organization } from "./types";

/**
 * Outbound SMS via Twilio — dry-run aware and idempotent.
 *
 * GOLDEN RULE: when SMS is unconfigured / the org (or global) is in dry-run /
 * sms_enabled is off, we WRITE the messages row with status 'simulated' (no
 * external spend) and treat it as a successful send so the cadence still advances.
 *
 * Never throws — on a provider error we persist status 'failed' and return {ok:false}.
 */

export interface SendSmsArgs {
  org: Organization;
  lead: Lead;
  body: string;
  idempotencyKey?: string;
}

export interface SendResult {
  ok: boolean;
  status: "simulated" | "sent" | "failed";
  providerId?: string | null;
}

const STOP_FOOTER = " Reply STOP to opt out.";

export async function sendSms({ org, lead, body, idempotencyKey }: SendSmsArgs): Promise<SendResult> {
  const sb = createAdminClient();
  const idem = idempotencyKey ?? null;

  const simulate =
    !features.sms ||
    org.dry_run ||
    config.app.dryRunGlobal ||
    !org.sms_enabled;

  if (simulate) {
    const { error } = await sb.from("messages").insert({
      org_id: org.id,
      lead_id: lead.id,
      channel: "text",
      direction: "outbound",
      body,
      status: "simulated",
      idempotency_key: idem,
      meta: { reason: !features.sms ? "sms_not_configured" : org.dry_run ? "org_dry_run" : config.app.dryRunGlobal ? "global_dry_run" : "sms_disabled" },
    });
    // Unique-violation on (org_id, idempotency_key) => already handled by another tick.
    if (error && error.code === "23505") return { ok: true, status: "simulated" };
    await touchLead(lead.id);
    return { ok: true, status: "simulated" };
  }

  // First-text STOP footer (only append if not already present).
  const finalBody = body.toUpperCase().includes("STOP") ? body : body + STOP_FOOTER;

  // Insert the row BEFORE the provider call (idempotency guard). A unique-violation
  // means another tick already dispatched this step — skip the send entirely.
  const { data: row, error: insErr } = await sb
    .from("messages")
    .insert({
      org_id: org.id,
      lead_id: lead.id,
      channel: "text",
      direction: "outbound",
      body: finalBody,
      status: "sending",
      idempotency_key: idem,
      meta: {},
    })
    .select("id")
    .single();

  if (insErr) {
    if (insErr.code === "23505") return { ok: true, status: "sent" }; // already sent by another tick
    return { ok: false, status: "failed" };
  }

  const rowId = row?.id as string | undefined;

  try {
    const sid = config.twilio.accountSid;
    const token = config.twilio.authToken;
    const form = new URLSearchParams();
    form.set("To", lead.phone);
    if (config.twilio.messagingServiceSid) {
      form.set("MessagingServiceSid", config.twilio.messagingServiceSid);
    } else {
      form.set("From", config.twilio.phoneNumber);
    }
    form.set("Body", finalBody);

    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };

    if (!res.ok) {
      if (rowId) await sb.from("messages").update({ status: "failed", meta: { error: json?.message || `http_${res.status}` } }).eq("id", rowId);
      return { ok: false, status: "failed" };
    }

    const providerId = json?.sid ?? null;
    if (rowId) await sb.from("messages").update({ status: "sent", provider_id: providerId }).eq("id", rowId);
    await touchLead(lead.id);
    return { ok: true, status: "sent", providerId };
  } catch (err) {
    if (rowId) await sb.from("messages").update({ status: "failed", meta: { error: (err as Error).message } }).eq("id", rowId);
    return { ok: false, status: "failed" };
  }
}

async function touchLead(leadId: string): Promise<void> {
  const sb = createAdminClient();
  await sb.from("leads").update({ last_text_at: new Date().toISOString() }).eq("id", leadId);
}
