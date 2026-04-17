import { getActiveOrg } from "@/lib/orgs";
import { VERTICALS } from "@/lib/verticals";
import { PageHeader } from "@/components/ui/primitives";
import { NewCampaign } from "@/components/campaigns/NewCampaign";

export default async function NewCampaignPage() {
  const org = await getActiveOrg();
  if (!org) return null;

  return (
    <div className="page">
      <PageHeader title="New campaign" desc="Upload a CSV of leads, then call them all." />
      <NewCampaign
        verticals={VERTICALS.map((v) => ({ key: v.key, displayName: v.displayName }))}
        defaultVertical={org.default_vertical}
      />
    </div>
  );
}
