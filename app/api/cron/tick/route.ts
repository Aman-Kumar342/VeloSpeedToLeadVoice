import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { tick } from "@/lib/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduler heartbeat. Vercel Cron (or any external pinger) hits this to drive the
 * follow-up engine. Guarded by CRON_SECRET via the Authorization header
 * (`Bearer <secret>`) or `?key=<secret>` for simple uptime pingers.
 */
export async function GET(req: Request) {
  const secret = config.app.cronSecret;
  if (secret) {
    const url = new URL(req.url);
    const auth = req.headers.get("authorization");
    const keyParam = url.searchParams.get("key");
    const authorized = auth === `Bearer ${secret}` || keyParam === secret;
    if (!authorized) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const r = await tick();
  return NextResponse.json(r);
}
