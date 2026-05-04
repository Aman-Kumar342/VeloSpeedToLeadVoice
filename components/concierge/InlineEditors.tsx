"use client";

import { useState } from "react";
import { Clock, ChevronDown, User, Bot, Check } from "lucide-react";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { useToast } from "@/components/ui/Toast";
import {
  LEAD_STATUS_META,
  STATUS_ORDER,
  statusMeta,
} from "@/lib/concierge";
import { snoozeLead, moveLeadStatus, setLeadStatus } from "@/app/actions";
import type { LeadStatus, OwnerKind } from "@/lib/types";

/* ==========================================================================
   InlineEditors — Dropdown-based quick edits for queue rows + lead header.
   Each fires a server action, then confirms via toast. No drawer/navigation.

   These wrap the existing concierge server actions:
     - SnoozeMenu         → snoozeLead(leadId, untilISO)
     - InlineStatusEditor → moveLeadStatus(leadId, status)
     - InlineOwnerEditor  → setLeadStatus(formData)  (status + owner_name)
   ========================================================================== */

/** End-of-day = today 18:00 local; if already past, roll to next day's 18:00. */
function endOfDayISO(): string {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.toISOString();
}
function tomorrowMorningISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}
function hoursFromNowISO(h: number): string {
  return new Date(Date.now() + h * 3_600_000).toISOString();
}

const SNOOZE_OPTIONS: { label: string; iso: () => string }[] = [
  { label: "1 hour", iso: () => hoursFromNowISO(1) },
  { label: "2 hours", iso: () => hoursFromNowISO(2) },
  { label: "4 hours", iso: () => hoursFromNowISO(4) },
  { label: "End of day", iso: endOfDayISO },
  { label: "Tomorrow", iso: tomorrowMorningISO },
];

/* --------------------------------------------------------------------------
   SnoozeMenu — push next_touch_at forward by a preset.
   -------------------------------------------------------------------------- */
export function SnoozeMenu({
  leadId,
  trigger,
  align = "right",
}: {
  leadId: string;
  /** custom trigger; defaults to a small ghost "Snooze" button */
  trigger?: React.ReactNode;
  align?: "left" | "right";
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function snooze(label: string, iso: string) {
    if (busy) return;
    setBusy(true);
    try {
      await snoozeLead(leadId, iso);
      toast({ type: "success", message: `Snoozed until ${label.toLowerCase()}.` });
    } catch {
      toast({ type: "error", message: "Could not snooze this lead." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dropdown
      align={align}
      trigger={
        trigger ?? (
          <button type="button" className="btn btn-ghost btn-sm focus-ring" disabled={busy}>
            <Clock size={13} /> Snooze
          </button>
        )
      }
    >
      <div className="menu-label eyebrow">Snooze next touch</div>
      {SNOOZE_OPTIONS.map((o) => (
        <MenuItem
          key={o.label}
          icon={<Clock size={13} />}
          label={o.label}
          onClick={() => snooze(o.label, o.iso())}
        />
      ))}
    </Dropdown>
  );
}

/* --------------------------------------------------------------------------
   InlineStatusEditor — change lead_status across the lifecycle.
   -------------------------------------------------------------------------- */
export function InlineStatusEditor({
  leadId,
  current,
  trigger,
  align = "left",
}: {
  leadId: string;
  current: LeadStatus;
  /** custom trigger (e.g. a StatusBadge); defaults to a labelled chevron button */
  trigger?: React.ReactNode;
  align?: "left" | "right";
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function change(next: LeadStatus) {
    if (busy || next === current) return;
    setBusy(true);
    try {
      await moveLeadStatus(leadId, next);
      toast({ type: "success", message: `Moved to ${LEAD_STATUS_META[next].label}.` });
    } catch {
      toast({ type: "error", message: "Could not change status." });
    } finally {
      setBusy(false);
    }
  }

  const meta = statusMeta(current);

  return (
    <Dropdown
      align={align}
      trigger={
        trigger ?? (
          <button type="button" className="btn btn-ghost btn-sm focus-ring" disabled={busy}>
            {meta.label}
            <ChevronDown size={13} />
          </button>
        )
      }
    >
      <div className="menu-label eyebrow">Change status</div>
      {STATUS_ORDER.map((s) => {
        const m = LEAD_STATUS_META[s];
        return (
          <MenuItem
            key={s}
            icon={s === current ? <Check size={13} /> : <span style={{ width: 13, display: "inline-block" }} />}
            label={m.label}
            onClick={() => change(s)}
            disabled={s === current}
          />
        );
      })}
    </Dropdown>
  );
}

/* --------------------------------------------------------------------------
   InlineOwnerEditor — reassign ownership. Owner is carried on setLeadStatus
   alongside the lead's CURRENT status (so changing owner never moves status).
   "Automation (AI)" clears the human owner name.
   -------------------------------------------------------------------------- */
const OWNER_PRESETS: { key: string; label: string; kind: OwnerKind; ownerName: string | null }[] = [
  { key: "automation", label: "Automation (AI)", kind: "automation", ownerName: null },
  { key: "me", label: "Assign to me", kind: "agent", ownerName: "Me" },
];

export function InlineOwnerEditor({
  leadId,
  currentStatus,
  ownerKind,
  ownerName,
  owners,
  trigger,
  align = "left",
}: {
  leadId: string;
  /** lead's current status — preserved when only the owner changes */
  currentStatus: LeadStatus;
  ownerKind: OwnerKind;
  ownerName?: string | null;
  /** optional roster of assignable agents (names); merged with built-in presets */
  owners?: string[];
  trigger?: React.ReactNode;
  align?: "left" | "right";
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function assign(label: string, status: LeadStatus, name: string | null) {
    if (busy) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("lead_id", leadId);
      fd.set("status", status);
      if (name) fd.set("owner_name", name);
      await setLeadStatus(fd);
      toast({ type: "success", message: `Reassigned to ${label}.` });
    } catch {
      toast({ type: "error", message: "Could not reassign this lead." });
    } finally {
      setBusy(false);
    }
  }

  // For roster agents we keep the lead's current status; for the AI preset we
  // do the same (owner_kind is derived from status server-side, so an
  // automation status stays automation, an agent status stays agent — the
  // owner_name is what visibly changes).
  const roster = (owners ?? []).filter((n) => n && n !== ownerName);

  return (
    <Dropdown
      align={align}
      trigger={
        trigger ?? (
          <button type="button" className="btn btn-ghost btn-sm focus-ring" disabled={busy}>
            {ownerKind === "automation" ? <Bot size={13} /> : <User size={13} />}
            {ownerKind === "automation" ? "AI" : ownerName || "Agent"}
            <ChevronDown size={13} />
          </button>
        )
      }
    >
      <div className="menu-label eyebrow">Reassign owner</div>
      {OWNER_PRESETS.map((p) => (
        <MenuItem
          key={p.key}
          icon={p.kind === "automation" ? <Bot size={13} /> : <User size={13} />}
          label={p.label}
          onClick={() => assign(p.label, currentStatus, p.ownerName)}
        />
      ))}
      {roster.length > 0 && <div className="menu-divider" />}
      {roster.map((name) => (
        <MenuItem
          key={name}
          icon={<User size={13} />}
          label={name}
          onClick={() => assign(name, currentStatus, name)}
        />
      ))}
    </Dropdown>
  );
}
