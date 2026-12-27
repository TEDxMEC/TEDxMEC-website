"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "@/lib/toast";
import { Dropdown } from "@/components/Dropdown";
import { GoogleSignIn, PortalShell } from "@/components/PortalShell";
import { announceTicket, loadPasses, showTickets } from "@/lib/passes";
import {
  compressUpload,
  openPhase,
  type SalePhase,
  type TicketType,
} from "@/lib/registration";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type SaleConfig = {
  event_name: string;
  upi_id: string | null;
  payee_name: string | null;
  payment_qr_path: string | null;
};

type Hold = { registration_id: string; phase: string; expires_at: string };

const imageTypes = "image/jpeg,image/png,image/webp";

async function checksum(file: File) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function errorText(cause: unknown, fallback: string) {
  const text = (cause as { message?: string } | null)?.message;
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : fallback;
}

function scrollToPayment(heading: HTMLElement | null) {
  heading?.scrollIntoView({ behavior: "smooth" });
}

export default function RegistrationFlow() {
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<TicketType[]>([]);
  const [phases, setPhases] = useState<SalePhase[]>([]);
  const [config, setConfig] = useState<SaleConfig | null>(null);
  const [status, setStatus] = useState("");
  const [restoredFor, setRestoredFor] = useState("");
  const [ticketId, setTicketId] = useState(searchParams.get("ticket") ?? "");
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
  const userId = user?.id;

  useEffect(() => {
    let active = true;
    const { data: listener } = supabaseBrowser().auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
      },
    );
    async function load() {
      const db = tedxSchema();
      const [session, types, openPhases, sale] = await Promise.all([
        supabaseBrowser().auth.getSession(),
        db
          .from("ticket_types")
          .select("id,label,fields,needs_id_card,prices,active,sort_order")
          .eq("active", true)
          .order("sort_order"),
        db
          .from("sale_phases")
          .select("id,name,opens_at,closes_at,max_limit,force_closed")
          .eq("force_closed", false),
        db.rpc("public_sale_config"),
      ]);
      if (!active) return;
      const error = types.error ?? openPhases.error ?? sale.error;
      if (error) setMessage(errorText(error, "Registration is unavailable"));
      setUser(session.data.session?.user ?? null);
      setTickets((types.data ?? []) as TicketType[]);
      setPhases((openPhases.data ?? []) as SalePhase[]);
      setConfig((sale.data?.[0] ?? null) as SaleConfig | null);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const currentId = userId;
    let active = true;
    async function restore() {
      const { data: session } = await supabaseBrowser().auth.getSession();
      const profile = session.session?.user.user_metadata;
      const [passes, held] = await Promise.all([
        loadPasses(),
        tedxSchema()
          .from("registrations")
          .select("id,ticket_type_id,phase_id,hold_expires_at")
          .eq("user_id", currentId)
          .eq("status", "started")
          .gt("hold_expires_at", new Date().toISOString())
          .maybeSingle(),
      ]);
      if (!active) return;
      setName(String(profile?.full_name ?? profile?.name ?? ""));
      setStatus(
        passes.find(
          (pass) =>
            !["removed", "started", "volunteer", "admin"].includes(pass.status),
        )?.status ?? "",
      );
      if (held.data) {
        setTicketId(held.data.ticket_type_id);
        setHold({
          registration_id: held.data.id,
          phase: held.data.phase_id,
          expires_at: held.data.hold_expires_at,
        });
      }
    }
    void restore()
      .catch((cause: unknown) => {
        if (active)
          setMessage(errorText(cause, "Your details could not be loaded"));
      })
      .finally(() => {
        if (active) setRestoredFor(currentId);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!hold) return;
    const tick = () =>
      setTimeLeft(
        Math.max(
          0,
          Math.floor((Date.parse(hold.expires_at) - Date.now()) / 1000),
        ),
      );
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [hold]);

  const phase = openPhase(phases);
  const ticket = tickets.find((item) => item.id === ticketId) ?? tickets[0];
  const phaseId = hold?.phase ?? phase?.id;
  const priceOf = (item: TicketType) =>
    phaseId === undefined ? undefined : item.prices[phaseId];
  const price = ticket && priceOf(ticket);
  const qrUrl = config?.payment_qr_path
    ? supabaseBrowser()
        .storage.from("tedx-assets")
        .getPublicUrl(config.payment_qr_path).data.publicUrl
    : "";
  const upiUrl =
    config?.upi_id && price !== undefined
      ? `upi://pay?${new URLSearchParams({
          pa: config.upi_id,
          pn: config.payee_name ?? config.event_name,
          am: String(price),
          cu: "INR",
        })}`
      : "";
  const android =
    typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

  function chooseType(id: string) {
    setTicketId(id);
    setDetails({});
    setIdCard(null);
    setMessage("");
  }

  async function reserve() {
    const { data, error } = await tedxSchema().rpc("hold_seat", {
      ticket_type: ticket.id,
    });
    if (error) throw error;
    setHold((data?.[0] ?? null) as Hold | null);
  }

  async function upload(file: File, bucket: "tedx-receipts" | "tedx-id-cards") {
    if (!user) throw new Error("Sign in is required");
    const packed = await compressUpload(file);
    const extension = packed.type.split("/")[1].replace("jpeg", "jpg");
    const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabaseBrowser()
      .storage.from(bucket)
      .upload(path, packed, { contentType: packed.type, upsert: false });
    if (error) throw error;
    return { path, checksum: await checksum(packed) };
  }

  async function register() {
    if (!hold || !receipt) return;
    const receiptFile = await upload(receipt, "tedx-receipts");
    const idCardFile =
      ticket.needs_id_card && idCard
        ? await upload(idCard, "tedx-id-cards")
        : null;
    const { data, error } = await tedxSchema().rpc("submit_registration", {
      registration: hold.registration_id,
      attendee_name: name,
      attendee_phone: phone,
      attendee_food_pref: food,
      attendee_fasting: fasting,
      attendee_details: Object.fromEntries(
        ticket.fields
          .filter((field) => details[field.key]?.trim())
          .map((field) => [
            field.key,
            field.type === "year"
              ? Number(details[field.key])
              : details[field.key],
          ]),
      ),
      attendee_custom: {},
      payment_utr: utr,
      payment_receipt_path: receiptFile.path,
      payment_receipt_sha256: receiptFile.checksum,
      attendee_id_card_path: idCardFile?.path ?? null,
    });
    if (error) throw error;
    setHold(null);
    const result = data?.[0]?.registration_status ?? "registered";
    setStatus(result);
    announceTicket();
    if (result === "registered")
      toast.success("You’re registered", {
        description: "Your ticket is ready.",
        action: { label: "View ticket", onClick: showTickets },
      });
    else
      toast.warning("Registration not confirmed", {
        description: "The seats filled up. The team will contact you.",
      });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ticket) return;
    setBusy(true);
    setMessage("");
    try {
      await (hold ? register() : reserve());
    } catch (cause) {
      toast.error(hold ? "Registration failed" : "Seat could not be held", {
        description: errorText(cause, "Something went wrong. Please try again."),
      });
    } finally {
      setBusy(false);
    }
  }

  function typeTiles() {
    return (
      <fieldset className="type-tiles">
        <legend>I am</legend>
        {tickets.map((item) => {
          const itemPrice = priceOf(item);
          return (
            <label className="type-tile" key={item.id}>
              <input
                checked={item.id === ticket?.id}
                disabled={Boolean(hold)}
                name="ticket-type"
                onChange={() => chooseType(item.id)}
                type="radio"
                value={item.id}
              />
              <strong>{item.label}</strong>
              <span>
                {itemPrice === undefined
                  ? "Price coming soon"
                  : `₹${Number(itemPrice)}`}
              </span>
            </label>
          );
        })}
      </fieldset>
    );
  }

  function personFields() {
    return (
      <>
        <label className="portal-label">
          Name
          <input
            maxLength={160}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </label>
        <label className="portal-label">
          Email
          <input readOnly type="email" value={user?.email ?? ""} />
        </label>
        <label className="portal-label">
          Contact number
          <input
            onChange={(event) => setPhone(event.target.value)}
            pattern="[+0-9][0-9 \(\)\-]{6,24}"
            required
            title="Use digits, for example +91 98765 43210"
            type="tel"
            value={phone}
          />
        </label>
        {ticket.fields.map((field) => {
          const shared = {
            required: field.required,
            value: details[field.key] ?? "",
            onChange: (
              event: React.ChangeEvent<HTMLInputElement>,
            ) => setDetails({ ...details, [field.key]: event.target.value }),
          };
          return (
            <label className="portal-label" key={field.key}>
              {field.label}
              {field.type === "select" ? (
                <Dropdown
                  label={field.label}
                  onChange={(option) =>
                    setDetails({ ...details, [field.key]: option })
                  }
                  options={[
                    ...(field.required ? [] : [{ value: "", label: "Choose" }]),
                    ...(field.options ?? []).map((option) => ({
                      value: option,
                      label: option,
                    })),
                  ]}
                  required={field.required}
                  value={details[field.key] ?? ""}
                />
              ) : field.type === "year" ? (
                <input
                  {...shared}
                  max={field.max}
                  min={field.min}
                  type="number"
                />
              ) : (
                <input
                  {...shared}
                  maxLength={field.max}
                  minLength={field.min}
                />
              )}
            </label>
          );
        })}
        {ticket.needs_id_card && (
          <label className="portal-label">
            ID card photo
            <input
              accept={imageTypes}
              key={ticket.id}
              onChange={(event) => setIdCard(event.target.files?.[0] ?? null)}
              required={!idCard}
              type="file"
            />
          </label>
        )}
        <label className="portal-label">
          Food preference
          <Dropdown
            label="Food preference"
            onChange={setFood}
            options={[
              { value: "Not selected", label: "Not selected" },
              { value: "veg", label: "Veg" },
              { value: "non-veg", label: "Non-veg" },
            ]}
            value={food}
          />
        </label>
        <label className="portal-check">
          <input
            checked={fasting}
            onChange={(event) => setFasting(event.target.checked)}
            type="checkbox"
          />
          I am fasting
        </label>
      </>
    );
  }

  function payment() {
    const minutes = Math.floor(timeLeft / 60);
    const seconds = String(timeLeft % 60).padStart(2, "0");
    return (
      <>
        <h2 ref={scrollToPayment}>Payment</h2>
        <p className="portal-status" role="timer">
          {timeLeft > 0
            ? `Your seat is held for ${minutes}:${seconds}`
            : "Your hold has ended. If you have already paid, you can still register."}
        </p>
        <p>
          Amount: <strong>₹{Number(price)}</strong>
        </p>
        {qrUrl && (
          <Image
            alt="TEDxMEC payment QR code"
            className="payment-qr"
            height={240}
            src={qrUrl}
            unoptimized
            width={240}
          />
        )}
        {config?.upi_id && (
          <p>
            UPI ID: <strong>{config.upi_id}</strong>
            <button
              className="portal-inline"
              onClick={() =>
                void navigator.clipboard.writeText(config.upi_id ?? "").then(
                  () => toast.success("UPI ID copied"),
                  () => toast.error("The UPI ID could not be copied"),
                )
              }
              type="button"
            >
              Copy
            </button>
          </p>
        )}
        {android && upiUrl && (
          <a className="portal-button" href={upiUrl}>
            Pay with a UPI app
          </a>
        )}
        <label className="portal-label">
          Payment screenshot
          <input
            accept={imageTypes}
            onChange={(event) => setReceipt(event.target.files?.[0] ?? null)}
            required
            type="file"
          />
        </label>
        <label className="portal-label">
          UTR (optional)
          <input
            onChange={(event) => setUtr(event.target.value)}
            value={utr}
          />
        </label>
      </>
    );
  }

  function body() {
    if (loading || (user && restoredFor !== user.id))
      return <p role="status">Loading…</p>;
    if (user && status === "registered") {
      return (
        <div className="portal-card">
          <h2>You’re registered</h2>
          <button className="portal-button" onClick={showTickets} type="button">
            View my ticket
          </button>
        </div>
      );
    }
    if (user && status) {
      return (
        <div className="portal-card">
          <p>
            {status === "refund_due"
              ? "The seats filled up before your payment arrived. The team will contact you about a refund."
              : "This account can’t register. Please contact the team."}
          </p>
        </div>
      );
    }
    if (!user) {
      return (
        <>
          {typeTiles()}
          <div className="portal-card">
            <p>Sign in with Google to register.</p>
            <GoogleSignIn />
          </div>
        </>
      );
    }
    if (!ticket) return <p>No tickets are available right now.</p>;
    return (
      <form className="portal-form" onSubmit={onSubmit}>
        {typeTiles()}
        {personFields()}
        {hold && payment()}
        {!hold && price === undefined && <p>Registration isn’t open yet.</p>}
        <button
          className="portal-button"
          disabled={busy || (!hold && price === undefined)}
        >
          {busy ? "Please wait…" : hold ? "Register" : "Continue to payment"}
        </button>
      </form>
    );
  }

  return (
    <PortalShell>
      <section className="portal-content">
        <h1>Register</h1>
        {body()}
        {message && (
          <p className="portal-error" role="alert">
            {message}
          </p>
        )}
      </section>
    </PortalShell>
  );
}
