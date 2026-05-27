-- Velo — ALL PENDING MIGRATIONS (0002 → 0005). Paste once into Supabase SQL Editor. Idempotent.

-- ============================ 0002_campaigns ============================
-- =============================================================================
--  speed-to-lead-os — migration 0002: campaigns, bulk calling, follow-ups
--  Run in Supabase → SQL Editor (after 0001). Safe to re-run.
-- =============================================================================

-- ---------- campaigns ----------
create table if not exists public.campaigns (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  name        text not null default 'Untitled campaign',
  vertical    text not null default 'generic',
  -- draft | running | paused | done
  status      text not null default 'draft',
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists campaigns_org_idx on public.campaigns (org_id, created_at desc);

-- ---------- leads: campaign link + attempt / follow-up tracking ----------
alter table public.leads add column if not exists campaign_id      uuid references public.campaigns (id) on delete set null;
alter table public.leads add column if not exists attempts         integer not null default 0;
alter table public.leads add column if not exists last_attempt_at  timestamptz;
alter table public.leads add column if not exists next_follow_up_at timestamptz;
alter table public.leads add column if not exists follow_up_notes  text;

create index if not exists leads_campaign_idx on public.leads (campaign_id);
create index if not exists leads_followup_idx on public.leads (org_id, next_follow_up_at);

-- ---------- RLS ----------
alter table public.campaigns enable row level security;

drop policy if exists campaigns_all on public.campaigns;
create policy campaigns_all on public.campaigns
  for all to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

-- ============================ 0003_followup_engine ============================
-- =============================================================================
--  Velo — migration 0003: behavioral intent, multi-channel follow-up, listings,
--  website chatbot. Run in Supabase SQL Editor (after 0001 + 0002). Safe to re-run.
-- =============================================================================

-- ---------- leads: behavior + intent + channel + follow-up state ----------
alter table public.leads add column if not exists external_id        text;  -- CRM id
alter table public.leads add column if not exists crm_source         text;
alter table public.leads add column if not exists saved_listings     integer not null default 0;
alter table public.leads add column if not exists pages_viewed       integer not null default 0;
alter table public.leads add column if not exists visits             integer not null default 0;
alter table public.leads add column if not exists last_activity_at   timestamptz;
alter table public.leads add column if not exists intent_score       integer not null default 0;   -- 0..100
alter table public.leads add column if not exists intent_tier        text not null default 'cold'; -- hot|warm|cold
alter table public.leads add column if not exists preferred_channel  text;   -- text|email|voice
alter table public.leads add column if not exists opted_out          boolean not null default false;
alter table public.leads add column if not exists budget             text;
alter table public.leads add column if not exists property_interest  text;
alter table public.leads add column if not exists next_touch_at      timestamptz;
alter table public.leads add column if not exists sequence_step      integer not null default 0;
alter table public.leads add column if not exists sequence_paused    boolean not null default false;

create index if not exists leads_intent_idx   on public.leads (org_id, intent_tier, intent_score desc);
create index if not exists leads_nexttouch_idx on public.leads (org_id, next_touch_at);

-- ---------- lead_activity: behavior events (CRM + website) ----------
create table if not exists public.lead_activity (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  lead_id     uuid references public.leads (id) on delete cascade,
  -- page_view | saved_listing | property_view | visit | email_open | email_click | reply | site_visit_booked | call | chat | ...
  type        text not null,
  listing_id  text,
  detail      jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index if not exists lead_activity_lead_idx on public.lead_activity (lead_id, occurred_at desc);
create index if not exists lead_activity_org_idx  on public.lead_activity (org_id, occurred_at desc);

-- ---------- messages: every outbound/inbound touch across channels ----------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  lead_id     uuid references public.leads (id) on delete cascade,
  channel     text not null,                         -- text | email | voice
  direction   text not null default 'outbound',      -- outbound | inbound
  subject     text,
  body        text,
  status      text not null default 'queued',        -- queued | sent | delivered | failed | replied | simulated
  provider_id text,
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists messages_lead_idx on public.messages (lead_id, created_at desc);
create index if not exists messages_org_idx  on public.messages (org_id, created_at desc);

-- ---------- listings: property inventory (chatbot + walkthrough context) ----------
create table if not exists public.listings (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  external_id text,
  title       text not null default '',
  price       numeric,
  beds        integer,
  baths       numeric,
  city        text,
  address     text,
  url         text,
  image_url   text,
  video_url   text,
  description text,
  status      text not null default 'active',        -- active | pending | sold
  created_at  timestamptz not null default now()
);
create index if not exists listings_org_idx on public.listings (org_id, status);

-- ---------- chatbot conversations + messages ----------
create table if not exists public.chat_conversations (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  lead_id    uuid references public.leads (id) on delete set null,
  visitor_id text,                                   -- anonymous cookie id
  page_url   text,
  status     text not null default 'open',           -- open | booked | closed
  created_at timestamptz not null default now()
);
create index if not exists chat_conv_org_idx on public.chat_conversations (org_id, created_at desc);

create table if not exists public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  role            text not null,                     -- user | assistant | system
  content         text not null default '',
  created_at      timestamptz not null default now()
);
create index if not exists chat_messages_conv_idx on public.chat_messages (conversation_id, created_at);

-- =============================================================================
--  RLS — dashboard reads scoped to org members; webhooks/chatbot write via service role.
-- =============================================================================
alter table public.lead_activity      enable row level security;
alter table public.messages           enable row level security;
alter table public.listings           enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages      enable row level security;

drop policy if exists lead_activity_all on public.lead_activity;
create policy lead_activity_all on public.lead_activity for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));

