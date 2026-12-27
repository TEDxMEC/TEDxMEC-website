"use client";

import { BrowserQRCodeReader } from "@zxing/browser";
import { useEffect, useRef, useState } from "react";
import { LuCamera, LuCameraOff, LuScanLine } from "react-icons/lu";
import AdminShell from "@/components/admin/AdminShell";
import { toast } from "@/lib/toast";
import { tedxSchema } from "@/lib/supabase/browser";
import {
  adminButton,
  adminCard,
  adminInput,
  adminSecondaryButton,
} from "@/components/admin/AdminPrimitives";

const rescanAfter = 3000;

export default function AdminScanner() {
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const lastScan = useRef({ code: "", at: 0 });
  const [active, setActive] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState(
    "Camera access is needed to scan a pass. Manual code entry is also available.",
  );

  useEffect(() => {
    if (!active || !video.current) return;
    let mounted = true;
    let stop: (() => void) | undefined;
    const reader = new BrowserQRCodeReader();
    const start = reader.decodeFromVideoDevice(
      undefined,
      video.current,
      async (result, _error, controls) => {
        stop = () => controls.stop();
        if (!mounted || !result || busy.current) return;
        const scanned = result.getText();
        const last = lastScan.current;
        const stillThere =
          scanned === last.code && Date.now() - last.at < rescanAfter;
        lastScan.current = { code: scanned, at: Date.now() };
        if (stillThere) return;
        busy.current = true;
        setCode(scanned);
        await checkIn(scanned);
        lastScan.current.at = Date.now();
        busy.current = false;
      },
    );
    void start
      .then((controls) => {
        stop = () => controls.stop();
        if (!mounted) stop();
      })
      .catch((cause: unknown) => {
        if (mounted)
          setMessage(
            cause instanceof Error
              ? cause.message
              : "Camera could not be started",
          );
      });
    return () => {
      mounted = false;
      stop?.();
    };
  }, [active]);

  async function checkIn(ticketCode: string) {
    const cleaned = ticketCode.replace(/[^a-z0-9]/gi, "").toUpperCase();
    if (!cleaned)
      return void toast.error("Enter a pass code", { id: "scan" });
    setMessage("Checking pass…");
    const { data, error } = await tedxSchema().rpc("check_in", {
      code: cleaned,
    });
    const person = data?.[0];
    if (error || !person) {
      const reason = error?.message ?? "Please try again.";
      setMessage(`Not checked in: ${reason}`);
      toast.error("Not checked in", { id: "scan", description: reason });
      return;
    }
    const description = `${person.attendee_name} · ${person.attendee_role}`;
    if (person.already) {
      const time = new Date(person.checked_in_at).toLocaleString();
      setMessage(`Already checked in: ${description}, ${time}`);
      toast.warning("Already checked in", {
        id: "scan",
        description: `${description}, ${time}`,
      });
      return;
    }
    setMessage(`Checked in: ${description}`);
    toast.success("Checked in", { id: "scan", description });
  }

  return (
    <AdminShell adminOnly={false}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-title text-2xl font-medium">Scan passes</h1>
              <p className="mt-1 text-fg-light">
                Each pass can be checked in once.
              </p>
            </div>
            <button
              className={`${active ? adminSecondaryButton : adminButton} h-[34px]`}
              onClick={() => setActive(!active)}
            >
              {active ? (
                <LuCameraOff aria-hidden="true" size={14} />
              ) : (
                <LuCamera aria-hidden="true" size={14} />
              )}
              {active ? "Stop camera" : "Start camera"}
            </button>
          </div>
          <div
            className={`${adminCard} relative mt-6 aspect-[4/3] max-h-[56vh] w-full`}
          >
            <video
              className="h-full w-full object-cover"
              muted
              playsInline
              ref={video}
            />
            {!active && (
              <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 text-fg-muted">
                <LuScanLine aria-hidden="true" size={28} strokeWidth={1.5} />
                Camera is off
              </div>
            )}
          </div>
          <p
            className="mt-4 rounded-md border border-line bg-surface px-4 py-3 text-fg-light"
            role="status"
          >
            {message}
          </p>
          <form
            className={`${adminCard} mt-4 flex items-end gap-3 p-4`}
            onSubmit={(event) => {
              event.preventDefault();
              void checkIn(code);
            }}
          >
            <label className="grid flex-1 gap-2 text-fg-light">
              Pass code
              <input
                autoCapitalize="characters"
                autoComplete="off"
                className={`${adminInput} font-code uppercase tracking-widest`}
                onChange={(event) => setCode(event.target.value)}
                spellCheck={false}
                value={code}
              />
            </label>
            <button className={`${adminButton} h-[34px]`}>Check in</button>
          </form>
        </div>
      </div>
    </AdminShell>
  );
}
