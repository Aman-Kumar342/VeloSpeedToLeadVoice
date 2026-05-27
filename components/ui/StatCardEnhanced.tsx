import type { ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { TrendText } from "@/components/ui/primitives";
import type { Direction } from "@/lib/types";
import type { FunnelSeg, ThresholdLevel } from "@/lib/metrics";

/* ==========================================================================
   Metrics / Overview kit (server-safe — no hooks, no handlers).
   StatCardEnhanced  — StatCard + delta + target footnote + threshold tint +
                       optional inline SVG sparkline.
   MicroSparkline    — 7-point inline SVG trend line.
   FunnelCard        — stacked conversion bar with bottleneck highlight.
   ThresholdAlert    — banner shown when a metric breaches its target.
   ========================================================================== */

function tintClassFor(level?: ThresholdLevel): string {
  if (level === "critical") return " stat-critical";
  if (level === "warn") return " stat-warn";
  return "";
}

/**
 * Inline SVG sparkline. Renders a smoothed polyline over `points` in a fixed
 * viewBox; degrades to nothing when there is no meaningful variation.
 */
export function MicroSparkline({
  points,
  color = "var(--accent)",
  width = 88,
  height = 26,
  className = "",
}: {
  points: number[];
  color?: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  if (!points || points.length < 2) return null;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const range = max - min;
  if (range <= 0 || max <= 0) return null;

  const pad = 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const step = w / (points.length - 1);
  const coords = points.map((p, i) => {
    const x = pad + i * step;
    const y = pad + h - ((p - min) / range) * h;
    return [x, y] as const;
  });
  const line = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1];
  const areaId = `spk-${color.replace(/[^a-z]/gi, "")}-${points.length}`;
  const area = `${pad},${height - pad} ${line} ${last[0].toFixed(1)},${height - pad}`;

  return (
    <svg
      className={`intent-sparkline ${className}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      aria-hidden="true"
      role="img"
    >
      <defs>
        <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.16" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${areaId})`} />
      <polyline points={line} stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.2} fill={color} />
    </svg>
  );
}

/**
 * Enhanced stat card for the metrics/overview surfaces: the existing StatCard
 * look plus an optional momentum delta, a target footnote, a semantic threshold
 * tint (amber/red), and an optional inline sparkline.
 */
export function StatCardEnhanced({
  label,
  value,
  meta,
  icon,
  accent = false,
  delta,
  target,
  level,
  sparkline,
  sparklineColor,
  hero = false,
}: {
  label: string;
  value: string;
  meta?: ReactNode;
  icon?: ReactNode;
  accent?: boolean;
  /** momentum vs the previous period */
  delta?: { value: string; direction: Direction };
  /** small footnote under the value, e.g. "Target ≤ 2m" */
  target?: string;
  /** drives the background tint (warn → amber, critical → red) */
  level?: ThresholdLevel;
  /** 7-point series for the inline sparkline */
  sparkline?: number[];
  sparklineColor?: string;
  /** larger hero treatment (32px value, more padding) */
  hero?: boolean;
}) {
  return (
    <div className={`card stat-card${hero ? " stat-hero" : ""}${tintClassFor(level)} fade-up`}>
      <div className="row-between">
        <span className="stat-label">
          {icon && <span className={`stat-ico${accent ? " accent" : ""}`}>{icon}</span>}
          {label}
        </span>
        {delta && <TrendText value={delta.value} direction={delta.direction} />}
      </div>
      <div className="row-between" style={{ alignItems: "flex-end", gap: 12 }}>
        <div className="stat-value">{value}</div>
        {sparkline && sparkline.length > 1 && (
          <MicroSparkline points={sparkline} color={sparklineColor ?? "var(--accent)"} />
        )}
      </div>
      {meta && <div className="stat-meta">{meta}</div>}
      {target && <div className="stat-target">{target}</div>}
    </div>
  );
}

/**
 * Stacked conversion funnel as a single horizontal bar. Each segment is sized by
 * its share of the base (first) segment; the flagged bottleneck gets an amber
 * outline. A label row underneath names each stage with its count + retention.
 */
export function FunnelCard({
  title,
  sub,
  segments,
  right,
}: {
  title: string;
  sub?: string;
  segments: FunnelSeg[];
  right?: ReactNode;
}) {
  const base = segments[0]?.value ?? 0;
  const pct = (n: number) => (base > 0 ? Math.max((n / base) * 100, n > 0 ? 6 : 0) : 0);

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <div className="card-title">{title}</div>
          {sub && <div className="card-sub">{sub}</div>}
        </div>
        {right}
      </div>
      <div className="card-body stack gap-12">
        <div className="funnel-bar" role="img" aria-label={`${title} conversion`}>
          {segments.map((seg) => {
            const w = pct(seg.value);
            if (w <= 0) return null;
            return (
              <div
                key={seg.label}
                className={`funnel-seg${seg.bottleneck ? " bottleneck" : ""}`}
                style={{ width: `${w}%`, background: seg.color }}
                title={`${seg.label}: ${seg.value}`}
              >
                {w > 12 ? seg.value : ""}
              </div>
            );
          })}
        </div>
        <div className="row wrap gap-12">
          {segments.map((seg, i) => {
            const prev = i > 0 ? segments[i - 1].value : null;
            const kept = prev && prev > 0 ? Math.round((seg.value / prev) * 100) : null;
            return (
              <span key={seg.label} className="row gap-6 card-sub">
                <span className="dot" style={{ background: seg.color }} />
                <span className="cell-strong" style={{ fontWeight: 600 }}>
                  {seg.label}
                </span>
                <span className="mono tnum">{seg.value}</span>
                {kept != null && (
                  <span className={seg.bottleneck ? "text-amber" : "text-faint"}>
                    {kept}%{seg.bottleneck ? " · bottleneck" : ""}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Threshold banner — shown above the metrics grid when one or more metrics
 * breach their target. Tone maps to amber (warn) / red (critical).
 */
export function ThresholdAlert({
  tone = "warn",
  title,
  children,
  action,
}: {
  tone?: "warn" | "critical" | "info";
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const bg = tone === "critical" ? "var(--red-soft)" : tone === "info" ? "var(--accent-soft)" : "var(--amber-soft)";
  const fg = tone === "critical" ? "var(--red)" : tone === "info" ? "var(--accent-strong)" : "var(--amber)";
  const Icon = tone === "info" ? Info : AlertTriangle;
  return (
    <div
      className="card fade-up"
      role="status"
      style={{
        background: bg,
        borderColor: "transparent",
        boxShadow: "none",
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 16px",
        marginBottom: 16,
      }}
    >
      <span style={{ color: fg, display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Icon size={17} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text)" }}>{title}</div>
        {children && (
          <div className="text-muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            {children}
          </div>
        )}
      </div>
      {action && <div style={{ flexShrink: 0 }}>{action}</div>}
    </div>
  );
}
