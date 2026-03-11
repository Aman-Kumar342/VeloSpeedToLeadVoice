export type Direction = "up" | "down" | "flat";
export type PillVariant = "pos" | "accent" | "amber" | "red" | "blue" | "muted" | "outline";

export type VerticalKey =
  | "real-estate"
  | "fleet-management"
  | "insurance-claims"
  | "roofing"
  | "generic";

export interface Vertical {
  key: VerticalKey;
  name: string;
  displayName: string;
  matchKeywords: string[];
  industryDescription: string;
  requestPhrase: string;
  appointmentNoun: string;
  qualificationQuestions: string[];
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  business_name: string;
  timezone: string;
  default_vertical: VerticalKey;
  dry_run: boolean;
  elevenlabs_voice_id: string;
  elevenlabs_phone_number_id: string;
  default_agent_id: string;
  default_cal_event_type_id: number | null;
  vertical_overrides: Record<string, { agent_id?: string; cal_event_type_id?: number }>;
  call_window_start: string;
  call_window_end: string;
  enforce_call_window: boolean;
  // channel + widget config (migration 0004)
  from_email: string | null;
  physical_address: string | null;
  quiet_start: string;
  quiet_end: string;
  sms_enabled: boolean;
  email_enabled: boolean;
  widget_greeting: string | null;
  widget_agent_name: string | null;
  widget_avatar_url: string | null;
  widget_teaser_enabled: boolean;
  created_by: string | null;
  created_at: string;
}

export interface Lead {
  id: string;
  org_id: string;
  name: string;
  first_name: string;
  phone: string;
  phone_valid: boolean;
  phone_country: string | null;
  email: string;
  service: string;
  issue: string;
  location: string;
  urgency: string;
  consent: boolean | null;
  vertical: VerticalKey;
  status: string;
  conversation_id: string | null;
  call_successful: string | null;
  duration_secs: number | null;
  call_summary: string | null;
  booked: boolean;
  appointment_time: string | null;
  booking_id: string | null;
  called_at: string | null;
  source: Record<string, unknown>;
  created_at: string;
  // campaigns + follow-ups (migration 0002)
  campaign_id: string | null;
  attempts: number;
  last_attempt_at: string | null;
  next_follow_up_at: string | null;
  follow_up_notes: string | null;
  // behavioral intent + multi-channel follow-up (migration 0003)
  external_id: string | null;
  crm_source: string | null;
  saved_listings: number;
  pages_viewed: number;
  visits: number;
  last_activity_at: string | null;
  intent_score: number;
  intent_tier: IntentTier;
  preferred_channel: Channel | null;
  opted_out: boolean;
  budget: string | null;
  property_interest: string | null;
  next_touch_at: string | null;
  sequence_step: number;
  sequence_paused: boolean;
  // channel engine (migration 0004)
  claimed_until: string | null;
  opted_out_at: string | null;
  opted_out_email: boolean;
  do_not_call: boolean;
  last_text_at: string | null;
  last_voice_at: string | null;
  last_email_at: string | null;
  sequence_key: string;
  declines: number;
  // concierge operating model (migration 0005)
  lead_status: LeadStatus;
  owner_kind: OwnerKind;
  owner_name: string | null;
  journey: Journey | null;
  timeframe: string | null;
  tags: string[];
  crm_note: string | null;
  first_response_at: string | null;
  qualified_at: string | null;
  status_changed_at: string | null;
}

export type LeadStatus = "new" | "qualify" | "watch" | "active" | "prime" | "archived" | "dnc";
export type OwnerKind = "automation" | "agent" | "system";
export type Journey = "buyer" | "seller" | "info" | "showing" | "general" | "human";

export interface ManualTask {
  id: string;
  org_id: string;
  lead_id: string | null;
  type: string;
  title: string;
  detail: string | null;
  owner_name: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  due_at: string | null;
  status: "open" | "complete" | "overdue";
  blocked_action: string | null;
  completed_by: string | null;
  completed_at: string | null;
  created_at: string;
}

export type IntentTier = "hot" | "warm" | "cold";
export type Channel = "text" | "email" | "voice";
export type MessageDirection = "outbound" | "inbound";

export interface LeadActivity {
  id: string;
  org_id: string;
  lead_id: string | null;
  type: string;
  listing_id: string | null;
  detail: Record<string, unknown>;
  occurred_at: string;
}

export interface Message {
  id: string;
  org_id: string;
  lead_id: string | null;
  channel: Channel;
  direction: MessageDirection;
  subject: string | null;
  body: string | null;
  status: string;
  provider_id: string | null;
  idempotency_key: string | null;
  meta: Record<string, unknown>;
  created_at: string;
  // inbox triage (migration 0006) — optional; defaults to false before migration runs
  read?: boolean;
}

export interface Listing {
  id: string;
  org_id: string;
  external_id: string | null;
  title: string;
  price: number | null;
  beds: number | null;
  baths: number | null;
  city: string | null;
  address: string | null;
  url: string | null;
  image_url: string | null;
  video_url: string | null;
  description: string | null;
  status: string;
  created_at: string;
}

export interface ChatConversation {
  id: string;
  org_id: string;
  lead_id: string | null;
  visitor_id: string | null;
  page_url: string | null;
  status: string;
  created_at: string;
  // inbox triage (migration 0006) — optional; absent before the migration runs
  assigned_to?: string | null;
  snoozed_until?: string | null;
  last_read_at?: string | null;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
}

export type CampaignStatus = "draft" | "running" | "paused" | "done";

export interface Campaign {
  id: string;
  org_id: string;
  name: string;
  vertical: VerticalKey;
  status: CampaignStatus;
  created_by: string | null;
  created_at: string;
  // computed (not columns) — filled by queries when available
  total?: number;
  booked?: number;
  called?: number;
}

export interface Membership {
  org_id: string;
  user_id: string;
  role: string;
  organizations?: Organization;
}
