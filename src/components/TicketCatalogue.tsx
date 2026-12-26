"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { openPhase, type SalePhase, type TicketType } from "@/lib/registration";
import { tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";
import { GoogleSignIn, PortalShell } from "@/components/PortalShell";

type SaleConfig = { event_name: string; capacity: number; hold_minutes: number; upi_id: string | null; payee_name: string | null; payment_qr_path: string | null };

export default function TicketCatalogue() {
  const [tickets, setTickets] = useState<TicketType[]>([]);
  const [phases, setPhases] = useState<SalePhase[]>([]);
  const [config, setConfig] = useState<SaleConfig | null>(null);
  const [seats, setSeats] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const db = tedxSchema();
        const [ticketResult, phaseResult, seatResult, configResult] = await Promise.all([
          db.from("ticket_types").select("id,label,fields,needs_id_card,prices,active,sort_order").eq("active", true).order("sort_order"),
          db.from("sale_phases").select("id,name,opens_at,closes_at,max_limit,force_closed").eq("force_closed", false),
          db.rpc("seats_left"),
          db.rpc("public_sale_config"),
        ]);
        if (ticketResult.error) throw ticketResult.error;
        if (phaseResult.error) throw phaseResult.error;
        if (seatResult.error) throw seatResult.error;
        if (configResult.error) throw configResult.error;
        if (!alive) return;
        setTickets((ticketResult.data ?? []) as TicketType[]);
        setPhases((phaseResult.data ?? []) as SalePhase[]);
        setSeats(seatResult.data as number);
        setConfig((configResult.data?.[0] ?? null) as SaleConfig | null);
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : "Tickets could not be loaded");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 15000);
    const stops = ["ticket_types", "sale_phases"].map((table) => watchTedxTable(table, load));
    const visibility = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("online", visibility);
    document.addEventListener("visibilitychange", visibility);
    return () => { alive = false; window.clearInterval(interval); window.removeEventListener("online", visibility); document.removeEventListener("visibilitychange", visibility); stops.forEach((stop) => stop()); };
  }, []);

  const phase = openPhase(phases);

  return (
    <PortalShell>
      <section className="portal-content">
        <p className="portal-kicker">TEDxMEC · Registration</p>
        <h1>Tickets</h1>
        <p className="portal-lede">Choose a ticket type and review its current sale price.</p>
        <div className="portal-status">
          <span>{phase ? `Sales open · ${phase.name}` : "Sales are closed"}</span>
          <span>{seats === null ? "Checking seats…" : `${seats} seats left`}</span>
        </div>
        {loading && <p className="portal-message">Loading ticket types…</p>}
        {error && <p className="portal-error" role="alert">{error}</p>}
        {!loading && !error && <div className="ticket-grid">
          {tickets.map((ticket) => {
            const price = phase ? ticket.prices[phase.id] : undefined;
            return <article className="ticket-card" key={ticket.id}>
              <p className="portal-kicker">TEDxMEC ticket</p>
              <h2>{ticket.label}</h2>
              <ul>{ticket.fields.map((field) => <li key={field.key}>{field.label}{field.required ? " · required" : ""}</li>)}</ul>
              {ticket.needs_id_card && <p className="portal-note">A valid ID card image is required.</p>}
              <p className="ticket-price">{price === undefined ? "Not priced for this sale" : `₹${Number(price).toFixed(2)}`}</p>
              {phase && price !== undefined && <Link className="portal-button" href={`/register/?ticket=${encodeURIComponent(ticket.id)}`}>Continue</Link>}
            </article>;
          })}
        </div>}
        {config && !loading && <div className="portal-signin"><p>Sign in with Google to reserve a seat and complete registration.</p><GoogleSignIn /></div>}
      </section>
    </PortalShell>
  );
}
