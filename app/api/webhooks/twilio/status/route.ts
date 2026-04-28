import { config } from "@/lib/config";
import { verifyTwilio } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Twilio delivery receipts (status callbacks). Verifies the signature, then maps
 * MessageStatus onto the messages row (by provider_id=MessageSid). On error code
 * 21610 (recipient opted out) we set the lead opted_out. Always returns 200.
 */
export async function POST(req: Request) {
  let params: Record<string, string> = {};
  try {
    const form = await req.formData();
    for (const [k, v] of form.entries()) params[k] = String(v);
  } catch {
    return new Response("", { status: 200 });
  }

  const fullUrl = config.app.publicUrl
    ? `${config.app.publicUrl}/api/webhooks/twilio/status`
    : req.url;
  const v = verifyTwilio(fullUrl, params, req.headers.get("x-twilio-signature"), config.twilio.authToken);
  if (!v.ok) return new Response("invalid signature", { status: 401 });

  const sid = params.MessageSid || params.SmsSid || "";
  const rawStatus = (params.MessageStatus || params.SmsStatus || "").toLowerCase();
  const errorCode = params.ErrorCode || "";

  if (!sid) return new Response("", { status: 200 });

  const sb = createAdminClient();
  const { data: row } = await sb.from("messages").select("id, lead_id, meta").eq("provider_id", sid).maybeSingle();

  if (row) {
    let status = rawStatus;
    if (rawStatus === "delivered") status = "delivered";
    else if (rawStatus === "failed" || rawStatus === "undelivered") status = "failed";
    const meta = (row.meta as Record<string, unknown>) || {};
    await sb
      .from("messages")
      .update({ status, meta: { ...meta, twilio_status: rawStatus, error_code: errorCode || null } })
      .eq("id", row.id);

    // 21610 = message blocked because recipient opted out.
    if (errorCode === "21610" && row.lead_id) {
      await sb
        .from("leads")
        .update({ opted_out: true, opted_out_at: new Date().toISOString(), sequence_paused: true, next_touch_at: null })
        .eq("id", row.lead_id as string);
    }
  }

  return new Response("", { status: 200 });
}
