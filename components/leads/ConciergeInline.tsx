"use client";

import { useState } from "react";
import { Compass, Clock3, ChevronDown, Check, UserCog } from "lucide-react";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { useToast } from "@/components/ui/Toast";
import { LoadingButton } from "@/components/ui/feedback";
import { setJourney, claimLead } from "@/app/actions";
import { TIMEFRAMES } from "@/lib/journeys";
import type { Journey } from "@/lib/types";

const JOURNEYS: { key: Journey | ""; label: string }[] = [
  { key: "", label: "Unknown" },
  { key: "buyer", label: "Buyer" },
  { key: "seller", label: "Seller" },
  { key: "info", label: "Info request" },
  { key: "showing", label: "Showing" },
  { key: "general", label: "General" },
  { key: "human", label: "Human handoff" },
];

function journeyLabel(j: Journey | null): string {
  return JOURNEYS.find((x) => x.key === (j ?? ""))?.label ?? "Unknown";
}
function timeframeLabel(tf: string | null): string {
  return TIMEFRAMES.find((t) => t.key === tf)?.label ?? "No timeframe";
}

/**
 * Inline Dropdown editors for a lead's journey + timeframe (replaces the old
 * Concierge form). Both call setJourney(); since that action writes both fields,
 * each editor carries the sibling's current value so a single edit never clears
 * the other. Optimistic-ish: confirm with a toast, let revalidation refresh.
 */
export function JourneyTimeframeEditors({
  leadId,
  journey,
  timeframe,
}: {
  leadId: string;
  journey: Journey | null;
  timeframe: string | null;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function save(nextJourney: Journey | "", nextTimeframe: string, label: string) {
    if (busy) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("lead_id", leadId);
      if (nextJourney) fd.set("journey", nextJourney);
      if (nextTimeframe) fd.set("timeframe", nextTimeframe);
      await setJourney(fd);
      toast({ type: "success", message: `Updated ${label}.` });
    } catch {
      toast({ type: "error", message: `Couldn't update ${label}.` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row gap-8" style={{ flexWrap: "wrap" }}>
      <Dropdown
        trigger={
          <button type="button" className="btn btn-ghost btn-sm focus-ring" disabled={busy}>
            <Compass size={13} /> {journeyLabel(journey)}
            <ChevronDown size={13} />
          </button>
        }
      >
        <div className="menu-label eyebrow">Journey</div>
        {JOURNEYS.map((j) => (
          <MenuItem
            key={j.key || "unknown"}
            icon={(j.key || null) === journey ? <Check size={13} /> : <span style={{ width: 13, display: "inline-block" }} />}
            label={j.label}
            onClick={() => save(j.key, timeframe ?? "", "journey")}
            disabled={(j.key || null) === journey}
          />
        ))}
      </Dropdown>

      <Dropdown
        trigger={
          <button type="button" className="btn btn-ghost btn-sm focus-ring" disabled={busy}>
            <Clock3 size={13} /> {timeframeLabel(timeframe)}
            <ChevronDown size={13} />
          </button>
        }
      >
        <div className="menu-label eyebrow">Timeframe</div>
        {TIMEFRAMES.map((t) => (
          <MenuItem
            key={t.key}
            icon={t.key === timeframe ? <Check size={13} /> : <span style={{ width: 13, display: "inline-block" }} />}
            label={t.label}
            onClick={() => save(journey ?? "", t.key, "timeframe")}
            disabled={t.key === timeframe}
          />
        ))}
      </Dropdown>
    </div>
  );
}

/**
 * "Take over" — pull an automation-led lead off automation and own it (claimLead).
 * Client wrapper so we can confirm with a toast instead of a bare form submit.
 */
export function TakeOverButton({ leadId }: { leadId: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function takeOver() {
    if (busy) return;
    setBusy(true);
    try {
      await claimLead(leadId);
      toast({ type: "success", message: "You now own this lead — moved to Active." });
    } catch {
      toast({ type: "error", message: "Couldn't take over this lead." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <LoadingButton variant="accent" className="btn-sm" loading={busy} onClick={takeOver}>
      <UserCog size={14} /> Take over (move to Active)
    </LoadingButton>
  );
}
