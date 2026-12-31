"use client";

import { useContext, useState } from "react";
import { LuSearch } from "react-icons/lu";
import { AdminDatePicker } from "@/components/admin/AdminDatePicker";
import {
  adminButton,
  adminInput,
  adminSecondaryButton,
} from "@/components/admin/AdminPrimitives";
import { Checkbox } from "@/components/Checkbox";
import { Dropdown } from "@/components/Dropdown";
import { conditionsFor, FilterContext, valueLabel } from "@/lib/gridFilters";

const mostShown = 200;
const linkButton =
  "rounded px-1 py-0.5 text-maroon-text transition-colors hover:bg-hover active:bg-pressed";

export function AdminGridFilter({
  columnKey,
  type,
  onClose,
}: {
  columnKey: string;
  type?: string;
  onClose: () => void;
}) {
  const { filters, setFilter, countValues } = useContext(FilterContext);
  const current = filters[columnKey];
  const counts = countValues(columnKey);
  for (const value of current?.values ?? [])
    if (!counts.has(value)) counts.set(value, 0);
  const values = [...counts.keys()].sort((left, right) =>
    left === "" || right === ""
      ? Number(left === "") - Number(right === "")
      : left.localeCompare(right, undefined, { numeric: true }),
  );
  const [unticked, setUnticked] = useState<string[]>(() =>
    current?.values
      ? values.filter((value) => !current.values?.includes(value))
      : [],
  );
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState(current?.condition?.kind ?? "none");
  const [first, setFirst] = useState(current?.condition?.first ?? "");
  const [second, setSecond] = useState(current?.condition?.second ?? "");

  const conditions = conditionsFor(type);
  const inputs = conditions.find(({ value }) => value === kind)?.inputs ?? 0;
  const found = values.filter((value) =>
    valueLabel(value, type).toLowerCase().includes(search.trim().toLowerCase()),
  );
  const ticked = values.filter((value) => !unticked.includes(value));
  const ready =
    [first, second].slice(0, inputs).every((value) => value.trim()) &&
    (ticked.length > 0 || values.length === 0);

  function apply(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const condition = kind === "none" ? null : { kind, first, second };
    const chosen = ticked.length < values.length ? ticked : null;
    setFilter(
      columnKey,
      condition || chosen ? { condition, values: chosen } : null,
    );
    onClose();
  }

  function conditionInput(
    label: string,
    value: string,
    onChange: (value: string) => void,
  ) {
    return type === "timestamp" ? (
      <AdminDatePicker
        allowPast
        label={label}
        onChange={(date) => onChange(date ?? "")}
        value={value || null}
      />
    ) : (
      <input
        aria-label={label}
        className={adminInput}
        onChange={(event) => onChange(event.target.value)}
        placeholder={type === "inr" ? "Amount" : "Value"}
        step="any"
        type={type === "inr" ? "number" : "text"}
        value={value}
      />
    );
  }

  return (
    <form
      className="mt-1 grid gap-2 border-t border-line px-2 pb-1 pt-2"
      onSubmit={apply}
    >
      <p className="text-xs text-fg-muted">Filter by condition</p>
      <Dropdown
        className={adminInput}
        label="Filter condition"
        onChange={(next) => {
          setKind(next);
          setFirst("");
          setSecond("");
        }}
        options={[{ value: "none", label: "None" }, ...conditions]}
        value={kind}
      />
      {inputs > 0 && conditionInput("Condition value", first, setFirst)}
      {inputs > 1 && conditionInput("And", second, setSecond)}

      <div className="mt-1 flex items-center gap-1 text-xs">
        <span className="mr-auto text-fg-muted">Filter by values</span>
        <button
          className={linkButton}
          onClick={() =>
            setUnticked(unticked.filter((value) => !found.includes(value)))
          }
          type="button"
        >
          Select all
        </button>
        <button
          className={linkButton}
          onClick={() => setUnticked([...new Set([...unticked, ...found])])}
          type="button"
        >
          Clear
        </button>
      </div>
      <label className="relative text-fg-muted">
        <LuSearch
          aria-hidden="true"
          className="absolute left-2.5 top-2.5"
          size={14}
        />
        <input
          aria-label="Search values"
          className={`${adminInput} pl-8`}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search"
          value={search}
        />
      </label>
      <ul className="max-h-40 overflow-y-auto overscroll-contain">
        {found.slice(0, mostShown).map((value) => (
          <li key={value}>
            <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded px-1 transition-colors hover:bg-hover active:bg-pressed pointer-coarse:min-h-10">
              <Checkbox
                checked={!unticked.includes(value)}
                onChange={() =>
                  setUnticked(
                    unticked.includes(value)
                      ? unticked.filter((item) => item !== value)
                      : [...unticked, value],
                  )
                }
              />
              <span className="min-w-0 truncate">
                {valueLabel(value, type)}
              </span>
              <span className="ml-auto pl-2 text-xs text-fg-muted">
                {counts.get(value)}
              </span>
            </label>
          </li>
        ))}
        {found.length === 0 && (
          <li className="px-1 py-2 text-fg-muted">No values found</li>
        )}
        {found.length > mostShown && (
          <li className="px-1 py-2 text-xs text-fg-muted">
            Showing {mostShown} of {found.length}. Search to find the rest.
          </li>
        )}
      </ul>
      <div className="flex justify-end gap-2 border-t border-line pt-2">
        <button
          className={adminSecondaryButton}
          onClick={onClose}
          type="button"
        >
          Cancel
        </button>
        <button
          className={`${adminButton} disabled:opacity-40`}
          disabled={!ready}
          type="submit"
        >
          Apply
        </button>
      </div>
    </form>
  );
}
