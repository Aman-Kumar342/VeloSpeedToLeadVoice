"use client";

import { Zap, LogOut } from "lucide-react";
import { NAV_GROUPS } from "@/components/shell/nav";
import { SidebarGroup } from "@/components/shell/SidebarGroup";
import { signOut } from "@/app/actions";

const DEFAULT_COLLAPSED: Record<string, boolean> = {
  work: false,
  pipeline: false,
  insights: true,
  setup: true,
};

export function Sidebar({ userEmail }: { userEmail: string }) {
  const initials = (userEmail.slice(0, 2) || "??").toUpperCase();

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">
          <Zap size={16} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="brand-name">Velo</div>
          <div className="brand-sub">speed-to-lead</div>
        </div>
      </div>

      <div className="nav-groups">
        {NAV_GROUPS.map((group) => (
          <SidebarGroup
            key={group.key}
            group={group}
            defaultCollapsed={DEFAULT_COLLAPSED[group.key] ?? false}
          />
        ))}
      </div>

      <div className="sidebar-footer">
        <div className="sb-user">
          <span className="avatar">{initials}</span>
          <span className="sb-user-email">{userEmail}</span>
          <form action={signOut}>
            <button type="submit" className="sb-logout" title="Sign out" aria-label="Sign out">
              <LogOut size={15} />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
