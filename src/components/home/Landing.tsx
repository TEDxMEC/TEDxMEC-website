import Link from "next/link";
import { primaryButton } from "@/components/styles";

export default function Landing() {
  return (
    <section
      className="flex min-h-[70vh] flex-col items-center justify-center gap-6 border-b border-edge px-5 py-15 text-center"
      id="landing"
    >
      <h1 className="text-[clamp(48px,10vw,110px)] font-bold tracking-[-3px]">
        TEDxMEC
      </h1>
      <Link className={primaryButton} href="/register/">
        Register
      </Link>
    </section>
  );
}
