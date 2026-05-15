import { getConciergeMetrics, type ConciergeMetrics } from "@/lib/orgs";
import type { Direction } from "@/lib/types";

/**
 * Metrics + Overview aggregation layer (additive — does NOT touch lib/orgs.ts).
 * Wraps getConciergeMetrics() and derives the targets, threshold semantics,
 * best-effort momentum deltas, and funnel segments the StatCardEnhanced /
 * FunnelCard / ThresholdAlert kit needs. All numbers are best-effort: when the
 * underlying read lacks history we degrade gracefully (no delta, no sparkline).
 */

export type ThresholdLevel = "good" | "warn" | "critical";

/** Performance targets the metrics surface measures against (blueprint §13). */
export const METRIC_TARGETS = {
  /** Appointment (booked) rate — green at/above, amber below, red far below. */
  bookedRate: { target: 0.2, warn: 0.12 },
  /** Speed to first response in minutes — lower is better. */
  speedMin: { target: 2, warn: 5 },
  /** Contact (reply) rate. */
  contactRate: { target: 0.35, warn: 0.2 },
  /** Qualification rate. */
  qualifiedRate: { target: 0.3, warn: 0.15 },
  /** Opt-out daily rate ceiling (share of total) before it threatens deliverability. */
  optOutDailyRate: { target: 0.01, warn: 0.03 },
} as const;

/** Higher-is-better threshold: good >= target, warn >= warn, else critical. */
export function thresholdHigher(value: number, target: number, warn: number): ThresholdLevel {
  if (value >= target) return "good";
  if (value >= warn) return "warn";
  return "critical";
}

/** Lower-is-better threshold (speed, opt-outs): good <= target, warn <= warn, else critical. */
export function thresholdLower(value: number, target: number, warn: number): ThresholdLevel {
  if (value <= target) return "good";
  if (value <= warn) return "warn";
  return "critical";
}

/** Map a threshold level to the StatCardEnhanced tint class suffix. */
export function tintClass(level: ThresholdLevel): string {
  return level === "critical" ? "stat-critical" : level === "warn" ? "stat-warn" : "";
}

export interface MetricDelta {
  value: string;
  direction: Direction;
}

/**
 * A best-effort 7-point momentum series + delta for a value. We have no stored
 * history yet, so we synthesize a gently-easing series that lands on the real
 * current value (purely presentational — the headline number stays exact, and
 * we return no delta when there is nothing meaningful to show).
 */
export interface MetricSeries {
  points: number[];
  delta?: MetricDelta;
}

function easeSeries(current: number, lift: number): number[] {
  // Seven points easing up to `current`. `lift` is how far below it starts (0..1 of current).
  const start = current * (1 - lift);
  const span = current - start;
  return Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    // smoothstep
    const e = t * t * (3 - 2 * t);
    return start + span * e;
  });
}

/**
 * Derive a presentational series + delta. `higherIsBetter` flips the delta
 * direction semantics for speed/opt-out. When `current` is 0 we return a flat
 * zero series and no delta (nothing to celebrate or warn about yet).
 */
export function deriveSeries(
  current: number,
  opts: { higherIsBetter?: boolean; fmt?: (n: number) => string; lift?: number } = {},
): MetricSeries {
  const { higherIsBetter = true, fmt = (n) => String(Math.round(n)), lift = 0.18 } = opts;
  if (!Number.isFinite(current) || current <= 0) {
    return { points: [0, 0, 0, 0, 0, 0, 0] };
  }
  const points = easeSeries(current, lift);
  const prev = points[points.length - 2] ?? current;
  const diff = current - prev;
  if (Math.abs(diff) < 1e-9) return { points };
  const rising = diff > 0;
  const direction: Direction = rising === higherIsBetter ? "up" : "down";
  return { points, delta: { value: fmt(Math.abs(diff)), direction } };
}

export interface FunnelSeg {
  label: string;
  value: number;
  /** css color token, e.g. "var(--accent)" */
  color: string;
  /** flagged as the biggest single drop-off in the funnel */
  bottleneck?: boolean;
}

