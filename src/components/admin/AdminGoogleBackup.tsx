"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LuCopy, LuRefreshCw } from "react-icons/lu";
import { AdminBiSync } from "@/components/admin/AdminBiSync";
import {
  AdminBadge,
  AdminRow,
  adminButton,
  adminCard,
  adminInput,
  adminSecondaryButton,
  type BadgeTone,
} from "@/components/admin/AdminPrimitives";
import Loader from "@/components/Loader";
import { watchTedxTable } from "@/lib/realtime";
import { recall, remember } from "@/lib/remember";
import { tedxSchema } from "@/lib/supabase/browser";
import { toast } from "@/lib/toast";
import { showTime } from "@/lib/showTime";

type Links = { sheet_url: string; folder_url: string; script_url: string };

type Sync = Record<keyof Links, string | null> & {
  requested_at: string | null;
  reported_at: string | null;
  synced_at: string | null;
  error: string | null;
  summary: {
    rows?: number;
    photos?: number;
    waiting?: number;
    missing?: number;
  };
};

const steps = [
  "Create an empty Google Sheet and an empty Google Drive folder. Paste both links above and save.",
  "Press Copy script. Open script.google.com, start a new project, delete what is there and paste.",
  "Choose “setup” at the top, press Run and allow access. If Google says the app isn’t verified, open Advanced and continue: it is your own script.",
  "Press Deploy, New deployment, Web app. Set “Execute as” to Me and “Who has access” to Anyone, then deploy.",
  "Copy the web app URL, paste it above as the script link and save.",
];

const linksOf = (sync: Sync): Links => ({
  sheet_url: sync.sheet_url ?? "",
  folder_url: sync.folder_url ?? "",
  script_url: sync.script_url ?? "",
});

function describe(sync: Sync, connected: boolean, late: boolean) {
  const waiting =
    sync.requested_at !== null &&
    (sync.reported_at === null || sync.requested_at > sync.reported_at);
  let tone: BadgeTone = "success";
  let label = "Synced";
  let text = `${sync.summary.rows ?? 0} registrations and ${sync.summary.photos ?? 0} photos are in Google.`;
  if (sync.summary.waiting)
    text += ` ${sync.summary.waiting} photos are still being copied.`;
  if (sync.summary.missing)
    text += ` ${sync.summary.missing} photos could not be found on the website.`;
  if (sync.error) {
    tone = "danger";
    label = "Problem";
    text = sync.error;
  } else if (!connected) {
    tone = "neutral";
    label = "Not live yet";
    text = sync.synced_at
      ? "Google has a copy, but the script link is missing, so it only updates every hour."
      : "Follow the steps below to connect Google.";
  } else if (waiting && late) {
    tone = "danger";
    label = "No answer";
    text =
      "Google has not answered. Check the script link, and that “Who has access” is set to Anyone.";
  } else if (waiting || !sync.synced_at) {
    tone = "warning";
    label = "Syncing";
    text = "Waiting for Google to finish.";
  }
  return { tone, label, text };
}

