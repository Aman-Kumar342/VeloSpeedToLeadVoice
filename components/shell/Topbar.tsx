"use client";

import { usePathname } from "next/navigation";
import { Search, Calendar, Menu } from "lucide-react";
import { titleForPath } from "@/components/shell/nav";
import { OrgSwitcher } from "@/components/shell/OrgSwitcher";
import { Breadcrumbs } from "@/components/shell/Breadcrumbs";
import type { Organization } from "@/lib/types";

function fireEvent(name: string) {
  window.dispatchEvent(new Event(name));
}

export function Topbar({
  orgs,
  active,
}: {
  orgs: Organization[];
  active: Organization | null;
  userEmail: string;
}) {
  const pathname = usePathname();
  const title = titleForPath(pathname);
  // top-level routes (root or single segment) show the page title;
  // nested routes show breadcrumbs instead.
  const isTopLevel = pathname.split("/").filter(Boolean).length <= 1;

  return (
    <header className="topbar">
      <button
        type="button"
        className="mobile-nav-trigger btn btn-ghost btn-icon focus-ring"
        aria-label="Open navigation"
        onClick={() => fireEvent("velo:open-mnav")}
      >
        <Menu size={18} />
      </button>

      <OrgSwitcher orgs={orgs} active={active} />

      {isTopLevel ? <h1>{title}</h1> : <Breadcrumbs />}

      <span className="topbar-spacer" />

      <button
        type="button"
        className="searchbox focus-ring"
        aria-label="Search or jump to"
        onClick={() => fireEvent("velo:open-cmdk")}
      >
        <Search size={15} />
        <span className="searchbox-placeholder">Search or jump to…</span>
        <span className="kbd">⌘K</span>
      </button>

      <div className="date-pill">
        <Calendar size={14} />
        <span>Today</span>
      </div>
    </header>
  );
}
