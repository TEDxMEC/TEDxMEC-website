"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export default function ComingSoonScene() {
  const scene = useRef<HTMLDivElement>(null);
  const logo = useRef<HTMLHeadingElement>(null);
  const coming = useRef<HTMLSpanElement>(null);
  const soon = useRef<HTMLSpanElement>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    let closed = false;
    let stop: (() => void) | undefined;
    const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function showStill() {
      stop?.();
      stop = undefined;
      if (!closed) setStill(true);
    }

    async function play() {
      if (lessMotion.matches) return showStill();
      try {
        const { createCinematic } = await import("@/three/createCinematic");
        if (closed || lessMotion.matches) return showStill();
        stop = await createCinematic({
          host: scene.current,
          titles: [logo.current, coming.current, soon.current],
          onFailure: showStill,
        });
        if (closed) stop();
        else if (lessMotion.matches) showStill();
      } catch (error) {
        console.warn("The 3D scene is unavailable, showing the poster.", error);
        showStill();
      }
    }

    function onMotionChange() {
      if (lessMotion.matches) showStill();
    }

    lessMotion.addEventListener("change", onMotionChange);
    void play();
    return () => {
      closed = true;
      stop?.();
      lessMotion.removeEventListener("change", onMotionChange);
    };
  }, []);

  const title = still
    ? "opacity-100"
    : "opacity-0 noscript:opacity-100 motion-reduce:opacity-100";
  const poster = still ? "" : "hidden noscript:block motion-reduce:block";

  return (
    <main className="relative h-svh min-h-72 overflow-hidden bg-black">
      <Image
        alt=""
        className={`${poster} absolute top-[69svh] left-1/2 w-[min(222svh,341vw)] max-w-none -translate-1/2`}
        height={825}
        src="/coming-soon.webp"
        width={3038}
      />
      <div aria-hidden="true" className="absolute inset-0" ref={scene} />
      <div className="pointer-events-none absolute inset-x-0 top-[14.5svh] flex justify-center">
        <div className="@container w-[min(74vw,50svh)]">
          <h1 className={title} ref={logo}>
            <Image
              alt="TEDxMEC"
              className="h-auto w-full"
              height={181}
              preload
              src="/wordmark.png"
              width={1101}
            />
          </h1>
          <p
            className="mt-[6cqw] text-center font-title text-[10cqw] leading-none font-bold whitespace-nowrap"
            data-nosnippet=""
          >
            <span className={`inline-block ${title}`} ref={coming}>
              COMING
            </span>{" "}
            <span className={`inline-block text-tedx ${title}`} ref={soon}>
              SOON
            </span>
          </p>
        </div>
      </div>
    </main>
  );
}
