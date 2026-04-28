import { config, features } from "./config";
import { signUnsubToken } from "./security";
import { createAdminClient } from "./supabase/admin";
import type { Lead, Organization } from "./types";
import type { SendResult } from "./sms";

/**
 * Outbound email via Resend — dry-run aware, idempotent, CAN-SPAM compliant.
 *
 * Renders the plain-text body as HTML paragraphs and appends a footer carrying the
 * org's physical mailing address + a one-click unsubscribe link (List-Unsubscribe +
 * List-Unsubscribe-Post for RFC 8058). Never throws.
 */

export interface SendEmailArgs {
  org: Organization;
  lead: Lead;
  subject: string;
  body: string;
  idempotencyKey?: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bodyToParagraphs(body: string): string {
  return body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;line-height:1.55;color:#1b1d19;">${escapeHtml(p.trim()).replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
}

export async function sendEmail({ org, lead, subject, body, idempotencyKey }: SendEmailArgs): Promise<SendResult> {
  const sb = createAdminClient();
  const idem = idempotencyKey ?? null;

  if (!lead.email) {
    // Nothing to send to — record a simulated row so the cadence still advances.
    await sb.from("messages").insert({
      org_id: org.id, lead_id: lead.id, channel: "email", direction: "outbound",
      subject, body, status: "simulated", idempotency_key: idem, meta: { reason: "no_email" },
    });
    return { ok: true, status: "simulated" };
  }

  const simulate = !features.resend || org.dry_run || config.app.dryRunGlobal || !org.email_enabled;

  const unsubUrl = `${config.app.publicUrl}/u/${signUnsubToken(lead.id)}`;
  const physicalAddress = org.physical_address || config.app.physicalAddress || "";

  if (simulate) {
    const { error } = await sb.from("messages").insert({
      org_id: org.id,
      lead_id: lead.id,
      channel: "email",
      direction: "outbound",
      subject,
      body,
      status: "simulated",
      idempotency_key: idem,
      meta: { reason: !features.resend ? "resend_not_configured" : org.dry_run ? "org_dry_run" : config.app.dryRunGlobal ? "global_dry_run" : "email_disabled", unsub: unsubUrl },
    });
    if (error && error.code === "23505") return { ok: true, status: "simulated" };
    await touchLead(lead.id);
    return { ok: true, status: "simulated" };
  }

  const footer = `<hr style="border:none;border-top:1px solid #e7e9e3;margin:22px 0 12px;"/>` +
    `<p style="margin:0;font-size:12px;color:#8a8d85;line-height:1.5;">` +
    (physicalAddress ? `${escapeHtml(physicalAddress)}<br/>` : "") +
    `You're receiving this because you reached out to us. <a href="${unsubUrl}" style="color:#0f9d7e;">Unsubscribe</a>.` +
    `</p>`;

  const html = `<div style="font-family:Inter,-apple-system,Segoe UI,sans-serif;max-width:560px;margin:0 auto;">${bodyToParagraphs(body)}${footer}</div>`;

  // Insert BEFORE provider call (idempotency guard).
  const { data: row, error: insErr } = await sb
    .from("messages")
    .insert({
      org_id: org.id,
      lead_id: lead.id,
      channel: "email",
      direction: "outbound",
      subject,
      body,
      status: "sending",
      idempotency_key: idem,
      meta: { unsub: unsubUrl },
    })
    .select("id")
    .single();

  if (insErr) {
    if (insErr.code === "23505") return { ok: true, status: "sent" };
    return { ok: false, status: "failed" };
  }

  const rowId = row?.id as string | undefined;

  try {
    const res = await fetch(`${config.resend.baseUrl}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.resend.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: org.from_email || config.resend.fromEmail,
        to: lead.email,
        subject,
        html,
        headers: {
          "List-Unsubscribe": `<${unsubUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
    });

    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };

    if (!res.ok) {
      if (rowId) await sb.from("messages").update({ status: "failed", meta: { unsub: unsubUrl, error: json?.message || json?.name || `http_${res.status}` } }).eq("id", rowId);
      return { ok: false, status: "failed" };
    }

    const providerId = json?.id ?? null;
    if (rowId) await sb.from("messages").update({ status: "sent", provider_id: providerId }).eq("id", rowId);
    await touchLead(lead.id);
    return { ok: true, status: "sent", providerId };
  } catch (err) {
    if (rowId) await sb.from("messages").update({ status: "failed", meta: { unsub: unsubUrl, error: (err as Error).message } }).eq("id", rowId);
    return { ok: false, status: "failed" };
  }
}

async function touchLead(leadId: string): Promise<void> {
  const sb = createAdminClient();
  await sb.from("leads").update({ last_email_at: new Date().toISOString() }).eq("id", leadId);
}
