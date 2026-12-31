"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import {
  LuBan,
  LuCircleCheck,
  LuColumns3,
  LuDownload,
  LuPlus,
  LuReceipt,
  LuTable2,
  LuTicket,
  LuTrash2,
  LuTriangleAlert,
} from "react-icons/lu";
import type { IconType } from "react-icons";
import { toast } from "@/lib/toast";
import { Dropdown } from "@/components/Dropdown";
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

type Registration = {
  id: string;
  booking_id: string;
  version: number;
  checked_in_at: string | null;
  name: string;
  email: string;
  phone: string | null;
  food_pref: string;
  fasting: boolean;
  status: string;
  payment_check: string;
  amount: number | null;
  utr: string | null;
  ticket_code: string | null;
  receipt_path: string | null;
  id_card_path: string | null;
  ticket_type: { label: string } | null;
  custom: Record<string, unknown>;
  created_at: string;
};

const views: { label: string; icon: IconType }[] = [
  { label: "All", icon: LuTable2 },
  { label: "Registered", icon: LuTicket },
  { label: "Checked in", icon: LuCircleCheck },
  { label: "Payment mismatch", icon: LuTriangleAlert },
  { label: "Refund due", icon: LuReceipt },
  { label: "Removed", icon: LuTrash2 },
  { label: "Blacklisted", icon: LuBan },
];

const statusTones: Record<string, BadgeTone> = {
  registered: "success",
  refund_due: "warning",
  blacklisted: "danger",
};

function matchesView(row: Registration, view: string) {
  if (view === "All") return true;
  if (view === "Checked in") return Boolean(row.checked_in_at);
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

export default function AdminSheet() {
  const [rows, setRows] = useState<Registration[]>(() =>
    recall("registrations.rows", []),
  );
  const [columns, setColumns] = useState<CustomColumn[]>(() =>
    recall("registrations.columns", []),
  );
  const { notes, refreshNotes, saveNote } = useNotes("registrations");
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!isRemembered("registrations.rows"));
  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const closeRow = useCallback(() => setOpenId(null), []);
  const closeAdd = useCallback(() => setShowAdd(false), []);
  const [showColumns, setShowColumns] = useState(false);
  const closeColumns = useCallback(() => setShowColumns(false), []);

  async function refresh() {
    const db = tedxSchema();
    const [rowsResult, settingsResult] = await Promise.all([
        db
          .from("registrations")
          .select(
            "id,booking_id,version,name,email,phone,food_pref,fasting,status,payment_check,amount,utr,ticket_code,receipt_path,id_card_path,custom,created_at,checked_in_at,ticket_type:ticket_types(label)",
          )
          .order("created_at", { ascending: false }),
        db
          .from("settings")
          .select("custom_columns")
          .eq("singleton", true)
          .single(),
      ]);
    setLoading(false);
    const error =
      rowsResult.error ??
      settingsResult.error;
    if (error) return setMessage(error.message);
    setRows(
      remember(
        "registrations.rows",
        (rowsResult.data ?? []) as unknown as Registration[],
      ),
    );
    setColumns(
      remember(
        "registrations.columns",
        columnsFor(settingsResult.data?.custom_columns, "registrations"),
      ),
    );
    setMessage("");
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

  const visibleRows = rows.filter((row) => {
    const textMatch =
      `${row.name} ${row.email} ${row.ticket_type?.label ?? ""} ${row.ticket_code ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase());
    return textMatch && matchesView(row, filter);
  });
  const openRow = rows.find((row) => row.id === openId);
  const paidTogether = rows.filter(
    (row) => row.booking_id === openRow?.booking_id && row.amount !== null,
  );
  const paidTotal = paidTogether.reduce(
    (total, row) => total + Number(row.amount),
    0,
  );

  async function update(row: Registration, changes: Record<string, unknown>) {
    const id = toast.loading("Saving…");
    const { error } = await tedxSchema().rpc("admin_update_registration", {
      registration: row.id,
      expected_version: row.version,
      changes,
    });
    if (!error) await refresh();
    toast.result(
      error,
      "Registration updated",
      "Registration not updated",
      id,
    );
  }

  async function setStatus(row: Registration, status: string) {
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

  function paymentSelect(row: Registration, className: string) {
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

  const gridColumns: GridColumn<Registration>[] = [
    {
      key: "name",
      label: "name",
      type: "text",
      width: 240,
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
      save: (row, phone) => void update(row, { phone }),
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
    {
      key: "payment",
      label: "payment",
      type: "enum",
      width: 150,
      value: (row) => row.payment_check,
      cell: (row) =>
        paymentSelect(
          row,
          "w-full rounded",
        ),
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
    notesColumn(notes, (row) => row.id, saveNote),
    ...customGridColumns<Registration>(
      columns,
      (row, custom) => void update(row, { custom }),
      (column) => void deleteCustomColumn("registrations", column, refresh),
    ),
    {
      key: "created",
      label: "created_at",
      type: "timestamp",
      width: 210,
      value: (row) => row.created_at,
      cell: (row) => new Date(row.created_at).toLocaleString(),
    },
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
      onFind={setQuery}
      panel={{
        title: "Registrations",
        items: views.map((view) => ({
          ...view,
          active: filter === view.label,
          count: rows.filter((row) => matchesView(row, view.label)).length,
          onSelect: () => {
            setFilter(view.label);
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
              "registrations",
              gridColumns,
              selected.length > 0
                ? visibleRows.filter((row) => selected.includes(row.id))
                : visibleRows,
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
        <button className={adminButton} onClick={() => setShowAdd(true)}>
          <LuPlus aria-hidden="true" size={14} />
          Add row
        </button>
      </AdminToolbar>
      <AdminNotice>{message}</AdminNotice>
      <AdminGrid
        columns={gridColumns}
        name="registrations"
        empty={message ? "" : "No registrations in this view"}
        onOpen={(row) => setOpenId(row.id)}
        onSelect={setSelected}
        rowId={(row) => row.id}
        rows={visibleRows}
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
            <button
              className={adminSecondaryButton}
              onClick={() => void setStatus(openRow, "registered")}
            >
              Mark registered
            </button>
            <button
              className={adminSecondaryButton}
              onClick={() => void setStatus(openRow, "refund_due")}
            >
              Mark refund due
            </button>
            <button
              className={adminDangerButton}
              onClick={() => void setStatus(openRow, "removed")}
            >
              Remove
            </button>
            <button
              className={adminDangerButton}
              onClick={() => void setStatus(openRow, "blacklisted")}
            >
              Blacklist
            </button>
          </div>
        </AdminDrawer>
      )}

      {showAdd && (
        <AdminWalkIn onAdded={refresh} onClose={closeAdd} />
      )}
      {showColumns && (
        <AdminColumns
          columns={columns}
          onChange={refresh}
          onClose={closeColumns}
          table="registrations"
        />
      )}
    </AdminShell>
  );
}
