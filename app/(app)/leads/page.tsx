import Link from "next/link";
import { getActiveOrg, getLeadQueue } from "@/lib/orgs";
import { createTestLead } from "@/app/actions";
import { PageHeader } from "@/components/ui/primitives";
import { LeadsTable } from "@/components/leads/LeadsTable";

export default async function LeadsPage() {
  const org = await getActiveOrg();
  if (!org) return null;
  // Intent-ordered queue (intent_score desc) — the AI's working list.
  const leads = await getLeadQueue(org.id);

  return (
    <div className="page">
      <PageHeader
        title="Leads"
        desc="Ranked by intent — who's most ready to talk, and the next move for each."
        actions={
          <>
            <form action={createTestLead}>
              <button className="btn btn-accent btn-sm" type="submit">
                Send test lead
              </button>
            </form>
            <Link className="btn btn-ghost btn-sm" href="/campaigns/new">
              Import leads
            </Link>
            <a className="btn btn-ghost btn-sm" href={`/f/${org.slug}`} target="_blank" rel="noreferrer">
              Open public form
            </a>
          </>
        }
      />

      <LeadsTable
        leads={leads}
        clearedTitle="Nothing matches"
        clearedDesc="No leads match these filters. Clear a chip or switch tabs to see more."
        emptyLabel="No leads yet. Hit ‘Send test lead’ or share your public form."
      />
    </div>
  );
}
