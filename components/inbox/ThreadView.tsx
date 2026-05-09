"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight, ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/ui/primitives";
import { ReplyComposer } from "@/components/inbox/ReplyComposer";
import { channelMeta } from "@/lib/channels";
import type { Channel } from "@/lib/types";
import type { InboxThread } from "@/components/inbox/ConversationList";

/* ==========================================================================
   ThreadView — right pane. Renders the conversation as timestamped message
   bubbles (msg-bubble + msg-in/out) with a sender label, then the sticky
   ReplyComposer. Outgoing replies are appended optimistically by the parent.
   ========================================================================== */

export interface ThreadBubble {
  id: string;
  direction: "inbound" | "outbound";
  sender: string;
  body: string;
  channel: Channel | "chat";
  at: string;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { hour: "numeric", minute: "2-digit", month: "short", day: "numeric" });
}

export function ThreadView({
  thread,
  bubbles,
  onSend,
}: {
  thread: InboxThread | null;
  bubbles: ThreadBubble[];
  onSend: (text: string, channel: Channel) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [bubbles.length, thread?.id]);

  if (!thread) {
    return (
      <div className="thread-view thread-empty">
        <EmptyState
          icon={<ArrowUpRight size={18} />}
          title="No conversation selected"
          desc="Pick a conversation on the left to read the full thread and reply."
        />
      </div>
    );
  }

  // The chat widget runs on var(--accent); lead replies use the channel's color.
  const replyChannels: Channel[] = thread.channel === "chat" ? ["text"] : [thread.channel];
  const defaultChannel: Channel = thread.channel === "chat" ? "text" : thread.channel;
  const cm = thread.channel === "chat" ? { label: "Website chat" } : channelMeta(thread.channel);

  return (
    <div className="thread-view">
      <header className="thread-head">
        <div style={{ minWidth: 0 }}>
          <div className="thread-title">{thread.title}</div>
          <div className="thread-sub cell-sub">{cm.label}</div>
        </div>
        {thread.leadId && (
          <Link href={`/leads/${thread.leadId}`} className="btn btn-ghost btn-sm focus-ring" style={{ textDecoration: "none" }}>
            Open lead <ExternalLink size={13} />
          </Link>
        )}
      </header>

      <div className="thread-body" ref={scrollRef}>
        {bubbles.length === 0 ? (
          <EmptyState label="No messages in this thread yet." />
        ) : (
          bubbles.map((b) => (
            <div key={b.id} className={`thread-msg ${b.direction === "outbound" ? "out" : "in"}`}>
              <div className={`msg-bubble ${b.direction === "outbound" ? "msg-out" : "msg-in"}`}>{b.body}</div>
              <div className="msg-time">
                {b.sender} · {fmtTime(b.at)}
              </div>
            </div>
          ))
        )}
      </div>

      <ReplyComposer channel={defaultChannel} channels={replyChannels} onSend={onSend} />
    </div>
  );
}
