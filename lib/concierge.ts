import type { LeadStatus, OwnerKind, PillVariant } from "./types";

/**
 * The AI Lead Concierge operating model (Bludoor-style): lead status lifecycle,
 * automation-vs-agent ownership, the 12 smart-filter operating queues, the tag
 * vocabulary, the daily work order, and the named automation recipes.
 *
 * The voice/SMS/email engine is unchanged — this layer wraps it: automation-led
 * statuses let the scheduler run; agent-led statuses pause it (sequence_paused).
 */

// ---------------------------------------------------------------------------
// Status architecture
// ---------------------------------------------------------------------------
export interface StatusMeta {
  status: LeadStatus;
  label: string;
  ownerKind: OwnerKind;
  automationLed: boolean;
  variant: PillVariant;
  description: string;
}

export const LEAD_STATUS_META: Record<LeadStatus, StatusMeta> = {
  new: { status: "new", label: "New", ownerKind: "automation", automationLed: true, variant: "blue", description: "Freshly registered. Priority outreach begins." },
  qualify: { status: "qualify", label: "Qualify", ownerKind: "automation", automationLed: true, variant: "accent", description: "Unresponsive, carried from New. Behavior-aware engagement." },
  watch: { status: "watch", label: "Watch", ownerKind: "automation", automationLed: true, variant: "amber", description: "Interested but timing is future/unclear. Timeframe nurture." },
  active: { status: "active", label: "Active", ownerKind: "agent", automationLed: false, variant: "pos", description: "Two-way conversation underway. The agent owns outreach." },
  prime: { status: "prime", label: "Prime", ownerKind: "agent", automationLed: false, variant: "red", description: "Hot, prioritized, ~90 days. Highest agent accountability." },
  archived: { status: "archived", label: "Archived", ownerKind: "system", automationLed: false, variant: "muted", description: "Not in a follow-up workflow (past clients, sphere)." },
  dnc: { status: "dnc", label: "Junk / DNC", ownerKind: "system", automationLed: false, variant: "muted", description: "Disqualified or do-not-contact. Outreach stopped." },
};

export const STATUS_ORDER: LeadStatus[] = ["new", "qualify", "watch", "active", "prime", "archived", "dnc"];
export const PIPELINE_STATUSES: LeadStatus[] = ["new", "qualify", "watch", "active", "prime"];

export function statusMeta(s: string | null | undefined): StatusMeta {
  return LEAD_STATUS_META[(s as LeadStatus)] ?? LEAD_STATUS_META.new;
}
/** Agent-led + system statuses pause the automated engine. */
export function pausesAutomation(s: LeadStatus): boolean {
  return !LEAD_STATUS_META[s]?.automationLed;
}
export function ownerKindForStatus(s: LeadStatus): OwnerKind {
  return LEAD_STATUS_META[s]?.ownerKind ?? "automation";
}

// ---------------------------------------------------------------------------
// Tag vocabulary (neutral, from the blueprint)
// ---------------------------------------------------------------------------
export const TAGS = {
  intake: "ai-intake",
  newLead: "ai-new-lead",
  infoRequest: "ai-info-request",
  showingRequest: "ai-showing-request",
  behavioral: "ai-behavioral",
  qualified: "ai-qualified",
  humanHandoff: "ai-human-handoff",
  nurture: "ai-nurture",
  stop: "ai-stop",
  manualReview: "manual-review-required",
  manualOverdue: "manual-task-overdue",
  manualComplete: "manual-review-complete",
} as const;

// ---------------------------------------------------------------------------
// Smart filters — the daily operating queue (blueprint §5)
// ---------------------------------------------------------------------------
export interface SmartFilter {
  key: string;
  num: number;
  label: string;
  description: string;
  group: "priority" | "conversation" | "nurture" | "gaps" | "manual";
}

