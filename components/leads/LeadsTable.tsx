"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Phone, Clock, ArrowRight, Rows3, Rows2, PartyPopper } from "lucide-react";
import type { Lead } from "@/lib/types";
import { scoreLead } from "@/lib/intent";
import { getSequence } from "@/lib/sequences";
import { channelMeta } from "@/lib/channels";
import { Card, CardHead, EmptyState } from "@/components/ui/primitives";
import { IntentBadge } from "@/components/ui/IntentBadge";
import { BehaviorSignals } from "@/components/leads/BehaviorSignals";
import { StatusBadge } from "@/components/concierge/StatusBadge";
import { OwnerBadge } from "@/components/concierge/OwnerBadge";
import { SnoozeMenu } from "@/components/concierge/InlineEditors";
import {
  useRowSelection,
  useTableKeyboard,
  HeaderCheck,
  CheckCell,
  BulkActionBar,
} from "@/components/ui/SelectableTable";
import { useToast } from "@/components/ui/Toast";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { LEAD_STATUS_META, STATUS_ORDER } from "@/lib/concierge";
import {
  callLeadNow,
  bulkCallNow,
  bulkSnooze,
  bulkPause,
  bulkSetStatus,
} from "@/app/actions";

/* ==========================================================================
   LeadsTable — the shared queue surface for both Leads and the Operating
   Console. Built on the queue interaction kit: row selection + keyboard
   nav (j/k/Enter/x), hover-reveal QuickActions (Call / Snooze / Open),
   inline status/owner editors, overdue row emphasis, a density toggle, and
   GroupBy / SortBy controls in the CardHead. Selection surfaces a sticky
   BulkActionBar (Call queue / Snooze / Pause / Change status) wired to the
   bulk* server actions with toast confirmation.
   ========================================================================== */

function relativeTime(iso: string | null | undefined): { label: string; past: boolean } {
  if (!iso) return { label: "—", past: false };
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return { label: "—", past: false };
  const diff = t - Date.now();
  const past = diff < 0;
  const mins = Math.round(Math.abs(diff) / 60000);
  const fmt = (n: number, unit: string) => (past ? `${n}${unit} ago` : `in ${n}${unit}`);
  if (mins < 1) return { label: "now", past };
  if (mins < 60) return { label: fmt(mins, "m"), past };
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return { label: fmt(hrs, "h"), past };
  const days = Math.round(hrs / 24);
  return { label: fmt(days, "d"), past };
}

function isOverdue(lead: Lead, now: number): boolean {
  return !!lead.next_touch_at && new Date(lead.next_touch_at).getTime() <= now;
}

/* ---- Leads-page seg-tabs (status lanes) + chips (cross-cutting facets) ---- */
type FilterKey = "all" | "booked" | "called" | "follow_up" | "not_called";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "booked", label: "Booked" },
  { key: "called", label: "Called" },
  { key: "follow_up", label: "Follow-up" },
  { key: "not_called", label: "Not called" },
];

function matchesFilter(lead: Lead, filter: FilterKey): boolean {
  switch (filter) {
    case "all":
      return true;
    case "booked":
      return lead.booked;
    case "called":
      return ["called", "calling", "simulated", "booked"].includes(lead.status) || lead.booked;
    case "follow_up":
      return lead.status === "follow_up";
    case "not_called":
      return !lead.booked && !["called", "calling", "simulated", "booked", "follow_up"].includes(lead.status);
    default:
      return true;
  }
}

type ChipKey = "hot" | "warm" | "cold" | "due" | "paused" | "opted_out";

const CHIPS: { key: ChipKey; label: string }[] = [
  { key: "hot", label: "Hot" },
  { key: "warm", label: "Warm" },
  { key: "cold", label: "Cold" },
  { key: "due", label: "Due now" },
  { key: "paused", label: "Paused" },
  { key: "opted_out", label: "Opted out" },
];

function matchesChip(lead: Lead, chip: ChipKey, now: number): boolean {
  switch (chip) {
    case "hot":
    case "warm":
    case "cold":
      return lead.intent_tier === chip;
    case "due":
      return isOverdue(lead, now);
    case "paused":
      return lead.sequence_paused;
    case "opted_out":
      return lead.opted_out;
    default:
      return true;
  }
}

