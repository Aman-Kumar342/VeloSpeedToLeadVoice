import { NextResponse } from "next/server";
import { getOrgBySlug, createLead, updateLeadOutcome } from "@/lib/db";
import { normalizeLead } from "@/lib/leads";
import { pickSequence } from "@/lib/sequences";
import { placeCall } from "@/lib/calls";
import { countryFromTimezone } from "@/lib/phone";

export const dynamic = "force-dynamic";

/**
 * Public lead intake. Creates the lead, then ENROLLS it in a follow-up sequence
 * (speed-to-lead for hot, nurture otherwise) with next_touch_at=now so the cron
 * fires the first touch (the SMS-in-60s, sequence step 0) within ~60s. The
 * scheduler — not this handler — drives the calls.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as Record<string, unknown>));
  const { slug } = body as { slug?: unknown };

  const org = await getOrgBySlug(String(slug || ""));
  if (!org) return NextResponse.json({ ok: false, error: "unknown_business" }, { status: 404 });

  const { lead: normalized, errors } = normalizeLead({
    name: body.name,
    phone: body.phone,
    email: body.email,
    service: body.service,
    issue: body.issue,
    location: body.location,
    urgency: body.urgency,
    consent: body.consent,
    verticalHint: org.default_vertical,
  }, countryFromTimezone(org.timezone));

  const lead = await createLead(org.id, normalized, { type: "public_form" });

  if (errors.length) {
    await updateLeadOutcome(lead.id, { status: "not_called", call_successful: errors.join(",") });
    return NextResponse.json({ ok: true, leadId: lead.id, status: "not_called" });
  }

  // SPEED-TO-LEAD: ring the phone NOW — within seconds of submission, not on the
  // ~60s scheduler. placeCall is dry-run / call-window / agent aware (simulated
  // when dry_run or no agent configured).
  const call = await placeCall(org, lead);
  const now = Date.now();

  // Enroll in the multi-channel sequence as FOLLOW-UP: if the instant call isn't
  // answered or booked, the engine continues later (text → email → another call).
  const sequenceKey = pickSequence(lead.intent_tier || "warm");
  await updateLeadOutcome(lead.id, {
    status: call.status,
    called_at: new Date(now).toISOString(),
    call_successful: call.status === "simulated" ? `dry_run(${call.reason ?? ""})` : call.status,
    conversation_id: call.conversationId ?? null,
    last_voice_at: new Date(now).toISOString(),
    attempts: (lead.attempts ?? 0) + 1,
    last_attempt_at: new Date(now).toISOString(),
    sequence_key: sequenceKey,
    sequence_step: 0,
    sequence_paused: false,
    // follow-ups begin ~15 min later only if they didn't answer/book
    next_touch_at: new Date(now + 15 * 60 * 1000).toISOString(),
  });

  return NextResponse.json({ ok: true, leadId: lead.id, status: call.status, called: true, sequence: sequenceKey });
}
