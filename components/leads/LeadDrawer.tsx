"use client";

import { useState } from "react";
import type { Lead } from "@/lib/types";
import { getVertical } from "@/lib/verticals";
import { callLeadNow, setFollowUp } from "@/app/actions";
import { Pill, leadStatusPill } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function LeadDrawer({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const sp = lead ? leadStatusPill(lead.status, lead.booked) : null;
  const [showFollowUp, setShowFollowUp] = useState(false);

  return (
    <Drawer
      open={!!lead}
      onClose={onClose}
      title={lead?.name || "Lead"}
      sub={lead ? getVertical(lead.vertical).displayName : undefined}
      footer={
        lead ? (
          <div className="col gap-12" style={{ width: "100%" }}>
            <div className="row gap-8">
              <form action={callLeadNow.bind(null, lead.id)}>
                <button className="btn btn-accent btn-sm" type="submit">
                  Call now
                </button>
              </form>
              {lead.phone ? (
                <a className="btn btn-ghost btn-sm" href={`tel:${lead.phone}`}>
                  Dial manually
                </a>
              ) : null}
              <button
                type="button"
                className="btn btn-subtle btn-sm"
                onClick={() => setShowFollowUp((v) => !v)}
              >
                {showFollowUp ? "Hide follow-up" : "Follow up"}
              </button>
            </div>

            {showFollowUp && (
              <form action={setFollowUp} className="col gap-8">
                <input type="hidden" name="lead_id" value={lead.id} />
                <div className="field">
                  <label className="label" htmlFor="follow-up-when">
                    When
                  </label>
                  <input id="follow-up-when" className="input" type="datetime-local" name="when" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="follow-up-notes">
                    Notes
                  </label>
                  <textarea
                    id="follow-up-notes"
                    className="textarea"
                    name="notes"
                    placeholder="Notes for the follow-up"
                  />
                </div>
                <button className="btn btn-ghost btn-sm" type="submit">
                  Schedule follow-up
                </button>
              </form>
            )}
          </div>
        ) : null
      }
    >
      {lead && sp && (
        <dl className="kv">
          <dt>Status</dt>
          <dd>
            <Pill variant={sp.variant}>{sp.label}</Pill>
          </dd>

          <dt>Phone</dt>
          <dd>{lead.phone || "—"}</dd>

          <dt>Email</dt>
          <dd>{lead.email || "—"}</dd>

          <dt>Service</dt>
          <dd>{lead.service || "—"}</dd>

          <dt>Issue</dt>
          <dd>{lead.issue || "—"}</dd>

          <dt>Location</dt>
          <dd>{lead.location || "—"}</dd>

          <dt>Urgency</dt>
          <dd>{lead.urgency || "—"}</dd>

          <dt>Consent</dt>
          <dd>{lead.consent === true ? "Yes" : lead.consent === false ? "No" : "—"}</dd>

          <dt>Attempts</dt>
          <dd>{lead.attempts || 0}</dd>

          <dt>Last attempt</dt>
          <dd>{fmtDateTime(lead.last_attempt_at)}</dd>

          <dt>Next follow-up</dt>
          <dd>{fmtDateTime(lead.next_follow_up_at)}</dd>

          <dt>Booked</dt>
          <dd>{lead.booked ? "Yes" : "No"}</dd>

          <dt>Appointment</dt>
          <dd>{lead.appointment_time || "—"}</dd>

          <dt>Booking ID</dt>
          <dd>{lead.booking_id || "—"}</dd>

          <dt>Call summary</dt>
          <dd>{lead.call_summary || "—"}</dd>

          <dt>Created</dt>
          <dd>{fmtDateTime(lead.created_at)}</dd>
        </dl>
      )}
    </Drawer>
  );
}
