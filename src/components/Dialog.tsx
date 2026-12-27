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
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#000b] p-4">
      <section
        aria-label={title}
        aria-modal="true"
        className="flex max-h-[calc(100dvh-32px)] w-[min(560px,100%)] flex-col rounded-[10px] border border-edge-strong bg-card font-site text-cream"
        ref={popup}
        role="dialog"
      >
        <header className="flex items-center justify-between border-b border-edge py-3.5 pr-3.5 pl-5">
          <h2 className="text-[20px] font-bold">{title}</h2>
          <button
            aria-label="Close"
            autoFocus
            className="grid size-11 place-items-center rounded-[5px] hover:bg-[#2a2222] active:bg-[#0b0909]"
            onClick={onClose}
            type="button"
          >
            <LuX aria-hidden="true" size={20} />
          </button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </section>
    </div>
  );
}
