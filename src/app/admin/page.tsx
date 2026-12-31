"use client";

import { useContext, useEffect, useState } from "react";
import {
  LuArmchair,
  LuChartNoAxesColumn,
  LuCircleCheck,
  LuReceipt,
  LuSalad,
  LuTicket,
  LuTriangleAlert,
} from "react-icons/lu";
import type { IconType } from "react-icons";
import { AdminRefresh } from "@/components/admin/AdminRefresh";
import AdminShell, { AdminContext } from "@/components/admin/AdminShell";
import {
  AdminNotice,
  adminCard,
  adminMono,
} from "@/components/admin/AdminPrimitives";
import { tedxSchema } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import { showTime } from "@/lib/showTime";

type Row = {
  status: string;
  payment_check: string;
  checked_in_at: string | null;
  food_pref: string;
  created_at: string;
};
type Bar = { label: string; value: number };
type Backup = { synced_at: string | null; error: string | null };

function lastSevenDays(dates: (string | null)[]): Bar[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - index));
    const key = day.toLocaleDateString();
    return {
      label: day.toLocaleDateString(undefined, { weekday: "short" }),
      value: dates.filter(
        (date) => date && new Date(date).toLocaleDateString() === key,
      ).length,
    };
  });
}

function Stat({
  icon: Icon,
  label,
  value,
  href,
  view,
  adminOnly = false,
}: {
  icon: IconType;
  label: string;
  value: string;
  href: string;
  view: string;
  adminOnly?: boolean;
}) {
  const { admin, openTarget } = useContext(AdminContext);
  const details = (
    <>
      <span className="grid h-16 w-16 shrink-0 place-items-center rounded-md border border-line bg-surface text-fg-light">
        <Icon aria-hidden="true" size={18} strokeWidth={1.5} />
      </span>
      <span className="min-w-0">
        <span className={`block ${adminMono}`}>{label}</span>
        <span className="mt-1 block truncate text-base">{value}</span>
      </span>
    </>
  );
  if (adminOnly && !admin)
    return <div className="flex items-center gap-4">{details}</div>;
  return (
    <button
      className="m-1 flex items-center gap-4 rounded-lg p-2 text-left transition-colors hover:bg-hover active:bg-pressed"
      onClick={() => openTarget({ href, view })}
      type="button"
    >
      {details}
    </button>
  );
}

function BackupStatus({ backup }: { backup: Backup | null }) {
  const { openTarget } = useContext(AdminContext);
  if (!backup) return null;
  let text = "Google backup not set up";
  if (backup.synced_at)
    text = `Google backup: ${showTime(backup.synced_at)}`;
  if (backup.error) text = "Google backup has a problem";
  return (
    <button
      className={`rounded px-2 py-1 text-xs transition-colors hover:bg-hover ${backup.error ? "text-maroon-text" : "text-fg-muted"}`}
      onClick={() =>
        openTarget({ href: "/admin/settings/", view: "Google backup" })
      }
      type="button"
    >
      {text}
    </button>
  );
}

