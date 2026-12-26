"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";
import {
  AdminPageTitle,
  adminButton,
  adminInput,
  adminLabel,
  adminTable,
  adminTd,
  adminTh,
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
};

export default function AdminAttendees() {
  const [rows, setRows] = useState<Attendee[]>([]);
  const [role, setRole] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("Loading attendee list…");

  async function refresh() {
    const { data: auth } = await supabaseBrowser().auth.getUser();
    if (auth.user) {
      const { data: profile } = await tedxSchema()
        .from("profiles")
        .select("role")
        .eq("user_id", auth.user.id)
        .maybeSingle();
      setRole(profile?.role ?? "");
    }
    const { data, error } = await tedxSchema()
      .from("registrations")
      .select(
        "id,version,name,email,phone,status,food_pref,checked_in_at,ticket_code,ticket_type:ticket_types(label)",
      )
      .order("name")
      .limit(1000);
    if (error) setMessage(error.message);
    else {
      setRows((data ?? []) as unknown as Attendee[]);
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

  async function undo(row: Attendee) {
    if (!window.confirm(`Undo check-in for ${row.name}?`)) return;
    const { error } = await tedxSchema().rpc("undo_check_in", {
      registration: row.id,
      expected_version: row.version,
    });
    setMessage(error ? error.message : "Check-in undone.");
    if (!error) await refresh();
  }

  const visible = rows.filter((row) =>
    `${row.name} ${row.email} ${row.ticket_type?.label ?? ""}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <AdminShell adminOnly={false}>
      <div className="space-y-5">
        <AdminPageTitle
          title="Attendees"
          action={
            <button className={adminButton} onClick={() => void refresh()}>
              Refresh
            </button>
          }
        />
        <label className={`${adminLabel} max-w-sm`}>
          Search
          <input
            className={adminInput}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {message && (
          <p
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-400"
            role="status"
          >
            {message}
          </p>
        )}
        <div className="overflow-x-auto rounded-md border border-zinc-800">
          <table className={`${adminTable} min-w-[850px]`}>
            <thead>
              <tr>
                {[
                  "Name",
                  "Email",
                  "Contact",
                  "Ticket",
                  "Food",
                  "Status",
                  "Check-in",
                  ...(role === "admin" ? ["Action"] : []),
                ].map((heading) => (
                  <th className={adminTh} key={heading}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr className="hover:bg-zinc-900/60" key={row.id}>
                  <td className={adminTd}>{row.name}</td>
                  <td className={adminTd}>{row.email}</td>
                  <td className={adminTd}>{row.phone ?? "—"}</td>
                  <td className={adminTd}>{row.ticket_type?.label ?? "—"}</td>
                  <td className={adminTd}>{row.food_pref}</td>
                  <td className={`${adminTd} capitalize`}>
                    {row.status.replaceAll("_", " ")}
                  </td>
                  <td className={adminTd}>
                    {row.checked_in_at
                      ? new Date(row.checked_in_at).toLocaleString()
                      : "Not checked in"}
                  </td>
                  {role === "admin" && (
                    <td className={adminTd}>
                      {row.checked_in_at && (
                        <button
                          className="text-xs font-medium text-rose-300 hover:text-rose-200"
                          onClick={() => void undo(row)}
                        >
                          Undo check-in
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