drop policy if exists messages_all on public.messages;
create policy messages_all on public.messages for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));

drop policy if exists listings_all on public.listings;
create policy listings_all on public.listings for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));

drop policy if exists chat_conv_all on public.chat_conversations;
create policy chat_conv_all on public.chat_conversations for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));

drop policy if exists chat_msg_all on public.chat_messages;
create policy chat_msg_all on public.chat_messages for all to authenticated
  using (exists (select 1 from public.chat_conversations c where c.id = conversation_id and public.is_org_member(c.org_id)))
  with check (exists (select 1 from public.chat_conversations c where c.id = conversation_id and public.is_org_member(c.org_id)));

-- ============================ 0004_channel_engine ============================
-- =============================================================================
--  Velo — migration 0004: channel engine spine (scheduler lease, idempotency,
--  opt-out/frequency, org channel+widget config, due-leads RPC).
--  Run in Supabase SQL Editor after 0003. Safe to re-run.
-- =============================================================================

-- ---------- leads: scheduler lease + compliance + frequency caps ----------
alter table public.leads add column if not exists claimed_until    timestamptz;
alter table public.leads add column if not exists opted_out_at      timestamptz;
alter table public.leads add column if not exists opted_out_email   boolean not null default false;
alter table public.leads add column if not exists do_not_call       boolean not null default false;
alter table public.leads add column if not exists last_text_at      timestamptz;
alter table public.leads add column if not exists last_voice_at     timestamptz;
alter table public.leads add column if not exists last_email_at     timestamptz;
alter table public.leads add column if not exists sequence_key      text not null default 'speed_to_lead';
alter table public.leads add column if not exists declines          integer not null default 0;

-- ---------- messages: idempotency (anti double-send) ----------
alter table public.messages add column if not exists idempotency_key text;
create unique index if not exists messages_idem_uniq
  on public.messages (org_id, idempotency_key) where idempotency_key is not null;

-- ---------- partial index for the scheduler's "due" query ----------
create index if not exists leads_due_idx on public.leads (next_touch_at)
  where next_touch_at is not null and not opted_out and not sequence_paused and not booked;

