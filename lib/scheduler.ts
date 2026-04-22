import { createAdminClient } from "./supabase/admin";
import { getOrgById } from "./db";
import { scoreLead } from "./intent";
import { getSequence, renderTemplate, type Step } from "./sequences";
import { deferForQuietHours, type QuietOpts } from "./quietHours";
import { sendSms } from "./sms";
import { sendEmail } from "./email";
import { placeCall } from "./calls";
import type { Lead, Organization } from "./types";

/**
 * The multi-channel follow-up ENGINE. One `tick()` atomically leases due leads
 * (claim_due_leads RPC), then for each lead: re-scores intent, finds the current
 * sequence step, gates voice behind intent, enforces a per-day frequency cap and
 * quiet hours, dispatches the channel send (dry-run aware), and advances the cadence.
 *
 * Resilient by construction: every lead is processed in its own try/catch so a
 * single bad lead never aborts the batch.
 */

export interface TickResult {
  processed: number;
  sent: number;
  simulated: number;
  skipped: number;
  deferred: number;
}

function startOfDayInTz(now: Date, timezone: string): number {
  // Returns the epoch-ms threshold for "today" in the org's timezone. A timestamp
  // >= this is "today" → frequency cap applies.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const elapsedToday = (get("hour") % 24) * 3600 + get("minute") * 60 + get("second");
  return now.getTime() - elapsedToday * 1000;
}

function sameDay(at: string | null, dayStartMs: number): boolean {
  if (!at) return false;
  return new Date(at).getTime() >= dayStartMs;
}

