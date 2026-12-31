"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "@/lib/toast";
import { Avatar, accountName } from "@/components/account/Avatar";
import { CertificatesDialog } from "@/components/account/CertificatesDialog";
import { TicketsDialog } from "@/components/account/TicketsDialog";
import { loadPasses, onTicketEvents, type Pass } from "@/lib/passes";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";
import { useDismiss } from "@/lib/useDismiss";

const menuText =
  "mb-1.5 overflow-hidden text-ellipsis border-b border-edge px-3 py-2.5";
const menuItem =
  "flex min-h-11 w-full items-center rounded-[5px] px-3 py-2.5 text-left hover:bg-[#2a2222] active:bg-[#0b0909]";

function Account({ user }: { user: User }) {
  const [passes, setPasses] = useState<Pass[]>([]);
  const [open, setOpen] = useState<"menu" | "tickets" | "certificates" | null>(
    null,
  );
  const [openId, setOpenId] = useState<string>();
  const [canOpenAdmin, setCanOpenAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useDismiss({
    open: open === "menu",
    onClose: () => setOpen(null),
    popup: menu,
    trigger: button,
  });

  function refresh() {
    return loadPasses()
      .then((loaded) => {
        setPasses(loaded);
        setMessage("");
      })
      .catch(() => setMessage("Your tickets could not be loaded."));
  }

  useEffect(() => {
    void refresh();
    return onTicketEvents(
      () => void refresh(),
      (id) =>
        void refresh().then(() => {
          setOpenId(id);
          setOpen("tickets");
        }),
    );
  }, []);

  useEffect(() => {
    let active = true;
    void tedxSchema()
      .from("profiles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setCanOpenAdmin(["admin", "volunteer"].includes(data?.role));
      });
    return () => {
      active = false;
    };
  }, [user.id, open]);

  async function signOut() {
    const { error } = await supabaseBrowser().auth.signOut();
    toast.result(error, "Signed out", "Sign out failed");
  }

  const name = accountName(user);
  const tickets = passes.filter((pass) => pass.status === "registered");
  const certificates = passes.filter((pass) => pass.certificate_ready);
  const refundDue = passes.some((pass) => pass.status === "refund_due");

  return (
    <div className="fixed bottom-5 left-5 z-40 font-site" data-account>
      <button
        aria-expanded={open === "menu"}
        aria-label="My account"
        className="grid size-12 place-items-center overflow-hidden rounded-full border-2 border-tedx bg-maroon text-[20px] font-bold text-white transition-[border-color,background-color] duration-150 hover:border-[#ff7d8d] hover:bg-maroon-hover active:border-[#7d0016] active:bg-maroon-pressed"
        onClick={() => {
          setOpen(open === "menu" ? null : "menu");
          if (open !== "menu") void refresh();
        }}
        ref={button}
        type="button"
      >
        <Avatar size={48} user={user} />
      </button>
      {open === "menu" && (
        <div
          aria-label="My account"
          className="absolute bottom-15 left-0 w-[min(260px,calc(100vw-40px))] rounded-lg border border-edge-strong bg-[#161414] p-1.5 text-cream shadow-[0_18px_50px_#000a]"
          ref={menu}
          role="dialog"
        >
          <p className={menuText}>
            {name}
            <br />
            <small className="text-[length:smaller] text-ash">{user.email}</small>
          </p>
          {canOpenAdmin && (
            <Link
              className={menuItem}
              href="/admin/"
              onClick={() => setOpen(null)}
            >
              Admin panel
            </Link>
          )}
          {tickets.some((pass) => pass.ticket_code) && (
            <button
              className={menuItem}
              onClick={() => {
                setOpenId(undefined);
                setOpen("tickets");
              }}
              type="button"
            >
              {tickets.length > 1 ? "My tickets" : "My ticket"}
            </button>
          )}
          {certificates.length > 0 && (
            <button
              className={menuItem}
              onClick={() => setOpen("certificates")}
              type="button"
            >
              {certificates.length > 1 ? "My certificates" : "My certificate"}
            </button>
          )}
          <button
            className={menuItem}
            onClick={() => void signOut()}
            type="button"
          >
            Sign out
          </button>
          {refundDue && (
            <p className={menuText}>
              Your payment needs a refund. The team will contact you.
            </p>
          )}
          {message && (
            <p className={menuText} role="alert">
              {message}
            </p>
          )}
        </div>
      )}
      {open === "tickets" && (
        <TicketsDialog
          onClose={() => setOpen(null)}
          onRefresh={refresh}
          openId={openId}
          passes={tickets}
        />
      )}
      {open === "certificates" && (
        <CertificatesDialog
          onClose={() => setOpen(null)}
          passes={certificates}
        />
      )}
    </div>
  );
}

function SignedInAccount() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const { data: listener } = supabaseBrowser().auth.onAuthStateChange(
      (_event, session) => setUser(session?.user ?? null),
    );
    return () => listener.subscription.unsubscribe();
  }, []);

  return user && <Account key={user.id} user={user} />;
}

export default function AccountMenu() {
  const pathname = usePathname();
  if (pathname.startsWith("/admin") || pathname.startsWith("/auth")) return null;
  return <SignedInAccount />;
}
