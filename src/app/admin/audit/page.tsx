"use client";

import { useCallback, useEffect, useState } from "react";
import { LuDownload, LuScrollText, LuTable2 } from "react-icons/lu";
import { AdminRefresh } from "@/components/admin/AdminRefresh";
import AdminShell from "@/components/admin/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import { searchRows } from "@/lib/gridFilters";
import { useNotes } from "@/lib/useNotes";
import { showTime } from "@/lib/showTime";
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
  old_data: Data | null;
  new_data: Data | null;
};

type Data = Record<string, unknown>;
type Line = { sign: "+" | "-" | " "; field: string; value: string };

const automaticFields = ["updated_at", "version"];

const lineColors = {
  "+": "bg-[#12301f] text-[#8ce0ae]",
  "-": "bg-[#3a1519] text-[#ffaab0]",
  " ": "text-fg-muted",
};

function isData(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compare(field: string, before: unknown, after: unknown): Line[] {
  const oldText = JSON.stringify(before);
  const newText = JSON.stringify(after);
  if (oldText === newText) return [{ sign: " ", field, value: newText }];
  if (isData(before) && isData(after))
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(
      (key) =>
        compare(field ? `${field}.${key}` : key, before[key], after[key]),
    );
  if (Array.isArray(before) && Array.isArray(after)) {
    const oldItems = before.map((item) => JSON.stringify(item));
    const newItems = after.map((item) => JSON.stringify(item));
    const removed = oldItems.filter((item) => !newItems.includes(item));
    const added = newItems.filter((item) => !oldItems.includes(item));
    if (removed.length + added.length > 0)
      return [
        ...removed.map((value): Line => ({ sign: "-", field, value })),
        ...added.map((value): Line => ({ sign: "+", field, value })),
      ];
  }
  const lines: Line[] = [];
  if (oldText !== undefined)
    lines.push({ sign: "-", field, value: oldText });
  if (newText !== undefined)
    lines.push({ sign: "+", field, value: newText });
  return lines;
}

function readable(value: string) {
  return value.replace(
    /"(\d{4}-\d\d-\d\dT\d\d:\d\d[^"]*)"/g,
    (_, time: string) => `"${showTime(time)}"`,
  );
}

function Changes({ entry }: { entry: AuditRow }) {
  const [showAll, setShowAll] = useState(false);
  const lines = compare("", entry.old_data ?? {}, entry.new_data ?? {});
  const changed = lines.filter(
    (line) =>
      line.sign !== " " &&
      (entry.action !== "UPDATE" || !automaticFields.includes(line.field)),
  );
  const shown = showAll ? lines : changed;
  const count = (sign: Line["sign"]) =>
    changed.filter((line) => line.sign === sign).length;

  return (
    <div className="p-5">
      <div className="mb-3 flex items-center gap-3">
        <h3 className="font-medium">Changes</h3>
        <span className="font-code text-xs text-[#8ce0ae]">+{count("+")}</span>
        <span className="font-code text-xs text-[#ffaab0]">
          −{count("-")}
        </span>
        {changed.length < lines.length && (
          <button
            aria-pressed={showAll}
            className={`${adminSecondaryButton} ml-auto`}
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? "Show only changes" : "Show all fields"}
          </button>
        )}
      </div>
      <div className="overflow-hidden rounded-md border border-line bg-surface py-1 font-code text-xs leading-6">
        {shown.map((line, index) => (
          <div
            className={`flex gap-3 px-3 ${lineColors[line.sign]}`}
            key={index}
          >
            <span className="w-2 shrink-0 whitespace-pre select-none">
              {line.sign}
            </span>
            <span className="min-w-0 wrap-anywhere">
              <span className="font-semibold">{line.field}</span>:{" "}
              {readable(line.value)}
            </span>
          </div>
        ))}
        {shown.length === 0 && (
          <p className="px-3 text-fg-muted">
            Saved again without changing anything
          </p>
        )}
      </div>
    </div>
  );
}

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

  const columns: GridColumn<AuditRow>[] = [
    {
      key: "at",
      label: "at",
      type: "timestamp",
      width: 240,
      value: (row) => row.at,
      cell: (row) => showTime(row.at),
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

  const visible = searchRows(
    columns,
    rows.filter((row) => table === null || row.table_name === table),
    query,
  );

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
        placeholder="Search all columns…"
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
          <Changes entry={openEntry} key={openEntry.id} />
        </AdminDrawer>
      )}
    </AdminShell>
  );
}