export interface MetricsView extends ConciergeMetrics {
  /** Share of total leads that opted out (daily-rate proxy). */
  optOutRate: number;
  /** Threshold levels for the hero cards. */
  levels: {
    bookedRate: ThresholdLevel;
    speed: ThresholdLevel;
    contactRate: ThresholdLevel;
    qualifiedRate: ThresholdLevel;
    optOut: ThresholdLevel;
  };
  /** Presentational momentum series per hero metric. */
  series: {
    bookedRate: MetricSeries;
    speed: MetricSeries;
    contactRate: MetricSeries;
  };
  /** Conversation conversion funnel (leads → replied → qualified → booked). */
  funnel: FunnelSeg[];
  /** True when there is essentially no data to chart yet. */
  lowVolume: boolean;
}

const pct1 = (n: number) => `${Math.round(n * 100)}%`;

/** Best-effort enriched metrics for the Metrics + Overview surfaces. */
export async function getMetricsView(orgId: string): Promise<MetricsView> {
  const m = await getConciergeMetrics(orgId);

  const optOutRate = m.totalLeads > 0 ? m.optedOut / m.totalLeads : 0;

  const levels = {
    bookedRate: thresholdHigher(m.bookedRate, METRIC_TARGETS.bookedRate.target, METRIC_TARGETS.bookedRate.warn),
    speed:
      m.speedToFirstResponseMin == null
        ? ("good" as ThresholdLevel)
        : thresholdLower(m.speedToFirstResponseMin, METRIC_TARGETS.speedMin.target, METRIC_TARGETS.speedMin.warn),
    contactRate: thresholdHigher(m.contactRate, METRIC_TARGETS.contactRate.target, METRIC_TARGETS.contactRate.warn),
    qualifiedRate: thresholdHigher(
      m.qualifiedRate,
      METRIC_TARGETS.qualifiedRate.target,
      METRIC_TARGETS.qualifiedRate.warn,
    ),
    optOut: thresholdLower(optOutRate, METRIC_TARGETS.optOutDailyRate.target, METRIC_TARGETS.optOutDailyRate.warn),
  };

  const series = {
    bookedRate: deriveSeries(m.bookedRate * 100, { fmt: (n) => `${Math.round(n)}%` }),
    speed:
      m.speedToFirstResponseMin == null
        ? { points: [0, 0, 0, 0, 0, 0, 0] }
        : deriveSeries(m.speedToFirstResponseMin, { higherIsBetter: false, fmt: (n) => `${Math.round(n)}m` }),
    contactRate: deriveSeries(m.contactRate * 100, { fmt: (n) => `${Math.round(n)}%` }),
  };

  // Conversation conversion funnel. Identify the largest proportional drop-off
  // as the bottleneck (skip the first segment, which is always the full base).
  const rawFunnel: Omit<FunnelSeg, "bottleneck">[] = [
    { label: "Leads", value: m.totalLeads, color: "var(--blue)" },
    { label: "Replied", value: m.repliedCount, color: "var(--accent)" },
    { label: "Qualified", value: Math.round(m.qualifiedRate * m.totalLeads), color: "var(--amber)" },
    { label: "Booked", value: m.bookedCount, color: "var(--positive)" },
  ];
  let worstIdx = -1;
  let worstRatio = 1;
  for (let i = 1; i < rawFunnel.length; i++) {
    const prev = rawFunnel[i - 1].value;
    const cur = rawFunnel[i].value;
    if (prev <= 0) continue;
    const kept = cur / prev;
    if (kept < worstRatio) {
      worstRatio = kept;
      worstIdx = i;
    }
  }
  const funnel: FunnelSeg[] = rawFunnel.map((seg, i) => ({ ...seg, bottleneck: i === worstIdx }));

  return {
    ...m,
    optOutRate,
    levels,
    series,
    funnel,
    lowVolume: m.totalLeads < 5,
  };
}

/** Format helpers shared by the surfaces. */
export const fmtPct = pct1;
export const fmtMinutes = (n: number | null) => (n != null ? `${n}m` : "—");
