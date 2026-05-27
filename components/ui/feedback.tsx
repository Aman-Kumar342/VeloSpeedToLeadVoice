"use client";

import {
  useId,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";

/* ==========================================================================
   Skeleton — loading placeholder. Server-safe (no hooks).
   ========================================================================== */
type SkeletonVariant = "text" | "line" | "row" | "card" | "pill";

export function Skeleton({
  variant = "text",
  width,
  className = "",
  style,
}: {
  variant?: SkeletonVariant;
  width?: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  const w = typeof width === "number" ? `${width}px` : width;
  return (
    <div
      className={`skeleton skeleton-${variant} ${className}`}
      style={{ ...(w ? { width: w } : null), ...style }}
      aria-hidden="true"
    />
  );
}

/* ==========================================================================
   Kbd — keyboard shortcut chip. Server-safe.
   ========================================================================== */
export function Kbd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <kbd className={`kbd ${className}`}>{children}</kbd>;
}

/* ==========================================================================
   IconButton — square icon button with focus-ring.
   ========================================================================== */
export function IconButton({
  icon,
  label,
  className = "",
  ...rest
}: {
  icon: ReactNode;
  label: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-icon focus-ring ${className}`}
      aria-label={label}
      title={label}
      {...rest}
    >
      {icon}
    </button>
  );
}

/* ==========================================================================
   Tooltip — hover/focus label with ~200ms delay.
   ========================================================================== */
export function Tooltip({
  label,
  children,
  delay = 200,
  className = "",
}: {
  label: ReactNode;
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const open = () => {
    timer = setTimeout(() => setShow(true), delay);
  };
  const closeNow = () => {
    if (timer) clearTimeout(timer);
    setShow(false);
  };

  return (
    <span
      className={`tooltip-wrap ${className}`}
      style={{ position: "relative", display: "inline-flex" }}
      onMouseEnter={open}
      onMouseLeave={closeNow}
      onFocus={open}
      onBlur={closeNow}
      aria-describedby={show ? id : undefined}
    >
      {children}
      {show && (
        <span
          id={id}
          role="tooltip"
          className="tooltip"
          style={{ bottom: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)" }}
        >
          {label}
        </span>
      )}
    </span>
  );
}

/* ==========================================================================
   LoadingButton — .btn that shows a spinner + disables while loading.
   ========================================================================== */
export function LoadingButton({
  loading = false,
  children,
  className = "",
  variant = "accent",
  disabled,
  ...rest
}: {
  loading?: boolean;
  children: ReactNode;
  /** maps to .btn-<variant>; pass "" to omit */
  variant?: "primary" | "accent" | "ghost" | "subtle" | "danger" | "";
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const variantCls = variant ? ` btn-${variant}` : "";
  const onAccent = variant === "accent" || variant === "primary";
  return (
    <button
      type="button"
      className={`btn${variantCls}${loading ? " loading" : ""} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className={`spinner${onAccent ? " on-accent" : ""}`} />}
      {children}
    </button>
  );
}