export async function tick(limit = 50): Promise<TickResult> {
  const sb = createAdminClient();
  const result: TickResult = { processed: 0, sent: 0, simulated: 0, skipped: 0, deferred: 0 };

  const { data: leads, error } = await sb.rpc("claim_due_leads", { p_limit: limit, p_lease_seconds: 120 });
  if (error || !Array.isArray(leads)) return result;

  const orgCache = new Map<string, Organization | null>();
  const getOrg = async (id: string): Promise<Organization | null> => {
    if (orgCache.has(id)) return orgCache.get(id)!;
    const org = await getOrgById(id);
    orgCache.set(id, org);
    return org;
  };

  const now = new Date();

  for (const raw of leads as Lead[]) {
    result.processed += 1;
    try {
      const lead = raw;
      const org = await getOrg(lead.org_id);
      if (!org) {
        await sb.from("leads").update({ next_touch_at: null, claimed_until: null }).eq("id", lead.id);
        result.skipped += 1;
        continue;
      }

      // Terminal states — clear the touch and stop.
      if (lead.opted_out || lead.sequence_paused || lead.booked) {
        await sb.from("leads").update({ next_touch_at: null, claimed_until: null }).eq("id", lead.id);
        result.skipped += 1;
        continue;
      }

      // Re-score intent and persist (so routing + the dashboard stay live).
      const intent = scoreLead(lead, {}, now);
      lead.intent_score = intent.score;
      lead.intent_tier = intent.tier;
      await sb.from("leads").update({ intent_score: intent.score, intent_tier: intent.tier }).eq("id", lead.id);

      const sequence = getSequence(lead.sequence_key);
      const step: Step | undefined = sequence[lead.sequence_step];

      // No step at this index → sequence complete (terminal).
      if (!step) {
        await sb.from("leads").update({ next_touch_at: null, claimed_until: null }).eq("id", lead.id);
        result.skipped += 1;
        continue;
      }

      // Voice gate: skip (don't send) when intent is below the step's threshold.
      if (step.channel === "voice" && lead.intent_score < (step.minIntent ?? 60)) {
        await advance(sb, lead, sequence, step, now);
        result.skipped += 1;
        continue;
      }

      // Frequency cap: max 1 text + 1 voice per lead per calendar day (org tz).
      const dayStart = startOfDayInTz(now, org.timezone);
      if (step.channel === "text" && sameDay(lead.last_text_at, dayStart)) {
        await deferTo(sb, lead.id, nextWindowOpen(now));
        result.deferred += 1;
        continue;
      }
      if (step.channel === "voice" && sameDay(lead.last_voice_at, dayStart)) {
        await deferTo(sb, lead.id, nextWindowOpen(now));
        result.deferred += 1;
        continue;
      }

      // Quiet hours: defer (never drop) text + voice outside the window.
      const quiet: QuietOpts = { timezone: org.timezone, quietStart: org.quiet_start, quietEnd: org.quiet_end };
      const deferred = deferForQuietHours(step.channel, now, quiet);
      if (deferred.getTime() > now.getTime()) {
        await deferTo(sb, lead.id, deferred);
        result.deferred += 1;
        continue;
      }

      // Idempotency key: lead + sequence + step + channel. A unique-violation on
      // (org_id, idempotency_key) inside the senders means another tick handled it.
      const idempotencyKey = `${lead.id}:${lead.sequence_key}:${lead.sequence_step}:${step.channel}`;

      const vars = {
        first_name: lead.first_name || "there",
        location: lead.property_interest || lead.location || "your area",
        agent: org.widget_agent_name || "Alex",
        business_name: org.business_name || org.name,
      };

      let outcome: "sent" | "simulated" | "failed";

      if (step.channel === "text") {
        const body = renderTemplate(step.template, vars);
        const r = await sendSms({ org, lead, body, idempotencyKey });
        outcome = r.status;
      } else if (step.channel === "email") {
        const subject = renderTemplate(step.subject || "A quick note", vars);
        const body = renderTemplate(step.template, vars);
        const r = await sendEmail({ org, lead, subject, body, idempotencyKey });
        outcome = r.status;
      } else {
        // voice
        const call = await placeCall(org, lead);
        const callStatus = call.status === "simulated" ? "simulated" : call.ok ? "sent" : "failed";
        // Write a messages row tracking the voice attempt.
        const { error: vErr } = await sb.from("messages").insert({
          org_id: org.id,
          lead_id: lead.id,
          channel: "voice",
          direction: "outbound",
          body: null,
          status: callStatus === "sent" ? "calling" : callStatus,
          provider_id: call.conversationId ?? null,
          idempotency_key: idempotencyKey,
          meta: { reason: call.reason ?? null, call_status: call.status },
        });
        if (vErr && vErr.code === "23505") {
          // Another tick already placed this call — skip advancing again.
          result.skipped += 1;
          continue;
        }
        if (call.ok) {
          await sb.from("leads").update({ last_voice_at: new Date().toISOString() }).eq("id", lead.id);
          lead.last_voice_at = new Date().toISOString();
        }
        outcome = callStatus;
      }

      if (outcome === "failed") {
        // Don't advance on hard failure; retry on the next tick by nudging the touch out.
        await deferTo(sb, lead.id, new Date(now.getTime() + 30 * 60_000));
        result.skipped += 1;
        continue;
      }

      if (outcome === "simulated") result.simulated += 1;
      else result.sent += 1;

      await advance(sb, lead, sequence, step, now);
    } catch {
      // Never throw out of the loop — release the lease and move on.
      try {
        await sb.from("leads").update({ claimed_until: null }).eq("id", raw.id);
      } catch {
        /* noop */
      }
      result.skipped += 1;
    }
  }

  return result;
}

/**
 * Advance the lead to the next step. Computes the next touch as
 * now + (nextStep.offsetMinutes - currentStep.offsetMinutes) minutes, or clears
 * next_touch_at when the sequence is complete.
 */
async function advance(
  sb: ReturnType<typeof createAdminClient>,
  lead: Lead,
  sequence: Step[],
  step: Step,
  now: Date,
): Promise<void> {
  const nextIndex = lead.sequence_step + 1;
  const nextStep: Step | undefined = sequence[nextIndex];
  if (!nextStep) {
    await sb.from("leads").update({ sequence_step: nextIndex, next_touch_at: null, claimed_until: null }).eq("id", lead.id);
    return;
  }
  const deltaMin = Math.max(0, nextStep.offsetMinutes - step.offsetMinutes);
  const nextTouch = new Date(now.getTime() + deltaMin * 60_000).toISOString();
  await sb.from("leads").update({ sequence_step: nextIndex, next_touch_at: nextTouch, claimed_until: null }).eq("id", lead.id);
}

async function deferTo(sb: ReturnType<typeof createAdminClient>, leadId: string, when: Date): Promise<void> {
  await sb.from("leads").update({ next_touch_at: when.toISOString(), claimed_until: null }).eq("id", leadId);
}

/** Conservative next-window guess for frequency-cap deferrals: ~next morning. */
function nextWindowOpen(now: Date): Date {
  return new Date(now.getTime() + 12 * 60 * 60_000);
}