export const SMART_FILTERS: SmartFilter[] = [
  { key: "pla_new", num: 1, label: "PLA New", description: "New leads in their first 7 days — call or text to clear.", group: "priority" },
  { key: "pla_active", num: 2, label: "PLA Active", description: "Leads actively engaging — saves, returns, repeated views.", group: "priority" },
  { key: "conversations", num: 3, label: "Conversations", description: "Active leads already in a two-way conversation.", group: "conversation" },
  { key: "nudge_needed", num: 4, label: "Nudge Needed", description: "Active leads with no contact in 3+ days and no task.", group: "conversation" },
  { key: "new_connect", num: 5, label: "New – Connect", description: "New leads, days 8–30 — call every 3 days.", group: "priority" },
  { key: "qualify_engage", num: 6, label: "Qualify – Engage", description: "Qualify leads with recent site activity.", group: "nurture" },
  { key: "watch_nurture", num: 7, label: "Watch – Nurture", description: "Watch leads who recently returned.", group: "nurture" },
  { key: "prime_check", num: 8, label: "Prime Check", description: "High-value Prime leads needing a 7-day touch.", group: "conversation" },
  { key: "needs_action_plan", num: 9, label: "Needs Action Plan", description: "Engagement-status leads with no active plan/task.", group: "gaps" },
  { key: "needs_ealert", num: 10, label: "Needs E-Alert", description: "Buyer leads without a listing alert.", group: "gaps" },
  { key: "manual_gate", num: 11, label: "Manual Gate Queue", description: "Records blocked by an open human prerequisite.", group: "manual" },
  { key: "needs_market_report", num: 12, label: "Needs Market Report", description: "Unassigned seller leads needing a market report.", group: "gaps" },
];

/** Blueprint daily work order — clear these in this priority. */
export const DAILY_WORK_ORDER: string[] = [
  "manual_gate",
  "pla_new",
  "conversations",
  "nudge_needed",
  "prime_check",
  "pla_active",
  "qualify_engage",
  "watch_nurture",
  "needs_action_plan",
  "needs_ealert",
  "needs_market_report",
];

// ---------------------------------------------------------------------------
// Automation recipes (blueprint §7) — for the Automations page (read-only).
// ---------------------------------------------------------------------------
export interface Recipe {
  key: string;
  name: string;
  when: string;
  andIf: string;
  then: string[];
}

export const AUTOMATION_RECIPES: Recipe[] = [
  { key: "new_lead", name: "New Lead Intake", when: "Status becomes New (buyer or seller)", andIf: "Not DNC/blocked, no exclusion tag, no active human thread", then: ["Remove stale journey tags", "Apply ai-intake + ai-new-lead", "Preserve source", "Start priority outreach (SMS in ~60s)", "Enter PLA New / New–Connect", "Age unanswered leads to Qualify"] },
  { key: "info_request", name: "Property Info Request", when: "Lead requests details on a property", andIf: "Valid channel; property context exists", then: ["Apply ai-info-request", "Answer approved facts only", "Ask timing / financing", "Offer agent or showing", "Log property + summary"] },
  { key: "showing_request", name: "Showing Request", when: "Lead requests or schedules a showing", andIf: "Listing identifiable; routing available", then: ["Apply ai-showing-request", "Verify property + desired time (manual gate)", "Collect qualification minimum", "Offer verified slots", "Send confirmation", "Notify assigned agent"] },
  { key: "behavioral", name: "Behavioral Intent", when: "Repeated views, saved property, alert clicks, or site return", andIf: "No recent outreach; not excluded", then: ["Apply ai-behavioral", "Re-score intent", "Create PLA task", "If automation-led: run contextual engagement", "If agent-led: alert the agent (no independent outreach)"] },
  { key: "missed_call", name: "Missed Call Recovery", when: "Inbound call is missed", andIf: "SMS allowed; number valid; not DNC", then: ["Send acknowledgement promptly", "Ask reason for call", "Continue intake", "Book / transfer / callback task", "Log recovery outcome"] },
  { key: "human_handoff", name: "Human Handoff", when: "Human requested, urgent/angry, high value, or advice boundary", andIf: "Always eligible — never blocked", then: ["Apply ai-human-handoff", "Pause the automated sequence", "Create a CRM note + manual acceptance task", "Notify owner/team", "Resume only after the agent accepts ownership"] },
  { key: "no_reply", name: "No-Reply Follow-Up", when: "No reply after the configured delay", andIf: "Still eligible; not booked/opted-out/handed-off", then: ["Continue the New priority window", "Move to Qualify when the window ends", "Use behavior-based engagement through day 90", "Route to Watch only after contact + future timing"] },
];
