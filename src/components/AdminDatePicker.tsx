"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuCalendar, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import {
  adminButton,
  adminIconButton,
  adminInput,
  adminSecondaryButton,
} from "@/components/AdminPrimitives";

const step = 5;
const panelWidth = 288;
const panelHeight = 404;
const weekdays = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function earliestAfter(after?: string | null) {
  const size = step * 60000;
  const limit = after ? new Date(after).getTime() + size : 0;
  return new Date(Math.ceil(Math.max(Date.now(), limit) / size) * size);
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function daysIn(month: Date) {
  const year = month.getFullYear();
  const index = month.getMonth();
  const blanks = (new Date(year, index, 1).getDay() + 6) % 7;
  const count = new Date(year, index + 1, 0).getDate();
  return [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: count }, (_, day) => new Date(year, index, day + 1)),
  ];
}

export function AdminDatePicker({
  label,
  value,
  onChange,
  after,
  optional = false,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  after?: string | null;
  optional?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{
    top: number;
    left: number;
    earliest: Date;
    root: Element;
  } | null>(null);
  const [month, setMonth] = useState(() => new Date(2026, 0, 1));
  const chosen = value ? new Date(value) : null;

  useEffect(() => {
    if (!open) return;
    function close(event: Event) {
      const target = event.target as Node;
      if (panel.current?.contains(target) || trigger.current?.contains(target))
        return;
      setOpen(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(null);
      trigger.current?.focus();
    }
    const onResize = () => setOpen(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  function toggle() {
    const box = trigger.current?.getBoundingClientRect();
    const root = trigger.current?.closest(".admin-root");
    if (open || !box || !root) return setOpen(null);
    const earliest = earliestAfter(after);
    const below = box.bottom + 4 + panelHeight <= window.innerHeight;
    const shown = chosen && chosen > earliest ? chosen : earliest;
    setMonth(new Date(shown.getFullYear(), shown.getMonth(), 1));
    setOpen({
      root,
      earliest,
      top: below ? box.bottom + 4 : Math.max(8, box.top - panelHeight - 4),
      left: Math.max(
        8,
        Math.min(box.left, window.innerWidth - panelWidth - 8),
      ),
    });
  }

  function choose(date: Date) {
    if (!open) return;
    onChange((date < open.earliest ? open.earliest : date).toISOString());
  }

  function chooseDay(day: Date) {
    const time = chosen ?? new Date(2026, 0, 1, 9, 0);
    choose(
      new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        time.getHours(),
        time.getMinutes(),
      ),
    );
  }

  function atTime(hour: number, minute: number) {
    const date = new Date(chosen ?? 0);
    date.setHours(hour, minute, 0, 0);
    return date;
  }

  function moveFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[
      event.key
    ];
    if (!move) return;
    event.preventDefault();
    const days = [...event.currentTarget.querySelectorAll("button")];
    const index = days.indexOf(event.target as HTMLButtonElement);
    days[index + move]?.focus();
  }

  const hour = chosen?.getHours() ?? 0;
  const minute = chosen?.getMinutes() ?? 0;
  const half = hour >= 12 ? 12 : 0;
  const minutes = Array.from({ length: 60 / step }, (_, index) => index * step);
  if (!minutes.includes(minute)) minutes.push(minute);
  minutes.sort((left, right) => left - right);
  const isPast = (date: Date) => Boolean(open && date < open.earliest);

  return (
    <>
      <button
        aria-expanded={Boolean(open)}
        aria-haspopup="dialog"
        aria-label={label}
        className={`${adminInput} flex items-center justify-between gap-3 text-left transition-colors hover:bg-hover active:bg-pressed`}
        onClick={toggle}
        ref={trigger}
        type="button"
      >
        {chosen ? (
          chosen.toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
        ) : (
          <span className="text-fg-muted">Pick a date and time</span>
        )}
        <LuCalendar aria-hidden="true" className="text-fg-muted" size={14} />
      </button>
      {open &&
        createPortal(
          <div
            aria-label={label}
            className="fixed z-[60] rounded-lg border border-line-strong bg-surface p-3 font-studio text-[13px] text-fg shadow-2xl"
            ref={panel}
            role="dialog"
            style={{ top: open.top, left: open.left, width: panelWidth }}
          >
            <div className="mb-2 flex items-center justify-between">
              <button
                aria-label="Previous month"
                className={`${adminIconButton} disabled:opacity-40`}
                disabled={month <= open.earliest}
                onClick={() =>
                  setMonth(
                    new Date(month.getFullYear(), month.getMonth() - 1, 1),
                  )
                }
                type="button"
              >
                <LuChevronLeft aria-hidden="true" size={14} />
              </button>
              <span aria-live="polite" className="font-medium">
                {month.toLocaleString("en-IN", {
                  month: "long",
                  year: "numeric",
                })}
              </span>
              <button
                aria-label="Next month"
                className={adminIconButton}
                onClick={() =>
                  setMonth(
                    new Date(month.getFullYear(), month.getMonth() + 1, 1),
                  )
                }
                type="button"
              >
                <LuChevronRight aria-hidden="true" size={14} />
              </button>
            </div>
            <div className="grid grid-cols-7 text-center text-xs text-fg-muted">
              {weekdays.map((day) => (
                <span className="py-1.5" key={day}>
                  {day}
                </span>
              ))}
            </div>
            <div
              className="grid min-h-[216px] grid-cols-7 content-start"
              onKeyDown={moveFocus}
            >
              {daysIn(month).map((day, index) => {
                if (!day) return <span key={`blank-${index}`} />;
                const selected =
                  chosen?.toDateString() === day.toDateString();
                return (
                  <button
                    aria-label={day.toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                    aria-pressed={selected}
                    className={`mx-auto h-9 w-9 rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-maroon-line disabled:text-fg-muted disabled:opacity-40 ${selected ? "bg-maroon text-white enabled:hover:bg-maroon-line enabled:active:bg-maroon-pressed" : "enabled:hover:bg-hover enabled:active:bg-pressed"}`}
                    disabled={day < startOfDay(open.earliest)}
                    key={day.getDate()}
                    onClick={() => chooseDay(day)}
                    type="button"
                  >
                    {day.getDate()}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line pt-3">
              <select
                aria-label="Hour"
                className={adminInput}
                disabled={!chosen}
                onChange={(event) =>
                  choose(atTime(Number(event.target.value), minute))
                }
                value={hour}
              >
                {Array.from({ length: 12 }, (_, index) => half + index).map(
                  (item) => (
                    <option
                      disabled={isPast(atTime(item, 59))}
                      key={item}
                      value={item}
                    >
                      {item % 12 || 12}
                    </option>
                  ),
                )}
              </select>
              <select
                aria-label="Minute"
                className={adminInput}
                disabled={!chosen}
                onChange={(event) =>
                  choose(atTime(hour, Number(event.target.value)))
                }
                value={minute}
              >
                {minutes.map((item) => (
                  <option
                    disabled={isPast(atTime(hour, item))}
                    key={item}
                    value={item}
                  >
                    {String(item).padStart(2, "0")}
                  </option>
                ))}
              </select>
              <select
                aria-label="AM or PM"
                className={adminInput}
                disabled={!chosen}
                onChange={(event) =>
                  choose(
                    atTime((hour % 12) + Number(event.target.value), minute),
                  )
                }
                value={half}
              >
                <option disabled={isPast(atTime(11, 59))} value={0}>
                  AM
                </option>
                <option value={12}>PM</option>
              </select>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              {optional && chosen && (
                <button
                  className={adminSecondaryButton}
                  onClick={() => {
                    onChange(null);
                    setOpen(null);
                  }}
                  type="button"
                >
                  Clear
                </button>
              )}
              <button
                className={adminButton}
                onClick={() => {
                  setOpen(null);
                  trigger.current?.focus();
                }}
                type="button"
              >
                Done
              </button>
            </div>
          </div>,
          open.root,
        )}
    </>
  );
}
