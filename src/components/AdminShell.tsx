"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { GoogleSignIn } from "@/components/PortalShell";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type Role = "participant" | "volunteer" | "admin";
const navigation = [
  { href: "/admin/", label: "Dashboard", icon: "▦", adminOnly: false },
  { href: "/admin/scan/", label: "Scan", icon: "⌗", adminOnly: false },
  { href: "/admin/attendees/", label: "Attendees", icon: "♙", adminOnly: false },
  { href: "/admin/sheet/", label: "Registrations", icon: "▤", adminOnly: true },
  { href: "/admin/users/", label: "Users", icon: "♧", adminOnly: true },
  { href: "/admin/audit/", label: "Audit log", icon: "◷", adminOnly: true },
  { href: "/admin/settings/", label: "Settings", icon: "⚙", adminOnly: true },
];

export default function AdminShell({ children, adminOnly = true }: { children: React.ReactNode; adminOnly?: boolean }) {
  const pathname = usePathname();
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
      if (!current) {
        setRole(null);
        return;
      }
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
  const visibleNavigation = navigation.filter((item) => !item.adminOnly || role === "admin");
  const navClass = "group flex min-h-10 items-center gap-3 rounded-md px-3 text-sm text-zinc-400 transition hover:bg-zinc-800 hover:text-white";

  return <main className="min-h-screen bg-[#101010] text-zinc-100 selection:bg-rose-900 selection:text-white">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-zinc-800 bg-[#0b0b0b] lg:flex">
      <Link href="/admin/" className="flex h-16 items-center gap-2 border-b border-zinc-800 px-5 text-lg font-semibold tracking-tight text-white">
        <span className="text-[#eb0028]">TEDx</span><span>MEC</span><span className="ml-auto rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-zinc-500">ADMIN</span>
      </Link>
      <div className="px-3 pt-5 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-600">Workspace</div>
      <nav className="mt-2 grid gap-1 px-2" aria-label="Admin navigation">
        {visibleNavigation.map((item) => <Link key={item.href} href={item.href} aria-current={pathname === item.href.slice(0, -1) ? "page" : undefined} className={`${navClass} ${pathname === item.href.slice(0, -1) ? "bg-zinc-800 text-white" : ""}`}><span className="w-5 text-center text-base text-zinc-500 group-hover:text-rose-400">{item.icon}</span>{item.label}</Link>)}
      </nav>
      <div className="mt-auto border-t border-zinc-800 p-3">
        <div className="truncate px-2 pb-2 text-xs text-zinc-500">{user?.email ?? "TEDxMEC workspace"}</div>
        {user && <button className="w-full rounded-md px-3 py-2 text-left text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white" onClick={() => void supabaseBrowser().auth.signOut()}>Sign out</button>}
      </div>
    </aside>

    <div className="min-h-screen lg:pl-60">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-zinc-800 bg-[#101010]/95 px-4 backdrop-blur sm:px-6">
        <div className="flex items-center gap-2 text-xs text-zinc-500"><span className="font-medium text-zinc-200">TEDxMEC</span><span>/</span><span>Workspace</span></div>
        <div className="flex items-center gap-3"><span className="hidden rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] uppercase tracking-wide text-zinc-500 sm:inline">{role ?? "account"}</span><span className="grid h-8 w-8 place-items-center rounded-full border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-300">{user?.email?.slice(0, 1).toUpperCase() ?? "T"}</span></div>
      </header>
      <div className="mx-auto max-w-[1480px] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">
        {loading && <p className="rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-400" role="status">Checking account access…</p>}
        {!loading && !user && <section className="mx-auto mt-16 max-w-md rounded-lg border border-zinc-800 bg-[#151515] p-7 shadow-xl">
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-rose-400">TEDxMEC workspace</p><h1 className="mt-2 text-2xl font-semibold tracking-tight">Sign in to continue</h1><p className="mt-2 text-sm text-zinc-400">Use your TEDxMEC Google account to open the dashboard.</p>
          <GoogleSignIn className="mt-6 inline-flex min-h-10 items-center justify-center rounded-md bg-[#eb0028] px-4 text-sm font-semibold text-white transition hover:bg-[#c90023] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400" />
        </section>}
        {!loading && user && !allowed && <p className="rounded-md border border-rose-900/60 bg-rose-950/30 px-4 py-3 text-sm text-rose-200" role="alert">Your account does not have access to this workspace.</p>}
        {error && <p className="mt-4 rounded-md border border-rose-900/60 bg-rose-950/30 px-4 py-3 text-sm text-rose-200" role="alert">{error}</p>}
        {!loading && allowed && children}
      </div>
      {user && <nav className="fixed inset-x-0 bottom-0 z-30 flex gap-1 overflow-x-auto border-t border-zinc-800 bg-[#0b0b0b]/95 px-2 py-2 backdrop-blur lg:hidden" aria-label="Admin navigation">
        {visibleNavigation.map((item) => <Link key={item.href} href={item.href} aria-current={pathname === item.href.slice(0, -1) ? "page" : undefined} className={`flex min-w-16 flex-1 flex-col items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[10px] ${pathname === item.href.slice(0, -1) ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-zinc-800 hover:text-white"}`}><span className="text-base">{item.icon}</span>{item.label}</Link>)}
      </nav>}
    </div>
  </main>;
}
