"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";

type AuditRow = { id: number; at: string; actor_id: string | null; actor_role: string | null; action: string; table_name: string; row_id: string; old_data: unknown; new_data: unknown };

export default function AdminAudit() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [message, setMessage] = useState("Loading audit log…");
  async function refresh() {
    const { data, error } = await tedxSchema().from("audit_log").select("id,at,actor_id,actor_role,action,table_name,row_id,old_data,new_data").order("at", { ascending: false }).limit(500);
    if (error) setMessage(error.message);
    else { setRows((data ?? []) as AuditRow[]); setMessage(""); }
  }
  useEffect(() => {
    let active = true;
    async function load() { if (active) await refresh(); }
    void load();
    const stop = watchTedxTable("audit_log", refresh);
    return () => { active = false; stop(); };
  }, []);
  return <AdminShell><div className="admin-inner">
    <div className="admin-toolbar"><h2>Audit log</h2><button className="portal-button" onClick={() => void refresh()}>Refresh</button></div>
    <p className="portal-note">Entries are written by database triggers and cannot be edited through this view.</p>
    {message && <p role="status">{message}</p>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Time</th><th>Actor</th><th>Role</th><th>Action</th><th>Table</th><th>Row</th><th>Change</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{new Date(row.at).toLocaleString()}</td><td>{row.actor_id ?? "system"}</td><td>{row.actor_role ?? "system"}</td><td>{row.action}</td><td>{row.table_name}</td><td>{row.row_id}</td><td><details><summary>View</summary><pre>{JSON.stringify({ old: row.old_data, new: row.new_data }, null, 2)}</pre></details></td></tr>)}</tbody></table></div>
  </div></AdminShell>;
}
