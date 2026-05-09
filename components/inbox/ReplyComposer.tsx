"use client";

import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { CHANNELS } from "@/lib/channels";
import type { Channel } from "@/lib/types";

/* ==========================================================================
   ReplyComposer — sticky reply box with a channel selector.

   Local-only (no server action wired yet): on submit it calls `onSend` so the
   parent can optimistically append the outgoing message. Channel options are
   constrained to those the thread supports; defaults to the thread's channel.
   ========================================================================== */

export function ReplyComposer({
  channel,
  channels,
  onSend,
  disabled = false,
}: {
  /** currently selected channel */
  channel: Channel;
  /** channels the operator may reply on for this thread */
  channels: Channel[];
  /** parent handler — appends the message / fires the send */
  onSend: (text: string, channel: Channel) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState("");
  const [chan, setChan] = useState<Channel>(channel);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const opts = channels.length ? channels : (["text"] as Channel[]);
  const active: Channel = opts.includes(chan) ? chan : opts[0];

  function submit() {
    const text = value.trim();
    if (!text || disabled) return;
    onSend(text, active);
    setValue("");
    taRef.current?.focus();
  }

  return (
    <form
      className="reply-composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={taRef}
        className="textarea reply-composer-input"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          // Cmd/Ctrl+Enter sends
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Write a reply…"
        aria-label="Reply message"
        rows={2}
        disabled={disabled}
      />
      <div className="reply-composer-bar">
        <label className="reply-composer-channel">
          <span className="eyebrow">Channel</span>
          <select
            className="select"
            value={active}
            onChange={(e) => setChan(e.target.value as Channel)}
            aria-label="Reply channel"
            disabled={disabled || opts.length <= 1}
          >
            {opts.map((c) => (
              <option key={c} value={c}>
                {CHANNELS[c]?.label ?? c}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="btn btn-accent btn-sm focus-ring"
          disabled={disabled || !value.trim()}
        >
          <Send size={13} /> Send
        </button>
      </div>
    </form>
  );
}
