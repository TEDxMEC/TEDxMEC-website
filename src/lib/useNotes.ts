import { useCallback, useEffect, useState } from "react";
import { watchTedxTable } from "@/lib/realtime";
import { recall, remember } from "@/lib/remember";
import { tedxSchema } from "@/lib/supabase/browser";
import { toast } from "@/lib/toast";

export type Notes = Record<string, string>;

export function useNotes(table: "registrations" | "users" | "audit_log") {
  const key = `notes.${table}`;
  const [notes, setNotes] = useState<Notes>(() => recall(key, {}));

  const refreshNotes = useCallback(async () => {
    const { data, error } = await tedxSchema()
      .from("notes")
      .select("row_id,note")
      .eq("table_name", table)
      .neq("note", "");
    if (error) return;
    setNotes(
      remember(
        key,
        Object.fromEntries(data.map((row) => [row.row_id, row.note])),
      ),
    );
  }, [key, table]);

  useEffect(() => {
    async function load() {
      await refreshNotes();
    }
    void load();
    return watchTedxTable("notes", refreshNotes);
  }, [refreshNotes]);

  async function saveNote(rowId: string, note: string) {
    const id = toast.loading("Saving…");
    const { error } = await tedxSchema()
      .from("notes")
      .upsert(
        { table_name: table, row_id: rowId, note: note.trim() },
        { onConflict: "table_name,row_id" },
      );
    if (!error) await refreshNotes();
    toast.result(error, "Note saved", "Note not saved", id);
  }

  return { notes, refreshNotes, saveNote };
}
