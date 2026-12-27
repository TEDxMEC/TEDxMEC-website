"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LuCircleCheck,
  LuCircleDashed,
  LuColumns3,
  LuDownload,
  LuPlus,
  LuSquare,
  LuSquareCheck,
  LuUsers,
} from "react-icons/lu";
import { toast } from "@/lib/toast";
import { AdminRefresh } from "@/components/admin/AdminRefresh";
import AdminShell from "@/components/admin/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import {
  columnsFor,
  deleteCustomColumn,
  type CustomColumn,
} from "@/lib/customColumns";
import { AdminColumns } from "@/components/admin/AdminColumns";
import { AdminWalkIn } from "@/components/admin/AdminWalkIn";
import {
  AdminGrid,
  customGridColumns,
  exportCsv,
  type GridColumn,
} from "@/components/admin/AdminGrid";
import {
  AdminBadge,
  AdminNotice,
  AdminToolbar,
  adminButton,
  adminSecondaryButton,
} from "@/components/admin/AdminPrimitives";

type Role = "participant" | "volunteer" | "admin";

type Attendee = {
  id: string;
  user_id: string | null;
  role: Role;
  registrationId: string | null;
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

type Staff = {
  user_id: string;
  email: string;
  full_name: string;
  role: Role;
  ticket_code: string | null;
  checked_in_at: string | null;
};

const people: { role: Role; label: string }[] = [
  { role: "participant", label: "Participants" },
  { role: "volunteer", label: "Volunteers" },
  { role: "admin", label: "Admins" },
];

function combine(
  registrations: Omit<Attendee, "role" | "registrationId">[],
  staff: Staff[],
) {
  const left = new Map(registrations.map((row) => [row.id, row]));
  const staffRows = staff.map((person): Attendee => {
    const ticket =
      registrations.find((row) => row.user_id === person.user_id) ??
      registrations.find(
        (row) =>
          !row.user_id &&
          row.email.toLowerCase() === person.email.toLowerCase(),
      );
    if (ticket) left.delete(ticket.id);
    const paid = ticket?.status === "registered" ? ticket : null;
    return {
      id: person.user_id,
      user_id: person.user_id,
      role: person.role,
      registrationId: ticket?.id ?? null,
      version: ticket?.version ?? 0,
      name: person.full_name || ticket?.name || person.email,
      email: person.email,
      phone: ticket?.phone ?? null,
      status: "registered",
      food_pref: ticket?.food_pref ?? "Not selected",
      checked_in_at: paid?.checked_in_at ?? person.checked_in_at,
      ticket_code: paid?.ticket_code ?? person.ticket_code,
      ticket_type: paid?.ticket_type ?? {
        label: person.role === "admin" ? "Admin" : "Volunteer",
      },
      custom: ticket?.custom ?? {},
    };
  });
  const participants = [...left.values()].map(
    (row): Attendee => ({
      ...row,
      role: "participant",
      registrationId: row.id,
    }),
  );
  return [...participants, ...staffRows].sort((first, second) =>
    first.name.localeCompare(second.name),
  );
}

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
  const [roles, setRoles] = useState<Role[]>(["participant"]);
  const [busyId, setBusyId] = useState("");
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
    const [rowsResult, staffResult, settingsResult] = await Promise.all([
      tedxSchema()
        .from("registrations")
        .select(
          "id,user_id,version,name,email,phone,status,food_pref,checked_in_at,ticket_code,custom,ticket_type:ticket_types(label)",
        )
        .order("name")
        .limit(1000),
      tedxSchema()
        .from("profiles")
        .select("user_id,email,full_name,role,ticket_code,checked_in_at")
        .in("role", ["volunteer", "admin"]),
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
          combine(
            (rowsResult.data ?? []) as unknown as Attendee[],
            (staffResult.data ?? []) as Staff[],
          ),
        ),
      );
      setCustomColumns(
        remember(
          "registrations.columns",
          columnsFor(settingsResult.data?.custom_columns, "registrations"),
        ),
      );
      setMessage(staffResult.error?.message ?? "");
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stop = watchTedxTable(["registrations", "profiles"], refresh);
    return () => {
      active = false;
      stop();
    };
  }, []);

  async function update(row: Attendee, changes: Record<string, unknown>) {
    if (!row.registrationId)
      return void toast.info("This can’t be saved yet", {
        description: `${row.name} has not filled in a registration.`,
      });
    const id = toast.loading("Saving…");
    const { error } = await tedxSchema().rpc("admin_update_registration", {
      registration: row.registrationId,
      expected_version: row.version,
      changes,
    });
    if (!error) await refresh();
    toast.result(error, "Attendee updated", "Attendee not updated", id);
  }

  async function mark(row: Attendee, present: boolean) {
    if (!present && !window.confirm(`Undo check-in for ${row.name}?`)) return;
    setBusyId(row.id);
    const { error } = await tedxSchema().rpc(
      present ? "check_in" : "undo_check_in_by_code",
      { code: row.ticket_code },
    );
    if (!error) await refresh();
    setBusyId("");
    toast.result(
      error,
      present ? `${row.name} is checked in` : `${row.name} is not checked in`,
      "Check-in not changed",
    );
  }

  function toggleRole(role: Role) {
    const next = roles.includes(role)
      ? roles.filter((item) => item !== role)
      : [...roles, role];
    if (next.length === 0)
      return void toast.info("Keep at least one group selected");
    setRoles(next);
    setSelected([]);
  }

  const groupRows = rows.filter((row) => roles.includes(row.role));
  const visible = groupRows.filter(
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
      key: "role",
      label: "role",
      type: "enum",
      width: 130,
      value: (row) => row.role,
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
      width: 240,
      value: (row) => row.checked_in_at,
      cell: (row) => (
        <span className="flex items-center gap-2">
          {isAdmin && (
            <input
              aria-label={`${row.name} checked in`}
              checked={Boolean(row.checked_in_at)}
              className="cell-check disabled:cursor-not-allowed disabled:opacity-40"
              disabled={
                busyId === row.id ||
                row.status !== "registered" ||
                !row.ticket_code
              }
              onChange={(event) => void mark(row, event.target.checked)}
              type="checkbox"
            />
          )}
          {row.checked_in_at ? (
            new Date(row.checked_in_at).toLocaleString()
          ) : (
            <span className="text-fg-muted">Not checked in</span>
          )}
        </span>
      ),
    },
    ...customGridColumns<Attendee>(
      customColumns,
      isAdmin
        ? (row, custom) => {
            void update(row, { custom });
          }
        : undefined,
      isAdmin
        ? (column) => void deleteCustomColumn("registrations", column, refresh)
        : undefined,
    ),
  ];

  return (
    <AdminShell
      loading={loading}
      onFind={(text) => {
        setQuery(text);
        if (text) setRoles(people.map((item) => item.role));
      }}
      adminOnly={false}
      panel={{
        title: "Attendees",
        items: views.map((item) => ({
          ...item,
          active: view === item.label,
          count: groupRows.filter((row) => matchesView(row, item.label)).length,
          onSelect: () => {
            setView(item.label);
            setSelected([]);
          },
        })),
        filter: {
          title: "Show",
          items: people.map((item) => ({
            label: item.label,
            icon: roles.includes(item.role) ? LuSquareCheck : LuSquare,
            active: roles.includes(item.role),
            count: rows.filter(
              (row) => row.role === item.role && matchesView(row, view),
            ).length,
            onSelect: () => toggleRole(item.role),
          })),
        },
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
