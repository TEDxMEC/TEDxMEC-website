"use client";

import { useCallback, useEffect, useState } from "react";
import { LuDownload, LuScrollText, LuTable2 } from "react-icons/lu";
import { AdminRefresh } from "@/components/admin/AdminRefresh";
import AdminShell from "@/components/admin/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import { useNotes } from "@/lib/useNotes";
import {
  AdminGrid,
  exportCsv,
  notesColumn,
  type GridColumn,
} from "@/components/admin/AdminGrid";
import {
  AdminBadge,
  AdminDrawer,
  AdminNotice,
  AdminToolbar,
  adminSecondaryButton,
} from "@/components/admin/AdminPrimitives";

type AuditRow = {
  id: number;
  at: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  table_name: string;
  row_id: string;
  old_data: unknown;
  new_data: unknown;
};

export default function AdminAudit() {
  const [rows, setRows] = useState<AuditRow[]>(() =>
    recall("audit.rows", []),
  );
  const { notes, refreshNotes, saveNote } = useNotes("audit_log");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!isRemembered("audit.rows"));
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [table, setTable] = useState<string | null>(null);
  const [openEntry, setOpenEntry] = useState<AuditRow | null>(null);
  const closeEntry = useCallback(() => setOpenEntry(null), []);

  async function refresh() {
    const { data, error } = await tedxSchema()
      .from("audit_log")
      .select(
        "id,at,actor_id,actor_role,action,table_name,row_id,old_data,new_data",
      )
      .order("at", { ascending: false })
      .limit(500);
    setLoading(false);
    if (error) setMessage(error.message);
    else {
      setRows(remember("audit.rows", (data ?? []) as AuditRow[]));
      setMessage("");
    }
  }
  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stop = watchTedxTable("audit_log", refresh);
    return () => {
      active = false;
      stop();
    };
  }, []);
  const tables = [...new Set(rows.map((row) => row.table_name))].sort();
  const visible = rows.filter(
    (row) =>
      (table === null || row.table_name === table) &&
      `${row.action} ${row.table_name} ${row.row_id} ${row.actor_id ?? "system"} ${row.actor_role ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );

  const columns: GridColumn<AuditRow>[] = [
    {
      key: "at",
      label: "at",
      type: "timestamp",
      width: 240,
      value: (row) => row.at,
      cell: (row) => new Date(row.at).toLocaleString(),
    },
    {
      key: "action",
      label: "action",
      type: "text",
      width: 140,
      value: (row) => row.action,
      cell: (row) => <AdminBadge>{row.action}</AdminBadge>,
    },
    {
      key: "table",
      label: "table_name",
      type: "text",
      width: 180,
      value: (row) => row.table_name,
    },
    {
      key: "row",
      label: "row_id",
      type: "text",
      width: 300,
      value: (row) => row.row_id,
    },
    {
      key: "role",
      label: "actor_role",
      type: "text",
      width: 160,
      value: (row) => row.actor_role ?? "system",
    },
    {
      key: "actor",
      label: "actor_id",
      type: "uuid",
      width: 300,
      value: (row) => row.actor_id,
    },
    notesColumn(notes, (row) => String(row.id), saveNote),
  ];

  return (
    <AdminShell
      loading={loading}
      onFind={setQuery}
      panel={{
        title: "Audit log",
        items: [null, ...tables].map((name) => ({
          label: name ?? "All changes",
          icon: name ? LuTable2 : LuScrollText,
          active: table === name,
          count: rows.filter((row) => name === null || row.table_name === name)
            .length,
          onSelect: () => {
            setTable(name);
            setSelected([]);
          },
        })),
      }}
    >
      <AdminToolbar
        onQuery={setQuery}
        placeholder="Filter by action, table, row…"
        query={query}
      >
        <button
          className={adminSecondaryButton}
          onClick={() =>
            exportCsv(
              "audit-log",
              columns,
              selected.length > 0
                ? visible.filter((row) => selected.includes(String(row.id)))
                : visible,
            )
          }
        >
          <LuDownload aria-hidden="true" size={14} />
          {selected.length > 0 ? `Export ${selected.length}` : "Export CSV"}
        </button>
        <AdminRefresh
          onRefresh={async () => {
            await Promise.all([refresh(), refreshNotes()]);
          }}
        />
      </AdminToolbar>
      <AdminNotice>{message}</AdminNotice>
      <AdminGrid
        columns={columns}
        empty={message ? "" : "No changes recorded"}
        name="audit-log"
        onOpen={setOpenEntry}
        onSelect={setSelected}
        rowId={(row) => String(row.id)}
        rows={visible}
        selected={selected}
      />
      {openEntry && (
        <AdminDrawer
          onClose={closeEntry}
          title={`${openEntry.action} on ${openEntry.table_name}`}
        >
          {[
            { label: "Before", data: openEntry.old_data },
            { label: "After", data: openEntry.new_data },
          ].map((item) => (
            <div className="border-b border-line p-5" key={item.label}>
              <h3 className="mb-2 font-medium">{item.label}</h3>
              <pre className="overflow-x-auto rounded-md border border-line bg-surface p-3 font-code text-xs text-fg-light">
                {item.data ? JSON.stringify(item.data, null, 2) : "NULL"}
              </pre>
            </div>
          ))}
        </AdminDrawer>
      )}
    </AdminShell>
  );
}
