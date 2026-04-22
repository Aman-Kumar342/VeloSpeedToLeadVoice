import { getActiveOrg, getSequenceStats, type SequenceStatRow } from "@/lib/orgs";
import { SEQUENCES } from "@/lib/sequences";
import { AUTOMATION_RECIPES } from "@/lib/concierge";
import { PageHeader, Card, CardHead } from "@/components/ui/primitives";
import { SequenceRail } from "@/components/sequences/SequenceRail";

const SEQUENCE_LABELS: Record<string, string> = {
  speed_to_lead: "Speed to lead",
  nurture: "Nurture",
  reactivation: "Reactivation",
};

const SEQUENCE_DESC: Record<string, string> = {
  speed_to_lead: "Hot leads — text in 60 seconds, call when intent is high.",
  nurture: "Warm & cold — a lighter, slower drip that earns the reply.",
  reactivation: "Gone quiet — a few well-spaced taps to wake them up.",
};

/** Enrollment funnel: how a sequence's leads break down by state. */
function stages(stat: SequenceStatRow | undefined) {
  const total = stat?.total ?? 0;
  const active = stat?.active ?? 0;
  const paused = stat?.paused ?? 0;
  const dormant = Math.max(0, total - active - paused);
  return [
    { key: "total", label: "Enrolled", value: total },
    { key: "active", label: "Active", value: active },
    { key: "paused", label: "Paused", value: paused },
    { key: "dormant", label: "Opted out / done", value: dormant },
  ];
}

export default async function SequencesPage() {
  const org = await getActiveOrg();
  if (!org) return null;

  const stats = await getSequenceStats(org.id);
  const byKey = new Map(stats.map((s) => [s.sequence_key, s]));

  return (
    <div className="page">
      <PageHeader title="Automations" desc="The recipes and cadences your AI concierge runs." />

      <div className="col gap-20">
        <div className="col gap-12">
          <h2 className="section-title">Automation recipes</h2>
          <div className="grid grid-2">
            {AUTOMATION_RECIPES.map((recipe) => (
              <Card key={recipe.key}>
                <CardHead title={recipe.name} />
                <div className="card-pad col gap-12">
                  <div className="kv">
                    <span className="eyebrow">When</span>
                    <span>{recipe.when}</span>
                  </div>
                  <div className="kv">
                    <span className="eyebrow">And if</span>
                    <span>{recipe.andIf}</span>
                  </div>
                  <div className="col gap-6">
                    <span className="eyebrow">Then</span>
                    <ol className="col gap-6">
                      {recipe.then.map((step, i) => (
                        <li key={i} className="lrow">
                          <span className="lrow-title">
                            <span className="mono tnum">{i + 1}.</span> {step}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>

        <h2 className="section-title">Sequences</h2>
        {Object.keys(SEQUENCES).map((key) => {
          const steps = SEQUENCES[key as keyof typeof SEQUENCES];
          const stat = byKey.get(key);
          const total = stat?.total ?? 0;
          return (
            <Card key={key}>
              <CardHead title={SEQUENCE_LABELS[key] ?? key} sub={SEQUENCE_DESC[key]} />
              <div className="card-pad col gap-20">
                <SequenceRail steps={steps} currentStep={-1} />

                <div className="grid grid-4">
                  {stages(stat).map((s) => {
                    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
                    return (
                      <div key={s.key} className="col gap-6">
                        <div className="metric">
                          <span className="metric-value mono tnum">{s.value}</span>
                          <span className="metric-label">{s.label}</span>
                        </div>
                        <div className="progress">
                          <div className="progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
