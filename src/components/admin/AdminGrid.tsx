"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  CellStyleModule,
  ClientSideRowModelModule,
  ColumnApiModule,
  CustomEditorModule,
  ModuleRegistry,
  PaginationModule,
  RenderApiModule,
  RowSelectionModule,
  TextEditorModule,
  themeQuartz,
  type ColDef,
  type GridApi,
} from "ag-grid-community";
import {
  AgGridReact,
  type CustomCellEditorProps,
  type CustomCellRendererProps,
} from "ag-grid-react";
import { LuArrowLeft, LuArrowRight, LuX } from "react-icons/lu";
import { adminIconButton } from "@/components/admin/AdminPrimitives";
import { AdminGridHeader } from "@/components/admin/AdminGridHeader";
import { Dropdown } from "@/components/Dropdown";
import type { CustomColumn } from "@/lib/customColumns";
import {
  describeFilter,
  FilterContext,
  filterRows,
  filterValue,
  onClearGridFilters,
  shareFilters,
  sharedFilters,
  type GridFilters,
} from "@/lib/gridFilters";
import type { Notes } from "@/lib/useNotes";

ModuleRegistry.registerModules([
  CellStyleModule,
  ClientSideRowModelModule,
  ColumnApiModule,
  CustomEditorModule,
  PaginationModule,
  RenderApiModule,
  RowSelectionModule,
  TextEditorModule,
]);

export type GridColumn<Row> = {
  key: string;
  label: string;
  type?: string;
  width?: number;
  value: (row: Row) => string | number | null | undefined;
  cell?: (row: Row) => ReactNode;
  options?: string[];
  save?: (row: Row, value: string) => void;
  onDelete?: () => void;
};

type GridContext<Row> = {
  columns: GridColumn<Row>[];
  onOpen?: (row: Row) => void;
};

const pageSizes = [100, 200, 300, 400, 500];
const checkWidth = 64;

const theme = themeQuartz.withParams({
  accentColor: "#a8324a",
  backgroundColor: "#141414",
  borderColor: "rgb(242 242 242 / 0.07)",
  browserColorScheme: "dark",
  cellHorizontalPadding: 8,
  checkboxBorderRadius: 5,
  checkboxCheckedBackgroundColor: "#7d1128",
  checkboxCheckedBorderColor: "#a8324a",
  checkboxCheckedShapeColor: "#ffffff",
  checkboxIndeterminateBackgroundColor: "#7d1128",
  checkboxIndeterminateBorderColor: "#a8324a",
  checkboxIndeterminateShapeColor: "#ffffff",
  checkboxSize: 18,
  checkboxUncheckedBackgroundColor: "rgb(255 255 255 / 0.04)",
  checkboxUncheckedBorderColor: "#4a4545",
  columnBorder: true,
  fontFamily: "inherit",
  fontSize: 13,
  foregroundColor: "#edefee",
  headerBackgroundColor: "#141414",
  headerCellHoverBackgroundColor: "#303433",
  headerColumnBorder: true,
  headerColumnResizeHandleColor: "transparent",
  headerFontSize: 13,
  headerFontWeight: 600,
  headerHeight: 35,
  iconSize: 14,
  rowHeight: 35,
  rowHoverColor: "#181a1a",
  selectedRowBackgroundColor: "#1f2121",
  wrapperBorder: false,
  wrapperBorderRadius: 0,
});

