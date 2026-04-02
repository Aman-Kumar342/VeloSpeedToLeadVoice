import {
  Activity as ActivityIcon,
  Phone,
  PhoneMissed,
  PhoneOff,
  CalendarCheck,
  MessageSquare,
  Mail,
  MousePointerClick,
  Eye,
  Bookmark,
  MapPin,
  ArrowRightLeft,
  Bot,
  FileInput,
  ShieldCheck,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import { channelMeta } from "@/lib/channels";
import type { Channel, LeadActivity, Message } from "@/lib/types";

export interface TimelineItem {
  id: string;
  kind: "message" | "activity";
  channel?: Channel;
  direction?: "outbound" | "inbound";
  /** raw lead_activity.type for activity rows — drives the per-event icon */
  eventType?: string;
  title: string;
  body?: string;
  at: string;
}

/** Short relative time, e.g. "3h ago", "2d ago". */
function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function absolute(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Per-event-type visual: a lucide icon + a tint token. Keyed on the raw
 * lead_activity.type (call / reply / page_view / saved_listing / status_changed …)
 * with sensible fallbacks for unseen types. Calls split into placed / missed /
 * completed by the recorded outcome.
 */
function activityVisual(eventType: string | undefined, detail?: Record<string, unknown>): { icon: LucideIcon; color: string } {
  const t = (eventType ?? "").toLowerCase();
  const outcome = String(detail?.call_successful ?? "").toLowerCase();

  if (t === "call" || t.startsWith("call_")) {
    if (t.includes("miss") || outcome.includes("no-answer") || outcome.includes("no_answer") || outcome === "missed") {
      return { icon: PhoneMissed, color: "var(--red)" };
    }
    if (t.includes("complete") || outcome === "success" || outcome === "completed") {
      return { icon: Phone, color: "var(--accent)" };
    }
    if (outcome.includes("fail") || outcome.includes("error")) {
      return { icon: PhoneOff, color: "var(--red)" };
    }
    return { icon: Phone, color: "var(--accent)" };
  }
  if (t === "reply" || t === "inbound") return { icon: MessageSquare, color: "var(--blue)" };
  if (t.startsWith("status") || t.includes("status_change") || t === "moved") return { icon: ArrowRightLeft, color: "var(--accent)" };
  if (t.startsWith("email_click")) return { icon: MousePointerClick, color: "var(--amber)" };
  if (t.startsWith("email_open") || t === "email") return { icon: Mail, color: "var(--amber)" };
  if (t === "page_view" || t === "pages_viewed") return { icon: Eye, color: "var(--muted)" };
  if (t === "saved_listing" || t === "saved") return { icon: Bookmark, color: "var(--accent)" };
  if (t === "visit") return { icon: MapPin, color: "var(--blue)" };
  if (t === "chatbot") return { icon: Bot, color: "var(--accent)" };
  if (t === "import" || t === "typeform" || t === "public_form") return { icon: FileInput, color: "var(--muted)" };
  if (t === "review_accept" || t.includes("gate")) return { icon: ShieldCheck, color: "var(--amber)" };
  if (t === "done" || t === "complete" || t === "booked") return { icon: t === "booked" ? CalendarCheck : CheckCircle2, color: "var(--positive)" };
  return { icon: ActivityIcon, color: "var(--muted)" };
}

/** Build a "before → after" suffix for status-change rows when detail carries it. */
function statusTransition(detail?: Record<string, unknown>): string | undefined {
  const from = detail?.from ?? detail?.before ?? detail?.previous;
  const to = detail?.to ?? detail?.after ?? detail?.status;
  if (typeof to === "string" && to) {
    const fromLabel = typeof from === "string" && from ? `${from.replace(/_/g, " ")} → ` : "";
    return `${fromLabel}${to.replace(/_/g, " ")}`;
  }
  return undefined;
}

/** Merge messages + lead activity into a single reverse-chron timeline. */
export function mergeTimeline(messages: Message[], activity: LeadActivity[]): TimelineItem[] {
  const items: TimelineItem[] = [];

  for (const m of messages) {
    const meta = channelMeta(m.channel);
    const verb = m.direction === "inbound" ? "Inbound" : "Outbound";
    items.push({
      id: `m:${m.id}`,
      kind: "message",
      channel: m.channel,
      direction: m.direction,
      title: m.subject || `${verb} ${meta.label.toLowerCase()}`,
      body: m.body ?? undefined,
      at: m.created_at,
    });
  }

  for (const a of activity) {
    const detail = a.detail ?? {};
    const detailText =
      typeof detail.text === "string"
        ? (detail.text as string)
        : typeof detail.body === "string"
          ? (detail.body as string)
          : typeof detail.summary === "string"
            ? (detail.summary as string)
            : typeof detail.title === "string"
              ? (detail.title as string)
              : statusTransition(detail);
    items.push({
      id: `a:${a.id}`,
      kind: "activity",
      eventType: a.type,
      title: a.type.replace(/_/g, " "),
      body: detailText,
      at: a.occurred_at,
    });
  }

  items.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
  return items;
}

/**
 * Reverse-chron timeline grouped by day. Each row carries a per-event-type icon
 * (calls split into placed / missed / completed, status changes show before→after,
 * behavior events get their own glyphs); inbound rows keep a green left border.
 * Presentational — no client hooks required.
 */
export function ActivityTimeline({ items }: { items: TimelineItem[] }) {
  if (!items || items.length === 0) {
    return <div className="empty">No activity yet.</div>;
  }

  // Group consecutive (already-sorted desc) items by calendar day.
  const groups: { day: string; rows: TimelineItem[] }[] = [];
  for (const it of items) {
    const day = dayKey(it.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(it);
    else groups.push({ day, rows: [it] });
  }

  return (
    <div className="timeline">
      {groups.map((g) => (
        <div key={g.day} className="timeline-group">
          <div className="timeline-day">{g.day}</div>
          {g.rows.map((it) => {
            let Icon: LucideIcon;
            let color: string;
            if (it.kind === "message") {
              const meta = channelMeta(it.channel);
              Icon = meta.icon;
              color = meta.colorVar;
            } else {
              const v = activityVisual(it.eventType);
              Icon = v.icon;
              color = v.color;
            }
            return (
              <div
                key={it.id}
                className={`timeline-item${it.direction === "inbound" ? " inbound" : ""}`}
              >
                <span className="timeline-dot" style={{ color, background: color }} aria-hidden="true">
                  <Icon size={11} />
                </span>
                <div className="timeline-body">
                  <div className="row-between gap-8">
                    <span className="timeline-title">{it.title}</span>
                    <span className="mono tnum timeline-time" title={absolute(it.at)}>
                      {relativeTime(it.at)}
                    </span>
                  </div>
                  {it.body && <div className="timeline-text">{it.body}</div>}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
