"use client";

import Image, { type StaticImageData } from "next/image";
import { useRef } from "react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/Dialog";
import { Slides } from "@/components/account/Slides";
import { primaryButton } from "@/components/styles";
import { downloadImage, drawCertificate, type Pass } from "@/lib/passes";

const [background] = Object.values(
  import.meta.glob<StaticImageData>("../../assets/certificate.png", {
    eager: true,
    import: "default",
  }),
);

function shrinkToFit(name: HTMLSpanElement | null) {
  const box = name?.parentElement;
  if (!name || !box) return;
  const fit = () => {
    name.style.fontSize = "1em";
    const { paddingLeft, paddingRight } = getComputedStyle(box);
    const room =
      box.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    name.style.fontSize = `${Math.min(1, room / name.offsetWidth)}em`;
  };
  fit();
  void document.fonts.ready.then(fit);
}

export function CertificatesDialog({
  passes,
  onClose,
}: {
  passes: Pass[];
  onClose: () => void;
}) {
  const certificates = useRef<Record<string, HTMLDivElement | null>>({});

  async function download(pass: Pass) {
    try {
      const certificate = certificates.current[pass.id];
      if (!certificate) return;
      downloadImage(
        await drawCertificate(certificate),
        `${pass.name} - certificate`,
      );
      toast.success("Certificate downloaded");
    } catch {
      toast.error("The certificate could not be downloaded");
    }
  }

  return (
    <Dialog
      onClose={onClose}
      title={passes.length > 1 ? "My certificates" : "My certificate"}
    >
      <Slides label="Certificates">
        {passes.map((pass) => (
          <article
            className="grid justify-items-center gap-2.5 text-center wrap-anywhere"
            key={pass.id}
          >
            <div
              className="@container relative w-full bg-white"
              ref={(element) => {
                certificates.current[pass.id] = element;
              }}
            >
              {background ? (
                <Image
                  alt=""
                  className="block h-auto w-full"
                  src={background}
                  unoptimized
                />
              ) : (
                <div className="aspect-[1600/1130] w-full" />
              )}
              <div className="absolute inset-0 flex items-start justify-center pt-[32%]">
                <div className="w-full max-w-[70%] px-[2%] text-center font-serif text-[6cqw] leading-none text-black">
                  <span className="whitespace-nowrap" ref={shrinkToFit}>
                    {pass.name}
                  </span>
                </div>
              </div>
            </div>
            <button
              className={primaryButton}
              onClick={() => void download(pass)}
              type="button"
            >
              Download certificate
            </button>
          </article>
        ))}
      </Slides>
    </Dialog>
  );
}
