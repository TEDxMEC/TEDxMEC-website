"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import { Dropdown } from "@/components/Dropdown";
import {
  AdminDrawer,
  AdminRow,
  adminButton,
  adminInput,
} from "@/components/admin/AdminPrimitives";
import { tedxSchema } from "@/lib/supabase/browser";

export function AdminAddUser({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("volunteer");
  const [busy, setBusy] = useState(false);

  async function addUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const { error } = await tedxSchema().rpc("admin_add_user", {
      user_email: email,
      user_role: role,
      user_name: name,
    });
    setBusy(false);
    toast.result(error, "User added", "User not added");
    if (error) return;
    await onAdded();
    onClose();
  }

  return (
    <AdminDrawer onClose={onClose} title="Add user">
      <form className="flex flex-1 flex-col" onSubmit={addUser}>
        <AdminRow
          hint="The exact Google account they will sign in with"
          label="Email"
        >
          <input
            className={adminInput}
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </AdminRow>
        <AdminRow hint="Optional" label="Name">
          <input
            className={adminInput}
            maxLength={160}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </AdminRow>
        <AdminRow label="Role">
          <Dropdown
            className={adminInput}
            label="Role"
            onChange={setRole}
            options={[
              { value: "volunteer", label: "Volunteer" },
              { value: "admin", label: "Admin" },
            ]}
            value={role}
          />
        </AdminRow>
        <footer className="mt-auto flex items-center justify-between gap-3 border-t border-line px-5 py-3">
          <span className="text-xs text-fg-muted">
            They get this role when they first sign in. No email is sent.
          </span>
          <button className={adminButton} disabled={busy}>
            {busy ? "Adding…" : "Add user"}
          </button>
        </footer>
      </form>
    </AdminDrawer>
  );
}
