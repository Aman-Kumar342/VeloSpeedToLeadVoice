import { statusMeta } from "@/lib/concierge";
import { Pill } from "@/components/ui/primitives";
import { InlineStatusEditor } from "@/components/concierge/InlineEditors";
import type { LeadStatus } from "@/lib/types";

/**
 * The lead's concierge status as a colored pill (statusMeta variant + label).
 *
 * Display-only by default. Pass `editableLeadId` to make the pill a
 * click-to-edit popover (InlineStatusEditor) — existing callers that omit it
 * render exactly as before.
 */
export function StatusBadge({
  status,
  editableLeadId,
}: {
  status: LeadStatus;
  editableLeadId?: string;
}) {
  const meta = statusMeta(status);
  const pill = <Pill variant={meta.variant}>{meta.label}</Pill>;
  if (!editableLeadId) return pill;
  return (
    <InlineStatusEditor
      leadId={editableLeadId}
      current={status}
      trigger={
        <button
          type="button"
          className="focus-ring"
          aria-label="Change status"
          style={{ all: "unset", cursor: "pointer", display: "inline-flex", borderRadius: 99 }}
        >
          {pill}
        </button>
      }
    />
  );
}
