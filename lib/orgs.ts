import { cookies } from "next/headers";
import { createClient } from "./supabase/server";
import { PIPELINE_STATUSES } from "./concierge";
import type { Campaign, ChatConversation, IntentTier, Lead, LeadActivity, LeadStatus, Message, Organization } from "./types";

/** Read helpers for the authenticated dashboard (RLS-scoped). Server-only. */

export async function getUser() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  return user;
}

export async function getMemberships(): Promise<Organization[]> {
  const sb = createClient();
  const { data } = await sb
    .from("org_members")
    .select("role, organizations(*)")
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as unknown as { organizations: Organization }[];
  return rows.map((r) => r.organizations).filter(Boolean);
}

export async function getActiveOrg(memberships?: Organization[]): Promise<Organization | null> {
  const orgs = memberships ?? (await getMemberships());
  if (orgs.length === 0) return null;
  const wanted = cookies().get("active_org")?.value;
  return orgs.find((o) => o.id === wanted) ?? orgs[0];
}

export async function getLeads(orgId: string, limit = 200): Promise<Lead[]> {
  const sb = createClient();
  const { data } = await sb
    .from("leads")
    .select("*")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as Lead[];
}

export async function getLead(orgId: string, leadId: string): Promise<Lead | null> {
  const sb = createClient();
  const { data } = await sb.from("leads").select("*").eq("org_id", orgId).eq("id", leadId).maybeSingle();
  return (data as Lead) ?? null;
}

export async function getCampaigns(orgId: string): Promise<Campaign[]> {
  const sb = createClient();
  const { data } = await sb.from("campaigns").select("*").eq("org_id", orgId).order("created_at", { ascending: false });
  return (data ?? []) as Campaign[];
}

export async function getCampaign(orgId: string, id: string): Promise<Campaign | null> {
  const sb = createClient();
  const { data } = await sb.from("campaigns").select("*").eq("org_id", orgId).eq("id", id).maybeSingle();
  return (data as Campaign) ?? null;
}

export async function getCampaignLeads(orgId: string, campaignId: string): Promise<Lead[]> {
  const sb = createClient();
  const { data } = await sb
    .from("leads")
    .select("*")
    .eq("org_id", orgId)
    .eq("campaign_id", campaignId)
    .order("created_at", { ascending: false });
  return (data ?? []) as Lead[];
}

/* ==========================================================================
   Pillar 3 read helpers — intent queue, timelines, inbox, funnel, sequences.
   All RLS-scoped (createClient/session). Indexed columns only; no N+1.
   ========================================================================== */

/** Leads ordered by intent (hottest first). Optional tier + due-now filters. */
export async function getLeadQueue(
  orgId: string,
  opts: { tier?: IntentTier; due?: boolean } = {},
): Promise<Lead[]> {
  const sb = createClient();
  let q = sb
    .from("leads")
    .select("*")
    .eq("org_id", orgId)
    .order("intent_score", { ascending: false })
    .limit(200);
  if (opts.tier) q = q.eq("intent_tier", opts.tier);
  if (opts.due) q = q.not("next_touch_at", "is", null).lte("next_touch_at", new Date().toISOString());
  const { data } = await q;
  return (data ?? []) as Lead[];
}

/** Raw behavioral activity for one lead, newest first. */
export async function getLeadActivity(orgId: string, leadId: string): Promise<LeadActivity[]> {
  const sb = createClient();
  const { data } = await sb
    .from("lead_activity")
    .select("*")
    .eq("org_id", orgId)
    .eq("lead_id", leadId)
    .order("occurred_at", { ascending: false })
    .limit(100);
  return (data ?? []) as LeadActivity[];
}

/** Outbound + inbound messages for one lead, newest first. */
export async function getLeadMessages(orgId: string, leadId: string): Promise<Message[]> {
  const sb = createClient();
  const { data } = await sb
    .from("messages")
    .select("*")
    .eq("org_id", orgId)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(100);
  return (data ?? []) as Message[];
}

export interface AgentActivityRow {
  id: string;
  kind: "message" | "activity";
  channel: Message["channel"] | null;
  direction: Message["direction"] | null;
  type: string;
  text: string;
  at: string;
}

