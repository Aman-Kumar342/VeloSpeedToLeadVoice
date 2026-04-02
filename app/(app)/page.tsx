import type { ReactNode } from "react";
import Link from "next/link";
import { Phone, ArrowRight, CheckCircle2, Sparkles, Reply, CalendarCheck, Activity } from "lucide-react";
import { getActiveOrg, getIntentFunnel, getAgentActivity, getLeadQueue, type AgentActivityRow } from "@/lib/orgs";
import { scoreLead } from "@/lib/intent";
import { createTestLead, callLeadNow } from "@/app/actions";
import { PageHeader, Card, CardHead, EmptyState } from "@/components/ui/primitives";
import { IntentBadge } from "@/components/ui/IntentBadge";
import { IntentFunnel } from "@/components/dashboard/IntentFunnel";
import { AgentActivityFeed, type AgentActivityItem } from "@/components/dashboard/AgentActivityFeed";

/** Name the virtual agent behind each activity row (Qualifier / Nurturer / Closer / Reactivator). */
function agentFor(row: AgentActivityRow): string {
  if (row.direction === "inbound") return "Lead replied";
  switch (row.channel) {
    case "voice":
      return "Closer";
    case "email":
      return "Nurturer";
    case "text":
      return "Qualifier";
    default:
      return "Agent";
  }
}

function toActivityItem(row: AgentActivityRow): AgentActivityItem {
  return {
    id: row.id,
    agent: agentFor(row),
    text: row.text,
    at: row.at,
    channel: row.channel ?? undefined,
  };
}

/** A glanceable today-metric pill. */
function MetricPill({ icon, label, value, tone }: { icon: ReactNode; label: string; value: number; tone?: string }) {
  return (
    <span className="date-pill" style={{ gap: 8 }}>
      <span style={{ color: tone ?? "var(--muted)", display: "grid", placeItems: "center" }}>{icon}</span>
      <span className="mono tnum fw-650" style={{ color: "var(--text)" }}>
        {value}
      </span>
      <span className="text-faint" style={{ fontSize: 12 }}>
        {label}
      </span>
    </span>
  );
}

export default async function OverviewPage() {
  const org = await getActiveOrg();
  if (!org) return null;

  const [funnel, activity, queue] = await Promise.all([
    getIntentFunnel(org.id),
    getAgentActivity(org.id, 24),
    getLeadQueue(org.id, { due: true }),
  ]);

  // Top of the queue: hot or overdue leads that want a human now.
  const now = Date.now();
  const attention = queue
    .filter((l) => l.intent_tier === "hot" || (l.next_touch_at && new Date(l.next_touch_at).getTime() <= now))
    .slice(0, 5);

  // Today's effort, best-effort from the activity feed + funnel aggregates.
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayRows = activity.filter((r) => new Date(r.at).getTime() >= startOfToday.getTime());
  const callsToday = todayRows.filter((r) => r.channel === "voice").length;
  const actionsToday = todayRows.length;
  const latestReply = activity.find((r) => r.direction === "inbound");

  const items = activity.map(toActivityItem);

  return (
    <div className="page">
      <PageHeader
        title="Overview"
        desc="What your AI is doing right now — who's hot, who replied, who needs you."
        actions={
          <>
            <form action={createTestLead}>
              <button className="btn btn-accent btn-sm" type="submit">
                Send test lead
              </button>
            </form>
            <Link href="/leads" className="btn btn-ghost btn-sm">
              All leads
            </Link>
          </>
        }
      />

      {/* Today metric pills — glanceable effort row. */}
      <div className="row wrap gap-8" style={{ marginBottom: 16 }}>
        <MetricPill icon={<Phone size={14} />} label="calls today" value={callsToday} tone="var(--accent)" />
        <MetricPill icon={<Reply size={14} />} label="replies today" value={funnel.repliesToday} tone="var(--blue)" />
        <MetricPill icon={<CalendarCheck size={14} />} label="booked" value={funnel.booked} tone="var(--positive)" />
      </div>

      {/* Command center: hero funnel (left) + live AI feed (right). */}
      <div className="grid grid-2" style={{ marginBottom: 16, alignItems: "start" }}>
        <IntentFunnel {...funnel} />

        <Card>
          <CardHead
            title="Speed & AI live feed"
            sub="Latest texts, calls, emails & replies"
            right={
              <span className="pill pill-accent" title="Actions your AI has taken today">
                <Sparkles size={12} /> {actionsToday} today
              </span>
            }
          />
          <div className="card-body">
            {latestReply && (
              <div className="row gap-8 text-muted" style={{ fontSize: 12.5, marginBottom: 12 }}>
                <Activity size={14} style={{ color: "var(--accent)" }} />
                Latest reply {timeAgo(latestReply.at)}
              </div>
            )}
            <AgentActivityFeed items={items} limit={8} viewAllHref="/inbox" />
          </div>
        </Card>
      </div>

      {/* Hot leads due now band — with celebratory cleared state. */}
      <Card>
        <CardHead
          title="Hot leads due now"
          sub="Hot or overdue leads worth a human touch"
          right={
            <Link href="/leads" className="btn btn-subtle btn-sm">
              View queue
            </Link>
          }
        />
        {attention.length === 0 ? (
          <div className="card-body">
            <EmptyState
              clear
              icon={<CheckCircle2 size={28} />}
              title="All clear — your AI is keeping up"
              desc="Nothing overdue right now. Hot leads and overdue touches will surface here the moment they need you."
              action={
                <Link href="/leads" className="btn btn-ghost btn-sm">
                  Go to queue <ArrowRight size={14} />
                </Link>
              }
            />
          </div>
        ) : (
          <div className="card-pad col" style={{ gap: 0 }}>
            {attention.map((l) => {
              const s = scoreLead(l);
              const overdue = !!l.next_touch_at && new Date(l.next_touch_at).getTime() <= now;
              return (
                <div key={l.id} className="lrow">
                  <Link
                    href={`/leads/${l.id}`}
                    className="row gap-12"
                    style={{ minWidth: 0, flex: 1, textDecoration: "none", color: "inherit" }}
                  >
                    <IntentBadge score={l.intent_score ?? s.score} tier={l.intent_tier ?? s.tier} reasons={s.reasons} />
                    <span style={{ minWidth: 0 }}>
                      <div className="lrow-title">{l.name}</div>
                      <div className="lrow-sub">
                        {overdue && <span className="text-red fw-600">Overdue · </span>}
                        {l.property_interest || l.location || l.phone || "—"}
                      </div>
                    </span>
                  </Link>
                  <div className="lrow-actions">
                    <form action={callLeadNow.bind(null, l.id)}>
                      <button className={`btn btn-sm ${overdue ? "btn-danger" : "btn-accent"}`} type="submit">
                        <Phone size={14} /> Call now
                      </button>
                    </form>
                    <Link href={`/leads/${l.id}`} className="btn btn-ghost btn-sm">
                      Open <ArrowRight size={14} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

/** Short relative time for the latest-reply line. */
function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}
