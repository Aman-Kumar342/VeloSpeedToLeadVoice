"use client";

import { useEffect, useRef, useState } from "react";
import { X, Send, CalendarCheck, Home, BedDouble, Bath } from "lucide-react";
import { StatusDot } from "@/components/ui/primitives";

type Role = "user" | "assistant" | "system";

type PropertyCardData = {
  title: string;
  price?: string | number | null;
  beds?: number | null;
  baths?: number | null;
  city?: string | null;
  image_url?: string | null;
  url?: string | null;
};

type SlotData = { start: string; label: string };

type MsgProps = {
  property?: PropertyCardData;
  properties?: PropertyCardData[];
  slots?: SlotData[];
};

type ChatMsg = { role: Role; content: string; props?: MsgProps; at: string };

const QUICK_REPLIES = ["Book a tour", "Is it still available?", "Price & financing"];

function nowISO(): string {
  return new Date().toISOString();
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function closeWidget() {
  try {
    window.parent?.postMessage({ type: "velo:close" }, "*");
  } catch {
    /* not framed */
  }
}

function fmtPrice(p?: string | number | null): string | null {
  if (p === null || p === undefined || p === "") return null;
  const n = typeof p === "number" ? p : Number(String(p).replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return typeof p === "string" ? p : null;
  return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function PropertyCard({ data }: { data: PropertyCardData }) {
  const price = fmtPrice(data.price);
  const body = (
    <div className="velo-prop">
      {data.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data.image_url} alt={data.title} className="velo-prop-img" />
      ) : (
        <div className="velo-prop-img velo-prop-noimg">
          <Home size={22} />
        </div>
      )}
      <div className="velo-prop-body">
        <div className="velo-prop-title">{data.title}</div>
        <div className="velo-prop-meta">
          {price && <span className="velo-prop-price">{price}</span>}
          {data.beds != null && (
            <span className="velo-prop-spec">
              <BedDouble size={13} /> {data.beds}
            </span>
          )}
          {data.baths != null && (
            <span className="velo-prop-spec">
              <Bath size={13} /> {data.baths}
            </span>
          )}
        </div>
        {data.city && <div className="velo-prop-city">{data.city}</div>}
      </div>
    </div>
  );
  return data.url ? (
    <a href={data.url} target="_blank" rel="noopener noreferrer" className="velo-prop-link">
      {body}
    </a>
  ) : (
    body
  );
}

function SlotPicker({ slots, onPick }: { slots: SlotData[]; onPick: (s: SlotData) => void }) {
  return (
    <div className="velo-slots">
      {slots.map((s) => (
        <button key={s.start} type="button" className="velo-slot" onClick={() => onPick(s)}>
          <CalendarCheck size={13} /> {s.label}
        </button>
      ))}
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="velo-bubble velo-bubble-a velo-typing" aria-label="Assistant is typing">
      <span className="velo-dot" />
      <span className="velo-dot" />
      <span className="velo-dot" />
    </div>
  );
}

export default function ChatPanel({
  slug,
  agentName,
  greeting,
  businessName,
}: {
  slug: string;
  agentName: string;
  greeting: string;
  businessName: string;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([
    { role: "assistant", content: greeting, at: nowISO() },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [visitorId, setVisitorId] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  // name of the human who took over (handoff). null = AI still assisting.
  const [handoffAgent, setHandoffAgent] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const showChips = messages.length <= 1 && !sending;

  // Stable visitor id, persisted per-org in localStorage.
  useEffect(() => {
    const key = "velo:vid:" + slug;
    let vid = "";
    try {
      vid = localStorage.getItem(key) || "";
      if (!vid) {
        vid =
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : "v_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem(key, vid);
      }
    } catch {
      vid = "v_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
    setVisitorId(vid);
  }, [slug]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || sending) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: message, at: nowISO() }]);
    setSending(true);
    try {
      const pageUrl =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("page") || "" : "";
      const res = await fetch("/api/chat?stream=0", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          visitor_id: visitorId,
          page_url: pageUrl,
          message,
          conversation_id: conversationId,
        }),
      });
      if (!res.ok) throw new Error("bad status " + res.status);
      const json = (await res.json()) as {
        reply?: string;
        message?: string;
        conversation_id?: string;
        booked?: boolean;
        props?: MsgProps;
        properties?: PropertyCardData[];
        slots?: SlotData[];
        agent_joined_at?: string | null;
        agent_name?: string | null;
      };
      if (json.conversation_id) setConversationId(json.conversation_id);
      // human handoff: surface the banner once an agent has joined.
      if (json.agent_joined_at && !handoffAgent) {
        setHandoffAgent(json.agent_name || agentName);
      }
      const reply = json.reply || json.message || "";
      const props: MsgProps | undefined =
        json.props || json.properties || json.slots
          ? { ...(json.props || {}), properties: json.properties, slots: json.slots }
          : undefined;
      const at = nowISO();
      const next: ChatMsg[] = [];
      if (reply) next.push({ role: "assistant", content: reply, props, at });
      else if (props) next.push({ role: "assistant", content: "", props, at });
      if (json.booked) {
        next.push({ role: "assistant", content: "✅ You're booked! Check your email for the confirmation.", at });
      }
      if (next.length === 0) next.push({ role: "assistant", content: "Got it — anything else I can help with?", at });
      setMessages((m) => [...m, ...next]);
    } catch {
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: "Sorry, I had trouble responding. Please try again in a moment.",
          at: nowISO(),
        },
      ]);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="velo-root">
      <style>{CSS}</style>

      {/* Header */}
      <header className="velo-head">
        <span className="velo-avatar" aria-hidden>
          {agentName.slice(0, 1).toUpperCase()}
        </span>
        <div className="velo-head-text">
          <div className="velo-head-name">{agentName}</div>
          <div className="velo-head-sub">
            <StatusDot status="live" pulse />
            <span>Online · {businessName}</span>
          </div>
        </div>
        <button type="button" className="velo-close" aria-label="Close chat" onClick={closeWidget}>
          <X size={18} />
        </button>
      </header>

      {/* Handoff banner — shown once a human takes over the conversation. */}
      {handoffAgent && (
        <div className="velo-handoff" role="status">
          <span className="velo-handoff-dot" aria-hidden />
          <span>{handoffAgent} is now assisting you</span>
        </div>
      )}

      {/* Messages */}
      <div className="velo-body" ref={scrollRef} role="log" aria-live="polite" aria-label="Conversation">
        {messages.map((m, i) => {
          const isUser = m.role === "user";
          const senderLabel = isUser ? "You" : handoffAgent || agentName;
          return (
            <div key={i} className={`velo-row ${isUser ? "velo-row-u" : "velo-row-a"}`}>
              {m.content && (
                <div className={`velo-bubble ${isUser ? "velo-bubble-u" : "velo-bubble-a"}`}>{m.content}</div>
              )}
              {m.props?.property && <PropertyCard data={m.props.property} />}
              {m.props?.properties?.map((p, j) => (
                <PropertyCard key={j} data={p} />
              ))}
              {m.props?.slots && m.props.slots.length > 0 && (
                <SlotPicker slots={m.props.slots} onPick={(s) => send(`Book me for ${s.label}`)} />
              )}
              {m.content && (
                <div className="velo-time">
                  {senderLabel} · {fmtTime(m.at)}
                </div>
              )}
            </div>
          );
        })}

        {sending && (
          <div className="velo-row velo-row-a">
            <TypingIndicator />
          </div>
        )}

        {showChips && (
          <div className="velo-chips">
            {QUICK_REPLIES.map((q) => (
              <button key={q} type="button" className="chip velo-chip" onClick={() => send(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        className="velo-composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <input
          ref={inputRef}
          className="velo-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message…"
          aria-label="Message"
          autoComplete="off"
        />
        <button
          type="submit"
          className="velo-send"
          aria-label="Send"
          disabled={sending || !input.trim()}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}

const CSS = `
.velo-root{display:flex;flex-direction:column;height:100%;width:100%;background:var(--surface);color:var(--text);font-family:var(--font-sans,Inter,system-ui,sans-serif);overflow:hidden}
.velo-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--border);background:var(--surface);flex:0 0 auto}
.velo-avatar{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,var(--accent),#57c9ad);color:#fff;font-weight:700;font-size:15px;flex:0 0 auto}
.velo-head-text{flex:1;min-width:0}
.velo-head-name{font-size:14px;font-weight:650;line-height:1.2}
.velo-head-sub{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);margin-top:2px}
.velo-head-sub span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.velo-close{display:grid;place-items:center;width:30px;height:30px;border-radius:8px;border:0;background:transparent;color:var(--muted);cursor:pointer;flex:0 0 auto;transition:background .15s ease}
.velo-close:hover{background:var(--surface-3);color:var(--text)}
.velo-body{flex:1;overflow-y:auto;padding:16px 14px;display:flex;flex-direction:column;gap:10px;background:var(--surface-2)}
.velo-row{display:flex;flex-direction:column;gap:6px;max-width:85%}
.velo-row-a{align-self:flex-start;align-items:flex-start}
.velo-row-u{align-self:flex-end;align-items:flex-end}
.velo-bubble{padding:9px 13px;border-radius:14px;font-size:13.5px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}
.velo-bubble-a{background:var(--surface-3);color:var(--text);border-bottom-left-radius:5px}
.velo-bubble-u{background:var(--accent);color:#fff;border-bottom-right-radius:5px}
.velo-time{font-size:10.5px;color:var(--faint);margin-top:1px;padding:0 2px}
.velo-handoff{display:flex;align-items:center;gap:7px;padding:8px 14px;background:var(--accent-soft);color:var(--accent-strong);font-size:12px;font-weight:550;border-bottom:1px solid var(--accent-line);flex:0 0 auto}
.velo-handoff-dot{width:7px;height:7px;border-radius:50%;background:var(--accent);flex:0 0 auto;animation:velo-pulse 1.6s ease-in-out infinite}
@keyframes velo-pulse{0%,100%{opacity:1}50%{opacity:.45}}
.velo-typing{display:flex;align-items:center;gap:4px;padding:12px 14px}
.velo-dot{width:6px;height:6px;border-radius:50%;background:var(--muted);opacity:.5;animation:velo-blink 1.2s infinite ease-in-out}
.velo-dot:nth-child(2){animation-delay:.18s}
.velo-dot:nth-child(3){animation-delay:.36s}
@keyframes velo-blink{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}
.velo-chips{display:flex;flex-wrap:wrap;gap:7px;margin-top:4px}
.velo-chip{cursor:pointer}
.velo-prop,.velo-prop-link{display:block;width:100%;text-decoration:none;color:inherit}
.velo-prop{display:flex;gap:10px;padding:8px;border:1px solid var(--border);border-radius:12px;background:var(--surface);box-shadow:var(--shadow-sm)}
.velo-prop-img{width:72px;height:72px;border-radius:8px;object-fit:cover;flex:0 0 auto}
.velo-prop-noimg{display:grid;place-items:center;background:var(--surface-3);color:var(--muted)}
.velo-prop-body{min-width:0;display:flex;flex-direction:column;gap:3px}
.velo-prop-title{font-size:13px;font-weight:600;line-height:1.3}
.velo-prop-meta{display:flex;align-items:center;gap:9px;font-size:12px;color:var(--muted)}
.velo-prop-price{font-weight:650;color:var(--accent-strong)}
.velo-prop-spec{display:inline-flex;align-items:center;gap:3px}
.velo-prop-city{font-size:11.5px;color:var(--faint)}
.velo-slots{display:flex;flex-wrap:wrap;gap:6px}
.velo-slot{display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border-radius:99px;border:1px solid var(--accent-line);background:var(--accent-soft);color:var(--accent-strong);font-size:12.5px;font-weight:550;cursor:pointer;transition:background .15s ease}
.velo-slot:hover{background:var(--accent);color:#fff;border-color:var(--accent)}
.velo-composer{display:flex;align-items:center;gap:8px;padding:10px 12px;border-top:1px solid var(--border);background:var(--surface);flex:0 0 auto}
.velo-input{flex:1;height:38px;padding:0 12px;border:1px solid var(--border);border-radius:99px;background:var(--surface);font-size:13.5px;color:var(--text);outline:none;transition:border-color .15s ease,box-shadow .15s ease}
.velo-input:focus{border-color:var(--accent-line);box-shadow:0 0 0 3px var(--accent-soft)}
.velo-send{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;border:0;background:var(--accent);color:#fff;cursor:pointer;flex:0 0 auto;transition:background .15s ease,opacity .15s ease}
.velo-send:hover:not(:disabled){background:var(--accent-strong)}
.velo-send:disabled{opacity:.5;cursor:not-allowed}
@media (max-width:480px){
  .velo-body{padding:14px 12px;gap:9px}
  .velo-row{max-width:90%}
  .velo-bubble{font-size:13px;padding:8px 11px}
  .velo-prop-img{width:60px;height:60px}
  .velo-prop-title{font-size:12.5px}
  .velo-composer{padding:9px 10px;padding-bottom:max(9px,env(safe-area-inset-bottom))}
  .velo-input{height:42px}
  .velo-send{width:42px;height:42px}
}
`;
