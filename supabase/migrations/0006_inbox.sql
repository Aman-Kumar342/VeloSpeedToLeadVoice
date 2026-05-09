-- =============================================================================
--  Velo — migration 0006: Inbox triage fields.
--  Adds conversation assignment / snooze / read-tracking + per-message read flag
--  so the two-pane inbox can show unread treatment, filters, and quick actions.
--  Run in Supabase SQL Editor after 0005. Idempotent — safe to re-run.
-- =============================================================================

-- ---------- chat_conversations: triage state ----------
-- who is handling this conversation (null = unassigned / automation)
alter table public.chat_conversations add column if not exists assigned_to   uuid references auth.users (id) on delete set null;
-- hide from the active queue until this time (snooze)
alter table public.chat_conversations add column if not exists snoozed_until timestamptz;
-- when the operator last opened the thread (drives the unread dot)
alter table public.chat_conversations add column if not exists last_read_at  timestamptz;

create index if not exists chat_conv_assigned_idx on public.chat_conversations (org_id, assigned_to);
create index if not exists chat_conv_snoozed_idx  on public.chat_conversations (org_id, snoozed_until);

-- ---------- messages: per-message read flag ----------
-- false until an operator has seen it; inbound + unread drives the inbox unread state
alter table public.messages add column if not exists read boolean not null default false;

create index if not exists messages_unread_idx on public.messages (org_id, direction, read);
