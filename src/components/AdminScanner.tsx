"use client";

import { BrowserQRCodeReader } from "@zxing/browser";
import { useEffect, useRef, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";

export default function AdminScanner() {
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const [active, setActive] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("Camera access is needed to scan a pass. Manual code entry is also available.");

  useEffect(() => {
    if (!active || !video.current) return;
    let mounted = true;
    let stop: (() => void) | undefined;
    const reader = new BrowserQRCodeReader();
    const start = reader.decodeFromVideoDevice(undefined, video.current, async (result, _error, controls) => {
      stop = () => controls.stop();
      if (!mounted || !result || busy.current) return;
      busy.current = true;
      setCode(result.getText());
      await checkIn(result.getText());
      busy.current = false;
    });
    void start.then((controls) => {
      stop = () => controls.stop();
      if (!mounted) stop();
    }).catch((cause: unknown) => {
      if (mounted) setMessage(cause instanceof Error ? cause.message : "Camera could not be started");
    });
    return () => { mounted = false; stop?.(); };
  }, [active]);

  async function checkIn(ticketCode: string) {
    if (!ticketCode.trim()) return setMessage("Enter a pass code.");
    setMessage("Checking pass…");
    const { data, error } = await tedxSchema().rpc("check_in", { code: ticketCode.trim() });
    if (error) setMessage(error.message);
    else setMessage(`Checked in: ${data?.[0]?.attendee_name ?? "pass accepted"}`);
  }

  return <AdminShell adminOnly={false}><div className="admin-inner">
    <div className="admin-toolbar"><h2>Pass scanner</h2><button className="portal-button" onClick={() => setActive(!active)}>{active ? "Stop camera" : "Start camera"}</button></div>
    <p className="portal-note">The database validates staff role, ticket status and single-use check-in. Camera access depends on HTTPS and device permission.</p>
    <video ref={video} className="scanner-video" muted playsInline />
    <form className="portal-card scanner-manual" onSubmit={(event) => { event.preventDefault(); void checkIn(code); }}><label className="portal-label">Pass code<input value={code} onChange={(event) => setCode(event.target.value)} /></label><button className="portal-button">Check in</button></form>
    <p role="status" className="portal-message">{message}</p>
  </div></AdminShell>;
}
