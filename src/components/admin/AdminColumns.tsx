"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import {
  AdminDrawer,
  AdminRow,
  adminButton,
  adminDangerButton,
  adminInput,
} from "@/components/admin/AdminPrimitives";
import {
  addCustomColumn,
  deleteCustomColumn,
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
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    try {
      await addCustomColumn(table, label);
      await onChange();
      setLabel("");
      toast.success("Column added");
    } catch (cause) {
      toast.error("Column not saved", {
        description: cause instanceof Error ? cause.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function remove(column: CustomColumn) {
    setBusy(true);
    await deleteCustomColumn(table, column, onChange);
    setBusy(false);
  }

  return (
    <AdminDrawer onClose={onClose} title="Add column">
      <form
        className="border-b border-line"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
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
            onClick={() => void remove(column)}
          >
            Delete
          </button>
        </div>
      ))}
    </AdminDrawer>
  );
}
