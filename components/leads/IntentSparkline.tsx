/**
 * Tiny dependency-free sparkline of activity volume over the last 14 days.
 * Buckets events per day, normalizes, and draws a single --accent polyline in a
 * fixed 64x18 viewBox. Returns null when there's nothing to show.
 */
const W = 64;
const H = 18;
const DAYS = 14;
const PAD = 1;

export function IntentSparkline({ activity }: { activity: { occurred_at: string }[] }) {
  if (!activity || activity.length === 0) return null;

  const now = Date.now();
  const dayMs = 86_400_000;
  const buckets = new Array<number>(DAYS).fill(0);

  for (const a of activity) {
    const t = new Date(a.occurred_at).getTime();
    if (Number.isNaN(t)) continue;
    const daysAgo = Math.floor((now - t) / dayMs);
    if (daysAgo < 0 || daysAgo >= DAYS) continue;
    // index 0 = oldest day, DAYS-1 = today
    buckets[DAYS - 1 - daysAgo] += 1;
  }

  const max = Math.max(...buckets);
  if (max === 0) return null;

  const innerW = W - PAD * 2;
  const innerH = H - PAD * 2;
  const stepX = DAYS > 1 ? innerW / (DAYS - 1) : 0;

  const points = buckets
    .map((v, i) => {
      const x = PAD + i * stepX;
      const y = PAD + innerH - (v / max) * innerH;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");

  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      className="intent-sparkline"
      aria-hidden="true"
      role="img"
    >
      <polyline
        points={points}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
