"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LuEraser,
  LuTicket,
  LuTicketPlus,
  LuUserPlus,
  LuWallet,
} from "react-icons/lu";
import type { User } from "@supabase/supabase-js";
import { toast } from "@/lib/toast";
import { FileField } from "@/components/FileField";
import { GoogleSignIn, PortalShell } from "@/components/PortalShell";
import {
  // input,
  labelText,
  primaryButton,
  secondaryButton,
} from "@/components/styles";
import {
  TicketForm,
  TypeTiles,
  type Person,
} from "@/components/TicketForm";
import {
  announceTicket,
  loadPasses,
  releaseText,
  showTickets,
  type Pass,
} from "@/lib/passes";
import {
  compressUpload,
  openPhase,
  type TicketType,
} from "@/lib/registration";
import { watchTedxTable } from "@/lib/realtime";
import { useTickets } from "@/lib/useTickets";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

type SaleConfig = {
  event_name: string;
  max_tickets: number;
  upi_id: string | null;
  payee_name: string | null;
  payment_qr_path: string | null;
};

type Hold = {
  booking: string;
  phase: string;
  expiresAt: string;
  seats: { id: string; ticketId: string }[];
};

type Upload = { path: string; checksum: string };

const chosenTicket = "tedx-chosen-ticket";
const draftKey = "tedx-draft";
const ticketCard =
  "flex h-full w-full overflow-hidden rounded-[10px] border border-edge-strong bg-card text-left";
const card = "border border-edge-strong bg-card p-[26px] max-[520px]:p-5";

function newPerson(key: number, ticketId = "", name = ""): Person {
  return {
    key,
    ticketId,
    name,
    phone: "",
    food: "",
    fasting: false,
    details: {},
    idCard: null,
  };
}

function savedPeople(userId: string): Person[] {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? "null");
    if (draft?.userId !== userId) return [];
    return draft.people.map((person: Person) => ({
      ...person,
      food: person.food === "Not selected" ? "" : person.food,
      idCard: null,
    }));
  } catch {
    return [];
  }
}

function sameName(name: string) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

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

function scrollHere(element: HTMLElement | null) {
  element?.scrollIntoView({ behavior: "smooth" });
}

