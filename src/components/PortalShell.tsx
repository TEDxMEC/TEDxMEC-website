import Link from "next/link";
import { page, pageContent, primaryButton } from "@/components/styles";
import { toast } from "@/lib/toast";

const link = "text-mist hover:text-rose";
const navLink = `${link} rounded-[3px] px-3 py-2 transition-[background-color] duration-150 hover:bg-[#2a2222] active:bg-[#160d0f]`;

export function PortalShell({
  title,
  kicker,
  children,
}: {
  title: string;
  kicker?: string;
  children: React.ReactNode;
}) {
  return (
    <main className={page}>
      <header className="flex min-h-22 items-center justify-between border-b border-edge max-[520px]:min-h-[70px]">
        <Link
          aria-label="TEDxMEC home"
          className={`${link} inline-flex items-baseline gap-[3px] text-[24px] font-extrabold tracking-[-1.5px]`}
          href="/"
        >
          <span>TED</span>
          <b className="text-tedx">x</b>
          <span>MEC</span>
        </Link>
        <nav
          aria-label="Main navigation"
          className="flex items-center justify-between gap-1.5 max-[520px]:gap-0.5 max-[520px]:text-[13px]"
        >
          <Link className={navLink} href="/">
            Home
          </Link>
          <Link className={navLink} href="/register/">
            Register
          </Link>
        </nav>
      </header>
      <section className={pageContent}>
        {kicker && (
          <p className="my-3 text-[12px] font-bold uppercase tracking-[0.15em] text-rose">
            {kicker}
          </p>
        )}
        <h1 className="mt-2 mb-3.5 text-[clamp(38px,6vw,66px)] font-bold tracking-[-2.5px]">
          {title}
        </h1>
        {children}
      </section>
      <footer className="flex min-h-18 items-center justify-between gap-4 border-t border-edge text-[13px] text-ash max-[520px]:flex-col max-[520px]:items-start max-[520px]:justify-center max-[520px]:py-[15px]">
        <Link className={link} href="/privacy/">
          Privacy
        </Link>
        <span>TEDxMEC · Ideas Worth Spreading</span>
      </footer>
    </main>
  );
}

export function GoogleSignIn({
  className = primaryButton,
}: {
  className?: string;
}) {
  async function signIn() {
    const { supabaseBrowser } = await import("@/lib/supabase/browser");
    const client = supabaseBrowser();
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback/` },
    });
    if (error) toast.error("Sign-in failed", { description: error.message });
  }

  return (
    <button className={className} onClick={signIn} type="button">
      Continue with Google
    </button>
  );
}
