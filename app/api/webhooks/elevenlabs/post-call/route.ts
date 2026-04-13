import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { getLeadById, getOrgById, updateLeadOutcome } from "@/lib/db";
import { verifyElevenLabs } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSequence, type Step } from "@/lib/sequences";

export const dynamic = "force-dynamic";

/**
 * ElevenLabs post-call webhook — now a sequence ADVANCER. Preserves the HMAC verify
 * and 200-fast behavior, records the voice outcome (messages + lead_activity), then:
 *  - booked  → stop the cadence (clear next_touch_at)
 *  - otherwise → set last_voice_at and advance to the next sequence step.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("ElevenLabs-Signature");

  const v = verifyElevenLabs(raw, sig, config.elevenlabs.webhookSecret);
  if (!v.ok) return NextResponse.json({ error: "invalid_signature" }, { status: 401 });

  let payload: any = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = {};
  }

  const data = payload.data || payload;
  const leadId = data?.conversation_initiation_client_data?.dynamic_variables?.lead_id;
  if (!leadId) return NextResponse.json({ ok: true, note: "no_lead_id" });

  const analysis = data.analysis || {};
  const summary = analysis.transcript_summary || analysis.summary || "";
  const callSuccessful = analysis.call_successful || data.status || "unknown";
  const duration = data?.metadata?.call_duration_secs ?? data?.metadata?.duration ?? null;
  const conversationId = data.conversation_id ?? null;

  const lead = await getLeadById(String(leadId));
  if (!lead) return NextResponse.json({ ok: true, note: "unknown_lead" });

  const booked = Boolean(lead.booked);
  const nowIso = new Date().toISOString();
  const sb = createAdminClient();

  // Record the voice outcome (messages row + lead_activity).
  const succeeded = String(callSuccessful).toLowerCase() === "success";
  await sb.from("messages").insert({
    org_id: lead.org_id,
    lead_id: lead.id,
    channel: "voice",
    direction: "outbound",
    body: null,
    status: succeeded ? "completed" : "failed",
    provider_id: conversationId,
    meta: { summary, call_successful: String(callSuccessful), duration_secs: duration },
  });
  await sb.from("lead_activity").insert({
    org_id: lead.org_id,
    lead_id: lead.id,
    type: "call",
    detail: { summary, call_successful: String(callSuccessful), conversation_id: conversationId },
  });

  // Persist the call outcome on the lead.
  await updateLeadOutcome(String(leadId), {
    status: booked ? "booked" : "called",
    call_successful: String(callSuccessful),
    duration_secs: typeof duration === "number" ? duration : null,
    call_summary: summary,
    conversation_id: conversationId,
    called_at: nowIso,
  });

  if (booked) {
    // Booked → terminal: stop the cadence.
    await sb.from("leads").update({ next_touch_at: null }).eq("id", lead.id);
    return NextResponse.json({ ok: true, advanced: false, booked: true });
  }

  // Not booked → mark the voice touch and advance to the next sequence step.
  const sequence = getSequence(lead.sequence_key);
  const curStep: Step | undefined = sequence[lead.sequence_step];
  const nextIndex = lead.sequence_step + 1;
  const nextStep: Step | undefined = sequence[nextIndex];

  const update: Record<string, unknown> = { last_voice_at: nowIso, sequence_step: nextIndex };
  if (nextStep && curStep) {
    const deltaMin = Math.max(0, nextStep.offsetMinutes - curStep.offsetMinutes);
    update.next_touch_at = new Date(Date.now() + deltaMin * 60_000).toISOString();
  } else {
    update.next_touch_at = null; // sequence complete
  }
  await sb.from("leads").update(update).eq("id", lead.id);

  // Touch the org cache path (kept for parity / future per-org logic).
  await getOrgById(lead.org_id);

  return NextResponse.json({ ok: true, advanced: true });
}
