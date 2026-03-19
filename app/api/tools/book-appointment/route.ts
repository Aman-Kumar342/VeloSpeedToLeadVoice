import { NextResponse } from "next/server";
import { getLeadById, getOrgById, eventTypeIdFor, updateLeadOutcome } from "@/lib/db";
import { createBooking, labelForSlot } from "@/lib/calcom";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as Record<string, any>));

  const lead = await getLeadById(String(body.lead_id || ""));
  if (!lead) {
    return NextResponse.json({
      success: false,
      message: "I couldn’t find your details — a team member will follow up to book.",
    });
  }

  if (!body.slot_start) {
    return NextResponse.json({
      success: false,
      message: "I need a specific time — let me read the options again.",
    });
  }

  const org = await getOrgById(lead.org_id);
  if (!org) {
    return NextResponse.json({ success: false, message: "A team member will follow up to book." });
  }

  const eventTypeId = eventTypeIdFor(org, lead.vertical);
  const result = await createBooking({
    eventTypeId,
    startISO: String(body.slot_start),
    name: body.attendee_name || lead.name,
    email: body.attendee_email || lead.email,
    phone: lead.phone,
    timeZone: org.timezone,
    notes: body.notes || `${lead.vertical} lead. Issue: ${lead.issue}. Location: ${lead.location}.`,
  });

  if (!result.ok || !result.booking) {
    return NextResponse.json({
      success: false,
      message: "That time didn’t go through. Want to try another slot, or should someone call you back?",
    });
  }

  const label = labelForSlot(String(body.slot_start), org.timezone) || String(body.slot_start);
  await updateLeadOutcome(lead.id, {
    status: "booked",
    booked: true,
    appointment_time: label,
    booking_id: String(result.booking.id ?? ""),
  });

  return NextResponse.json({
    success: true,
    booked_time: label,
    message: `Booked for ${label}. You’ll get a confirmation. Anything else?`,
  });
}
