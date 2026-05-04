import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { scoreLead } from "@/lib/intent";
import type { Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

type BehaviorType = "page_view" | "saved_listing" | "property_view" | "visit";
const VALID: BehaviorType[] = ["page_view", "saved_listing", "property_view", "visit"];

/**
 * Behavioral signal ingestion (service-role). Records a lead_activity row, bumps the
 * matching rollup counter on the lead, refreshes last_activity_at, then recomputes
 * intent and persists it. Returns the new intent score + tier.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const leadId = params.id;
  const body = (await req.json().catch(() => ({}))) as {
    type?: string;
    listing_id?: string;
    detail?: Record<string, unknown>;
  };

  const type = String(body.type || "") as BehaviorType;
  if (!VALID.includes(type)) {
    return NextResponse.json({ ok: false, error: "invalid_type" }, { status: 400 });
  }

  const sb = createAdminClient();
  const { data: leadRow } = await sb.from("leads").select("*").eq("id", leadId).maybeSingle();
  const lead = leadRow as Lead | null;
  if (!lead) return NextResponse.json({ ok: false, error: "unknown_lead" }, { status: 404 });

  const nowIso = new Date().toISOString();

  // Record the raw activity.
  await sb.from("lead_activity").insert({
    org_id: lead.org_id,
    lead_id: lead.id,
    type,
    listing_id: body.listing_id ?? null,
    detail: body.detail ?? {},
  });

  // Bump the matching rollup counter.
  const update: Partial<Lead> = { last_activity_at: nowIso };
  if (type === "saved_listing") update.saved_listings = (lead.saved_listings ?? 0) + 1;
  else if (type === "page_view" || type === "property_view") update.pages_viewed = (lead.pages_viewed ?? 0) + 1;
  else if (type === "visit") update.visits = (lead.visits ?? 0) + 1;

  // Recompute intent against the bumped rollup.
  const projected: Lead = { ...lead, ...update } as Lead;
  const intent = scoreLead(projected);
  update.intent_score = intent.score;
  update.intent_tier = intent.tier;

  await sb.from("leads").update(update).eq("id", lead.id);

  return NextResponse.json({ ok: true, intent_score: intent.score, intent_tier: intent.tier });
}
