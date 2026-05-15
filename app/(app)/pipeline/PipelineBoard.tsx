"use client";

import {
  useMemo,
  useState,
  useTransition,
  type DragEvent,
} from "react";
import Link from "next/link";
import { Inbox, MoreHorizontal, ArrowRightLeft, PauseCircle, Archive } from "lucide-react";
import { PIPELINE_STATUSES, statusMeta, LEAD_STATUS_META, STATUS_ORDER } from "@/lib/concierge";
import { tierFromScore } from "@/lib/intent";
import { EmptyState } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/concierge/StatusBadge";
import { OwnerBadge } from "@/components/concierge/OwnerBadge";
import { IntentBadge } from "@/components/ui/IntentBadge";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { useToast } from "@/components/ui/Toast";
import { moveLeadStatus } from "@/app/actions";
import type { Lead, LeadStatus } from "@/lib/types";

/**
 * Client board for the status pipeline. Owns HTML5 drag-to-change-status
 * (optimistic move + revert on error), per-column WIP counts, the
 * automation/agent zone divider, and a per-card kebab Dropdown.
 *
 * Cards link to the lead profile; dragging a card onto a column calls
 * moveLeadStatus(leadId, status) and optimistically re-buckets the board.
 */
export function PipelineBoard({
  leads,
  counts,
}: {
  leads: Lead[];
  counts: Record<string, number>;
}) {
  const toast = useToast();
  const [, startTransition] = useTransition();

  // Optimistic status overrides keyed by lead id; layered over server data.
  const [overrides, setOverrides] = useState<Record<string, LeadStatus>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<LeadStatus | null>(null);

  const statusOf = (lead: Lead): LeadStatus => overrides[lead.id] ?? lead.lead_status;

  const byStatus = useMemo(() => {
    const map = new Map<LeadStatus, Lead[]>();
    for (const s of PIPELINE_STATUSES) map.set(s, []);
    for (const lead of leads) {
      const s = statusOf(lead);
      map.get(s)?.push(lead);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leads, overrides]);

  // WIP count per column: prefer optimistic bucket size once a move has happened.
  const wipCount = (status: LeadStatus): number => {
    if (Object.keys(overrides).length > 0) return byStatus.get(status)?.length ?? 0;
    return counts[status] ?? byStatus.get(status)?.length ?? 0;
  };

  function move(leadId: string, target: LeadStatus, fromLabel: string) {
    const lead = leads.find((l) => l.id === leadId);
    const current = lead ? statusOf(lead) : undefined;
    if (current === target) return;
    setOverrides((o) => ({ ...o, [leadId]: target }));
    startTransition(async () => {
      try {
        await moveLeadStatus(leadId, target);
        toast({ type: "success", message: `Moved to ${LEAD_STATUS_META[target].label}.` });
      } catch {
        // revert the optimistic move
        setOverrides((o) => {
          const next = { ...o };
          delete next[leadId];
          return next;
        });
        toast({ type: "error", message: `Could not move from ${fromLabel}.` });
      }
    });
  }

  function onDrop(e: DragEvent<HTMLDivElement>, target: LeadStatus) {
    e.preventDefault();
    setOverCol(null);
    const leadId = e.dataTransfer.getData("text/plain") || dragId;
    setDragId(null);
    if (!leadId) return;
    const lead = leads.find((l) => l.id === leadId);
    const fromLabel = lead ? statusMeta(statusOf(lead)).label : "status";
    move(leadId, target, fromLabel);
  }

  // index of the first agent-led column, for the zone divider
  const firstAgentIdx = PIPELINE_STATUSES.findIndex((s) => !LEAD_STATUS_META[s].automationLed);

  return (
    <div
      className="row gap-12 stack"
      style={{ overflowX: "auto", alignItems: "stretch", paddingBottom: 8 }}
    >
      {PIPELINE_STATUSES.map((status, idx) => {
        const meta = statusMeta(status);
        const items = byStatus.get(status) ?? [];
        const isAgentStart = idx === firstAgentIdx && firstAgentIdx > 0;
        return (
          <div key={status} className="row gap-12" style={{ alignItems: "stretch" }}>
            {isAgentStart && (
              <div
                className="col gap-6"
                aria-hidden="true"
                style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 4 }}
              >
                <span className="eyebrow" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", color: "var(--faint)" }}>
                  Agent-led
                </span>
                <span className="divider" style={{ width: 1, flex: 1, height: "auto" }} />
              </div>
            )}
            <div
              className={`card card-pad col gap-12 pipeline-col${overCol === status ? " drag" : ""}`}
              style={{
                minWidth: 260,
                flex: "1 0 260px",
                ...(overCol === status
                  ? { borderColor: "var(--accent-line)", background: "var(--accent-soft)" }
                  : null),
                transition: "background 0.12s, border-color 0.12s",
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (overCol !== status) setOverCol(status);
              }}
              onDragLeave={(e) => {
                // only clear when leaving the column wrapper, not entering a child
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol((c) => (c === status ? null : c));
              }}
              onDrop={(e) => onDrop(e, status)}
            >
              <div className="col gap-6">
                <div className="row-between">
                  <StatusBadge status={status} />
                  <span className="mono tnum cell-strong" title="Work in progress">
                    {wipCount(status)}
                  </span>
                </div>
                <div className="row gap-6">
                  <span className={`pill pill-${meta.automationLed ? "accent" : "pos"}`}>
                    {meta.automationLed ? "Automation-led" : "Agent-led"}
                  </span>
                </div>
                <div className="cell-sub">{meta.description}</div>
              </div>

              <div className="col gap-8" style={{ minHeight: 60 }}>
                {items.length === 0 ? (
                  <EmptyState icon={<Inbox size={16} />} label={overCol === status ? "Drop to move here" : "No leads"} />
                ) : (
                  items.map((lead) => (
                    <PipelineCard
                      key={lead.id}
                      lead={lead}
                      status={statusOf(lead)}
                      dragging={dragId === lead.id}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", lead.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(lead.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverCol(null);
                      }}
                      onMove={(target) => move(lead.id, target, meta.label)}
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PipelineCard({
  lead,
  status,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  lead: Lead;
  status: LeadStatus;
  dragging: boolean;
  onDragStart: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onMove: (target: LeadStatus) => void;
}) {
  return (
    <div
      className="card card-pad col gap-6 tr-link"
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      style={{
        cursor: "grab",
        opacity: dragging ? 0.45 : 1,
        transition: "opacity 0.12s, box-shadow 0.12s",
      }}
    >
      <div className="row-between gap-6">
        <Link
          href={`/leads/${lead.id}`}
          className="cell-strong focus-ring"
          style={{ textDecoration: "none", color: "inherit", minWidth: 0, flex: 1, borderRadius: 4 }}
        >
          {lead.name || lead.first_name || "Unnamed lead"}
        </Link>
        <div
          className="row gap-6"
          style={{ flexShrink: 0 }}
          draggable={false}
          onDragStart={(e) => {
            // keep the card drag from starting when grabbing the actions cluster
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <IntentBadge score={lead.intent_score} tier={lead.intent_tier ?? tierFromScore(lead.intent_score)} />
          <Dropdown
            align="right"
            trigger={
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm focus-ring"
                aria-label="Card actions"
                title="Actions"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal size={15} />
              </button>
            }
          >
            <div className="menu-label eyebrow">Change status</div>
            {STATUS_ORDER.map((s) => (
              <MenuItem
                key={s}
                icon={<ArrowRightLeft size={13} />}
                label={LEAD_STATUS_META[s].label}
                onClick={() => onMove(s)}
                disabled={s === status}
              />
            ))}
            <div className="menu-divider" />
            <MenuItem icon={<PauseCircle size={13} />} label="Pause" onClick={() => onMove("watch")} />
            <MenuItem icon={<Archive size={13} />} label="Archive" danger onClick={() => onMove("archived")} />
          </Dropdown>
        </div>
      </div>
      <div className="row gap-6" style={{ flexWrap: "wrap" }}>
        <OwnerBadge ownerKind={lead.owner_kind} ownerName={lead.owner_name} />
        {lead.property_interest && <span className="cell-sub">{lead.property_interest}</span>}
      </div>
    </div>
  );
}
