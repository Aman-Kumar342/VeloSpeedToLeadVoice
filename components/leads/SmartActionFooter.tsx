"use client";

import { useState } from "react";
import { Phone, MessageSquare, Mail, PauseCircle, PhoneOff } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { callLeadNow, bulkPause } from "@/app/actions";
import type { Lead } from "@/lib/types";

/** True when next_touch_at is set and now-or-past. */
function isOverdue(iso: string | null): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return !Number.isNaN(t) && t <= Date.now();
}

/**
 * Sticky bottom action bar for the lead profile. The primary action is always
 * CALL NOW — it goes urgent-red (.footer-urgent) when next_touch_at is overdue.
 * Text / Email are actionable contact shortcuts (sms: / mailto:). Pause halts
 * the automated sequence. Respects do_not_call (calling disabled, DNC notice).
 */
export function SmartActionFooter({
  lead,
}: {
  lead: Pick<Lead, "id" | "phone" | "email" | "do_not_call" | "next_touch_at" | "sequence_paused" | "opted_out">;
}) {
  const toast = useToast();
  const [calling, setCalling] = useState(false);
  const [pausing, setPausing] = useState(false);

  const overdue = isOverdue(lead.next_touch_at);
  const canCall = !!lead.phone && !lead.do_not_call;

  async function call() {
    if (calling || !canCall) return;
    setCalling(true);
    try {
      await callLeadNow(lead.id);
      toast({ type: "success", message: "Placing a call to this lead now." });
    } catch {
      toast({ type: "error", message: "Couldn't place the call. Try again." });
    } finally {
      setCalling(false);
    }
  }

  async function pause() {
    if (pausing || lead.sequence_paused) return;
    setPausing(true);
    try {
      await bulkPause([lead.id]);
      toast({ type: "success", message: "Automation paused for this lead." });
    } catch {
      toast({ type: "error", message: "Couldn't pause automation." });
    } finally {
      setPausing(false);
    }
  }

  return (
    <div className="lead-footer">
      {canCall ? (
        <button
          type="button"
          className={`btn btn-accent${overdue ? " footer-urgent" : ""}${calling ? " loading" : ""}`}
          onClick={call}
          disabled={calling}
          aria-busy={calling || undefined}
        >
          {calling ? <span className="spinner on-accent" /> : <Phone size={15} />}
          {overdue ? "Call now — overdue" : "Call now"}
        </button>
      ) : (
        <button type="button" className="btn btn-subtle" disabled title={lead.do_not_call ? "Do-not-call on file" : "No phone number"}>
          <PhoneOff size={15} /> {lead.do_not_call ? "Do not call" : "No phone"}
        </button>
      )}

      {lead.phone && (
        <a className="btn btn-ghost" href={`sms:${lead.phone}`} aria-label="Text this lead">
          <MessageSquare size={15} /> Text
        </a>
      )}

      {lead.email && (
        <a className="btn btn-ghost" href={`mailto:${lead.email}`} aria-label="Email this lead">
          <Mail size={15} /> Email
        </a>
      )}

      <button
        type="button"
        className={`btn btn-ghost${pausing ? " loading" : ""}`}
        onClick={pause}
        disabled={pausing || lead.sequence_paused}
        aria-busy={pausing || undefined}
        title={lead.sequence_paused ? "Automation already paused" : "Pause the automated sequence"}
      >
        {pausing ? <span className="spinner" /> : <PauseCircle size={15} />}
        {lead.sequence_paused ? "Paused" : "Pause"}
      </button>
    </div>
  );
}
