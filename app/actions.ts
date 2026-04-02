"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveOrg } from "@/lib/orgs";
import { createLead, getOrgById, getLeadById, updateLeadOutcome } from "@/lib/db";
import { normalizeLead } from "@/lib/leads";
import { placeCall } from "@/lib/calls";
import { config } from "@/lib/config";
import { createAgent, buildServerTools, listPhoneNumbers, importTwilioNumber } from "@/lib/elevenlabs";
import { buildSystemPrompt, buildFirstMessage, getVertical } from "@/lib/verticals";
import { ownerKindForStatus, pausesAutomation, TAGS } from "@/lib/concierge";
import type { VerticalKey, LeadStatus } from "@/lib/types";

function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "org";
}

export async function createOrg(formData: FormData) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const name = String(formData.get("name") || "").trim();
  if (!name) return;

  const admin = createAdminClient();
  let slug = slugify(name);
  const { data: existing } = await admin.from("organizations").select("id").eq("slug", slug).maybeSingle();
  if (existing) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;

  // New businesses are call-ready by default: live (no Test mode) + the shared
  // platform voice agent/number/voice pre-assigned, so they call the moment a
  // lead submits — no manual setup. Override per business in Settings.
  const { data: org, error } = await admin
    .from("organizations")
    .insert({
      name,
      slug,
      business_name: name,
      enforce_call_window: false,
      dry_run: false,
      default_agent_id: config.elevenlabs.defaultAgentId || "",
      elevenlabs_phone_number_id: config.elevenlabs.defaultPhoneNumberId || "",
      elevenlabs_voice_id: config.elevenlabs.defaultVoiceId || "",
      created_by: user!.id,
    })
    .select("*")
    .single();
  if (error || !org) throw new Error(error?.message || "create org failed");

  await admin.from("org_members").insert({ org_id: org.id, user_id: user!.id, role: "owner" });

  cookies().set("active_org", org.id, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  redirect("/settings");
}

