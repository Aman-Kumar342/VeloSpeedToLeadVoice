# Velo — System & Workflow Map

**Velo is an AI Lead Concierge.** The moment someone shows interest in a business
(fills a form, replies to an ad, messages the website), Velo calls them back in
seconds with a natural-sounding AI, has a real conversation, qualifies them, books
the appointment, and keeps following up until they respond — then hands the
business owner a single prioritized list of who to talk to next.

Built for real estate first, but works for any local business that lives or dies on
**speed-to-lead** (fleet, insurance, roofing, clinics, etc.).

---

## Part 1 — The Business Userflow (plain language)

### A. The lead's journey — what the customer experiences

```
        A new lead shows interest
   (website form, Facebook/Google ad,
    Zillow, a referral link, anything)
                  │
                  ▼
   ⚡  Velo calls them back in ~30 seconds
       — 24 hours a day, never misses one
                  │
        ┌─────────┴──────────┐
        ▼                    ▼
   They pick up          They don't pick up
        │                    │
        ▼                    ▼
  A friendly AI         Velo starts a polite
  concierge greets      follow-up sequence:
  them BY NAME,         a text, then an email,
  answers their         then another call —
  questions, learns     spaced out over the
  what they want and    next few days until
  how ready they are    they respond
        │                    │
        ▼                    │
   Books a viewing / ◄───────┘
   appointment on the
   business's calendar
        │
        ▼
  Confirmation text goes out, and the lead lands
  on the dashboard — automatically ranked by how
  hot they are.
```

**Why it matters:** studies show a lead is many times more likely to convert if you
reach them in the first 1–2 minutes. Humans can't do that 24/7. Velo can.

### B. The business owner's journey — "work the queue"

Instead of a messy inbox, the owner opens **one screen that says who needs them now**:

```
   THE DAILY WORK QUEUE  (most urgent at the top)
   ┌──────────────────────────────────────────────┐
   │  🔥  Hot — ready to book        → call first   │
   │  💬  In conversation            → keep going   │
   │  ⏰  Overdue follow-up           → you promised │
   │  🚪  Needs your approval        → OK this slot │
   │  🌱  Warm — nurturing            → automated    │
   └──────────────────────────────────────────────┘
                     │
                     ▼
   The owner (or the AI) works top to bottom.
   The instant a human steps into a conversation,
   the AI automatically PAUSES on that lead — so
   the customer never gets a human and a bot talking
   over each other.
```

Everything is **keyboard-first**: arrow keys move down the list, one key calls,
one key snoozes, `⌘K` jumps anywhere. Select many leads and call/snooze/reassign
them in one action.

### C. The lead's "temperature" (status) in business terms

Every lead moves through a simple lifecycle. Velo decides the temperature
automatically from behavior (did they reply? open emails? ask to book?).

```
  NEW ──▶ QUALIFY ──▶ WATCH ──▶ ACTIVE ──▶ PRIME
  just     figuring    not ready  in a real   hot, ready
  arrived  out fit     yet,       conversation to close
                       nurture    (human-led) 
            │
            └──▶ ARCHIVED  (dead / not a fit)
            └──▶ DO-NOT-CONTACT  (opted out — never messaged again)
```

- **NEW → QUALIFY → WATCH** = the robot's job (automated outreach runs).
- **ACTIVE → PRIME** = the human's job (automation pauses, agent takes the wheel).

---

## Part 2 — The Workflows (how the engine actually runs)

### Workflow 1 — Instant Speed-to-Lead Call  *(the heart of the product)*

```
  Lead submits form ──▶ clean + validate phone ──▶ score intent
        ──▶ 📞 place AI call IMMEDIATELY (not on a timer)
        ──▶ log the outcome + schedule the next touch
```
The call fires the instant the form is submitted. A natural AI voice (ElevenLabs)
runs the conversation with Claude as the brain — it greets by name, answers from
approved facts, qualifies (budget, timeline, buyer vs seller), and can **book
straight onto the calendar** mid-call.

### Workflow 2 — Multi-Channel Follow-Up Concierge

```
  No answer / not booked yet
        │
        ▼
  A "heartbeat" runs every few minutes and asks:
  "which leads are due for their next nudge?"
        │
        ▼
  Sends the right touch on the right channel:
     Text  ──▶  Email  ──▶  Call  ──▶  Text … 
        │
        ▼
  Respects: quiet hours, opt-outs (STOP), and
  pauses automatically the moment a human replies.
```
Three built-in playbooks: **Speed-to-Lead** (brand new), **Nurture** (warm but not
ready), **Reactivation** (old/cold leads). Hotter leads get touched sooner and more
often; cold leads get a gentle long drip.

### Workflow 3 — Website Chatbot + Embeddable Widget

```
  Visitor types on the site ──▶ Claude answers in the business's voice
        ──▶ qualifies + captures their details
        ──▶ if it gets stuck, hands off to a human
        ──▶ the chat becomes a lead in the same queue
```

