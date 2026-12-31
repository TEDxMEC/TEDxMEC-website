"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import type { IconType } from "react-icons";
import {
  LuBan,
  LuCircleCheck,
  LuCircleDashed,
  LuColumns3,
  LuDownload,
  LuPlus,
  LuReceipt,
  LuTicket,
  LuTrash2,
  LuTriangleAlert,
  LuUsers,
  LuWallet,
} from "react-icons/lu";
import { Checkbox } from "@/components/Checkbox";
import { Dropdown } from "@/components/Dropdown";
import { toast } from "@/lib/toast";
import { AdminRefresh } from "@/components/admin/AdminRefresh";
import AdminShell from "@/components/admin/AdminShell";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";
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
  AdminDrawer,
  AdminNotice,
  AdminRow,
  AdminToolbar,
  adminButton,
  adminDangerButton,
  adminInput,
  adminSecondaryButton,
  type BadgeTone,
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
  booking_id: string;
  fasting: boolean;
  payment_check: string;
  amount: number | null;
  utr: string | null;
  receipt_path: string | null;
  id_card_path: string | null;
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

const checkInFields =
  "id,user_id,created_at,version,name,email,phone,status,food_pref,checked_in_at,ticket_code,custom,ticket_type:ticket_types(label)";
const paymentFields =
  "booking_id,fasting,payment_check,amount,utr,receipt_path,id_card_path";

const views: { label: string; icon: IconType; adminOnly?: boolean }[] = [
  { label: "All attendees", icon: LuUsers },
  { label: "Registered", icon: LuTicket, adminOnly: true },
  { label: "Checked in", icon: LuCircleCheck },
  { label: "Not checked in", icon: LuCircleDashed },
  { label: "Payment to check", icon: LuWallet, adminOnly: true },
  { label: "Payment mismatch", icon: LuTriangleAlert, adminOnly: true },
  { label: "Refund due", icon: LuReceipt, adminOnly: true },
  { label: "Removed", icon: LuTrash2, adminOnly: true },
  { label: "Blacklisted", icon: LuBan, adminOnly: true },
];

const statusTones: Record<string, BadgeTone> = {
  registered: "success",
  refund_due: "warning",
  blacklisted: "danger",
};

const statusActions = [
  { status: "registered", label: "Mark registered", danger: false },
  { status: "refund_due", label: "Mark refund due", danger: false },
  { status: "removed", label: "Remove", danger: true },
  { status: "blacklisted", label: "Blacklist", danger: true },
];

const undoLabels: Record<string, string> = {
  refund_due: "Undo refund due",
  removed: "Undo remove",
  blacklisted: "Undo blacklist",
};

function matchesView(row: Attendee, view: string) {
  if (view === "All attendees") return true;
  if (view === "Checked in") return Boolean(row.checked_in_at);
  if (view === "Not checked in")
    return row.status === "registered" && !row.checked_in_at;
  if (view === "Payment to check")
    return row.status === "registered" && row.payment_check === "unchecked";
  if (view === "Payment mismatch") return row.payment_check === "mismatch";
  return row.status === view.toLowerCase().replaceAll(" ", "_");
}

