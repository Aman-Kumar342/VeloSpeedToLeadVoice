# Follow-Up Engine — shared design (real-estate-first)

Status: **design / not yet built.** This is the canonical plan shared by both
`speed-to-lead-os` (Next.js + Supabase SaaS) and `speed-to-lead-agent` (local
Node service). Build order and per-repo file mapping are at the bottom.

---

## 1. Why this exists

Both apps today are **one-shot speed-to-lead**: a form arrives → one AI voice
call within seconds → booked or not → done. The data model proves it — the
`leads` row holds exactly **one** call outcome (`conversation_id`, `called_at`,
`booked`) and a flat status (`received | calling | called | booked | not_called`).

Real estate is the opposite of one-shot. The deals live in **persistence**:

- Most agents stop after 1–2 touches; the majority of conversions land on the
  **5th–12th touch**.
- Buyers and sellers run on a **3–12 month** cycle, not a same-day decision.
- The single highest-ROI asset an agent owns is the **old database** — leads
  that went cold months ago and convert when someone finally circles back.

So "best for follow-ups" = evolve from *one fast call* into a **persistent,
multi-touch, multi-channel cadence engine**. The speed-to-lead first call stays
exactly as it is — it simply becomes **touch #1** of a longer sequence.

Non-negotiables that carry over from the current build: dry-run safety, the
calling-hours guard, consent, AI disclosure, and graceful degradation when a
provider isn't configured.

---

## 2. Domain model

Five concepts. The first two extend what exists; the rest are new.

| Concept | What it is |
|---|---|
| **Lead** | A person. Gains a lifecycle stage, a `next_action_at`, and which sequence it's enrolled in. |
| **Pipeline stage** | Where the lead is in the funnel (drives the dashboard + the scheduler). |
| **Sequence** | An ordered cadence of steps (code-defined, like verticals). |
| **Step** | One planned touch: offset, channel, template, branch + stop conditions. |
| **Touch** | One *actual* attempt (row per call/SMS/email) with its outcome. |

### Pipeline stages

```
new → attempting → contacted → nurturing → appt_set → met → active
                                    │
                          closed_won / closed_lost / long_term_nurture
```

