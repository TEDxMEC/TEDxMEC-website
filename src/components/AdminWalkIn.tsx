"use client";

import { useEffect, useState } from "react";
import {
  AdminDrawer,
  AdminNotice,
  AdminRow,
  adminButton,
  adminInput,
} from "@/components/AdminPrimitives";
import {
  compressUpload,
  openPhase,
  type SalePhase,
  type TicketType,
} from "@/lib/registration";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

export function AdminWalkIn({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const [types, setTypes] = useState<TicketType[]>([]);
  const [phases, setPhases] = useState<SalePhase[]>([]);
  const [message, setMessage] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState("");
  const [idCard, setIdCard] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const [typeResult, phaseResult] = await Promise.all([
        tedxSchema()
          .from("ticket_types")
          .select("id,label,fields,needs_id_card,prices,active,sort_order")
          .eq("active", true)
          .order("sort_order"),
        tedxSchema()
          .from("sale_phases")
          .select("id,name,opens_at,closes_at,max_limit,force_closed"),
      ]);
      if (!active) return;
      const error = typeResult.error ?? phaseResult.error;
      if (error) return setMessage(error.message);
      setTypes((typeResult.data ?? []) as TicketType[]);
      setPhases((phaseResult.data ?? []) as SalePhase[]);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const selectedType = types.find((ticket) => ticket.id === ticketId);
  const phase = openPhase(phases);

  async function addWalkIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedType) return setMessage("Choose a ticket type.");
    setBusy(true);
    let idCardPath: string | null = null;
    if (selectedType.needs_id_card) {
      if (!idCard) {
        setBusy(false);
        return setMessage("This ticket type requires an ID card image.");
      }
      try {
        const { data, error } = await supabaseBrowser().auth.getUser();
        if (error || !data.user)
          throw error ?? new Error("Admin account is unavailable");
        const packed = await compressUpload(idCard);
        idCardPath = `${data.user.id}/${crypto.randomUUID()}${packed.type === "image/webp" ? ".webp" : packed.type === "image/png" ? ".png" : ".jpg"}`;
        const uploadResult = await supabaseBrowser()
          .storage.from("tedx-id-cards")
          .upload(idCardPath, packed, {
            contentType: packed.type,
            upsert: false,
          });
        if (uploadResult.error) throw uploadResult.error;
      } catch (cause) {
        setBusy(false);
        return setMessage(
          cause instanceof Error ? cause.message : "ID card upload failed",
        );
      }
    }
    const result = await tedxSchema().rpc(
      "admin_add_registration",
      {
        attendee_name: name,
        attendee_email: email,
        attendee_phone: phone || null,
        ticket_type: selectedType.id,
        attendee_amount: Number(amount),
        attendee_details: Object.fromEntries(
          Object.entries(details)
            .filter(([, value]) => value.trim() !== "")
            .map(([key, value]) => [
              key,
              selectedType.fields.find((field) => field.key === key)?.type ===
              "year"
                ? Number(value)
                : value,
            ]),
        ),
        attendee_id_card_path: idCardPath,
      },
    );
    setBusy(false);
    if (result.error) return setMessage(result.error.message);
    await onAdded();
    onClose();
  }

  return (
    <AdminDrawer onClose={onClose} title="Add registration">
      <form className="flex flex-1 flex-col" onSubmit={addWalkIn}>
        <AdminNotice>{message}</AdminNotice>
        <AdminRow label="Ticket type">
          <select
            className={adminInput}
            onChange={(event) => {
              const next = types.find(
                (ticket) => ticket.id === event.target.value,
              );
              setTicketId(event.target.value);
              setAmount(String((phase && next?.prices[phase.id]) ?? ""));
              setDetails({});
              setIdCard(null);
            }}
            required
            value={ticketId}
          >
            <option value="">Choose</option>
            {types.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </AdminRow>
        {selectedType && (
          <>
            <AdminRow label="Name">
              <input
                className={adminInput}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </AdminRow>
            <AdminRow label="Email">
              <input
                className={adminInput}
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </AdminRow>
            <AdminRow hint="Optional" label="Phone">
              <input
                className={adminInput}
                onChange={(event) => setPhone(event.target.value)}
                value={phone}
              />
            </AdminRow>
            <AdminRow hint="Use 0 for free entry" label="Amount (₹)">
              <input
                className={adminInput}
                max={1000000}
                min={0}
                onChange={(event) => setAmount(event.target.value)}
                required
                step="0.01"
                type="number"
                value={amount}
              />
            </AdminRow>
            {selectedType.fields.map((field) => (
              <AdminRow
                hint={field.required ? undefined : "Optional"}
                key={field.key}
                label={field.label}
              >
                {field.type === "select" ? (
                  <select
                    className={adminInput}
                    onChange={(event) =>
                      setDetails({
                        ...details,
                        [field.key]: event.target.value,
                      })
                    }
                    required={field.required}
                    value={details[field.key] ?? ""}
                  >
                    <option value="">Choose</option>
                    {field.options?.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    className={adminInput}
                    max={field.max}
                    min={field.min}
                    onChange={(event) =>
                      setDetails({
                        ...details,
                        [field.key]: event.target.value,
                      })
                    }
                    required={field.required}
                    type={field.type === "year" ? "number" : "text"}
                    value={details[field.key] ?? ""}
                  />
                )}
              </AdminRow>
            ))}
            {selectedType.needs_id_card && (
              <AdminRow hint="Image up to 500 KB" label="ID card">
                <input
                  accept="image/jpeg,image/png,image/webp"
                  className={`${adminInput} py-1.5 text-xs`}
                  onChange={(event) =>
                    setIdCard(event.target.files?.[0] ?? null)
                  }
                  required
                  type="file"
                />
              </AdminRow>
            )}
          </>
        )}
        <footer className="mt-auto flex items-center justify-between gap-3 border-t border-line px-5 py-3">
          <span className="text-xs text-fg-muted">
            Works even when sales are closed. Uses one seat.
          </span>
          <button
            className={adminButton}
            disabled={busy || !selectedType}
          >
            {busy ? "Adding…" : "Add registration"}
          </button>
        </footer>
      </form>
    </AdminDrawer>
  );
}
