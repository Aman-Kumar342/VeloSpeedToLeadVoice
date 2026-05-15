import { ShieldCheck, AlertTriangle, Clock } from "lucide-react";
import { getActiveOrg } from "@/lib/orgs";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard } from "@/components/ui/primitives";
import { GatesList } from "./GatesList";
import type { ManualTask, Lead } from "@/lib/types";

/**
 * Manual gates — records blocked by a human prerequisite. This server component
 * fetches the open tasks + their leads; the interactive list (checkbox select +
 * bulk complete-and-resume, overdue emphasis, accordion detail) lives in the
 * client <GatesList>.
 */
export default async function GatesPage() {
  const org = await getActiveOrg();
  if (!org) return null;

  const sb = createClient();
  const { data: tasksData } = await sb
    .from("manual_tasks")
    .select("*")
    .eq("org_id", org.id)
    .eq("status", "open")
    .order("priority", { ascending: false })
    .order("due_at", { ascending: true });

  const tasks = (tasksData ?? []) as ManualTask[];

  // Batch-fetch the leads referenced by these tasks.
  const leadIds = Array.from(new Set(tasks.map((t) => t.lead_id).filter(Boolean))) as string[];
  let leadsById: Record<string, Lead> = {};
  if (leadIds.length) {
    const { data: leadsData } = await sb.from("leads").select("*").eq("org_id", org.id).in("id", leadIds);
    leadsById = Object.fromEntries(((leadsData ?? []) as Lead[]).map((l) => [l.id, l]));
  }

  const now = Date.now();
  const openCount = tasks.length;
  const urgentCount = tasks.filter((t) => t.priority === "urgent").length;
  const overdueCount = tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now).length;

  return (
    <div className="page">
      <PageHeader
        title="Manual gates"
        desc="Records blocked by a human prerequisite. Automation stays paused until you complete the task."
      />

      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Open gates" value={String(openCount)} icon={<ShieldCheck size={15} />} accent />
        <StatCard label="Urgent" value={String(urgentCount)} icon={<AlertTriangle size={15} />} meta={urgentCount ? "Clear these first" : undefined} />
        <StatCard label="Overdue" value={String(overdueCount)} icon={<Clock size={15} />} meta={overdueCount ? "Past their due time" : undefined} />
      </div>

      <GatesList tasks={tasks} leadsById={leadsById} />
    </div>
  );
}
