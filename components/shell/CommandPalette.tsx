"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Zap, Search } from "lucide-react";
import { NAV_GROUPS } from "@/components/shell/nav";

interface Command {
  id: string;
  label: string;
  group: string;
  icon: ReactNode;
  /** keywords folded into the fuzzy haystack */
  keywords?: string;
  run: (router: ReturnType<typeof useRouter>) => void;
}

/** Lightweight subsequence fuzzy match — no dependency. */
function fuzzyMatch(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let i = 0;
  for (let j = 0; j < t.length && i < q.length; j++) {
    if (t[j] === q[i]) i++;
  }
  return i === q.length;
}

const QUICK_ACTIONS: Command[] = [
  {
    id: "qa-console",
    label: "Go to console",
    group: "Quick actions",
    icon: <Zap />,
    keywords: "queue work",
    run: (r) => r.push("/console"),
  },
  {
    id: "qa-new-campaign",
    label: "New campaign",
    group: "Quick actions",
    icon: <Zap />,
    keywords: "create campaign",
    run: (r) => r.push("/campaigns/new"),
  },
  {
    id: "qa-settings",
    label: "Open settings",
    group: "Quick actions",
    icon: <Zap />,
    keywords: "config preferences",
    run: (r) => r.push("/settings"),
  },
];

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo<Command[]>(() => {
    const navCommands: Command[] = NAV_GROUPS.flatMap((g) =>
      g.items.map((item) => {
        const Icon = item.icon;
        return {
          id: `nav-${item.href}`,
          label: item.label,
          group: "Navigation",
          icon: <Icon />,
          keywords: g.label,
          run: (r) => r.push(item.href),
        };
      }),
    );
    return [...navCommands, ...QUICK_ACTIONS];
  }, []);

  const filtered = useMemo(() => {
    return commands.filter((c) => fuzzyMatch(query, `${c.label} ${c.keywords ?? ""}`));
  }, [commands, query]);

  // grouped, preserving group order of appearance
  const groups = useMemo(() => {
    const order: string[] = [];
    const map = new Map<string, Command[]>();
    for (const c of filtered) {
      if (!map.has(c.group)) {
        map.set(c.group, []);
        order.push(c.group);
      }
      map.get(c.group)!.push(c);
    }
    return order.map((label) => ({ label, items: map.get(label)! }));
  }, [filtered]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }, []);

  const openPalette = useCallback(() => {
    setOpen(true);
    setQuery("");
    setActiveIndex(0);
  }, []);

  // global open: Cmd/Ctrl-K + custom event
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery("");
        setActiveIndex(0);
      }
    }
    function onOpen() {
      openPalette();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("velo:open-cmdk", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("velo:open-cmdk", onOpen);
    };
  }, [openPalette]);

  // focus input + reset on open
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [open]);

  // keep activeIndex in range as the list shrinks
  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  function runAt(index: number) {
    const cmd = filtered[index];
    if (!cmd) return;
    close();
    cmd.run(router);
  }

  function onInputKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      runAt(activeIndex);
    }
  }

  if (!open) return null;

  // flat index across groups for aria-selected tracking
  let flatIndex = -1;

  return (
    <>
      <div className="drawer-overlay" onClick={close} />
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Command palette">
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 18px" }}>
          <Search size={16} style={{ color: "var(--faint)", flexShrink: 0 }} />
          <input
            ref={inputRef}
            className="cmdk-input"
            style={{ padding: "15px 0" }}
            placeholder="Search or jump to…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKey}
            aria-label="Search commands"
          />
        </div>
        <div className="cmdk-list" role="listbox">
          {filtered.length === 0 ? (
            <div className="cmdk-group-label eyebrow" style={{ color: "var(--faint)" }}>
              No results
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.label}>
                <span className="cmdk-group-label eyebrow">{group.label}</span>
                {group.items.map((cmd) => {
                  flatIndex += 1;
                  const idx = flatIndex;
                  return (
                    <div
                      key={cmd.id}
                      className="cmdk-item"
                      role="option"
                      aria-selected={idx === activeIndex}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => runAt(idx)}
                    >
                      {cmd.icon}
                      <span>{cmd.label}</span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
