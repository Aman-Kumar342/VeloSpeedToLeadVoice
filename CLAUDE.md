# Velo — guide for Claude Code

Multi-tenant Next.js 14 (App Router, TS) + Supabase SaaS. A lead submits a form →
AI voice agent (ElevenLabs Conversational AI with Claude as the LLM) calls in
seconds → qualifies → books on Cal.com → logs to a dashboard. Deploy target: Vercel.
Design system carried from OutreachOS (light, warm off-white, teal accent), in
`app/globals.css` — plain CSS classes, no Tailwind.

## Run
```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # type-checks everything (must stay green)
```
First time: run `supabase/migrations/0001_init.sql` in the Supabase SQL editor,
then sign up at /login and create a business at /onboarding.

## Architecture
- **Auth/multi-tenancy:** `@supabase/ssr`. `middleware.ts` refreshes the session and
  gates routes (public: /login, /f/*, /api/*, /auth/*). Each business = `organizations`
  row; users join via `org_members`; RLS scopes reads. `is_org_member()` SQL function
  backs the policies.
- **Two Supabase client roles:**
  - RLS/session — `lib/supabase/server.ts` + `lib/orgs.ts` (dashboard reads).
  - Service-role — `lib/supabase/admin.ts` + `lib/db.ts` (webhooks/public form; bypass RLS; server-only, never import in client components).
- **Pipeline:** `lib/leads.ts` (normalize) → `lib/db.ts` createLead → `lib/calls.ts`
  placeCall (dry-run aware) → `lib/elevenlabs.ts` outboundCall. Tools: `lib/calcom.ts`.
  Verticals + prompts: `lib/verticals.ts`. Webhook HMAC: `lib/security.ts`.
- **Config:** platform provider keys in `lib/config.ts` (env). Per-business settings
  on the org row (business_name, timezone, vertical, voice/agent/event ids, call
  window, dry_run, `vertical_overrides`).

## Conventions
- TypeScript strict. `npm run build` must pass before declaring done.
- Server components by default; add `"use client"` only for hooks/handlers.
- Server mutations are server actions in `app/actions.ts` ("use server").
- UI uses the classes in `app/globals.css` + `components/ui/primitives.tsx`
  (Card, CardHead, StatCard, Pill, PageHeader, EmptyState, leadStatusPill) and
  `components/ui/Drawer.tsx`. Match that style; don't add a CSS framework.
- Icons: lucide-react, 14-17px.
- Dry-run (`org.dry_run` or `DRY_RUN=true`) simulates calls — no spend.

## Add a vertical
Edit `VERTICALS` in `lib/verticals.ts` (+ add the key to `VerticalKey` in
`lib/types.ts`). Prompts build automatically.

## Secrets
`.env.local` is gitignored. Rotate any key shared in plaintext. Service-role key is
server-only. On Vercel, set all env vars in project settings.
