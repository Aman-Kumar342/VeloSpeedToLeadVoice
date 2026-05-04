import { createClient } from "./supabase/server";
import { SMART_FILTERS } from "./concierge";
import type { Lead } from "./types";

/**
 * Server-only data access for the smart-filter operating queues. Split out of
 * lib/concierge.ts so that module stays client-safe — its constants (SMART_FILTERS,
 * DAILY_WORK_ORDER, status meta, etc.) are imported by client components like
 * SmartFilterRail / LeadsTable, and importing the server Supabase client there
 * would pull `next/headers` into the browser bundle. RLS-scoped (session client).
 */

const dayated = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyFilter(q: any, key: string): any {
  switch (key) {
    case "pla_new":
      return q.eq("lead_status", "new").gte("created_at", dayated(7));
    case "pla_active":
      return q.eq("owner_kind", "automation").in("intent_tier", ["hot", "warm"]).gte("last_activity_at", dayated(3));
    case "conversations":
      return q.eq("lead_status", "active").eq("booked", false);
    case "nudge_needed":
      return q.eq("owner_kind", "automation").eq("booked", false).is("next_touch_at", null).lte("last_activity_at", dayated(3));
    case "new_connect":
      return q.in("lead_status", ["new", "qualify"]).lte("created_at", dayated(8)).gte("created_at", dayated(30));
    case "qualify_engage":
      return q.eq("lead_status", "qualify").gte("last_activity_at", dayated(7));
    case "watch_nurture":
      return q.eq("lead_status", "watch").gte("last_activity_at", dayated(14));
    case "prime_check":
      return q.eq("lead_status", "prime").or(`last_text_at.is.null,last_text_at.lte.${dayated(7)}`);
    case "needs_action_plan":
      return q.in("lead_status", ["new", "qualify", "watch"]).eq("booked", false).is("next_touch_at", null);
    case "needs_ealert":
      return q.eq("journey", "buyer").eq("saved_listings", 0);
    case "needs_market_report":
      return q.eq("journey", "seller").is("owner_name", null);
    default:
      return q;
  }
}

/** Leads matching a smart filter (RLS-scoped, hottest first). */
export async function getSmartFilterLeads(orgId: string, key: string): Promise<Lead[]> {
  const sb = createClient();
  if (key === "manual_gate") {
    const { data: tasks } = await sb.from("manual_tasks").select("lead_id").eq("org_id", orgId).eq("status", "open");
    const ids = Array.from(new Set(((tasks ?? []) as { lead_id: string | null }[]).map((t) => t.lead_id).filter(Boolean))) as string[];
    if (!ids.length) return [];
    const { data } = await sb.from("leads").select("*").eq("org_id", orgId).in("id", ids).order("intent_score", { ascending: false });
    return (data ?? []) as Lead[];
  }
  let q = sb.from("leads").select("*").eq("org_id", orgId).limit(200);
  q = applyFilter(q, key);
  const { data } = await q.order("intent_score", { ascending: false });
  return (data ?? []) as Lead[];
}

/** Count for every smart filter (for the operating-console badges). */
export async function getSmartFilterCounts(orgId: string): Promise<Record<string, number>> {
  const sb = createClient();
  const out: Record<string, number> = {};
  await Promise.all(
    SMART_FILTERS.map(async (f) => {
      if (f.key === "manual_gate") {
        const { count } = await sb.from("manual_tasks").select("*", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "open");
        out[f.key] = count ?? 0;
        return;
      }
      let q = sb.from("leads").select("*", { count: "exact", head: true }).eq("org_id", orgId);
      q = applyFilter(q, f.key);
      const { count } = await q;
      out[f.key] = count ?? 0;
    }),
  );
  return out;
}