-- ---------- organizations: per-tenant channel + widget config ----------
alter table public.organizations add column if not exists from_email            text;
alter table public.organizations add column if not exists physical_address      text;
alter table public.organizations add column if not exists quiet_start           text not null default '09:00';
alter table public.organizations add column if not exists quiet_end             text not null default '20:00';
alter table public.organizations add column if not exists sms_enabled           boolean not null default true;
alter table public.organizations add column if not exists email_enabled         boolean not null default true;
alter table public.organizations add column if not exists widget_greeting       text;
alter table public.organizations add column if not exists widget_agent_name     text;
alter table public.organizations add column if not exists widget_avatar_url     text;
alter table public.organizations add column if not exists widget_teaser_enabled boolean not null default true;

-- ---------- claim_due_leads(): atomically lease due leads for one scheduler tick ----------
create or replace function public.claim_due_leads(p_limit int default 50, p_lease_seconds int default 120)
returns setof public.leads
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.leads l
     set claimed_until = now() + make_interval(secs => p_lease_seconds)
   where l.id in (
     select id from public.leads
      where next_touch_at is not null
        and next_touch_at <= now()
        and not opted_out
        and not sequence_paused
        and not booked
        and (claimed_until is null or claimed_until < now())
      order by next_touch_at asc
      limit p_limit
      for update skip locked
   )
   returning l.*;
end;
$$;
grant execute on function public.claim_due_leads(int, int) to service_role;

-- ============================ 0005_concierge ============================
-- =============================================================================
--  Velo — migration 0005: AI Lead Concierge operating model.
--  Status architecture, ownership, journeys, tags, manual task gates, CRM notes.
--  Run in Supabase SQL Editor after 0004. Safe to re-run.
-- =============================================================================

-- ---------- leads: concierge status lifecycle + journey + tags ----------
-- lead_status is the OPERATING control (new|qualify|watch|active|prime|archived|dnc),
-- distinct from intent_tier (the behavioral score).
alter table public.leads add column if not exists lead_status       text not null default 'new';
-- automation | agent | system  (active/prime are agent-led → engine pauses)
alter table public.leads add column if not exists owner_kind        text not null default 'automation';
alter table public.leads add column if not exists owner_name        text;
-- buyer | seller | info | showing | general | human
alter table public.leads add column if not exists journey           text;
-- 0-3m | 3-6m | 6-12m | 12m+ | unknown
alter table public.leads add column if not exists timeframe         text;
alter table public.leads add column if not exists tags              text[] not null default '{}'::text[];
alter table public.leads add column if not exists crm_note          text;
alter table public.leads add column if not exists first_response_at timestamptz;
alter table public.leads add column if not exists qualified_at      timestamptz;
alter table public.leads add column if not exists status_changed_at timestamptz;

create index if not exists leads_status_idx on public.leads (org_id, lead_status);
create index if not exists leads_owner_idx  on public.leads (org_id, owner_kind);

-- ---------- manual task gates (human-in-the-loop prerequisites) ----------
create table if not exists public.manual_tasks (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  lead_id        uuid references public.leads (id) on delete cascade,
  -- review_accept | verify_showing | valuation_prep | financing_review | complaint
  -- | verify_contact | approve_offer | reactivation_approval | status_change
  type           text not null,
  title          text not null,
  detail         text,
  owner_name     text,
  priority       text not null default 'normal', -- low | normal | high | urgent
  due_at         timestamptz,
  status         text not null default 'open',    -- open | complete | overdue
  blocked_action text,                              -- what stays paused
  completed_by   uuid references auth.users (id) on delete set null,
  completed_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists manual_tasks_org_idx  on public.manual_tasks (org_id, status, due_at);
create index if not exists manual_tasks_lead_idx on public.manual_tasks (lead_id);

-- ---------- RLS ----------
alter table public.manual_tasks enable row level security;
drop policy if exists manual_tasks_all on public.manual_tasks;
create policy manual_tasks_all on public.manual_tasks for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));
