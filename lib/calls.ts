import { config, features } from "./config";
import { outboundCall } from "./elevenlabs";
import { dynamicVariablesFor } from "./verticals";
import { agentIdFor } from "./db";
import { callWindowGuard } from "./phone";
import type { Lead, Organization } from "./types";

export interface CallResult {
  ok: boolean;
  status: string; // simulated | calling | skipped | error
  reason?: string;
  conversationId?: string | null;
}

/**
 * Place the speed-to-lead call for a lead. Never throws.
 * Dry-run if the org has dry_run on, the global kill-switch is on, or creds/agent
 * are missing — in which case the call is SIMULATED (logged, no spend).
 */
export async function placeCall(org: Organization, lead: Lead): Promise<CallResult> {
  if (!lead.phone_valid) return { ok: false, status: "skipped", reason: "invalid_phone" };

  const guard = callWindowGuard({
    timezone: org.timezone,
    start: org.call_window_start,
    end: org.call_window_end,
    enforce: org.enforce_call_window,
  });
  if (guard.enforced && !guard.allowed) {
    return { ok: false, status: "skipped", reason: "outside_call_window" };
  }

  const agentId = agentIdFor(org, lead.vertical);
  const phoneNumberId = org.elevenlabs_phone_number_id || config.elevenlabs.defaultPhoneNumberId;

  const dyn = dynamicVariablesFor(lead, org.business_name || org.name, org.timezone);
  dyn.lead_id = lead.id;

  const dryRun = org.dry_run || config.app.dryRunGlobal || !features.elevenlabs || !agentId || !phoneNumberId;
  if (dryRun) {
    const reason = org.dry_run
      ? "org_dry_run"
      : config.app.dryRunGlobal
        ? "global_dry_run"
        : !features.elevenlabs
          ? "elevenlabs_not_configured"
          : !agentId
            ? "no_agent_id"
            : "no_phone_number_id";
    // eslint-disable-next-line no-console
    console.log(`[SIMULATED CALL] org=${org.slug} lead=${lead.id} to=${lead.phone} reason=${reason}`);
    return { ok: true, status: "simulated", reason };
  }

  try {
    const res = await outboundCall({ agentId, agentPhoneNumberId: phoneNumberId, toNumber: lead.phone, dynamicVariables: dyn });
    const conversationId = (res?.conversation_id as string) || (res?.callSid as string) || null;
    return { ok: true, status: "calling", conversationId };
  } catch (err) {
    return { ok: false, status: "error", reason: (err as Error).message };
  }
}
