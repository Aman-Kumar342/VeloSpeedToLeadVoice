import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chat",
  robots: { index: false, follow: false },
};

/**
 * Minimal layout for the embeddable chat surface. This page is rendered inside
 * an iframe (by /widget.js), so it has NO app sidebar/topbar — just a full-
 * viewport chat surface using the normal globals.css design system. The root
 * layout already pulls in globals.css + fonts.
 */
export default function EmbedLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--surface)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {children}
    </div>
  );
}
