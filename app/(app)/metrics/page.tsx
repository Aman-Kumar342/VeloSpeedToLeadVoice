import {
  Clock,
  MessageSquare,
  CalendarCheck,
  BadgeCheck,
  Users,
  UserMinus,
  Database,
  BarChart3,
} from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/primitives";
import { StatCardEnhanced, FunnelCard, ThresholdAlert } from "@/components/ui/StatCardEnhanced";
import { getActiveOrg } from "@/lib/orgs";
import { getMetricsView, METRIC_TARGETS, fmtPct } from "@/lib/metrics";

/**
 * Measurement dashboard (blueprint §13). The headline is appointment rate — the
 * outcome the concierge exists to move. A 3-card hero (Appointment rate, Speed
 * to first response w/ targets, Contact rate) carries deltas, target footnotes,
 * threshold tints and sparklines; four secondary cards + a conversation funnel
 * sit below. A ThresholdAlert surfaces when speed or opt-outs breach target.
 */
export default async function MetricsPage() {
  const org = await getActiveOrg();
  if (!org) return null;

  const m = await getMetricsView(org.id);

  // Adaptive empty state for brand-new orgs with nothing to measure yet.
  if (m.totalLeads === 0) {
    return (
      <div className="page">
        <PageHeader title="Measurement" desc="How the concierge is performing." />
        <div className="card">
          <EmptyState
            icon={<BarChart3 size={28} />}
            title="No measurements yet"
            desc="Once leads start flowing in, appointment rate, speed-to-response and contact rate will appear here with trends and targets."
          />
        </div>
      </div>
    );
  }

  // Threshold alerts — collect the breaches worth surfacing above the fold.
  const alerts: { tone: "warn" | "critical"; title: string; detail: string }[] = [];
  if (m.levels.speed === "critical" || m.levels.speed === "warn") {
    if (m.speedToFirstResponseMin != null) {
      alerts.push({
        tone: m.levels.speed === "critical" ? "critical" : "warn",
        title: `Speed to first response is ${m.speedToFirstResponseMin}m — target is ≤ ${METRIC_TARGETS.speedMin.target}m`,
        detail: "Minutes win the lead. Tighten the call window or check that outreach is firing on intake.",
      });
    }
  }
  if (m.levels.optOut === "critical" || m.levels.optOut === "warn") {
    alerts.push({
      tone: m.levels.optOut === "critical" ? "critical" : "warn",
      title: `Opt-out rate is ${fmtPct(m.optOutRate)} — keep it under ${fmtPct(METRIC_TARGETS.optOutDailyRate.warn)}`,
      detail: "Rising opt-outs threaten deliverability. Review cadence and message relevance.",
    });
  }

  const sparkColor = (level: "good" | "warn" | "critical") =>
    level === "critical" ? "var(--red)" : level === "warn" ? "var(--amber)" : "var(--accent)";

  return (
    <div className="page">
      <PageHeader title="Measurement" desc="How the concierge is performing." />

      {alerts.map((a, i) => (
        <ThresholdAlert key={i} tone={a.tone} title={a.title}>
          {a.detail}
        </ThresholdAlert>
      ))}

      {m.lowVolume && alerts.length === 0 && (
        <ThresholdAlert tone="warn" title="Low volume — rates are still settling">
          Fewer than 5 leads so far. Percentages and trends below will stabilise as more leads come in.
        </ThresholdAlert>
      )}

      {/* Hero row — the three numbers that matter most. */}
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <StatCardEnhanced
          hero
          accent
          label="Appointment rate"
          value={fmtPct(m.bookedRate)}
          icon={<CalendarCheck size={15} />}
          delta={m.series.bookedRate.delta}
          level={m.levels.bookedRate}
          sparkline={m.series.bookedRate.points}
          sparklineColor={sparkColor(m.levels.bookedRate)}
          target={`Target ≥ ${fmtPct(METRIC_TARGETS.bookedRate.target)}`}
          meta={`${m.bookedCount} of ${m.totalLeads} leads booked — the outcome that matters most.`}
        />
        <StatCardEnhanced
          hero
          label="Speed to first response"
          value={m.speedToFirstResponseMin != null ? `${m.speedToFirstResponseMin}m` : "—"}
          icon={<Clock size={15} />}
          delta={m.series.speed.delta}
          level={m.levels.speed}
          sparkline={m.series.speed.points}
          sparklineColor={sparkColor(m.levels.speed)}
          target={`Target ≤ ${METRIC_TARGETS.speedMin.target}m`}
          meta="Median time to the first outbound touch. Minutes win the lead."
        />
        <StatCardEnhanced
          hero
          label="Contact rate"
          value={fmtPct(m.contactRate)}
          icon={<MessageSquare size={15} />}
          delta={m.series.contactRate.delta}
          level={m.levels.contactRate}
          sparkline={m.series.contactRate.points}
          sparklineColor={sparkColor(m.levels.contactRate)}
          target={`Target ≥ ${fmtPct(METRIC_TARGETS.contactRate.target)}`}
          meta={`${m.repliedCount} leads have replied. Conversations are the leading indicator.`}
        />
      </div>

      {/* Secondary cards + conversation funnel. */}
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <StatCardEnhanced
          label="Qualification rate"
          value={fmtPct(m.qualifiedRate)}
          icon={<BadgeCheck size={15} />}
          level={m.levels.qualifiedRate}
          target={`Target ≥ ${fmtPct(METRIC_TARGETS.qualifiedRate.target)}`}
          meta="Share with a known journey or budget. Quality of the booked pipeline."
        />
        <StatCardEnhanced
          label="Active handoffs"
          value={String(m.handoffActive)}
          icon={<Users size={15} />}
          meta="Leads in Active/Prime — agent-owned conversations in flight."
        />
        <StatCardEnhanced
          label="Opted out"
          value={String(m.optedOut)}
          icon={<UserMinus size={15} />}
          level={m.levels.optOut}
          target={`${fmtPct(m.optOutRate)} of all leads`}
          meta="Leads who asked to stop. Keep this low — it protects deliverability."
        />
        <StatCardEnhanced
          label="Total leads"
          value={String(m.totalLeads)}
          icon={<Database size={15} />}
          meta="Everything the concierge is responsible for."
        />
      </div>

      <FunnelCard
        title="Conversation conversion"
        sub="Leads → replied → qualified → booked"
        segments={m.funnel}
      />
    </div>
  );
}
