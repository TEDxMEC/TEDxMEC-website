"use client";

import { BrowserQRCodeReader } from "@zxing/browser";
import { useEffect, useRef, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import {
  AdminPageTitle,
  adminButton,
  adminCard,
  adminInput,
  adminLabel,
  adminSecondaryButton,
} from "@/components/AdminPrimitives";

export default function AdminScanner() {
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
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
        busy.current = true;
        setCode(result.getText());
        await checkIn(result.getText());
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
    if (!ticketCode.trim()) return setMessage("Enter a pass code.");
    setMessage("Checking pass…");
    const { data, error } = await tedxSchema().rpc("check_in", {
      code: ticketCode.trim(),
    });
    if (error) setMessage(error.message);
    else
      setMessage(`Checked in: ${data?.[0]?.attendee_name ?? "pass accepted"}`);
  }

  return (
    <AdminShell adminOnly={false}>
      <div className="space-y-5">
        <AdminPageTitle
          title="Pass scanner"
          action={
            <button
              className={active ? adminSecondaryButton : adminButton}
              onClick={() => setActive(!active)}
            >
              {active ? "Stop camera" : "Start camera"}
            </button>
          }
        />
        <p className="text-xs text-zinc-500">
          The database validates staff role, ticket status and single-use
          check-in. Camera access depends on HTTPS and device permission.
        </p>
        <video
          ref={video}
          className="mx-auto block max-h-[56vh] w-full max-w-3xl rounded-md border border-zinc-800 bg-black object-cover"
          muted
          playsInline
        />
        <form
          className={`${adminCard} flex flex-col gap-3 sm:flex-row sm:items-end`}
          onSubmit={(event) => {
            event.preventDefault();
            void checkIn(code);
          }}
        >
          <label className={`${adminLabel} flex-1`}>
            Pass code
            <input
              className={adminInput}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
          <button className={adminButton}>Check in</button>
        </form>
        <p
          role="status"
          className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-400"
        >
          {message}
        </p>
      </div>
    </AdminShell>
  );
}