/** Recent agent-facing activity: messages + lead_activity merged in JS, newest first. */
export async function getAgentActivity(orgId: string, limit = 30): Promise<AgentActivityRow[]> {
  const sb = createClient();
  const [msgRes, actRes] = await Promise.all([
    sb
      .from("messages")
      .select("id, channel, direction, subject, body, status, created_at")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(limit),
    sb
      .from("lead_activity")
      .select("id, type, detail, occurred_at")
      .eq("org_id", orgId)
      .order("occurred_at", { ascending: false })
      .limit(limit),
  ]);

  const rows: AgentActivityRow[] = [];
  for (const m of (msgRes.data ?? []) as Pick<
    Message,
    "id" | "channel" | "direction" | "subject" | "body" | "status" | "created_at"
  >[]) {
    rows.push({
      id: `m:${m.id}`,
      kind: "message",
      channel: m.channel,
      direction: m.direction,
      type: m.status,
      text: m.subject || m.body || `${m.direction} ${m.channel}`,
      at: m.created_at,
    });
  }
  for (const a of (actRes.data ?? []) as Pick<LeadActivity, "id" | "type" | "detail" | "occurred_at">[]) {
    const text =
      typeof a.detail?.text === "string"
        ? (a.detail.text as string)
        : a.type.replace(/_/g, " ");
    rows.push({ id: `a:${a.id}`, kind: "activity", channel: null, direction: null, type: a.type, text, at: a.occurred_at });
  }

  rows.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
  return rows.slice(0, limit);
}

export interface IntentFunnelData {
  hot: number;
  warm: number;
  cold: number;
  booked: number;
  siteVisits: number;
  repliesToday: number;
}

