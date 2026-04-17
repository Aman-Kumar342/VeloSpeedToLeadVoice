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
