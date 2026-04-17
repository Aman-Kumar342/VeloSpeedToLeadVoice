import { getActiveOrg, getCampaign, getCampaignLeads } from "@/lib/orgs";
import { getVertical } from "@/lib/verticals";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/primitives";
import { LeadsTable } from "@/components/leads/LeadsTable";
import { RunButton } from "@/components/campaigns/RunButton";

export default async function CampaignDetail({ params }: { params: { id: string } }) {
  const org = await getActiveOrg();
  if (!org) return null;

  const campaign = await getCampaign(org.id, params.id);
  if (!campaign) {
    return (
      <div className="page">
        <EmptyState label="Campaign not found." />
      </div>
    );
  }

  const leads = await getCampaignLeads(org.id, params.id);

  const total = leads.length;
  const booked = leads.filter((l) => l.booked).length;
  const called = leads.filter((l) => ["called", "calling", "simulated", "booked"].includes(l.status)).length;
  const pending = leads.filter(
    (l) => l.phone_valid && !l.booked && !["calling", "booked"].includes(l.status),
  ).length;

  return (
    <div className="page">
      <PageHeader
        title={campaign.name}
        desc={`${getVertical(campaign.vertical).displayName} · ${total} leads`}
        actions={<RunButton campaignId={campaign.id} pending={pending} />}
      />

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Total" value={String(total)} />
        <StatCard label="Called" value={String(called)} />
        <StatCard label="Booked" value={String(booked)} accent />
        <StatCard label="Pending" value={String(pending)} />
      </div>

      <LeadsTable leads={leads} />
    </div>
  );
}
