import { NextResponse } from "next/server";
import { getLeadById, getOrgById, eventTypeIdFor } from "@/lib/db";
import { getAvailableSlots, humanizeSlots } from "@/lib/calcom";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as Record<string, unknown>));

  const lead = await getLeadById(String(body.lead_id || ""));
  if (!lead) {
    return NextResponse.json({
      success: false,
      message: "I couldn’t find your details — a team member will follow up.",
    });
  }

  const org = await getOrgById(lead.org_id);
  if (!org) {
    return NextResponse.json({ success: false, message: "A team member will follow up to schedule." });
  }

  const eventTypeId = eventTypeIdFor(org, lead.vertical);
  const { ok, slots } = await getAvailableSlots({ eventTypeId, timeZone: org.timezone });

  if (!ok || slots.length === 0) {
    return NextResponse.json({
      success: false,
      message:
        "I’m not seeing open times right now — I can have someone call you back to schedule. What time is best?",
    });
  }

  const options = humanizeSlots(slots, org.timezone, 4);
  return NextResponse.json({
    success: true,
    timezone: org.timezone,
    options: options.map((o) => ({ slot_start: o.start, label: o.label })),
    spoken: `Here are the next openings: ${options.map((o) => o.label).join("; ")}.`,
  });
}
