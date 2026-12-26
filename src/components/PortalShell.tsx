import Link from "next/link";

export function PortalShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="portal-page">
      <header className="portal-header">
        <Link href="/" className="portal-brand" aria-label="TEDxMEC home">
          <span>TED</span><b>x</b><span>MEC</span>
        </Link>
        <nav aria-label="Main navigation">
          <Link href="/tickets/">Tickets</Link>
          <Link href="/my-ticket/">My ticket</Link>
        </nav>
      </header>
      {children}
      <footer className="portal-footer"><Link href="/privacy/">Privacy</Link><span>TEDxMEC · Ideas Worth Spreading</span></footer>
    </main>
  );
}

export function GoogleSignIn({ label = "Continue with Google", className = "portal-button" }: { label?: string; className?: string }) {
  async function signIn() {
    const { supabaseBrowser } = await import("@/lib/supabase/browser");
    const client = supabaseBrowser();
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback/` },
    });
    if (error) window.alert(error.message);
  }

  return <button className={className} type="button" onClick={signIn}>{label}</button>;
}
