"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";
import {
  AdminPageTitle,
  adminButton,
  adminTable,
  adminTd,
  adminTh,
} from "@/components/AdminPrimitives";

type AuditRow = {
  id: number;
  at: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  table_name: string;
  row_id: string;
  old_data: unknown;
  new_data: unknown;
};

export default function AdminAudit() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [message, setMessage] = useState("Loading audit log…");
  async function refresh() {
    const { data, error } = await tedxSchema()
      .from("audit_log")
      .select(
        "id,at,actor_id,actor_role,action,table_name,row_id,old_data,new_data",
      )
      .order("at", { ascending: false })
      .limit(500);
    if (error) setMessage(error.message);
    else {
      setRows((data ?? []) as AuditRow[]);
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
  return (
    <AdminShell>
      <div className="space-y-5">
        <AdminPageTitle
          title="Audit log"
          action={
            <button className={adminButton} onClick={() => void refresh()}>
              Refresh
            </button>
          }
        />
        <p className="text-xs text-zinc-500">
          Entries are written by database triggers and cannot be edited through
          this view.
        </p>
        {message && (
          <p
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-400"
            role="status"
          >
            {message}
          </p>
        )}
        <div className="overflow-x-auto rounded-md border border-zinc-800">
          <table className={`${adminTable} min-w-[980px]`}>
            <thead>
              <tr>
                {[
                  "Time",
                  "Actor",
                  "Role",
                  "Action",
                  "Table",
                  "Row",
                  "Change",
                ].map((heading) => (
                  <th className={adminTh} key={heading}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr className="hover:bg-zinc-900/60" key={row.id}>
                  <td className={adminTd}>
                    {new Date(row.at).toLocaleString()}
                  </td>
                  <td className={adminTd}>{row.actor_id ?? "system"}</td>
                  <td className={adminTd}>{row.actor_role ?? "system"}</td>
                  <td className={adminTd}>{row.action}</td>
                  <td className={adminTd}>{row.table_name}</td>
                  <td className={adminTd}>{row.row_id}</td>
                  <td className={adminTd}>
                    <details className="max-w-md">
                      <summary className="cursor-pointer text-rose-300">
                        View
                      </summary>
                      <pre className="mt-2 max-h-72 overflow-auto rounded bg-black p-3 text-[11px] text-zinc-400">
                        {JSON.stringify(
                          { old: row.old_data, new: row.new_data },
                          null,
                          2,
                        )}
                      </pre>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
