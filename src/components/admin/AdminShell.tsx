"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  LuAward,
  LuHouse,
  LuLogOut,
  LuPanelLeftDashed,
  LuScanLine,
  LuScrollText,
  LuSearch,
  LuSettings,
  LuTicket,
  LuUserCog,
  LuUsers,
} from "react-icons/lu";
import type { IconType } from "react-icons";
import type { User } from "@supabase/supabase-js";
import { Checkbox } from "@/components/Checkbox";
import { toast } from "@/lib/toast";
import { GoogleSignIn } from "@/components/PortalShell";
import { Avatar } from "@/components/account/Avatar";
import { CertificatesDialog } from "@/components/account/CertificatesDialog";
import { TicketsDialog } from "@/components/account/TicketsDialog";
import { AdminBadge, adminButton } from "@/components/admin/AdminPrimitives";
import { loadPasses, type Pass } from "@/lib/passes";
import { openPhase, type SalePhase } from "@/lib/registration";
import { AdminSearch } from "@/components/admin/AdminSearch";
import Loader from "@/components/Loader";
import type { SearchTarget } from "@/lib/adminSearch";
import { clearGridFilters } from "@/lib/gridFilters";
import { forgetAll } from "@/lib/remember";
import { useDismiss } from "@/lib/useDismiss";
import { watchTedxTable } from "@/lib/realtime";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type Role = "participant" | "volunteer" | "admin";

const accountItem =
  "mt-1 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-hover active:bg-pressed disabled:opacity-40";

type PanelItem = {
  label: string;
  icon?: IconType;
  active: boolean;
  count?: number;
  onSelect: () => void;
};

