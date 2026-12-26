"use client";

import { useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function AuthCallback() {
  const [message, setMessage] = useState("Finishing sign-in…");

  useEffect(() => {
    let alive = true;
    async function finish() {
      const client = supabaseBrowser();
      const code = new URLSearchParams(window.location.search).get("code");
      const result = code ? await client.auth.exchangeCodeForSession(code) : await client.auth.getSession();
      if (!alive) return;
      if (result.error) setMessage(result.error.message);
      else window.location.replace("/tickets/");
    }
    void finish().catch((cause: unknown) => setMessage(cause instanceof Error ? cause.message : "Sign-in could not be completed"));
    return () => { alive = false; };
  }, []);

  return <PortalShell><section className="portal-content"><h1>Sign-in</h1><p role="status">{message}</p></section></PortalShell>;
}
