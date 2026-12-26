"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { GoogleSignIn, PortalShell } from "@/components/PortalShell";
import { compressUpload, openPhase, type SalePhase, type TicketType } from "@/lib/registration";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type SaleConfig = { event_name: string; capacity: number; hold_minutes: number; upi_id: string | null; payee_name: string | null; payment_qr_path: string | null };
type Hold = { registration_id: string; expires_at: string; attempts_remaining: number };

async function checksum(file: File) {
  const bytes = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function RegistrationFlow() {
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [tickets, setTickets] = useState<TicketType[]>([]);
  const [phases, setPhases] = useState<SalePhase[]>([]);
  const [config, setConfig] = useState<SaleConfig | null>(null);
  const [ticketId, setTicketId] = useState(() => searchParams.get("ticket") ?? "");
  const [hold, setHold] = useState<Hold | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [food, setFood] = useState("Not selected");
  const [fasting, setFasting] = useState(false);
  const [utr, setUtr] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [idCard, setIdCard] = useState<File | null>(null);

  useEffect(() => {
    const client = supabaseBrowser();
    void client.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setName(String(data.session?.user.user_metadata.full_name ?? data.session?.user.user_metadata.name ?? ""));
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    let alive = true;
    async function load() {
      try {
        const db = tedxSchema();
        const [typeResult, phaseResult, configResult] = await Promise.all([
          db.from("ticket_types").select("id,label,fields,needs_id_card,prices,active,sort_order").eq("active", true).order("sort_order"),
          db.from("sale_phases").select("id,name,opens_at,closes_at,max_limit,force_closed").eq("force_closed", false),
          db.rpc("public_sale_config"),
        ]);
        if (typeResult.error) throw typeResult.error;
        if (phaseResult.error) throw phaseResult.error;
        if (configResult.error) throw configResult.error;
        if (!alive) return;
        setTickets((typeResult.data ?? []) as TicketType[]);
        setPhases((phaseResult.data ?? []) as SalePhase[]);
        setConfig((configResult.data?.[0] ?? null) as SaleConfig | null);
      } catch (cause) {
        if (alive) setMessage(cause instanceof Error ? cause.message : "Registration is unavailable");
      }
    }
    void load();
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  const phase = openPhase(phases);
  const ticket = tickets.find((item) => item.id === ticketId);
  const price = phase && ticket ? ticket.prices[phase.id] : undefined;
  const qrUrl = useMemo(() => config?.payment_qr_path ? supabaseBrowser().storage.from("tedx-assets").getPublicUrl(config.payment_qr_path).data.publicUrl : "", [config]);

  useEffect(() => {
    if (!hold) return;
    const tick = () => setTimeLeft(Math.max(0, Math.floor((Date.parse(hold.expires_at) - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [hold]);

  async function reserve() {
    setBusy(true);
    setMessage("");
    const { data, error } = await tedxSchema().rpc("hold_seat", { ticket_type: ticketId });
    setBusy(false);
    if (error) return setMessage(error.message);
    setHold((data?.[0] ?? null) as Hold | null);
  }

  async function upload(file: File, bucket: "tedx-receipts" | "tedx-id-cards") {
    if (!user) throw new Error("Sign in is required");
    const packed = await compressUpload(file);
    const path = `${user.id}/${crypto.randomUUID()}${packed.type === "image/webp" ? ".webp" : packed.type === "image/png" ? ".png" : ".jpg"}`;
    const { error } = await supabaseBrowser().storage.from(bucket).upload(path, packed, { contentType: packed.type, upsert: false });
    if (error) throw error;
    return { path, checksum: await checksum(packed) };
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hold || !receipt) return setMessage("Add the payment screenshot before submitting.");
    const activeTicket = ticket;
    if (!activeTicket) return setMessage("Choose an active ticket type before submitting.");
    if (activeTicket.needs_id_card && !idCard) return setMessage("This ticket type requires an ID card image.");
    setBusy(true);
    setMessage("");
    try {
      const receiptFile = await upload(receipt, "tedx-receipts");
      const idCardFile = idCard ? await upload(idCard, "tedx-id-cards") : null;
      const { data, error } = await tedxSchema().rpc("submit_registration", {
        registration: hold.registration_id,
        attendee_name: name,
        attendee_phone: phone,
        attendee_food_pref: food,
        attendee_fasting: fasting,
        attendee_details: Object.fromEntries(Object.entries(details).map(([key, value]) => [key, activeTicket.fields.find((field) => field.key === key)?.type === "year" ? Number(value) : value])),
        attendee_custom: {},
        payment_utr: utr,
        payment_receipt_path: receiptFile.path,
        payment_receipt_sha256: receiptFile.checksum,
        attendee_id_card_path: idCardFile?.path ?? null,
      });
      if (error) throw error;
      setMessage(`Registration submitted. Ticket code: ${data?.[0]?.ticket_code ?? "available in My Ticket"}`);
      setHold(null);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Registration could not be submitted");
    } finally {
      setBusy(false);
    }
  }

  const android = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  const upiUrl = config?.upi_id && price !== undefined ? `upi://pay?${new URLSearchParams({ pa: config.upi_id, pn: config.payee_name ?? config.event_name, am: String(price), cu: "INR" })}` : "";

  return <PortalShell><section className="portal-content">
    <p className="portal-kicker">TEDxMEC · Registration</p>
    <h1>Reserve your ticket</h1>
    {!user && <div className="portal-card"><p>Sign in with Google to continue.</p><GoogleSignIn /></div>}
    {user && !hold && <div className="portal-card">
      <label className="portal-label">Ticket type
        <select value={ticketId} onChange={(event) => setTicketId(event.target.value)}>
          <option value="">Choose a ticket type</option>
          {tickets.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <p>{phase ? `${phase.name} · ${price === undefined ? "This ticket is not priced for this phase" : `₹${Number(price).toFixed(2)}`}` : "Sales are closed."}</p>
      <button className="portal-button" disabled={busy || !phase || price === undefined || !ticketId} onClick={reserve}>{busy ? "Reserving…" : "Reserve my seat"}</button>
    </div>}
    {hold && ticket && <div className="portal-card">
      <p className="portal-status">Seat held · {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")} remaining</p>
      <p>Amount: <strong>₹{Number(price).toFixed(2)}</strong></p>
      {qrUrl && <img className="payment-qr" src={qrUrl} alt="TEDxMEC payment QR code" />}
      {config?.upi_id && <p>UPI ID: <strong>{config.upi_id}</strong> <button className="portal-inline" type="button" onClick={() => void navigator.clipboard.writeText(config.upi_id ?? "")}>Copy</button></p>}
      {android && upiUrl && <a className="portal-button" href={upiUrl}>Other UPI app</a>}
      <form className="portal-form" onSubmit={submit}>
        <label className="portal-label">Name<input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="portal-label">Contact number<input required type="tel" pattern="[+0-9][0-9 ()-]{6,24}" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        {ticket.fields.map((field) => <label className="portal-label" key={field.key}>{field.label}
          {field.type === "select" ? <select required={field.required} value={details[field.key] ?? ""} onChange={(event) => setDetails({ ...details, [field.key]: event.target.value })}><option value="">Choose</option>{field.options?.map((option) => <option key={option}>{option}</option>)}</select> : <input required={field.required} type={field.type === "year" ? "number" : "text"} min={field.min} max={field.max} value={details[field.key] ?? ""} onChange={(event) => setDetails({ ...details, [field.key]: event.target.value })} />}
        </label>)}
        <label className="portal-label">Food preference<select value={food} onChange={(event) => setFood(event.target.value)}><option>Not selected</option><option value="veg">Veg</option><option value="non-veg">Non-veg</option></select></label>
        <label className="portal-check"><input type="checkbox" checked={fasting} onChange={(event) => setFasting(event.target.checked)} /> I am fasting</label>
        <label className="portal-label">UTR (optional)<input value={utr} onChange={(event) => setUtr(event.target.value)} /></label>
        <label className="portal-label">Payment screenshot · image up to 500 KB<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} /></label>
        {ticket.needs_id_card && <label className="portal-label">ID card · image up to 500 KB<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setIdCard(event.target.files?.[0] ?? null)} /></label>}
        <button className="portal-button" disabled={busy || timeLeft <= 0}>{busy ? "Submitting…" : "Submit registration"}</button>
      </form>
    </div>}
    {message && <p className="portal-message" role="status">{message}</p>}
    {message.startsWith("Registration submitted") && <Link className="portal-button" href="/my-ticket/">View My Ticket</Link>}
  </section></PortalShell>;
}
