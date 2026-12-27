"use client";

import { useEffect, useState } from "react";
import { toast, toastAfterLoad } from "@/lib/toast";
import { PortalShell } from "@/components/PortalShell";
import { primaryButton } from "@/components/styles";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";

export default function AuthCallback() {
  const [message, setMessage] = useState("Finishing sign-in…");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;

    async function finish() {
      const params = new URLSearchParams(window.location.search);
      const client = supabaseBrowser();
      const { error: signInError } = await client.auth.initialize();
      if (signInError) throw signInError;

      const { data, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!data.session) {
        throw new Error(
          params.get("error_description") ?? "Sign-in was not completed",
        );
      }

      const { data: profile, error: profileError } = await tedxSchema()
        .from("profiles")
        .select("role")
        .eq("user_id", data.session.user.id)
        .maybeSingle();
      if (profileError) throw new Error(profileError.message);
      if (!alive) return;

      const isStaff =
        profile?.role === "admin" || profile?.role === "volunteer";
      toastAfterLoad("Signed in", data.session.user.email);
      window.location.replace(isStaff ? "/admin/" : "/register/");
    }

    void finish().catch((cause: unknown) => {
      if (!alive) return;
      const reason =
        cause instanceof Error
          ? cause.message
          : "Sign-in could not be completed";
      setFailed(true);
      setMessage(reason);
      toast.error("Sign-in failed", { description: reason });
    });

    return () => {
      alive = false;
    };
  }, []);

  return (
    <PortalShell title="Sign-in">
      <p className="my-4" role="status">
        {message}
      </p>
      {failed && (
        <a className={primaryButton} href="/register/">
          Back to registration
        </a>
      )}
    </PortalShell>
  );
}
