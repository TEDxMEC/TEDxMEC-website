"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LuHouse,
  LuLogOut,
  LuScanLine,
  LuScrollText,
  LuSearch,
  LuSettings,
  LuTable2,
  LuUserCog,
  LuUsers,
} from "react-icons/lu";
import type { IconType } from "react-icons";
import type { User } from "@supabase/supabase-js";
import { GoogleSignIn } from "@/components/PortalShell";
import { AdminBadge, adminButton } from "@/components/AdminPrimitives";
import { openPhase, type SalePhase } from "@/lib/registration";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type Role = "participant" | "volunteer" | "admin";

export type AdminPanel = {
  title: string;
  items: {
    label: string;
    icon: IconType;
    active: boolean;
    count?: number;
    onSelect: () => void;
  }[];
};

const navigation: {
  href: string;
  label: string;
  icon: IconType;
  adminOnly: boolean;
  group: number;
}[] = [
  {
    href: "/admin/",
    label: "Dashboard",
    icon: LuHouse,
    adminOnly: false,
    group: 0,
  },
  {
    href: "/admin/sheet/",
    label: "Registrations",
    icon: LuTable2,
    adminOnly: true,
    group: 0,
  },
  {
    href: "/admin/scan/",
    label: "Scan",
    icon: LuScanLine,
    adminOnly: false,
    group: 1,
  },
  {
    href: "/admin/attendees/",
    label: "Attendees",
    icon: LuUsers,
    adminOnly: false,
    group: 1,
  },
  {
    href: "/admin/users/",
    label: "Users",
    icon: LuUserCog,
    adminOnly: true,
    group: 2,
  },
  {
    href: "/admin/settings/",
    label: "Settings",
    icon: LuSettings,
    adminOnly: true,
    group: 3,
  },
  {
    href: "/admin/audit/",
    label: "Audit log",
    icon: LuScrollText,
    adminOnly: true,
    group: 3,
  },
];

