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
import { Checkbox } from "@/components/Checkbox";
import { toast } from "@/lib/toast";
import { AdminRefresh } from "@/components/admin/AdminRefresh";
import AdminShell from "@/components/admin/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import { useNotes } from "@/lib/useNotes";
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
  notesColumn,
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
  created_at: string;
  role: Role;
  booked_by: string;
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

type Staff = { user_id: string; email: string; role: Role };

type Account = { user_id: string; full_name: string };

type Registration = Omit<Attendee, "role" | "booked_by">;

const people: { role: Role; label: string }[] = [
  { role: "participant", label: "Participants" },
  { role: "volunteer", label: "Volunteers" },
  { role: "admin", label: "Admins" },
];

function withPeople(
  registrations: Registration[],
  staff: Staff[],
  accounts: Account[],
) {
  const firstTicket = new Map<string, Registration>();
  const names = new Map(
    accounts.map((account) => [account.user_id, account.full_name]),
  );
  for (const row of registrations) {
    if (!row.user_id || row.status !== "registered") continue;
    const first = firstTicket.get(row.user_id);
    if (!first || row.created_at < first.created_at)
      firstTicket.set(row.user_id, row);
  }
  return registrations.map((row): Attendee => {
    const booked_by = row.user_id
      ? names.get(row.user_id) || row.email
      : "Added by the team";
    const first = row.user_id && firstTicket.get(row.user_id);
    if (first && first.id !== row.id)
      return { ...row, booked_by, role: "participant" };
    const person = staff.find((item) =>
      row.user_id
        ? item.user_id === row.user_id
        : item.email.toLowerCase() === row.email.toLowerCase(),
    );
    return { ...row, booked_by, role: person?.role ?? "participant" };
  });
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
  const { notes, refreshNotes, saveNote } = useNotes("registrations");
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
    const [rowsResult, staffResult, accountsResult, settingsResult] =
      await Promise.all([
        tedxSchema()
          .from("registrations")
          .select(
            "id,user_id,created_at,version,name,email,phone,status,food_pref,checked_in_at,ticket_code,custom,ticket_type:ticket_types(label)",
          )
          .order("name")
          .limit(1000),
        tedxSchema()
          .from("profiles")
          .select("user_id,email,role")
          .in("role", ["volunteer", "admin"]),
        tedxSchema().from("profiles").select("user_id,full_name"),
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
          withPeople(
            (rowsResult.data ?? []) as unknown as Registration[],
            (staffResult.data ?? []) as Staff[],
            (accountsResult.data ?? []) as Account[],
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
    const id = toast.loading("Saving…");
    const { error } = await tedxSchema().rpc("admin_update_registration", {
      registration: row.id,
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
      `${row.name} ${row.email} ${row.ticket_type?.label ?? ""} ${row.ticket_code ?? ""}`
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
      key: "booked_by",
      label: "booked_by",
      type: "text",
      width: 200,
      value: (row) => row.booked_by,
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
      key: "ticket_code",
      label: "ticket_code",
      type: "text",
      width: 150,
      value: (row) => row.ticket_code,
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
            <Checkbox
              aria-label={`${row.name} checked in`}
              checked={Boolean(row.checked_in_at)}
              className="cell-check"
              disabled={
                busyId === row.id ||
                row.status !== "registered" ||
                !row.ticket_code
              }
              onChange={(event) => void mark(row, event.target.checked)}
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
    notesColumn(notes, (row) => row.id, isAdmin ? saveNote : undefined),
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
        <AdminRefresh
          onRefresh={async () => {
            await Promise.all([refresh(), refreshNotes()]);
          }}
        />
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
