"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

/**
 * A details-row value that's actionable: phone/email render as tel:/mailto:
 * links, and a small copy affordance puts the raw value on the clipboard.
 * Plain values (no href) still get the copy button.
 */
export function ContactField({
  value,
  href,
}: {
  value: string | null | undefined;
  /** "tel:" | "mailto:" | undefined — when set the value is a clickable link */
  href?: "tel" | "mailto";
}) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span>—</span>;

  async function copy() {
    try {
      await navigator.clipboard.writeText(value as string);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard unavailable — no-op */
    }
  }

  const content = href ? (
    <a className="link" href={`${href}:${value}`}>
      {value}
    </a>
  ) : (
    <span>{value}</span>
  );

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {content}
      <button
        type="button"
        className="btn btn-ghost btn-icon focus-ring"
        style={{ width: 22, height: 22, padding: 0 }}
        onClick={copy}
        aria-label={copied ? "Copied" : `Copy ${value}`}
        title={copied ? "Copied" : "Copy"}
      >
        {copied ? <Check size={12} style={{ color: "var(--positive)" }} /> : <Copy size={12} />}
      </button>
    </span>
  );
}
