"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LuColumns3,
  LuDownload,
  LuPlus,
  LuScanLine,
  LuShieldCheck,
  LuTrash2,
  LuUserRound,
  LuUsers,
} from "react-icons/lu";
import { toast } from "@/lib/toast";
import { Dropdown } from "@/components/Dropdown";
import { AdminRefresh } from "@/components/admin/AdminRefresh";
import AdminShell from "@/components/admin/AdminShell";
import { tedxSchema } from "@/lib/supabase/browser";
import { isRemembered, recall, remember } from "@/lib/remember";
import { watchTedxTable } from "@/lib/realtime";
import { useNotes } from "@/lib/useNotes";
import {
  columnsFor,
  deleteCustomColumn,
  type CustomColumn,
} from "@/lib/customColumns";
import { AdminAddUser } from "@/components/admin/AdminAddUser";
import { AdminColumns } from "@/components/admin/AdminColumns";
import {
  AdminGrid,
  customGridColumns,
  exportCsv,
  notesColumn,
  type GridColumn,
} from "@/components/admin/AdminGrid";
import {
  AdminBadge,
  AdminNotice,
  AdminToolbar,
  adminButton,
  adminIconButton,
  adminSecondaryButton,
} from "@/components/admin/AdminPrimitives";

type Profile = {
  user_id: string;
  email: string;
  full_name: string;
  role: "participant" | "volunteer" | "admin";
  created_at: string;
  custom?: Record<string, unknown>;
  inviteId?: string;
};

type Invite = Omit<Profile, "user_id" | "inviteId"> & { id: string };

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
  const [profiles, setProfiles] = useState<Profile[]>(() =>
    recall("users.rows", []),
  );
  const { notes, refreshNotes, saveNote } = useNotes("users");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!isRemembered("users.rows"));
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [customColumns, setCustomColumns] = useState<CustomColumn[]>(() =>
    recall("users.columns", []),
  );
  const [canAdd, setCanAdd] = useState(() => recall("users.canAdd", false));
  const [showAdd, setShowAdd] = useState(false);
  const closeAdd = useCallback(() => setShowAdd(false), []);
  const [showColumns, setShowColumns] = useState(false);
  const closeColumns = useCallback(() => setShowColumns(false), []);
  const [view, setView] = useState<Profile["role"] | null>(null);

  async function refresh() {
    const [profilesResult, invitesResult, settingsResult] = await Promise.all([
      tedxSchema().from("profiles").select("*").order("created_at"),
      tedxSchema()
        .from("user_invites")
        .select("id,email,full_name,role,custom,created_at")
        .order("created_at"),
      tedxSchema()
        .from("settings")
        .select("custom_columns")
        .eq("singleton", true)
        .single(),
    ]);
    setLoading(false);
    const error = profilesResult.error ?? settingsResult.error;
    if (error) setMessage(error.message);
    else {
      setProfiles(
        remember("users.rows", [
          ...((profilesResult.data ?? []) as Profile[]),
          ...((invitesResult.data ?? []) as Invite[]).map(
            ({ id, ...invite }) => ({
              ...invite,
              user_id: `invite-${id}`,
              inviteId: id,
            }),
          ),
        ]),
      );
      setCanAdd(remember("users.canAdd", !invitesResult.error));
      setCustomColumns(
        remember(
          "users.columns",
          columnsFor(settingsResult.data?.custom_columns, "profiles"),
        ),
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
    const id = toast.loading("Saving…");
    const { error } = row.inviteId
      ? await tedxSchema()
          .from("user_invites")
          .update(changes)
          .eq("id", row.inviteId)
      : await tedxSchema().rpc("admin_update_profile", {
          target_user: row.user_id,
          changes,
        });
    if (!error) await refresh();
    toast.result(error, "User updated", "User not updated", id);
  }

  async function removeInvite(row: Profile) {
    if (!window.confirm(`Remove ${row.email}? They have not signed in yet.`))
      return;
    const { error } = await tedxSchema()
      .from("user_invites")
      .delete()
      .eq("id", row.inviteId);
    if (!error) await refresh();
    toast.result(error, "User removed", "User not removed");
  }

  async function updateRole(profile: Profile, role: Profile["role"]) {
    if (!window.confirm(`Change ${profile.email} to ${role}?`)) return;
    if (profile.inviteId) return update(profile, { role });
    setBusy(true);
    const { error } = await tedxSchema().rpc("set_profile_role", {
      target_user: profile.user_id,
      new_role: role,
    });
    setBusy(false);
    if (!error) await refresh();
    toast.result(error, "User role updated", "Role not changed");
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
        <Dropdown<Profile["role"]>
          className="h-[26px] rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-maroon-line"
          disabled={busy}
          label={`Role for ${row.email}`}
          onChange={(role) => void updateRole(row, role)}
          options={[
            ...(row.inviteId
              ? []
              : [{ value: "participant" as const, label: "Participant" }]),
            { value: "volunteer", label: "Volunteer" },
            { value: "admin", label: "Admin" },
          ]}
          value={row.role}
        />
      ),
    },
    {
      key: "status",
      label: "status",
      type: "enum",
      width: 200,
      value: (row) => (row.inviteId ? "not signed in" : "active"),
      cell: (row) =>
        row.inviteId ? (
          <span className="flex items-center justify-between gap-2">
            <AdminBadge tone="warning">Not signed in</AdminBadge>
            <button
              aria-label={`Remove ${row.email}`}
              className={adminIconButton}
              onClick={() => void removeInvite(row)}
            >
              <LuTrash2 aria-hidden="true" size={14} />
            </button>
          </span>
        ) : (
          <AdminBadge>Active</AdminBadge>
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
    notesColumn(notes, (row) => row.email.toLowerCase(), saveNote),
    ...customGridColumns<Profile>(
      customColumns,
      (row, custom) => void update(row, { custom }),
      (column) => void deleteCustomColumn("profiles", column, refresh),
    ),
  ];

  return (
    <AdminShell
      loading={loading}
      onFind={setQuery}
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
        <AdminRefresh
          onRefresh={async () => {
            await Promise.all([refresh(), refreshNotes()]);
          }}
        />
        {canAdd && (
          <button className={adminButton} onClick={() => setShowAdd(true)}>
            <LuPlus aria-hidden="true" size={14} />
            Add row
          </button>
        )}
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
      {showAdd && <AdminAddUser onAdded={refresh} onClose={closeAdd} />}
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