export default function RegistrationFlow() {
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<SaleConfig | null>(null);
  const [passes, setPasses] = useState<Pass[]>([]);
  const [restoredFor, setRestoredFor] = useState("");
  const [people, setPeople] = useState<Person[]>(() => [
    newPerson(1, searchParams.get("ticket") ?? savedTicket()),
  ]);
  const [hold, setHold] = useState<Hold | null>(null);
  const [changing, setChanging] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const {
    tickets,
    phases,
    salesClosed,
    loading: ticketsLoading,
    failed: ticketsFailed,
  } = useTickets(Boolean(hold));
  const [timeLeft, setTimeLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [utr, setUtr] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const uploads = useRef(new Map<File, Upload>());
  const userId = user?.id;

  useEffect(() => {
    let active = true;
    const { data: listener } = supabaseBrowser().auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_OUT") sessionStorage.removeItem(draftKey);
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
      const [loaded, held] = await Promise.all([
        loadPasses(),
        tedxSchema()
          .from("registrations")
          .select("id,booking_id,ticket_type_id,phase_id,hold_expires_at")
          .eq("user_id", currentId)
          .eq("status", "started")
          .gt("hold_expires_at", new Date().toISOString())
          .order("created_at"),
      ]);
      if (!active) return;
      setPasses(loaded);
      const draft = savedPeople(currentId);
      const seats = held.data ?? [];
      const ownName = loaded.some((pass) => pass.status === "registered")
        ? ""
        : String(profile?.full_name ?? profile?.name ?? "");
      if (seats.length > 0) {
        setPeople(
          seats.map((seat, index) => ({
            ...(draft[index] ??
              newPerson(index + 1, "", index === 0 ? ownName : "")),
            ticketId: seat.ticket_type_id,
          })),
        );
        setHold({
          booking: seats[0].booking_id,
          phase: seats[0].phase_id,
          expiresAt: seats[0].hold_expires_at,
          seats: seats.map((seat) => ({
            id: seat.id,
            ticketId: seat.ticket_type_id,
          })),
        });
        setShowForm(true);
        return;
      }
      const asked = searchParams.get("ticket");
      if (asked) setShowForm(true);
      setPeople(([first]) =>
        draft.length > 0
          ? draft.map((person, index) =>
              index === 0 && asked && asked !== person.ticketId
                ? { ...person, ticketId: asked, details: {} }
                : person,
            )
          : [{ ...first, name: ownName }],
      );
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
  }, [userId, searchParams]);

  const hasTicket = passes.some((pass) => pass.status === "registered");

  useEffect(() => {
    if (!hasTicket) return;
    return watchTedxTable("sale_signal", () =>
      loadPasses()
        .then(setPasses)
        .catch(() => undefined),
    );
  }, [hasTicket]);

  useEffect(() => {
    if (people[0].ticketId)
      sessionStorage.setItem(chosenTicket, people[0].ticketId);
    if (userId && restoredFor === userId)
      sessionStorage.setItem(draftKey, JSON.stringify({ userId, people }));
  }, [people, userId, restoredFor]);

  useEffect(() => {
    if (!hold) return;
    const tick = () =>
      setTimeLeft(
        Math.max(
          0,
          Math.floor((Date.parse(hold.expiresAt) - Date.now()) / 1000),
        ),
      );
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [hold]);

  const booked = passes.filter((pass) => pass.status === "registered");
  const refundDue = passes.some((pass) => pass.status === "refund_due");
  const blocked = passes.some((pass) => pass.status === "blacklisted");
  const mostTickets = config?.max_tickets ?? 1;
  const canAdd = mostTickets - booked.length;
  const paying = hold !== null && !changing;
  const phaseId = paying ? hold.phase : openPhase(phases)?.id;
  const priceOf = (ticket: TicketType) =>
    phaseId === undefined ? undefined : ticket.prices[phaseId];
  const ticketOf = (person: Person) =>
    tickets.find((ticket) => ticket.id === person.ticketId) ?? tickets[0];
  const prices = tickets.length
    ? people.map((person) => priceOf(ticketOf(person)))
    : [];
  const total = prices.every((price) => price !== undefined)
    ? prices.reduce((sum, price) => sum + Number(price), 0)
    : undefined;
  const qrUrl = config?.payment_qr_path
    ? supabaseBrowser()
        .storage.from("tedx-assets")
        .getPublicUrl(config.payment_qr_path).data.publicUrl
    : "";
  const upiUrl =
    config?.upi_id && total !== undefined
      ? `upi://pay?${new URLSearchParams({
          pa: config.upi_id,
          pn: config.payee_name ?? config.event_name,
          am: String(total),
          cu: "INR",
        })}`
      : "";
  const android =
    typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

  function changePerson(key: number, changes: Partial<Person>) {
    setPeople((current) =>
      current.map((person) =>
        person.key === key ? { ...person, ...changes } : person,
      ),
    );
  }

  function addPerson() {
    setPeople((current) => [
      ...current,
      newPerson(Math.max(...current.map((person) => person.key)) + 1),
    ]);
  }

  function hasRepeatedName() {
    const names = [...booked, ...people].map((item) => sameName(item.name));
    return new Set(names).size < names.length;
  }

  async function reserve() {
    const chosen = people.map((person) => ticketOf(person).id);
    const stillHeld =
      hold &&
      timeLeft > 0 &&
      hold.seats.map((seat) => seat.ticketId).join() === chosen.join();
    if (!stillHeld) {
      const { data, error } = await tedxSchema().rpc("hold_seats", {
        chosen_types: chosen,
      });
      if (error) throw error;
      const seats = data as {
        registration_id: string;
        booking: string;
        phase: string;
        expires_at: string;
      }[];
      setHold({
        booking: seats[0].booking,
        phase: seats[0].phase,
        expiresAt: seats[0].expires_at,
        seats: seats.map((seat, index) => ({
          id: seat.registration_id,
          ticketId: chosen[index],
        })),
      });
    }
    setChanging(false);
  }

  async function upload(file: File, bucket: "tedx-receipts" | "tedx-id-cards") {
    if (!user) throw new Error("Sign in is required");
    const done = uploads.current.get(file);
    if (done) return done;
    const packed = await compressUpload(file);
    const extension = packed.type.split("/")[1].replace("jpeg", "jpg");
    const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabaseBrowser()
      .storage.from(bucket)
      .upload(path, packed, { contentType: packed.type, upsert: false });
    if (error) throw error;
    const result = { path, checksum: await checksum(packed) };
    uploads.current.set(file, result);
    return result;
  }

  async function register() {
    if (!hold || !receipt) return;
    const receiptFile = await upload(receipt, "tedx-receipts");
    const attendees = [];
    for (const [index, person] of people.entries()) {
      const ticket = ticketOf(person);
      const idCard =
        ticket.needs_id_card && person.idCard
          ? await upload(person.idCard, "tedx-id-cards")
          : null;
      attendees.push({
        registration: hold.seats[index].id,
        name: person.name,
        phone: person.phone,
        food_pref: person.food,
        fasting: person.fasting,
        details: Object.fromEntries(
          ticket.fields
            .filter((field) => person.details[field.key]?.trim())
            .map((field) => [
              field.key,
              field.type === "year"
                ? Number(person.details[field.key])
                : person.details[field.key],
            ]),
        ),
        id_card_path: idCard?.path ?? null,
      });
    }
    const { data, error } = await tedxSchema().rpc("submit_booking", {
      booking: hold.booking,
      attendees,
      payment_utr: utr,
      payment_receipt_path: receiptFile.path,
      payment_receipt_sha256: receiptFile.checksum,
    });
    if (error) throw error;
    const result = data?.[0]?.registration_status ?? "registered";
    const firstNew = hold.seats[0].id;
    const count = people.length;
    const loaded = await loadPasses().catch(() => passes);
    const hasQr = loaded.some(
      (pass) => pass.id === firstNew && pass.ticket_code,
    );
    setPasses(loaded);
    setHold(null);
    setShowForm(false);
    setPeople([newPerson(1)]);
    setReceipt(null);
    setUtr("");
    uploads.current.clear();
    announceTicket();
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (result === "registered")
      toast.success(count > 1 ? `${count} tickets booked` : "Ticket booked", {
        description: hasQr
          ? "Your QR code is ready."
          : "Your QR code will be ready before the event.",
        action: hasQr
          ? { label: "View", onClick: () => showTickets(firstNew) }
          : undefined,
      });
    else
      toast.warning("Registration not confirmed", {
        description: "The seats filled up. The team will contact you.",
      });
  }

  async function clearForm() {
    if (busy) return;
    if (
      hold &&
      !window.confirm(
        "Clear the form and give up your held seats? Don’t do this if you have already paid.",
      )
    )
      return;
    setBusy(true);
    const { error } = hold
      ? await tedxSchema().rpc("release_seats")
      : { error: null };
    setBusy(false);
    if (error) {
      toast.error("Form not cleared", { description: error.message });
      return;
    }
    uploads.current.clear();
    setHold(null);
    setChanging(false);
    setReceipt(null);
    setUtr("");
    setMessage("");
    setPeople([
      newPerson(Math.max(...people.map((person) => person.key)) + 1),
    ]);
    toast.success("Form cleared");
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (hasRepeatedName()) {
      toast.error("Each ticket needs a different person’s name");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await (paying ? register() : reserve());
    } catch (cause) {
      toast.error(paying ? "Registration failed" : "Seats could not be held", {
        description: errorText(cause, "Something went wrong. Please try again."),
      });
    } finally {
      setBusy(false);
    }
  }

  function bookedTickets() {
    return (
      <section aria-label="Your tickets" className="my-7">
        <ul className="flex flex-wrap justify-center gap-4">
          {booked.map((pass) => {
            const details = (
              <>
                <span className="relative grid w-20 shrink-0 place-items-center border-r-2 border-dashed border-page bg-[#b90020] py-5 text-center text-white before:absolute before:-top-2.5 before:-right-[11px] before:size-5 before:rounded-full before:bg-page after:absolute after:-right-[11px] after:-bottom-2.5 after:size-5 after:rounded-full after:bg-page">
                  <LuTicket aria-hidden="true" size={34} />
                </span>
                <span className="grid min-w-0 flex-1 gap-1 py-5 pr-4 pl-6 wrap-anywhere">
                  <span className="text-[13px] text-ash">
                    {pass.event_name}
                  </span>
                  <strong className="text-[20px]">{pass.name}</strong>
                  <span className="text-mist">{pass.ticket_label}</span>
                  <span className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-[13px]">
                    <span className="text-ash">
                      {pass.ticket_code ?? releaseText(pass)}
                    </span>
                    {pass.ticket_code && (
                      <span className="text-rose">View QR</span>
                    )}
                  </span>
                </span>
              </>
            );
            return (
              <li
                className="w-full md:w-[calc((100%-16px)/2)] xl:w-[calc((100%-32px)/3)]"
                key={pass.id}
              >
                {pass.ticket_code ? (
                  <button
                    aria-label={`View ticket for ${pass.name}`}
                    className={`${ticketCard} transition-[border-color,background-color] duration-150 hover:border-tedx hover:bg-[#221c1d] active:bg-[#0b0909]`}
                    onClick={() => showTickets(pass.id)}
                    type="button"
                  >
                    {details}
                  </button>
                ) : (
                  <div className={ticketCard}>{details}</div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  function payment() {
    const minutes = Math.floor(timeLeft / 60);
    const seconds = String(timeLeft % 60).padStart(2, "0");
    const seats = people.length > 1 ? "seats are" : "seat is";
    return (
      <>
        <h2 className="mt-2 mb-5 text-[30px] font-bold" ref={scrollHere}>
          Payment
        </h2>
        <p
          className="mb-[22px] flex items-center justify-between gap-4 border border-[#333] px-[18px] py-[15px] text-[#d4cece] max-[520px]:flex-col max-[520px]:items-start"
          role="timer"
        >
          {timeLeft > 0
            ? `Your ${seats} held for ${minutes}:${seconds}`
            : "Your hold has ended. If you have already paid, you can still register."}
        </p>
        <p className="my-4">
          Amount: <strong>₹{total}</strong>
          {people.length > 1 && ` for ${people.length} tickets, in one payment`}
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
          <FileField
            file={receipt}
            label="Payment screenshot"
            onChange={setReceipt}
            required
          />
        </label>
        {/* <label className={labelText}>
          UTR (optional)
          <input
            className={input}
            onChange={(event) => setUtr(event.target.value)}
            value={utr}
          />
        </label> */}
      </>
    );
  }

  function bookingForm() {
    return (
      <form
        className="mt-6.5 grid w-full gap-4.25 max-w-3xl"
        onSubmit={onSubmit}
      >
        {people.map((person) => (
          <TicketForm
            email={user?.email ?? ""}
            key={person.key}
            locked={paying}
            onChange={(changes) => changePerson(person.key, changes)}
            onRemove={
              people.length > 1 && !paying
                ? () =>
                    setPeople(people.filter((item) => item.key !== person.key))
                : undefined
            }
            person={person}
            priceOf={priceOf}
            salesClosed={salesClosed}
            ticket={ticketOf(person)}
            tickets={tickets}
          />
        ))}
        {!paying && people.length < canAdd && (
          <button
            className={`${secondaryButton} justify-self-end`}
            onClick={addPerson}
            type="button"
          >
            <LuUserPlus aria-hidden="true" size={18} />
            Add more tickets
          </button>
        )}
        {!paying && people.length >= canAdd && mostTickets > 1 && (
          <p className="text-ash">
            One account can have up to {mostTickets} tickets.
          </p>
        )}
        {paying && payment()}
        {!paying && total === undefined && (
          <p className="my-4">
            {salesClosed
              ? "Ticket sales are closed."
              : "Registration isn’t open yet."}
          </p>
        )}
        {!paying && total !== undefined && (
          <p className="flex items-baseline justify-between gap-4 border-t border-edge pt-4">
            <span>
              Total for {people.length}{" "}
              {people.length > 1 ? "tickets" : "ticket"}
            </span>
            <strong className="text-[24px]">₹{total}</strong>
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <button
            className={primaryButton}
            disabled={busy || total === undefined}
          >
            {!busy && !paying && <LuWallet aria-hidden="true" size={18} />}
            {busy
              ? "Please wait…"
              : paying
                ? "Register"
                : "Continue to payment"}
          </button>
          {paying && (
            <button
              className={secondaryButton}
              disabled={busy}
              onClick={() => setChanging(true)}
              type="button"
            >
              Change tickets
            </button>
          )}
          <button
            className={secondaryButton}
            disabled={busy}
            onClick={() => void clearForm()}
            type="button"
          >
            <LuEraser aria-hidden="true" size={18} />
            Clear form
          </button>
        </div>
      </form>
    );
  }

  function body() {
    if (loading || ticketsLoading || (user && restoredFor !== user.id))
      return (
        <p className="my-4" role="status">
          Loading…
        </p>
      );
    if (!user && ticketsFailed)
      return (
        <p className="my-4" role="alert">
          Tickets could not be loaded.
        </p>
      );
    if (!user) {
      return (
        <div className="my-7 grid gap-7">
          <TypeTiles
            chosen={tickets.length ? ticketOf(people[0]).id : undefined}
            group="ticket-type"
            legend="I am"
            onChoose={(ticketId) => changePerson(people[0].key, { ticketId })}
            priceOf={priceOf}
            salesClosed={salesClosed}
            tickets={tickets}
          />
          <div className={card}>
            <p className="my-4">Sign in with Google to register.</p>
            <GoogleSignIn />
          </div>
        </div>
      );
    }
    return (
      <>
        {booked.length > 0 && bookedTickets()}
        {refundDue || blocked ? (
          <div className={card}>
            <p className="my-4">
              {blocked
                ? "This account can’t register. Please contact the team."
                : "The seats filled up before your payment arrived. The team will contact you about a refund."}
            </p>
          </div>
        ) : ticketsFailed ? (
          <p className="my-4" role="alert">
            Tickets could not be loaded.
          </p>
        ) : tickets.length === 0 ? (
          <p className="my-4">No tickets are available right now.</p>
        ) : canAdd <= 0 ? (
          <p className="my-4">
            You have booked all {mostTickets} tickets one account can have.
          </p>
        ) : (
          <>
            {booked.length > 0 && (
              <div
                className="mt-10 flex scroll-mt-6 justify-center"
                ref={
                  showForm && searchParams.has("ticket") ? scrollHere : undefined
                }
              >
                <button
                  aria-controls="booking-form"
                  aria-expanded={showForm}
                  className={primaryButton}
                  onClick={() => setShowForm(!showForm)}
                  type="button"
                >
                  <LuTicketPlus aria-hidden="true" size={19} />
                  Buy more tickets
                </button>
              </div>
            )}
            <div
              className="flex flex-col items-center justify-center"
              hidden={booked.length > 0 && !showForm}
              id="booking-form"
            >
              {bookingForm()}
            </div>
          </>
        )}
      </>
    );
  }

  return (
    <PortalShell title={booked.length > 0 ? "Your tickets" : "Register"}>
      {body()}
      {message && (
        <p className="my-4 text-[#ff7d8d]" role="alert">
          {message}
        </p>
      )}
    </PortalShell>
  );
}