/** The next pending step for a lead, used to show the upcoming channel. */
function nextStep(lead: Lead) {
  const steps = getSequence(lead.sequence_key);
  return steps[lead.sequence_step] ?? null;
}

/* ---- Group / sort controls (shared) ---- */
type GroupBy = "none" | "status" | "intent" | "owner" | "due";
type SortBy = "due" | "intent" | "recent";

const GROUP_OPTIONS: { key: GroupBy; label: string }[] = [
  { key: "none", label: "No grouping" },
  { key: "status", label: "Status" },
  { key: "intent", label: "Intent" },
  { key: "owner", label: "Owner" },
  { key: "due", label: "Due" },
];
const SORT_OPTIONS: { key: SortBy; label: string }[] = [
  { key: "due", label: "Due ↑" },
  { key: "intent", label: "Intent ↓" },
  { key: "recent", label: "Recent" },
];

const DUE_BUCKETS = ["Overdue", "Due today", "Due tomorrow", "Future", "No touch"] as const;
function dueBucket(lead: Lead, now: number): (typeof DUE_BUCKETS)[number] {
  if (!lead.next_touch_at) return "No touch";
  const t = new Date(lead.next_touch_at).getTime();
  if (Number.isNaN(t)) return "No touch";
  if (t <= now) return "Overdue";
  const startOfTomorrow = new Date();
  startOfTomorrow.setHours(0, 0, 0, 0);
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
  const startOfDayAfter = new Date(startOfTomorrow);
  startOfDayAfter.setDate(startOfDayAfter.getDate() + 1);
  if (t < startOfTomorrow.getTime()) return "Due today";
  if (t < startOfDayAfter.getTime()) return "Due tomorrow";
  return "Future";
}

function groupKeyFor(lead: Lead, group: GroupBy, now: number): string {
  switch (group) {
    case "status":
      return LEAD_STATUS_META[lead.lead_status]?.label ?? lead.lead_status;
    case "intent":
      return lead.intent_tier ? lead.intent_tier[0].toUpperCase() + lead.intent_tier.slice(1) : "Unknown";
    case "owner":
      return lead.owner_kind === "automation" ? "Automation (AI)" : lead.owner_name || "Agent";
    case "due":
      return dueBucket(lead, now);
    default:
      return "";
  }
}

function sortRows(rows: Lead[], sort: SortBy): Lead[] {
  const copy = [...rows];
  if (sort === "due") {
    copy.sort((a, b) => {
      const ta = a.next_touch_at ? new Date(a.next_touch_at).getTime() : Number.POSITIVE_INFINITY;
      const tb = b.next_touch_at ? new Date(b.next_touch_at).getTime() : Number.POSITIVE_INFINITY;
      return ta - tb;
    });
  } else if (sort === "intent") {
    copy.sort((a, b) => (b.intent_score ?? 0) - (a.intent_score ?? 0));
  } else {
    copy.sort((a, b) => {
      const ta = new Date(a.last_activity_at ?? a.created_at).getTime();
      const tb = new Date(b.last_activity_at ?? b.created_at).getTime();
      return tb - ta;
    });
  }
  return copy;
}

const ORDER_FOR: Partial<Record<GroupBy, string[]>> = {
  status: STATUS_ORDER.map((s) => LEAD_STATUS_META[s].label),
  due: [...DUE_BUCKETS],
  intent: ["Hot", "Warm", "Cold", "Unknown"],
};

const COL_COUNT = 8; // checkbox + 6 data cols + actions

