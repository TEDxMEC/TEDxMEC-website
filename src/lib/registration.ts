export type TicketField = {
  key: string;
  label: string;
  type: "text" | "select" | "year";
  required: boolean;
  options?: string[];
  min?: number;
  max?: number;
};

export type TicketType = {
  id: string;
  label: string;
  fields: TicketField[];
  needs_id_card: boolean;
  prices: Record<string, number>;
  active: boolean;
  sort_order: number;
};

export type SalePhase = {
  id: string;
  name: string;
  opens_at: string;
  closes_at: string;
  max_limit: number;
  force_closed: boolean;
};

export function openPhase(phases: SalePhase[], now = Date.now()) {
  return phases
    .filter((phase) => !phase.force_closed && Date.parse(phase.opens_at) <= now && Date.parse(phase.closes_at) > now)
    .sort((a, b) => Date.parse(b.opens_at) - Date.parse(a.opens_at))[0];
}

export function noPriceText(salesClosed: boolean) {
  return salesClosed ? "Ticket sales closed" : "Price coming soon";
}

export async function compressUpload(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file");
  if (file.size <= 512000) return file;

  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  for (const quality of [0.84, 0.72, 0.6, 0.48, 0.36]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    if (blob && blob.size <= 512000) return new File([blob], `${crypto.randomUUID()}.webp`, { type: "image/webp" });
  }

  throw new Error("Image must be under 500 KB after compression");
}
