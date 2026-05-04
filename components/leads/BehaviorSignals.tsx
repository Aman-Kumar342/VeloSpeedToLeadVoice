import { Bookmark, Eye, MapPin, Clock } from "lucide-react";
import type { Lead } from "@/lib/types";

/** Short relative time, e.g. "3h ago", "2d ago". */
function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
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

/**
 * Inline behavior chips for a lead — only the signals that fired show up, so a
 * fresh lead renders nothing rather than a row of zeros.
 */
export function BehaviorSignals({
  lead,
}: {
  lead: Pick<Lead, "saved_listings" | "pages_viewed" | "visits" | "last_activity_at">;
}) {
  const chips: { key: string; icon: typeof Bookmark; text: string; title: string }[] = [];

  if (lead.saved_listings > 0) {
    chips.push({
      key: "saved",
      icon: Bookmark,
      text: String(lead.saved_listings),
      title: `${lead.saved_listings} saved listing${lead.saved_listings > 1 ? "s" : ""}`,
    });
  }
  if (lead.pages_viewed > 0) {
    chips.push({
      key: "pages",
      icon: Eye,
      text: String(lead.pages_viewed),
      title: `${lead.pages_viewed} pages viewed`,
    });
  }
  if (lead.visits > 0) {
    chips.push({
      key: "visits",
      icon: MapPin,
      text: String(lead.visits),
      title: `${lead.visits} visit${lead.visits > 1 ? "s" : ""}`,
    });
  }
  if (lead.last_activity_at) {
    chips.push({
      key: "activity",
      icon: Clock,
      text: relativeTime(lead.last_activity_at),
      title: `Last active ${new Date(lead.last_activity_at).toLocaleString()}`,
    });
  }

  if (chips.length === 0) return null;

  return (
    <span className="row gap-6">
      {chips.map(({ key, icon: Icon, text, title }) => (
        <span key={key} className="badge behavior-chip" title={title}>
          <Icon size={12} />
          <span className="mono tnum">{text}</span>
        </span>
      ))}
    </span>
  );
}
