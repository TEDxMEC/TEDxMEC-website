"use client";

import { useEffect, useRef, useState } from "react";
import {
  LuCalendarClock,
  LuCloudUpload,
  LuSettings,
  LuTicket,
  LuTrash2,
} from "react-icons/lu";
import { Checkbox } from "@/components/Checkbox";
import { FileField } from "@/components/FileField";
import { toast } from "@/lib/toast";
import AdminShell from "@/components/admin/AdminShell";
import { AdminDatePicker } from "@/components/admin/AdminDatePicker";
import { AdminGoogleBackup } from "@/components/admin/AdminGoogleBackup";
import {
  compressUpload,
  type SalePhase,
  type TicketType,
} from "@/lib/registration";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import {
  AdminBadge,
  AdminNotice,
  AdminRow,
  adminButton,
  adminCard,
  adminDangerButton,
  adminInput,
  adminSecondaryButton,
  adminTextarea,
} from "@/components/admin/AdminPrimitives";

type Settings = {
  event_name: string;
  venue: string | null;
  starts_at: string | null;
  capacity: number;
  hold_minutes: number;
  upi_id: string | null;
  payee_name: string | null;
  payment_qr_path: string | null;
  tickets_release_at: string | null;
  certificates_release_at: string | null;
  max_tickets: number;
};

type EditableTicket = TicketType & {
  fieldsText: string;
  prices: Record<string, number>;
};

const sections = [
  { label: "General", icon: LuSettings },
  { label: "Sale phases", icon: LuCalendarClock },
  { label: "Ticket types", icon: LuTicket },
  { label: "Google backup", icon: LuCloudUpload },
];

