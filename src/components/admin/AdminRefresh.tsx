"use client";

import { useState } from "react";
import { LuRefreshCw } from "react-icons/lu";
import { adminIconButton } from "@/components/admin/AdminPrimitives";

const oneTurn = 700;

export function AdminRefresh({
  onRefresh,
}: {
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  async function press() {
    if (busy) return;
    setBusy(true);
    try {
      await Promise.all([
        onRefresh(),
        new Promise((done) => window.setTimeout(done, oneTurn)),
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      aria-busy={busy}
      aria-label="Refresh"
      className={adminIconButton}
      onClick={() => void press()}
      type="button"
    >
      <LuRefreshCw
        aria-hidden="true"
        className={busy ? "animate-spin [animation-duration:700ms]" : ""}
        size={14}
      />
    </button>
  );
}
