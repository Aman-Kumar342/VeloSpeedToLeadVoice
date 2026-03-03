# Velo — speed-to-lead voice agent

Multi-tenant SaaS: a lead submits a form → an AI voice agent (ElevenLabs + Claude)
calls within seconds, qualifies them, books on Cal.com, and logs to a dashboard.
Built for real estate, fleet management, insurance claims, roofing, and any local
business. Next.js 14 + Supabase, designed to deploy on Vercel.

Design system carried over from OutreachOS (light, warm, teal accent).

```
Public form  /f/[slug]   ─┐
Typeform webhook  ────────┼─►  Next.js API (your server)
                          │      ├─ create lead in Supabase
                          │      └─ place ElevenLabs outbound call (Claude brain)
                          │            ├─ mid-call → /api/tools/check-availability → Cal.com
                          │            ├─ mid-call → /api/tools/book-appointment  → Cal.com
                          │            └─ on end  → /api/webhooks/elevenlabs/post-call
                          ▼
                 Dashboard (Overview · Leads · Settings) — multi-tenant, RLS
```

## Status
Built and **verified**: `npm run build` passes, the server boots, auth-gating,
the public form route, and the lead API all respond correctly. Voice calls run in
**dry-run** by default (no spend) until you turn dry-run off per business.

## Tech
- Next.js 14 (App Router, TypeScript) · React 18
- Supabase (Postgres + Auth + Row-Level Security) via `@supabase/ssr`
- ElevenLabs Conversational AI (Claude as the LLM) · Twilio · Cal.com
- lucide-react icons · hand-rolled CSS design system (`app/globals.css`)

## First-time setup
1. **Install:** `npm install`
2. **Create the database:** open Supabase → SQL Editor → paste
   `supabase/migrations/0001_init.sql` → Run. (Creates tables + RLS.)
3. **Env:** `.env.local` already has your Supabase + ElevenLabs + Twilio keys.
   Fill in the blanks when ready: `ANTHROPIC_API_KEY`, `ELEVENLABS_VOICE_ID`,
   `CAL_API_KEY`. (See `.env.example` for the full list.)
4. **Run:** `npm run dev` → http://localhost:3000
5. **Sign up** at `/login`, then **create your first business** at `/onboarding`.
6. **Settings** (`/settings`): set business name, timezone, vertical, voice id,
   agent id, Cal event id, calling hours, and the dry-run switch. The page also
   shows the exact URLs to paste into ElevenLabs/Typeform.
7. **Test:** from Overview or Leads click **“Send test lead”** — a fake lead runs
   through the pipeline (simulated call while dry-run is on) and appears in the list.
8. **Public form:** share `/(/f/<your-slug>)` — real submissions trigger the flow.

## Going live with real calls
- Per business, turn **Dry run OFF** in Settings.
- Create the ElevenLabs agent(s) with Claude as the LLM + the two tool webhooks
  pointed at `<PUBLIC_URL>/api/tools/...`, import your Twilio number, and paste the
  agent id + phone-number id into Settings. (Voice id too.)
- Set the ElevenLabs **post-call webhook** to `<PUBLIC_URL>/api/webhooks/elevenlabs/post-call`
  and put its secret in `ELEVENLABS_WEBHOOK_SECRET`.
- Read `COMPLIANCE` notes below before dialing real people.

## Deploy to Vercel
1. Push to GitHub, import the repo in Vercel.
2. Add all env vars from `.env.local` to Vercel (Project → Settings → Environment
   Variables). Set `PUBLIC_URL` and `NEXT_PUBLIC_APP_URL` to your Vercel URL.
3. Deploy. Your stable HTTPS URL replaces ngrok — use it in the ElevenLabs/Typeform
   webhook + tool URLs (see Settings page, which renders them for you).
4. In Supabase → Auth → URL Configuration, add your Vercel URL to redirect URLs.

## Multi-tenancy model
- Each **business** is an `organizations` row; users join via `org_members`.
- RLS scopes every read to orgs you belong to. Webhooks + the public form write via
  the service-role key (server-only), bypassing RLS safely.
- Switch businesses with the sidebar switcher; the active one is stored in a cookie.
- Heavy provider keys (ElevenLabs, Twilio, Anthropic, Cal) are platform-level env;
  per-business identity/agent/event ids live on the org row (+ `vertical_overrides`).

## Routes
| Path | What |
|---|---|
| `/login`, `/onboarding` | auth + create first business |
| `/`, `/leads`, `/settings` | dashboard (auth required) |
| `/f/[slug]` | public lead-capture form per business |
| `/api/public/lead` | the public form posts here |
| `/api/webhooks/typeform?org=slug` | optional Typeform intake |
| `/api/tools/check-availability`, `/api/tools/book-appointment` | ElevenLabs agent tools |
| `/api/webhooks/elevenlabs/post-call` | call outcome → dashboard |
| `/api/health` | status |

## Compliance (US/Canada)
You're auto-dialing real people. Keep the consent checkbox on the form, the
calling-hours guard on (Settings), disclose the AI if asked, honor opt-outs, and
treat lead data (PII) carefully. Dry-run is the default safety net.

## Security
`.env.local` and the service-role key are gitignored. **Rotate any key that was
shared in plaintext.** The publishable/anon Supabase key is safe to expose; the
secret key and provider keys are not.
