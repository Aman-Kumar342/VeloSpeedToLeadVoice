"use client";

import { ChevronsUpDown, Check, Plus } from "lucide-react";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { setActiveOrg } from "@/app/actions";
import type { Organization } from "@/lib/types";

function orgLabel(o: Organization): string {
  return o.business_name || o.name || "Untitled";
}

/**
 * Compact org switcher for the topbar: avatar + name + chevron,
 * powered by the shared Dropdown. Selecting an org submits a form
 * bound to the setActiveOrg server action (which revalidates +
 * redirects), so each row is a real submit `.menu-item`.
 */
export function OrgSwitcher({
  orgs,
  active,
}: {
  orgs: Organization[];
  active: Organization | null;
}) {
  const label = active ? orgLabel(active) : "No business";
  const initial = (label || "?").slice(0, 1).toUpperCase();

  return (
    <Dropdown
      align="left"
      className="org-switcher"
      trigger={
        <button type="button" className="org-switcher-btn" aria-haspopup="menu">
          <span className="org-switcher-av">{initial}</span>
          <span className="org-switcher-name">{label}</span>
          <ChevronsUpDown size={14} className="org-switcher-chev" />
        </button>
      }
    >
      <span className="menu-label eyebrow">Businesses</span>
      {orgs.map((o) => {
        const isActive = active?.id === o.id;
        return (
          <form key={o.id} action={setActiveOrg.bind(null, o.id)}>
            <button type="submit" className="menu-item" role="menuitem" tabIndex={-1}>
              <span className="org-switcher-av sm">
                {(orgLabel(o) || "?").slice(0, 1).toUpperCase()}
              </span>
              <span className="org-switcher-row">
                <span className="org-switcher-row-name">{orgLabel(o)}</span>
                {isActive && <Check size={14} className="text-accent" />}
              </span>
            </button>
          </form>
        );
      })}
      <div className="menu-divider" />
      <MenuItem icon={<Plus size={14} />} label="New business" href="/onboarding" />
    </Dropdown>
  );
}
