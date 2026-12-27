"use client";

import { useState } from "react";
import {
  AdminDrawer,
  AdminNotice,
  AdminRow,
  adminButton,
  adminDangerButton,
  adminInput,
} from "@/components/AdminPrimitives";
import {
  addCustomColumn,
  removeCustomColumn,
  type ColumnTable,
  type CustomColumn,
} from "@/lib/customColumns";

export function AdminColumns({
  table,
  columns,
  onClose,
  onChange,
}: {
  table: ColumnTable;
  columns: CustomColumn[];
  onClose: () => void;
  onChange: () => Promise<void>;
}) {
  const [label, setLabel] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(action: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await action();
      await onChange();
      setLabel("");
      setMessage(done);
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : "The column was not saved.",
      );
    } finally {
      setBusy(false);
    }
  }

  function remove(column: CustomColumn) {
    if (!window.confirm(`Remove the ${column.label} column from this table?`))
      return;
    void save(
      () => removeCustomColumn(table, column.key),
      `${column.label} removed.`,
    );
  }

  return (
    <AdminDrawer onClose={onClose} title="Add column">
      <AdminNotice>{message}</AdminNotice>
      <form
        className="border-b border-line"
        onSubmit={(event) => {
          event.preventDefault();
          void save(() => addCustomColumn(table, label), "Column added.");
        }}
      >
        <AdminRow label="Name">
          <input
            className={adminInput}
            maxLength={60}
            onChange={(event) => setLabel(event.target.value)}
            required
            value={label}
          />
        </AdminRow>
        <div className="flex justify-end px-5 py-3">
          <button className={adminButton} disabled={busy || !label.trim()}>
            Add column
          </button>
        </div>
      </form>
      {columns.length > 0 && (
        <h3 className="px-5 pb-2 pt-5 font-medium">Added columns</h3>
      )}
      {columns.map((column) => (
        <div
          className="flex items-center justify-between gap-3 border-b border-line px-5 py-3"
          key={column.key}
        >
          <span className="min-w-0 truncate">{column.label}</span>
          <button
            className={adminDangerButton}
            disabled={busy}
            onClick={() => remove(column)}
          >
            Remove
          </button>
        </div>
      ))}
    </AdminDrawer>
  );
}