export type AdminPanel = {
  title: string;
  items: PanelItem[];
  filter?: { title: string; items: PanelItem[] };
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
    href: "/admin/attendees/",
    label: "Attendees",
    icon: LuUsers,
    adminOnly: false,
    group: 1,
  },
  {
    href: "/admin/scan/",
    label: "Scan",
    icon: LuScanLine,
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

const remembered: {
  user: User | null;
  role: Role | null;
  eventName: string;
  salesOpen: boolean | null;
} = { user: null, role: null, eventName: "TEDxMEC", salesOpen: null };

const sidebarKey = "tedx-sidebar";
const sidebarModes = [
  { mode: "expanded", label: "Expanded" },
  { mode: "collapsed", label: "Collapsed" },
  { mode: "hover", label: "Expand on hover" },
];

function savedSidebar() {
  const saved = localStorage.getItem(sidebarKey);
  return sidebarModes.find(({ mode }) => mode === saved)?.mode ?? "hover";
}

function watchSidebar(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
}

function saveSidebar(mode: string) {
  localStorage.setItem(sidebarKey, mode);
  window.dispatchEvent(new Event("storage"));
}

let pendingTarget: SearchTarget | null = null;

export const AdminContext = createContext<{
  admin: boolean;
  openTarget: (target: SearchTarget) => void;
}>({ admin: false, openTarget: () => {} });

export default function AdminShell({
  children,
  adminOnly = true,
  loading: pageLoading = false,
  onFind,
  panel,
}: {
  children: React.ReactNode;
  adminOnly?: boolean;
  loading?: boolean;
  onFind?: (text: string) => void;
  panel?: AdminPanel;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(remembered.user);
  const [role, setRole] = useState<Role | null>(remembered.role);
  const [loading, setLoading] = useState(!remembered.role);
  const [error, setError] = useState("");
  const [eventName, setEventName] = useState(remembered.eventName);
  const [salesOpen, setSalesOpen] = useState<boolean | null>(
    remembered.salesOpen,
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState<
    "menu" | "tickets" | "certificates" | null
  >(null);
  const [loaded, setLoaded] = useState<{
    owner: string;
    passes: Pass[] | null;
  } | null>(null);
  const mine = loaded?.owner === user?.id ? loaded : null;
  const tickets = mine?.passes?.filter((pass) => pass.ticket_code) ?? [];
  const certificates =
    mine?.passes?.filter((pass) => pass.certificate_ready) ?? [];
  const sidebar = useSyncExternalStore(
    watchSidebar,
    savedSidebar,
    () => "hover",
  );
  const [sidebarMenu, setSidebarMenu] = useState(false);
  const sidebarButton = useRef<HTMLButtonElement>(null);
  const sidebarPopup = useRef<HTMLDivElement>(null);
  const sidebarOpen =
    sidebar === "expanded" || (sidebar === "hover" && sidebarMenu);
  useDismiss({
    open: sidebarMenu,
    onClose: () => setSidebarMenu(false),
    popup: sidebarPopup,
    trigger: sidebarButton,
  });
  const accountButton = useRef<HTMLButtonElement>(null);
  const accountMenu = useRef<HTMLDivElement>(null);
  useDismiss({
    open: accountOpen === "menu",
    onClose: () => setAccountOpen(null),
    popup: accountMenu,
    trigger: accountButton,
  });

  useEffect(() => {
    let alive = true;
    const client = supabaseBrowser();
    async function load() {
      const { data: authData, error: authError } =
        await client.auth.getSession();
      if (authError) throw authError;
      const current = authData.session?.user ?? null;
      if (current?.id !== remembered.user?.id) {
        if (remembered.user) forgetAll();
        remembered.role = null;
        if (alive) {
          setRole(null);
          setLoading(Boolean(current));
        }
      }
      remembered.user = current;
      if (alive) setUser(current);
      if (!current) return;
      const { data, error: profileError } = await tedxSchema()
        .from("profiles")
        .select("role")
        .eq("user_id", current.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (remembered.user?.id !== current.id) return;
      const nextRole = (data?.role ?? null) as Role | null;
      if (remembered.role && remembered.role !== nextRole) forgetAll();
      remembered.role = nextRole;
      if (alive) {
        setRole(remembered.role);
        setError("");
      }
    }
    async function loadSaleState() {
      const [config, phases] = await Promise.all([
        tedxSchema().rpc("public_sale_config"),
        tedxSchema()
          .from("sale_phases")
          .select("id,name,opens_at,closes_at,max_limit,force_closed"),
      ]);
      remembered.eventName =
        config.data?.[0]?.event_name || remembered.eventName;
      if (!phases.error)
        remembered.salesOpen = Boolean(
          openPhase((phases.data ?? []) as SalePhase[]),
        );
      if (!alive) return;
      setEventName(remembered.eventName);
      setSalesOpen(remembered.salesOpen);
    }
    function check() {
      return load()
        .catch((cause: unknown) => {
          if (alive && !remembered.role)
            setError(
              cause instanceof Error
                ? cause.message
                : "Account access could not be checked",
            );
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }
    void check();
    const refreshSaleState = () => loadSaleState().catch(() => undefined);
    void refreshSaleState();
    const stopWatching = watchTedxTable("sale_signal", refreshSaleState);
    const { data: listener } = client.auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;
      window.setTimeout(() => void check(), 0);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
      stopWatching();
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setAccountOpen(null);
        setSearchOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const allowed = role === "admin" || (!adminOnly && role === "volunteer");

  useEffect(() => {
    const target = pendingTarget;
    if (!target || !allowed) return;
    if (pathname.replace(/\/$/, "") !== target.href.replace(/\/$/, "")) return;
    const item = target.view
      ? panel?.items.find(({ label }) => label === target.view)
      : panel?.items[0];
    if (!item && pageLoading) return;
    pendingTarget = null;
    clearGridFilters();
    if (target.view || target.find) item?.onSelect();
    if (target.view || target.find) onFind?.(target.find ?? "");
  });

  function toggleAccount(owner: string) {
    if (accountOpen === "menu") return setAccountOpen(null);
    setAccountOpen("menu");
    void refreshPasses(owner);
  }

  function refreshPasses(owner: string) {
    return loadPasses()
      .then((passes) => setLoaded({ owner, passes }))
      .catch(() =>
        setLoaded((current) =>
          current?.owner === owner ? current : { owner, passes: null },
        ),
      );
  }

  async function signOut() {
    const { error: failed } = await supabaseBrowser().auth.signOut();
    toast.result(failed, "Signed out", "Sign out failed");
  }

  function panelList(items: PanelItem[], label: string) {
    return (
      <ul
        aria-label={label}
        className="flex gap-1 overflow-x-auto p-2 md:flex-col md:px-3 md:py-4"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const look = `flex h-7 w-full cursor-pointer items-center gap-3 whitespace-nowrap rounded-md px-3 text-left transition-colors hover:bg-hover active:bg-pressed hover:text-fg ${item.active ? "bg-raised text-fg" : "text-fg-light"}`;
          const count = item.count !== undefined && !showLoader && (
            <span className="ml-auto pl-2 text-xs text-fg-muted">
              {item.count}
            </span>
          );
          return (
            <li key={item.label}>
              {Icon ? (
                <button
                  aria-pressed={item.active}
                  className={look}
                  onClick={item.onSelect}
                >
                  <Icon
                    aria-hidden="true"
                    className="text-fg-muted"
                    size={14}
                  />
                  {item.label}
                  {count}
                </button>
              ) : (
                <label className={look}>
                  <Checkbox checked={item.active} onChange={item.onSelect} />
                  {item.label}
                  {count}
                </label>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  const showLoader = loading || (allowed && pageLoading);
  const visibleNavigation = navigation.filter((item) =>
    item.adminOnly
      ? role === "admin"
      : role === "admin" || role === "volunteer",
  );
  const isActive = (href: string) =>
    pathname.replace(/\/$/, "") === href.replace(/\/$/, "");
  const current = navigation.find((item) => isActive(item.href));

  function openTarget(target: SearchTarget) {
    pendingTarget = target;
    setSearchOpen(false);
    if (!isActive(target.href)) router.push(target.href);
  }

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-studio font-studio text-[13px] leading-normal text-fg">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-3 md:pl-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            aria-label="TEDxMEC home"
            className="rounded font-title text-[15px] font-extrabold tracking-tight transition-opacity hover:opacity-80 active:opacity-60"
            href="/"
          >
            <span className="text-tedx">TEDx</span>MEC
          </Link>
          <span aria-hidden="true" className="text-lg font-light text-white/15">
            /
          </span>
          <Link
            aria-label={`${eventName} dashboard`}
            className="-mx-1.5 hidden items-center gap-2.5 rounded-md px-1.5 py-1 font-medium transition-colors hover:bg-hover active:bg-pressed sm:flex"
            href="/admin/"
          >
            <span className="max-w-56 truncate">{eventName}</span>
            {role && <AdminBadge>{role}</AdminBadge>}
          </Link>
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
              aria-label="Search"
              className="flex h-[30px] items-center gap-2 rounded-full border border-line-strong px-2.5 text-xs text-fg-light transition-colors hover:border-white/25 hover:bg-hover active:bg-pressed hover:text-fg"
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
                aria-expanded={accountOpen === "menu"}
                aria-label="Account"
                className="grid size-[30px] place-items-center overflow-hidden rounded-full bg-maroon text-xs font-semibold text-white ring-tedx transition hover:bg-maroon-hover hover:ring-2 active:bg-maroon-pressed active:ring-maroon"
                onClick={() => toggleAccount(user.id)}
                ref={accountButton}
              >
                <Avatar size={30} user={user} />
              </button>
              {accountOpen === "menu" && (
                <div
                  className="absolute right-0 top-9 z-50 w-60 rounded-md border border-line-strong bg-raised p-1 shadow-2xl"
                  ref={accountMenu}
                >
                  <p className="truncate border-b border-line px-2 py-2 text-xs text-fg-light">
                    {user.email}
                  </p>
                  {tickets.length > 0 && (
                    <button
                      className={accountItem}
                      onClick={() => setAccountOpen("tickets")}
                    >
                      <LuTicket aria-hidden="true" size={14} />
                      {tickets.length > 1 ? "My tickets" : "My ticket"}
                    </button>
                  )}
                  {certificates.length > 0 && (
                    <button
                      className={accountItem}
                      onClick={() => setAccountOpen("certificates")}
                    >
                      <LuAward aria-hidden="true" size={14} />
                      {certificates.length > 1
                        ? "My certificates"
                        : "My certificate"}
                    </button>
                  )}
                  {mine && !mine.passes && (
                    <p
                      className="px-2 py-1.5 text-xs text-maroon-text"
                      role="alert"
                    >
                      Your tickets could not be loaded.
                    </p>
                  )}
                  <button
                    className={accountItem}
                    onClick={() => void signOut()}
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
          <div
            className={`relative hidden shrink-0 transition-[width] duration-150 md:block ${sidebar === "expanded" ? "w-52" : "w-12"}`}
          >
            <nav
              aria-label="Admin navigation"
              className={`group/rail absolute inset-y-0 left-0 z-40 flex flex-col gap-1 overflow-hidden border-r border-line bg-studio px-2 py-2 transition-[width] duration-150 ${sidebarOpen ? "w-52" : "w-12"} ${sidebar === "hover" ? "hover:w-52 has-[:focus-visible]:w-52" : ""}`}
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
                      className={`flex h-8 items-center gap-3 rounded-md px-[7px] transition-colors hover:bg-hover active:bg-pressed hover:text-fg ${active ? "bg-raised text-fg" : "text-fg-muted"}`}
                      href={item.href}
                      title={sidebar === "collapsed" ? item.label : undefined}
                    >
                      <Icon
                        aria-hidden="true"
                        className="shrink-0"
                        size={18}
                        strokeWidth={1.5}
                      />
                      <span
                        className={`whitespace-nowrap transition-opacity ${sidebarOpen ? "" : "opacity-0"} ${sidebar === "hover" ? "group-has-[:focus-visible]/rail:opacity-100 group-hover/rail:opacity-100" : ""}`}
                      >
                        {item.label}
                      </span>
                    </Link>
                  </div>
                );
              })}
              <button
                aria-expanded={sidebarMenu}
                aria-label="Sidebar control"
                className={`mt-auto grid size-8 shrink-0 place-items-center rounded-md transition-colors hover:bg-hover active:bg-pressed hover:text-fg ${sidebarMenu ? "bg-raised text-fg" : "text-fg-muted"}`}
                onClick={() => setSidebarMenu(!sidebarMenu)}
                ref={sidebarButton}
                title="Sidebar control"
                type="button"
              >
                <LuPanelLeftDashed
                  aria-hidden="true"
                  size={18}
                  strokeWidth={1.5}
                />
              </button>
            </nav>
            {sidebarMenu && (
              <div
                className="absolute bottom-12 left-2 z-50 w-48 rounded-md border border-line-strong bg-raised p-1 shadow-2xl"
                ref={sidebarPopup}
              >
                <p className="border-b border-line px-2 py-2 text-xs text-fg-light">
                  Sidebar control
                </p>
                {sidebarModes.map(({ mode, label }) => (
                  <button
                    aria-pressed={sidebar === mode}
                    className={accountItem}
                    key={mode}
                    onClick={() => {
                      saveSidebar(mode);
                      setSidebarMenu(false);
                    }}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className={`mx-1 size-1.5 rounded-full ${sidebar === mode ? "bg-fg" : ""}`}
                    />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {allowed && panel && (
          <aside className="flex shrink-0 flex-col border-b border-line md:w-64 md:overflow-y-auto md:border-b-0 md:border-r">
            <h1 className="hidden h-12 shrink-0 items-center border-b border-line px-6 text-sm font-medium md:flex">
              {panel.title}
            </h1>
            {panelList(panel.items, panel.title)}
            {panel.filter && (
              <>
                <h2 className="px-5 text-xs text-fg-muted md:border-t md:border-line md:px-6 md:pt-4">
                  {panel.filter.title}
                </h2>
                {panelList(panel.filter.items, panel.filter.title)}
              </>
            )}
          </aside>
        )}

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          {showLoader && (
            <Loader label={`Loading ${current?.label ?? "Admin"}`} />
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
          {!showLoader && allowed && (
            <AdminContext value={{ admin: role === "admin", openTarget }}>
              {children}
            </AdminContext>
          )}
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

      {user && accountOpen === "tickets" && (
        <TicketsDialog
          onClose={() => setAccountOpen(null)}
          passes={tickets}
        />
      )}
      {accountOpen === "certificates" && (
        <CertificatesDialog
          onClose={() => setAccountOpen(null)}
          passes={certificates}
        />
      )}

      {searchOpen && (
        <AdminSearch
          admin={role === "admin"}
          onClose={() => setSearchOpen(false)}
          onOpen={openTarget}
          pages={visibleNavigation}
        />
      )}
    </main>
  );
}
