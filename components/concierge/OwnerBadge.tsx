import { Bot, User, Circle } from "lucide-react";
import { InlineOwnerEditor } from "@/components/concierge/InlineEditors";
import type { LeadStatus, OwnerKind } from "@/lib/types";

/** The static owner chip (automation / agent / system) — display markup. */
function OwnerChip({ ownerKind, ownerName }: { ownerKind: OwnerKind; ownerName?: string | null }) {
  if (ownerKind === "automation") {
    return (
      <span className="badge owner-chip" style={{ background: "var(--accent-soft)", color: "var(--accent-strong)" }}>
        <Bot size={12} /> AI
      </span>
    );
  }
  if (ownerKind === "agent") {
    return (
      <span className="badge owner-chip">
        <User size={12} /> {ownerName || "Agent"}
      </span>
    );
  }
  return (
    <span className="badge owner-chip">
      <Circle size={12} /> System
    </span>
  );
}

/**
 * Tiny chip showing who owns the lead: automation (AI), an agent, or the system.
 *
 * Display-only by default. Pass `editableLeadId` + `currentStatus` to make the
 * chip a click-to-edit popover (InlineOwnerEditor) — existing callers that omit
 * them render exactly as before.
 */
export function OwnerBadge({
  ownerKind,
  ownerName,
  editableLeadId,
  currentStatus,
  owners,
}: {
  ownerKind: OwnerKind;
  ownerName?: string | null;
  editableLeadId?: string;
  /** required alongside editableLeadId so reassign preserves the lead's status */
  currentStatus?: LeadStatus;
  /** optional roster of assignable agent names */
  owners?: string[];
}) {
  const chip = <OwnerChip ownerKind={ownerKind} ownerName={ownerName} />;
  if (!editableLeadId || !currentStatus) return chip;
  return (
    <InlineOwnerEditor
      leadId={editableLeadId}
      currentStatus={currentStatus}
      ownerKind={ownerKind}
      ownerName={ownerName}
      owners={owners}
      trigger={
        <button
          type="button"
          className="focus-ring"
          aria-label="Reassign owner"
          style={{ all: "unset", cursor: "pointer", display: "inline-flex", borderRadius: 6 }}
        >
          {chip}
        </button>
      }
    />
  );
}
