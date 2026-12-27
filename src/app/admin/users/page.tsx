"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LuColumns3,
  LuDownload,
  LuRefreshCw,
  LuScanLine,
  LuShieldCheck,
  LuUserRound,
  LuUsers,
} from "react-icons/lu";
import AdminShell from "@/components/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { watchTedxTable } from "@/lib/realtime";
import { columnsFor, type CustomColumn } from "@/lib/customColumns";
import { AdminColumns } from "@/components/AdminColumns";
import {
  AdminGrid,
  customGridColumns,
  exportCsv,
  type GridColumn,
} from "@/components/AdminGrid";
import {
  AdminNotice,
  AdminToolbar,
  adminIconButton,
  adminSecondaryButton,
} from "@/components/AdminPrimitives";

type Profile = {
  user_id: string;
  email: string;
  full_name: string;
  role: "participant" | "volunteer" | "admin";
  created_at: string;
  custom?: Record<string, unknown>;
};

const views: {
  label: string;
  role: Profile["role"] | null;
  icon: typeof LuUsers;
}[] = [
  { label: "All users", role: null, icon: LuUsers },
  { label: "Admins", role: "admin", icon: LuShieldCheck },
  { label: "Volunteers", role: "volunteer", icon: LuScanLine },
  { label: "Participants", role: "participant", icon: LuUserRound },
];

export default function AdminUsers() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [message, setMessage] = useState("Loading users…");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [customColumns, setCustomColumns] = useState<CustomColumn[]>([]);
  const [showColumns, setShowColumns] = useState(false);
  const closeColumns = useCallback(() => setShowColumns(false), []);
  const [view, setView] = useState<Profile["role"] | null>(null);

  async function refresh() {
    const [profilesResult, settingsResult] = await Promise.all([
      tedxSchema().from("profiles").select("*").order("created_at"),
      tedxSchema()
        .from("settings")
        .select("custom_columns")
        .eq("singleton", true)
        .single(),
    ]);
    const error = profilesResult.error ?? settingsResult.error;
    if (error) setMessage(error.message);
    else {
      setProfiles((profilesResult.data ?? []) as Profile[]);
      setCustomColumns(
        columnsFor(settingsResult.data?.custom_columns, "profiles"),
      );
      setMessage("");
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) await refresh();
    }
    void load();
    const stop = watchTedxTable("profiles", refresh);
    return () => {
      active = false;
      stop();
    };
  }, []);

  async function update(row: Profile, changes: Record<string, unknown>) {
    setMessage("Saving…");
    const { error } = await tedxSchema().rpc("admin_update_profile", {
      target_user: row.user_id,
      changes,
    });
    if (!error) await refresh();
    setMessage(error ? error.message : "User updated.");
  }

  async function updateRole(profile: Profile, role: Profile["role"]) {
    if (!window.confirm(`Change ${profile.email} to ${role}?`)) return;
    setBusy(true);
    const { error } = await tedxSchema().rpc("set_profile_role", {
      target_user: profile.user_id,
      new_role: role,
    });
    setBusy(false);
    if (!error) await refresh();
    setMessage(error ? error.message : "User role updated.");
  }

  const visible = profiles.filter(
    (profile) =>
      (view === null || profile.role === view) &&
      `${profile.full_name} ${profile.email}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );

  const editable = profiles.some((profile) => profile.custom !== undefined);
  const columns: GridColumn<Profile>[] = [
    {
      key: "name",
      label: "full_name",
      type: "text",
      width: 240,
      value: (row) => row.full_name || null,
      save: editable
        ? (row, full_name) => void update(row, { full_name })
        : undefined,
    },
    {
      key: "email",
      label: "email",
      type: "text",
      width: 280,
      value: (row) => row.email,
    },
    {
      key: "role",
      label: "role",
      type: "enum",
      width: 180,
      value: (row) => row.role,
      cell: (row) => (
        <select
          aria-label={`Role for ${row.email}`}
          className="w-full rounded outline-none focus-visible:ring-2 focus-visible:ring-maroon-line"
          disabled={busy}
          onChange={(event) =>
            void updateRole(row, event.target.value as Profile["role"])
          }
          value={row.role}
        >
          <option value="participant">Participant</option>
          <option value="volunteer">Volunteer</option>
          <option value="admin">Admin</option>
        </select>
      ),
    },
    {
      key: "created",
      label: "created_at",
      type: "timestamp",
      width: 220,
      value: (row) => row.created_at,
      cell: (row) => new Date(row.created_at).toLocaleString(),
    },
    ...customGridColumns<Profile>(customColumns, (row, custom) => {
      void update(row, { custom });
    }),
  ];

  return (
    <AdminShell
      panel={{
        title: "Users",
        items: views.map((item) => ({
          label: item.label,
          icon: item.icon,
          active: view === item.role,
          count: profiles.filter(
            (profile) => item.role === null || profile.role === item.role,
          ).length,
          onSelect: () => {
            setView(item.role);
            setSelected([]);
          },
        })),
      }}
    >
      <AdminToolbar
        onQuery={setQuery}
        placeholder="Filter by name or email…"
        query={query}
      >
        {editable && (
          <button
            className={adminSecondaryButton}
            onClick={() => setShowColumns(true)}
          >
            <LuColumns3 aria-hidden="true" size={14} />
            Add column
          </button>
        )}
        <button
          className={adminSecondaryButton}
          onClick={() =>
            exportCsv(
              "users",
              columns,
              selected.length > 0
                ? visible.filter((row) => selected.includes(row.user_id))
                : visible,
            )
          }
        >
          <LuDownload aria-hidden="true" size={14} />
          {selected.length > 0 ? `Export ${selected.length}` : "Export CSV"}
        </button>
        <button
          aria-label="Refresh"
          className={adminIconButton}
          onClick={() => void refresh()}
        >
          <LuRefreshCw aria-hidden="true" size={14} />
        </button>
      </AdminToolbar>
      <AdminNotice>{message}</AdminNotice>
      <AdminGrid
        columns={columns}
        empty={message ? "" : "No users in this view"}
        name="users"
        onSelect={setSelected}
        rowId={(row) => row.user_id}
        rows={visible}
        selected={selected}
      />
      {showColumns && (
        <AdminColumns
          columns={customColumns}
          onChange={refresh}
          onClose={closeColumns}
          table="profiles"
        />
      )}
    </AdminShell>
  );
}
