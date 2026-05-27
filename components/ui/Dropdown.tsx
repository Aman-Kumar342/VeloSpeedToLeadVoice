"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type DropdownAlign = "left" | "right";

export interface DropdownProps {
  /** the clickable element that opens the menu */
  trigger: ReactNode;
  /** menu content — typically <MenuItem/> rows, .menu-divider, .menu-label */
  children: ReactNode;
  align?: DropdownAlign;
  /** extra classes on the .menu popover */
  menuClassName?: string;
  /** wrapper element className */
  className?: string;
}

/**
 * Headless popover. Renders `trigger` inline; on click opens a `.menu`
 * popover anchored under it. Handles click-outside (overlay), Escape,
 * and basic ArrowUp/ArrowDown/Home/End focus nav between menu items.
 */
export function Dropdown({
  trigger,
  children,
  align = "left",
  menuClassName = "",
  className = "",
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);

  const items = useCallback((): HTMLElement[] => {
    const root = menuRef.current;
    if (!root) return [];
    return Array.from(
      root.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([disabled]), .menu-item:not([disabled])',
      ),
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      const list = items();
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (!list.length) return;
      const idx = list.indexOf(document.activeElement as HTMLElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        list[idx < 0 || idx === list.length - 1 ? 0 : idx + 1].focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        list[idx <= 0 ? list.length - 1 : idx - 1].focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        list[0].focus();
      } else if (e.key === "End") {
        e.preventDefault();
        list[list.length - 1].focus();
      }
    }
    document.addEventListener("keydown", onKey);
    // focus first item when opening
    const first = items()[0];
    first?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, items]);

  return (
    <div
      ref={wrapRef}
      className={`sb-ws ${className}`}
      style={{ display: "inline-block", margin: 0 }}
    >
      <span
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {trigger}
      </span>
      {open && (
        <>
          <div className="menu-overlay" onClick={close} />
          <div
            className="menu-popover"
            style={
              align === "right"
                ? { top: "calc(100% + 5px)", right: 0 }
                : { top: "calc(100% + 5px)", left: 0 }
            }
            // stop row/card click handlers firing when interacting with menu
            onClick={(e) => e.stopPropagation()}
          >
            <div
              ref={menuRef}
              className={`menu ${menuClassName}`}
              role="menu"
              onClick={() => setOpen(false)}
            >
              {children}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export interface MenuItemProps {
  icon?: ReactNode;
  label: ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
}

export function MenuItem({ icon, label, onClick, href, danger, disabled }: MenuItemProps) {
  const cls = `menu-item${danger ? " danger" : ""}`;
  if (href && !disabled) {
    return (
      <a className={cls} href={href} role="menuitem" tabIndex={-1} onClick={onClick}>
        {icon}
        <span>{label}</span>
      </a>
    );
  }
  return (
    <button
      type="button"
      className={cls}
      role="menuitem"
      tabIndex={-1}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
