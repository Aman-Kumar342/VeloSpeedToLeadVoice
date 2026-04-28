import { verifyUnsubToken } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * One-click email unsubscribe (CAN-SPAM + RFC 8058).
 *  - GET  → human-facing confirmation page.
 *  - POST → List-Unsubscribe-Post one-click; returns 200.
 * Both set lead.opted_out_email = true for a valid token.
 */

async function unsubscribe(token: string): Promise<boolean> {
  const leadId = verifyUnsubToken(token);
  if (!leadId) return false;
  const sb = createAdminClient();
  await sb.from("leads").update({ opted_out_email: true }).eq("id", leadId);
  return true;
}

function page(ok: boolean): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${ok ? "Unsubscribed" : "Invalid link"}</title>
<style>
  body { margin:0; font-family:-apple-system,Segoe UI,Inter,sans-serif; background:#f7f7f4; color:#1b1d19; display:flex; min-height:100vh; align-items:center; justify-content:center; }
  .card { background:#fff; border:1px solid #e7e9e3; border-radius:14px; padding:34px 30px; max-width:420px; box-shadow:0 6px 24px rgba(0,0,0,.05); text-align:center; }
  .dot { width:42px; height:42px; border-radius:50%; background:${ok ? "#0f9d7e" : "#df574d"}; margin:0 auto 16px; display:flex; align-items:center; justify-content:center; color:#fff; font-size:22px; }
  h1 { font-size:18px; margin:0 0 8px; }
  p { font-size:14px; color:#6b6f68; line-height:1.55; margin:0; }
</style>
</head>
<body>
  <div class="card">
    <div class="dot">${ok ? "&#10003;" : "!"}</div>
    <h1>${ok ? "You're unsubscribed" : "This link looks invalid"}</h1>
    <p>${ok ? "You won't receive any more emails from us. If this was a mistake, just reply to a previous email and we'll add you back." : "We couldn't verify this unsubscribe link. Please use the link from a recent email, or reply to ask us to stop."}</p>
  </div>
</body>
</html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const ok = await unsubscribe(params.token);
  return page(ok);
}

export async function POST(_req: Request, { params }: { params: { token: string } }) {
  await unsubscribe(params.token);
  return new Response("", { status: 200 });
}
