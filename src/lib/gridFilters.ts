import { createContext } from "react";
import type { GridColumn } from "@/components/admin/AdminGrid";

export type Condition = { kind: string; first: string; second: string };

export type ColumnFilter = {
  condition: Condition | null;
  values: string[] | null;
};

export type GridFilters = Record<string, ColumnFilter>;

type AnyColumn = GridColumn<unknown>;

const textConditions = [
  { value: "contains", label: "Contains", inputs: 1 },
  { value: "excludes", label: "Does not contain", inputs: 1 },
  { value: "is", label: "Is exactly", inputs: 1 },
];
const numberConditions = [
  { value: "equals", label: "Equal to", inputs: 1 },
  { value: "more", label: "More than", inputs: 1 },
  { value: "less", label: "Less than", inputs: 1 },
  { value: "between", label: "Between", inputs: 2 },
];
const dateConditions = [
  { value: "before", label: "Before", inputs: 1 },
  { value: "after", label: "After", inputs: 1 },
  { value: "between", label: "Between", inputs: 2 },
];
const emptyConditions = [
  { value: "empty", label: "Is empty", inputs: 0 },
  { value: "filled", label: "Is not empty", inputs: 0 },
];

export const FilterContext = createContext<{
  filters: GridFilters;
  setFilter: (key: string, filter: ColumnFilter | null) => void;
  countValues: (key: string) => Map<string, number>;
}>({ filters: {}, setFilter: () => {}, countValues: () => new Map() });

export function conditionsFor(type?: string) {
  const own =
    type === "timestamp"
      ? dateConditions
      : type === "inr"
        ? numberConditions
        : textConditions;
  return [...own, ...emptyConditions];
}

export function filterValue(column: AnyColumn, row: unknown) {
  const value = column.value(row);
  if (value === null || value === undefined || value === "") return "";
  if (column.type === "timestamp")
    return new Date(value).toLocaleDateString("en-CA");
  return String(value);
}

export function valueLabel(value: string, type?: string) {
  if (value === "") return "(Blank)";
  if (type === "timestamp")
    return new Date(`${value}T00:00`).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  if (type === "inr") return `₹${value}`;
  return type === "enum" ? value.replaceAll("_", " ") : value;
}

function meets(column: AnyColumn, row: unknown, condition: Condition) {
  const value = column.value(row);
  const blank = value === null || value === undefined || value === "";
  if (condition.kind === "empty") return blank;
  if (condition.kind === "filled") return !blank;
  if (column.type === "timestamp" || column.type === "inr") {
    if (blank) return false;
    const read = (item: string | number) =>
      column.type === "timestamp" ? new Date(item).getTime() : Number(item);
    const actual = read(value);
    const first = read(condition.first);
    if (condition.kind === "equals") return actual === first;
    if (condition.kind === "more" || condition.kind === "after")
      return actual > first;
    if (condition.kind === "less" || condition.kind === "before")
      return actual < first;
    const second = read(condition.second);
    return (
      actual >= Math.min(first, second) && actual <= Math.max(first, second)
    );
  }
  const text = String(value ?? "").toLowerCase();
  const wanted = condition.first.trim().toLowerCase();
  if (condition.kind === "contains") return text.includes(wanted);
  if (condition.kind === "excludes") return !text.includes(wanted);
  return text === wanted;
}

export function filterRows<Row>(
  columns: GridColumn<Row>[],
  rows: Row[],
  filters: GridFilters,
  except?: string,
) {
  const active = (columns as AnyColumn[]).filter(
    ({ key }) => filters[key] && key !== except,
  );
  if (active.length === 0) return rows;
  return rows.filter((row) =>
    active.every((column) => {
      const { condition, values } = filters[column.key];
      return (
        (!condition || meets(column, row, condition)) &&
        (!values || values.includes(filterValue(column, row)))
      );
    }),
  );
}

export function searchRows<Row>(
  columns: GridColumn<Row>[],
  rows: Row[],
  query: string,
) {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return rows;
  const searched = (columns as AnyColumn[]).filter(
    ({ type }) => type !== "timestamp",
  );
  return rows.filter((row) =>
    searched.some((column) => {
      const value = String(column.value(row) ?? "").toLowerCase();
      return (
        value.includes(wanted) ||
        (column.type === "enum" && value.replaceAll("_", " ").includes(wanted))
      );
    }),
  );
}

export function describeFilter(
  { condition, values }: ColumnFilter,
  type?: string,
) {
  const parts: string[] = [];
  if (condition) {
    const chosen = conditionsFor(type).find(
      ({ value }) => value === condition.kind,
    );
    const show = (value: string) =>
      type === "timestamp"
        ? new Date(value).toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
        : valueLabel(value, type);
    parts.push(
      [
        chosen?.label.toLowerCase(),
        [condition.first, condition.second]
          .slice(0, chosen?.inputs)
          .map(show)
          .join(" and "),
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  if (values)
    parts.push(
      values.length > 2
        ? `${values.length} values`
        : values.map((value) => valueLabel(value, type)).join(", "),
    );
  return parts.join(" · ");
}

const activeFilters = new Map<string, GridFilters>();
const clearEvent = "tedx-clear-grid-filters";

export function shareFilters(name: string, filters: GridFilters) {
  activeFilters.set(name, filters);
}

export function sharedFilters(name: string) {
  return activeFilters.get(name) ?? {};
}

export function clearGridFilters() {
  window.dispatchEvent(new Event(clearEvent));
}

export function onClearGridFilters(clear: () => void) {
  window.addEventListener(clearEvent, clear);
  return () => window.removeEventListener(clearEvent, clear);
}
