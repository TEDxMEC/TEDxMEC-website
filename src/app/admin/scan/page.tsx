"use client";

import { BrowserQRCodeReader } from "@zxing/browser";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
  LuCameraOff,
  LuCircleCheck,
  LuCircleX,
  LuLoaderCircle,
  LuTriangleAlert,
} from "react-icons/lu";
import AdminShell from "@/components/admin/AdminShell";
import { toast } from "@/lib/toast";
import { tedxSchema } from "@/lib/supabase/browser";
import { showTime } from "@/lib/showTime";
import {
  adminButton,
  adminCard,
  adminInput,
  adminSecondaryButton,
} from "@/components/admin/AdminPrimitives";

type Outcome = "checking" | "success" | "already" | "failed";

type Result = {
  outcome: Outcome;
  name?: string;
  detail?: string;
};

const rescanAfter = 3000;
const resultStays = 3000;

const looks: Record<
  Outcome,
  { title: string; icon: IconType; panel: string; frame: string; buzz: number[] }
> = {
  checking: {
    title: "Checking…",
    icon: LuLoaderCircle,
    panel: "bg-black/70",
    frame: "border-white",
    buzz: [40],
  },
  success: {
    title: "Checked in",
    icon: LuCircleCheck,
    panel: "bg-emerald-700/90",
    frame: "border-emerald-300",
    buzz: [200],
  },
  already: {
    title: "Already checked in",
    icon: LuTriangleAlert,
    panel: "bg-amber-700/90",
    frame: "border-amber",
    buzz: [100, 80, 100],
  },
  failed: {
    title: "Not checked in",
    icon: LuCircleX,
    panel: "bg-red-800/90",
    frame: "border-red-400",
    buzz: [300, 100, 300],
  },
};

const corners = [
  "top-0 left-0 rounded-tl-2xl border-t-4 border-l-4",
  "top-0 right-0 rounded-tr-2xl border-t-4 border-r-4",
  "bottom-0 left-0 rounded-bl-2xl border-b-4 border-l-4",
  "right-0 bottom-0 rounded-br-2xl border-r-4 border-b-4",
];

function vibrate(pattern: number[]) {
  if ("vibrate" in navigator) navigator.vibrate(pattern);
}

function cameraProblem(cause: unknown) {
  const name = cause instanceof Error ? cause.name : "";
  if (name === "NotAllowedError")
    return "Camera access is blocked. Allow the camera for this site in your browser, then try again.";
  if (name === "NotFoundError") return "No camera was found on this device.";
  if (name === "NotReadableError")
    return "Another app is using the camera. Close it, then try again.";
  return "The camera could not be started.";
}

