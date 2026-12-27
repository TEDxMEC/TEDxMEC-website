"use client";

import { useEffect, type ReactNode } from "react";
import { LuSearch, LuX } from "react-icons/lu";

const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-maroon-line";
const buttonBase = `inline-flex h-[26px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${focusRing}`;

export const adminButton = `${buttonBase} bg-maroon text-white shadow-primary hover:bg-maroon-line active:bg-maroon-pressed`;
export const adminSecondaryButton = `${buttonBase} bg-raised text-fg shadow-control hover:bg-hover active:bg-pressed`;
export const adminDangerButton = `${buttonBase} border border-maroon-line text-maroon-text hover:bg-maroon/40 active:bg-maroon-pressed`;
export const adminIconButton = `inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md bg-raised text-fg-light shadow-control transition-colors hover:bg-hover active:bg-pressed hover:text-fg ${focusRing}`;
export const adminInput = `h-[34px] w-full rounded-md border border-line-strong bg-white/[0.03] px-3 text-[13px] text-fg placeholder:text-fg-muted ${focusRing}`;
export const adminTextarea = `w-full rounded-md border border-line-strong bg-white/[0.03] p-3 font-code text-xs leading-5 text-fg ${focusRing}`;
export const adminCard =
  "overflow-hidden rounded-lg border border-line bg-surface";
export const adminMono =
  "font-code text-xs uppercase tracking-[0.08em] text-fg-muted";

const badgeTones = {
  neutral: "border-line-strong bg-white/[0.03] text-fg-light",
  warning: "border-amber/30 bg-amber/10 text-amber",
  success: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  danger: "border-maroon-line/60 bg-maroon/25 text-maroon-text",
};

export type BadgeTone = keyof typeof badgeTones;

export function AdminBadge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded-full border px-2 text-[10px] font-medium uppercase tracking-[0.07em] ${badgeTones[tone]}`}
    >
      {children}
    </span>
  );
}

export function AdminToolbar({
  query,
  onQuery,
  placeholder,
  children,
}: {
  query: string;
  onQuery: (value: string) => void;
  placeholder: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2 md:py-0">
      <label className="flex min-w-48 flex-1 items-center gap-3 text-fg-muted">
        <LuSearch aria-hidden="true" size={16} />
        <span className="sr-only">Search</span>
        <input
          className="h-8 w-full text-[13px] text-fg outline-none placeholder:text-fg-muted"
          placeholder={placeholder}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function AdminNotice({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      className="shrink-0 border-b border-line bg-surface px-4 py-2 text-xs text-fg-light"
      role="status"
    >
      {children}
    </p>
  );
}

export function AdminRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="grid items-center gap-x-8 gap-y-2 border-b border-line px-5 py-4 last:border-b-0 md:grid-cols-[5fr_7fr]">
      <span>
        <span className="block text-[13px] text-fg">{label}</span>
        {hint && (
          <span className="mt-0.5 block text-xs text-fg-muted">{hint}</span>
        )}
      </span>
      {children}
    </label>
  );
}

export function AdminDrawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        aria-label="Close panel"
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        tabIndex={-1}
      />
      <section
        aria-label={title}
        aria-modal="true"
        className="relative flex h-full w-full max-w-[600px] flex-col border-l border-line-strong bg-studio shadow-2xl"
        role="dialog"
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-5">
          <h2 className="truncate text-sm font-medium text-fg">{title}</h2>
          <button
            aria-label="Close"
            autoFocus
            className={adminIconButton}
            onClick={onClose}
          >
            <LuX aria-hidden="true" size={14} />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {children}
        </div>
      </section>
    </div>
  );
}