### Workflow 4 — Reactivation Campaigns (bulk)

```
  Upload a CSV of old leads ──▶ pick a playbook ──▶ launch
        ──▶ Velo works the whole list through the same
            multi-channel concierge, one lead at a time
```

### The booking sub-flow (used by voice + chat)

```
  "Are you free Thursday?"  ──▶  check live calendar openings
        ──▶ offer real slots ──▶ book it ──▶ send confirmation
```

---

## Part 3 — The Dashboard (what the owner sees)

| Screen | What it's for (plain) |
|--------|------------------------|
| **Overview** | The command center — hot leads due now, live AI activity, today's numbers |
| **Console** | The daily work queue — the prioritized "who to call next" list |
| **Leads** | Every lead, searchable, with bulk actions |
| **Lead profile** | One person's full story + a big **Call Now** button + everything they did |
| **Inbox** | All text/email/chat conversations in one two-pane view |
| **Pipeline** | Drag-and-drop board by status (New → … → Prime) |
| **Gates** | Things needing a human's OK (e.g. approve an appointment) before the AI proceeds |
| **Metrics** | The scoreboard — appointment rate, speed-to-first-response, contact rate |
| **Automations** | The follow-up playbooks, shown as plain "When → And if → Then" rules |
| **Campaigns** | Bulk reactivation of old lists |
| **Settings** | Business info, voice, calendar, channels, and the **Test Mode** safety switch |

**Multi-tenant:** every business is fully walled off — it only ever sees its own
leads, powered by database-level security (Row-Level Security).

---

## Part 4 — The Tech Stack (what we used to build it)

Grouped by layer. Plain "why" for each.

| Layer | What we used | Why this choice |
|-------|--------------|-----------------|
| **App + Dashboard UI** | Next.js 14 (App Router), React 18, TypeScript, hand-rolled CSS (no Tailwind) | One codebase serves the public form, the chat widget, and the dashboard. Fast, lean, custom design (light "Linear × Attio" look). |
| **Database + Login + Security** | Supabase — Postgres database, Auth, Row-Level Security | Multi-tenant out of the box; each business's data is isolated at the database level. |
| **AI Voice Calls** | ElevenLabs Conversational AI (natural voice) + Claude as the conversation brain | Calls sound human and actually understand and qualify, not a rigid IVR. |
| **Phone Carrier + SMS** | Twilio | Places the real outbound calls and sends/receives the follow-up texts. |
| **Calendar Booking** | Cal.com | The AI checks real openings and books appointments live during a call/chat. |
| **Follow-up Email** | Resend | Sends the email steps of the follow-up sequences. |
| **Website Chatbot Brain** | Anthropic Claude (official SDK) | Answers visitor questions in the business's voice and captures leads. |
| **Phone validation** | libphonenumber-js | Cleans and validates numbers per country (works for +91 India, +1 US/CA, etc.). |
| **Icons** | lucide-react | Lightweight, consistent icon set. |
| **Hosting + Deploys** | Vercel (auto-deploys on every Git push) | Push code → it's live in ~2 minutes. |
| **The "heartbeat" scheduler** | Vercel Cron → an internal tick endpoint | Wakes up every few minutes to send the timed follow-ups. |
| **Source control** | GitHub (`tripathiayushman/velo`) | Code history + the trigger for auto-deploy. |

### How the pieces talk (one picture)

```
  Lead source (form / ad / website chat / CSV)
                    │
                    ▼
         ┌────────────────────┐
         │       VELO         │   Next.js + Supabase
         │  (brain + dashboard)│
         └─────────┬──────────┘
        ┌──────────┼───────────┬───────────┐
        ▼          ▼           ▼           ▼
   ElevenLabs   Twilio      Cal.com     Resend
   + Claude   (calls/SMS)  (booking)   (email)
   (AI voice)
        │
        ▼
   Real conversation ──▶ booked appointment ──▶ logged + ranked
                                                  on the dashboard
```

---

## Part 5 — Setting up a new business (onboarding)

```
  Step 1: Create the business  (name, type, time zone)
  Step 2: Choose the AI voice  (pick one that sounds right)
  Step 3: Verify + go live     (calendar connected? call-ready? ✓)
                    │
                    ▼
   New accounts are CALL-READY by default — they share the
   platform's voice agent, so a business can start getting
   instant callbacks without any manual wiring.
   (A "Test Mode" switch simulates calls with zero cost while trying it out.)
```

---

## At a glance

- **What it is:** an AI that calls every new lead in ~30 seconds, qualifies them,
  books them, and never lets one go cold — plus a dashboard to work the rest.
- **Core loop:** *Capture → Instant call → Qualify → Book → Follow up → Rank → Work the queue.*
- **Built with:** Next.js + Supabase, ElevenLabs + Claude (voice), Twilio (carrier),
  Cal.com (booking), Resend (email), on Vercel.
- **Designed around:** the lead's temperature (NEW → PRIME) and one rule — *the AI
  works until a human steps in, then it gets out of the way.*
