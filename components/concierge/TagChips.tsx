/** Renders lead tags as small .badge chips. Strips the `ai-` prefix; manual-* read red-ish. */
export function TagChips({ tags }: { tags: string[] }) {
  if (!tags || tags.length === 0) return null;
  const MAX = 6;
  const shown = tags.slice(0, MAX);
  const extra = tags.length - shown.length;
  return (
    <span className="row gap-6" style={{ flexWrap: "wrap" }}>
      {shown.map((tag) => {
        const manual = tag.startsWith("manual-");
        const label = tag.replace(/^ai-/, "").replace(/-/g, " ");
        return (
          <span
            key={tag}
            className="badge"
            style={manual ? { background: "var(--red-soft)", color: "var(--red)" } : undefined}
          >
            {label}
          </span>
        );
      })}
      {extra > 0 && <span className="badge">+{extra}</span>}
    </span>
  );
}
