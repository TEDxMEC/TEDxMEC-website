"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "@/lib/toast";
import { Dropdown } from "@/components/Dropdown";
import { GoogleSignIn, PortalShell } from "@/components/PortalShell";
import { primaryButton } from "@/components/styles";
import { announceTicket, loadPasses, showTickets } from "@/lib/passes";
import {
  compressUpload,
  openPhase,
  type TicketType,
} from "@/lib/registration";
import { useTickets } from "@/lib/useTickets";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type SaleConfig = {
  event_name: string;
  upi_id: string | null;
  payee_name: string | null;
  payment_qr_path: string | null;
};

type Hold = { registration_id: string; phase: string; expires_at: string };

const chosenTicket = "tedx-chosen-ticket";
const imageTypes = "image/jpeg,image/png,image/webp";

const card = "border border-edge-strong bg-card p-[26px] max-[520px]:p-5";
const labelText = "grid gap-2 text-[14px] text-[#e4dfdf]";
const inputLook =
  "min-h-11 w-full rounded-[3px] border border-[#4a4545] bg-[#0b0b0b] px-3 py-2.5";
const input = `${inputLook} text-white read-only:text-ash`;
const fileInput = `${inputLook} text-ash`;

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

function savedTicket() {
  if (typeof window === "undefined") return "";
  return sessionStorage.getItem(chosenTicket) ?? "";
}

function scrollToPayment(heading: HTMLElement | null) {
  heading?.scrollIntoView({ behavior: "smooth" });
}