export default function AdminShell({
  children,
  adminOnly = true,
  panel,
}: {
  children: React.ReactNode;
  adminOnly?: boolean;
  panel?: AdminPanel;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [eventName, setEventName] = useState("TEDxMEC");
  const [salesOpen, setSalesOpen] = useState<boolean | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const client = supabaseBrowser();
    async function load() {
      const { data: authData, error: authError } =
        await client.auth.getSession();
      if (authError) throw authError;
      const current = authData.session?.user ?? null;
      if (!alive) return;
      setUser(current);
      if (!current) {
        setRole(null);
        return;
      }
      const { data, error: profileError } = await tedxSchema()
        .from("profiles")
        .select("role")
        .eq("user_id", current.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (alive) setRole((data?.role ?? null) as Role | null);
    }
    async function loadSaleState() {
      const [config, phases] = await Promise.all([
        tedxSchema().rpc("public_sale_config"),
        tedxSchema()
          .from("sale_phases")
          .select("id,name,opens_at,closes_at,max_limit,force_closed"),
      ]);
      if (!alive) return;
      const name = config.data?.[0]?.event_name;
      if (name) setEventName(name);
      if (!phases.error)
        setSalesOpen(Boolean(openPhase((phases.data ?? []) as SalePhase[])));
    }
    void load()
      .catch((cause: unknown) => {
        if (alive)
          setError(
            cause instanceof Error
              ? cause.message
              : "Account access could not be checked",
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    void loadSaleState().catch(() => undefined);
    const { data: listener } = client.auth.onAuthStateChange(() => {
      void load().catch(() => undefined);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === "Escape") {
        setSearchOpen(false);
        setAccountOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const allowed = role === "admin" || (!adminOnly && role === "volunteer");
  const visibleNavigation = navigation.filter((item) =>
    item.adminOnly
      ? role === "admin"
      : role === "admin" || role === "volunteer",
  );
  const isActive = (href: string) =>
    pathname.replace(/\/$/, "") === href.replace(/\/$/, "");
  const current = navigation.find((item) => isActive(item.href));
  const results = visibleNavigation.filter((item) =>
    item.label.toLowerCase().includes(search.trim().toLowerCase()),
  );

  function openPage(href: string) {
    setSearchOpen(false);
    setSearch("");
    router.push(href);
  }

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-studio font-studio text-[13px] leading-normal text-fg">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-3 md:pl-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            aria-label="TEDxMEC dashboard"
            className="font-title text-[15px] font-extrabold tracking-tight"
            href="/admin/"
          >
            <span className="text-tedx">TEDx</span>MEC
          </Link>
          <span aria-hidden="true" className="text-lg font-light text-white/15">
            /
          </span>
          <span className="hidden max-w-56 truncate font-medium sm:inline">
            {eventName}
          </span>
          {role && (
            <span className="hidden sm:inline-flex">
              <AdminBadge>{role}</AdminBadge>
            </span>
          )}
          <span
            aria-hidden="true"
            className="hidden text-lg font-light text-white/15 sm:inline"
          >
            /
          </span>
          <span className="truncate font-medium">{current?.label}</span>
          {salesOpen !== null && (
            <span className="inline-flex max-[359px]:hidden">
              <AdminBadge tone={salesOpen ? "success" : "warning"}>
                {salesOpen ? "Sales open" : "Sales closed"}
              </AdminBadge>
            </span>
          )}
        </div>
        {user && (
          <div className="flex shrink-0 items-center gap-2">
            <button
              aria-label="Search pages"
              className="flex h-[30px] items-center gap-2 rounded-full border border-line-strong px-2.5 text-xs text-fg-light outline-none transition-colors hover:border-white/25 hover:bg-hover active:bg-pressed hover:text-fg focus-visible:ring-2 focus-visible:ring-maroon-line"
              onClick={() => setSearchOpen(true)}
            >
              <LuSearch aria-hidden="true" size={14} />
              <span className="hidden md:inline">Search…</span>
              <kbd className="ml-3 hidden font-studio text-[11px] text-fg-muted md:inline">
                Ctrl K
              </kbd>
            </button>
            <div className="relative">
              <button
                aria-expanded={accountOpen}
                aria-label="Account"
                className="grid h-[30px] w-[30px] place-items-center rounded-full bg-fg text-xs font-semibold text-studio outline-none transition-colors hover:bg-fg-light active:bg-fg-muted focus-visible:ring-2 focus-visible:ring-maroon-line"
                onClick={() => setAccountOpen(!accountOpen)}
              >
                {user.email?.slice(0, 1).toUpperCase() ?? "T"}
              </button>
              {accountOpen && (
                <div className="absolute right-0 top-9 z-50 w-60 rounded-md border border-line-strong bg-raised p-1 shadow-2xl">
                  <p className="truncate border-b border-line px-2 py-2 text-xs text-fg-light">
                    {user.email}
                  </p>
                  <button
                    className="mt-1 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-hover active:bg-pressed"
                    onClick={() => void supabaseBrowser().auth.signOut()}
                  >
                    <LuLogOut aria-hidden="true" size={14} />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {user && allowed && (
          <div className="relative hidden w-12 shrink-0 md:block">
            <nav
              aria-label="Admin navigation"
              className="group/rail absolute inset-y-0 left-0 z-40 flex w-12 flex-col gap-1 overflow-hidden border-r border-line bg-studio px-2 py-2 transition-[width] duration-150 hover:w-52 has-[:focus-visible]:w-52"
            >
              {visibleNavigation.map((item, index) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                const startsGroup =
                  index > 0 &&
                  visibleNavigation[index - 1].group !== item.group;
                return (
                  <div
                    className={
                      startsGroup ? "mt-1 border-t border-line pt-2" : ""
                    }
                    key={item.href}
                  >
                    <Link
                      aria-current={active ? "page" : undefined}
                      className={`flex h-8 items-center gap-3 rounded-md px-[7px] outline-none transition-colors hover:bg-hover active:bg-pressed hover:text-fg focus-visible:ring-2 focus-visible:ring-maroon-line ${active ? "bg-raised text-fg" : "text-fg-muted"}`}
                      href={item.href}
                    >
                      <Icon aria-hidden="true" size={18} strokeWidth={1.5} />
                      <span className="whitespace-nowrap opacity-0 transition-opacity group-has-[:focus-visible]/rail:opacity-100 group-hover/rail:opacity-100">
                        {item.label}
                      </span>
                    </Link>
                  </div>
                );
              })}
            </nav>
          </div>
        )}

        {allowed && panel && (
          <aside className="flex shrink-0 flex-col border-b border-line md:w-64 md:border-b-0 md:border-r">
            <h1 className="hidden h-12 shrink-0 items-center border-b border-line px-6 text-sm font-medium md:flex">
              {panel.title}
            </h1>
            <ul className="flex gap-1 overflow-x-auto p-2 md:flex-col md:overflow-y-auto md:px-3 md:py-4">
              {panel.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.label}>
                    <button
                      aria-pressed={item.active}
                      className={`flex h-7 w-full items-center gap-3 whitespace-nowrap rounded-md px-3 text-left outline-none transition-colors hover:bg-hover active:bg-pressed hover:text-fg focus-visible:ring-2 focus-visible:ring-maroon-line ${item.active ? "bg-raised text-fg" : "text-fg-light"}`}
                      onClick={item.onSelect}
                    >
                      <Icon
                        aria-hidden="true"
                        className="text-fg-muted"
                        size={14}
                      />
                      {item.label}
                      {item.count !== undefined && (
                        <span className="ml-auto pl-2 text-xs text-fg-muted">
                          {item.count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          {loading && (
            <p className="p-6 text-fg-muted" role="status">
              Checking account access…
            </p>
          )}
          {error && (
            <p
              className="m-6 rounded-md border border-maroon-line/60 bg-maroon/20 px-4 py-3 text-maroon-text"
              role="alert"
            >
              {error}
            </p>
          )}
          {!loading && !user && (
            <div className="m-auto w-full max-w-sm p-6">
              <h1 className="font-title text-2xl font-medium">Welcome back</h1>
              <p className="mt-1 text-fg-light">
                Sign in with your TEDxMEC Google account.
              </p>
              <GoogleSignIn
                className={`${adminButton} mt-8 h-[42px] w-full text-sm`}
              />
            </div>
          )}
          {!loading && user && !allowed && !error && (
            <p className="m-auto p-6 text-fg-light" role="alert">
              Your account does not have access to this page.
            </p>
          )}
          {!loading && allowed && children}
        </section>
      </div>

      {user && visibleNavigation.length > 0 && (
        <nav
          aria-label="Admin navigation"
          className="flex shrink-0 gap-1 overflow-x-auto border-t border-line bg-studio px-2 py-1.5 md:hidden"
        >
          {visibleNavigation.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`flex min-w-16 flex-1 flex-col items-center gap-1 rounded-md px-2 py-1.5 text-[10px] transition-colors hover:bg-hover active:bg-pressed hover:text-fg ${active ? "bg-raised text-fg" : "text-fg-muted"}`}
                href={item.href}
                key={item.href}
              >
                <Icon aria-hidden="true" size={18} strokeWidth={1.5} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}

      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[15vh]">
          <button
            aria-label="Close search"
            className="absolute inset-0 bg-black/60"
            onClick={() => setSearchOpen(false)}
            tabIndex={-1}
          />
          <form
            aria-label="Search pages"
            className="relative w-full max-w-lg overflow-hidden rounded-lg border border-line-strong bg-surface shadow-2xl"
            onSubmit={(event) => {
              event.preventDefault();
              if (results[0]) openPage(results[0].href);
            }}
            role="dialog"
          >
            <label className="flex h-12 items-center gap-3 border-b border-line px-4 text-fg-muted">
              <LuSearch aria-hidden="true" size={16} />
              <span className="sr-only">Search pages</span>
              <input
                autoFocus
                className="w-full text-sm text-fg outline-none placeholder:text-fg-muted"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Go to a page…"
                value={search}
              />
            </label>
            <ul className="max-h-80 overflow-y-auto p-2">
              {results.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <button
                      className="flex h-9 w-full items-center gap-3 rounded-md px-3 text-left text-fg-light outline-none hover:bg-hover active:bg-pressed hover:text-fg focus-visible:bg-raised"
                      onClick={() => openPage(item.href)}
                      type="button"
                    >
                      <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
                      {item.label}
                    </button>
                  </li>
                );
              })}
              {results.length === 0 && (
                <li className="px-3 py-6 text-center text-fg-muted">
                  No pages found
                </li>
              )}
            </ul>
          </form>
        </div>
      )}
    </main>
  );
}
