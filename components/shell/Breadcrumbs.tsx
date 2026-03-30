"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { breadcrumbLabel } from "@/components/shell/nav";

/**
 * Topbar breadcrumb trail. Renders nothing for top-level routes
 * (single segment) — those show the page title instead. For nested
 * routes (e.g. /leads/[id]) shows `<Section> / <current>`.
 */
export function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  // top-level (or root) — no breadcrumbs
  if (segments.length <= 1) return null;

  const rootHref = "/" + segments[0];
  const rootLabel = breadcrumbLabel(rootHref);
  const last = segments[segments.length - 1];
  const currentLabel = decodeURIComponent(last);

  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <Link href={rootHref} className="crumb-link">
        {rootLabel}
      </Link>
      <ChevronRight size={13} className="crumb-sep" />
      <span className="crumb-current" aria-current="page">
        {currentLabel}
      </span>
    </nav>
  );
}
