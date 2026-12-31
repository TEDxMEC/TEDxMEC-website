import { LuTrash2 } from "react-icons/lu";
import { Checkbox } from "@/components/Checkbox";
import { Dropdown } from "@/components/Dropdown";
import { FileField } from "@/components/FileField";
import { input, inputLook, labelText } from "@/components/styles";
import { noPriceText, type TicketType } from "@/lib/registration";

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

export function TypeTiles({
  legend,
  group,
  tickets,
  chosen,
  locked = false,
  salesClosed,
  priceOf,
  onChoose,
}: {
  legend: string;
  group: string;
  tickets: TicketType[];
  chosen?: string;
  locked?: boolean;
  salesClosed: boolean;
  priceOf: (ticket: TicketType) => number | undefined;
  onChoose: (id: string) => void;
}) {
  return (
    <fieldset className="col-span-full flex flex-wrap justify-center gap-3.5">
      <legend className="mb-3 text-[#e4dfdf]">{legend}</legend>
      {tickets.map((ticket) => {
        const price = priceOf(ticket);
        return (
          <label
            className="grid w-[calc((100%-14px)/2)] cursor-pointer gap-2 rounded-lg border border-edge-strong bg-card px-3.5 py-[22px] text-center text-cream wrap-anywhere transition-[background-color,border-color] duration-150 hover:bg-[#221c1d] active:bg-[#0b0909] has-checked:border-tedx has-checked:bg-[#2a0d14] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-maroon-line has-disabled:cursor-not-allowed not-has-checked:has-disabled:opacity-45 sm:w-[calc((100%-28px)/3)]"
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
                ? noPriceText(salesClosed)
                : `₹${Number(price)}`}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function TicketForm({
  email,
  person,
  tickets,
  ticket,
  locked,
  salesClosed,
  priceOf,
  onChange,
  onRemove,
}: {
  email: string;
  person: Person;
  tickets: TicketType[];
  ticket: TicketType;
  locked: boolean;
  salesClosed: boolean;
  priceOf: (ticket: TicketType) => number | undefined;
  onChange: (changes: Partial<Person>) => void;
  onRemove?: () => void;
}) {
  function setDetail(key: string, value: string) {
    onChange({ details: { ...person.details, [key]: value } });
  }

  return (
    <section
      aria-label="Ticket details"
      className="relative grid items-start gap-x-5 gap-y-[17px] rounded-[10px] border border-edge-strong p-6 max-[520px]:p-4 sm:grid-cols-2"
    >
      {onRemove && (
        <button
          aria-label="Remove this ticket"
          className="absolute top-[15px] right-6 grid size-9 place-items-center rounded-md text-rose hover:bg-[#3a1820] active:bg-[#1d0a0f] max-[520px]:top-[7px] max-[520px]:right-4"
          onClick={onRemove}
          title="Remove this ticket"
          type="button"
        >
          <LuTrash2 aria-hidden="true" size={18} />
        </button>
      )}
      <TypeTiles
        chosen={ticket.id}
        group={`ticket-type-${person.key}`}
        legend="Ticket type"
        locked={locked}
        onChoose={(ticketId) =>
          onChange({ ticketId, details: {}, idCard: null })
        }
        priceOf={priceOf}
        salesClosed={salesClosed}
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
        Email
        <input className={input} readOnly type="email" value={email} />
        <span className="text-[13px] text-ash">
          This email will be used for all your tickets
        </span>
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
      <label className={labelText}>
        Food preference
        <Dropdown
          className={`${inputLook} text-white`}
          label="Food preference"
          onChange={(food) => onChange({ food })}
          options={[
            { value: "veg", label: "Veg" },
            { value: "non-veg", label: "Non-veg" },
          ]}
          required
          value={person.food}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 self-end justify-self-start">
        <Checkbox
          checked={person.fasting}
          onChange={(event) => onChange({ fasting: event.target.checked })}
        />
        Fasting
      </label>
      {ticket.needs_id_card && (
        <label className={`${labelText} col-span-full`}>
          ID card photo
          <FileField
            file={person.idCard}
            label="ID card photo"
            onChange={(idCard) => onChange({ idCard })}
            required
          />
        </label>
      )}
    </section>
  );
}
