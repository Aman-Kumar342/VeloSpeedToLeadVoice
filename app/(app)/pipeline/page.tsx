import { getActiveOrg, getPipelineCounts, getPipelineLeads } from "@/lib/orgs";
import { PageHeader } from "@/components/ui/primitives";
import { OwnerBadge } from "@/components/concierge/OwnerBadge";
import { PipelineBoard } from "./PipelineBoard";

/**
 * Status pipeline board (blueprint §4). A kanban-style horizontal row of columns,
 * one per active lead_status: automation-led (New / Qualify / Watch) on the left,
 * agent-led (Active / Prime) on the right.
 *
 * This server component fetches the leads + counts; the interactive board
 * (HTML5 drag-to-change-status, per-column WIP, zone divider, card kebab) lives
 * in the client <PipelineBoard>.
 */
export default async function PipelinePage() {
  const org = await getActiveOrg();
  if (!org) return null;

  const [counts, leads] = await Promise.all([getPipelineCounts(org.id), getPipelineLeads(org.id)]);

  return (
    <div className="page">
      <PageHeader
        title="Pipeline"
        desc="Drag a card between columns to change its status — automation-led (New/Qualify/Watch) vs agent-led (Active/Prime)."
      />

      <div className="row gap-12" style={{ flexWrap: "wrap" }}>
        <span className="eyebrow">Ownership</span>
        <OwnerBadge ownerKind="automation" />
        <span className="cell-sub">Concierge runs the cadence</span>
        <span className="divider" style={{ width: 1, height: 18, margin: "0 4px" }} />
        <OwnerBadge ownerKind="agent" />
        <span className="cell-sub">The agent owns outreach</span>
      </div>

      <PipelineBoard leads={leads} counts={counts} />
    </div>
  );
}
