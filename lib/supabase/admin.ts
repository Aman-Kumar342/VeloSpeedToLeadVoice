import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. BYPASSES Row-Level Security.
 * Use ONLY in server-side code (route handlers, server actions) for trusted
 * operations like webhooks creating leads. NEVER import this in a client component.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
