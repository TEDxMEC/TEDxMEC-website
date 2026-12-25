"use client";

import { useEffect, useRef } from "react";

export default function ComingSoonScene() {
  const root = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let destroy: (() => void) | undefined;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const showFallback = () => {
      destroy?.();
      destroy = undefined;
      root.current?.classList.add("is-ready", "is-fallback");
    };

    const start = async () => {
      if (motion.matches) {
        showFallback();
        return;
      }

      try {
        const { createCinematic } = await import("../three/createCinematic.js");
        if (disposed || motion.matches) {
          if (!disposed) showFallback();
          return;
        }

        const host = viewport.current;
        const experience = root.current;
        const wordmark = experience?.querySelector<HTMLImageElement>(".wordmark");
        if (!host || !experience || !wordmark) {
          showFallback();
          return;
        }

        if (!wordmark.complete) await wordmark.decode();
        if (disposed || motion.matches) {
          if (!disposed) showFallback();
          return;
        }

        destroy = createCinematic(host, experience, showFallback);
      } catch (error) {
        console.warn("Cinematic unavailable; displaying identity.", error);
        if (!disposed) showFallback();
      }
    };

    const onMotionChange = () => {
      if (motion.matches) showFallback();
    };

    motion.addEventListener("change", onMotionChange);
    void start();

    return () => {
      disposed = true;
      destroy?.();
      destroy = undefined;
      motion.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <main className="experience" ref={root}>
      <div className="scene" ref={viewport} aria-hidden="true" />
      <div className="atmosphere" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <div className="flash" aria-hidden="true" />
      <div className="loading" role="status" aria-label="Loading"><span /></div>
      <div className="identity">
        <h1 aria-label="TEDxMEC">
          <span className="sr-only">TEDxMEC</span>
          <img className="wordmark" src="/wordmark.png" width="1101" height="181" alt="" fetchPriority="high" />
        </h1>
        <div className="subtitle" data-nosnippet="">
          <p>COMING SOON</p>
        </div>
      </div>
    </main>
  );
}
