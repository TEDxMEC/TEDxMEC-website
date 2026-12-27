"use client";

import Image from "next/image";
import { useMemo } from "react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/account/Dialog";
import { downloadImage, drawCertificate, type Pass } from "@/lib/passes";

function Certificate({ pass }: { pass: Pass }) {
  const image = useMemo(() => drawCertificate(pass), [pass]);

  return (
    <article className="dialog-item">
      <Image
        alt={`Certificate for ${pass.name}`}
        height={1130}
        src={image}
        unoptimized
        width={1600}
      />
      <button
        className="portal-button"
        onClick={() => {
          downloadImage(image, `${pass.name} - certificate`);
          toast.success("Certificate downloaded");
        }}
        type="button"
      >
        Download certificate
      </button>
    </article>
  );
}

export function CertificatesDialog({
  passes,
  onClose,
}: {
  passes: Pass[];
  onClose: () => void;
}) {
  return (
    <Dialog
      onClose={onClose}
      title={passes.length > 1 ? "My certificates" : "My certificate"}
    >
      {passes.map((pass) => (
        <Certificate key={pass.id} pass={pass} />
      ))}
    </Dialog>
  );
}
