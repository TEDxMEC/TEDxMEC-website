import { Dropdown } from "@/components/Dropdown";
import { fileInput, input, inputLook, labelText } from "@/components/styles";
import type { TicketType } from "@/lib/registration";

export type Person = {
  key: number;
  ticketId: string;
  name: string;
  phone: string;
  food: string;
  fasting: boolean;
  details: Record<string, string>;
  idCard: File | null;
};

export const imageTypes = "image/jpeg,image/png,image/webp";

export function TypeTiles({
  legend,
  group,
  tickets,
  chosen,
  locked = false,
  priceOf,
  onChoose,
}: {
  legend: string;
  group: string;
  tickets: TicketType[];
  chosen?: string;
  locked?: boolean;
  priceOf: (ticket: TicketType) => number | undefined;
  onChoose: (id: string) => void;
}) {
  return (
    <fieldset className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5">
      <legend className="mb-3 text-[#e4dfdf]">{legend}</legend>
      {tickets.map((ticket) => {
        const price = priceOf(ticket);
        return (
          <label
            className="grid cursor-pointer gap-2 rounded-lg border border-edge-strong bg-card px-3.5 py-[22px] text-center text-cream transition-[background-color,border-color] duration-150 hover:bg-[#221c1d] active:bg-[#0b0909] has-checked:border-tedx has-checked:bg-[#2a0d14] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-rose has-disabled:cursor-not-allowed not-has-checked:has-disabled:opacity-45"
            key={ticket.id}
          >
            <input
              checked={ticket.id === chosen}
              className="pointer-events-none absolute opacity-0"
              disabled={locked}
              name={group}
              onChange={() => onChoose(ticket.id)}
              type="radio"
              value={ticket.id}
            />
            <strong className="text-[20px]">{ticket.label}</strong>
            <span className="font-bold text-rose">
              {price === undefined
                ? "Price coming soon"
                : `₹${Number(price)}`}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function TicketForm({
  number,
  person,
  tickets,
  ticket,
  locked,
  priceOf,
  onChange,
  onRemove,
}: {
  number: number;
  person: Person;
  tickets: TicketType[];
  ticket: TicketType;
  locked: boolean;
  priceOf: (ticket: TicketType) => number | undefined;
  onChange: (changes: Partial<Person>) => void;
  onRemove?: () => void;
}) {
  function setDetail(key: string, value: string) {
    onChange({ details: { ...person.details, [key]: value } });
  }

  return (
    <section
      aria-label={`Ticket ${number}`}
      className="grid gap-[17px] rounded-[10px] border border-edge-strong p-6 max-[520px]:p-4"
    >
      <header className="flex min-h-11 items-center justify-between gap-4">
        <h3 className="text-[22px] font-bold">Ticket {number}</h3>
        {onRemove && (
          <button
            aria-label={`Remove ticket ${number}`}
            className="min-h-11 rounded-[3px] px-3 text-rose hover:bg-[#3a1820] active:bg-[#1d0a0f]"
            onClick={onRemove}
            type="button"
          >
            Remove
          </button>
        )}
      </header>
      <TypeTiles
        chosen={ticket.id}
        group={`ticket-type-${person.key}`}
        legend="Ticket type"
        locked={locked}
        onChoose={(ticketId) =>
          onChange({ ticketId, details: {}, idCard: null })
        }
        priceOf={priceOf}
        tickets={tickets}
      />
      <label className={labelText}>
        Name
        <input
          className={input}
          maxLength={160}
          onChange={(event) => onChange({ name: event.target.value })}
          required
          value={person.name}
        />
      </label>
      <label className={labelText}>
        Contact number
        <input
          className={input}
          onChange={(event) => onChange({ phone: event.target.value })}
          pattern="[+0-9][0-9 \(\)\-]{6,24}"
          required
          title="Use digits, for example +91 98765 43210"
          type="tel"
          value={person.phone}
        />
      </label>
      {ticket.fields.map((field) => {
        const value = person.details[field.key] ?? "";
        return (
          <label className={labelText} key={field.key}>
            {field.label}
            {field.type === "select" ? (
              <Dropdown
                className={`${inputLook} text-white`}
                label={field.label}
                onChange={(option) => setDetail(field.key, option)}
                options={[
                  ...(field.required ? [] : [{ value: "", label: "Choose" }]),
                  ...(field.options ?? []).map((option) => ({
                    value: option,
                    label: option,
                  })),
                ]}
                required={field.required}
                value={value}
              />
            ) : (
              <input
                className={input}
                onChange={(event) => setDetail(field.key, event.target.value)}
                required={field.required}
                value={value}
                {...(field.type === "year"
                  ? { type: "number", min: field.min, max: field.max }
                  : { minLength: field.min, maxLength: field.max })}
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
            onChange={(event) =>
              onChange({ idCard: event.target.files?.[0] ?? null })
            }
            required={!person.idCard}
            type="file"
          />
        </label>
      )}
      <label className={labelText}>
        Food preference
        <Dropdown
          className={`${inputLook} text-white`}
          label="Food preference"
          onChange={(food) => onChange({ food })}
          options={[
            { value: "Not selected", label: "Not selected" },
            { value: "veg", label: "Veg" },
            { value: "non-veg", label: "Non-veg" },
          ]}
          value={person.food}
        />
      </label>
      <label className="flex items-center gap-2.5">
        <input
          checked={person.fasting}
          className="my-[3px] mr-[3px] ml-1"
          onChange={(event) => onChange({ fasting: event.target.checked })}
          type="checkbox"
        />
        Fasting
      </label>
    </section>
  );
}
