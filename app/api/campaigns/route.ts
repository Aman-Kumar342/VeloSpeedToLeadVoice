import { NextResponse } from "next/server";
import { getActiveOrg, getUser } from "@/lib/orgs";
import { createCampaign, insertLeads } from "@/lib/campaigns";
import { csvToLeads } from "@/lib/csv";
import { countryFromTimezone } from "@/lib/phone";
import type { RawLeadInput } from "@/lib/leads";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as Record<string, unknown>));
  const { name, vertical, csv, leads } = body as {
    name?: unknown;
    vertical?: unknown;
    csv?: unknown;
    leads?: unknown;
  };

  const org = await getActiveOrg();
  if (!org) return NextResponse.json({ error: "no_org" }, { status: 401 });

  const user = await getUser();

  const campaign = await createCampaign(org.id, {
    name: String(name || "Untitled campaign"),
    vertical: String(vertical || org.default_vertical),
    createdBy: user?.id ?? null,
  });

  const list: RawLeadInput[] = Array.isArray(leads)
    ? (leads as RawLeadInput[])
    : csv
      ? csvToLeads(String(csv)).leads
      : [];

  const res = await insertLeads(org.id, list, {
    campaignId: campaign.id,
    defaultCountry: countryFromTimezone(org.timezone),
    source: { type: "import", campaign: campaign.id },
  });

  return NextResponse.json({
    ok: true,
    campaignId: campaign.id,
    inserted: res.inserted,
    invalid: res.invalid,
  });
}
