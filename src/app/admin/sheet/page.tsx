"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import {
  compressUpload,
  openPhase,
  type SalePhase,
  type TicketType,
} from "@/lib/registration";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";
import {
  AdminPageTitle,
  adminButton,
  adminCard,
  adminInput,
  adminLabel,
  adminSelect,
  adminTable,
  adminTd,
  adminTh,
} from "@/components/AdminPrimitives";

type Registration = {
  id: string;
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

type CustomColumn = { key: string; label: string };

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export default function AdminSheet() {
  const [rows, setRows] = useState<Registration[]>([]);
  const [types, setTypes] = useState<TicketType[]>([]);
  const [phases, setPhases] = useState<SalePhase[]>([]);
  const [columns, setColumns] = useState<CustomColumn[]>([]);
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("Loading registrations…");
  const [showAdd, setShowAdd] = useState(false);
  const [ticketId, setTicketId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [idCard, setIdCard] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setMessage("Loading registrations…");
    const db = tedxSchema();
    const [rowsResult, typeResult, phaseResult, settingsResult] =
      await Promise.all([
        db
          .from("registrations")
          .select(
            "id,version,name,email,phone,food_pref,fasting,status,payment_check,amount,utr,ticket_code,receipt_path,id_card_path,custom,created_at,checked_in_at,ticket_type:ticket_types(label)",
          )
          .order("created_at", { ascending: false }),
        db
          .from("ticket_types")
          .select("id,label,fields,needs_id_card,prices,active,sort_order")
          .eq("active", true)
          .order("sort_order"),
        db
          .from("sale_phases")
          .select("id,name,opens_at,closes_at,max_limit,force_closed"),
        db
          .from("settings")
          .select("custom_columns")
          .eq("singleton", true)
          .single(),
      ]);
    const error =
      rowsResult.error ??
      typeResult.error ??
      phaseResult.error ??
      settingsResult.error;
    if (error) return setMessage(error.message);
    setRows((rowsResult.data ?? []) as unknown as Registration[]);
    setTypes((typeResult.data ?? []) as TicketType[]);
    setPhases((phaseResult.data ?? []) as SalePhase[]);
    setColumns((settingsResult.data?.custom_columns ?? []) as CustomColumn[]);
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
    const stateMatch =
      filter === "All" ||
      (filter === "Checked in"
        ? Boolean(row.checked_in_at)
        : filter === "Payment mismatch"
          ? row.payment_check === "mismatch"
          : row.status === filter.toLowerCase().replaceAll(" ", "_"));
    return textMatch && stateMatch;
  });
  const selectedType = types.find((ticket) => ticket.id === ticketId);
  const phase = openPhase(phases);

  async function update(row: Registration, changes: Record<string, unknown>) {
    const { error } = await tedxSchema().rpc("admin_update_registration", {
      registration: row.id,
      expected_version: row.version,
      changes,
    });
    if (error) setMessage(error.message);
    else {
      setMessage("Registration updated.");
      await refresh();
    }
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
    if (error) setMessage(error.message);
    else {
      setMessage("Registration status updated.");
      await refresh();
    }
  }

  async function openPrivateFile(
    path: string,
    bucket: "tedx-receipts" | "tedx-id-cards",
  ) {
    const { data, error } = await supabaseBrowser()
      .storage.from(bucket)
      .createSignedUrl(path, 60);
    if (error) setMessage(error.message);
    else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function addWalkIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedType || !phase)
      return setMessage("Choose an active ticket type and open phase.");
    setBusy(true);
    let idCardPath: string | null = null;
    if (selectedType.needs_id_card) {
      if (!idCard) {
        setBusy(false);
        return setMessage("This ticket type requires an ID card image.");
      }
      try {
        const { data, error } = await supabaseBrowser().auth.getUser();
        if (error || !data.user)
          throw error ?? new Error("Admin account is unavailable");
        const packed = await compressUpload(idCard);
        idCardPath = `${data.user.id}/${crypto.randomUUID()}${packed.type === "image/webp" ? ".webp" : packed.type === "image/png" ? ".png" : ".jpg"}`;
        const uploadResult = await supabaseBrowser()
          .storage.from("tedx-id-cards")
          .upload(idCardPath, packed, {
            contentType: packed.type,
            upsert: false,
          });
        if (uploadResult.error) throw uploadResult.error;
      } catch (cause) {
        setBusy(false);
        return setMessage(
          cause instanceof Error ? cause.message : "ID card upload failed",
        );
      }
    }
    const result = await tedxSchema().rpc(
      "admin_create_registration_with_id_card",
      {
        attendee_name: name,
        attendee_email: email,
        attendee_phone: phone || null,
        ticket_type: selectedType.id,
        sale_phase: phase.id,
        attendee_details: Object.fromEntries(
          Object.entries(details).map(([key, value]) => [
            key,
            selectedType.fields.find((field) => field.key === key)?.type ===
            "year"
              ? Number(value)
              : value,
          ]),
        ),
        attendee_custom: {},
        attendee_food_pref: "Not selected",
        attendee_fasting: false,
        payment_utr: null,
        attendee_id_card_path: idCardPath,
      },
    );
    setBusy(false);
    if (result.error) return setMessage(result.error.message);
    setShowAdd(false);
    setName("");
    setEmail("");
    setPhone("");
    setDetails({});
    setMessage("Walk-in registration added.");
    await refresh();
  }

  function exportCsv() {
    const headers = [
      "Name",
      "Email",
      "Phone",
      "Ticket type",
      "Status",
      "Payment review",
      "Amount",
      "UTR",
      ...columns.map((column) => column.label),
    ];
    const csvRows = visibleRows.map((row) => [
      row.name,
      row.email,
      row.phone,
      row.ticket_type?.label,
      row.status,
      row.payment_check,
      row.amount,
      row.utr,
      ...columns.map((column) => row.custom?.[column.key]),
    ]);
    const content = [headers, ...csvRows]
      .map((line) => line.map(csvCell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "tedxmec-registrations.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminShell>
      <div className="space-y-5">
        <AdminPageTitle
          title="Registrations"
          action={
            <div className="flex flex-wrap gap-2">
              <button className={adminButton} onClick={() => void refresh()}>
                Refresh
              </button>
              <button className={adminButton} onClick={exportCsv}>
                Export CSV
              </button>
              <button
                className={adminButton}
                onClick={() => setShowAdd(!showAdd)}
              >
                Add row
              </button>
            </div>
          }
        />
        <div className="flex flex-wrap items-end gap-3 rounded-md border border-zinc-800 bg-[#151515] p-3">
          <label className={adminLabel}>
            Search
            <input
              className={adminInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className={adminLabel}>
            View
            <select
              className={adminSelect}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              {[
                "All",
                "Registered",
                "Checked in",
                "Payment mismatch",
                "Refund due",
                "Removed",
                "Blacklisted",
              ].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <span className="pb-2 text-xs text-zinc-500">
            {visibleRows.length} records
          </span>
        </div>
        {showAdd && (
          <form className={`${adminCard} grid gap-4`} onSubmit={addWalkIn}>
            <h2 className="text-sm font-semibold text-zinc-200">
              Add walk-in registration
            </h2>
            <label className={adminLabel}>
              Ticket type
              <select
                className={adminSelect}
                required
                value={ticketId}
                onChange={(event) => {
                  setTicketId(event.target.value);
                  setDetails({});
                }}
              >
                <option value="">Choose</option>
                {types.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {selectedType && (
              <>
                <label className={adminLabel}>
                  Name
                  <input
                    className={adminInput}
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <label className={adminLabel}>
                  Email
                  <input
                    className={adminInput}
                    required
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label className={adminLabel}>
                  Phone
                  <input
                    className={adminInput}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                </label>
                {selectedType.fields.map((field) => (
                  <label className={adminLabel} key={field.key}>
                    {field.label}
                    {field.type === "select" ? (
                      <select
                        className={adminSelect}
                        required={field.required}
                        value={details[field.key] ?? ""}
                        onChange={(event) =>
                          setDetails({
                            ...details,
                            [field.key]: event.target.value,
                          })
                        }
                      >
                        <option value="">Choose</option>
                        {field.options?.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className={adminInput}
                        required={field.required}
                        type={field.type === "year" ? "number" : "text"}
                        min={field.min}
                        max={field.max}
                        value={details[field.key] ?? ""}
                        onChange={(event) =>
                          setDetails({
                            ...details,
                            [field.key]: event.target.value,
                          })
                        }
                      />
                    )}
                  </label>
                ))}
                {selectedType.needs_id_card && (
                  <label className={adminLabel}>
                    ID card · image up to 500 KB
                    <input
                      className={adminInput}
                      required
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) =>
                        setIdCard(event.target.files?.[0] ?? null)
                      }
                    />
                  </label>
                )}
              </>
            )}
            <p className="text-xs text-zinc-500">
              {phase
                ? `Open phase: ${phase.name}${selectedType?.prices[phase.id] === undefined ? " · no price set" : ` · ₹${Number(selectedType.prices[phase.id]).toFixed(2)}`}`
                : "No sale phase is open."}
            </p>
            <button
              className={`${adminButton} w-fit`}
              disabled={
                busy ||
                !selectedType ||
                !phase ||
                selectedType.prices[phase.id] === undefined
              }
            >
              {busy ? "Adding…" : "Add registration"}
            </button>
          </form>
        )}
        {message && (
          <p
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-400"
            role="status"
          >
            {message}
          </p>
        )}
        <div className="overflow-x-auto rounded-md border border-zinc-800">
          <table className={`${adminTable} min-w-max`}>
            <thead>
              <tr>
                {[
                  "Name",
                  "Email",
                  "Ticket",
                  "Status",
                  "Payment",
                  "Amount",
                  "UTR",
                  "Proof",
                  ...columns.map((column) => column.label),
                  "Actions",
                ].map((heading) => (
                  <th className={adminTh} key={heading}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr className="hover:bg-zinc-900/60" key={row.id}>
                  <td className={adminTd}>{row.name}</td>
                  <td className={adminTd}>{row.email}</td>
                  <td className={adminTd}>{row.ticket_type?.label ?? "—"}</td>
                  <td className={`${adminTd} capitalize`}>
                    {row.status.replaceAll("_", " ")}
                  </td>
                  <td className={adminTd}>
                    <select
                      className={adminSelect}
                      aria-label={`Payment review for ${row.name}`}
                      value={row.payment_check}
                      onChange={(event) =>
                        void update(row, { payment_check: event.target.value })
                      }
                    >
                      <option value="unchecked">Unchecked</option>
                      <option value="verified">Verified</option>
                      <option value="mismatch">Mismatch</option>
                    </select>
                  </td>
                  <td className={adminTd}>
                    {row.amount === null
                      ? "—"
                      : `₹${Number(row.amount).toFixed(2)}`}
                  </td>
                  <td className={adminTd}>{row.utr ?? "—"}</td>
                  <td className={adminTd}>
                    {row.receipt_path && (
                      <button
                        className="mr-2 text-xs text-rose-300 hover:text-rose-200"
                        onClick={() =>
                          void openPrivateFile(
                            row.receipt_path!,
                            "tedx-receipts",
                          )
                        }
                      >
                        Receipt
                      </button>
                    )}
                    {row.id_card_path && (
                      <button
                        className="text-xs text-rose-300 hover:text-rose-200"
                        onClick={() =>
                          void openPrivateFile(
                            row.id_card_path!,
                            "tedx-id-cards",
                          )
                        }
                      >
                        ID card
                      </button>
                    )}
                  </td>
                  {columns.map((column) => (
                    <td className={adminTd} key={column.key}>
                      <button
                        className="max-w-40 truncate text-left text-xs text-rose-300 hover:text-rose-200"
                        onClick={() => {
                          const value = window.prompt(
                            column.label,
                            String(row.custom?.[column.key] ?? ""),
                          );
                          if (value !== null)
                            void update(row, {
                              custom: { ...row.custom, [column.key]: value },
                            });
                        }}
                      >
                        {String(row.custom?.[column.key] ?? "—")}
                      </button>
                    </td>
                  ))}
                  <td className={adminTd}>
                    <select
                      className={adminSelect}
                      aria-label={`Change status for ${row.name}`}
                      value=""
                      onChange={(event) => {
                        if (event.target.value)
                          void setStatus(row, event.target.value);
                      }}
                    >
                      <option value="">Set status</option>
                      <option value="registered">Registered</option>
                      <option value="removed">Removed</option>
                      <option value="blacklisted">Blacklisted</option>
                      <option value="refund_due">Refund due</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-zinc-600">
          Bi-sync is planned for a later phase.
        </p>
      </div>
    </AdminShell>
  );
}
