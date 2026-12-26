"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";
import {
  AdminPageTitle,
  adminButton,
  adminSelect,
  adminTable,
  adminTd,
  adminTh,
} from "@/components/AdminPrimitives";

type Profile = {
  user_id: string;
  email: string;
  full_name: string;
  role: "participant" | "volunteer" | "admin";
  created_at: string;
};

export default function AdminUsers() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [message, setMessage] = useState("Loading users…");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const { data, error } = await tedxSchema()
      .from("profiles")
      .select("user_id,email,full_name,role,created_at")
      .order("created_at");
    if (error) setMessage(error.message);
    else {
      setProfiles((data ?? []) as Profile[]);
      setMessage("");
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stop = watchTedxTable("profiles", refresh);
    return () => {
      active = false;
      stop();
    };
  }, []);

  async function updateRole(profile: Profile, role: Profile["role"]) {
    if (!window.confirm(`Change ${profile.email} to ${role}?`)) return;
    setBusy(true);
    const { error } = await tedxSchema().rpc("set_profile_role", {
      target_user: profile.user_id,
      new_role: role,
    });
    setBusy(false);
    setMessage(error ? error.message : "User role updated.");
    if (!error) await refresh();
  }

  return (
    <AdminShell>
      <div className="space-y-5">
        <AdminPageTitle
          title="Users"
          action={
            <button className={adminButton} onClick={() => void refresh()}>
              Refresh
            </button>
          }
        />
        <p className="text-xs text-zinc-500">
          The first account is the initial admin. Role changes are checked in
          Postgres and recorded in the audit log.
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
          <table className={`${adminTable} min-w-[640px]`}>
            <thead>
              <tr>
                <th className={adminTh}>Name</th>
                <th className={adminTh}>Email</th>
                <th className={adminTh}>Created</th>
                <th className={adminTh}>Role</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((profile) => (
                <tr className="hover:bg-zinc-900/60" key={profile.user_id}>
                  <td className={adminTd}>{profile.full_name || "—"}</td>
                  <td className={adminTd}>{profile.email}</td>
                  <td className={adminTd}>
                    {new Date(profile.created_at).toLocaleDateString()}
                  </td>
                  <td className={adminTd}>
                    <select
                      className={adminSelect}
                      disabled={busy}
                      aria-label={`Role for ${profile.email}`}
                      value={profile.role}
                      onChange={(event) =>
                        void updateRole(
                          profile,
                          event.target.value as Profile["role"],
                        )
                      }
                    >
                      <option value="participant">Participant</option>
                      <option value="volunteer">Volunteer</option>
                      <option value="admin">Admin</option>
                    </select>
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
