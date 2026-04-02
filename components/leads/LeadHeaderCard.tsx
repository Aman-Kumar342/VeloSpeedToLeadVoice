"use client";

import { Clock, PauseCircle, UserX, PhoneOff, Compass } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/concierge/StatusBadge";
import { OwnerBadge } from "@/components/concierge/OwnerBadge";
import { IntentBadge } from "@/components/ui/IntentBadge";
import { BehaviorSignals } from "@/components/leads/BehaviorSignals";
import { TagChips } from "@/components/concierge/TagChips";
import type { IntentTier, Lead } from "@/lib/types";

/** Compact next-touch chip — turns red + "Overdue" when the touch is in the past. */
function NextTouchChip({ iso }: { iso: string | null }) {
  if (!iso) {
    return (
      <span className="badge" title="No next touch scheduled">
        <Clock size={12} /> No next touch
      </span>
    );
  }
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const overdue = t <= Date.now();
  const when = new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <span
      className="badge"
      title={`Next touch ${when}`}
      style={overdue ? { background: "var(--red-soft)", color: "var(--red)", fontWeight: 600 } : undefined}
    >
      <Clock size={12} /> {overdue ? "Overdue" : "Next"} · {when}
    </span>
  );
}

/**
 * The lead's identity + state at a glance — replaces the old badge sprawl.
 * Row 1: name. Row 2: IntentBadge + editable StatusBadge + editable OwnerBadge +
 * next-touch + behavior signals + state pills (paused / opted-out / do-not-call).
 * Row 3: tag chips. Status/owner are click-to-edit popovers (toast on save).
 */
export function LeadHeaderCard({
  lead,
  score,
  tier,
  reasons,
}: {
  lead: Lead;
  /** computed intent score fallback (when intent_score is unset) */
  score: number;
  tier: IntentTier;
  reasons?: string[];
}) {
  return (
    <Card className="lead-header-card">
      <div className="card-pad col gap-12">
        <div className="row-between gap-12" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
          <div className="col gap-4" style={{ minWidth: 0 }}>
            <h2 className="page-title" style={{ margin: 0 }}>{lead.name}</h2>
            {(lead.property_interest || lead.location) && (
              <span className="cell-sub" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Compass size={12} style={{ opacity: 0.7 }} />
                {lead.property_interest || lead.location}
              </span>
            )}
          </div>
          <IntentBadge score={lead.intent_score ?? score} tier={tier} reasons={reasons} />
        </div>

        <div className="row gap-8" style={{ flexWrap: "wrap", alignItems: "center" }}>
          <StatusBadge status={lead.lead_status} editableLeadId={lead.id} />
          <OwnerBadge
            ownerKind={lead.owner_kind}
            ownerName={lead.owner_name}
            editableLeadId={lead.id}
            currentStatus={lead.lead_status}
          />
          <NextTouchChip iso={lead.next_touch_at} />
          <BehaviorSignals lead={lead} />
          {lead.sequence_paused && (
            <span className="pill pill-amber">
              <PauseCircle size={12} /> Paused
            </span>
          )}
          {lead.do_not_call && (
            <span className="pill pill-red">
              <PhoneOff size={12} /> Do not call
            </span>
          )}
          {lead.opted_out && (
            <span className="pill pill-red">
              <UserX size={12} /> Opted out
            </span>
          )}
        </div>

        {lead.tags && lead.tags.length > 0 && <TagChips tags={lead.tags} />}
      </div>
    </Card>
  );
}
