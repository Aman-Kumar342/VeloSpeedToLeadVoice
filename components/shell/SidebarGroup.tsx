"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import type { NavGroup } from "@/components/shell/nav";

function isItemActive(href: string, pathname: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/**
 * Collapsible nav section. Persists collapse state to
 * localStorage key `navgroup:<key>`. Renders items as `.nav-item`
 * with active state from usePathname and focus-visible rings.
 */
export function SidebarGroup({
  group,
  defaultCollapsed = false,
  onNavigate,
}: {
  group: NavGroup;
  defaultCollapsed?: boolean;
  /** fired when an item link is clicked (e.g. close a mobile sheet) */
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  const storageKey = `navgroup:${group.key}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved != null) setCollapsed(saved === "1");
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  function toggle() {
    setCollapsed((c) => {
      const next = !c;
      try {
        window.localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  return (
    <nav className={`nav-section${collapsed ? " collapsed" : ""}`}>
      <button
        type="button"
        className="nav-section-head focus-ring"
        onClick={toggle}
        aria-expanded={!collapsed}
      >
        <span className="nav-label" style={{ padding: 0 }}>
          {group.label}
        </span>
        <ChevronDown size={14} className="nav-section-chev" />
      </button>
      {group.items.map((item) => {
        const Icon = item.icon;
        const active = isItemActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-item${active ? " active" : ""}`}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
          >
            <Icon size={16} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
