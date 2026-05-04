import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusDot } from "@/components/ui/primitives";
import { channelMeta } from "@/lib/channels";
import type { Channel } from "@/lib/types";

export interface AgentActivityItem {
  id: string;
  agent: string;
  text: string;
  at: string;
  channel?: Channel;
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
  return `${days}d ago`;
}

/**
 * Live agent activity feed — one row per recent action by a virtual agent
 * (Qualifier / Nurturer / Closer / Reactivator). Pulsing live dot, channel-tinted.
 * Truncates to `limit` rows (default 8) and shows a "View all" link when more
 * activity exists.
 */
export function AgentActivityFeed({
  items,
  limit = 8,
  viewAllHref = "/leads",
}: {
  items: AgentActivityItem[];
  limit?: number;
  viewAllHref?: string;
}) {
  if (!items || items.length === 0) {
    return <div className="empty">No agent activity yet.</div>;
  }

  const shown = items.slice(0, limit);
  const more = items.length - shown.length;

  return (
    <div className="stack gap-8">
      {shown.map((it) => {
        const color = it.channel ? channelMeta(it.channel).colorVar : undefined;
        return (
          <div key={it.id} className="sumitem">
            <StatusDot status="live" pulse />
            <div className="col" style={{ minWidth: 0, flex: 1 }}>
              <div className="row-between gap-8">
                <span className="sum-label" style={color ? { color } : undefined}>
                  {it.agent}
                </span>
                <span className="mono tnum sum-text" title={new Date(it.at).toLocaleString()}>
                  {relativeTime(it.at)}
                </span>
              </div>
              <div className="sum-text">{it.text}</div>
            </div>
          </div>
        );
      })}
      {more > 0 && (
        <Link href={viewAllHref} className="link row gap-6" style={{ fontSize: 12.5, marginTop: 2 }}>
          View all activity ({more} more) <ArrowRight size={13} />
        </Link>
      )}
    </div>
  );
}
