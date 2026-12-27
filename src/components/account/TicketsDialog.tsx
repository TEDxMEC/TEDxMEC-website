"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/account/Dialog";
import {
  downloadImage,
  drawTicket,
  ticketQr,
  type Pass,
} from "@/lib/passes";

function Ticket({ pass }: { pass: Pass }) {
  const [qr, setQr] = useState("");
  const [message, setMessage] = useState("");
  const code = pass.ticket_code ?? "";

  useEffect(() => {
    let active = true;
    ticketQr(code)
      .then((url) => {
        if (active) setQr(url);
      })
      .catch(() => {
        if (active) setMessage("The QR code could not be created.");
      });
    return () => {
      active = false;
    };
  }, [code]);

  async function download() {
    try {
      downloadImage(await drawTicket(pass), `${pass.name} - ticket`);
      toast.success("Ticket downloaded");
    } catch {
      toast.error("The ticket could not be downloaded");
    }
  }

  return (
    <article className="dialog-item">
      {qr && (
        <Image
          alt={`Ticket QR code for ${pass.name}`}
          className="ticket-qr"
          height={520}
          src={qr}
          unoptimized
          width={520}
        />
      )}
      <h3>{pass.name}</h3>
      <p>{pass.ticket_label}</p>
      <p className="portal-note">{code}</p>
      <button
        className="portal-button"
        onClick={() => void download()}
        type="button"
      >
        Download ticket
      </button>
      {message && <p role="alert">{message}</p>}
    </article>
  );
}

export function TicketsDialog({
  passes,
  onClose,
}: {
  passes: Pass[];
  onClose: () => void;
}) {
  return (
    <Dialog
      onClose={onClose}
      title={passes.length > 1 ? "My tickets" : "My ticket"}
    >
      {passes.map((pass) => (
        <Ticket key={pass.id} pass={pass} />
      ))}
      {passes.length === 0 && <p>You don’t have a ticket yet.</p>}
    </Dialog>
  );
}