export function LeadsTable({
  leads,
  showFilter = true,
  title = "Lead queue",
  /** celebratory copy shown when a non-empty source filters down to zero */
  clearedTitle,
  clearedDesc,
  /** when the whole queue is empty (no leads at all) */
  emptyLabel,
  /** treat an empty source as a celebratory "cleared" state (console smart filters) */
  emptyIsCleared = false,
}: {
  leads: Lead[];
  showFilter?: boolean;
  title?: string;
  clearedTitle?: string;
  clearedDesc?: string;
  emptyLabel?: string;
  emptyIsCleared?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [chips, setChips] = useState<Set<ChipKey>>(new Set());
  const [groupBy, setGroupBy] = useState<GroupBy>("none");
  const [sortBy, setSortBy] = useState<SortBy>("due");
  const [compact, setCompact] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = Date.now();

  // Density / group / sort preferences persist locally (shared with SavedViews).
  useEffect(() => {
    try {
      setCompact(localStorage.getItem("queue-density") === "compact");
      const g = localStorage.getItem("queue-groupby") as GroupBy | null;
      if (g && GROUP_OPTIONS.some((o) => o.key === g)) setGroupBy(g);
      const s = localStorage.getItem("queue-sortby") as SortBy | null;
      if (s && SORT_OPTIONS.some((o) => o.key === s)) setSortBy(s);
    } catch {
      /* ignore */
    }
  }, []);
  const persist = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  };
  const setDensity = (next: boolean) => {
    setCompact(next);
    persist("queue-density", next ? "compact" : "cozy");
  };
  const changeGroup = (g: GroupBy) => {
    setGroupBy(g);
    persist("queue-groupby", g);
  };
  const changeSort = (s: SortBy) => {
    setSortBy(s);
    persist("queue-sortby", s);
  };

  const toggleChip = (key: ChipKey) =>
    setChips((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const filtered = useMemo(() => {
    let rows = showFilter ? leads.filter((l) => matchesFilter(l, filter)) : leads;
    if (chips.size > 0) rows = rows.filter((l) => [...chips].every((c) => matchesChip(l, c, now)));
    return sortRows(rows, sortBy);
  }, [leads, filter, chips, showFilter, now, sortBy]);

  // Grouped render order; ungrouped = single bucket. Row order within drives ids.
  const groups = useMemo(() => {
    if (groupBy === "none") return [{ key: "", rows: filtered }];
    const map = new Map<string, Lead[]>();
    for (const l of filtered) {
      const k = groupKeyFor(l, groupBy, now);
      const arr = map.get(k);
      if (arr) arr.push(l);
      else map.set(k, [l]);
    }
    const ordering = ORDER_FOR[groupBy];
    const entries = [...map.entries()];
    entries.sort((a, b) => {
      if (ordering) {
        const ia = ordering.indexOf(a[0]);
        const ib = ordering.indexOf(b[0]);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
      }
      return a[0].localeCompare(b[0]);
    });
    return entries.map(([key, rows]) => ({ key, rows }));
  }, [filtered, groupBy, now]);

  const orderedIds = useMemo(() => groups.flatMap((g) => g.rows.map((r) => r.id)), [groups]);
  const selection = useRowSelection(orderedIds);
  const { focusedId } = useTableKeyboard(orderedIds, selection, {
    onOpen: (id) => router.push(`/leads/${id}`),
  });

  /* ---- bulk actions ---- */
  async function runBulk(label: string, fn: () => Promise<void>) {
    if (busy || selection.count === 0) return;
    const n = selection.count;
    setBusy(true);
    try {
      await fn();
      toast({ type: "success", message: `${label} ${n} lead${n === 1 ? "" : "s"}.` });
      selection.clear();
    } catch {
      toast({ type: "error", message: `Could not ${label.toLowerCase()} those leads.` });
    } finally {
      setBusy(false);
    }
  }
  const ids = () => selection.selectedIds;
  const eod = () => {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.toISOString();
  };

  /* ---- one-row quick call (hover action) ---- */
  const [callingId, setCallingId] = useState<string | null>(null);
  async function quickCall(lead: Lead) {
    if (callingId) return;
    setCallingId(lead.id);
    try {
      await callLeadNow(lead.id);
      toast({ type: "success", message: `Calling ${lead.name || "lead"} now.` });
    } catch {
      toast({ type: "error", message: "Could not place that call." });
    } finally {
      setCallingId(null);
    }
  }

  const hasLeads = leads.length > 0;
  const cleared = filtered.length === 0 && (hasLeads || emptyIsCleared);

  const controls = (
    <div className="row gap-8" style={{ flexWrap: "wrap" }}>
      <Dropdown
        align="right"
        trigger={
          <button type="button" className="btn btn-ghost btn-sm focus-ring">
            Group: {GROUP_OPTIONS.find((g) => g.key === groupBy)!.label}
          </button>
        }
      >
        <div className="menu-label eyebrow">Group by</div>
        {GROUP_OPTIONS.map((g) => (
          <MenuItem key={g.key} label={g.label} onClick={() => changeGroup(g.key)} disabled={g.key === groupBy} />
        ))}
      </Dropdown>
      <Dropdown
        align="right"
        trigger={
          <button type="button" className="btn btn-ghost btn-sm focus-ring">
            Sort: {SORT_OPTIONS.find((s) => s.key === sortBy)!.label}
          </button>
        }
      >
        <div className="menu-label eyebrow">Sort by</div>
        {SORT_OPTIONS.map((s) => (
          <MenuItem key={s.key} label={s.label} onClick={() => changeSort(s.key)} disabled={s.key === sortBy} />
        ))}
      </Dropdown>
      <button
        type="button"
        className="btn btn-ghost btn-icon focus-ring"
        aria-label={compact ? "Cozy density" : "Compact density"}
        title={compact ? "Cozy density" : "Compact density"}
        onClick={() => setDensity(!compact)}
      >
        {compact ? <Rows3 size={15} /> : <Rows2 size={15} />}
      </button>
    </div>
  );

  return (
    <Card>
      <CardHead
        title={title}
        sub={`${filtered.length} of ${leads.length}`}
        right={
          showFilter ? (
            <div className="row gap-8" style={{ flexWrap: "wrap" }}>
              <div className="seg-tabs">
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={`seg-tab focus-ring${filter === f.key ? " active" : ""}`}
                    onClick={() => setFilter(f.key)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {controls}
            </div>
          ) : (
            controls
          )
        }
      />

      {showFilter && (
        <div className="card-pad row gap-6" style={{ flexWrap: "wrap", paddingTop: 0 }}>
          {CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`chip focus-ring${chips.has(c.key) ? " active" : ""}`}
              onClick={() => toggleChip(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      <BulkActionBar count={selection.count} onClear={selection.clear} noun="leads selected">
        <button type="button" className="btn btn-accent btn-sm focus-ring" disabled={busy} onClick={() => runBulk("Queued a call for", () => bulkCallNow(ids()))}>
          <Phone size={13} /> Call queue
        </button>
        <Dropdown
          align="right"
          trigger={
            <button type="button" className="btn btn-subtle btn-sm focus-ring" disabled={busy}>
              <Clock size={13} /> Snooze
            </button>
          }
        >
          <div className="menu-label eyebrow">Snooze next touch</div>
          <MenuItem icon={<Clock size={13} />} label="1 hour" onClick={() => runBulk("Snoozed", () => bulkSnooze(ids(), new Date(Date.now() + 3_600_000).toISOString()))} />
          <MenuItem icon={<Clock size={13} />} label="4 hours" onClick={() => runBulk("Snoozed", () => bulkSnooze(ids(), new Date(Date.now() + 4 * 3_600_000).toISOString()))} />
          <MenuItem icon={<Clock size={13} />} label="End of day" onClick={() => runBulk("Snoozed", () => bulkSnooze(ids(), eod()))} />
        </Dropdown>
        <Dropdown
          align="right"
          trigger={
            <button type="button" className="btn btn-subtle btn-sm focus-ring" disabled={busy}>
              Change status
            </button>
          }
        >
          <div className="menu-label eyebrow">Set status</div>
          {STATUS_ORDER.map((s) => (
            <MenuItem
              key={s}
              label={LEAD_STATUS_META[s].label}
              onClick={() => runBulk(`Set ${LEAD_STATUS_META[s].label} on`, () => bulkSetStatus(ids(), s))}
            />
          ))}
        </Dropdown>
        <button type="button" className="btn btn-ghost btn-sm focus-ring" disabled={busy} onClick={() => runBulk("Paused", () => bulkPause(ids()))}>
          Pause
        </button>
      </BulkActionBar>

      {filtered.length === 0 ? (
        <div className="card-body">
          {cleared ? (
            <EmptyState
              clear
              icon={<PartyPopper size={20} />}
              title={clearedTitle ?? "All clear"}
              desc={clearedDesc ?? "You worked through every lead in this view. Pick another filter to keep going."}
            />
          ) : (
            <EmptyState
              icon={<Inbox size={16} />}
              label={emptyLabel ?? "No leads yet. Hit ‘Send test lead’ or share your public form."}
            />
          )}
        </div>
      ) : (
        <div className="tbl-wrap">
          <table className={`tbl${compact ? " tbl-compact" : ""}`}>
            <thead>
              <tr>
                <HeaderCheck selection={selection} />
                <th>Name</th>
                <th>Intent</th>
                <th>Behavior</th>
                <th>Owner</th>
                <th>Status</th>
                <th>Next touch</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <RowGroup
                  key={g.key || "__all"}
                  groupKey={g.key}
                  rows={g.rows}
                  now={now}
                  colCount={COL_COUNT}
                  selection={selection}
                  focusedId={focusedId}
                  callingId={callingId}
                  onOpen={(id) => router.push(`/leads/${id}`)}
                  onCall={quickCall}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function RowGroup({
  groupKey,
  rows,
  now,
  colCount,
  selection,
  focusedId,
  callingId,
  onOpen,
  onCall,
}: {
  groupKey: string;
  rows: Lead[];
  now: number;
  colCount: number;
  selection: ReturnType<typeof useRowSelection>;
  focusedId: string | null;
  callingId: string | null;
  onOpen: (id: string) => void;
  onCall: (lead: Lead) => void;
}) {
  return (
    <>
      {groupKey && (
        <tr className="tbl-group-row" aria-hidden>
          <td colSpan={colCount} style={{ padding: "10px 14px 4px" }}>
            <span className="eyebrow">{groupKey}</span>
            <span className="cell-sub" style={{ marginLeft: 8 }}>
              {rows.length}
            </span>
          </td>
        </tr>
      )}
      {rows.map((l) => {
        const s = scoreLead(l);
        const next = relativeTime(l.next_touch_at);
        const overdue = isOverdue(l, now);
        const step = nextStep(l);
        const cm = step ? channelMeta(step.channel) : null;
        const Icon = cm?.icon ?? null;
        const isSel = selection.isSelected(l.id);
        const cls = [
          "tr-link",
          overdue ? "tr-overdue" : "",
          isSel ? "tr-selected" : "",
          focusedId === l.id ? "is-focused" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <tr
            key={l.id}
            className={cls}
            onClick={() => onOpen(l.id)}
            style={focusedId === l.id && !isSel ? { boxShadow: "inset 3px 0 0 var(--accent-soft)" } : undefined}
          >
            <CheckCell id={l.id} selection={selection} />
            <td className="cell-strong">
              {l.name || l.first_name || l.email || "Lead"}
              {l.property_interest && <div className="cell-sub cell-sub-meta">{l.property_interest}</div>}
            </td>
            <td>
              <IntentBadge score={l.intent_score ?? s.score} tier={l.intent_tier ?? s.tier} reasons={s.reasons} />
            </td>
            <td className="cell-sub-meta">
              <BehaviorSignals lead={l} />
            </td>
            <td onClick={(e) => e.stopPropagation()}>
              <OwnerBadge
                ownerKind={l.owner_kind}
                ownerName={l.owner_name}
                editableLeadId={l.id}
                currentStatus={l.lead_status}
              />
            </td>
            <td onClick={(e) => e.stopPropagation()}>
              <StatusBadge status={l.lead_status} editableLeadId={l.id} />
            </td>
            <td className="due-cell">
              <span className="mono tnum" style={overdue ? { color: "var(--red)", fontWeight: 600 } : undefined}>
                {next.past && next.label !== "—" ? "⏰ " : ""}
                {next.label}
              </span>
              {step && Icon && (
                <span className="row gap-6 cell-sub-meta" style={{ marginTop: 2 }} title={`${cm!.label} — ${step.label}`}>
                  <Icon size={12} style={{ color: cm!.colorVar }} />
                  <span className="cell-sub">{step.label}</span>
                </span>
              )}
            </td>
            <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
              <div className="row gap-6 row-actions" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="btn btn-accent btn-sm focus-ring"
                  disabled={callingId === l.id || l.do_not_call}
                  title={l.do_not_call ? "Do not call is set" : "Call now"}
                  onClick={() => onCall(l)}
                >
                  <Phone size={13} /> Call
                </button>
                <SnoozeMenu
                  leadId={l.id}
                  align="right"
                  trigger={
                    <button type="button" className="btn btn-ghost btn-icon focus-ring" aria-label="Snooze" title="Snooze">
                      <Clock size={13} />
                    </button>
                  }
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-icon focus-ring"
                  aria-label="Open lead"
                  title="Open"
                  onClick={() => onOpen(l.id)}
                >
                  <ArrowRight size={13} />
                </button>
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}
