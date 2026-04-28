import { config } from "@/lib/config";
import { verifyTwilio } from "@/lib/security";
import { scoreLead } from "@/lib/intent";
import { TAGS } from "@/lib/concierge";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

const STOP_WORDS = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"]);

function twiml(body: string): Response {
  const xml = body
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${body}</Message></Response>`
    : `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`;
  return new Response(xml, { status: 200, headers: { "Content-Type": "text/xml" } });
}

/**
 * Inbound SMS handler. Verifies the Twilio signature, resolves the lead by From
 * phone, handles STOP keywords (opt-out), and otherwise records the reply, pauses
 * the sequence for human handoff, and re-scores intent so a hot reply jumps live.
 * Always returns 200 TwiML fast. Deduped by MessageSid.
 */
export async function POST(req: Request) {
  let params: Record<string, string> = {};
  try {
    const form = await req.formData();
    for (const [k, v] of form.entries()) params[k] = String(v);
  } catch {
    return twiml("");
  }

  const fullUrl = config.app.publicUrl
    ? `${config.app.publicUrl}/api/webhooks/twilio/sms`
    : req.url;
  const v = verifyTwilio(fullUrl, params, req.headers.get("x-twilio-signature"), config.twilio.authToken);
  if (!v.ok) return new Response("invalid signature", { status: 401 });

  const from = params.From || "";
  const bodyText = params.Body || "";
  const messageSid = params.MessageSid || params.SmsSid || "";

  if (!from) return twiml("");

  const sb = createAdminClient();

  // Dedupe by MessageSid — skip if we already recorded this inbound.
  if (messageSid) {
    const { data: existing } = await sb.from("messages").select("id").eq("provider_id", messageSid).maybeSingle();
    if (existing) return twiml("");
  }

  // Resolve the most recent lead for this phone number.
  const { data: leadRow } = await sb
    .from("leads")
    .select("*")
    .eq("phone", from)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const lead = (leadRow as Lead) ?? null;

  const normalized = bodyText.trim().toUpperCase();
  const isStop = STOP_WORDS.has(normalized);

  if (isStop) {
    const nowIso = new Date().toISOString();
    if (lead) {
      await sb
        .from("leads")
        .update({ opted_out: true, opted_out_at: nowIso, sequence_paused: true, next_touch_at: null })
        .eq("id", lead.id);
      await sb.from("messages").insert({
        org_id: lead.org_id,
        lead_id: lead.id,
        channel: "text",
        direction: "inbound",
        body: bodyText,
        status: "replied",
        provider_id: messageSid || null,
        meta: { keyword: normalized },
      });
    }
    return twiml("You're unsubscribed. Reply START to resume.");
  }

  if (lead) {
    // Record the inbound reply.
    await sb.from("messages").insert({
      org_id: lead.org_id,
      lead_id: lead.id,
      channel: "text",
      direction: "inbound",
      body: bodyText,
      status: "replied",
      provider_id: messageSid || null,
      meta: {},
    });
    await sb.from("lead_activity").insert({
      org_id: lead.org_id,
      lead_id: lead.id,
      type: "reply",
      detail: { channel: "text", body: bodyText },
    });

    // Re-score with replied=true so the lead jumps live, pause for human handoff.
    const intent = scoreLead(lead, { replied: true });
    const tags = Array.from(new Set([...(lead.tags ?? []), TAGS.humanHandoff]));
    await sb
      .from("leads")
      .update({
        sequence_paused: true,
        status: "contacted",
        intent_score: intent.score,
        intent_tier: intent.tier,
        tags,
        last_activity_at: new Date().toISOString(),
      })
      .eq("id", lead.id);

    // Open a manual gate so the reply lands in the Manual Gate Queue: a human
    // must review and accept ownership before automation may resume (blueprint
    // Human Handoff recipe).
    await sb.from("manual_tasks").insert({
      org_id: lead.org_id,
      lead_id: lead.id,
      type: "review_accept",
      title: "Lead replied — review & accept ownership",
      priority: "high",
      status: "open",
      blocked_action: "automation",
    });
  }

  // Empty 200 TwiML — no auto-reply, a human takes it from here.
  return twiml("");
}
