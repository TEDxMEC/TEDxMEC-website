"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { GoogleSignIn, PortalShell } from "@/components/PortalShell";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";

type Registration = {
  id: string;
  name: string;
  email: string;
  status: string;
  ticket_code: string | null;
  certificate_code: string | null;
  checked_in_at: string | null;
  amount: number | null;
  created_at: string;
  ticket_type: { label: string } | null;
};

export default function MyTicket() {
  const [user, setUser] = useState<User | null>(null);
  const [rows, setRows] = useState<Registration[]>([]);
  const [message, setMessage] = useState("Loading ticket…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const client = supabaseBrowser();
    async function load() {
      const { data: sessionData } = await client.auth.getSession();
      const currentUser = sessionData.session?.user ?? null;
      if (!alive) return;
      setUser(currentUser);
      if (!currentUser) {
        setMessage("");
        return;
      }
      const { data, error } = await tedxSchema().from("registrations")
        .select("id,name,email,status,ticket_code,certificate_code,checked_in_at,amount,created_at,ticket_type:ticket_types(label)")
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: false });
      if (!alive) return;
      if (error) setMessage(error.message);
      else {
        setRows((data ?? []) as unknown as Registration[]);
        setMessage(data?.length ? "" : "No ticket is registered to this account yet.");
      }
    }
    void load();
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) setRows([]);
      else void load();
    });
    const stop = watchTedxTable("registrations", load);
    return () => { alive = false; listener.subscription.unsubscribe(); stop(); };
  }, []);

  async function download(row: Registration) {
    if (!row.ticket_code) return;
    setBusy(true);
    try {
      const qr = await QRCode.toDataURL(row.ticket_code, { errorCorrectionLevel: "H", margin: 2, width: 420 });
      const image = new Image();
      image.src = qr;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 1000;
      canvas.height = 700;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Pass image could not be created");
      context.fillStyle = "#101010";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#eb0028";
      context.fillRect(0, 0, canvas.width, 18);
      context.fillStyle = "#ffffff";
      context.font = "bold 62px Arial";
      context.fillText("TEDxMEC", 70, 115);
      context.font = "28px Arial";
      context.fillText("Ideas Worth Spreading", 72, 160);
      context.font = "bold 38px Arial";
      context.fillText(row.name, 72, 270, 560);
      context.font = "24px Arial";
      context.fillText(row.ticket_type?.label ?? "TEDxMEC ticket", 72, 320);
      context.fillText(`Status: ${row.status}`, 72, 370);
      context.fillText(`Code: ${row.ticket_code}`, 72, 425, 550);
      context.drawImage(image, 620, 205, 310, 310);
      const link = document.createElement("a");
      link.download = "TEDxMEC-pass.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Pass download failed");
    } finally {
      setBusy(false);
    }
  }

  return <PortalShell><section className="portal-content">
    <p className="portal-kicker">TEDxMEC · Account</p>
    <h1>My Ticket</h1>
    {!user && <div className="portal-card"><p>Sign in with the Google account used for registration.</p><GoogleSignIn /></div>}
    {rows.map((row) => <article className="portal-card pass-card" key={row.id}>
      <div><p className="portal-kicker">{row.ticket_type?.label ?? "TEDxMEC ticket"}</p><h2>{row.name}</h2><p>{row.email}</p><p>Status: <strong>{row.status}</strong></p>
        {row.ticket_code && <><p>Pass code: <strong>{row.ticket_code}</strong></p><button className="portal-button" disabled={busy} onClick={() => void download(row)}>{busy ? "Preparing pass…" : "Download pass"}</button></>}
        {row.checked_in_at && <p>Checked in: {new Date(row.checked_in_at).toLocaleString()}</p>}
      </div>
    </article>)}
    {message && <p className="portal-message" role="status">{message}</p>}
  </section></PortalShell>;
}
