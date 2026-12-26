"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { GoogleSignIn, PortalShell } from "@/components/PortalShell";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type Role = "participant" | "volunteer" | "admin";

export default function AdminShell({ children, adminOnly = true }: { children: React.ReactNode; adminOnly?: boolean }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const client = supabaseBrowser();
    async function load() {
      const { data: authData, error: authError } = await client.auth.getSession();
      if (authError) throw authError;
      const current = authData.session?.user ?? null;
      if (!alive) return;
      setUser(current);
      if (!current) return;
      const { data, error: profileError } = await tedxSchema().from("profiles").select("role").eq("user_id", current.id).maybeSingle();
      if (profileError) throw profileError;
      if (alive) setRole((data?.role ?? null) as Role | null);
    }
    void load().catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : "Account access could not be checked"); })
      .finally(() => { if (alive) setLoading(false); });
    const { data: listener } = client.auth.onAuthStateChange(() => { void load(); });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  const allowed = role === "admin" || (!adminOnly && role === "volunteer");
  return <PortalShell><section className="portal-content admin-content">
    <p className="portal-kicker">TEDxMEC · Workspace</p>
    <h1>Admin</h1>
    {user && <nav className="admin-nav" aria-label="Admin navigation">
      <Link href="/admin/">Dashboard</Link><Link href="/admin/scan/">Scan</Link><Link href="/admin/attendees/">Attendees</Link><Link href="/admin/sheet/">Registrations</Link><Link href="/admin/users/">Users</Link><Link href="/admin/audit/">Audit log</Link><Link href="/admin/settings/">Settings</Link>
      <button className="portal-inline" onClick={() => void supabaseBrowser().auth.signOut()}>Sign out</button>
    </nav>}
    {loading && <p role="status">Checking account access…</p>}
    {!loading && !user && <div className="portal-card"><p>Sign in with your TEDxMEC account to continue.</p><GoogleSignIn /></div>}
    {!loading && user && !allowed && <p className="portal-error" role="alert">Your account does not have access to this workspace.</p>}
    {error && <p className="portal-error" role="alert">{error}</p>}
    {!loading && allowed && children}
  </section></PortalShell>;
}
