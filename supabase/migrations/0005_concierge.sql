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
