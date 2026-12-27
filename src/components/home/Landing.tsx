import Link from "next/link";

export default function Landing() {
  return (
    <section className="home-section" id="landing">
      <h1>TEDxMEC</h1>
      <Link className="portal-button" href="/register/">
        Register
      </Link>
    </section>
  );
}
