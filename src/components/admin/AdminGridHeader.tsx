"use client";

import {
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import type { CustomInnerHeaderProps } from "ag-grid-react";
import {
  LuArrowDown,
  LuArrowUp,
  LuCheck,
  LuChevronDown,
  LuListFilter,
  LuTrash2,
  LuX,
} from "react-icons/lu";
import { AdminGridFilter } from "@/components/admin/AdminGridFilter";
import { FilterContext } from "@/lib/gridFilters";
import { useDismiss } from "@/lib/useDismiss";

const menuWidth = 272;
const menuHeight = 520;
const menuItem =
  "flex h-8 w-full items-center gap-2 rounded px-2 text-left outline-none transition-colors hover:bg-hover focus-visible:bg-hover active:bg-pressed";

type HeaderContext = {
  columns: { key: string; onDelete?: () => void }[];
};

export function AdminGridHeader({
  api,
  column,
  context,
  displayName,
  type,
}: CustomInnerHeaderProps<unknown, HeaderContext> & { type?: string }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{
    root: Element;
    top: number;
    left: number;
  } | null>(null);
  const { filters } = useContext(FilterContext);
  const filtered = Boolean(filters[column.getColId()]);
  const open = place !== null;
  const close = () => setPlace(null);
  const watchSort = useCallback(
    (onChange: () => void) => {
      column.addEventListener("sortChanged", onChange);
      return () => column.removeEventListener("sortChanged", onChange);
    },
    [column],
  );
  const sort = useSyncExternalStore(watchSort, () => column.getSort() ?? null);
  const onDelete = context.columns.find(
    ({ key }) => key === column.getColId(),
  )?.onDelete;

  useDismiss({ open, onClose: close, popup: menu, trigger });

  const toggle = useEffectEvent(() => {
    const box = trigger.current?.getBoundingClientRect();
    const root = trigger.current?.closest(".admin-root");
    const cell = trigger.current?.closest(".ag-header-cell");
    if (open || !box || !root || !cell) return close();
    setPlace({
      root,
      top: Math.max(
        8,
        Math.min(box.bottom + 4, window.innerHeight - menuHeight - 8),
      ),
      left: Math.max(
        8,
        Math.min(
          cell.getBoundingClientRect().left,
          window.innerWidth - menuWidth - 8,
        ),
      ),
    });
  });

  useEffect(() => {
    const button = trigger.current;
    if (!button) return;
    const keepFromGrid = (event: Event) => event.stopPropagation();
    const onClick = (event: Event) => {
      event.stopPropagation();
      toggle();
    };
    button.addEventListener("click", onClick);
    button.addEventListener("keydown", keepFromGrid);
    button.addEventListener("touchstart", keepFromGrid, { passive: true });
    return () => {
      button.removeEventListener("click", onClick);
      button.removeEventListener("keydown", keepFromGrid);
      button.removeEventListener("touchstart", keepFromGrid);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector("button")?.focus();
    const width = window.innerWidth;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (
        target instanceof Element &&
        (menu.current?.contains(target) || target.closest('[role="listbox"]'))
      )
        return;
      setPlace(null);
    };
    const onResize = () => {
      if (window.innerWidth !== width) setPlace(null);
    };
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  function setSort(next: "asc" | "desc" | null) {
    api.applyColumnState({
      state: [{ colId: column.getColId(), sort: next }],
      defaultState: { sort: null },
    });
    close();
    trigger.current?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target)) return;
    if (event.key === "Tab") {
      const fields = [
        ...event.currentTarget.querySelectorAll<HTMLElement>(
          "button:enabled, input, [role=combobox]",
        ),
      ];
      const edge = event.shiftKey ? fields[0] : fields.at(-1);
      if (target !== edge) return;
      event.preventDefault();
      return (event.shiftKey ? fields.at(-1) : fields[0])?.focus();
    }
    if (!(target instanceof HTMLButtonElement)) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll("button:enabled")] as HTMLButtonElement[];
    const index = items.indexOf(target);
    items[(index + step + items.length) % items.length]?.focus();
  }

  return (
    <span
      className="flex min-w-0 flex-1 items-center gap-2"
      data-filtered={filtered || undefined}
    >
      <span className="truncate">{displayName}</span>
      <span className="min-w-0 flex-1 truncate font-normal text-fg-muted">
        {type}
      </span>
      {sort === "asc" && <LuArrowUp aria-hidden="true" size={14} />}
      {sort === "desc" && <LuArrowDown aria-hidden="true" size={14} />}
      {filtered && (
        <LuListFilter
          aria-label="Filtered"
          className="text-maroon-text"
          size={14}
        />
      )}
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${displayName} column options`}
        className={`grid h-6 w-6 shrink-0 place-items-center rounded text-fg-muted transition-colors hover:bg-overlay hover:text-fg active:bg-pressed ${open ? "bg-overlay text-fg" : ""}`}
        ref={trigger}
        type="button"
      >
        <LuChevronDown aria-hidden="true" size={14} />
      </button>
      {place &&
        createPortal(
          <div
            aria-label={`${displayName} column options`}
            className="fixed z-[60] overflow-y-auto rounded-md border border-line-strong bg-raised p-1 font-studio text-[13px] text-fg-light shadow-2xl"
            onKeyDown={onKeyDown}
            ref={menu}
            role="dialog"
            style={{
              top: place.top,
              left: place.left,
              width: menuWidth,
              maxHeight: `calc(100dvh - ${place.top + 8}px)`,
            }}
          >
            <button
              className={menuItem}
              onClick={() => setSort("asc")}
              type="button"
            >
              <LuArrowUp aria-hidden="true" size={14} />
              Sort ascending
              {sort === "asc" && (
                <LuCheck aria-hidden="true" className="ml-auto" size={14} />
              )}
            </button>
            <button
              className={menuItem}
              onClick={() => setSort("desc")}
              type="button"
            >
              <LuArrowDown aria-hidden="true" size={14} />
              Sort descending
              {sort === "desc" && (
                <LuCheck aria-hidden="true" className="ml-auto" size={14} />
              )}
            </button>
            {sort && (
              <button
                className={menuItem}
                onClick={() => setSort(null)}
                type="button"
              >
                <LuX aria-hidden="true" size={14} />
                Clear sort
              </button>
            )}
            {onDelete && (
              <div className="mt-1 border-t border-line pt-1">
                <button
                  className={`${menuItem} text-maroon-text`}
                  onClick={() => {
                    close();
                    onDelete();
                  }}
                  type="button"
                >
                  <LuTrash2 aria-hidden="true" size={14} />
                  Delete column
                </button>
              </div>
            )}
            <AdminGridFilter
              columnKey={column.getColId()}
              onClose={() => {
                close();
                trigger.current?.focus();
              }}
              type={type}
            />
          </div>,
          place.root,
        )}
    </span>
  );
}