function PaymentScreenshot({ path }: { path: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void supabaseBrowser()
      .storage.from("tedx-receipts")
      .createSignedUrl(path, 60)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setFailed(true);
        else setUrl(data.signedUrl);
      });
    return () => {
      active = false;
    };
  }, [path]);

  return (
    <div className="grid min-h-40 shrink-0 place-items-center border-t border-line px-5 py-4 text-fg-muted">
      {failed ? (
        <p role="alert">The payment screenshot could not be loaded.</p>
      ) : url ? (
        <Image
          alt="Payment screenshot"
          className="h-auto max-h-[70dvh] w-auto max-w-full rounded-md"
          height={800}
          onError={() => setFailed(true)}
          src={url}
          unoptimized
          width={600}
        />
      ) : (
        <p role="status">Loading payment screenshot…</p>
      )}
    </div>
  );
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
  const [openId, setOpenId] = useState<string | null>(null);
  const closeRow = useCallback(() => setOpenId(null), []);
  const closeAdd = useCallback(() => setShowAdd(false), []);
  const closeColumns = useCallback(() => setShowColumns(false), []);
  const [view, setView] = useState("All attendees");
  const [roles, setRoles] = useState<Role[]>(() =>
    people.map((item) => item.role),
  );
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!isRemembered("attendees.rows"));

  async function refresh() {
    const { data: auth, error: authError } =
      await supabaseBrowser().auth.getUser();
    if (authError) {
      setLoading(false);
      return setMessage(authError.message);
    }
    const { data: profile, error: profileError } = await tedxSchema()
      .from("profiles")
      .select("role")
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (profileError) {
      setLoading(false);
      return setMessage(profileError.message);
    }
    setRole(remember("attendees.role", profile?.role ?? ""));
    const admin = profile?.role === "admin";
    const [rowsResult, staffResult, accountsResult, settingsResult] =
      await Promise.all([
        tedxSchema()
          .from("registrations")
          .select(admin ? `${checkInFields},${paymentFields}` : checkInFields)
          .order(admin ? "created_at" : "name", { ascending: !admin })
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

  async function setStatus(row: Attendee, status: string) {
    const reason = window.prompt(`Reason for ${status.replaceAll("_", " ")}:`);
    if (reason === null) return;
    const { error } = await tedxSchema().rpc("set_status", {
      registration: row.id,
      new_status: status,
      reason,
      expected_version: row.version,
    });
    if (!error) await refresh();
    toast.result(error, "Status updated", "Status not updated");
  }

  async function openPrivateFile(
    path: string,
    bucket: "tedx-receipts" | "tedx-id-cards",
  ) {
    const { data, error } = await supabaseBrowser()
      .storage.from(bucket)
      .createSignedUrl(path, 60);
    if (error)
      toast.error("File could not be opened", { description: error.message });
    else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  function paymentSelect(row: Attendee, className: string) {
    return (
      <Dropdown
        className={className}
        label={`Payment review for ${row.name}`}
        onChange={(check) => void update(row, { payment_check: check })}
        options={[
          { value: "unchecked", label: "Unchecked" },
          { value: "verified", label: "Verified" },
          { value: "mismatch", label: "Mismatch" },
        ]}
        value={row.payment_check}
      />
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

  const isAdmin = role === "admin";
  const openRow = rows.find((row) => isAdmin && row.id === openId);
  const paidTogether = rows.filter(
    (row) => row.booking_id === openRow?.booking_id && row.amount !== null,
  );
  const paidTotal = paidTogether.reduce(
    (total, row) => total + Number(row.amount),
    0,
  );

  const groupRows = rows.filter((row) => roles.includes(row.role));
  const shownViews = views.filter((item) => isAdmin || !item.adminOnly);
  const visible = groupRows.filter(
    (row) =>
      matchesView(row, view) &&
      `${row.name} ${row.email} ${row.ticket_type?.label ?? ""} ${row.ticket_code ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );

  const createdColumn: GridColumn<Attendee> = {
    key: "created",
    label: "created_at",
    type: "timestamp",
    width: 210,
    value: (row) => row.created_at,
    cell: (row) => new Date(row.created_at).toLocaleString(),
  };
  const paymentColumns: GridColumn<Attendee>[] = [
    {
      key: "payment",
      label: "payment",
      type: "enum",
      width: 150,
      value: (row) => row.payment_check,
      cell: (row) =>
        paymentSelect(row, "w-full rounded"),
    },
    {
      key: "amount",
      label: "amount",
      type: "inr",
      width: 130,
      value: (row) => (row.amount === null ? null : Number(row.amount)),
      cell: (row) =>
        row.amount === null ? (
          <span className="text-fg-muted">NULL</span>
        ) : (
          `₹${Number(row.amount).toFixed(2)}`
        ),
    },
    {
      key: "utr",
      label: "utr",
      type: "text",
      width: 170,
      value: (row) => row.utr,
      save: (row, utr) => void update(row, { utr }),
    },
  ];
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
      key: "status",
      label: "status",
      type: "enum",
      width: 150,
      value: (row) => row.status,
      cell: (row) => (
        <AdminBadge tone={statusTones[row.status] ?? "neutral"}>
          {row.status.replaceAll("_", " ")}
        </AdminBadge>
      ),
    },
    ...(isAdmin ? paymentColumns : []),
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
    ...(isAdmin ? [createdColumn] : []),
  ];

  const openRowFields: [string, string | null | undefined][] = openRow
    ? [
        ["Email", openRow.email],
        ["Phone", openRow.phone],
        ["Ticket type", openRow.ticket_type?.label],
        ["Ticket code", openRow.ticket_code],
        ["Food preference", openRow.food_pref],
        ["Fasting", openRow.fasting ? "Yes" : "No"],
        [
          "Amount",
          openRow.amount === null
            ? null
            : `₹${Number(openRow.amount).toFixed(2)}`,
        ],
        ...(paidTogether.length > 1
          ? [
              [
                "Paid together",
                `₹${paidTotal.toFixed(2)} for ${paidTogether.length} tickets: ${paidTogether.map((row) => row.name).join(", ")}`,
              ] as [string, string],
            ]
          : []),
        ["UTR", openRow.utr],
        ["Registered at", new Date(openRow.created_at).toLocaleString()],
        [
          "Checked in at",
          openRow.checked_in_at
            ? new Date(openRow.checked_in_at).toLocaleString()
            : null,
        ],
      ]
    : [];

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
        items: shownViews.map((item) => ({
          label: item.label,
          icon: item.icon,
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
        onOpen={isAdmin ? (row) => setOpenId(row.id) : undefined}
        onSelect={setSelected}
        rowId={(row) => row.id}
        rows={visible}
        selected={selected}
      />
      {openRow && (
        <AdminDrawer onClose={closeRow} title={openRow.name}>
          <AdminNotice>{message}</AdminNotice>
          <dl>
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <dt className="text-fg-light">Status</dt>
              <dd>
                <AdminBadge tone={statusTones[openRow.status] ?? "neutral"}>
                  {openRow.status.replaceAll("_", " ")}
                </AdminBadge>
              </dd>
            </div>
            {openRowFields.map(([label, value]) => (
              <div
                className="flex items-center justify-between gap-6 border-b border-line px-5 py-3"
                key={label}
              >
                <dt className="shrink-0 text-fg-light">{label}</dt>
                <dd className="min-w-0 break-words text-right">
                  {value || <span className="text-fg-muted">NULL</span>}
                </dd>
              </div>
            ))}
          </dl>
          <AdminRow label="Payment review">
            {paymentSelect(openRow, adminInput)}
          </AdminRow>
          {openRow.receipt_path && (
            <PaymentScreenshot
              key={openRow.receipt_path}
              path={openRow.receipt_path}
            />
          )}
          <div className="flex flex-wrap gap-2 border-y border-line px-5 py-4">
            {openRow.receipt_path && (
              <button
                className={adminSecondaryButton}
                onClick={() =>
                  void openPrivateFile(openRow.receipt_path!, "tedx-receipts")
                }
              >
                View payment screenshot
              </button>
            )}
            {openRow.id_card_path && (
              <button
                className={adminSecondaryButton}
                onClick={() =>
                  void openPrivateFile(openRow.id_card_path!, "tedx-id-cards")
                }
              >
                View ID card
              </button>
            )}
            {!openRow.receipt_path && !openRow.id_card_path && (
              <span className="text-fg-muted">No files uploaded</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2 px-5 py-4">
            {statusActions
              .filter((action) => action.status !== openRow.status)
              .map((action) => (
                <button
                  className={
                    action.danger ? adminDangerButton : adminSecondaryButton
                  }
                  key={action.status}
                  onClick={() => void setStatus(openRow, action.status)}
                >
                  {action.status === "registered"
                    ? (undoLabels[openRow.status] ?? action.label)
                    : action.label}
                </button>
              ))}
          </div>
        </AdminDrawer>
      )}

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
