import { supabaseBrowser } from "@/lib/supabase/browser";

export function watchTedxTable(
  tables: string | string[],
  refresh: () => void | Promise<void>,
) {
  const client = supabaseBrowser();
  const names = [tables].flat();
  const channel = client.channel(
    `tedx-${names.join("-")}-${crypto.randomUUID()}`,
  );
  for (const table of names)
    channel.on(
      "postgres_changes",
      { event: "*", schema: "tedx", table },
      () => void refresh(),
    );
  channel.subscribe();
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
