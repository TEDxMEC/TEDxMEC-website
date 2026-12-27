"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";

const arrow =
  "grid size-11 place-items-center rounded-[5px] not-disabled:hover:bg-[#2a2222] not-disabled:active:bg-[#0b0909] disabled:opacity-30";

export function Slides({
  children,
  label,
  start = 0,
}: {
  children: ReactNode;
  label: string;
  start?: number;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(start);
  const count = Children.count(children);

  useEffect(() => {
    const box = row.current;
    if (box) box.scrollLeft = start * box.clientWidth;
  }, [start]);

  function show(index: number) {
    const box = row.current;
    box?.scrollTo({ left: index * box.clientWidth, behavior: "smooth" });
  }

  return (
    <>
      <div
        aria-label={label}
        className="flex snap-x snap-mandatory items-start overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
        onScroll={({ currentTarget: box }) =>
          setCurrent(Math.round(box.scrollLeft / box.clientWidth))
        }
        ref={row}
        role="group"
        tabIndex={count > 1 ? 0 : undefined}
      >
        {Children.map(children, (child) => (
          <div className="w-full shrink-0 snap-center">{child}</div>
        ))}
      </div>
      {count > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            aria-label="Previous"
            className={arrow}
            disabled={current === 0}
            onClick={() => show(current - 1)}
            type="button"
          >
            <LuChevronLeft aria-hidden="true" size={20} />
          </button>
          <span aria-live="polite">
            {current + 1} of {count}
          </span>
          <button
            aria-label="Next"
            className={arrow}
            disabled={current === count - 1}
            onClick={() => show(current + 1)}
            type="button"
          >
            <LuChevronRight aria-hidden="true" size={20} />
          </button>
        </div>
      )}
    </>
  );
}
