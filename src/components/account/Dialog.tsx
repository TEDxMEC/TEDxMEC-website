"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { LuX } from "react-icons/lu";
import { useDismiss } from "@/lib/useDismiss";

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const popup = useRef<HTMLElement>(null);
  useDismiss({ open: true, onClose, popup });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    return () => previous?.focus();
  }, []);

  return (
    <div className="dialog-backdrop">
      <section
        aria-label={title}
        aria-modal="true"
        className="dialog"
        ref={popup}
        role="dialog"
      >
        <header>
          <h2>{title}</h2>
          <button
            aria-label="Close"
            autoFocus
            className="dialog-close"
            onClick={onClose}
            type="button"
          >
            <LuX aria-hidden="true" size={20} />
          </button>
        </header>
        <div className="dialog-body">{children}</div>
      </section>
    </div>
  );
}
