"use client";

import { MoreHorizontal, Archive, Clock, UserPlus, CheckCircle2, MessageCircle } from "lucide-react";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { channelMeta } from "@/lib/channels";
import type { Channel } from "@/lib/types";

/* ==========================================================================
   Shared inbox thread model — a normalised view over both data sources:
     - chat_conversations (website live chats)
     - inbound messages    (lead replies on text/email/voice)
   Defined here so ConversationList, ThreadView and InboxTwoPane share it.
   ========================================================================== */

export type ThreadKind = "chat" | "message";

export interface InboxThread {
  /** stable composite key, e.g. "chat:<id>" / "msg:<id>" */
  id: string;
  kind: ThreadKind;
  /** underlying row id (conversation id or message id) */
  sourceId: string;
  leadId: string | null;
  title: string;
  snippet: string;
  channel: Channel | "chat";
  at: string;
  unread: boolean;
  assignedToMe: boolean;
}

export interface ConversationActions {
  onArchive: (t: InboxThread) => void;
  onSnooze: (t: InboxThread) => void;
  onAssign: (t: InboxThread) => void;
  onResolve: (t: InboxThread) => void;
}

function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

function ChannelIcon({ channel }: { channel: Channel | "chat" }) {
  if (channel === "chat") {
    return <MessageCircle size={15} style={{ color: "var(--accent)", flexShrink: 0 }} aria-hidden />;
  }
  const cm = channelMeta(channel);
  const Icon = cm.icon;
  return <Icon size={15} style={{ color: cm.colorVar, flexShrink: 0 }} aria-hidden />;
}

export function ConversationList({
  threads,
  selectedId,
  onSelect,
  actions,
}: {
  threads: InboxThread[];
  selectedId: string | null;
  onSelect: (t: InboxThread) => void;
  actions: ConversationActions;
}) {
  return (
    <ul className="conv-list" role="listbox" aria-label="Conversations">
      {threads.map((t) => {
        const selected = t.id === selectedId;
        return (
          <li
            key={t.id}
            role="option"
            aria-selected={selected}
            tabIndex={0}
            className={`conv-item${selected ? " selected" : ""}${t.unread ? " unread" : ""}`}
            onClick={() => onSelect(t)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(t);
              }
            }}
          >
            <span className="conv-lead">
              {t.unread && <span className="conv-unread-dot" aria-label="Unread" />}
              <ChannelIcon channel={t.channel} />
            </span>
            <span className="conv-main">
              <span className="conv-row1">
                <span className="conv-title">{t.title}</span>
                <span className="conv-time cell-sub">{relativeTime(t.at)}</span>
              </span>
              <span className="conv-snippet">{t.snippet}</span>
            </span>
            <span className="conv-actions row-actions" onClick={(e) => e.stopPropagation()}>
              <Dropdown
                align="right"
                trigger={
                  <button type="button" className="btn btn-ghost btn-icon btn-sm focus-ring" aria-label="Conversation actions">
                    <MoreHorizontal size={15} />
                  </button>
                }
              >
                <MenuItem icon={<CheckCircle2 size={13} />} label="Resolve" onClick={() => actions.onResolve(t)} />
                <MenuItem icon={<UserPlus size={13} />} label="Assign to me" onClick={() => actions.onAssign(t)} />
                <MenuItem icon={<Clock size={13} />} label="Snooze 4h" onClick={() => actions.onSnooze(t)} />
                <div className="menu-divider" />
                <MenuItem icon={<Archive size={13} />} label="Archive" danger onClick={() => actions.onArchive(t)} />
              </Dropdown>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
