import { NextResponse } from "next/server";
import { getOrgBySlug, createLead, updateLeadOutcome } from "@/lib/db";
import { normalizeLead } from "@/lib/leads";
import { placeCall } from "@/lib/calls";
import { verifyTypeform } from "@/lib/security";
import { parseTypeformPayload } from "@/lib/typeform";
import { countryFromTimezone } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("Typeform-Signature");

  const v = verifyTypeform(raw, sig, process.env.TYPEFORM_WEBHOOK_SECRET || "");
  if (!v.ok) return NextResponse.json({ error: "invalid_signature" }, { status: 401 });

  const slug = new URL(req.url).searchParams.get("org") || "";
  const org = await getOrgBySlug(slug);
  if (!org) return NextResponse.json({ error: "unknown_org" }, { status: 404 });

  let payload: any = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = {};
  }

  const parsed = parseTypeformPayload(payload);
  if (!parsed.ok || !parsed.lead) return NextResponse.json({ ok: true, ignored: parsed.reason });

  const { lead: normalized, errors } = normalizeLead({
    ...parsed.lead,
    verticalHint: parsed.lead.verticalHint || org.default_vertical,
  }, countryFromTimezone(org.timezone));

  const lead = await createLead(org.id, normalized, { type: "typeform", meta: parsed.meta });

  if (errors.length) {
    await updateLeadOutcome(lead.id, { status: "not_called", call_successful: errors.join(",") });
    return NextResponse.json({ ok: true, leadId: lead.id });
  }

  const result = await placeCall(org, lead);
  await updateLeadOutcome(lead.id, {
    status: result.status,
    called_at: new Date().toISOString(),
    call_successful: result.status === "simulated" ? `dry_run(${result.reason})` : result.status,
    conversation_id: result.conversationId ?? null,
  });

  return NextResponse.json({ ok: true, leadId: lead.id });
}
