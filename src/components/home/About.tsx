"use client";

import Link from "next/link";
import {
  LuBriefcase,
  LuGraduationCap,
  LuSparkles,
  LuTicket,
} from "react-icons/lu";
import { openPhase } from "@/lib/registration";
import { useTickets } from "@/lib/useTickets";

const icons = [LuGraduationCap, LuSparkles, LuBriefcase, LuTicket];

export default function About() {
  const { tickets, phases, loading, failed } = useTickets();
  const phase = openPhase(phases);

  return (
    <section
      className="flex min-h-[70vh] flex-col items-center justify-center gap-6 border-b border-edge px-5 py-15 text-center"
      id="about"
    >
      <h2 className="text-[clamp(32px,6vw,60px)] font-bold tracking-[-1.5px]">
        About
      </h2>
      {loading && (
        <p className="my-4" role="status">
          Loading tickets…
        </p>
      )}
      {failed && (
        <p className="my-4" role="alert">
          Tickets could not be loaded.
        </p>
      )}
      <div className="grid w-[min(100%,1100px)] grid-cols-[repeat(auto-fit,minmax(min(100%,260px),340px))] justify-center gap-6">
        {tickets.map((ticket, index) => {
          const Icon = icons[index % icons.length];
          const price = phase && ticket.prices[phase.id];
          return (
            <article
              className="flex flex-col items-start rounded-[10px] border border-[#2c2c2c] bg-studio p-8 text-left [font-synthesis:weight]"
              key={ticket.id}
            >
              <span className="mb-7 grid size-12 place-items-center rounded-lg bg-[#2b2b2b]">
                <Icon aria-hidden="true" size={24} />
              </span>
              <h3 className="mb-2.5 text-[22px] font-bold wrap-anywhere">
                {ticket.label}
              </h3>
              <p className="mb-7 leading-10 text-[#b3b3ba]">
                {price === undefined ? (
                  "Price coming soon"
                ) : (
                  <>
                    <strong className="text-[38px] tracking-[-1px] text-white">
                      ₹{Number(price)}
                    </strong>{" "}
                    /person
                  </>
                )}
              </p>
              <Link
                className="mt-auto grid min-h-[46px] w-full place-items-center rounded-md bg-[#2b2b2b] px-3 py-2.5 text-center text-[14px] font-bold uppercase tracking-[0.05em] text-white wrap-anywhere transition-[background-color] duration-150 hover:bg-[#3d3d3d] active:bg-[#1c1c1c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
                href={`/register/?ticket=${ticket.id}`}
              >
                Get {ticket.label} ticket
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}
