import Link from "next/link";

export default function Footer() {
  return (
    <footer
      className="flex min-h-[30vh] flex-col items-center justify-center gap-6 px-5 py-15 text-center"
      id="footer"
    >
      <h2 className="text-[clamp(32px,6vw,60px)] font-bold tracking-[-1.5px]">
        Footer
      </h2>
      <Link className="text-mist underline" href="/privacy/">
        Privacy
      </Link>
    </footer>
  );
}
