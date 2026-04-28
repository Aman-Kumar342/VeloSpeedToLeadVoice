import { createAdminClient } from "@/lib/supabase/admin";
import { scoreLead } from "@/lib/intent";
import type { Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Resend event webhook. Maps delivery/engagement events onto the messages row
 * (by provider_id = data.email_id):
 *  - delivered / bounced / complained / opened / clicked
 *  - bounced|complained → lead.opted_out_email = true
 *  - opened → lead_activity(email_open); clicked → lead_activity(email_click) + intent bump
 * Always returns 200.
 */
export async function POST(req: Request) {
  let payload: { type?: string; data?: { email_id?: string } } = {};
  try {
    payload = await req.json();
  } catch {
    return new Response("", { status: 200 });
  }

  const type = String(payload.type || "");
  const emailId = payload.data?.email_id || "";
  if (!emailId) return new Response("", { status: 200 });

  const sb = createAdminClient();
  const { data: row } = await sb.from("messages").select("id, org_id, lead_id, meta").eq("provider_id", emailId).maybeSingle();
  if (!row) return new Response("", { status: 200 });

  const event = type.replace(/^email\./, ""); // e.g. "email.opened" -> "opened"
  const leadId = row.lead_id as string | null;

  // Map the event onto the messages row status.
  const statusMap: Record<string, string> = {
    delivered: "delivered",
    "delivery_delayed": "delayed",
    bounced: "bounced",
    complained: "complained",
    opened: "opened",
    clicked: "clicked",
  };
  const meta = (row.meta as Record<string, unknown>) || {};
  if (statusMap[event]) {
    await sb.from("messages").update({ status: statusMap[event], meta: { ...meta, last_event: event } }).eq("id", row.id);
  }

  if (!leadId) return new Response("", { status: 200 });

  if (event === "bounced" || event === "complained") {
    await sb.from("leads").update({ opted_out_email: true }).eq("id", leadId);
  } else if (event === "opened") {
    await sb.from("lead_activity").insert({
      org_id: row.org_id,
      lead_id: leadId,
      type: "email_open",
      detail: { email_id: emailId },
    });
  } else if (event === "clicked") {
    await sb.from("lead_activity").insert({
      org_id: row.org_id,
      lead_id: leadId,
      type: "email_click",
      detail: { email_id: emailId },
    });
    // Bump intent — a click is a strong engagement signal.
    const { data: leadRow } = await sb.from("leads").select("*").eq("id", leadId).maybeSingle();
    const lead = leadRow as Lead | null;
    if (lead) {
      const intent = scoreLead(lead, { replied: true });
      await sb
        .from("leads")
        .update({ intent_score: intent.score, intent_tier: intent.tier, last_activity_at: new Date().toISOString() })
        .eq("id", leadId);
    }
  }

  return new Response("", { status: 200 });
}
