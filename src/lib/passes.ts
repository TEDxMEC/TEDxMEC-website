import QRCode from "qrcode";
import { tedxSchema } from "@/lib/supabase/browser";

export type Pass = {
  id: string;
  name: string;
  email: string;
  status: string;
  ticket_code: string | null;
  tickets_release_at: string | null;
  ticket_label: string;
  event_name: string;
  starts_at: string | null;
  venue: string | null;
  certificate_ready: boolean;
};

const ticketsChanged = "tedx-tickets-changed";
const openTickets = "tedx-open-tickets";

export async function loadPasses() {
  const { data, error } = await tedxSchema().rpc("my_passes");
  if (error) throw new Error(error.message);
  return (data ?? []) as Pass[];
}

export function announceTicket() {
  window.dispatchEvent(new Event(ticketsChanged));
}

export function showTickets(id?: string) {
  window.dispatchEvent(new CustomEvent(openTickets, { detail: id }));
}

export function onTicketEvents(
  changed: () => void,
  show: (id?: string) => void,
) {
  const open = (event: Event) => show((event as CustomEvent<string>).detail);
  window.addEventListener(ticketsChanged, changed);
  window.addEventListener(openTickets, open);
  return () => {
    window.removeEventListener(ticketsChanged, changed);
    window.removeEventListener(openTickets, open);
  };
}

function eventDetails(pass: Pass) {
  const date = pass.starts_at
    ? new Date(pass.starts_at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;
  return [date, pass.venue].filter(Boolean).join(" · ");
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The image could not be created");
  return { canvas, context };
}

export function releaseText(pass: Pass) {
  if (!pass.tickets_release_at)
    return "Your QR code will appear here before the event";
  const time = new Date(pass.tickets_release_at).toLocaleString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `Your QR code will appear here on ${time}`;
}

export function ticketQr(code: string) {
  return QRCode.toDataURL(code, {
    errorCorrectionLevel: "H",
    margin: 2,
    width: 520,
  });
}

export async function drawTicket(pass: Pass) {
  if (!pass.ticket_code) throw new Error("This ticket has no code");
  const qr = new Image();
  qr.src = await ticketQr(pass.ticket_code);
  await qr.decode();
  const { canvas, context } = createCanvas(1000, 700);
  context.fillStyle = "#101010";
  context.fillRect(0, 0, 1000, 700);
  context.fillStyle = "#eb0028";
  context.fillRect(0, 0, 1000, 18);
  context.fillStyle = "#ffffff";
  context.font = "bold 62px Arial";
  context.fillText(pass.event_name, 70, 115, 860);
  context.font = "28px Arial";
  context.fillText("Ideas Worth Spreading", 72, 160);
  context.font = "bold 38px Arial";
  context.fillText(pass.name, 72, 270, 510);
  context.font = "24px Arial";
  context.fillText(pass.ticket_label, 72, 320, 510);
  context.fillText(eventDetails(pass), 72, 370, 510);
  context.fillText(pass.ticket_code, 72, 425, 510);
  context.drawImage(qr, 620, 205, 310, 310);
  return canvas.toDataURL("image/png");
}

export async function drawCertificate(certificate: HTMLElement) {
  await document.fonts.ready;
  const background = certificate.querySelector("img");
  const name = certificate.querySelector("span");
  if (!name) throw new Error("The certificate has no name");
  await background?.decode();
  const frame = certificate.getBoundingClientRect();
  const width = Math.max(1600, background?.naturalWidth ?? 0);
  const scale = width / frame.width;
  const { canvas, context } = createCanvas(
    width,
    Math.round(frame.height * scale),
  );
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (background)
    context.drawImage(background, 0, 0, canvas.width, canvas.height);

  const place = name.getBoundingClientRect();
  const style = getComputedStyle(name);
  const size = parseFloat(style.fontSize) * scale;
  context.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
  if (style.letterSpacing !== "normal")
    context.letterSpacing = `${parseFloat(style.letterSpacing) * scale}px`;
  context.fillStyle = style.color;
  const text = name.innerText;
  const { fontBoundingBoxAscent, fontBoundingBoxDescent } =
    context.measureText(text);
  const middle = (place.top + place.height / 2 - frame.top) * scale;
  context.fillText(
    text,
    (place.left - frame.left) * scale,
    middle + (fontBoundingBoxAscent - fontBoundingBoxDescent) / 2,
    place.width * scale + 1,
  );
  return canvas.toDataURL("image/png");
}

export function downloadImage(url: string, name: string) {
  const link = document.createElement("a");
  link.download = `${name.replace(/[\\/:*?"<>|]/g, " ")}.png`;
  link.href = url;
  link.click();
}
