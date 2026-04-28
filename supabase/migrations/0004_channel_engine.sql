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