function ChartCard({ title, bars }: { title: string; bars: Bar[] }) {
  const total = bars.reduce((sum, bar) => sum + bar.value, 0);
  const highest = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <section className={adminCard}>
      <div className="px-4 pt-4">
        <h3 className={adminMono}>{title}</h3>
        <p className="mt-1 text-lg text-fg-light">{total}</p>
      </div>
      <div className="m-4 mt-3 h-44 border-t border-line pt-3">
        {total === 0 ? (
          <div className="grid h-full place-content-center justify-items-center gap-2 text-xs text-fg-muted">
            <LuChartNoAxesColumn aria-hidden="true" size={18} />
            No data yet
          </div>
        ) : (
          <div className="flex h-full gap-2">
            {bars.map((bar) => (
              <div
                className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-[11px] text-fg-muted"
                key={bar.label}
              >
                <span className="text-fg-light">{bar.value}</span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-sm bg-maroon-line"
                    style={{
                      height: `${(bar.value / highest) * 100}%`,
                    }}
                  />
                </div>
                <span className="max-w-full truncate">{bar.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default function AdminHome() {
  const [rows, setRows] = useState<Row[] | null>(() =>
    recall("dashboard.rows", null),
  );
  const [seatsLeft, setSeatsLeft] = useState(() => recall("dashboard.seats", 0));
  const [eventName, setEventName] = useState(() =>
    recall("dashboard.event", "TEDxMEC"),
  );
  const [capacity, setCapacity] = useState<number | null>(() =>
    recall("dashboard.capacity", null),
  );
  const [backup, setBackup] = useState<Backup | null>(() =>
    recall("dashboard.backup", null),
  );
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!isRemembered("dashboard.rows"));

  async function refresh() {
    const db = tedxSchema();
    const [registrations, seats, config, google] = await Promise.all([
      db
        .from("registrations")
        .select("status,payment_check,checked_in_at,food_pref,created_at")
        .neq("status", "started"),
      db.rpc("seats_left"),
      db.rpc("public_sale_config"),
      db.from("google_sync").select("synced_at,error").maybeSingle(),
    ]);
    setLoading(false);
    const error = registrations.error ?? seats.error ?? config.error;
    if (error) return setMessage(error.message);
    setRows(remember("dashboard.rows", (registrations.data ?? []) as Row[]));
    setSeatsLeft(remember("dashboard.seats", Number(seats.data ?? 0)));
    setEventName(
      remember("dashboard.event", config.data?.[0]?.event_name ?? "TEDxMEC"),
    );
    setCapacity(
      remember("dashboard.capacity", config.data?.[0]?.capacity ?? null),
    );
    setBackup(remember("dashboard.backup", google.data));
    setMessage("");
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stop = watchTedxTable(["registrations", "google_sync"], load);
    return () => {
      active = false;
      stop();
    };
  }, []);

  const registered = rows?.filter((row) => row.status === "registered") ?? [];
  const checkedIn = rows?.filter((row) => row.checked_in_at) ?? [];
  const refundDue = rows?.filter((row) => row.status === "refund_due") ?? [];
  const mismatched =
    rows?.filter((row) => row.payment_check === "mismatch") ?? [];
  const veg = registered.filter((row) => row.food_pref === "veg").length;
  const nonVeg = registered.filter((row) => row.food_pref === "non-veg").length;
  const filled =
    capacity === null
      ? 0
      : Math.min(100, Math.max(0, ((capacity - seatsLeft) / capacity) * 100));

  return (
    <AdminShell adminOnly={false} loading={loading}>
      <AdminNotice>{message}</AdminNotice>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows && (
          <div className="mx-auto w-full max-w-[1578px] px-4 pb-16 sm:px-6">
            <div className="grid lg:grid-cols-2">
              <div className="py-10">
                <h1 className="font-title text-3xl font-medium">{eventName}</h1>
                <p className="mt-2 text-[15px] text-fg-light">
                  Registrations and check-ins, updated live
                </p>
                <div className="mt-8 grid gap-4 sm:grid-cols-2">
                  <Stat
                    icon={LuTicket}
                    href="/admin/attendees/"
                    label="Registered"
                    value={String(registered.length)}
                    view="Registered"
                  />
                  <Stat
                    icon={LuArmchair}
                    adminOnly
                    href="/admin/settings/"
                    label="Seats left"
                    value={String(seatsLeft)}
                    view="General"
                  />
                  <Stat
                    icon={LuCircleCheck}
                    href="/admin/attendees/"
                    label="Checked in"
                    value={String(checkedIn.length)}
                    view="Checked in"
                  />
                  <Stat
                    icon={LuSalad}
                    href="/admin/attendees/"
                    label="Food"
                    value={`${veg} veg · ${nonVeg} non-veg`}
                    view="Registered"
                  />
                  <Stat
                    icon={LuReceipt}
                    adminOnly
                    href="/admin/attendees/"
                    label="Refund due"
                    value={String(refundDue.length)}
                    view="Refund due"
                  />
                  <Stat
                    icon={LuTriangleAlert}
                    adminOnly
                    href="/admin/attendees/"
                    label="Payment mismatch"
                    value={String(mismatched.length)}
                    view="Payment mismatch"
                  />
                </div>
              </div>
              <div className="grid min-h-72 place-items-center border-line bg-[radial-gradient(rgb(242_242_242/0.09)_1px,transparent_1px)] bg-[size:24px_24px] lg:border-b lg:border-x">
                <section className="w-full max-w-[300px] rounded-lg border border-line bg-surface">
                  <div className="flex items-start gap-3 p-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-maroon-line bg-maroon text-white">
                      <LuArmchair aria-hidden="true" size={16} />
                    </span>
                    <div>
                      <h2 className="font-medium">Seats</h2>
                      <p className="text-fg-light">
                        {capacity === null
                          ? "Capacity not set"
                          : `${capacity - seatsLeft} of ${capacity} taken`}
                      </p>
                    </div>
                  </div>
                  <div className="px-3 pb-3">
                    <div className="h-1.5 overflow-hidden rounded-full bg-overlay">
                      <div
                        className="h-full rounded-full bg-maroon-line"
                        style={{ width: `${filled}%` }}
                      />
                    </div>
                  </div>
                  <p className="border-t border-line px-3 py-2 text-xs text-fg-light">
                    <span className="text-fg">{seatsLeft}</span> left ·{" "}
                    <span className="text-fg">{checkedIn.length}</span> checked
                    in
                  </p>
                </section>
              </div>
            </div>
            <div className="mb-4 mt-10 flex items-center justify-between gap-3">
              <h2 className="text-lg">
                {rows.length}{" "}
                <span className="text-fg-light">total registrations</span>
              </h2>
              <div className="flex items-center gap-2">
                <BackupStatus backup={backup} />
                <AdminRefresh onRefresh={refresh} />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <ChartCard
                bars={lastSevenDays(rows.map((row) => row.created_at))}
                title="New, last 7 days"
              />
              <ChartCard
                bars={lastSevenDays(rows.map((row) => row.checked_in_at))}
                title="Check-ins, last 7 days"
              />
              <ChartCard
                bars={["unchecked", "verified", "mismatch"].map((state) => ({
                  label: state,
                  value: registered.filter((row) => row.payment_check === state)
                    .length,
                }))}
                title="Payment review"
              />
              <ChartCard
                bars={[
                  { label: "veg", value: veg },
                  { label: "non-veg", value: nonVeg },
                  {
                    label: "not selected",
                    value: registered.length - veg - nonVeg,
                  },
                ]}
                title="Food preference"
              />
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