export default function AdminSettings() {
  const [settings, setSettings] = useState<Settings | null>(() =>
    recall("settings.general", null),
  );
  const [tickets, setTickets] = useState<EditableTicket[]>(() =>
    recall("settings.tickets", []),
  );
  const [phases, setPhases] = useState<SalePhase[]>(() =>
    recall("settings.phases", []),
  );
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!isRemembered("settings.general"));
  const [phaseName, setPhaseName] = useState("");
  const [phaseOpens, setPhaseOpens] = useState<string | null>(null);
  const [phaseCloses, setPhaseCloses] = useState<string | null>(null);
  const [phaseLimit, setPhaseLimit] = useState("200");
  const [newLabel, setNewLabel] = useState("");
  const [newFields, setNewFields] = useState("[]");
  const [newNeedsId, setNewNeedsId] = useState(false);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState("General");
  const edited = useRef(false);

  async function refresh(keepEdits = false) {
    const db = tedxSchema();
    const [settingsResult, typesResult, phasesResult] = await Promise.all([
      db
        .from("settings")
        .select(
          "event_name,venue,starts_at,capacity,hold_minutes,upi_id,payee_name,payment_qr_path,tickets_release_at,certificates_release_at,max_tickets",
        )
        .eq("singleton", true)
        .single(),
      db
        .from("ticket_types")
        .select("id,label,fields,needs_id_card,prices,active,sort_order")
        .order("sort_order"),
      db
        .from("sale_phases")
        .select("id,name,opens_at,closes_at,max_limit,force_closed")
        .order("opens_at"),
    ]);
    setLoading(false);
    const error =
      settingsResult.error ?? typesResult.error ?? phasesResult.error;
    if (error) return setMessage(error.message);
    if (keepEdits && edited.current) return;
    setSettings(
      remember("settings.general", settingsResult.data as Settings),
    );
    setTickets(
      remember(
        "settings.tickets",
        (typesResult.data ?? []).map((ticket) => ({
          ...ticket,
          fieldsText: JSON.stringify(ticket.fields, null, 2),
        })) as EditableTicket[],
      ),
    );
    setPhases(
      remember("settings.phases", (phasesResult.data ?? []) as SalePhase[]),
    );
    edited.current = false;
    setMessage("");
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh(true);
    }
    void load();
    const stops = ["settings", "ticket_types", "sale_phases"].map((table) =>
      watchTedxTable(table, () => {
        if (!edited.current) void refresh(true);
      }),
    );
    return () => {
      active = false;
      stops.forEach((stop) => stop());
    };
  }, []);

  async function saveSettings() {
    if (!settings) return;
    setBusy(true);
    const { error } = await tedxSchema()
      .from("settings")
      .update({
        event_name: settings.event_name,
        venue: settings.venue || null,
        starts_at: settings.starts_at || null,
        capacity: Number(settings.capacity),
        hold_minutes: Number(settings.hold_minutes),
        max_tickets: Number(settings.max_tickets),
        upi_id: settings.upi_id || null,
        payee_name: settings.payee_name || null,
        payment_qr_path: settings.payment_qr_path || null,
        tickets_release_at: settings.tickets_release_at || null,
        certificates_release_at: settings.certificates_release_at || null,
      })
      .eq("singleton", true);
    setBusy(false);
    if (!error) {
      edited.current = false;
      remember("settings.general", settings);
    }
    toast.result(error, "Settings saved", "Settings not saved");
  }

  async function uploadQr(file: File | undefined) {
    if (!file || !settings) return;
    setBusy(true);
    try {
      const packed = await compressUpload(file);
      const path = `payment-qr/${crypto.randomUUID()}${packed.type === "image/webp" ? ".webp" : packed.type === "image/png" ? ".png" : ".jpg"}`;
      const { error } = await supabaseBrowser()
        .storage.from("tedx-assets")
        .upload(path, packed, { contentType: packed.type, upsert: false });
      if (error) throw error;
      edited.current = true;
      setSettings({ ...settings, payment_qr_path: path });
      toast.success("Payment QR uploaded", {
        description: "Save settings to publish it.",
      });
    } catch (cause) {
      toast.error("QR upload failed", {
        description: cause instanceof Error ? cause.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function saveTicket(ticket: EditableTicket) {
    try {
      const fields = JSON.parse(ticket.fieldsText);
      if (!Array.isArray(fields))
        throw new Error("Ticket fields must be a JSON array");
      const { error } = await tedxSchema()
        .from("ticket_types")
        .update({
          label: ticket.label,
          fields,
          needs_id_card: ticket.needs_id_card,
          prices: ticket.prices,
          active: ticket.active,
          sort_order: ticket.sort_order,
        })
        .eq("id", ticket.id);
      if (!error) await refresh();
      toast.result(error, "Ticket type saved", "Ticket type not saved");
    } catch (cause) {
      toast.error("Ticket type not saved", {
        description:
          cause instanceof Error
            ? cause.message
            : "Ticket fields are invalid JSON",
      });
    }
  }

  async function createTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const fields = JSON.parse(newFields);
      if (!Array.isArray(fields))
        throw new Error("Ticket fields must be a JSON array");
      const { error } = await tedxSchema()
        .from("ticket_types")
        .insert({
          label: newLabel,
          fields,
          needs_id_card: newNeedsId,
          prices: {},
          active: true,
          sort_order: tickets.length * 10 + 10,
        });
      if (!error) {
        setNewLabel("");
        setNewFields("[]");
        setNewNeedsId(false);
        await refresh();
      }
      toast.result(error, "Ticket type added", "Ticket type not added");
    } catch (cause) {
      toast.error("Ticket type not saved", {
        description:
          cause instanceof Error
            ? cause.message
            : "Ticket fields are invalid JSON",
      });
    }
  }

  async function createPhase(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phaseOpens || !phaseCloses)
      return void toast.error("Pick when the phase opens and closes");
    if (new Date(phaseOpens).getTime() < Date.now() - 60000)
      return void toast.error("The opening time has passed", {
        description: "Pick a later time.",
      });
    if (new Date(phaseCloses) <= new Date(phaseOpens))
      return void toast.error("The closing time must be after the opening time");
    const { error } = await tedxSchema()
      .from("sale_phases")
      .insert({
        name: phaseName,
        opens_at: phaseOpens,
        closes_at: phaseCloses,
        max_limit: Number(phaseLimit),
      });
    if (!error) {
      setPhaseName("");
      setPhaseOpens(null);
      setPhaseCloses(null);
      await refresh();
    }
    if (error)
      toast.error("Sale phase not added", { description: error.message });
    else
      toast.success("Sale phase added", {
        description:
          "Set ticket prices for this phase before opening registration.",
      });
  }

  async function deletePhase(phase: SalePhase) {
    if (
      !window.confirm(
        `Delete ${phase.name} and its ticket prices? Tickets already booked in it stay. This cannot be undone.`,
      )
    )
      return;
    setBusy(true);
    const { error } = await tedxSchema().rpc("delete_sale_phase", {
      phase: phase.id,
    });
    if (!error) await refresh();
    setBusy(false);
    toast.result(error, `${phase.name} deleted`, "Sale phase not deleted");
  }

  async function savePhase(phase: SalePhase) {
    if (new Date(phase.closes_at) <= new Date(phase.opens_at))
      return void toast.error("The closing time must be after the opening time");
    const { error } = await tedxSchema()
      .from("sale_phases")
      .update({
        name: phase.name,
        opens_at: phase.opens_at,
        closes_at: phase.closes_at,
        max_limit: phase.max_limit,
        force_closed: phase.force_closed,
      })
      .eq("id", phase.id);
    if (!error) edited.current = false;
    toast.result(error, "Sale phase updated", "Sale phase not updated");
  }

  function editSettings(changes: Partial<Settings>) {
    edited.current = true;
    if (settings) setSettings({ ...settings, ...changes });
  }

  function editPhase(id: string, changes: Partial<SalePhase>) {
    edited.current = true;
    setPhases(
      phases.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }

  function editTicket(id: string, changes: Partial<EditableTicket>) {
    setTickets(
      tickets.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }

  function editPrice(ticket: EditableTicket, phaseId: string, value: string) {
    const prices = { ...ticket.prices };
    if (value === "") delete prices[phaseId];
    else prices[phaseId] = Number(value);
    editTicket(ticket.id, { prices });
  }

  const saveBar = (
    <div className="mt-4 flex justify-end">
      <button className={adminButton} disabled={busy}>
        {busy ? "Saving…" : "Save settings"}
      </button>
    </div>
  );

  return (
    <AdminShell
      loading={loading}
      panel={{
        title: "Settings",
        items: sections.map((item) => ({
          ...item,
          active: section === item.label,
          onSelect: () => setSection(item.label),
        })),
      }}
    >
      <AdminNotice>{message}</AdminNotice>
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        onChangeCapture={() => {
          if (section !== "Google backup") edited.current = true;
        }}
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
          <h1 className="mb-8 font-title text-2xl font-medium">{section}</h1>

          {section === "Google backup" && <AdminGoogleBackup />}

          {section === "General" && settings && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void saveSettings();
              }}
            >
              <h2 className="mb-3 mt-8 text-sm font-medium first:mt-0">
                Event
              </h2>
              <div className={adminCard}>
                <AdminRow label="Event name">
                  <input
                    className={adminInput}
                    required
                    onChange={(event) =>
                      editSettings({ event_name: event.target.value })
                    }
                    value={settings.event_name}
                  />
                </AdminRow>
                <AdminRow hint="Leave empty until confirmed" label="Venue">
                  <input
                    className={adminInput}
                    onChange={(event) =>
                      editSettings({ venue: event.target.value })
                    }
                    value={settings.venue ?? ""}
                  />
                </AdminRow>
                <AdminRow
                  hint="Leave empty until confirmed"
                  label="Event starts"
                >
                  <AdminDatePicker
                    label="Event starts"
                    onChange={(starts_at) => editSettings({ starts_at })}
                    optional
                    value={settings.starts_at}
                  />
                </AdminRow>
                <AdminRow
                  hint="QR tickets stay hidden until this time. Leave empty to keep them hidden"
                  label="QR Ticket release"
                >
                  <AdminDatePicker
                    label="QR Ticket release"
                    onChange={(tickets_release_at) =>
                      editSettings({ tickets_release_at })
                    }
                    optional
                    value={settings.tickets_release_at}
                  />
                </AdminRow>
                <AdminRow label="Certificate release">
                  <AdminDatePicker
                    label="Certificate release"
                    onChange={(certificates_release_at) => editSettings({ certificates_release_at })}
                    optional
                    value={settings.certificates_release_at}
                  />
                </AdminRow>
              </div>
              <h2 className="mb-3 mt-8 text-sm font-medium first:mt-0">
                Seats
              </h2>
              <div className={adminCard}>
                <AdminRow hint="Total seats for the event" label="Capacity">
                  <input
                    className={adminInput}
                    min="1"
                    type="number"
                    onChange={(event) =>
                      editSettings({ capacity: Number(event.target.value) })
                    }
                    value={settings.capacity}
                  />
                </AdminRow>
                <AdminRow
                  hint="Minutes a seat stays reserved during payment"
                  label="Seat hold"
                >
                  <input
                    className={adminInput}
                    max="60"
                    min="1"
                    type="number"
                    onChange={(event) =>
                      editSettings({ hold_minutes: Number(event.target.value) })
                    }
                    value={settings.hold_minutes}
                  />
                </AdminRow>
                <AdminRow
                  hint="Most tickets one account can book"
                  label="Tickets per account"
                >
                  <input
                    className={adminInput}
                    max="20"
                    min="1"
                    type="number"
                    onChange={(event) =>
                      editSettings({ max_tickets: Number(event.target.value) })
                    }
                    value={settings.max_tickets}
                  />
                </AdminRow>
              </div>
              <h2 className="mb-3 mt-8 text-sm font-medium first:mt-0">
                Payment
              </h2>
              <div className={adminCard}>
                <AdminRow label="UPI ID">
                  <input
                    className={adminInput}
                    onChange={(event) =>
                      editSettings({ upi_id: event.target.value })
                    }
                    value={settings.upi_id ?? ""}
                  />
                </AdminRow>
                <AdminRow label="Payee name">
                  <input
                    className={adminInput}
                    onChange={(event) =>
                      editSettings({ payee_name: event.target.value })
                    }
                    value={settings.payee_name ?? ""}
                  />
                </AdminRow>
                <AdminRow
                  hint="Buyers scan this to pay"
                  label="Payment QR image"
                >
                  <FileField
                    currentUrl={
                      settings.payment_qr_path
                        ? supabaseBrowser()
                            .storage.from("tedx-assets")
                            .getPublicUrl(settings.payment_qr_path).data
                            .publicUrl
                        : undefined
                    }
                    disabled={busy}
                    file={null}
                    label="Payment QR image"
                    onChange={(file) => void uploadQr(file ?? undefined)}
                  />
                </AdminRow>
              </div>
              {saveBar}
            </form>
          )}

          {section === "Sale phases" && (
            <div className="space-y-6">
              {phases.map((phase) => (
                <form
                  className={adminCard}
                  key={phase.id}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void savePhase(phase);
                  }}
                >
                  <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
                    <h2 className="font-medium">{phase.name}</h2>
                    {phase.force_closed && (
                      <AdminBadge tone="warning">Closed</AdminBadge>
                    )}
                  </div>
                  <AdminRow label="Name">
                    <input
                      className={adminInput}
                      onChange={(event) =>
                        editPhase(phase.id, { name: event.target.value })
                      }
                      required
                      value={phase.name}
                    />
                  </AdminRow>
                  <AdminRow label="Opens">
                    <AdminDatePicker
                      label={`${phase.name} opens`}
                      onChange={(opens_at) =>
                        opens_at && editPhase(phase.id, { opens_at })
                      }
                      value={phase.opens_at}
                    />
                  </AdminRow>
                  <AdminRow label="Closes">
                    <AdminDatePicker
                      after={phase.opens_at}
                      label={`${phase.name} closes`}
                      onChange={(closes_at) =>
                        closes_at && editPhase(phase.id, { closes_at })
                      }
                      value={phase.closes_at}
                    />
                  </AdminRow>
                  <AdminRow label="Maximum registrations">
                    <input
                      className={adminInput}
                      min="1"
                      onChange={(event) =>
                        editPhase(phase.id, {
                          max_limit: Number(event.target.value),
                        })
                      }
                      type="number"
                      value={phase.max_limit}
                    />
                  </AdminRow>
                  <AdminRow
                    hint="Stops sales in this phase immediately"
                    label="Force closed"
                  >
                    <Checkbox
                      checked={phase.force_closed}
                      onChange={(event) =>
                        editPhase(phase.id, {
                          force_closed: event.target.checked,
                        })
                      }
                    />
                  </AdminRow>
                  <footer className="flex justify-between gap-3 border-t border-line px-5 py-3">
                    <button
                      className={adminDangerButton}
                      disabled={busy}
                      onClick={() => void deletePhase(phase)}
                      type="button"
                    >
                      <LuTrash2 aria-hidden="true" size={14} />
                      Delete phase
                    </button>
                    <button className={adminSecondaryButton}>Save phase</button>
                  </footer>
                </form>
              ))}
              <form className={adminCard} onSubmit={createPhase}>
                <h2 className="border-b border-line px-5 py-3 font-medium">
                  New sale phase
                </h2>
                <AdminRow label="Name">
                  <input
                    className={adminInput}
                    onChange={(event) => setPhaseName(event.target.value)}
                    required
                    value={phaseName}
                  />
                </AdminRow>
                <AdminRow label="Opens">
                  <AdminDatePicker
                    label="Opens"
                    onChange={setPhaseOpens}
                    value={phaseOpens}
                  />
                </AdminRow>
                <AdminRow label="Closes">
                  <AdminDatePicker
                    after={phaseOpens}
                    label="Closes"
                    onChange={setPhaseCloses}
                    value={phaseCloses}
                  />
                </AdminRow>
                <AdminRow label="Maximum registrations">
                  <input
                    className={adminInput}
                    min="1"
                    onChange={(event) => setPhaseLimit(event.target.value)}
                    required
                    type="number"
                    value={phaseLimit}
                  />
                </AdminRow>
                <footer className="flex justify-end border-t border-line px-5 py-3">
                  <button className={adminButton}>Add phase</button>
                </footer>
              </form>
            </div>
          )}

          {section === "Ticket types" && (
            <div className="space-y-6">
              {tickets.map((ticket) => (
                <form
                  className={adminCard}
                  key={ticket.id}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveTicket(ticket);
                  }}
                >
                  <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
                    <h2 className="font-medium">{ticket.label}</h2>
                    <AdminBadge tone={ticket.active ? "success" : "neutral"}>
                      {ticket.active ? "Active" : "Inactive"}
                    </AdminBadge>
                  </div>
                  <AdminRow label="Label">
                    <input
                      className={adminInput}
                      onChange={(event) =>
                        editTicket(ticket.id, { label: event.target.value })
                      }
                      required
                      value={ticket.label}
                    />
                  </AdminRow>
                  {phases.map((phase) => (
                    <AdminRow
                      hint="Leave empty to stop sales in this phase"
                      key={phase.id}
                      label={`Price for ${phase.name}`}
                    >
                      <input
                        className={adminInput}
                        min="0"
                        onChange={(event) =>
                          editPrice(ticket, phase.id, event.target.value)
                        }
                        step="0.01"
                        type="number"
                        value={ticket.prices[phase.id] ?? ""}
                      />
                    </AdminRow>
                  ))}
                  <AdminRow label="Requires ID card">
                    <Checkbox
                      checked={ticket.needs_id_card}
                      onChange={(event) =>
                        editTicket(ticket.id, {
                          needs_id_card: event.target.checked,
                        })
                      }
                    />
                  </AdminRow>
                  <AdminRow label="Active">
                    <Checkbox
                      checked={ticket.active}
                      onChange={(event) =>
                        editTicket(ticket.id, { active: event.target.checked })
                      }
                    />
                  </AdminRow>
                  <AdminRow hint="JSON list of form fields" label="Fields">
                    <textarea
                      className={adminTextarea}
                      onChange={(event) =>
                        editTicket(ticket.id, {
                          fieldsText: event.target.value,
                        })
                      }
                      rows={7}
                      value={ticket.fieldsText}
                    />
                  </AdminRow>
                  <footer className="flex justify-end border-t border-line px-5 py-3">
                    <button className={adminSecondaryButton}>
                      Save ticket type
                    </button>
                  </footer>
                </form>
              ))}
              <form className={adminCard} onSubmit={createTicket}>
                <h2 className="border-b border-line px-5 py-3 font-medium">
                  New ticket type
                </h2>
                <AdminRow label="Label">
                  <input
                    className={adminInput}
                    onChange={(event) => setNewLabel(event.target.value)}
                    required
                    value={newLabel}
                  />
                </AdminRow>
                <AdminRow label="Requires ID card">
                  <Checkbox
                    checked={newNeedsId}
                    onChange={(event) => setNewNeedsId(event.target.checked)}
                  />
                </AdminRow>
                <AdminRow hint="JSON list of form fields" label="Fields">
                  <textarea
                    className={adminTextarea}
                    onChange={(event) => setNewFields(event.target.value)}
                    rows={6}
                    value={newFields}
                  />
                </AdminRow>
                <footer className="flex justify-end border-t border-line px-5 py-3">
                  <button className={adminButton}>Add ticket type</button>
                </footer>
              </form>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
