import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import wordmark from "@/assets/wordmark.png";

export const metadata: Metadata = {
  title: "Page not found | TEDxMEC",
  description: "This page does not exist.",
};

export default function NotFound() {
  return (
    <div className="flex h-svh flex-col justify-between gap-10 overflow-y-auto p-6 sm:p-10 lg:p-14">
      <Link className="self-start" href="/">
        <Image
          alt="TEDxMEC"
          className="h-auto w-28 sm:w-36"
          loading="eager"
          src={wordmark}
        />
      </Link>
      <main>
        <h1 className="max-w-[11em] font-title text-[clamp(2.5rem,min(8vw,14svh),7rem)] leading-[1.02] font-bold tracking-[-0.04em]">
          Not every page is worth <span className="text-tedx">spreading.</span>
        </h1>
        <div className="mt-8 flex flex-col items-start gap-6 sm:mt-10 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-base text-neutral-400 sm:text-lg">
            We couldn’t find the page you’re looking for.
          </p>
          <Link
            className="group inline-flex items-center gap-1 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            href="/"
          >
            <span className="underline decoration-transparent decoration-2 underline-offset-6 transition-colors group-hover:decoration-tedx">
              Back to home
            </span>
            <svg
              aria-hidden="true"
              className="size-4 fill-none stroke-current stroke-2 transition-transform group-hover:translate-x-0.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              viewBox="0 0 24 24"
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </Link>
        </div>
      </main>
    </div>
  );
}
