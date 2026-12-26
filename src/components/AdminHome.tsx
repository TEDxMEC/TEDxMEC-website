"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";

type Counts = { registered: number; checked_in: number; refund_due: number; seats_left: number; veg: number; non_veg: number };
export default function AdminHome() {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [message, setMessage] = useState("Loading dashboard…");
  useEffect(() => {
    let active = true;
    async function load() {
      const db = tedxSchema();
      const [rows, seats] = await Promise.all([
        db.from("registrations").select("status,checked_in_at,food_pref"),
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
          veg: data.filter((row) => row.status === "registered" && row.food_pref === "veg").length,
          non_veg: data.filter((row) => row.status === "registered" && row.food_pref === "non-veg").length,
        });
        setMessage("");
      }
    }
    void load();
    return () => { active = false; };
  }, []);
  return <AdminShell><div className="admin-inner">
    <div className="admin-toolbar"><h2>Dashboard overview</h2><button className="portal-button" onClick={() => window.location.reload()}>Refresh</button></div>
    {message && <p role="status">{message}</p>}
    {counts && <div className="admin-metrics">{Object.entries(counts).map(([key, value]) => <article className="admin-metric" key={key}><span>{key.replaceAll("_", " ")}</span><strong>{value}</strong></article>)}</div>}
    <p className="portal-note">Live attendee counts are loaded from the protected TEDxMEC schema.</p>
  </div></AdminShell>;
}
