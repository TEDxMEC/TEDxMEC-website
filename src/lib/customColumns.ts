import { toast } from "@/lib/toast";
import { tedxSchema } from "@/lib/supabase/browser";

export type ColumnTable = "registrations" | "profiles";

export type CustomColumn = {
  key: string;
  label: string;
  table?: ColumnTable;
};

export function columnsFor(all: unknown, table: ColumnTable) {
  return ((all ?? []) as CustomColumn[]).filter(
    (column) => (column.table ?? "registrations") === table,
  );
}

async function readColumns() {
  const { data, error } = await tedxSchema()
    .from("settings")
    .select("custom_columns")
    .eq("singleton", true)
    .single();
  if (error) throw new Error(error.message);
  return (data.custom_columns ?? []) as CustomColumn[];
}

async function writeColumns(columns: CustomColumn[]) {
  const { error } = await tedxSchema()
    .from("settings")
    .update({ custom_columns: columns })
    .eq("singleton", true);
  if (error) throw new Error(error.message);
}

export async function addCustomColumn(table: ColumnTable, label: string) {
  const key = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  if (!key) throw new Error("Use at least one letter or number in the name.");
  const columns = await readColumns();
  if (columnsFor(columns, table).some((column) => column.key === key))
    throw new Error("A column with that name already exists.");
  await writeColumns([...columns, { key, label: label.trim(), table }]);
}

async function removeCustomColumn(table: ColumnTable, key: string) {
  const columns = await readColumns();
  await writeColumns(
    columns.filter(
      (column) =>
        column.key !== key || (column.table ?? "registrations") !== table,
    ),
  );
}

export async function deleteCustomColumn(
  table: ColumnTable,
  column: CustomColumn,
  onChange: () => Promise<void>,
) {
  if (!window.confirm(`Delete the ${column.label} column from this table?`))
    return;
  try {
    await removeCustomColumn(table, column.key);
    await onChange();
    toast.success(`${column.label} deleted`);
  } catch (cause) {
    toast.error("Column not deleted", {
      description: cause instanceof Error ? cause.message : undefined,
    });
  }
}
