import type { CountryCode } from "libphonenumber-js";
import { createAdminClient } from "./supabase/admin";
import { normalizeLead, type RawLeadInput } from "./leads";
import { placeCall } from "./calls";
import { updateLeadOutcome } from "./db";
import type { Campaign, Lead, Organization } from "./types";

/**
 * Campaign + bulk-call engine. Service-role (server-only): call from API routes /
 * server actions after verifying the user belongs to the org.
 */

export async function createCampaign(orgId: string, opts: { name: string; vertical: string; createdBy?: string | null }): Promise<Campaign> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("campaigns")
    .insert({ org_id: orgId, name: opts.name || "Untitled campaign", vertical: opts.vertical || "generic", status: "draft", created_by: opts.createdBy ?? null })
    .select("*")
    .single();
  if (error) throw new Error(`createCampaign: ${error.message}`);
  return data as Campaign;
}

/** Normalize + bulk-insert leads (optionally attached to a campaign). */
export async function insertLeads(
  orgId: string,
  leads: RawLeadInput[],
  opts: { campaignId?: string | null; defaultCountry?: CountryCode; source?: Record<string, unknown> } = {},
): Promise<{ inserted: number; invalid: number }> {
  const admin = createAdminClient();
  const rows = leads
    .filter((l) => (l.name || l.phone || l.email))
    .map((l) => {
      const { lead } = normalizeLead(l, opts.defaultCountry ?? "US");
      return { org_id: orgId, campaign_id: opts.campaignId ?? null, source: opts.source ?? { type: "import" }, ...lead };
    });
  if (!rows.length) return { inserted: 0, invalid: 0 };
  const invalid = rows.filter((r) => !r.phone_valid).length;
  const { error } = await admin.from("leads").insert(rows);
  if (error) throw new Error(`insertLeads: ${error.message}`);
  return { inserted: rows.length, invalid };
}

/**
 * Place calls for the pending, callable leads in a campaign.
 * Pending = valid phone, not booked, not already calling/booked. Concurrency-capped.
 */
export async function runCampaign(
  org: Organization,
  campaignId: string,
  opts: { limit?: number; concurrency?: number } = {},
): Promise<{ placed: number; skipped: number; total: number }> {
  const admin = createAdminClient();
  await admin.from("campaigns").update({ status: "running" }).eq("id", campaignId).eq("org_id", org.id);

  const limit = Math.max(1, Math.min(opts.limit ?? 100, 500));
  const { data } = await admin
    .from("leads")
    .select("*")
    .eq("org_id", org.id)
    .eq("campaign_id", campaignId)
    .eq("phone_valid", true)
    .eq("booked", false)
    .not("status", "in", "(calling,booked)")
    .order("created_at", { ascending: true })
    .limit(limit);

  const leads = (data ?? []) as Lead[];
  const concurrency = Math.max(1, Math.min(opts.concurrency ?? 3, 5));
  let placed = 0;
  let skipped = 0;
  let idx = 0;

  async function worker() {
    while (idx < leads.length) {
      const lead = leads[idx];
      idx += 1;
      const r = await placeCall(org, lead);
      await updateLeadOutcome(lead.id, {
        status: r.status,
        called_at: new Date().toISOString(),
        call_successful: r.status === "simulated" ? `dry_run(${r.reason})` : r.status,
        conversation_id: r.conversationId ?? null,
        attempts: (lead.attempts ?? 0) + 1,
        last_attempt_at: new Date().toISOString(),
      });
      if (r.ok && (r.status === "calling" || r.status === "simulated")) placed += 1;
      else skipped += 1;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  await admin.from("campaigns").update({ status: "done" }).eq("id", campaignId).eq("org_id", org.id);
  return { placed, skipped, total: leads.length };
}
