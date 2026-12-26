"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";

type Profile = { user_id: string; email: string; full_name: string; role: "participant" | "volunteer" | "admin"; created_at: string };

export default function AdminUsers() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [message, setMessage] = useState("Loading users…");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const { data, error } = await tedxSchema().from("profiles").select("user_id,email,full_name,role,created_at").order("created_at");
    if (error) setMessage(error.message);
    else { setProfiles((data ?? []) as Profile[]); setMessage(""); }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stop = watchTedxTable("profiles", refresh);
    return () => { active = false; stop(); };
  }, []);

  async function updateRole(profile: Profile, role: Profile["role"]) {
    if (!window.confirm(`Change ${profile.email} to ${role}?`)) return;
    setBusy(true);
    const { error } = await tedxSchema().rpc("set_profile_role", { target_user: profile.user_id, new_role: role });
    setBusy(false);
    setMessage(error ? error.message : "User role updated.");
    if (!error) await refresh();
  }

  return <AdminShell><div className="admin-inner">
    <div className="admin-toolbar"><h2>Users</h2><button className="portal-button" onClick={() => void refresh()}>Refresh</button></div>
    <p className="portal-note">The first account is the initial admin. Role changes are checked in Postgres and recorded in the audit log.</p>
    {message && <p className="portal-message" role="status">{message}</p>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Created</th><th>Role</th></tr></thead><tbody>{profiles.map((profile) => <tr key={profile.user_id}><td>{profile.full_name || "—"}</td><td>{profile.email}</td><td>{new Date(profile.created_at).toLocaleDateString()}</td><td><select disabled={busy} aria-label={`Role for ${profile.email}`} value={profile.role} onChange={(event) => void updateRole(profile, event.target.value as Profile["role"])}><option value="participant">Participant</option><option value="volunteer">Volunteer</option><option value="admin">Admin</option></select></td></tr>)}</tbody></table></div>
  </div></AdminShell>;
}
