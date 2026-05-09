import { getActiveOrg, getInbox } from "@/lib/orgs";
import type { ChatConversation, Message } from "@/lib/types";
import { PageHeader } from "@/components/ui/primitives";
import { InboxTwoPane } from "@/components/inbox/InboxTwoPane";

// The inbox queries may join a lead name / snippet onto the base rows.
type InboxMessage = Message & { lead_name?: string | null };
type InboxConversation = ChatConversation & { lead_name?: string | null; snippet?: string | null };

export default async function InboxPage() {
  const org = await getActiveOrg();
  if (!org) return null;

  const { conversations, inboundMessages } = (await getInbox(org.id)) as {
    conversations: InboxConversation[];
    inboundMessages: InboxMessage[];
  };

  const open = (conversations?.length ?? 0) + (inboundMessages?.length ?? 0);

  return (
    <div className="page">
      <PageHeader title="Inbox" desc={`Replies and live chats that need a human · ${open} open`} />
      <InboxTwoPane conversations={conversations ?? []} inboundMessages={inboundMessages ?? []} />
    </div>
  );
}
