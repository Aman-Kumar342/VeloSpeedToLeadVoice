import { intentTierMeta } from "@/lib/channels";
import type { IntentTier } from "@/lib/types";

/**
 * Compact intent badge: the numeric score (JetBrains Mono, tabular) + the tier
 * word (Hot / Warm / Cold), tinted by intentTierMeta(tier). Hover surfaces the
 * scoring reasons. Pure presentational — safe in server components.
 */
export function IntentBadge({
  score,
  tier,
  reasons,
}: {
  score: number;
  tier: IntentTier;
  reasons?: string[];
}) {
  const meta = intentTierMeta(tier);
  return (
    <span
      className={`intent-badge pill-${meta.pillVariant}`}
      title={reasons && reasons.length ? reasons.join(" · ") : undefined}
    >
      <span className="mono tnum intent-badge-score">{score}</span>
      <span className="intent-badge-tier">{meta.label}</span>
    </span>
  );
}
