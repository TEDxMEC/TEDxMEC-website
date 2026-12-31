"use client";

import Image from "next/image";
import { useEffect, useEffectEvent, useState } from "react";
import { LuLockKeyhole } from "react-icons/lu";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/Dialog";
import { Slides } from "@/components/account/Slides";
import { primaryButton } from "@/components/styles";
import {
  downloadImage,
  drawTicket,
  releaseText,
  ticketQr,
  type Pass,
} from "@/lib/passes";
import { watchTedxTable } from "@/lib/realtime";

export function TicketsDialog({
  passes,
  openId,
  onClose,
  onRefresh,
}: {
  passes: Pass[];
  openId?: string;
  onClose: () => void;
  onRefresh: () => Promise<void>;
}) {
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const start = Math.max(
    0,
    passes.findIndex((pass) => pass.id === openId),
  );

  const refresh = useEffectEvent(() => onRefresh());

  useEffect(() => watchTedxTable("sale_signal", () => refresh()), []);

  useEffect(() => {
    let active = true;
    Promise.all(
      passes.map(async (pass) => [
        pass.id,
        pass.ticket_code ? await ticketQr(pass.ticket_code) : "",
      ]),
    )
      .then((images) => {
        if (active) setQrs(Object.fromEntries(images));
      })
      .catch(() => {
        if (active) setMessage("The QR code could not be created.");
      });
    return () => {
      active = false;
    };
  }, [passes]);

  async function download(pass: Pass) {
    try {
      downloadImage(await drawTicket(pass), `${pass.name} - ticket`);
      toast.success("Ticket downloaded");
    } catch {
      toast.error("The ticket could not be downloaded");
    }
  }

  return (
    <Dialog
      onClose={onClose}
      title={passes.length > 1 ? "My tickets" : "My ticket"}
    >
      <Slides label="Tickets" start={start}>
        {passes.map((pass) => (
          <article
            className="grid justify-items-center gap-2.5 text-center wrap-anywhere"
            key={pass.id}
          >
            {!pass.ticket_code ? (
              <div className="grid aspect-square w-[min(260px,100%)] place-content-center justify-items-center gap-4 rounded-md border border-dashed border-edge-strong bg-card p-6 text-[#c9c2c2]">
                <LuLockKeyhole aria-hidden="true" size={36} />
                <p>{releaseText(pass)}</p>
              </div>
            ) : qrs[pass.id] ? (
              <Image
                alt={`Ticket QR code for ${pass.name}`}
                className="h-auto w-[min(260px,100%)] rounded-md bg-white"
                height={520}
                src={qrs[pass.id]}
                unoptimized
                width={520}
              />
            ) : (
              <div className="aspect-square w-[min(260px,100%)]" />
            )}
            <h3 className="text-[1.17em] font-bold">{pass.name}</h3>
            <p>{pass.ticket_label}</p>
            {pass.ticket_code && (
              <>
                <p className="text-[#c9c2c2]">{pass.ticket_code}</p>
                <button
                  className={primaryButton}
                  onClick={() => void download(pass)}
                  type="button"
                >
                  Download ticket
                </button>
              </>
            )}
          </article>
        ))}
      </Slides>
      {message && (
        <p className="my-4" role="alert">
          {message}
        </p>
      )}
      {passes.length === 0 && (
        <p className="my-4">You don’t have a ticket yet.</p>
      )}
    </Dialog>
  );
}
