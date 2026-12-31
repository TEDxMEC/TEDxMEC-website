"use client";

import { useEffect, useRef, useState } from "react";
import type { IconType } from "react-icons";
import { LuSearch, LuUserRound } from "react-icons/lu";
import {
  searchPeople,
  searchPlaces,
  type Person,
  type SearchTarget,
} from "@/lib/adminSearch";
import { useDismiss } from "@/lib/useDismiss";

export function AdminSearch({
  admin,
  pages,
  onClose,
  onOpen,
}: {
  admin: boolean;
  pages: { href: string; label: string; icon: IconType }[];
  onClose: () => void;
  onOpen: (target: SearchTarget) => void;
}) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{
    text: string;
    people: Person[];
    error: string;
  }>({ text: "", people: [], error: "" });
  const list = useRef<HTMLUListElement>(null);
  const popup = useRef<HTMLFormElement>(null);
  useDismiss({ open: true, onClose, popup });
  const query = text.trim();
  const canSearchPeople = query.length >= 2;

  useEffect(() => {
    if (!canSearchPeople) return;
    let current = true;
    const timer = window.setTimeout(() => {
      searchPeople(query, admin)
        .then((people) => {
          if (current) setFound({ text: query, people, error: "" });
        })
        .catch((cause: unknown) => {
          if (current)
            setFound({
              text: query,
              people: [],
              error:
                cause instanceof Error ? cause.message : "Search failed",
            });
        });
    }, 250);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [admin, canSearchPeople, query]);

  useEffect(() => {
    list.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const ready = canSearchPeople && found.text === query;
  const places = searchPlaces(query, pages, admin).map(({ page, view }) => ({
    key: `${page.href}${view ?? ""}`,
    group: "Pages",
    icon: page.icon,
    name: view ? `${page.label} › ${view}` : page.label,
    detail: "",
    target: { href: page.href, view } as SearchTarget,
  }));
  const people = (ready ? found.people : []).map((person) => ({
    key: person.key,
    group: "People",
    icon: LuUserRound,
    name: person.name,
    detail: person.detail,
    target: { href: person.href, find: person.find } as SearchTarget,
  }));
  const results = [...places, ...people];
  const selected = Math.min(active, results.length - 1);

  function onKeyDown(event: React.KeyboardEvent) {
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!move || results.length === 0) return;
    event.preventDefault();
    setActive((selected + move + results.length) % results.length);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[15vh]">
      <div aria-hidden="true" className="absolute inset-0 bg-black/60" />
      <form
        aria-label="Search"
        className="relative w-full max-w-lg overflow-hidden rounded-lg border border-line-strong bg-surface shadow-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          if (results[selected]) onOpen(results[selected].target);
        }}
        ref={popup}
        role="dialog"
      >
        <label className="flex h-12 items-center gap-3 border-b border-line px-4 text-fg-muted">
          <LuSearch aria-hidden="true" size={16} />
          <span className="sr-only">Search</span>
          <input
            aria-activedescendant={
              results[selected] ? `search-${selected}` : undefined
            }
            aria-controls="search-results"
            aria-expanded="true"
            autoComplete="off"
            autoFocus
            className="w-full text-sm text-fg outline-none placeholder:text-fg-muted"
            onChange={(event) => {
              setText(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search people, pages and settings…"
            role="combobox"
            value={text}
          />
        </label>
        <ul
          className="max-h-80 overflow-y-auto p-2"
          id="search-results"
          ref={list}
          role="listbox"
        >
          {results.map((item, index) => {
            const Icon = item.icon;
            return (
              <li key={item.key} role="presentation">
                {item.group !== results[index - 1]?.group && (
                  <p className="px-3 pb-1 pt-2 text-xs text-fg-muted">
                    {item.group}
                  </p>
                )}
                <button
                  aria-selected={index === selected}
                  className={`flex min-h-9 w-full items-center gap-3 rounded-md px-3 py-1.5 text-left outline-none hover:bg-hover hover:text-fg active:bg-pressed ${index === selected ? "bg-raised text-fg" : "text-fg-light"}`}
                  id={`search-${index}`}
                  onClick={() => onOpen(item.target)}
                  role="option"
                  tabIndex={-1}
                  type="button"
                >
                  <Icon
                    aria-hidden="true"
                    className="shrink-0"
                    size={16}
                    strokeWidth={1.5}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{item.name}</span>
                    {item.detail && (
                      <span className="block truncate text-xs text-fg-muted">
                        {item.detail}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {canSearchPeople && (!ready || found.error || !results.length) && (
          <p className="px-5 pb-4 text-fg-muted" role="status">
            {!ready
              ? "Searching people…"
              : found.error || `Nothing found for “${query}”`}
          </p>
        )}
      </form>
    </div>
  );
}
