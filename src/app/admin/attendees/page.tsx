"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LuCircleCheck,
  LuCircleDashed,
  LuColumns3,
  LuDownload,
  LuPlus,
  LuUsers,
} from "react-icons/lu";
import { toast } from "@/lib/toast";
import { AdminRefresh } from "@/components/AdminRefresh";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import { columnsFor, type CustomColumn } from "@/lib/customColumns";
import { AdminColumns } from "@/components/AdminColumns";
import { AdminWalkIn } from "@/components/AdminWalkIn";
import {
  AdminGrid,
  customGridColumns,
  exportCsv,
  type GridColumn,
} from "@/components/AdminGrid";
import {
  AdminBadge,
  AdminNotice,
  AdminToolbar,
  adminButton,
  adminSecondaryButton,
} from "@/components/AdminPrimitives";

type Attendee = {
  id: string;
  version: number;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  food_pref: string;
  checked_in_at: string | null;
  ticket_code: string | null;
  ticket_type: { label: string } | null;
  custom: Record<string, unknown>;
};

const views = [
  { label: "All attendees", icon: LuUsers },
  { label: "Checked in", icon: LuCircleCheck },
  { label: "Not checked in", icon: LuCircleDashed },
];

function matchesView(row: Attendee, view: string) {
  if (view === "Checked in") return Boolean(row.checked_in_at);
  if (view === "Not checked in")
    return row.status === "registered" && !row.checked_in_at;
  return true;
}