export function AdminGoogleBackup() {
  const [sync, setSync] = useState<Sync | null>(() =>
    recall("settings.google", null),
  );
  const [links, setLinks] = useState<Links | null>(() => sync && linksOf(sync));
  const [late, setLate] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const edited = useRef(false);

  const refresh = useCallback(async () => {
    const { data, error } = await tedxSchema()
      .from("google_sync")
      .select(
        "sheet_url,folder_url,script_url,requested_at,reported_at,synced_at,error,summary",
      )
      .eq("singleton", true)
      .single();
    if (error) return setMessage(error.message);
    setMessage("");
    const next = remember("settings.google", data as Sync);
    setSync(next);
    setLate(Date.now() - Date.parse(next.requested_at ?? "") > 120000);
    if (!edited.current) setLinks(linksOf(next));
  }, []);

  useEffect(() => {
    async function load() {
      await refresh();
    }
    void load();
    return watchTedxTable("google_sync", refresh);
  }, [refresh]);

  function edit(changes: Partial<Links>) {
    edited.current = true;
    if (links) setLinks({ ...links, ...changes });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!links) return;
    setBusy(true);
    const { error } = await tedxSchema().rpc("google_sync_save", {
      sheet: links.sheet_url,
      folder: links.folder_url,
      script: links.script_url,
    });
    if (!error) {
      edited.current = false;
      await refresh();
    }
    setBusy(false);
    if (error)
      toast.error("Links not saved", {
        description: error.message.includes("check constraint")
          ? "One of the links is not the right kind. Copy each one again from Google."
          : error.message,
      });
    else toast.success("Links saved");
  }

  async function syncNow() {
    setBusy(true);
    const { error } = await tedxSchema().rpc("google_sync_now");
    if (!error) await refresh();
    setBusy(false);
    toast.result(error, "Sync started", "Sync not started");
  }

  async function copyScript() {
    setBusy(true);
    try {
      const [script, secret] = await Promise.all([
        fetch("/google-sync-script.txt").then((response) => {
          if (!response.ok) throw new Error("The script could not be loaded.");
          return response.text();
        }),
        tedxSchema().rpc("google_sync_secret"),
      ]);
      if (secret.error) throw new Error(secret.error.message);
      const endpoint = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/mirror`;
      await navigator.clipboard.writeText(
        script
          .replace("PASTE_SECRET", secret.data)
          .replace("PASTE_ENDPOINT", endpoint),
      );
      toast.success("Script copied", {
        description: "It contains a private key. Paste it only in Google.",
      });
    } catch (cause) {
      toast.error("Script not copied", {
        description: cause instanceof Error ? cause.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  if (!links || !sync)
    return message ? (
      <p className="text-xs text-fg-muted" role="alert">
        {message}
      </p>
    ) : (
      <Loader label="Loading Google backup" />
    );

  const connected = Boolean(
    sync.sheet_url && sync.folder_url && sync.script_url,
  );
  const status = describe(sync, connected, late);

  return (
    <>
      <section className={`${adminCard} px-5 py-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AdminBadge tone={status.tone}>{status.label}</AdminBadge>
            <span className="text-xs text-fg-muted">
              {sync.synced_at
                ? `Last synced ${showTime(sync.synced_at)}`
                : "Never synced"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <AdminBiSync disabled={!connected} />
            <button
              className={adminSecondaryButton}
              disabled={busy || !connected}
              onClick={() => void syncNow()}
              type="button"
            >
              <LuRefreshCw aria-hidden="true" size={13} />
              Sync now
            </button>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-fg-light">{status.text}</p>
        <p className="mt-2 text-xs text-fg-muted">
          The website updates Google by itself. Bi-sync brings edits made in the
          Attendees tab back to the website, after you check them.
        </p>
      </section>

      <form onSubmit={(event) => void save(event)}>
        <h2 className="mb-3 mt-8 text-sm font-medium">Links</h2>
        <div className={adminCard}>
          <AdminRow
            hint="Existing data in it is kept, and a copy is saved first"
            label="Google Sheet"
          >
            <input
              className={adminInput}
              onChange={(event) => edit({ sheet_url: event.target.value })}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              type="url"
              value={links.sheet_url}
            />
          </AdminRow>
          <AdminRow
            hint="Photos and backup files go here"
            label="Google Drive folder"
          >
            <input
              className={adminInput}
              onChange={(event) => edit({ folder_url: event.target.value })}
              placeholder="https://drive.google.com/drive/folders/…"
              type="url"
              value={links.folder_url}
            />
          </AdminRow>
          <AdminRow hint="From step 5 below" label="Script link">
            <input
              className={adminInput}
              onChange={(event) => edit({ script_url: event.target.value })}
              placeholder="https://script.google.com/macros/s/…/exec"
              type="url"
              value={links.script_url}
            />
          </AdminRow>
        </div>
        <div className="mt-4 flex items-center justify-between gap-4">
          <p className="text-xs text-fg-muted">
            These will hold phone numbers, ID cards and ticket codes. Share them
            only with people you trust.
          </p>
          <button className={adminButton} disabled={busy}>
            Save links
          </button>
        </div>
      </form>

      <div className="mb-3 mt-8 flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">Set up once</h2>
        <button
          className={adminSecondaryButton}
          disabled={busy}
          onClick={() => void copyScript()}
          type="button"
        >
          <LuCopy aria-hidden="true" size={13} />
          Copy script
        </button>
      </div>
      <ol className={adminCard}>
        {steps.map((step, index) => (
          <li
            className="flex gap-4 border-b border-line px-5 py-3 text-[13px] leading-5 text-fg-light last:border-b-0"
            key={step}
          >
            <span className="text-fg-muted">{index + 1}</span>
            {step}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-fg-muted">
        To change the Sheet or folder later, only paste the new links and save.
        If another Google account owns them, share them as Editor with the
        account that runs the script.
      </p>
    </>
  );
}
