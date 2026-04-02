import Link from "next/link";
import { ChevronRight, UserX, Sparkles, Bot, PauseCircle, ShieldAlert, StickyNote } from "lucide-react";
import { getActiveOrg, getLead, getLeadActivity, getLeadMessages } from "@/lib/orgs";
import { scoreLead } from "@/lib/intent";
import { intentTierMeta } from "@/lib/channels";
import { getSequence } from "@/lib/sequences";
import { createManualTask } from "@/app/actions";
import { statusMeta } from "@/lib/concierge";
import { PageHeader, Card, CardHead, Pill, EmptyState } from "@/components/ui/primitives";
import { LeadHeaderCard } from "@/components/leads/LeadHeaderCard";
import { SmartActionFooter } from "@/components/leads/SmartActionFooter";
import { JourneyTimeframeEditors, TakeOverButton } from "@/components/leads/ConciergeInline";
import { ContactField } from "@/components/leads/ContactField";
import { SequenceRail } from "@/components/sequences/SequenceRail";
import { ActivityTimeline, mergeTimeline } from "@/components/leads/ActivityTimeline";

const GATE_TYPES: { value: string; label: string }[] = [
  { value: "review_accept", label: "Review & accept" },
  { value: "verify_showing", label: "Verify showing" },
  { value: "valuation_prep", label: "Valuation prep" },
  { value: "financing_review", label: "Financing review" },
  { value: "complaint", label: "Complaint" },
  { value: "verify_contact", label: "Verify contact" },
];

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export default async function LeadDetailPage({ params }: { params: { id: string } }) {
  const org = await getActiveOrg();
  if (!org) return null;

  const lead = await getLead(org.id, params.id);
  if (!lead) {
    return (
      <div className="page">
        <PageHeader title="Lead not found" desc="This lead doesn't exist or isn't in your workspace." actions={<Link href="/leads" className="btn btn-ghost btn-sm">Back to leads</Link>} />
        <Card>
          <div className="card-body">
            <EmptyState icon={<UserX size={16} />} label="We couldn't find that lead." />
          </div>
        </Card>
      </div>
    );
  }

  const [activity, messages] = await Promise.all([getLeadActivity(org.id, lead.id), getLeadMessages(org.id, lead.id)]);

  const score = scoreLead(lead);
  const tier = lead.intent_tier ?? score.tier;
  const tm = intentTierMeta(tier);
  const steps = getSequence(lead.sequence_key);
  const timeline = mergeTimeline(messages, activity);
  const cur = statusMeta(lead.lead_status);

  return (
    <div className="page">
      {/* Breadcrumbs — Leads / <name> (resolves the id to the lead's name) */}
      <nav className="crumbs" aria-label="Breadcrumb" style={{ marginBottom: 12 }}>
        <Link href="/leads" className="crumb-link">Leads</Link>
        <ChevronRight size={13} className="crumb-sep" />
        <span className="crumb-current" aria-current="page">{lead.name}</span>
      </nav>

      <LeadHeaderCard lead={lead} score={score.score} tier={tier} reasons={score.reasons} />

      <div className="grid grid-2" style={{ alignItems: "start", marginTop: 16 }}>
        <div className="col gap-20">
          <Card>
            <CardHead title="Concierge" sub="Human-in-the-loop controls" right={<Sparkles size={15} style={{ color: "var(--accent)" }} />} />
            <div className="card-pad col gap-16">
              {/* Status posture — status itself is editable in the header above */}
              <div className="col gap-6">
                <div className="eyebrow">Status posture</div>
                <p className="hint" style={{ margin: 0 }}>{cur.description}</p>
                {cur.automationLed ? (
                  <Pill variant="accent">
                    <Bot size={12} /> Automation-led
                  </Pill>
                ) : (
                  <Pill variant="amber">
                    <PauseCircle size={12} /> Agent-led — automation paused
                  </Pill>
                )}
              </div>

              {/* Accept ownership */}
              {lead.owner_kind === "automation" && (
                <>
                  <div className="divider" />
                  <div className="row-between gap-8" style={{ flexWrap: "wrap" }}>
                    <span className="cell-sub">Take this lead off automation and own the outreach yourself.</span>
                    <TakeOverButton leadId={lead.id} />
                  </div>
                </>
              )}

              <div className="divider" />

              {/* Journey + timeframe — inline Dropdown editors */}
              <div className="col gap-8">
                <div className="eyebrow">Journey &amp; timeframe</div>
                <JourneyTimeframeEditors leadId={lead.id} journey={lead.journey} timeframe={lead.timeframe} />
              </div>

              <div className="divider" />

              {/* Create manual gate */}
              <form action={createManualTask} className="col gap-8">
                <input type="hidden" name="lead_id" value={lead.id} />
                <label className="label">
                  <ShieldAlert size={12} style={{ marginRight: 4, verticalAlign: "-1px" }} />
                  Create manual gate
                </label>
                <div className="row gap-8" style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
                  <div className="field" style={{ flex: "1 1 150px", minWidth: 0 }}>
                    <select className="select" name="type" defaultValue="review_accept">
                      {GATE_TYPES.map((g) => (
                        <option key={g.value} value={g.value}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field" style={{ flex: "2 1 200px", minWidth: 0 }}>
                    <input className="input" name="title" placeholder="What needs a human?" required />
                  </div>
                  <div className="field" style={{ flex: "1 1 120px", minWidth: 0 }}>
                    <select className="select" name="priority" defaultValue="normal">
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                  <button className="btn btn-subtle btn-sm" type="submit">
                    Create gate
                  </button>
                </div>
                <p className="hint">Creating a gate pauses automation until the task is completed.</p>
              </form>

              {/* CRM note (read-only) */}
              {lead.crm_note && (
                <>
                  <div className="divider" />
                  <div className="col gap-6">
                    <div className="eyebrow">
                      <StickyNote size={12} style={{ marginRight: 4, verticalAlign: "-1px" }} />
                      CRM note
                    </div>
                    <p className="cell-sub" style={{ whiteSpace: "pre-wrap" }}>{lead.crm_note}</p>
                  </div>
                </>
              )}
            </div>
          </Card>

          <Card>
            <CardHead title="Sequence" sub={lead.sequence_key.replace(/_/g, " ")} />
            <div className="card-pad">
              <SequenceRail steps={steps} currentStep={lead.sequence_step} paused={lead.sequence_paused} optedOut={lead.opted_out} />
            </div>
          </Card>

          <Card>
            <CardHead title="Activity" sub="Messages, calls & behavior, newest first" />
            <div className="card-pad">
              {timeline.length === 0 ? (
                <EmptyState label="No activity yet — the sequence hasn't fired." />
              ) : (
                <ActivityTimeline items={timeline} />
              )}
            </div>
          </Card>
        </div>

        <Card>
          <CardHead title="Details" />
          <div className="card-pad">
            <dl className="kv">
              <dt>Phone</dt>
              <dd><ContactField value={lead.phone} href="tel" /></dd>
              <dt>Email</dt>
              <dd><ContactField value={lead.email} href="mailto" /></dd>
              <dt>Budget</dt>
              <dd>{lead.budget || "—"}</dd>
              <dt>Interest</dt>
              <dd>{lead.property_interest || "—"}</dd>
              <dt>Preferred</dt>
              <dd>{lead.preferred_channel || "—"}</dd>
              <dt>Source</dt>
              <dd>{lead.crm_source || lead.external_id || "Form"}</dd>
              <dt>Next touch</dt>
              <dd>{fmtDate(lead.next_touch_at)}</dd>
              <dt>Created</dt>
              <dd>{fmtDate(lead.created_at)}</dd>
            </dl>
          </div>
        </Card>
      </div>

      <SmartActionFooter lead={lead} />
    </div>
  );
}
