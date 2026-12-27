"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuCheck, LuChevronsUpDown } from "react-icons/lu";
import { useDismiss } from "@/lib/useDismiss";

export type DropdownOption<Value extends string | number> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

const gap = 4;
const edge = 8;
const tallest = 280;
const narrowest = 88;
const typingPause = 700;

export function Dropdown<Value extends string | number>({
  label,
  value,
  options,
  onChange,
  className = "",
  placeholder = "Choose",
  disabled = false,
  required = false,
  startOpen = false,
  onClose,
}: {
  label: string;
  value: Value | null;
  options: DropdownOption<Value>[];
  onChange: (value: Value) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  startOpen?: boolean;
  onClose?: () => void;
}) {
  const listId = useId();
  const trigger = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<{
    root: Element;
    style: React.CSSProperties;
  } | null>(null);
  const open = place !== null && !disabled;
  const selected = options.findIndex((option) => option.value === value);

  function close() {
    setPlace(null);
    onClose?.();
  }

  function show() {
    const box = trigger.current?.getBoundingClientRect();
    if (!box || disabled) return;
    const below = window.innerHeight - box.bottom - gap - edge;
    const above = box.top - gap - edge;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const optionHeight = touch ? 44 : 34;
    const wanted = Math.min(tallest, options.length * optionHeight + 10);
    const opensUp = below < wanted && above > below;
    const width = Math.max(box.width, narrowest);
    setActive(
      selected >= 0
        ? selected
        : options.findIndex((option) => !option.disabled),
    );
    setPlace({
      root: trigger.current?.closest(".admin-root") ?? document.body,
      style: {
        width,
        left: Math.max(
          edge,
          Math.min(box.left, window.innerWidth - width - edge),
        ),
        maxHeight: Math.min(tallest, opensUp ? above : below),
        ...(opensUp
          ? { bottom: window.innerHeight - box.top + gap }
          : { top: box.bottom + gap }),
      },
    });
  }

  function choose(option?: DropdownOption<Value>) {
    if (!option || option.disabled) return;
    if (option.value !== value) onChange(option.value);
    close();
  }

  function move(from: number, step: number) {
    let next = from;
    while (options[next]?.disabled) next += step;
    if (options[next]) setActive(next);
  }

  function findTyped(letter: string) {
    const now = Date.now();
    const recent = now - typed.current.at < typingPause;
    const text = (recent ? typed.current.text : "") + letter.toLowerCase();
    typed.current = { text, at: now };
    const match = options.findIndex(
      (option) =>
        !option.disabled && option.label.toLowerCase().startsWith(text),
    );
    if (match >= 0) setActive(match);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (disabled || event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    if (key === "Tab") {
      if (open) close();
      return;
    }
    const typing = key.length === 1 && key !== " ";
    const opens = ["ArrowDown", "ArrowUp", "Enter", " "].includes(key);
    if (!typing && !opens && key !== "Home" && key !== "End") return;
    event.preventDefault();
    if (!open) {
      if (opens || typing) show();
      if (typing) findTyped(key);
      return;
    }
    if (typing) findTyped(key);
    else if (key === "ArrowDown") move(active + 1, 1);
    else if (key === "ArrowUp") move(active - 1, -1);
    else if (key === "Home") move(0, 1);
    else if (key === "End") move(options.length - 1, -1);
    else choose(options[active]);
  }

  useDismiss({ open, onClose: close, popup: list, trigger });

  const openAtStart = useEffectEvent(() => {
    trigger.current?.focus();
    show();
  });

  useEffect(() => {
    if (!startOpen) return;
    const frame = requestAnimationFrame(() => openAtStart());
    return () => cancelAnimationFrame(frame);
  }, [startOpen]);

  const onMoved = useEffectEvent((event: Event) => {
    if (event.target !== list.current) close();
  });

  useEffect(() => {
    if (!open) return;
    const moved = (event: Event) => onMoved(event);
    document.addEventListener("scroll", moved, true);
    window.addEventListener("resize", moved);
    return () => {
      document.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", moved);
    };
  }, [open]);

  useEffect(() => {
    const box = list.current;
    const option = box?.children[active] as HTMLElement | undefined;
    if (!open || !box || !option) return;
    const bottom = option.offsetTop + option.offsetHeight;
    if (option.offsetTop < box.scrollTop) box.scrollTop = option.offsetTop;
    else if (bottom > box.scrollTop + box.clientHeight)
      box.scrollTop = bottom - box.clientHeight;
  }, [open, active]);

  return (
    <div className="group/dropdown relative w-full min-w-0">
      <div
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-controls={open ? listId : undefined}
        aria-disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={label}
        aria-required={required}
        className={`flex cursor-pointer select-none items-center justify-between gap-2 transition-[background-color,border-color] duration-150 hover:bg-hover active:bg-pressed aria-expanded:bg-overlay aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:opacity-50 group-has-[input:focus]/dropdown:border-maroon-line group-has-[input:focus]/dropdown:outline-3 group-has-[input:focus]/dropdown:outline-maroon-line/25 ${className}`}
        onClick={(event) => {
          event.preventDefault();
          if (open) close();
          else show();
        }}
        onKeyDown={onKeyDown}
        ref={trigger}
        role="combobox"
        tabIndex={disabled ? -1 : 0}
      >
        <span
          className={`min-w-0 truncate ${selected < 0 ? "text-fg-muted" : ""}`}
        >
          {options[selected]?.label ?? (value || placeholder)}
        </span>
        <LuChevronsUpDown
          aria-hidden="true"
          className="shrink-0 text-fg-muted"
          size={14}
        />
      </div>
      {required && (
        <input
          aria-label={label}
          className="pointer-events-none absolute bottom-0 left-0 h-px w-full opacity-0"
          disabled={disabled}
          onChange={() => undefined}
          onKeyDown={(event) => {
            if (event.key === "Tab") return;
            trigger.current?.focus();
            onKeyDown(event);
          }}
          required
          tabIndex={-1}
          value={value ?? ""}
        />
      )}
      {open &&
        createPortal(
          <ul
            aria-label={label}
            className="fixed z-70 overflow-y-auto overscroll-contain rounded-lg border border-line-strong bg-raised p-1 text-[13px] leading-[18px] text-fg-light shadow-[0_12px_32px_rgb(0_0_0/0.5)] [scrollbar-color:rgb(255_255_255/0.16)_transparent] [scrollbar-width:thin]"
            id={listId}
            onMouseDown={(event) => event.preventDefault()}
            ref={list}
            role="listbox"
            style={place.style}
          >
            {options.map((option, index) => (
              <li
                aria-disabled={option.disabled}
                aria-selected={index === selected}
                className={`flex min-h-[34px] cursor-pointer items-center justify-between gap-2 rounded-[5px] px-2 py-1.5 active:bg-pressed aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:opacity-40 aria-selected:text-fg pointer-coarse:min-h-11 ${index === active ? "bg-hover text-fg" : ""}`}
                id={`${listId}-${index}`}
                key={option.value}
                onClick={(event) => {
                  event.stopPropagation();
                  choose(option);
                }}
                onPointerMove={() => {
                  if (!option.disabled && index !== active) setActive(index);
                }}
                role="option"
              >
                <span className="min-w-0 overflow-hidden text-ellipsis">
                  {option.label}
                </span>
                {index === selected && (
                  <LuCheck
                    aria-hidden="true"
                    className="shrink-0 text-maroon-text"
                    size={14}
                  />
                )}
              </li>
            ))}
          </ul>,
          place.root,
        )}
    </div>
  );
}