export default function AdminAttendees() {
  const [rows, setRows] = useState<Attendee[]>(() =>
    recall("attendees.rows", []),
  );
  const [role, setRole] = useState(() => recall("attendees.role", ""));
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [customColumns, setCustomColumns] = useState<CustomColumn[]>(() =>
    recall("registrations.columns", []),
  );
  const [showAdd, setShowAdd] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const closeAdd = useCallback(() => setShowAdd(false), []);
  const closeColumns = useCallback(() => setShowColumns(false), []);
  const [view, setView] = useState("All attendees");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!isRemembered("attendees.rows"));

  async function refresh() {
    const { data: auth } = await supabaseBrowser().auth.getUser();
    if (auth.user) {
      const { data: profile } = await tedxSchema()
        .from("profiles")
        .select("role")
        .eq("user_id", auth.user.id)
        .maybeSingle();
      setRole(remember("attendees.role", profile?.role ?? ""));
    }
    const [rowsResult, settingsResult] = await Promise.all([
      tedxSchema()
        .from("registrations")
        .select(
          "id,version,name,email,phone,status,food_pref,checked_in_at,ticket_code,custom,ticket_type:ticket_types(label)",
        )
        .order("name")
        .limit(1000),
      tedxSchema()
        .from("settings")
        .select("custom_columns")
        .eq("singleton", true)
        .single(),
    ]);
    setLoading(false);
    const error = rowsResult.error ?? settingsResult.error;
    if (error) setMessage(error.message);
    else {
      setRows(
        remember(
          "attendees.rows",
          (rowsResult.data ?? []) as unknown as Attendee[],
        ),
      );
      setCustomColumns(
        remember(
          "registrations.columns",
          columnsFor(settingsResult.data?.custom_columns, "registrations"),
        ),
      );
      setMessage("");
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stop = watchTedxTable("registrations", refresh);
    return () => {
      active = false;
      stop();
    };
  }, []);

  async function update(row: Attendee, changes: Record<string, unknown>) {
    const id = toast.loading("Saving…");
    const { error } = await tedxSchema().rpc("admin_update_registration", {
      registration: row.id,
      expected_version: row.version,
      changes,
    });
    if (!error) await refresh();
    toast.result(error, "Attendee updated", "Attendee not updated", id);
  }

  async function undo(row: Attendee) {
    if (!window.confirm(`Undo check-in for ${row.name}?`)) return;
    const { error } = await tedxSchema().rpc("undo_check_in", {
      registration: row.id,
      expected_version: row.version,
    });
    if (!error) await refresh();
    toast.result(error, "Check-in undone", "Check-in not undone");
  }

  const visible = rows.filter(
    (row) =>
      matchesView(row, view) &&
      `${row.name} ${row.email} ${row.ticket_type?.label ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );

  const isAdmin = role === "admin";
  const columns: GridColumn<Attendee>[] = [
    {
      key: "name",
      label: "name",
      type: "text",
      width: 220,
      value: (row) => row.name,
    },
    {
      key: "email",
      label: "email",
      type: "text",
      width: 250,
      value: (row) => row.email,
    },
    {
      key: "phone",
      label: "phone",
      type: "text",
      width: 160,
      value: (row) => row.phone,
      save: isAdmin
        ? (row, phone) => void update(row, { phone })
        : undefined,
    },
    {
      key: "ticket",
      label: "ticket",
      type: "type",
      width: 150,
      value: (row) => row.ticket_type?.label,
    },
    {
      key: "food",
      label: "food",
      type: "text",
      width: 140,
      value: (row) => row.food_pref,
      options: ["Not selected", "veg", "non-veg"],
      save: isAdmin
        ? (row, food_pref) => void update(row, { food_pref })
        : undefined,
    },
    {
      key: "status",
      label: "status",
      type: "enum",
      width: 150,
      value: (row) => row.status,
      cell: (row) => (
        <AdminBadge tone={row.status === "registered" ? "success" : "neutral"}>
          {row.status.replaceAll("_", " ")}
        </AdminBadge>
      ),
    },
    {
      key: "checked_in",
      label: "checked_in_at",
      type: "timestamp",
      width: 320,
      value: (row) => row.checked_in_at,
      cell: (row) =>
        row.checked_in_at ? (
          <span className="flex items-center justify-between gap-2">
            {new Date(row.checked_in_at).toLocaleString()}
            {isAdmin && (
              <button
                className={adminSecondaryButton}
                onClick={() => void undo(row)}
              >
                Undo
              </button>
            )}
          </span>
        ) : (
          <span className="text-fg-muted">NULL</span>
        ),
    },
    ...customGridColumns<Attendee>(
      customColumns,
      isAdmin
        ? (row, custom) => {
            void update(row, { custom });
          }
        : undefined,
    ),
  ];

  return (
    <AdminShell
      loading={loading}
      onFind={setQuery}
      adminOnly={false}
      panel={{
        title: "Attendees",
        items: views.map((item) => ({
          ...item,
          active: view === item.label,
          count: rows.filter((row) => matchesView(row, item.label)).length,
          onSelect: () => {
            setView(item.label);
            setSelected([]);
          },
        })),
      }}
    >
      <AdminToolbar
        onQuery={setQuery}
        placeholder="Filter by name, email, ticket…"
        query={query}
      >
        {isAdmin && (
          <>
            <button
              className={adminSecondaryButton}
              onClick={() => setShowColumns(true)}
            >
              <LuColumns3 aria-hidden="true" size={14} />
              Add column
            </button>
            <button
              className={adminSecondaryButton}
              onClick={() =>
                exportCsv(
                  "attendees",
                  columns,
                  selected.length > 0
                    ? visible.filter((row) => selected.includes(row.id))
                    : visible,
                )
              }
            >
              <LuDownload aria-hidden="true" size={14} />
              {selected.length > 0 ? `Export ${selected.length}` : "Export CSV"}
            </button>
          </>
        )}
        <AdminRefresh onRefresh={refresh} />
        {isAdmin && (
          <button className={adminButton} onClick={() => setShowAdd(true)}>
            <LuPlus aria-hidden="true" size={14} />
            Add row
          </button>
        )}
      </AdminToolbar>
      <AdminNotice>{message}</AdminNotice>
      <AdminGrid
        columns={columns}
        empty={message ? "" : "No attendees in this view"}
        name="attendees"
        onSelect={setSelected}
        rowId={(row) => row.id}
        rows={visible}
        selected={selected}
      />
      {showAdd && <AdminWalkIn onAdded={refresh} onClose={closeAdd} />}
      {showColumns && (
        <AdminColumns
          columns={customColumns}
          onChange={refresh}
          onClose={closeColumns}
          table="registrations"
        />
      )}
    </AdminShell>
  );
}
