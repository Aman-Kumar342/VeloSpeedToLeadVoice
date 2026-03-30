import {
  LayoutDashboard,
  ListChecks,
  PhoneCall,
  KanbanSquare,
  Inbox,
  CheckCircle,
  Workflow,
  BarChart3,
  Megaphone,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type NavGroupKey = "work" | "pipeline" | "insights" | "setup";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  group: NavGroupKey;
}

export interface NavGroup {
  key: NavGroupKey;
  label: string;
  items: NavItem[];
}

export const NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard, group: "work" },
  { href: "/console", label: "Console", icon: ListChecks, group: "work" },
  { href: "/leads", label: "Leads", icon: PhoneCall, group: "work" },
  { href: "/inbox", label: "Inbox", icon: Inbox, group: "work" },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare, group: "pipeline" },
  { href: "/gates", label: "Gates", icon: CheckCircle, group: "pipeline" },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone, group: "pipeline" },
  { href: "/metrics", label: "Metrics", icon: BarChart3, group: "insights" },
  { href: "/sequences", label: "Automations", icon: Workflow, group: "insights" },
  { href: "/settings", label: "Settings", icon: Settings, group: "setup" },
];

export const NAV_GROUPS: NavGroup[] = [
  { key: "work", label: "Work", items: NAV.filter((n) => n.group === "work") },
  { key: "pipeline", label: "Pipeline", items: NAV.filter((n) => n.group === "pipeline") },
  { key: "insights", label: "Insights", items: NAV.filter((n) => n.group === "insights") },
  { key: "setup", label: "Setup", items: NAV.filter((n) => n.group === "setup") },
];

export function titleForPath(pathname: string): string {
  if (pathname === "/") return "Overview";
  if (pathname.startsWith("/console")) return "Operating console";
  if (pathname.startsWith("/leads")) return "Leads";
  if (pathname.startsWith("/pipeline")) return "Pipeline";
  if (pathname.startsWith("/inbox")) return "Inbox";
  if (pathname.startsWith("/gates")) return "Manual gates";
  if (pathname.startsWith("/sequences")) return "Automations";
  if (pathname.startsWith("/metrics")) return "Measurement";
  if (pathname.startsWith("/campaigns")) return "Campaigns";
  if (pathname.startsWith("/settings")) return "Settings";
  return "Velo";
}

/**
 * Top-level label for a route prefix, used by Breadcrumbs and the palette.
 * Maps the first path segment to its nav label.
 */
export function breadcrumbLabel(pathname: string): string {
  if (pathname === "/") return "Overview";
  const seg = "/" + (pathname.split("/").filter(Boolean)[0] ?? "");
  const item = NAV.find((n) => n.href !== "/" && n.href === seg);
  if (item) return item.label;
  return titleForPath(pathname);
}