export default function RegistrationFlow() {
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<SaleConfig | null>(null);
  const [status, setStatus] = useState("");
  const [restoredFor, setRestoredFor] = useState("");
  const [ticketId, setTicketId] = useState(
    () => searchParams.get("ticket") ?? savedTicket(),
  );
  const [hold, setHold] = useState<Hold | null>(null);
  const {
    tickets,
    phases,
    loading: ticketsLoading,
    failed: ticketsFailed,
  } = useTickets(Boolean(hold));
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
      const [session, sale] = await Promise.all([
        supabaseBrowser().auth.getSession(),
        tedxSchema().rpc("public_sale_config"),
      ]);
      if (!active) return;
      if (sale.error)
        setMessage(errorText(sale.error, "Registration is unavailable"));
      setUser(session.data.session?.user ?? null);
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
          (pass) => pass.status !== "removed" && pass.status !== "started",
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
    if (ticketId) sessionStorage.setItem(chosenTicket, ticketId);
  }, [ticketId]);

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
      <fieldset className="my-7 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5">
        <legend className="mb-3 text-[#e4dfdf]">I am</legend>
        {tickets.map((item) => {
          const itemPrice = priceOf(item);
          return (
            <label
              className="grid cursor-pointer gap-2 rounded-lg border border-edge-strong bg-card px-3.5 py-[22px] text-center text-cream transition-[background-color,border-color] duration-150 hover:bg-[#221c1d] active:bg-[#0b0909] has-checked:border-tedx has-checked:bg-[#2a0d14] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-rose has-disabled:cursor-not-allowed not-has-checked:has-disabled:opacity-45"
              key={item.id}
            >
              <input
                className="pointer-events-none absolute opacity-0"
                checked={item.id === ticket?.id}
                disabled={Boolean(hold)}
                name="ticket-type"
                onChange={() => chooseType(item.id)}
                type="radio"
                value={item.id}
              />
              <strong className="text-[20px]">{item.label}</strong>
              <span className="font-bold text-rose">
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
        <label className={labelText}>
          Name
          <input
            className={input}
            maxLength={160}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </label>
        <label className={labelText}>
          Email
          <input
            className={input}
            readOnly
            type="email"
            value={user?.email ?? ""}
          />
        </label>
        <label className={labelText}>
          Contact number
          <input
            className={input}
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
            <label className={labelText} key={field.key}>
              {field.label}
              {field.type === "select" ? (
                <Dropdown
                  className={`${inputLook} text-white`}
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
                  className={input}
                  max={field.max}
                  min={field.min}
                  type="number"
                />
              ) : (
                <input
                  {...shared}
                  className={input}
                  maxLength={field.max}
                  minLength={field.min}
                />
              )}
            </label>
          );
        })}
        {ticket.needs_id_card && (
          <label className={labelText}>
            ID card photo
            <input
              accept={imageTypes}
              className={fileInput}
              key={ticket.id}
              onChange={(event) => setIdCard(event.target.files?.[0] ?? null)}
              required={!idCard}
              type="file"
            />
          </label>
        )}
        <label className={labelText}>
          Food preference
          <Dropdown
            className={`${inputLook} text-white`}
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
        <label className="flex items-center gap-2.5">
          <input
            checked={fasting}
            className="my-[3px] mr-[3px] ml-1"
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
        <h2 className="mt-2 mb-5 text-[30px] font-bold" ref={scrollToPayment}>
          Payment
        </h2>
        <p
          className="mt-[34px] mb-[22px] flex items-center justify-between gap-4 border border-[#333] px-[18px] py-[15px] text-[#d4cece] max-[520px]:flex-col max-[520px]:items-start"
          role="timer"
        >
          {timeLeft > 0
            ? `Your seat is held for ${minutes}:${seconds}`
            : "Your hold has ended. If you have already paid, you can still register."}
        </p>
        <p className="my-4">
          Amount: <strong>₹{Number(price)}</strong>
        </p>
        {qrUrl && (
          <Image
            alt="TEDxMEC payment QR code"
            className="mx-auto my-[18px] h-auto w-[min(240px,100%)] bg-white"
            height={240}
            src={qrUrl}
            unoptimized
            width={240}
          />
        )}
        {config?.upi_id && (
          <p className="my-4">
            UPI ID: <strong>{config.upi_id}</strong>
            <button
              className="ml-2 rounded-[3px] px-2.5 py-1 text-rose hover:bg-[#3a1820] active:bg-[#1d0a0f]"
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
          <a className={primaryButton} href={upiUrl}>
            Pay with a UPI app
          </a>
        )}
        <label className={labelText}>
          Payment screenshot
          <input
            accept={imageTypes}
            className={fileInput}
            onChange={(event) => setReceipt(event.target.files?.[0] ?? null)}
            required
            type="file"
          />
        </label>
        <label className={labelText}>
          UTR (optional)
          <input
            className={input}
            onChange={(event) => setUtr(event.target.value)}
            value={utr}
          />
        </label>
      </>
    );
  }

  function body() {
    if (loading || ticketsLoading || (user && restoredFor !== user.id))
      return (
        <p className="my-4" role="status">
          Loading…
        </p>
      );
    if (ticketsFailed)
      return (
        <p className="my-4" role="alert">
          Tickets could not be loaded.
        </p>
      );
    if (user && status === "registered") {
      return (
        <div className={card}>
          <h2 className="mt-2 mb-5 text-[30px] font-bold">You’re registered</h2>
          <button className={primaryButton} onClick={showTickets} type="button">
            View my ticket
          </button>
        </div>
      );
    }
    if (user && status) {
      return (
        <div className={card}>
          <p className="my-4">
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
          <div className={card}>
            <p className="my-4">Sign in with Google to register.</p>
            <GoogleSignIn />
          </div>
        </>
      );
    }
    if (!ticket) return (
        <p className="my-4">No tickets are available right now.</p>
      );
    return (
      <form className="mt-[26px] grid gap-[17px]" onSubmit={onSubmit}>
        {typeTiles()}
        {personFields()}
        {hold && payment()}
        {!hold && price === undefined && (
          <p className="my-4">Registration isn’t open yet.</p>
        )}
        <button
          className={primaryButton}
          disabled={busy || (!hold && price === undefined)}
        >
          {busy ? "Please wait…" : hold ? "Register" : "Continue to payment"}
        </button>
      </form>
    );
  }

  return (
    <PortalShell title="Register">
      {body()}
      {message && (
        <p className="my-4 text-[#ff7d8d]" role="alert">
          {message}
        </p>
      )}
    </PortalShell>
  );
}
