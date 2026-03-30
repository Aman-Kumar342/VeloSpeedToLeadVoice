import { redirect } from "next/navigation";
import { getUser, getMemberships, getActiveOrg } from "@/lib/orgs";
import { Sidebar } from "@/components/shell/Sidebar";
import { Topbar } from "@/components/shell/Topbar";
import { MobileNav } from "@/components/shell/MobileNav";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { ToastProvider } from "@/components/ui/Toast";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect("/login");

  const orgs = await getMemberships();
  if (orgs.length === 0) redirect("/onboarding");

  const active = await getActiveOrg(orgs);
  const userEmail = user.email ?? "";

  return (
    <ToastProvider>
      <div className="app-shell">
        <Sidebar userEmail={userEmail} />
        <div className="main-col">
          <Topbar orgs={orgs} active={active} userEmail={userEmail} />
          <main>{children}</main>
        </div>
      </div>
      <MobileNav orgs={orgs} active={active} />
      <CommandPalette />
    </ToastProvider>
  );
}
