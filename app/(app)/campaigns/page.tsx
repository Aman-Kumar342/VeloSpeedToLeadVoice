import Link from "next/link";
import { Plus, Megaphone } from "lucide-react";
import { getActiveOrg, getCampaigns } from "@/lib/orgs";
import { getVertical } from "@/lib/verticals";
import { PageHeader, Card, CardHead, Pill, EmptyState } from "@/components/ui/primitives";
import type { Campaign, PillVariant } from "@/lib/types";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function statusPill(status: Campaign["status"]): { variant: PillVariant; label: string } {
  switch (status) {
    case "running":
      return { variant: "blue", label: "Running" };
    case "done":
      return { variant: "pos", label: "Done" };
    case "paused":
      return { variant: "amber", label: "Paused" };
    default:
      return { variant: "muted", label: "Draft" };
  }
}

export default async function CampaignsPage() {
  const org = await getActiveOrg();
  if (!org) return null;
  const campaigns = await getCampaigns(org.id);

  return (
    <div className="page">
      <PageHeader
        title="Campaigns"
        desc="Import a list and call every lead automatically."
        actions={
          <Link href="/campaigns/new" className="btn btn-accent btn-sm">
            <Plus size={15} />
            New campaign
          </Link>
        }
      />

      {campaigns.length === 0 ? (
        <Card>
          <div className="card-body">
            <EmptyState
              icon={<Megaphone size={16} />}
              label="No campaigns yet. Import a CSV of leads and call them all in one click."
            />
            <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
              <Link href="/campaigns/new" className="btn btn-accent btn-sm">
                <Plus size={15} />
                New campaign
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <Card>
          <CardHead title="All campaigns" sub={`${campaigns.length} total`} />
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Vertical</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => {
                  const sp = statusPill(c.status);
                  return (
                    <tr key={c.id} className="tr-link">
                      <td className="cell-strong">
                        <Link href={`/campaigns/${c.id}`} className="link">
                          {c.name}
                        </Link>
                      </td>
                      <td>
                        <Pill variant="muted">{getVertical(c.vertical).displayName}</Pill>
                      </td>
                      <td>
                        <Pill variant={sp.variant}>{sp.label}</Pill>
                      </td>
                      <td className="cell-sub">{fmtDate(c.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
