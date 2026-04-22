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
