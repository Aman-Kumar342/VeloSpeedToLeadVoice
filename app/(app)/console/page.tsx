import { Flame, Clock, Inbox, Wrench } from "lucide-react";
import { SMART_FILTERS, DAILY_WORK_ORDER } from "@/lib/concierge";
import { getSmartFilterLeads, getSmartFilterCounts } from "@/lib/concierge-data";
import { getActiveOrg } from "@/lib/orgs";
import { PageHeader, Card, StatCard } from "@/components/ui/primitives";
import { SmartFilterRail } from "@/components/concierge/SmartFilterRail";
import { LeadsTable } from "@/components/leads/LeadsTable";

/**
 * The Operating Console — the concierge's primary daily queue (blueprint §5).
 * Smart filters on the left in daily-work-order priority; the active filter's
 * leads on the right rendered through the shared LeadsTable so the queue gets
 * the full interaction kit: bulk select + BulkActionBar (Call queue / Snooze /
 * Pause / Change status), hover QuickActions, keyboard j/k/Enter/x, overdue row
 * emphasis, inline status/owner editors, density + group/sort controls.
 */
export default async function ConsolePage({
  searchParams,
}: {
  searchParams: { f?: string };
}) {
  const org = await getActiveOrg();
  if (!org) return null;

  const counts = await getSmartFilterCounts(org.id);

  const activeKey =
    searchParams.f && SMART_FILTERS.some((s) => s.key === searchParams.f)
      ? searchParams.f
      : DAILY_WORK_ORDER[0];

  const filter = SMART_FILTERS.find((s) => s.key === activeKey)!;
  const leads = await getSmartFilterLeads(org.id, activeKey);

  // Top-band metrics, computed from the filter counts.
  const sumGroup = (group: string) =>
    SMART_FILTERS.filter((s) => s.group === group).reduce((acc, s) => acc + (counts[s.key] ?? 0), 0);

  const totalOpen = sumGroup("priority") + sumGroup("conversation");
  const manualGates = counts["manual_gate"] ?? 0;
  const dueNow = (counts["pla_new"] ?? 0) + (counts["nudge_needed"] ?? 0) + (counts["prime_check"] ?? 0);
  const hot = counts["pla_active"] ?? 0;

  // Suggest the next filter in the daily work order that still has leads.
  const idx = DAILY_WORK_ORDER.indexOf(activeKey);
  const nextKey = DAILY_WORK_ORDER.slice(idx + 1)
    .concat(DAILY_WORK_ORDER.slice(0, idx))
    .find((k) => (counts[k] ?? 0) > 0);
  const nextFilter = nextKey ? SMART_FILTERS.find((s) => s.key === nextKey) : null;

  return (
    <div className="page">
      <PageHeader
        title="Operating console"
        desc="Work the queue in priority order — clear each filter by completing the action."
      />

      <div className="grid grid-4">
        <StatCard
          label="Open priority"
          value={String(totalOpen)}
          meta="Across priority + conversation"
          icon={<Inbox size={15} />}
          accent
        />
        <StatCard label="Manual gates" value={String(manualGates)} meta="Blocked on a human step" icon={<Wrench size={15} />} />
        <StatCard label="Due now" value={String(dueNow)} meta="Touch is owed today" icon={<Clock size={15} />} />
        <StatCard label="Hot leads" value={String(hot)} meta="Active behavioral intent" icon={<Flame size={15} />} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,260px) minmax(0,1fr)", alignItems: "start" }}>
        <Card className="card-pad">
          <div className="section-title" style={{ marginBottom: 12 }}>Daily work order</div>
          <SmartFilterRail counts={counts} active={activeKey} />
        </Card>

        <LeadsTable
          key={activeKey}
          leads={leads}
          showFilter={false}
          title={filter.label}
          emptyIsCleared
          clearedTitle="All clear"
          clearedDesc={
            nextFilter
              ? `You worked through ${filter.label}. Next up: ${nextFilter.label} (${counts[nextFilter.key] ?? 0}).`
              : `You worked through ${filter.label}. The whole queue is clear — nicely done.`
          }
        />
      </div>
    </div>
  );
}
