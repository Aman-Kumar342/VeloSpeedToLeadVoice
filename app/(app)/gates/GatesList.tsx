"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  AlertTriangle,
  Lock,
  User,
} from "lucide-react";
import { Card, CardHead, Pill, EmptyState } from "@/components/ui/primitives";
import {
  useRowSelection,
  Checkbox,
  BulkActionBar,
} from "@/components/ui/SelectableTable";
import { useToast } from "@/components/ui/Toast";
import { completeManualTask, completeGatesBulk } from "@/app/actions";
import type { ManualTask, Lead, PillVariant } from "@/lib/types";

const PRIORITY_META: Record<ManualTask["priority"], { label: string; variant: PillVariant }> = {
  urgent: { label: "Urgent", variant: "red" },
  high: { label: "High", variant: "amber" },
  normal: { label: "Normal", variant: "blue" },
  low: { label: "Low", variant: "muted" },
};

const PRIORITY_ORDER: ManualTask["priority"][] = ["urgent", "high", "normal", "low"];

function prettyType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function relativeDue(iso: string | null | undefined): string {
  if (!iso) return "No due date";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "No due date";
  const diff = t - Date.now();
  const past = diff < 0;
  const mins = Math.round(Math.abs(diff) / 60000);
  const fmt = (n: number, unit: string) => `${n}${unit}`;
  let label: string;
  if (mins < 60) label = fmt(mins, "m");
  else if (mins < 60 * 24) label = fmt(Math.round(mins / 60), "h");
  else label = fmt(Math.round(mins / 1440), "d");
  return past ? `${label} overdue` : `due in ${label}`;
}

/**
 * Client gate list. Owns checkbox selection + a sticky BulkActionBar
 * (completeGatesBulk), per-row accordion expand for task detail/owner/blocked
 * action, overdue emphasis (tr-overdue left border + red dot + bold title), and
 * a compact complete-and-resume affordance per row.
 */
