import { useEffect, useEffectEvent, useState } from "react";
import type { SalePhase, TicketType } from "@/lib/registration";
import { watchTedxTable } from "@/lib/realtime";
import { tedxSchema } from "@/lib/supabase/browser";

export function useTickets(paused = false) {
  const [tickets, setTickets] = useState<TicketType[]>([]);
  const [phases, setPhases] = useState<SalePhase[]>([]);
  const [salesClosed, setSalesClosed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const refresh = useEffectEvent(async () => {
    if (paused && tickets.length > 0) return;
    const [types, openPhases, closed] = await Promise.all([
      tedxSchema()
        .from("ticket_types")
        .select("id,label,fields,needs_id_card,prices,active,sort_order")
        .eq("active", true)
        .order("sort_order"),
      tedxSchema()
        .from("sale_phases")
        .select("id,name,opens_at,closes_at,max_limit,force_closed")
        .eq("force_closed", false),
      tedxSchema().rpc("sales_closed"),
    ]);
    const error = types.error ?? openPhases.error ?? closed.error;
    setFailed(Boolean(error));
    setLoading(false);
    if (error) return;
    setTickets(types.data as TicketType[]);
    setPhases(openPhases.data as SalePhase[]);
    setSalesClosed(Boolean(closed.data));
  });

  useEffect(() => {
    async function load() {
      await refresh();
    }
    void load();
    return watchTedxTable("sale_signal", load);
  }, []);

  return {
    tickets,
    phases,
    salesClosed,
    loading,
    failed: failed && tickets.length === 0,
  };
}
