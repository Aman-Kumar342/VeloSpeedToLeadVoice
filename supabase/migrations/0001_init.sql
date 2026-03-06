-- =============================================================================
--  speed-to-lead-os — multi-tenant schema + Row-Level Security
--  Run this in Supabase: SQL Editor -> paste -> Run.  Safe to re-run.
-- =============================================================================

-- ---------- organizations (tenants) ----------
create table if not exists public.organizations (
  id                          uuid primary key default gen_random_uuid(),
  name                        text not null,
  slug                        text not null unique,
  business_name               text not null default '',
  timezone                    text not null default 'America/New_York',
  default_vertical            text not null default 'generic',
  dry_run                     boolean not null default true,
  -- ElevenLabs / scheduling config (operator's shared accounts)
  elevenlabs_voice_id         text default '',
  elevenlabs_phone_number_id  text default '',
  default_agent_id            text default '',
  default_cal_event_type_id   bigint,
  -- per-vertical { vertical: { agent_id, cal_event_type_id } } overrides
  vertical_overrides          jsonb not null default '{}'::jsonb,
  -- calling-hours guard
  call_window_start           text not null default '08:00',
  call_window_end             text not null default '21:00',
  enforce_call_window         boolean not null default true,
  created_by                  uuid references auth.users (id) on delete set null,
  created_at                  timestamptz not null default now()
);

-- ---------- org membership ----------
create table if not exists public.org_members (
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null default 'owner',  -- owner | admin | member
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

-- ---------- leads (one row per submission, holds call outcome) ----------
create table if not exists public.leads (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations (id) on delete cascade,
  name            text not null default '',
  first_name      text not null default '',
  phone           text not null default '',
  phone_valid     boolean not null default false,
  phone_country   text,
  email           text not null default '',
  service         text not null default '',
  issue           text not null default '',
  location        text not null default '',
  urgency         text not null default '',
  consent         boolean,
  vertical        text not null default 'generic',
  -- lifecycle: received | calling | simulated | called | booked | not_called | error
  status          text not null default 'received',
  -- call outcome
  conversation_id text,
  call_successful  text,
  duration_secs   integer,
  call_summary    text,
  booked          boolean not null default false,
  appointment_time text,
  booking_id      text,
  called_at       timestamptz,
  source          jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

create index if not exists leads_org_created_idx on public.leads (org_id, created_at desc);
create index if not exists leads_org_status_idx on public.leads (org_id, status);

-- =============================================================================
--  RLS
-- =============================================================================
alter table public.organizations enable row level security;
alter table public.org_members  enable row level security;
alter table public.leads        enable row level security;

-- Membership check that won't recurse on org_members policies.
create or replace function public.is_org_member(p_org uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.org_members m
    where m.org_id = p_org and m.user_id = auth.uid()
  );
$$;
grant execute on function public.is_org_member(uuid) to authenticated;

-- organizations: members can read + update their org. Create/delete go through
-- the service-role server actions (which bypass RLS).
drop policy if exists org_select on public.organizations;
create policy org_select on public.organizations
  for select to authenticated using (public.is_org_member(id));

drop policy if exists org_update on public.organizations;
create policy org_update on public.organizations
  for update to authenticated using (public.is_org_member(id)) with check (public.is_org_member(id));

-- org_members: a user can see their own membership rows + rows for orgs they're in.
drop policy if exists members_select on public.org_members;
create policy members_select on public.org_members
  for select to authenticated using (user_id = auth.uid() or public.is_org_member(org_id));

-- leads: full access scoped to the member's org(s).
drop policy if exists leads_all on public.leads;
create policy leads_all on public.leads
  for all to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));
