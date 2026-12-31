"use client";

import { useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import {
  AdminBadge,
  AdminDrawer,
  adminButton,
  adminCard,
  adminInput,
  adminSecondaryButton,
} from "@/components/admin/AdminPrimitives";
import { Dropdown } from "@/components/Dropdown";
import { supabaseBrowser, tedxSchema } from "@/lib/supabase/browser";
import { toast } from "@/lib/toast";

type Value = { field: string; value?: unknown; problem?: string };

type Change = Value & {
  id: string;
  name: string;
  version: number;
  custom: Record<string, unknown>;
  key: string;
  label: string;
  website: string;
  sheet: string;
  conflict: boolean;
};

type Removed = { id: string; name: string; version: number; status: string };

type Added = {
  name: string;
  email: string;
  phone: string;
  ticket: string;
  ticket_type: string | null;
  amount: number;
  details: Record<string, unknown>;
  extras: Value[];
  problem: string;
};

type Preview = { changes: Change[]; removed: Removed[]; added: Added[] };

type Saved = { id: string; version: number; custom: Record<string, unknown> };

const changeKey = (change: Change) => `${change.id}|${change.key}`;

async function callMirror(body: Record<string, unknown>) {
  const { data, error } = await supabaseBrowser().functions.invoke("mirror", {
    body,
  });
  if (!error) return data;
  if (error instanceof FunctionsHttpError) {
    const answer = await error.context.json().catch(() => null);
    throw new Error(answer?.error ?? error.message);
  }
  throw new Error(error.message);
}

async function saveValues(row: Saved, values: Value[]) {
  const changes: Record<string, unknown> = {};
  let custom = row.custom;
  for (const { field, value } of values) {
    if (field === "note") {
      const { error } = await tedxSchema()
        .from("notes")
        .upsert(
          { table_name: "registrations", row_id: row.id, note: value },
          { onConflict: "table_name,row_id" },
        );
      if (error) throw new Error(error.message);
    } else if (field.startsWith("custom.")) {
      custom = { ...custom, [field.slice("custom.".length)]: value };
      changes.custom = custom;
    } else changes[field] = value;
  }
  if (!Object.keys(changes).length) return;
  const { error } = await tedxSchema().rpc("admin_update_registration", {
    registration: row.id,
    expected_version: row.version,
    changes,
  });
  if (error)
    throw new Error(
      error.message.includes("version conflict")
        ? "changed on the website just now, so run Bi-sync again"
        : error.message,
    );
}

export function AdminBiSync({ disabled }: { disabled: boolean }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<string[]>([]);

  async function load() {
    setBusy(true);
    setFailures([]);
    try {
      const next = (await callMirror({ action: "sheet-changes" })) as Preview;
      setPicks(
        Object.fromEntries([
          ...next.changes.map((change) => [
            changeKey(change),
            change.conflict || change.problem ? "website" : "sheet",
          ]),
          ...next.removed.map((row) => [row.id, "website"]),
          ...next.added.map((row, index) => [
            `new-${index}`,
            row.problem ? "skip" : "sheet",
          ]),
        ]),
      );
      setPreview(next);
    } catch (cause) {
      toast.error("The Sheet could not be read", {
        description: cause instanceof Error ? cause.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!preview) return;
    const removing = preview.removed.filter((row) => picks[row.id] === "sheet");
    if (
      removing.length &&
      !window.confirm(
        `Mark ${removing.length} ${removing.length === 1 ? "person" : "people"} as Removed? Their tickets stop working.`,
      )
    )
      return;
    setBusy(true);
    const problems: string[] = [];
    const settled = preview.changes
      .filter((change) => picks[changeKey(change)] === "website")
      .map(changeKey);
    async function attempt(name: string, work: () => Promise<void>) {
      try {
        await work();
      } catch (cause) {
        problems.push(
          `${name}: ${cause instanceof Error ? cause.message : "not saved"}`,
        );
      }
    }

    const chosen = preview.changes.filter(
      (change) => picks[changeKey(change)] === "sheet",
    );
    for (const id of new Set(chosen.map((change) => change.id))) {
      const values = chosen.filter((change) => change.id === id);
      await attempt(values[0].name, async () => {
        await saveValues(values[0], values);
        settled.push(...values.map(changeKey));
      });
    }
    for (const row of removing)
      await attempt(row.name, async () => {
        const { error } = await tedxSchema().rpc("set_status", {
          registration: row.id,
          new_status: "removed",
          reason: "removed from GSheets",
          expected_version: row.version,
        });
        if (error) throw new Error(error.message);
      });
    for (const [index, row] of preview.added.entries()) {
      if (picks[`new-${index}`] !== "sheet") continue;
      await attempt(row.name, async () => {
        const { data, error } = await tedxSchema().rpc(
          "admin_add_registration",
          {
            attendee_name: row.name,
            attendee_email: row.email,
            attendee_phone: row.phone || null,
            ticket_type: row.ticket_type,
            attendee_amount: row.amount,
            attendee_details: row.details,
            attendee_id_card_path: null,
          },
        );
        if (error) throw new Error(error.message);
        await saveValues(data as Saved, row.extras);
      });
    }

    const rows = preview.removed
      .filter((row) => picks[row.id] === "website")
      .map((row) => row.id);
    await attempt("Google Sheet", async () => {
      if (settled.length || rows.length)
        await callMirror({ action: "keep-website", cells: settled, rows });
    });
    setBusy(false);
    setFailures(problems);
    if (problems.length)
      return void toast.error("Some changes were not saved", {
        description: "They are listed in the Bi-sync panel.",
      });
    setPreview(null);
    toast.success("Bi-sync finished");
  }

  const nothing =
    preview &&
    !preview.changes.length &&
    !preview.removed.length &&
    !preview.added.length;
  const pick = (key: string, label: string, options: [string, string][]) => (
    <div className="w-40 shrink-0">
      <Dropdown
        className={adminInput}
        label={label}
        onChange={(value) => setPicks({ ...picks, [key]: value })}
        options={options.map(([value, text]) => ({ value, label: text }))}
        value={picks[key]}
      />
    </div>
  );

  return (
    <>
      <button
        className={adminSecondaryButton}
        disabled={disabled || busy}
        onClick={() => void load()}
        type="button"
      >
        {busy && !preview ? "Reading the Sheet…" : "Bi-sync"}
      </button>
      {preview && (
        <AdminDrawer
          onClose={() => {
            if (!busy) setPreview(null);
          }}
          title="Bi-sync: changes made in the Sheet"
        >
          <div className="flex-1 space-y-6 px-5 py-5 text-[13px]">
            {failures.length > 0 && (
              <ul
                className="space-y-1 rounded-md border border-maroon-line bg-maroon/20 p-3 text-xs text-maroon-text"
                role="alert"
              >
                {failures.map((failure) => (
                  <li key={failure}>{failure}</li>
                ))}
              </ul>
            )}
            {nothing && (
              <p className="text-fg-light">
                The Sheet and the website already match.
              </p>
            )}
            {preview.changes.length > 0 && (
              <section>
                <h3 className="mb-2 font-medium">Edited in the Sheet</h3>
                <ul className={adminCard}>
                  {preview.changes.map((change) => (
                    <li
                      className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 last:border-b-0"
                      key={changeKey(change)}
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="flex flex-wrap items-center gap-2">
                          {change.name} · {change.label}
                          {change.conflict && (
                            <AdminBadge tone="warning">
                              Both changed
                            </AdminBadge>
                          )}
                        </p>
                        <p className="break-words text-xs text-fg-muted">
                          Website: {change.website || "empty"}
                        </p>
                        <p className="break-words text-xs text-fg-light">
                          Sheet: {change.sheet || "empty"}
                        </p>
                        {change.problem && (
                          <p className="text-xs text-maroon-text">
                            {change.problem}
                          </p>
                        )}
                      </div>
                      {pick(
                        changeKey(change),
                        `${change.name} ${change.label}`,
                        change.problem
                          ? [
                              ["website", "Keep website"],
                              ["skip", "Decide later"],
                            ]
                          : [
                              ["sheet", "Keep Sheet"],
                              ["website", "Keep website"],
                              ["skip", "Decide later"],
                            ],
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {preview.removed.length > 0 && (
              <section>
                <h3 className="mb-2 font-medium">Deleted from the Sheet</h3>
                <ul className={adminCard}>
                  {preview.removed.map((row) => (
                    <li
                      className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 last:border-b-0"
                      key={row.id}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{row.name}</span>
                        <span className="text-xs text-fg-muted">
                          {row.status}
                        </span>
                      </span>
                      {pick(row.id, row.name, [
                        ["website", "Put back"],
                        ["sheet", "Mark Removed"],
                        ["skip", "Decide later"],
                      ])}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {preview.added.length > 0 && (
              <section>
                <h3 className="mb-2 font-medium">Added in the Sheet</h3>
                <ul className={adminCard}>
                  {preview.added.map((row, index) => (
                    <li
                      className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 last:border-b-0"
                      key={index}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">
                          {row.name || "No name"}
                        </span>
                        <span className="block truncate text-xs text-fg-muted">
                          {[row.email, row.ticket].filter(Boolean).join(" · ")}
                        </span>
                        {row.problem && (
                          <span className="block text-xs text-maroon-text">
                            {row.problem}
                          </span>
                        )}
                      </span>
                      {!row.problem &&
                        pick(`new-${index}`, row.name, [
                          ["sheet", "Register"],
                          ["skip", "Decide later"],
                        ])}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div className="sticky bottom-0 flex justify-end gap-2 border-t border-line bg-studio px-5 py-3">
            {failures.length > 0 ? (
              <button
                className={adminButton}
                disabled={busy}
                onClick={() => void load()}
                type="button"
              >
                {busy ? "Reading…" : "Read the Sheet again"}
              </button>
            ) : (
              !nothing && (
                <button
                  className={adminButton}
                  disabled={busy}
                  onClick={() => void apply()}
                  type="button"
                >
                  {busy ? "Saving…" : "Apply"}
                </button>
              )
            )}
          </div>
        </AdminDrawer>
      )}
    </>
  );
}