export function GatesList({
  tasks,
  leadsById,
}: {
  tasks: ManualTask[];
  leadsById: Record<string, Lead>;
}) {
  const toast = useToast();
  const [, startTransition] = useTransition();

  // Optimistically hide completed tasks.
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  // Capture shift on mousedown so range-select works on the checkboxes.
  const shiftRef = useRef(false);

  const visible = useMemo(() => tasks.filter((t) => !done.has(t.id)), [tasks, done]);
  const allIds = useMemo(() => visible.map((t) => t.id), [visible]);
  const selection = useRowSelection(allIds);

  const now = Date.now();

  const grouped = useMemo(() => {
    const g: Record<ManualTask["priority"], ManualTask[]> = { urgent: [], high: [], normal: [], low: [] };
    for (const t of visible) (g[t.priority] ?? g.normal).push(t);
    return g;
  }, [visible]);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function completeOne(task: ManualTask) {
    setDone((d) => new Set(d).add(task.id));
    startTransition(async () => {
      try {
        await completeManualTask(task.id);
        toast({ type: "success", message: "Gate cleared — automation resumed." });
      } catch {
        setDone((d) => {
          const next = new Set(d);
          next.delete(task.id);
          return next;
        });
        toast({ type: "error", message: "Could not complete this gate." });
      }
    });
  }

  function completeBulk() {
    const ids = selection.selectedIds;
    if (!ids.length) return;
    const n = ids.length;
    setDone((d) => {
      const next = new Set(d);
      ids.forEach((id) => next.add(id));
      return next;
    });
    selection.clear();
    startTransition(async () => {
      try {
        await completeGatesBulk(ids);
        toast({ type: "success", message: `${n} gate${n === 1 ? "" : "s"} cleared — automation resumed.` });
      } catch {
        setDone((d) => {
          const next = new Set(d);
          ids.forEach((id) => next.delete(id));
          return next;
        });
        toast({ type: "error", message: "Could not complete the selected gates." });
      }
    });
  }

  if (visible.length === 0) {
    return (
      <Card>
        <div className="card-body">
          <EmptyState
            icon={<CheckCircle2 size={20} />}
            clear
            title="No open gates"
            desc="Every blocking task is cleared — automation is flowing for all your leads."
          />
        </div>
      </Card>
    );
  }

  return (
    <>
      <BulkActionBar count={selection.count} onClear={selection.clear} noun={selection.count === 1 ? "gate selected" : "gates selected"}>
        <button type="button" className="btn btn-accent btn-sm focus-ring" onClick={completeBulk}>
          <CheckCircle2 size={14} /> Mark {selection.count} complete &amp; resume
        </button>
      </BulkActionBar>

      <div className="col gap-20">
        {PRIORITY_ORDER.map((priority) => {
          const rows = grouped[priority];
          if (!rows.length) return null;
          const pm = PRIORITY_META[priority];
          return (
            <Card key={priority}>
              <CardHead
                title={pm.label}
                sub={`${rows.length} open gate${rows.length === 1 ? "" : "s"}`}
                right={<Pill variant={pm.variant}>{rows.length}</Pill>}
              />
              <div className="card-pad col" style={{ gap: 0 }}>
                {rows.map((task) => {
                  const lead = task.lead_id ? leadsById[task.lead_id] : undefined;
                  const overdue = !!task.due_at && new Date(task.due_at).getTime() < now;
                  const isOpen = expanded.has(task.id);
                  const hasDetail = !!(task.detail || task.blocked_action || task.owner_name);
                  return (
                    <div
                      key={task.id}
                      className={`lrow${overdue ? " tr-overdue" : ""}`}
                      style={{
                        flexWrap: "wrap",
                        ...(overdue ? { paddingLeft: 12, borderRadius: "var(--radius-sm)" } : null),
                      }}
                    >
                      <Checkbox
                        checked={selection.isSelected(task.id)}
                        onChange={() => selection.toggle(task.id, shiftRef.current)}
                        onMouseDown={(e) => {
                          shiftRef.current = e.shiftKey;
                        }}
                        label="Select gate"
                      />

                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm focus-ring"
                        aria-label={isOpen ? "Collapse detail" : "Expand detail"}
                        aria-expanded={isOpen}
                        title={hasDetail ? "Task detail" : "No extra detail"}
                        onClick={() => toggleExpand(task.id)}
                        disabled={!hasDetail}
                        style={{ flexShrink: 0 }}
                      >
                        <ChevronRight
                          size={15}
                          style={{ transform: isOpen ? "rotate(90deg)" : "none", transition: "transform var(--duration-fast) var(--ease)" }}
                        />
                      </button>

                      <span style={{ minWidth: 0, flex: 1 }}>
                        <div className="lrow-title row gap-6" style={{ alignItems: "center" }}>
                          {overdue && <span className="dot dot-review" aria-hidden="true" style={{ background: "var(--red)" }} />}
                          <span style={overdue ? { fontWeight: 650 } : undefined}>{task.title}</span>
                        </div>
                        <div className="lrow-sub row gap-8" style={{ flexWrap: "wrap" }}>
                          {lead ? (
                            <Link href={`/leads/${task.lead_id}`} className="link">
                              {lead.name || "Lead"}
                            </Link>
                          ) : (
                            <span>Unlinked</span>
                          )}
                          <span>·</span>
                          <span>{prettyType(task.type)}</span>
                          <span>·</span>
                          <span className="due-cell" style={overdue ? undefined : { color: "var(--muted)" }}>
                            {overdue && <Clock size={11} style={{ marginRight: 3, verticalAlign: "-1px" }} />}
                            {relativeDue(task.due_at)}
                          </span>
                        </div>
                      </span>

                      <span className="lrow-actions">
                        <button
                          type="button"
                          className="btn btn-accent btn-sm focus-ring"
                          onClick={() => completeOne(task)}
                        >
                          <CheckCircle2 size={14} /> Complete &amp; resume
                        </button>
                      </span>

                      {isOpen && hasDetail && (
                        <div
                          className="col gap-8"
                          style={{
                            flexBasis: "100%",
                            marginTop: 4,
                            padding: "12px 14px",
                            background: "var(--surface-3)",
                            borderRadius: "var(--radius-sm)",
                            fontSize: 12.5,
                          }}
                        >
                          {task.detail && <div style={{ color: "var(--text)", lineHeight: 1.5 }}>{task.detail}</div>}
                          <div className="row gap-12" style={{ flexWrap: "wrap" }}>
                            {task.blocked_action && (
                              <span className="row gap-6" style={{ color: "var(--muted)", alignItems: "center" }}>
                                <Lock size={12} /> Blocks: <span className="cell-strong">{prettyType(task.blocked_action)}</span>
                              </span>
                            )}
                            {task.owner_name && (
                              <span className="row gap-6" style={{ color: "var(--muted)", alignItems: "center" }}>
                                <User size={12} /> Owner: <span className="cell-strong">{task.owner_name}</span>
                              </span>
                            )}
                            {priority === "urgent" && (
                              <span className="row gap-6" style={{ color: "var(--red)", alignItems: "center" }}>
                                <AlertTriangle size={12} /> Clear first
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
