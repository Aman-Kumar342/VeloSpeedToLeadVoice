"use client";

import { useCallback, useEffect, useState } from "react";
import { Zap, X } from "lucide-react";
import { NAV_GROUPS } from "@/components/shell/nav";
import { SidebarGroup } from "@/components/shell/SidebarGroup";
import { OrgSwitcher } from "@/components/shell/OrgSwitcher";
import type { Organization } from "@/lib/types";

const DEFAULT_COLLAPSED: Record<string, boolean> = {
  work: false,
  pipeline: false,
  insights: true,
  setup: true,
};

/**
 * Mobile (<860px) left sheet drawer with the grouped nav + org switcher.
 * Opens on the window event `velo:open-mnav`; closes on overlay click,
 * Esc, or item navigation.
 */
export function MobileNav({
  orgs,
  active,
}: {
  orgs: Organization[];
  active: Organization | null;
}) {
  const [open, setOpen] = useState(false);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    function onOpen() {
      setOpen(true);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("velo:open-mnav", onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("velo:open-mnav", onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!open) return null;

  return (
    <>
      <div className="drawer-overlay mnav-overlay" onClick={close} />
      <div className="mnav" role="dialog" aria-modal="true" aria-label="Navigation">
        <div className="brand" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="brand-mark">
              <Zap size={16} />
            </span>
            <span>
              <span className="brand-name" style={{ display: "block" }}>
                Velo
              </span>
              <span className="brand-sub">speed-to-lead</span>
            </span>
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-icon focus-ring"
            onClick={close}
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>

        <OrgSwitcher orgs={orgs} active={active} />

        <div className="nav-groups" style={{ marginTop: 8 }}>
          {NAV_GROUPS.map((group) => (
            <SidebarGroup
              key={group.key}
              group={group}
              defaultCollapsed={DEFAULT_COLLAPSED[group.key] ?? false}
              onNavigate={close}
            />
          ))}
        </div>
      </div>
    </>
  );
}