/** Aggregate counts for the dashboard intent funnel. Uses head/count queries. */
export async function getIntentFunnel(orgId: string): Promise<IntentFunnelData> {
  const sb = createClient();
  const base = () => sb.from("leads").select("*", { count: "exact", head: true }).eq("org_id", orgId);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [hot, warm, cold, booked, siteVisits, replies] = await Promise.all([
    base().eq("intent_tier", "hot"),
    base().eq("intent_tier", "warm"),
    base().eq("intent_tier", "cold"),
    base().eq("booked", true),
    base().gt("visits", 0),
    sb
      .from("messages")
      .select("*", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("direction", "inbound")
      .gte("created_at", startOfToday.toISOString()),
  ]);

  return {
    hot: hot.count ?? 0,
    warm: warm.count ?? 0,
    cold: cold.count ?? 0,
    booked: booked.count ?? 0,
    siteVisits: siteVisits.count ?? 0,
    repliesToday: replies.count ?? 0,
  };
}

export interface InboxData {
  conversations: ChatConversation[];
  inboundMessages: Message[];
}

/**
 * Open chat conversations + recent inbound messages for the inbox view.
 *
 * Defensive about migration 0006 (assigned_to / snoozed_until / last_read_at on
 * conversations, read on messages): we `select("*")` so the query never names a
 * column that may not exist yet, then normalise the new triage fields to safe
 * defaults so callers can rely on them regardless of whether the migration ran.
 */
export async function getInbox(orgId: string): Promise<InboxData> {
  const sb = createClient();
  const [convRes, msgRes] = await Promise.all([
    sb
      .from("chat_conversations")
      .select("*")
      .eq("org_id", orgId)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(100),
    sb
      .from("messages")
      .select("*")
      .eq("org_id", orgId)
      .eq("direction", "inbound")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const conversations = ((convRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
    ...c,
    assigned_to: (c.assigned_to as string | null | undefined) ?? null,
    snoozed_until: (c.snoozed_until as string | null | undefined) ?? null,
    last_read_at: (c.last_read_at as string | null | undefined) ?? null,
  })) as unknown as ChatConversation[];

  const inboundMessages = ((msgRes.data ?? []) as Record<string, unknown>[]).map((m) => ({
    ...m,
    read: (m.read as boolean | undefined) ?? false,
  })) as unknown as Message[];

  return { conversations, inboundMessages };
}

export interface SequenceStatRow {
  sequence_key: string;
  total: number;
  active: number;
  paused: number;
}

/** Per-sequence lead counts (total / active / paused). One scan, aggregated in JS. */
export async function getSequenceStats(orgId: string): Promise<SequenceStatRow[]> {
  const sb = createClient();
  const { data } = await sb
    .from("leads")
    .select("sequence_key, sequence_paused, opted_out")
    .eq("org_id", orgId)
    .limit(5000);

  const rows = (data ?? []) as Pick<Lead, "sequence_key" | "sequence_paused" | "opted_out">[];
  const byKey = new Map<string, SequenceStatRow>();
  for (const r of rows) {
    const key = r.sequence_key || "nurture";
    let stat = byKey.get(key);
    if (!stat) {
      stat = { sequence_key: key, total: 0, active: 0, paused: 0 };
      byKey.set(key, stat);
    }
    stat.total += 1;
    if (r.sequence_paused) stat.paused += 1;
    else if (!r.opted_out) stat.active += 1;
  }
  return Array.from(byKey.values()).sort((a, b) => b.total - a.total);
}

/* ==========================================================================
   Concierge status pipeline + measurement (blueprint §4 + §13).
   All RLS-scoped (createClient). Head/count for aggregates; bounded fetches
   for the board and the speed-to-response approximation.
   ========================================================================== */

/** Lead counts per lead_status — the pipeline columns + archived/dnc. */
export async function getPipelineCounts(orgId: string): Promise<Record<string, number>> {
  const sb = createClient();
  const statuses: LeadStatus[] = [...PIPELINE_STATUSES, "archived", "dnc"];
  const out: Record<string, number> = {};
  await Promise.all(
    statuses.map(async (status) => {
      const { count } = await sb
        .from("leads")
        .select("*", { count: "exact", head: true })
        .eq("org_id", orgId)
        .eq("lead_status", status);
      out[status] = count ?? 0;
    }),
  );
  return out;
}

/** Pipeline leads (status in the five active columns), hottest first. JS buckets them. */
export async function getPipelineLeads(orgId: string): Promise<Lead[]> {
  const sb = createClient();
  const { data } = await sb
    .from("leads")
    .select("*")
    .eq("org_id", orgId)
    .in("lead_status", PIPELINE_STATUSES)
    .order("intent_score", { ascending: false })
    .limit(300);
  return (data ?? []) as Lead[];
}

export interface ConciergeMetrics {
  speedToFirstResponseMin: number | null;
  contactRate: number;
  bookedRate: number;
  qualifiedRate: number;
  handoffActive: number;
  optedOut: number;
  totalLeads: number;
  bookedCount: number;
  repliedCount: number;
}

/** Median minutes between created_at and the earliest outbound message, over a recent sample. */
function medianMinutes(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Math.round(median);
}

/** Best-effort concierge performance numbers for the measurement dashboard. */
export async function getConciergeMetrics(orgId: string): Promise<ConciergeMetrics> {
  const sb = createClient();
  const head = () => sb.from("leads").select("*", { count: "exact", head: true }).eq("org_id", orgId);

  const [totalRes, bookedRes, qualifiedRes, handoffRes, optedRes, repliedRes, recentLeadsRes] = await Promise.all([
    head(),
    head().eq("booked", true),
    head().or("journey.not.is.null,budget.not.is.null"),
    head().in("lead_status", ["active", "prime"]),
    head().eq("opted_out", true),
    // distinct leads with an inbound message
    sb
      .from("messages")
      .select("lead_id")
      .eq("org_id", orgId)
      .eq("direction", "inbound")
      .not("lead_id", "is", null)
      .limit(5000),
    // recent leads for the speed-to-first-response approximation
    sb
      .from("leads")
      .select("id, created_at")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const totalLeads = totalRes.count ?? 0;
  const bookedCount = bookedRes.count ?? 0;
  const qualifiedCount = qualifiedRes.count ?? 0;
  const handoffActive = handoffRes.count ?? 0;
  const optedOut = optedRes.count ?? 0;

  const repliedIds = new Set(
    ((repliedRes.data ?? []) as { lead_id: string | null }[]).map((r) => r.lead_id).filter(Boolean) as string[],
  );
  const repliedCount = repliedIds.size;

  // Speed to first response: earliest outbound message per recent lead, minutes since created.
  let speedToFirstResponseMin: number | null = null;
  const recentLeads = (recentLeadsRes.data ?? []) as { id: string; created_at: string }[];
  const leadIds = recentLeads.map((l) => l.id);
  if (leadIds.length) {
    const { data: outbound } = await sb
      .from("messages")
      .select("lead_id, created_at")
      .eq("org_id", orgId)
      .eq("direction", "outbound")
      .in("lead_id", leadIds)
      .order("created_at", { ascending: true })
      .limit(5000);

    const earliest = new Map<string, string>();
    for (const m of (outbound ?? []) as { lead_id: string | null; created_at: string }[]) {
      if (!m.lead_id || earliest.has(m.lead_id)) continue;
      earliest.set(m.lead_id, m.created_at);
    }
    const minutes: number[] = [];
    for (const lead of recentLeads) {
      const first = earliest.get(lead.id);
      if (!first) continue;
      const delta = (new Date(first).getTime() - new Date(lead.created_at).getTime()) / 60_000;
      if (Number.isFinite(delta) && delta >= 0) minutes.push(delta);
    }
    speedToFirstResponseMin = medianMinutes(minutes);
  }

  const rate = (n: number) => (totalLeads > 0 ? n / totalLeads : 0);

  return {
    speedToFirstResponseMin,
    contactRate: rate(repliedCount),
    bookedRate: rate(bookedCount),
    qualifiedRate: rate(qualifiedCount),
    handoffActive,
    optedOut,
    totalLeads,
    bookedCount,
    repliedCount,
  };
}
