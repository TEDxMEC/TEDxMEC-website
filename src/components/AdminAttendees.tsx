"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";

type Attendee = { id: string; version: number; name: string; email: string; phone: string | null; status: string; food_pref: string; checked_in_at: string | null; ticket_code: string | null; ticket_type: { label: string } | null };

export default function AdminAttendees() {
  const [rows, setRows] = useState<Attendee[]>([]);
  const [role, setRole] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("Loading attendee list…");

  async function refresh() {
    const { data: auth } = await supabaseBrowser().auth.getUser();
    if (auth.user) {
      const { data: profile } = await tedxSchema().from("profiles").select("role").eq("user_id", auth.user.id).maybeSingle();
      setRole(profile?.role ?? "");
    }
    const { data, error } = await tedxSchema().from("registrations").select("id,version,name,email,phone,status,food_pref,checked_in_at,ticket_code,ticket_type:ticket_types(label)").order("name").limit(1000);
    if (error) setMessage(error.message);
    else { setRows((data ?? []) as unknown as Attendee[]); setMessage(""); }
  }

  useEffect(() => {
    let active = true;
    async function load() { if (active) await refresh(); }
    void load();
    const stop = watchTedxTable("registrations", refresh);
    return () => { active = false; stop(); };
  }, []);

  async function undo(row: Attendee) {
    if (!window.confirm(`Undo check-in for ${row.name}?`)) return;
    const { error } = await tedxSchema().rpc("undo_check_in", { registration: row.id, expected_version: row.version });
    setMessage(error ? error.message : "Check-in undone.");
    if (!error) await refresh();
  }

  const visible = rows.filter((row) => `${row.name} ${row.email} ${row.ticket_type?.label ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  return <AdminShell adminOnly={false}><div className="admin-inner">
    <div className="admin-toolbar"><h2>Attendees</h2><button className="portal-button" onClick={() => void refresh()}>Refresh</button></div>
    <label className="admin-search">Search<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    {message && <p role="status">{message}</p>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Contact</th><th>Ticket</th><th>Food</th><th>Status</th><th>Check-in</th>{role === "admin" && <th>Action</th>}</tr></thead><tbody>{visible.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.email}</td><td>{row.phone ?? "—"}</td><td>{row.ticket_type?.label ?? "—"}</td><td>{row.food_pref}</td><td>{row.status}</td><td>{row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : "Not checked in"}</td>{role === "admin" && <td>{row.checked_in_at && <button className="portal-inline" onClick={() => void undo(row)}>Undo check-in</button>}</td>}</tr>)}</tbody></table></div>
  </div></AdminShell>;
}
