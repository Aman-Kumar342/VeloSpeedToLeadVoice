import { createAdminClient } from "./supabase/admin";
import { config } from "./config";
import type { Lead, Organization, VerticalKey } from "./types";
import type { NormalizedLead } from "./leads";

/**
 * Trusted, service-role data access used by webhooks + the public lead form
 * (which have no logged-in user). BYPASSES RLS — only call from server code.
 */

export async function getOrgBySlug(slug: string): Promise<Organization | null> {
  const sb = createAdminClient();
  const { data } = await sb.from("organizations").select("*").eq("slug", slug).maybeSingle();
  return (data as Organization) ?? null;
}

export async function getOrgById(id: string): Promise<Organization | null> {
  const sb = createAdminClient();
  const { data } = await sb.from("organizations").select("*").eq("id", id).maybeSingle();
  return (data as Organization) ?? null;
}

export async function createLead(orgId: string, n: NormalizedLead, source: Record<string, unknown> = {}): Promise<Lead> {
  const sb = createAdminClient();
  const { data, error } = await sb
    .from("leads")
    .insert({ org_id: orgId, ...n, source })
    .select("*")
    .single();
  if (error) throw new Error(`createLead failed: ${error.message}`);
  return data as Lead;
}

export async function getLeadById(id: string): Promise<Lead | null> {
  const sb = createAdminClient();
  const { data } = await sb.from("leads").select("*").eq("id", id).maybeSingle();
  return (data as Lead) ?? null;
}

export async function updateLeadOutcome(id: string, fields: Partial<Lead>): Promise<void> {
  const sb = createAdminClient();
  await sb.from("leads").update(fields).eq("id", id);
}

/** Resolve the ElevenLabs agent id for a vertical (per-vertical override -> default). */
export function agentIdFor(org: Organization, vertical: VerticalKey): string {
  return org.vertical_overrides?.[vertical]?.agent_id || org.default_agent_id || config.elevenlabs.defaultAgentId || "";
}

/** Resolve the Cal.com event type id for a vertical. */
export function eventTypeIdFor(org: Organization, vertical: VerticalKey): number | null {
  return org.vertical_overrides?.[vertical]?.cal_event_type_id ?? org.default_cal_event_type_id ?? null;
}
