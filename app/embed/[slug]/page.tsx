import { notFound } from "next/navigation";
import { getOrgBySlug } from "@/lib/db";
import ChatPanel from "@/components/widget/ChatPanel";

export const dynamic = "force-dynamic";

export default async function EmbedPage({ params }: { params: { slug: string } }) {
  const org = await getOrgBySlug(params.slug);
  if (!org) notFound();

  return (
    <ChatPanel
      slug={org.slug}
      agentName={org.widget_agent_name || "Velo Assistant"}
      greeting={org.widget_greeting || "Hi! 👋 Looking for a home? Ask me anything or book a tour."}
      businessName={org.business_name || org.name}
    />
  );
}
