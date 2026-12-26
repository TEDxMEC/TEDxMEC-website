"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { compressUpload, type SalePhase, type TicketType } from "@/lib/registration";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";

type Settings = {
  event_name: string;
  venue: string | null;
  starts_at: string | null;
  capacity: number;
  hold_minutes: number;
  upi_id: string | null;
  payee_name: string | null;
  payment_qr_path: string | null;
  certificates_release_at: string | null;
  custom_columns: { key: string; label: string }[];
};

type EditableTicket = TicketType & { fieldsText: string; prices: Record<string, number> };

function localDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function AdminSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [tickets, setTickets] = useState<EditableTicket[]>([]);
  const [phases, setPhases] = useState<SalePhase[]>([]);
  const [message, setMessage] = useState("Loading settings…");
  const [phaseName, setPhaseName] = useState("");
  const [phaseOpens, setPhaseOpens] = useState("");
  const [phaseCloses, setPhaseCloses] = useState("");
  const [phaseLimit, setPhaseLimit] = useState("200");
  const [newLabel, setNewLabel] = useState("");
  const [newFields, setNewFields] = useState("[]");
  const [newNeedsId, setNewNeedsId] = useState(false);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const db = tedxSchema();
    const [settingsResult, typesResult, phasesResult] = await Promise.all([
      db.from("settings").select("event_name,venue,starts_at,capacity,hold_minutes,upi_id,payee_name,payment_qr_path,certificates_release_at,custom_columns").eq("singleton", true).single(),
      db.from("ticket_types").select("id,label,fields,needs_id_card,prices,active,sort_order").order("sort_order"),
      db.from("sale_phases").select("id,name,opens_at,closes_at,max_limit,force_closed").order("opens_at"),
    ]);
    const error = settingsResult.error ?? typesResult.error ?? phasesResult.error;
    if (error) return setMessage(error.message);
    setSettings(settingsResult.data as Settings);
    setTickets((typesResult.data ?? []).map((ticket) => ({ ...ticket, fieldsText: JSON.stringify(ticket.fields, null, 2) })) as EditableTicket[]);
    setPhases((phasesResult.data ?? []) as SalePhase[]);
    setMessage("");
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stops = ["settings", "ticket_types", "sale_phases"].map((table) => watchTedxTable(table, refresh));
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, []);

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings) return;
    setBusy(true);
    const { error } = await tedxSchema().from("settings").update({
      event_name: settings.event_name,
      venue: settings.venue || null,
      starts_at: settings.starts_at || null,
      capacity: Number(settings.capacity),
      hold_minutes: Number(settings.hold_minutes),
      upi_id: settings.upi_id || null,
      payee_name: settings.payee_name || null,
      payment_qr_path: settings.payment_qr_path || null,
      certificates_release_at: settings.certificates_release_at || null,
      custom_columns: settings.custom_columns,
    }).eq("singleton", true);
    setBusy(false);
    setMessage(error ? error.message : "Settings saved.");
  }

  async function uploadQr(file: File | undefined) {
    if (!file || !settings) return;
    setBusy(true);
    try {
      const packed = await compressUpload(file);
      const path = `payment-qr/${crypto.randomUUID()}${packed.type === "image/webp" ? ".webp" : packed.type === "image/png" ? ".png" : ".jpg"}`;
      const { error } = await supabaseBrowser().storage.from("tedx-assets").upload(path, packed, { contentType: packed.type, upsert: false });
      if (error) throw error;
      setSettings({ ...settings, payment_qr_path: path });
      setMessage("Payment QR uploaded. Save settings to publish this path.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "QR upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveTicket(ticket: EditableTicket) {
    try {
      const fields = JSON.parse(ticket.fieldsText);
      if (!Array.isArray(fields)) throw new Error("Ticket fields must be a JSON array");
      const { error } = await tedxSchema().from("ticket_types").update({ label: ticket.label, fields, needs_id_card: ticket.needs_id_card, prices: ticket.prices, active: ticket.active, sort_order: ticket.sort_order }).eq("id", ticket.id);
      setMessage(error ? error.message : "Ticket type saved.");
      if (!error) await refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Ticket fields are invalid JSON");
    }
  }

  async function createTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const fields = JSON.parse(newFields);
      if (!Array.isArray(fields)) throw new Error("Ticket fields must be a JSON array");
      const { error } = await tedxSchema().from("ticket_types").insert({ label: newLabel, fields, needs_id_card: newNeedsId, prices: {}, active: true, sort_order: tickets.length * 10 + 10 });
      setMessage(error ? error.message : "Ticket type added.");
      if (!error) { setNewLabel(""); setNewFields("[]"); setNewNeedsId(false); await refresh(); }
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Ticket fields are invalid JSON");
    }
  }

  async function createPhase(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { error } = await tedxSchema().from("sale_phases").insert({ name: phaseName, opens_at: new Date(phaseOpens).toISOString(), closes_at: new Date(phaseCloses).toISOString(), max_limit: Number(phaseLimit) });
    setMessage(error ? error.message : "Sale phase added. Set ticket prices for this phase before opening registration.");
    if (!error) { setPhaseName(""); await refresh(); }
  }

  function addColumn() {
    if (!settings) return;
    const label = window.prompt("Column label");
    if (!label?.trim()) return;
    const key = label.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!key || settings.custom_columns.some((column) => column.key === key)) return setMessage("That column key already exists or is invalid.");
    setSettings({ ...settings, custom_columns: [...settings.custom_columns, { key, label: label.trim() }] });
  }

  return <AdminShell><div className="admin-inner">
    <div className="admin-toolbar"><h2>Settings</h2><button className="portal-button" onClick={() => void refresh()}>Refresh</button></div>
    {message && <p className="portal-message" role="status">{message}</p>}
    {settings && <form className="portal-card admin-settings-form" onSubmit={saveSettings}>
      <h3>Event and registration</h3>
      <label className="portal-label">Event name<input required value={settings.event_name} onChange={(event) => setSettings({ ...settings, event_name: event.target.value })} /></label>
      <label className="portal-label">Venue<input value={settings.venue ?? ""} onChange={(event) => setSettings({ ...settings, venue: event.target.value })} /></label>
      <label className="portal-label">Event starts<input type="datetime-local" value={localDate(settings.starts_at)} onChange={(event) => setSettings({ ...settings, starts_at: event.target.value ? new Date(event.target.value).toISOString() : null })} /></label>
      <label className="portal-label">Capacity<input type="number" min="1" value={settings.capacity} onChange={(event) => setSettings({ ...settings, capacity: Number(event.target.value) })} /></label>
      <label className="portal-label">Seat hold minutes<input type="number" min="1" max="60" value={settings.hold_minutes} onChange={(event) => setSettings({ ...settings, hold_minutes: Number(event.target.value) })} /></label>
      <label className="portal-label">UPI ID<input value={settings.upi_id ?? ""} onChange={(event) => setSettings({ ...settings, upi_id: event.target.value })} /></label>
      <label className="portal-label">Payment payee name<input value={settings.payee_name ?? ""} onChange={(event) => setSettings({ ...settings, payee_name: event.target.value })} /></label>
      <label className="portal-label">Public payment QR image · max 500 KB<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void uploadQr(event.target.files?.[0])} /></label>
      <p>Current QR path: {settings.payment_qr_path || "Not set"}</p>
      <label className="portal-label">Certificate release time<input type="datetime-local" value={localDate(settings.certificates_release_at)} onChange={(event) => setSettings({ ...settings, certificates_release_at: event.target.value ? new Date(event.target.value).toISOString() : null })} /></label>
      <button className="portal-button" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button>
    </form>}
    <section className="portal-card admin-settings-form"><div className="admin-toolbar"><h3>Custom columns</h3><button type="button" className="portal-button" onClick={addColumn}>Add column</button></div>{settings?.custom_columns.map((column) => <div className="admin-column-row" key={column.key}><span>{column.label} <small>{column.key}</small></span><button className="portal-inline" onClick={() => setSettings({ ...settings, custom_columns: settings.custom_columns.filter((item) => item.key !== column.key) })}>Remove</button></div>)}</section>
    <section className="admin-settings-section"><h3>Sale phases</h3>{phases.map((phase) => <article className="portal-card admin-phase" key={phase.id}><strong>{phase.name}</strong><span>{new Date(phase.opens_at).toLocaleString()} – {new Date(phase.closes_at).toLocaleString()}</span><label>Limit<input type="number" min="1" value={phase.max_limit} onChange={(event) => setPhases(phases.map((item) => item.id === phase.id ? { ...item, max_limit: Number(event.target.value) } : item))} /></label><label><input type="checkbox" checked={phase.force_closed} onChange={(event) => setPhases(phases.map((item) => item.id === phase.id ? { ...item, force_closed: event.target.checked } : item))} /> Force closed</label><button className="portal-button" onClick={async () => { const current = phases.find((item) => item.id === phase.id); if (!current) return; const { error } = await tedxSchema().from("sale_phases").update({ max_limit: current.max_limit, force_closed: current.force_closed }).eq("id", current.id); setMessage(error ? error.message : "Sale phase updated."); }}>Save phase</button></article>)}
      <form className="portal-card admin-settings-form" onSubmit={createPhase}><h4>Add sale phase</h4><label className="portal-label">Name<input required value={phaseName} onChange={(event) => setPhaseName(event.target.value)} /></label><label className="portal-label">Opens<input required type="datetime-local" value={phaseOpens} onChange={(event) => setPhaseOpens(event.target.value)} /></label><label className="portal-label">Closes<input required type="datetime-local" value={phaseCloses} onChange={(event) => setPhaseCloses(event.target.value)} /></label><label className="portal-label">Maximum registrations<input required type="number" min="1" value={phaseLimit} onChange={(event) => setPhaseLimit(event.target.value)} /></label><button className="portal-button">Add phase</button></form>
    </section>
    <section className="admin-settings-section"><h3>Extensible ticket types</h3>{tickets.map((ticket) => <article className="portal-card admin-ticket-editor" key={ticket.id}>
      <label className="portal-label">Label<input value={ticket.label} onChange={(event) => setTickets(tickets.map((item) => item.id === ticket.id ? { ...item, label: event.target.value } : item))} /></label>
      <label className="portal-label">Fields JSON<textarea rows={7} value={ticket.fieldsText} onChange={(event) => setTickets(tickets.map((item) => item.id === ticket.id ? { ...item, fieldsText: event.target.value } : item))} /></label>
      <label className="portal-check"><input type="checkbox" checked={ticket.needs_id_card} onChange={(event) => setTickets(tickets.map((item) => item.id === ticket.id ? { ...item, needs_id_card: event.target.checked } : item))} /> Requires ID card</label>
      <label className="portal-check"><input type="checkbox" checked={ticket.active} onChange={(event) => setTickets(tickets.map((item) => item.id === ticket.id ? { ...item, active: event.target.checked } : item))} /> Active</label>
      {phases.map((phase) => <label className="portal-label" key={phase.id}>Price for {phase.name}<input type="number" min="0" step="0.01" value={ticket.prices[phase.id] ?? ""} onChange={(event) => setTickets(tickets.map((item) => { if (item.id !== ticket.id) return item; const prices = { ...item.prices }; if (event.target.value === "") delete prices[phase.id]; else prices[phase.id] = Number(event.target.value); return { ...item, prices }; }))} /></label>)}
      <button className="portal-button" onClick={() => void saveTicket(ticket)}>Save ticket type</button>
    </article>)}
      <form className="portal-card admin-settings-form" onSubmit={createTicket}><h4>Add ticket type</h4><label className="portal-label">Label<input required value={newLabel} onChange={(event) => setNewLabel(event.target.value)} /></label><label className="portal-label">Fields JSON<textarea rows={6} value={newFields} onChange={(event) => setNewFields(event.target.value)} /></label><label className="portal-check"><input type="checkbox" checked={newNeedsId} onChange={(event) => setNewNeedsId(event.target.checked)} /> Requires ID card</label><button className="portal-button">Add ticket type</button></form>
    </section>
  </div></AdminShell>;
}
