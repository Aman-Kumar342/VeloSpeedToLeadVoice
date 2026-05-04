"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bookmark, Check } from "lucide-react";
import { SMART_FILTERS, DAILY_WORK_ORDER } from "@/lib/concierge";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";

/* ==========================================================================
   SmartFilterRail — the daily work-order queue list with a SavedViews
   dropdown in the header. A saved view bundles {filterKey, sortBy, groupBy,
   density}: selecting one writes the table-layout prefs into the same
   localStorage keys LeadsTable reads, then navigates to the filter so the
   queue + layout restore together. Each filter row is a keyboard-reachable
   nav-item with a live count badge (the active row is highlighted).
   ========================================================================== */

interface SavedView {
  key: string;
  label: string;
  filterKey: string;
  sortBy: "due" | "intent" | "recent";
  groupBy: "none" | "status" | "intent" | "owner" | "due";
  density: "compact" | "cozy";
}

const SAVED_VIEWS: SavedView[] = [
  { key: "daily", label: "Daily", filterKey: DAILY_WORK_ORDER[0], sortBy: "due", groupBy: "none", density: "cozy" },
  { key: "hot", label: "Hot only", filterKey: "pla_active", sortBy: "intent", groupBy: "intent", density: "cozy" },
  { key: "overdue", label: "Overdue", filterKey: "nudge_needed", sortBy: "due", groupBy: "due", density: "compact" },
  { key: "mine", label: "My assigned", filterKey: "conversations", sortBy: "recent", groupBy: "owner", density: "cozy" },
];

export function SmartFilterRail({ counts, active }: { counts: Record<string, number>; active: string }) {
  const router = useRouter();

  function applyView(v: SavedView) {
    try {
      localStorage.setItem("queue-sortby", v.sortBy);
      localStorage.setItem("queue-groupby", v.groupBy);
      localStorage.setItem("queue-density", v.density);
    } catch {
      /* ignore */
    }
    router.push(`/console?f=${v.filterKey}`);
  }

  const activeView = SAVED_VIEWS.find((v) => v.filterKey === active);

  return (
    <div className="col gap-8">
      <div className="row-between">
        <span className="eyebrow">Saved views</span>
        <Dropdown
          align="right"
          trigger={
            <button type="button" className="btn btn-ghost btn-sm focus-ring">
              <Bookmark size={13} /> {activeView?.label ?? "Views"}
            </button>
          }
        >
          <div className="menu-label eyebrow">Saved views</div>
          {SAVED_VIEWS.map((v) => (
            <MenuItem
              key={v.key}
              icon={
                v.filterKey === active ? <Check size={13} /> : <span style={{ width: 13, display: "inline-block" }} />
              }
              label={
                <span className="row-between" style={{ width: "100%" }}>
                  <span>{v.label}</span>
                  <span className="cell-sub mono tnum">{counts[v.filterKey] ?? 0}</span>
                </span>
              }
              onClick={() => applyView(v)}
            />
          ))}
        </Dropdown>
      </div>

      <nav className="col gap-6" aria-label="Smart filters">
        {DAILY_WORK_ORDER.map((key) => {
          const f = SMART_FILTERS.find((sf) => sf.key === key);
          if (!f) return null;
          const count = counts[f.key] ?? 0;
          const isActive = active === f.key;
          return (
            <Link
              key={f.key}
              href={`/console?f=${f.key}`}
              className={`nav-item focus-ring${isActive ? " active" : ""}`}
              aria-current={isActive ? "page" : undefined}
            >
              {f.label}
              <span className="nav-count">{count}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
