"use client";

import Image from "next/image";
import { useMemo } from "react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/Dialog";
import { downloadImage, drawCertificate, type Pass } from "@/lib/passes";

export function CertificatesDialog({
  passes,
  onClose,
}: {
  passes: Pass[];
  onClose: () => void;
}) {
  const images = useMemo(() => passes.map(drawCertificate), [passes]);

  function download(pass: Pass, image: string) {
    downloadImage(image, `${pass.name} - certificate`);
    toast.success("Certificate downloaded");
  }

  return (
    <Dialog
      onClose={onClose}
      title={passes.length > 1 ? "My certificates" : "My certificate"}
    >
      {passes.map((pass, index) => (
        <article className="dialog-item" key={pass.id}>
          <Image
            alt={`Certificate for ${pass.name}`}
            height={1130}
            src={images[index]}
            unoptimized
            width={1600}
          />
          <button
            className="portal-button"
            onClick={() => download(pass, images[index])}
            type="button"
          >
            Download certificate
          </button>
        </article>
      ))}
    </Dialog>
  );
}
