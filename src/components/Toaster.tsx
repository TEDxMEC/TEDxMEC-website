"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
} from "react";
import {
  LuCircleCheck,
  LuInfo,
  LuLoaderCircle,
  LuOctagonX,
  LuTriangleAlert,
  LuX,
} from "react-icons/lu";
import {
  currentToasts,
  noToasts,
  showSavedToast,
  toast,
  watchToasts,
  type ToastItem,
} from "@/lib/toast";

const gap = 12;
const visibleCount = 3;
const swipeDistance = 60;

const icons = {
  default: null,
  success: <LuCircleCheck className="text-emerald-300" size={16} />,
  error: <LuOctagonX className="text-maroon-text" size={16} />,
  warning: <LuTriangleAlert className="text-amber" size={16} />,
  info: <LuInfo className="text-fg-light" size={16} />,
  loading: (
    <LuLoaderCircle className="animate-spin text-fg-light" size={16} />
  ),
};

const button =
  "shrink-0 cursor-pointer border-0 font-[inherit] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-maroon-line";

function Toast({
  item,
  index,
  expanded,
  paused,
  offset,
  frontHeight,
  onHeight,
}: {
  item: ToastItem;
  index: number;
  expanded: boolean;
  paused: boolean;
  offset: number;
  frontHeight: number;
  onHeight: (id: string, height: number) => void;
}) {
  const content = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const timeLeft = useRef(0);
  const [height, setHeight] = useState(0);
  const [swipe, setSwipe] = useState({ x: 0, y: 0, dragging: false });
  const { id, version, duration = Infinity, leaving, action } = item;
  const hidden = index >= visibleCount;
  const spread = expanded || index === 0;

  useEffect(() => {
    const box = content.current;
    if (!box) return;
    const observer = new ResizeObserver(() => {
      setHeight(box.offsetHeight);
      onHeight(id, box.offsetHeight);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [id, onHeight]);

  useEffect(() => {
    timeLeft.current = duration;
  }, [duration, version]);

  useEffect(() => {
    if (paused || leaving || !Number.isFinite(duration)) return;
    const started = Date.now();
    const timer = window.setTimeout(() => toast.dismiss(id), timeLeft.current);
    return () => {
      window.clearTimeout(timer);
      timeLeft.current -= Date.now() - started;
    };
  }, [duration, id, leaving, paused, version]);

  function onPointerDown(event: PointerEvent<HTMLLIElement>) {
    if (event.button !== 0 || leaving) return;
    if ((event.target as Element).closest("button")) return;
    start.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLLIElement>) {
    if (!start.current) return;
    const x = event.clientX - start.current.x;
    const y = event.clientY - start.current.y;
    const sideways = Math.abs(x) > Math.abs(y);
    setSwipe({
      x: sideways ? x : 0,
      y: sideways ? 0 : Math.min(0, y),
      dragging: true,
    });
  }

  function onPointerEnd(event: PointerEvent<HTMLLIElement>) {
    if (!start.current) return;
    start.current = null;
    const far = Math.max(Math.abs(swipe.x), -swipe.y) > swipeDistance;
    if (event.type === "pointerup" && far) {
      setSwipe({
        x: Math.sign(swipe.x) * window.innerWidth,
        y: swipe.y && frontHeight * -2,
        dragging: false,
      });
      toast.dismiss(id);
    } else setSwipe({ x: 0, y: 0, dragging: false });
  }

  const shift = expanded ? offset : index * gap;
  const swiped = swipe.x !== 0 || swipe.y !== 0;
  const drop = leaving && !swiped ? -(frontHeight + 80) : 0;
  const scale = expanded ? 1 : 1 - index * 0.05;

  return (
    <li
      className={`absolute inset-x-0 top-0 m-0 origin-bottom touch-none select-none rounded-lg border border-solid border-line-strong bg-raised text-fg shadow-2xl starting:-translate-y-full starting:opacity-0 ${hidden || leaving ? "pointer-events-none opacity-0" : "pointer-events-auto"} ${swipe.dragging ? "" : "transition-[transform,translate,opacity,height] duration-300 ease-out"}`}
      inert={hidden || leaving}
      onPointerCancel={onPointerEnd}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      style={{
        height: (spread ? height : frontHeight) || undefined,
        transform: `translate(${swipe.x}px, ${swipe.y + drop + shift}px) scale(${scale})`,
        zIndex: 100 - index,
      }}
    >
      <div className="h-full overflow-hidden rounded-lg">
        <div
          aria-atomic="true"
          className={`flex items-center gap-3 p-4 transition-opacity duration-200 ${spread ? "" : "opacity-0"}`}
          ref={content}
          role={item.type === "error" ? "alert" : "status"}
        >
          {icons[item.type] && (
            <span aria-hidden="true" className="shrink-0">
              {icons[item.type]}
            </span>
          )}
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <p className="m-0 text-[13px] font-medium leading-5">
              {item.title}
            </p>
            {item.description && (
              <p className="m-0 mt-0.5 text-xs leading-[18px] text-fg-light">
                {item.description}
              </p>
            )}
          </div>
          {action && (
            <button
              className={`${button} h-[26px] rounded-md bg-overlay px-2.5 text-xs font-medium text-fg shadow-control hover:bg-hover active:bg-pressed`}
              onClick={() => {
                toast.dismiss(id);
                action.onClick();
              }}
              type="button"
            >
              {action.label}
            </button>
          )}
          <button
            aria-label="Close notification"
            className={`${button} relative grid h-[26px] w-[26px] place-items-center rounded-md bg-transparent p-0 text-fg-muted after:absolute after:-inset-2 after:content-[''] hover:bg-hover hover:text-fg active:bg-pressed`}
            onClick={() => toast.dismiss(id)}
            onMouseDown={(event) => event.preventDefault()}
            type="button"
          >
            <LuX aria-hidden="true" size={14} />
          </button>
        </div>
      </div>
    </li>
  );
}

export default function Toaster() {
  const toasts = useSyncExternalStore(watchToasts, currentToasts, noToasts);
  const list = useRef<HTMLOListElement>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [expanded, setExpanded] = useState(false);
  const [area, setArea] = useState(0);
  const [away, setAway] = useState(false);
  const [onHeight] = useState(
    () => (id: string, height: number) =>
      setHeights((current) => ({ ...current, [id]: height })),
  );
  const showing = toasts.filter((item) => !item.leaving);
  const frontHeight = heights[(showing[0] ?? toasts[0])?.id] ?? 0;

  const spreadHeight = showing
    .slice(0, visibleCount)
    .reduce((total, { id }) => total + (heights[id] ?? 0) + gap, -gap);

  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setArea((current) =>
        expanded ? Math.max(current, spreadHeight) : 0,
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [expanded, spreadHeight]);

  useEffect(() => {
    const frame = requestAnimationFrame(showSavedToast);
    const onVisibility = () => setAway(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setExpanded(
        Boolean(
          toasts.length > 0 &&
          list.current?.matches(":hover, :has(:focus-visible)"),
        ),
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [toasts.length]);

  return (
    <section
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-4 top-4 z-[80] font-[system-ui,Arial,sans-serif] sm:left-auto sm:w-[360px] [body:has(.admin-root,[aria-modal=true])_&]:top-14"
      data-toaster
    >
      <ol
        className={`m-0 list-none p-0 ${expanded ? "pointer-events-auto" : ""}`}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setExpanded(false);
        }}
        onFocus={() => setExpanded(true)}
        onPointerEnter={() => setExpanded(true)}
        onPointerLeave={() => setExpanded(false)}
        ref={list}
        style={{ height: expanded ? Math.max(area, spreadHeight, 0) : 0 }}
      >
        {toasts.map((item) => {
          const place = showing.indexOf(item);
          const index = Math.max(0, place);
          const offset = showing
            .slice(0, index)
            .reduce((total, { id }) => total + (heights[id] ?? 0) + gap, 0);
          return (
            <Toast
              expanded={expanded}
              frontHeight={frontHeight}
              index={index}
              item={item}
              key={item.id}
              offset={offset}
              onHeight={onHeight}
              paused={expanded || away}
            />
          );
        })}
      </ol>
    </section>
  );
}
