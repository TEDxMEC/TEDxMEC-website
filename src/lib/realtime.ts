import { supabaseBrowser } from "@/lib/supabase/browser";

export function watchTedxTable(table: string, refresh: () => void | Promise<void>) {
  const client = supabaseBrowser();
  const channel = client
    .channel(`tedx-${table}-${crypto.randomUUID()}`)
    .on("postgres_changes", { event: "*", schema: "tedx", table }, () => { void refresh(); })
    .subscribe();
  const interval = window.setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 15000);
  const onVisibility = () => { if (document.visibilityState === "visible") void refresh(); };
  window.addEventListener("online", onVisibility);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.clearInterval(interval);
    window.removeEventListener("online", onVisibility);
    document.removeEventListener("visibilitychange", onVisibility);
    void client.removeChannel(channel);
  };
}
