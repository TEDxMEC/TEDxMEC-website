import Link from "next/link";

export default function Footer() {
  return (
    <footer className="home-section" id="footer">
      <h2>Footer</h2>
      <Link href="/privacy/">Privacy</Link>
    </footer>
  );
}
