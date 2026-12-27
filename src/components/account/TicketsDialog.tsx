"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/Dialog";
import {
  downloadImage,
  drawTicket,
  ticketQr,
  type Pass,
} from "@/lib/passes";

export function TicketsDialog({
  passes,
  onClose,
}: {
  passes: Pass[];
  onClose: () => void;
}) {
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all(
      passes.map(async (pass) => [
        pass.id,
        await ticketQr(pass.ticket_code ?? ""),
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
      {passes.map((pass) => (
        <article className="dialog-item" key={pass.id}>
          {qrs[pass.id] && (
            <Image
              alt={`Ticket QR code for ${pass.name}`}
              className="ticket-qr"
              height={520}
              src={qrs[pass.id]}
              unoptimized
              width={520}
            />
          )}
          <h3>{pass.name}</h3>
          <p>{pass.ticket_label}</p>
          <p className="portal-note">{pass.ticket_code}</p>
          <button
            className="portal-button"
            onClick={() => void download(pass)}
            type="button"
          >
            Download ticket
          </button>
        </article>
      ))}
      {message && <p role="alert">{message}</p>}
      {passes.length === 0 && <p>You don’t have a ticket yet.</p>}
    </Dialog>
  );
}
