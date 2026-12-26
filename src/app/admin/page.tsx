"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import {
  AdminCard,
  AdminPageTitle,
  adminSecondaryButton,
} from "@/components/AdminPrimitives";
import { tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";

type Counts = {
  registered: number;
  checked_in: number;
  refund_due: number;
  seats_left: number;
  veg: number;
  non_veg: number;
};
type DayCount = { label: string; value: number };

export default function AdminHome() {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [trend, setTrend] = useState<DayCount[]>([]);
  const [message, setMessage] = useState("Loading dashboard…");

  useEffect(() => {
    let active = true;
    async function load() {
      const db = tedxSchema();
      const [rows, seats] = await Promise.all([
        db
          .from("registrations")
          .select("status,checked_in_at,food_pref,created_at"),
        db.rpc("seats_left"),
      ]);
      if (!active) return;
      if (rows.error) setMessage(rows.error.message);
      else if (seats.error) setMessage(seats.error.message);
      else {
        const data = rows.data ?? [];
        setCounts({
          registered: data.filter((row) => row.status === "registered").length,
          checked_in: data.filter((row) => row.checked_in_at !== null).length,
          refund_due: data.filter((row) => row.status === "refund_due").length,
          seats_left: Number(seats.data ?? 0),
          veg: data.filter(
            (row) => row.status === "registered" && row.food_pref === "veg",
          ).length,
          non_veg: data.filter(
            (row) => row.status === "registered" && row.food_pref === "non-veg",
          ).length,
        });
        const dates = Array.from({ length: 7 }, (_, index) => {
          const date = new Date();
          date.setDate(date.getDate() - (6 - index));
          return date;
        });
        setTrend(
          dates.map((date) => {
            const key = date.toLocaleDateString();
            return {
              label: date.toLocaleDateString(undefined, { weekday: "short" }),
              value: data.filter(
                (row) => new Date(row.created_at).toLocaleDateString() === key,
              ).length,
            };
          }),
        );
        setMessage("");
      }
    }
    void load();
    const stop = watchTedxTable("registrations", load);
    return () => {
      active = false;
      stop();
    };
  }, []);

  const maxTrend = Math.max(1, ...trend.map((day) => day.value));
  return (
    <AdminShell adminOnly={false}>
      <div className="space-y-5">
        <AdminPageTitle
          title="Dashboard"
          action={
            <button
              className={adminSecondaryButton}
              onClick={() => window.location.reload()}
            >
              Refresh
            </button>
          }
        />
        {message && (
          <p
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-400"
            role="status"
          >
            {message}
          </p>
        )}
        {counts && (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            {Object.entries(counts).map(([key, value]) => (
              <AdminCard className="grid min-h-24 content-between" key={key}>
                <span className="text-xs capitalize text-zinc-500">
                  {key.replaceAll("_", " ")}
                </span>
                <strong className="text-2xl font-semibold tracking-tight text-zinc-100">
                  {value}
                </strong>
              </AdminCard>
            ))}
          </div>
        )}
        <AdminCard>
          <h2 className="text-sm font-semibold text-zinc-200">
            Registrations · last seven days
          </h2>
          <div className="mt-5 flex h-44 items-end justify-around gap-3 border-b border-zinc-800 pb-2">
            {trend.map((day) => (
              <div
                className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-2"
                key={day.label}
              >
                <span className="text-[11px] text-zinc-500">{day.value}</span>
                <div className="flex h-28 w-full max-w-12 items-end rounded-t bg-zinc-900">
                  <i
                    className="w-full rounded-t bg-[#eb0028]"
                    style={{
                      height: `${Math.max(3, (day.value / maxTrend) * 100)}%`,
                    }}
                  />
                </div>
                <span className="text-[11px] text-zinc-500">{day.label}</span>
              </div>
            ))}
          </div>
        </AdminCard>
      </div>
    </AdminShell>
  );
}
