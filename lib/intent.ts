import type { IntentTier } from "./types";

/**
 * Behavioral intent scoring for real-estate leads — the single source of truth
 * consumed by the leads queue, the scheduler's channel routing, and the dashboard.
 *
 * Turns raw behavior signals (saved listings, pages viewed, visit frequency,
 * recency, replies, bookings) into a 0..100 score + hot/warm/cold tier with
 * human-readable reasons. Hardened with recency decay (stale leads cool) and
 * hard overrides (opted-out / hard-decline force cold) for compliance.
 */

export interface IntentInput {
  saved_listings?: number;
  pages_viewed?: number;
  visits?: number;
  last_activity_at?: string | null;
  replied?: boolean;
  booked?: boolean;
  opted_out?: boolean;
  hard_decline?: boolean;
}

export interface IntentResult {
  score: number;
  tier: IntentTier;
  reasons: string[];
}

export const HOT_THRESHOLD = 65;
export const WARM_THRESHOLD = 30;

export function tierFromScore(score: number): IntentTier {
  return score >= HOT_THRESHOLD ? "hot" : score >= WARM_THRESHOLD ? "warm" : "cold";
}

/** 7-day half-life decay so "everything-3-weeks-ago" leads cool off. Floor 0.35. */
export function recencyMultiplier(lastActivityAt: string | null | undefined, now: Date = new Date()): number {
  if (!lastActivityAt) return 0.6; // unknown recency → mild discount
  const days = (now.getTime() - new Date(lastActivityAt).getTime()) / 86_400_000;
  if (days <= 0) return 1;
  return Math.max(0.35, Math.min(1, Math.pow(0.5, days / 7)));
}

export function computeIntent(input: IntentInput, now: Date = new Date()): IntentResult {
  const reasons: string[] = [];

  const saved = Math.max(0, Math.floor(input.saved_listings ?? 0));
  const pages = Math.max(0, Math.floor(input.pages_viewed ?? 0));
  const visits = Math.max(0, Math.floor(input.visits ?? 0));

  let behavioral = 0;
  if (saved > 0) {
    behavioral += Math.min(36, saved * 12);
    reasons.push(`${saved} saved listing${saved > 1 ? "s" : ""}`);
  }
  if (pages > 0) {
    behavioral += Math.min(20, pages * 2);
    reasons.push(`${pages} pages viewed`);
  }
  if (visits > 0) {
    behavioral += Math.min(24, visits * 8);
    reasons.push(`${visits} visit${visits > 1 ? "s" : ""}`);
  }

  // Recency decay applies to the behavioral subtotal.
  const mult = recencyMultiplier(input.last_activity_at, now);
  let score = behavioral * mult;
  if (input.last_activity_at) {
    const days = (now.getTime() - new Date(input.last_activity_at).getTime()) / 86_400_000;
    if (days <= 1) reasons.push("active in last 24h");
    else if (days >= 14 && behavioral > 0) reasons.push("cooling (inactive 2w+)");
  }

  if (input.replied) {
    score += 15;
    reasons.push("replied to outreach");
  }
  if (input.booked) {
    score += 25;
    reasons.push("booked a visit");
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  // Hard overrides — compliance + the engine must back off.
  if (input.opted_out || input.hard_decline) {
    return {
      score: Math.min(score, 25),
      tier: "cold",
      reasons: [input.opted_out ? "opted out" : "declined", ...reasons],
    };
  }

  return { score, tier: tierFromScore(score), reasons };
}

/** Convenience: score a lead row (reads its rollup + state columns). */
export function scoreLead(
  lead: {
    saved_listings?: number;
    pages_viewed?: number;
    visits?: number;
    last_activity_at?: string | null;
    booked?: boolean;
    opted_out?: boolean;
  },
  opts: { replied?: boolean } = {},
  now: Date = new Date(),
): IntentResult {
  return computeIntent(
    {
      saved_listings: lead.saved_listings,
      pages_viewed: lead.pages_viewed,
      visits: lead.visits,
      last_activity_at: lead.last_activity_at,
      booked: lead.booked,
      opted_out: lead.opted_out,
      replied: opts.replied,
    },
    now,
  );
}
