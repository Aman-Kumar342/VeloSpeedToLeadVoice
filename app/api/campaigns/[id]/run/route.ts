import { NextResponse } from "next/server";
import { getActiveOrg } from "@/lib/orgs";
import { getOrgById } from "@/lib/db";
import { runCampaign } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const org = await getActiveOrg();
  if (!org) return NextResponse.json({ error: "no_org" }, { status: 401 });

  const full = await getOrgById(org.id);
  if (!full) return NextResponse.json({ error: "no_org" }, { status: 404 });

  const result = await runCampaign(full, params.id, { concurrency: 3, limit: 200 });
  return NextResponse.json({ ok: true, ...result });
}
