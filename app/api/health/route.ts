import { NextResponse } from "next/server";
import { config, features } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "speed-to-lead-os",
    dryRunGlobal: config.app.dryRunGlobal,
    features,
    time: new Date().toISOString(),
  });
}