export async function setActiveOrg(orgId: string) {
  cookies().set("active_org", orgId, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  redirect("/");
}

export async function updateOrgSettings(formData: FormData) {
  const sb = createClient();
  const orgId = String(formData.get("org_id") || "");
  if (!orgId) return;

  const num = (k: string) => {
    const v = String(formData.get(k) || "").trim();
    return v ? Number(v) : null;
  };

  // The settings page has two independent forms that both post here: the main
  // settings form and a small "Website widget" form. Each tags itself with a
  // hidden `form_section` so we only patch the fields it actually owns — a
  // widget save must not clobber the main settings (and vice-versa). Checkboxes
  // are gated on the section (not their own presence) because an unchecked box
  // is simply absent from the FormData.
  const section = String(formData.get("form_section") || "main");
  const has = (k: string) => formData.has(k);
  const patch: Record<string, unknown> = {};

  if (section === "main") {
    patch.business_name = String(formData.get("business_name") || "");
    patch.timezone = String(formData.get("timezone") || "America/New_York");
    patch.default_vertical = String(formData.get("default_vertical") || "generic");
    patch.dry_run = formData.get("dry_run") === "on";
    patch.elevenlabs_voice_id = String(formData.get("elevenlabs_voice_id") || "");
    patch.elevenlabs_phone_number_id = String(formData.get("elevenlabs_phone_number_id") || "");
    patch.default_agent_id = String(formData.get("default_agent_id") || "");
    patch.default_cal_event_type_id = num("default_cal_event_type_id");
    patch.call_window_start = String(formData.get("call_window_start") || "08:00");
    patch.call_window_end = String(formData.get("call_window_end") || "21:00");
    patch.enforce_call_window = formData.get("enforce_call_window") === "on";
  }

  if (section === "widget") {
    // Empty string clears the override so the app falls back to its defaults.
    if (has("widget_agent_name")) patch.widget_agent_name = String(formData.get("widget_agent_name") || "").trim() || null;
    if (has("widget_greeting")) patch.widget_greeting = String(formData.get("widget_greeting") || "").trim() || null;
    if (has("widget_avatar_url")) patch.widget_avatar_url = String(formData.get("widget_avatar_url") || "").trim() || null;
  }

  if (Object.keys(patch).length === 0) return;
  await sb.from("organizations").update(patch).eq("id", orgId);
  revalidatePath("/settings");
  revalidatePath("/");
}

export async function signOut() {
  const sb = createClient();
  await sb.auth.signOut();
  redirect("/login");
}

/** Dashboard convenience: fabricate a lead and run it through the (dry-run) pipeline. */
export async function createTestLead() {
  const org = await getActiveOrg();
  if (!org) return;
  const vk = (org.default_vertical || "roofing") as VerticalKey;
  const sample: Record<string, { service: string; issue: string }> = {
    "real-estate": { service: "Selling my house", issue: "Looking to sell in 60 days and buy bigger." },
    "fleet-management": { service: "Fleet GPS tracking", issue: "12 vans, need tracking + maintenance alerts." },
    "insurance-claims": { service: "Storm damage claim", issue: "Hail cracked my roof last week." },
    roofing: { service: "Roof replacement after hail", issue: "Leak in the bedroom, missing shingles." },
    generic: { service: "Service request", issue: "Please call me to discuss." },
  };
  const s = sample[vk] || sample.roofing;
  const { lead: normalized } = normalizeLead({
    name: "Test Lead",
    phone: "+14155551234",
    email: "test@example.com",
    service: s.service,
    issue: s.issue,
    location: "123 Main St, Austin, TX",
    urgency: "As soon as possible",
    consent: true,
    verticalHint: vk,
  });
  const fullOrg = await getOrgById(org.id);
  if (!fullOrg) return;
  const lead = await createLead(org.id, normalized, { type: "test", created_via: "dashboard" });
  const result = await placeCall(fullOrg, lead);
  await updateLeadOutcome(lead.id, {
    status: result.status,
    called_at: new Date().toISOString(),
    call_successful: result.status === "simulated" ? `dry_run(${result.reason})` : result.status,
  });
  revalidatePath("/");
  revalidatePath("/leads");
}

/** Re-place a call for one lead right now (manual / follow-up). Bind the lead id. */
export async function callLeadNow(leadId: string) {
  const org = await getActiveOrg();
  if (!org) return;
  const [fullOrg, lead] = await Promise.all([getOrgById(org.id), getLeadById(leadId)]);
  if (!fullOrg || !lead || lead.org_id !== org.id) return;
  const r = await placeCall(fullOrg, lead);
  await updateLeadOutcome(lead.id, {
    status: r.status,
    called_at: new Date().toISOString(),
    call_successful: r.status === "simulated" ? `dry_run(${r.reason})` : r.status,
    conversation_id: r.conversationId ?? null,
    attempts: (lead.attempts ?? 0) + 1,
    last_attempt_at: new Date().toISOString(),
  });
  revalidatePath("/leads");
  revalidatePath("/");
}

/**
 * One-click provisioning: create the ElevenLabs voice agent for this business
 * (using its chosen voice + the booking tools), import the Twilio number, and
 * save the agent id + phone-number id — so the user never types those IDs.
 */
export async function provisionVoiceAgent() {
  const org = await getActiveOrg();
  if (!org) return;
  const v = getVertical(org.default_vertical);
  const admin = createAdminClient();
  try {
    const agent = await createAgent({
      name: `Velo — ${org.business_name || org.name}`,
      systemPrompt: buildSystemPrompt(v),
      firstMessage: buildFirstMessage(v),
      voiceId: org.elevenlabs_voice_id || "cjVigY5qzO86Huf0OWal",
      tools: buildServerTools(config.app.publicUrl || "http://localhost:3009"),
    });
    const agentId = (agent.agent_id as string) || (agent.id as string);

    let phoneNumberId = org.elevenlabs_phone_number_id;
    if (!phoneNumberId && config.twilio.accountSid && config.twilio.authToken && config.twilio.phoneNumber) {
      try {
        const list = await listPhoneNumbers();
        const arr = (Array.isArray(list) ? list : (list as { phone_numbers?: unknown[] }).phone_numbers || []) as Array<Record<string, unknown>>;
        const match = arr.find((p) => p.phone_number === config.twilio.phoneNumber);
        if (match) phoneNumberId = (match.phone_number_id as string) || (match.id as string);
        else {
          const imp = await importTwilioNumber({
            phoneNumber: config.twilio.phoneNumber,
            accountSid: config.twilio.accountSid,
            authToken: config.twilio.authToken,
          });
          phoneNumberId = (imp.phone_number_id as string) || (imp.id as string);
        }
      } catch {
        // Number import is optional; the agent is still created.
      }
    }

    await admin
      .from("organizations")
      .update({ default_agent_id: agentId, ...(phoneNumberId ? { elevenlabs_phone_number_id: phoneNumberId } : {}) })
      .eq("id", org.id);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("provisionVoiceAgent failed:", (err as Error).message);
  }
  revalidatePath("/settings");
}

/** Schedule a follow-up (next_follow_up_at + notes) for a lead. */
export async function setFollowUp(formData: FormData) {
  const org = await getActiveOrg();
  if (!org) return;
  const leadId = String(formData.get("lead_id") || "");
  const when = String(formData.get("when") || "");
  const notes = String(formData.get("notes") || "");
  const lead = await getLeadById(leadId);
  if (!lead || lead.org_id !== org.id) return;
  await updateLeadOutcome(leadId, {
    status: "follow_up",
    next_follow_up_at: when ? new Date(when).toISOString() : null,
    follow_up_notes: notes || null,
  });
  revalidatePath("/leads");
}

/* ==========================================================================
   Concierge operating model — status changes, ownership, manual task gates.
   ========================================================================== */

async function ownedLead(leadId: string) {
  const org = await getActiveOrg();
  if (!org) return null;
  const lead = await getLeadById(leadId);
  if (!lead || lead.org_id !== org.id) return null;
  return { org, lead };
}

/** Move a lead through the status lifecycle. Agent-led statuses pause automation. */
export async function setLeadStatus(formData: FormData) {
  const leadId = String(formData.get("lead_id") || "");
  const status = String(formData.get("status") || "") as LeadStatus;
  const ownerName = String(formData.get("owner_name") || "") || null;
  const ctx = await ownedLead(leadId);
  if (!ctx) return;
  const paused = pausesAutomation(status);
  const admin = createAdminClient();
  await admin
    .from("leads")
    .update({
      lead_status: status,
      owner_kind: ownerKindForStatus(status),
      owner_name: ownerName ?? ctx.lead.owner_name,
      sequence_paused: paused,
      next_touch_at: paused ? null : ctx.lead.next_touch_at,
      status_changed_at: new Date().toISOString(),
    })
    .eq("id", leadId);
  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/");
}

/** Accept ownership: move a lead to Active (agent-led, paused) + clear its gate. Bind the id. */
export async function claimLead(leadId: string) {
  const ctx = await ownedLead(leadId);
  if (!ctx) return;
  const admin = createAdminClient();
  await admin
    .from("leads")
    .update({ lead_status: "active", owner_kind: "agent", sequence_paused: true, next_touch_at: null, status_changed_at: new Date().toISOString() })
    .eq("id", leadId);
  await admin
    .from("manual_tasks")
    .update({ status: "complete", completed_at: new Date().toISOString() })
    .eq("lead_id", leadId)
    .eq("type", "status_change")
    .eq("status", "open");
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/inbox");
  revalidatePath("/");
}

/** Create a manual task gate (pauses dependent automation). */
export async function createManualTask(formData: FormData) {
  const leadId = String(formData.get("lead_id") || "");
  const type = String(formData.get("type") || "review_accept");
  const title = String(formData.get("title") || "Review required");
  const detail = String(formData.get("detail") || "") || null;
  const priority = String(formData.get("priority") || "normal") as "low" | "normal" | "high" | "urgent";
  const ctx = await ownedLead(leadId);
  if (!ctx) return;
  const admin = createAdminClient();
  await admin.from("manual_tasks").insert({ org_id: ctx.org.id, lead_id: leadId, type, title, detail, priority, status: "open", blocked_action: "automation" });
  const tags = Array.from(new Set([...(ctx.lead.tags || []), TAGS.manualReview]));
  await admin.from("leads").update({ sequence_paused: true, tags }).eq("id", leadId);
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/gates");
}

/** Complete a manual task gate. Bind the task id. */
export async function completeManualTask(taskId: string) {
  const org = await getActiveOrg();
  if (!org) return;
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const admin = createAdminClient();
  const { data: task } = await admin.from("manual_tasks").select("*").eq("id", taskId).maybeSingle();
  if (!task || task.org_id !== org.id) return;
  await admin.from("manual_tasks").update({ status: "complete", completed_at: new Date().toISOString(), completed_by: user?.id ?? null }).eq("id", taskId);
  revalidatePath("/gates");
  if (task.lead_id) revalidatePath(`/leads/${task.lead_id}`);
}

/** Set the buyer/seller journey + timeframe for a lead. */
export async function setJourney(formData: FormData) {
  const leadId = String(formData.get("lead_id") || "");
  const journey = String(formData.get("journey") || "") || null;
  const timeframe = String(formData.get("timeframe") || "") || null;
  const ctx = await ownedLead(leadId);
  if (!ctx) return;
  const admin = createAdminClient();
  await admin.from("leads").update({ journey, timeframe }).eq("id", leadId);
  revalidatePath(`/leads/${leadId}`);
}

/* ==========================================================================
   Bulk + quick actions for the queue / pipeline / gates UI (callable from
   client components with array args). Each is org-scoped via getActiveOrg.
   ========================================================================== */

/** Snooze a single lead's next touch. */
export async function snoozeLead(leadId: string, untilISO: string) {
  const ctx = await ownedLead(leadId);
  if (!ctx) return;
  await createAdminClient().from("leads").update({ next_touch_at: untilISO }).eq("id", leadId);
  revalidatePath("/console");
  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
}

/** Move a single lead's status (e.g. pipeline drag). Agent-led pauses automation. */
export async function moveLeadStatus(leadId: string, status: string) {
  const ctx = await ownedLead(leadId);
  if (!ctx) return;
  const paused = pausesAutomation(status as LeadStatus);
  await createAdminClient()
    .from("leads")
    .update({ lead_status: status, owner_kind: ownerKindForStatus(status as LeadStatus), sequence_paused: paused, status_changed_at: new Date().toISOString(), ...(paused ? { next_touch_at: null } : {}) })
    .eq("id", leadId);
  revalidatePath("/pipeline");
  revalidatePath("/leads");
  revalidatePath("/console");
}

export async function bulkSetStatus(ids: string[], status: string) {
  const org = await getActiveOrg();
  if (!org || !ids?.length) return;
  const paused = pausesAutomation(status as LeadStatus);
  await createAdminClient()
    .from("leads")
    .update({ lead_status: status, owner_kind: ownerKindForStatus(status as LeadStatus), sequence_paused: paused, status_changed_at: new Date().toISOString(), ...(paused ? { next_touch_at: null } : {}) })
    .in("id", ids)
    .eq("org_id", org.id);
  revalidatePath("/console");
  revalidatePath("/leads");
  revalidatePath("/pipeline");
}

export async function bulkSnooze(ids: string[], untilISO: string) {
  const org = await getActiveOrg();
  if (!org || !ids?.length) return;
  await createAdminClient().from("leads").update({ next_touch_at: untilISO }).in("id", ids).eq("org_id", org.id);
  revalidatePath("/console");
  revalidatePath("/leads");
}

export async function bulkPause(ids: string[]) {
  const org = await getActiveOrg();
  if (!org || !ids?.length) return;
  await createAdminClient().from("leads").update({ sequence_paused: true, next_touch_at: null }).in("id", ids).eq("org_id", org.id);
  revalidatePath("/console");
  revalidatePath("/leads");
}

export async function bulkCallNow(ids: string[]) {
  const org = await getActiveOrg();
  if (!org || !ids?.length) return;
  const full = await getOrgById(org.id);
  if (!full) return;
  for (const id of ids.slice(0, 25)) {
    const lead = await getLeadById(id);
    if (!lead || lead.org_id !== org.id) continue;
    const r = await placeCall(full, lead);
    await updateLeadOutcome(id, {
      status: r.status,
      called_at: new Date().toISOString(),
      call_successful: r.status === "simulated" ? `dry_run(${r.reason})` : r.status,
      conversation_id: r.conversationId ?? null,
      attempts: (lead.attempts ?? 0) + 1,
      last_attempt_at: new Date().toISOString(),
    });
  }
  revalidatePath("/console");
  revalidatePath("/leads");
}

export async function completeGatesBulk(ids: string[]) {
  const org = await getActiveOrg();
  if (!org || !ids?.length) return;
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  await createAdminClient()
    .from("manual_tasks")
    .update({ status: "complete", completed_at: new Date().toISOString(), completed_by: user?.id ?? null })
    .in("id", ids)
    .eq("org_id", org.id);
  revalidatePath("/gates");
}