function Scanner() {
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const lastScan = useRef({ code: "", at: 0 });
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [code, setCode] = useState("");

  function finish(next: Result) {
    setResult(next);
    vibrate(looks[next.outcome].buzz);
  }

  async function checkIn(ticketCode: string) {
    const cleaned = ticketCode.replace(/[^a-z0-9]/gi, "").toUpperCase();
    if (busy.current) return;
    if (!cleaned)
      return void toast.error("Enter a pass code", { id: "scan" });
    busy.current = true;
    finish({ outcome: "checking" });
    const { data, error } = await tedxSchema().rpc("check_in", {
      code: cleaned,
    });
    busy.current = false;
    const person = data?.[0];
    if (error || !person) {
      const reason = error?.message ?? "Please try again.";
      setCode(cleaned.slice(0, 32));
      finish({ outcome: "failed", detail: reason });
      toast.error("Not checked in", { id: "scan", description: reason });
      return;
    }
    setCode("");
    const name = person.attendee_name;
    const description = `${name} · ${person.attendee_role}`;
    if (person.already) {
      const time = showTime(person.checked_in_at);
      finish({ outcome: "already", name, detail: time });
      toast.warning("Already checked in", {
        id: "scan",
        description: `${description}, ${time}`,
      });
      return;
    }
    finish({ outcome: "success", name, detail: person.attendee_role });
    toast.success("Checked in", { id: "scan", description });
  }

  const onScan = useEffectEvent(async (scanned: string) => {
    if (busy.current) return;
    const last = lastScan.current;
    const stillThere =
      scanned === last.code && Date.now() - last.at < rescanAfter;
    lastScan.current = { code: scanned, at: Date.now() };
    if (stillThere) return;
    await checkIn(scanned);
    lastScan.current.at = Date.now();
  });

  useEffect(() => {
    let stop: (() => void) | undefined;
    let closed = false;
    async function start() {
      if (closed || !video.current) return;
      if (!navigator.mediaDevices) {
        setProblem("The camera only works on a secure https:// link.");
        setCamera("off");
        return;
      }
      try {
        const controls = await new BrowserQRCodeReader(undefined, {
          delayBetweenScanAttempts: 150,
        }).decodeFromVideoDevice(undefined, video.current, (found) => {
          if (found && !closed) void onScan(found.getText());
        });
        if (closed) return controls.stop();
        stop = () => controls.stop();
        setCamera("on");
      } catch (cause) {
        if (closed) return;
        setProblem(cameraProblem(cause));
        setCamera("off");
      }
    }
    const timer = window.setTimeout(() => void start(), 0);
    return () => {
      closed = true;
      window.clearTimeout(timer);
      stop?.();
    };
  }, [attempt]);

  useEffect(() => {
    function onVisible() {
      const stream = video.current?.srcObject as MediaStream | null;
      const ended = stream
        ?.getTracks()
        .some((track) => track.readyState === "ended");
      if (document.visibilityState === "visible" && ended)
        setAttempt((current) => current + 1);
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    if (!result || result.outcome === "checking") return;
    const timer = window.setTimeout(() => setResult(null), resultStays);
    return () => window.clearTimeout(timer);
  }, [result]);

  const look = result && looks[result.outcome];
  const Icon = look?.icon;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-xl px-4 py-6 sm:px-6 md:py-10">
        <h1 className="font-title text-2xl font-medium">Scan passes</h1>
        <p className="mt-1 text-fg-light">
          Hold the QR code inside the frame. Each pass can be checked in once.
        </p>
        <div
          className={`${adminCard} relative mt-5 aspect-square max-h-[56dvh] w-full bg-black`}
        >
          <video
            className="size-full object-cover"
            muted
            playsInline
            ref={video}
          />
          {camera === "on" && (
            <div
              aria-hidden="true"
              className="absolute inset-0 m-auto aspect-square h-3/5"
            >
              {corners.map((corner) => (
                <span
                  className={`absolute size-10 transition-colors ${corner} ${look?.frame ?? "border-white/80"}`}
                  key={corner}
                />
              ))}
              {!result && (
                <span className="absolute inset-x-3 top-0 h-0.5 animate-scan rounded-full bg-tedx shadow-[0_0_14px_2px_var(--color-tedx)] motion-reduce:hidden" />
              )}
            </div>
          )}
          {camera === "starting" && (
            <p className="absolute inset-0 grid place-content-center text-fg-light">
              Starting camera…
            </p>
          )}
          {camera === "off" && (
            <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-6 text-center text-fg-light">
              <LuCameraOff aria-hidden="true" size={28} strokeWidth={1.5} />
              <p role="alert">{problem}</p>
              <button
                className={adminSecondaryButton}
                onClick={() => {
                  setCamera("starting");
                  setAttempt(attempt + 1);
                }}
                type="button"
              >
                Try again
              </button>
            </div>
          )}
          <div role="status">
            {result && look && Icon && (
              <div
                className={`absolute inset-0 grid animate-pop place-content-center justify-items-center gap-2 p-6 text-center text-white wrap-anywhere motion-reduce:animate-none ${look.panel}`}
                key={result.outcome}
              >
                <Icon
                  aria-hidden="true"
                  className={
                    result.outcome === "checking" ? "animate-spin" : undefined
                  }
                  size={72}
                  strokeWidth={1.5}
                />
                <p className="font-title text-2xl font-semibold">
                  {look.title}
                </p>
                {result.name && <p className="text-xl">{result.name}</p>}
                {result.detail && (
                  <p className="text-sm first-letter:uppercase">
                    {result.detail}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="my-5 flex items-center gap-4 text-fg-muted">
          <span aria-hidden="true" className="h-px flex-1 bg-line-strong" />
          OR
          <span aria-hidden="true" className="h-px flex-1 bg-line-strong" />
        </div>
        <form
          className={`${adminCard} flex items-end gap-3 p-4`}
          onSubmit={(event) => {
            event.preventDefault();
            void checkIn(code);
          }}
        >
          <label className="grid flex-1 gap-2 text-fg-light">
            Type the pass code
            <input
              autoCapitalize="characters"
              autoComplete="off"
              className={`${adminInput} font-code uppercase tracking-widest`}
              onChange={(event) => setCode(event.target.value)}
              spellCheck={false}
              value={code}
            />
          </label>
          <button
            className={`${adminButton} h-[34px]`}
            disabled={result?.outcome === "checking"}
          >
            Check in
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AdminScanner() {
  return (
    <AdminShell adminOnly={false}>
      <Scanner />
    </AdminShell>
  );
}