- **new** — just arrived, first call not placed yet.
- **attempting** — in the no-answer retry window (first ~4 days).
- **contacted** — a human conversation happened, not yet booked.
- **nurturing** — in the medium-term drip.
- **appt_set** — consultation booked (today's `booked` = true maps here).
- **met / active / closed_won / closed_lost** — human-managed beyond the bot.
- **long_term_nurture** — never reached or went cold → low-frequency reactivation.

### Lead type (the real-estate branch)

`buyer | seller | both | renter | investor | unknown`. Drives content selection.
When `unknown`, the first touch's job is to classify.

---

## 3. Data model

### Shared shape (applies to both repos)

Add to **leads**:

| Column | Type | Purpose |
|---|---|---|
| `pipeline_stage` | text | default `new`; the stages above |
| `lead_type` | text | default `unknown`; buyer/seller branch |
| `sequence_key` | text | which cadence the lead is enrolled in |
| `sequence_step` | int | current index within that cadence (default 0) |
| `next_action_at` | timestamptz | **the scheduler's heartbeat** — when to act next |
| `attempt_count` | int | total touches attempted (default 0) |
| `last_touch_at` | timestamptz | most recent touch |
| `opted_out` | boolean | hard stop for all channels (default false) |
| `opted_out_at` | timestamptz | when |
| `do_not_call` | boolean | suppress voice + SMS (default false) |
| `owner_id` | uuid (OS) | assigned agent, optional |

New table **touches** — one row per attempt (this is the unlock):

```sql
create table public.touches (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  lead_id         uuid not null references public.leads(id) on delete cascade,
  channel         text not null,            -- voice | sms | email
  direction       text not null default 'outbound', -- outbound | inbound
  sequence_key    text,
  step_index      int,
  status          text not null default 'scheduled',
  -- scheduled | sent | delivered | answered | no_answer | voicemail
  -- | failed | replied | skipped
  scheduled_at    timestamptz,
  sent_at         timestamptz,
  completed_at    timestamptz,
  conversation_id text,                     -- voice (ElevenLabs)
  message_sid     text,                     -- sms (Twilio)
  email_id        text,                     -- email provider id
  payload         jsonb not null default '{}'::jsonb, -- rendered body, slot offered
  outcome         jsonb not null default '{}'::jsonb, -- summary, sentiment, intent
  created_at      timestamptz not null default now()
);
create index touches_lead_idx on public.touches(lead_id, created_at desc);
create index touches_due_idx  on public.touches(org_id, status, scheduled_at);
```

RLS (OS): same `is_org_member(org_id)` pattern as `leads`. Writes from the
scheduler/webhooks use the service-role client (bypasses RLS, server-only).

**Scheduler query** (the thing the cron runs):
`select … from leads where next_action_at <= now() and not opted_out and not do_not_call …`
→ index on `(org_id, next_action_at)`.

### Per-repo storage

- **OS** → migration `supabase/migrations/0002_followups.sql` (alter `leads`,
  create `touches`). Postgres + RLS, exactly as above.
- **agent** → today state lives in Google Sheets, which can't drive scheduling.
  Add a small persistent store for sequence state: **SQLite** (`better-sqlite3`)
  is the recommendation; Sheets stays as the human-readable activity log. JSON
  file store is acceptable for a single tenant but races under concurrency.

---

## 4. The cadence (real-estate-specific)

Sequences are **code-defined** (mirror how `VERTICALS` works) in
`lib/sequences.ts` / `src/followups/sequences.js`. Each step is data:

```ts
type Step = {
  offset: Duration;       // relative to enrollment OR previous step
  channel: "voice" | "sms" | "email";
  template: string;       // template key, branched by lead_type
  onNoAnswer?: "next" | "advance" | "longterm";
  stopIf?: ("booked" | "opted_out" | "replied")[];
};
```

All offsets are **business-hours-aware** — a step due at 3am fires at the next
open call/text window in the lead's timezone, never at 3am.

### Sequence A — Speed-to-lead + no-answer retry (first ~4 days)

For fresh leads. Touch #1 is the **existing** speed-to-lead call, unchanged.

| When | Channel | Note |
|---|---|---|
| t0 | voice | the current instant call |
| +2 min (if no answer/vm) | sms | "Just tried you about your home search — got a sec?" |
| +1 hr | voice | call #2 |
| same-day evening window | voice + sms | call #3 |
| day 2 AM | voice | call #4 |
| day 2 PM | sms | |
| day 4 | voice + sms | "Last try for now — want me to send listings instead?" |

Outcomes:
- **booked** → stage `appt_set`, stop.
- **reached, not booked** → Sequence B.
- **never reached** → Sequence C (long-term).

### Sequence B — Nurture (reached, not yet booked)

| When | Channel | Buyer content | Seller content |
|---|---|---|---|
| day 1 | sms/email | 3 listings matching area + price | home-value / CMA offer |
| day 3 | sms | soft check-in | soft check-in |
| day 7 | email | market update + book CTA | neighborhood sales report |
| day 14 | voice | live check-in | live check-in |
| day 30, 60, 90… | email/sms (alt) | monthly value touch | monthly value touch |

Runs up to ~12 months or until booked / opted out.

### Sequence C — Long-term / database reactivation

- Value touch every 6–8 weeks (alternating email/SMS).
- Quarterly "still thinking about moving?" voice call.
- Runs indefinitely until opt-out. This is the **reactivation** engine — point a
  bulk import at it.

### Buyer vs seller branching

`lead_type` selects the template variant at each step. If `unknown`, the first
voice call + first SMS are written to classify (buy / sell / both / timeline),
then the lead is routed to the right content track.

---

## 5. The scheduler

### OS — Vercel Cron

- `app/api/cron/tick/route.ts`, secured by a secret header (`CRON_SECRET`).
- `vercel.json` schedules it every 1–5 minutes.
- Each tick:
  1. Claim a batch of due leads (`next_action_at <= now()`, not opted_out/DNC),
     limit ~50 to stay under the function timeout.
  2. **Lock** each claimed lead (set a `processing` flag or use
     `update … returning`) so overlapping ticks don't double-send — idempotency
     is mandatory.
  3. For each: resolve current step → check quiet hours for the lead's timezone
     → check stop rules → execute the channel action → write a `touches` row.
  4. Compute the next step + `next_action_at`; update the lead.

The existing post-call webhook (`/api/webhooks/elevenlabs/post-call`) becomes a
sequence advancer: on call end it records the touch outcome and sets the next
`next_action_at` instead of just marking the lead done.

### agent — interval worker

`src/followups/scheduler.js` on a `setInterval` (~60s) doing the same loop
against the SQLite store. Single process, so locking is trivial.

---

## 6. Channels

| Channel | Reuse | New |
|---|---|---|
| **voice** | `placeCall()` / `outboundCall()` as-is | pass sequence context as dynamic vars (attempt #, "left you a voicemail earlier") so the opener adapts |
| **sms** | org's Twilio number (already on file) | `lib/sms.ts` (send) + `app/api/webhooks/twilio/sms/route.ts` (inbound replies + STOP) |
| **email** | lead email already captured | `lib/email.ts` — Resend is the suggested provider (you already run `rxresend`) |

Inbound SMS matters: a reply flips the lead to `contacted`, can pause the
cadence, and **STOP** triggers opt-out. Light intent detection on a reply
("call me" / a question) can escalate to a voice touch.

---

## 7. Compliance & stop rules

Repeated outreach is regulated more tightly than a single call. Required before
any real multi-touch sends:

- **Per-timezone quiet hours** enforced on **every** channel (voice + SMS),
  stricter than today's single org-level window. SMS especially.
- **Opt-out** — SMS STOP keywords set `opted_out`, send the confirmation, halt
  all sequences. Email gets an unsubscribe link. A voice "remove me" opts out.
- **DNC** — `do_not_call` suppresses voice + SMS.
- **Stop rules** — booked, opted out, DNC, or max-attempts reached all end the
  cadence. Enforce in the scheduler, not just the UI.
- **Frequency cap** — at most one voice + one SMS per lead per day.
- **Reactivation consent** — bulk-importing an old database requires a prior
  relationship / prior consent. The operator must confirm this per import; the
  app should surface the requirement, not silently dial strangers.

Keep the form consent checkbox, signature/HMAC checks, and dry-run default.

---

## 8. Dashboard (OS)

- **Pipeline view** — leads grouped by `pipeline_stage` (board or grouped list).
- **Lead detail** — full **touch timeline** (every call/SMS/email + outcome),
  plus manual controls: pause / skip / advance / change sequence / mark DNC.
- **Queues** — "due today" and "overdue".
- **Metrics** — contact rate, attempts-to-contact, booking rate, time-to-first-
  contact, reactivation conversions.

---

## 9. Per-repo file mapping

### speed-to-lead-os
- `supabase/migrations/0002_followups.sql` — alter `leads`, create `touches` (+RLS)
- `lib/sequences.ts` — cadence A/B/C definitions + templates
- `lib/scheduler.ts` — due-lead processing
- `app/api/cron/tick/route.ts` + `vercel.json` — the heartbeat
- `lib/sms.ts`, `lib/email.ts` — channels
- `app/api/webhooks/twilio/sms/route.ts` — inbound + STOP
- extend `lib/calls.ts` + the post-call webhook to log a touch and set `next_action_at`
- extend `lib/types.ts` + `lib/verticals.ts` for `lead_type` branching
- dashboard: pipeline view + `app/leads/[id]` timeline

### speed-to-lead-agent
- `src/followups/sequences.js`, `src/followups/scheduler.js` (interval worker)
- `src/lib/store/` — SQLite store for sequence state (Sheets stays as the log)
- `src/lib/sms.js` + `src/routes/sms.js` (inbound + STOP)
- post-call route advances the sequence instead of finalizing
- `src/verticals/real-estate.js` gains buyer/seller branching

---

## 10. Build order

| Phase | Deliverable |
|---|---|
| **P0** | This doc. |
| **P1** | **Foundation** — schema (`touches`, `next_action_at`, stages, opt-out) + scheduler/cron + touch logging, **voice-only** no-answer retry (Sequence A). Nothing else works without it. |
| **P2** | **SMS** channel + STOP/opt-out + inbound webhook. Highest-ROI single feature. |
| **P3** | **Nurture cadence** (Sequence B) + buyer/seller branching + classification. |
| **P4** | **Email** touches + **reactivation import** (Sequence C, bulk CSV). |
| **P5** | **Dashboard** — pipeline view, touch timeline, due/overdue queues, metrics. |

---

## 11. Open decisions (need your call before P1)

1. **Listing data for buyer drips** — the biggest dependency. Real MLS/IDX feed,
   or stub it (templated "I found a few" + manual links) until later? Recommend
   stub for P1–P3, integrate in P4+.
2. **Email provider** — Resend (you already run `rxresend`) vs SMTP?
3. **Agent store** — SQLite vs JSON vs just point the local agent at Supabase too
   (one backend for both)? Recommend SQLite for the local agent's independence.
4. **Agent assignment** — single bot mailbox now, or round-robin to multiple
   human agents (needs `owner_id` wired into the UI)?
5. **Cron cadence** — every 1 min (snappier retries) vs every 5 min (cheaper)?
