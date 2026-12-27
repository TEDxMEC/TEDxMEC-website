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
    <section className="home-section" id="about">
      <h2>About</h2>
      {loading && <p role="status">Loading tickets…</p>}
      {failed && <p role="alert">Tickets could not be loaded.</p>}
      <div className="ticket-tiles">
        {tickets.map((ticket, index) => {
          const Icon = icons[index % icons.length];
          const price = phase && ticket.prices[phase.id];
          return (
            <article className="ticket-tile" key={ticket.id}>
              <span className="ticket-tile-icon">
                <Icon aria-hidden="true" size={24} />
              </span>
              <h3>{ticket.label}</h3>
              {price === undefined ? (
                <p>Price coming soon</p>
              ) : (
                <p>
                  <strong>₹{Number(price)}</strong> /person
                </p>
              )}
              <Link
                className="ticket-tile-button"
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
