import type { ReactNode, CSSProperties } from "react";
import { ArrowUp, ArrowDown, Minus } from "lucide-react";
import type { Direction, PillVariant } from "@/lib/types";

export function PageHeader({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h2 className="page-title">{title}</h2>
        {desc && <p className="page-desc">{desc}</p>}
      </div>
      {actions && <div className="row gap-8">{actions}</div>}
    </div>
  );
}

export function Card({ children, className = "", hover = false, style }: { children: ReactNode; className?: string; hover?: boolean; style?: CSSProperties }) {
  return <div className={`card${hover ? " card-hover" : ""} ${className}`} style={style}>{children}</div>;
}

export function CardHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="card-head">
      <div>
        <div className="card-title">{title}</div>
        {sub && <div className="card-sub">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function StatCard({
  label,
  value,
  meta,
  icon,
  delta,
  accent = false,
}: {
  label: string;
  value: string;
  meta?: string;
  icon?: ReactNode;
  delta?: { value: string; direction: Direction };
  accent?: boolean;
}) {
  return (
    <div className="card stat-card fade-up">
      <div className="row-between">
        <span className="stat-label">
          {icon && <span className={`stat-ico${accent ? " accent" : ""}`}>{icon}</span>}
          {label}
        </span>
        {delta && <TrendText value={delta.value} direction={delta.direction} />}
      </div>
      <div className="stat-value">{value}</div>
      {meta && <div className="stat-meta">{meta}</div>}
    </div>
  );
}

export function Pill({ variant = "muted", children }: { variant?: PillVariant; children: ReactNode }) {
  return <span className={`pill pill-${variant}`}>{children}</span>;
}

export function StatusDot({ status, pulse = false }: { status: string; pulse?: boolean }) {
  const map: Record<string, string> = { live: "dot-live", queued: "dot-queued", review: "dot-review", draft: "dot-draft" };
  return <span className={`dot ${map[status] ?? "dot-draft"}${pulse && status === "live" ? " dot-pulse" : ""}`} />;
}

export function TrendText({ value, direction }: { value: string; direction: Direction }) {
  const Icon = direction === "up" ? ArrowUp : direction === "down" ? ArrowDown : Minus;
  return (
    <span className={`trend ${direction}`}>
      <Icon size={13} />
      {value}
    </span>
  );
}

export function EmptyState({
  icon,
  label,
  title,
  desc,
  action,
  clear = false,
}: {
  icon?: ReactNode;
  /** original simple caption — still rendered when no title is given */
  label?: string;
  /** prominent heading (new) */
  title?: string;
  /** supporting copy under the title (new) */
  desc?: ReactNode;
  /** CTA row, e.g. a button (new) */
  action?: ReactNode;
  /** celebratory cleared state — tints the icon accent (new) */
  clear?: boolean;
}) {
  return (
    <div className={`empty${clear ? " empty-clear" : ""}`}>
      {icon}
      {title ? <div className="empty-title">{title}</div> : label && <div>{label}</div>}
      {title && label && <div>{label}</div>}
      {desc && <div className="empty-desc">{desc}</div>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

/** Maps a lead status to a pill variant + label. */
export function leadStatusPill(status: string, booked: boolean): { variant: PillVariant; label: string } {
  if (booked) return { variant: "pos", label: "Booked" };
  switch (status) {
    case "booked":
      return { variant: "pos", label: "Booked" };
    case "calling":
      return { variant: "blue", label: "Calling" };
    case "called":
      return { variant: "accent", label: "Called" };
    case "simulated":
      return { variant: "amber", label: "Simulated" };
    case "follow_up":
      return { variant: "amber", label: "Follow-up" };
    case "imported":
      return { variant: "blue", label: "Imported" };
    case "not_called":
      return { variant: "muted", label: "Not called" };
    case "error":
      return { variant: "red", label: "Error" };
    default:
      return { variant: "muted", label: status || "Received" };
  }
}