function watchWidth(update: () => void) {
  const query = window.matchMedia("(min-width: 768px)");
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function exportCsv<Row>(
  name: string,
  columns: GridColumn<Row>[],
  rows: Row[],
) {
  const content = [
    columns.map((column) => column.label),
    ...filterRows(columns, rows, sharedFilters(name)).map((row) =>
      columns.map((column) => {
        const value = column.value(row);
        return column.type === "timestamp" && value
          ? new Date(value).toLocaleString("sv-SE")
          : value;
      }),
    ),
  ]
    .map((line) => line.map(csvCell).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `tedxmec-${name}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function notesColumn<Row>(
  notes: Notes,
  noteId: (row: Row) => string,
  save?: (rowId: string, note: string) => Promise<void>,
): GridColumn<Row> {
  return {
    key: "additional_notes",
    label: "additional_notes",
    type: "text",
    width: 260,
    value: (row) => notes[noteId(row)] ?? "",
    save: save && ((row, note) => void save(noteId(row), note)),
  };
}

export function customGridColumns<
  Row extends { custom?: Record<string, unknown> },
>(
  columns: CustomColumn[],
  save?: (row: Row, custom: Record<string, unknown>) => void,
  onDelete?: (column: CustomColumn) => void,
): GridColumn<Row>[] {
  return columns.map((column) => ({
    key: `custom-${column.key}`,
    label: column.label,
    type: "custom",
    width: 180,
    value: (row) => (row.custom?.[column.key] as string | undefined) || null,
    save:
      save &&
      ((row, value) => save(row, { ...row.custom, [column.key]: value })),
    onDelete: onDelete && (() => onDelete(column)),
  }));
}

function OptionEditor({
  label,
  options,
  value,
  onValueChange,
  stopEditing,
}: CustomCellEditorProps & { label: string; options: string[] }) {
  return (
    <Dropdown
      className="h-[33px] px-2 outline-none"
      label={label}
      onChange={onValueChange}
      onClose={() => stopEditing()}
      options={options.map((option) => ({ value: option, label: option }))}
      startOpen
      value={value}
    />
  );
}

function Cell<Row>({
  colDef,
  context,
  data,
  value,
}: CustomCellRendererProps<Row, unknown, GridContext<Row>>) {
  const index = context.columns.findIndex((item) => item.key === colDef?.colId);
  const column = context.columns[index];
  if (!column || !data) return null;
  return (
    <div className="flex h-full items-center gap-2">
      <div className="min-w-0 flex-1 truncate">
        {column.cell
          ? column.cell(data)
          : (value as ReactNode) ?? <span className="text-fg-muted">NULL</span>}
      </div>
      {index === 0 && context.onOpen && (
        <button
          aria-label="Open row"
          className={adminIconButton}
          onClick={() => context.onOpen?.(data)}
        >
          <LuArrowRight aria-hidden="true" size={14} />
        </button>
      )}
    </div>
  );
}

export function AdminGrid<Row>({
  name,
  columns,
  rows,
  rowId,
  empty,
  selected,
  onSelect,
  onOpen,
}: {
  name: string;
  columns: GridColumn<Row>[];
  rows: Row[];
  rowId: (row: Row) => string;
  empty: string;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onOpen?: (row: Row) => void;
}) {
  const api = useRef<GridApi<Row> | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizes[0]);
  const wide = useSyncExternalStore(
    watchWidth,
    () => window.matchMedia("(min-width: 768px)").matches,
    () => true,
  );
  const [filters, setFilters] = useState<GridFilters>({});
  const shown = filterRows(columns, rows, filters);
  const filtered = columns.filter(({ key }) => filters[key]);
  const storageKey = `tedx-grid-${name}`;
  const shape = JSON.stringify(
    columns.map(({ key, label, type, width, options, save }) => ({
      key,
      label,
      type,
      width,
      options,
      editable: Boolean(save),
    })),
  );

  const definitions = useMemo(() => {
    const find = (context: GridContext<Row>, key: string) =>
      context.columns.find((column) => column.key === key);
    return (
      JSON.parse(shape) as (Pick<
        GridColumn<Row>,
        "key" | "label" | "type" | "width" | "options"
      > & { editable: boolean })[]
    ).map(
      (column, index): ColDef<Row> => ({
        colId: column.key,
        headerName: column.label,
        initialWidth: column.width ?? 200,
        minWidth: 80,
        lockPinned: true,
        lockPosition: index === 0 ? "left" : undefined,
        pinned: index === 0 && wide ? "left" : null,
        editable: column.editable,
        cellEditor: column.options ? OptionEditor : "agTextCellEditor",
        cellEditorParams: column.options && {
          label: column.label,
          options: column.options,
        },
        cellRenderer: Cell,
        headerComponentParams: {
          innerHeaderComponent: AdminGridHeader,
          innerHeaderComponentParams: { type: column.type },
        },
        valueGetter: ({ context, data }) =>
          data ? (find(context, column.key)?.value(data) ?? null) : null,
        valueSetter: ({ context, data, newValue, oldValue }) => {
          const value = String(newValue ?? "").trim();
          if (value !== String(oldValue ?? ""))
            find(context, column.key)?.save?.(data, value);
          return false;
        },
      }),
    );
  }, [shape, wide]);

  useEffect(() => {
    api.current?.refreshCells({ force: true });
  }, [columns, rows]);

  useEffect(() => {
    shareFilters(name, filters);
    return () => shareFilters(name, {});
  }, [name, filters]);

  useEffect(() => onClearGridFilters(() => setFilters({})), []);

  function changeFilters(next: GridFilters) {
    setFilters(next);
    onSelect([]);
  }

  function countValues(key: string) {
    const counts = new Map<string, number>();
    const column = columns.find((item) => item.key === key);
    if (!column) return counts;
    for (const row of filterRows(columns, rows, filters, key)) {
      const value = filterValue(column as GridColumn<unknown>, row);
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
  }

  useEffect(() => {
    if (selected.length === 0) api.current?.deselectAll();
  }, [selected.length]);

  function saveLayout() {
    if (!api.current) return;
    const layout = api.current
      .getColumnState()
      .map(({ colId, width }) => ({ colId, width }));
    localStorage.setItem(storageKey, JSON.stringify(layout));
  }

  function restoreLayout() {
    try {
      const layout = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (Array.isArray(layout))
        api.current?.applyColumnState({ state: layout, applyOrder: true });
    } catch {
      localStorage.removeItem(storageKey);
    }
  }

  return (
    <FilterContext
      value={{
        filters,
        countValues,
        setFilter: (key, filter) => {
          const next = { ...filters };
          if (filter) next[key] = filter;
          else delete next[key];
          changeFilters(next);
        },
      }}
    >
      {filtered.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2 text-xs">
          {filtered.map((column) => (
            <span
              className="flex h-6 max-w-full items-center gap-1 rounded-md border border-maroon-line/50 bg-maroon/25 pl-2 text-fg"
              key={column.key}
            >
              <span className="truncate">
                <span className="text-maroon-text">{column.label}:</span>{" "}
                {describeFilter(filters[column.key], column.type)}
              </span>
              <button
                aria-label={`Remove ${column.label} filter`}
                className="grid size-6 shrink-0 place-items-center rounded-md transition-colors hover:bg-maroon-hover active:bg-maroon-pressed"
                onClick={() => {
                  const next = { ...filters };
                  delete next[column.key];
                  changeFilters(next);
                }}
                type="button"
              >
                <LuX aria-hidden="true" size={12} />
              </button>
            </span>
          ))}
          <button
            className="h-6 rounded-md px-2 text-fg-light transition-colors hover:bg-hover active:bg-pressed hover:text-fg"
            onClick={() => changeFilters({})}
            type="button"
          >
            Clear all
          </button>
        </div>
      )}
      <div className="relative min-h-0 flex-1 bg-studio [&_.ag-header-cell:has([data-filtered])]:bg-maroon/30! [&_.ag-header-cell:has([data-filtered]):hover]:bg-maroon/45!">
        <AgGridReact<Row>
          animateRows={false}
          columnDefs={definitions}
          containerStyle={{ height: "100%" }}
          context={{ columns, onOpen }}
          defaultColDef={{
            comparator: (left, right) =>
              typeof left === "number" && typeof right === "number"
                ? left - right
                : String(left ?? "").localeCompare(
                    String(right ?? ""),
                    undefined,
                    { numeric: true },
                  ),
            resizable: true,
            sortable: true,
            suppressKeyboardEvent: ({ event }) =>
              event.key !== "Tab" &&
              event.target instanceof Element &&
              event.target.closest('[role="combobox"], .cell-check') !== null,
          }}
          getRowId={({ data }) => rowId(data)}
          maintainColumnOrder
          onColumnMoved={({ finished, source }) => {
            if (finished && source === "uiColumnMoved") saveLayout();
          }}
          onColumnResized={({ finished, source }) => {
            if (finished && source === "uiColumnResized") saveLayout();
          }}
          onGridReady={(event) => {
            api.current = event.api;
            restoreLayout();
          }}
          onPaginationChanged={(event) => {
            setPage(event.api.paginationGetCurrentPage() + 1);
            setPages(Math.max(1, event.api.paginationGetTotalPages()));
          }}
          onSelectionChanged={(event) =>
            onSelect(event.api.getSelectedRows().map(rowId))
          }
          pagination
          paginationPageSize={pageSize}
          paginationPageSizeSelector={false}
          rowData={shown}
          rowSelection={{
            mode: "multiRow",
            enableClickSelection: false,
            selectAll: "currentPage",
          }}
          selectionColumnDef={{
            width: checkWidth,
            pinned: wide ? "left" : null,
            resizable: false,
            sortable: false,
          }}
          stopEditingWhenCellsLoseFocus
          suppressDragLeaveHidesColumns
          suppressNoRowsOverlay
          suppressPaginationPanel
          theme={theme}
        />
        {shown.length === 0 && (
          <p className="pointer-events-none absolute inset-x-0 top-20 px-4 text-center text-[13px] text-fg-muted">
            {rows.length > 0 ? "No rows match these filters" : empty}
          </p>
        )}
      </div>
      <footer className="flex h-10 shrink-0 items-center gap-3 border-t border-line bg-studio px-3 text-[13px] text-fg-light">
        <button
          aria-label="Previous page"
          className={`${adminIconButton} disabled:opacity-40`}
          disabled={page === 1}
          onClick={() => api.current?.paginationGoToPreviousPage()}
        >
          <LuArrowLeft aria-hidden="true" size={14} />
        </button>
        <span className="whitespace-nowrap">
          Page <span className="px-1 text-fg">{page}</span> of {pages}
        </span>
        <button
          aria-label="Next page"
          className={`${adminIconButton} disabled:opacity-40`}
          disabled={page >= pages}
          onClick={() => api.current?.paginationGoToNextPage()}
        >
          <LuArrowRight aria-hidden="true" size={14} />
        </button>
        <div className="hidden w-[172px] shrink-0 sm:block">
          <Dropdown
            className="h-[26px] rounded-md px-2 whitespace-nowrap"
            label="Rows per page"
            onChange={setPageSize}
            options={pageSizes.map((size) => ({
              value: size,
              label: `${size} rows per page`,
            }))}
            value={pageSize}
          />
        </div>
        <span className="ml-auto whitespace-nowrap">
          {selected.length > 0 && `${selected.length} selected · `}
          {shown.length}{" "}
          {filtered.length > 0 && `of ${rows.length} `}
          {rows.length === 1 ? "record" : "records"}
        </span>
      </footer>
    </FilterContext>
  );
}
