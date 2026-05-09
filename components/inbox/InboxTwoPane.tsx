"use client";

import { useMemo, useState } from "react";
import { Search, Inbox as InboxIcon, CheckCircle2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/primitives";
import { ConversationList, type InboxThread } from "@/components/inbox/ConversationList";
import { ThreadView, type ThreadBubble } from "@/components/inbox/ThreadView";
import { CHANNELS } from "@/lib/channels";
import type { Channel, ChatConversation, Message } from "@/lib/types";

/* ==========================================================================
   InboxTwoPane — the inbox surface. Normalises both data sources into a single
   InboxThread list, drives Unread / Channel filters + search, and manages local
   triage state (read / archived / snoozed) + optimistic reply bubbles.

   These are display-side actions for now (no inbox server action exists in the
   action surface), so they update local state and confirm via toast — the
   pattern the rest of the kit uses, ready to swap a server action behind.
   ========================================================================== */

type InboxMessage = Message & { lead_name?: string | null };
type InboxConversation = ChatConversation & { lead_name?: string | null; snippet?: string | null };

type ChannelFilter = "all" | Channel | "chat";

function snippetOf(text: string | null | undefined): string {
  const t = (text ?? "").trim();
  if (!t) return "No preview";
  return t.length > 100 ? `${t.slice(0, 100)}…` : t;
}

function buildThreads(
  conversations: InboxConversation[],
  inboundMessages: InboxMessage[],
): InboxThread[] {
  const threads: InboxThread[] = [];

  for (const m of inboundMessages) {
    threads.push({
      id: `msg:${m.id}`,
      kind: "message",
      sourceId: m.id,
      leadId: m.lead_id,
      title: m.lead_name || "Lead reply",
      snippet: snippetOf(m.subject || m.body),
      channel: m.channel,
      at: m.created_at,
      unread: m.read === false,
      assignedToMe: false,
    });
  }

  for (const c of conversations) {
    // a conversation is unread when nothing has been read or new chat arrived after last read
    const unread = !c.last_read_at || new Date(c.created_at).getTime() > new Date(c.last_read_at).getTime();
    threads.push({
      id: `chat:${c.id}`,
      kind: "chat",
      sourceId: c.id,
      leadId: c.lead_id,
      title: c.lead_name || "Website chat",
      snippet: snippetOf(c.snippet || c.page_url),
      channel: "chat",
      at: c.created_at,
      unread,
      assignedToMe: Boolean(c.assigned_to),
    });
  }

  threads.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  return threads;
}

export function InboxTwoPane({
  conversations,
  inboundMessages,
}: {
  conversations: InboxConversation[];
  inboundMessages: InboxMessage[];
}) {
  const toast = useToast();

  const initial = useMemo(() => buildThreads(conversations, inboundMessages), [conversations, inboundMessages]);
  const [threads, setThreads] = useState<InboxThread[]>(initial);
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // optimistic outgoing replies keyed by thread id
  const [replies, setReplies] = useState<Record<string, ThreadBubble[]>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return threads.filter((t) => {
      if (unreadOnly && !t.unread) return false;
      if (channel !== "all" && t.channel !== channel) return false;
      if (q && !(`${t.title} ${t.snippet}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [threads, query, unreadOnly, channel]);

  // derive from the full list so an open thread stays readable even when a
  // filter (e.g. Unread, after we mark it read) would hide it from the list.
  const selected = threads.find((t) => t.id === selectedId) ?? null;
  const unreadCount = threads.filter((t) => t.unread).length;

  function markRead(id: string) {
    setThreads((list) => list.map((t) => (t.id === id ? { ...t, unread: false } : t)));
  }

  function selectThread(t: InboxThread) {
    setSelectedId(t.id);
    if (t.unread) markRead(t.id);
  }

  function removeThread(id: string) {
    setThreads((list) => list.filter((t) => t.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  const actions = {
    onArchive: (t: InboxThread) => {
      removeThread(t.id);
      toast({ type: "success", message: "Conversation archived." });
    },
    onResolve: (t: InboxThread) => {
      removeThread(t.id);
      toast({ type: "success", message: "Marked as resolved." });
    },
    onSnooze: (t: InboxThread) => {
      removeThread(t.id);
      toast({ type: "info", message: "Snoozed for 4 hours." });
    },
    onAssign: (t: InboxThread) => {
      setThreads((list) => list.map((x) => (x.id === t.id ? { ...x, assignedToMe: true, unread: false } : x)));
      toast({ type: "success", message: "Assigned to you." });
    },
  };

  function bubblesFor(t: InboxThread): ThreadBubble[] {
    const inbound: ThreadBubble = {
      id: `${t.id}:inbound`,
      direction: "inbound",
      sender: t.title,
      body: t.snippet,
      channel: t.channel,
      at: t.at,
    };
    return [inbound, ...(replies[t.id] ?? [])];
  }

  function handleSend(text: string, ch: Channel) {
    if (!selected) return;
    const bubble: ThreadBubble = {
      id: `${selected.id}:out:${Date.now()}`,
      direction: "outbound",
      sender: "You",
      body: text,
      channel: ch,
      at: new Date().toISOString(),
    };
    setReplies((r) => ({ ...r, [selected.id]: [...(r[selected.id] ?? []), bubble] }));
    toast({ type: "success", message: `Reply sent via ${CHANNELS[ch]?.label ?? ch}.` });
  }

  const channelOptions: { key: ChannelFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "text", label: "Text" },
    { key: "email", label: "Email" },
    { key: "voice", label: "Voice" },
    { key: "chat", label: "Chat" },
  ];

  const totalCleared = threads.length === 0;

  return (
    <div className="inbox-2pane card">
      <style>{INBOX_CSS}</style>
      {/* Left pane: filters + list */}
      <div className="inbox-left">
        <div className="inbox-toolbar">
          <div className="inbox-search">
            <Search size={14} className="inbox-search-ico" aria-hidden />
            <input
              className="input inbox-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations…"
              aria-label="Search conversations"
            />
          </div>
          <div className="inbox-filters">
            <button
              type="button"
              className={`chip${unreadOnly ? " active" : ""} focus-ring`}
              aria-pressed={unreadOnly}
              onClick={() => setUnreadOnly((v) => !v)}
            >
              Unread{unreadCount > 0 && <span className="bulk-count mono">{unreadCount}</span>}
            </button>
            <div className="seg-tabs" role="tablist" aria-label="Channel filter">
              {channelOptions.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  role="tab"
                  aria-selected={channel === o.key}
                  className={`seg-tab${channel === o.key ? " active" : ""} focus-ring`}
                  onClick={() => setChannel(o.key)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="inbox-list-scroll">
          {filtered.length === 0 ? (
            <div className="card-body">
              {totalCleared ? (
                <EmptyState
                  clear
                  icon={<CheckCircle2 size={18} />}
                  title="Inbox zero"
                  desc="You've worked through every conversation. New inbound replies and live chats will land here."
                />
              ) : (
                <EmptyState
                  icon={<InboxIcon size={16} />}
                  title="Nothing matches"
                  desc="No conversations match the current filters. Try clearing Unread or the channel filter."
                />
              )}
            </div>
          ) : (
            <ConversationList threads={filtered} selectedId={selectedId} onSelect={selectThread} actions={actions} />
          )}
        </div>
      </div>

      {/* Right pane: thread */}
      <div className="inbox-right">
        <ThreadView thread={selected} bubbles={selected ? bubblesFor(selected) : []} onSend={handleSend} />
      </div>
    </div>
  );
}

/* Inbox-only layout. Scoped here (additive, reuses tokens) so the shared
   globals.css stays untouched; message/typing classes already live there. */
const INBOX_CSS = `
.inbox-2pane{display:grid;grid-template-columns:minmax(280px,360px) 1fr;height:calc(100vh - 190px);min-height:480px;padding:0;overflow:hidden}
.inbox-left{display:flex;flex-direction:column;min-width:0;border-right:1px solid var(--border);overflow:hidden}
.inbox-right{display:flex;flex-direction:column;min-width:0;overflow:hidden}
.inbox-toolbar{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-bottom:1px solid var(--border);flex:0 0 auto}
.inbox-search{position:relative;display:flex;align-items:center}
.inbox-search-ico{position:absolute;left:11px;color:var(--faint);pointer-events:none}
.inbox-search-input{width:100%;padding-left:32px}
.inbox-filters{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.inbox-filters .chip .bulk-count{margin-left:6px;padding:0 5px;border-radius:99px;background:var(--accent-soft);color:var(--accent-strong);font-size:10.5px}
.inbox-list-scroll{flex:1;overflow-y:auto}
.conv-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.conv-item{display:flex;align-items:flex-start;gap:10px;padding:11px 14px;border-bottom:1px solid var(--border);cursor:pointer;transition:background var(--duration-fast) var(--ease);position:relative}
.conv-item:hover{background:var(--surface-2)}
.conv-item.selected{background:var(--accent-soft);box-shadow:inset 3px 0 0 var(--accent)}
.conv-item:focus-visible{outline:none;background:var(--surface-2);box-shadow:inset 0 0 0 2px var(--accent-soft)}
.conv-lead{display:flex;align-items:center;gap:6px;flex:0 0 auto;margin-top:2px}
.conv-unread-dot{width:7px;height:7px;border-radius:50%;background:var(--accent);flex:0 0 auto}
.conv-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.conv-row1{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.conv-title{font-size:13px;font-weight:500;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.conv-item.unread .conv-title{font-weight:650}
.conv-time{flex:0 0 auto;font-size:11px}
.conv-snippet{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.conv-actions{flex:0 0 auto}
.thread-view{display:flex;flex-direction:column;height:100%;min-height:0}
.thread-empty{align-items:center;justify-content:center}
.thread-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 18px;border-bottom:1px solid var(--border);flex:0 0 auto}
.thread-title{font-size:14px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.thread-sub{font-size:11.5px;margin-top:1px}
.thread-body{flex:1;min-height:0;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:12px;background:var(--surface-2)}
.thread-msg{display:flex;flex-direction:column;max-width:80%}
.thread-msg.in{align-self:flex-start;align-items:flex-start}
.thread-msg.out{align-self:flex-end;align-items:flex-end}
.thread-msg .msg-bubble{white-space:pre-wrap;word-break:break-word}
.reply-composer{flex:0 0 auto;display:flex;flex-direction:column;gap:8px;padding:12px 16px;border-top:1px solid var(--border);background:var(--surface);position:sticky;bottom:0}
.reply-composer-input{min-height:54px}
.reply-composer-bar{display:flex;align-items:flex-end;justify-content:space-between;gap:10px}
.reply-composer-channel{display:flex;flex-direction:column;gap:4px}
.reply-composer-channel .select{height:32px;padding:0 28px 0 10px;font-size:12.5px}
@media (max-width:860px){
  .inbox-2pane{grid-template-columns:1fr;height:auto;min-height:0}
  .inbox-left{border-right:none;border-bottom:1px solid var(--border)}
  .inbox-list-scroll{max-height:46vh}
  .thread-body{min-height:240px}
}
`;
