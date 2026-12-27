import QRCode from "qrcode";
import { tedxSchema } from "@/lib/supabase/browser";

export type Pass = {
  id: string;
  name: string;
  email: string;
  status: string;
  ticket_code: string | null;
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

export function showTickets() {
  window.dispatchEvent(new Event(openTickets));
}

export function onTicketEvents(changed: () => void, open: () => void) {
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

export function drawCertificate(pass: Pass) {
  const { canvas, context } = createCanvas(1600, 1130);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 1600, 1130);
  context.strokeStyle = "#eb0028";
  context.lineWidth = 14;
  context.strokeRect(45, 45, 1510, 1040);
  context.textAlign = "center";
  context.fillStyle = "#eb0028";
  context.font = "bold 84px Arial";
  context.fillText(pass.event_name, 800, 235, 1300);
  context.fillStyle = "#111111";
  context.font = "46px Arial";
  context.fillText("Certificate of Participation", 800, 350);
  context.font = "32px Arial";
  context.fillText("This certifies that", 800, 490);
  context.font = "bold 76px Arial";
  context.fillText(pass.name, 800, 610, 1300);
  context.font = "32px Arial";
  context.fillText(`attended ${pass.event_name}`, 800, 710, 1300);
  context.fillText(eventDetails(pass), 800, 780, 1300);
  return canvas.toDataURL("image/png");
}

export function downloadImage(url: string, name: string) {
  const link = document.createElement("a");
  link.download = `${name.replace(/[\\/:*?"<>|]/g, " ")}.png`;
  link.href = url;
  link.click();
}
