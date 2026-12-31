import { createClient } from "npm:@supabase/supabase-js@2";

type Row = Record<string, any>;
type Column = {
  key: string;
  label: string;
  locked?: boolean;
  time?: boolean;
};
type Photo = {
  key: string;
  bucket: string;
  path: string;
  folder: string;
  tag: string;
  name: string;
};

const client = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const words: Record<string, string> = {
  registered: "Registered",
  started: "Started",
  removed: "Removed",
  blacklisted: "Blacklisted",
  refund_due: "Refund due",
  unchecked: "Unchecked",
  verified: "Verified",
  mismatch: "Mismatch",
  veg: "Veg",
  "non-veg": "Non-veg",
  participant: "Participant",
  volunteer: "Volunteer",
  admin: "Admin",
};
const word = (value: string | null) =>
  value ? (words[value] ?? value) : "";
const yesNo = (value: boolean) => (value ? "Yes" : "No");
const photoKey = (bucket: string, path: string | null) =>
  path ? { photo: `${bucket}/${path}` } : "";

function time(value: string | null) {
  if (!value) return "";
  const day = 24 * 60 * 60;
  const indiaOffset = 5.5 * 60 * 60;
  const seconds = Math.floor(Date.parse(value) / 1000) + indiaOffset;
  return seconds / day + 25569;
}

async function sha256(text: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function uniqueLabels(columns: Column[]) {
  const seen = new Set<string>();
  return columns.map((column) => {
    let label = column.label.trim() || column.key;
    for (let copy = 2; seen.has(label.toLowerCase()); copy++)
      label = `${column.label.trim()} (${copy})`;
    seen.add(label.toLowerCase());
    return { ...column, label };
  });
}

function customColumns(data: Row, table: string): Column[] {
  return (data.settings.custom_columns ?? [])
    .filter((column: Row) => (column.table ?? "registrations") === table)
    .map((column: Row) => ({
      key: `custom.${column.key}`,
      label: column.label,
    }));
}

function customValues(row: Row, columns: Column[]) {
  return Object.fromEntries(
    columns.map(({ key }) => {
      const value = row.custom?.[key.slice("custom.".length)];
      return [
        key,
        typeof value === "object" && value !== null
          ? JSON.stringify(value)
          : (value ?? ""),
      ];
    }),
  );
}

function attendeesTab(data: Row) {
  const accounts = new Map<string, Row>(
    data.profiles.map((person: Row) => [person.user_id, person]),
  );
  const types = new Map<string, Row>(
    data.ticket_types.map((type: Row) => [type.id, type]),
  );
  const phases = new Map<string, Row>(
    data.sale_phases.map((phase: Row) => [phase.id, phase]),
  );
  const notes = new Map<string, string>(
    data.notes
      .filter((note: Row) => note.table_name === "registrations")
      .map((note: Row) => [note.row_id, note.note]),
  );
  const custom = customColumns(data, "registrations");
  const fields = new Map<string, Column>();
  for (const type of data.ticket_types)
    for (const field of type.fields ?? [])
      if (!fields.has(field.key))
        fields.set(field.key, {
          key: `details.${field.key}`,
          label: field.label,
          locked: true,
        });

  const columns: Column[] = [
    { key: "name", label: "Name", locked: true },
    { key: "email", label: "Email", locked: true },
    { key: "phone", label: "Phone" },
    { key: "ticket", label: "Ticket", locked: true },
    ...fields.values(),
    { key: "status", label: "Status", locked: true },
    { key: "status_reason", label: "Status reason", locked: true },
    { key: "payment", label: "Payment" },
    { key: "amount", label: "Amount", locked: true },
    { key: "utr", label: "UTR" },
    { key: "upi_id", label: "Paid to UPI ID", locked: true },
    { key: "food", label: "Food" },
    { key: "fasting", label: "Fasting" },
    { key: "booked_by", label: "Booked by", locked: true },
    { key: "paid_with", label: "Paid together with", locked: true },
    { key: "ticket_code", label: "Ticket code", locked: true },
    { key: "checked_in_at", label: "Checked in at", locked: true, time: true },
    { key: "receipt", label: "Payment screenshot", locked: true },
    { key: "id_card", label: "ID card", locked: true },
    { key: "note", label: "Notes" },
    ...custom,
    { key: "phase", label: "Sale phase", locked: true },
    { key: "source", label: "Added from", locked: true },
    { key: "created_at", label: "Created at", locked: true, time: true },
    { key: "updated_at", label: "Updated at", locked: true, time: true },
  ];

  const rows = data.registrations.map((row: Row) => {
    const account = accounts.get(row.user_id);
    const together = data.registrations.filter(
      (other: Row) =>
        row.booking_id &&
        other.booking_id === row.booking_id &&
        other.id !== row.id,
    );
    const details = Object.fromEntries(
      [...fields.keys()].map((key) => [
        `details.${key}`,
        row.details?.[key] ?? "",
      ]),
    );
    return {
      id: row.id,
      values: {
        name: row.name ?? "",
        email: row.email ?? "",
        phone: row.phone ?? "",
        ticket: types.get(row.ticket_type_id)?.label ?? "",
        ...details,
        status: word(row.status),
        status_reason: row.status_reason ?? "",
        payment: word(row.payment_check),
        amount: row.amount ?? "",
        utr: row.utr ?? "",
        upi_id: row.upi_id ?? "",
        food: word(row.food_pref),
        fasting: yesNo(row.fasting),
        booked_by: row.user_id
          ? account?.full_name || account?.email || row.email
          : "Added by the team",
        paid_with: together.map((other: Row) => other.name).join(", "),
        ticket_code: row.ticket_code ?? "",
        checked_in_at: time(row.checked_in_at),
        receipt: photoKey("tedx-receipts", row.receipt_path),
        id_card: photoKey("tedx-id-cards", row.id_card_path),
        note: notes.get(row.id) ?? "",
        ...customValues(row, custom),
        phase: phases.get(row.phase_id)?.name ?? "",
        source: row.source === "admin" ? "Admin" : "Website",
        created_at: time(row.created_at),
        updated_at: time(row.updated_at),
      },
    };
  });
  return { name: "Attendees", columns: uniqueLabels(columns), rows };
}

function usersTab(data: Row) {
  const custom = customColumns(data, "profiles");
  const notes = new Map<string, string>(
    data.notes
      .filter((note: Row) => note.table_name === "users")
      .map((note: Row) => [note.row_id, note.note]),
  );
  const people = [
    ...data.profiles.map((row: Row) => ({
      ...row,
      id: row.user_id,
      state: "Signed up",
    })),
    ...data.user_invites.map((row: Row) => ({
      ...row,
      state: "Not signed in yet",
    })),
  ];
  return {
    name: "Users",
    columns: uniqueLabels([
      { key: "name", label: "Name", locked: true },
      { key: "email", label: "Email", locked: true },
      { key: "role", label: "Role", locked: true },
      { key: "state", label: "Account", locked: true },
      { key: "note", label: "Notes", locked: true },
      ...custom.map((column) => ({ ...column, locked: true })),
      { key: "created_at", label: "Created at", locked: true, time: true },
    ]),
    rows: people.map((row: Row) => ({
      id: row.id,
      values: {
        name: row.full_name ?? "",
        email: row.email ?? "",
        role: word(row.role),
        state: row.state,
        note: notes.get(row.id) ?? "",
        ...customValues(row, custom),
        created_at: time(row.created_at),
      },
    })),
  };
}

function ticketTypesTab(data: Row) {
  return {
    name: "Ticket types",
    columns: uniqueLabels([
      { key: "label", label: "Ticket", locked: true },
      { key: "fields", label: "Extra questions", locked: true },
      { key: "needs_id_card", label: "Needs ID card", locked: true },
      { key: "active", label: "Active", locked: true },
      ...data.sale_phases.map((phase: Row) => ({
        key: `price.${phase.id}`,
        label: `Price: ${phase.name}`,
        locked: true,
      })),
    ]),
    rows: data.ticket_types.map((row: Row) => ({
      id: row.id,
      values: {
        label: row.label,
        fields: (row.fields ?? [])
          .map((field: Row) => field.label)
          .join(", "),
        needs_id_card: yesNo(row.needs_id_card),
        active: yesNo(row.active),
        ...Object.fromEntries(
          data.sale_phases.map((phase: Row) => [
            `price.${phase.id}`,
            row.prices?.[phase.id] ?? "",
          ]),
        ),
      },
    })),
  };
}

function salePhasesTab(data: Row) {
  return {
    name: "Sale phases",
    columns: [
      { key: "name", label: "Phase", locked: true },
      { key: "opens_at", label: "Opens at", locked: true, time: true },
      { key: "closes_at", label: "Closes at", locked: true, time: true },
      { key: "max_limit", label: "Limit", locked: true },
      { key: "force_closed", label: "Closed by hand", locked: true },
    ],
    rows: data.sale_phases.map((row: Row) => ({
      id: row.id,
      values: {
        name: row.name,
        opens_at: time(row.opens_at),
        closes_at: time(row.closes_at),
        max_limit: row.max_limit,
        force_closed: yesNo(row.force_closed),
      },
    })),
  };
}

function settingsTab(data: Row) {
  const settings = data.settings;
  const rows: [string, string, unknown][] = [
    ["event_name", "Event name", settings.event_name],
    ["venue", "Venue", settings.venue],
    ["starts_at", "Event starts", time(settings.starts_at)],
    ["capacity", "Capacity", settings.capacity],
    ["max_tickets", "Tickets per booking", settings.max_tickets],
    ["hold_minutes", "Minutes to pay", settings.hold_minutes],
    ["upi_id", "UPI ID", settings.upi_id],
    ["payee_name", "Payee name", settings.payee_name],
    [
      "payment_qr",
      "Payment QR",
      photoKey("tedx-assets", settings.payment_qr_path),
    ],
    [
      "tickets_release_at",
      "QR ticket release",
      time(settings.tickets_release_at),
    ],
    [
      "certificates_release_at",
      "Certificate release",
      time(settings.certificates_release_at),
    ],
  ];
  return {
    name: "Settings",
    columns: [
      { key: "setting", label: "Setting", locked: true },
      { key: "value", label: "Value", locked: true },
    ],
    rows: rows.map(([id, setting, value]) => ({
      id,
      time: id.endsWith("_at"),
      values: { setting, value: value ?? "" },
    })),
  };
}

async function photosOf(data: Row): Promise<Photo[]> {
  const wanted: [string, string | null, string, string][] = [];
  for (const row of data.registrations) {
    wanted.push([
      "tedx-receipts",
      row.receipt_path,
      "Payment screenshots",
      row.name,
    ]);
    wanted.push(["tedx-id-cards", row.id_card_path, "ID cards", row.name]);
  }
  wanted.push([
    "tedx-assets",
    data.settings.payment_qr_path,
    "Site images",
    "Payment QR",
  ]);
  const stored = new Set<string>(data.stored_photos);
  const photos = new Map<string, Photo>();
  for (const [bucket, path, folder, owner] of wanted) {
    const key = `${bucket}/${path}`;
    if (!path || !stored.has(key) || photos.has(key)) continue;
    const tag = (await sha256(key)).slice(0, 10);
    const person = (owner ?? "").replace(/[\\/:*?"<>|\s]+/g, " ").trim();
    photos.set(key, {
      key,
      bucket,
      path,
      folder,
      tag,
      name: `${person || "Unknown"} - ${tag}.${path.split(".").pop()}`,
    });
  }
  return [...photos.values()];
}

async function snapshot(secret: string, includeAudit: boolean) {
  const { data, error } = await client
    .schema("tedx")
    .rpc("google_sync_snapshot", { secret, include_audit: includeAudit });
  if (error) throw new Error(error.message);
  return data as Row;
}

async function pull(body: Row) {
  const data = await snapshot(body.secret, false);
  const tabs = [
    attendeesTab(data),
    usersTab(data),
    ticketTypesTab(data),
    salePhasesTab(data),
    settingsTab(data),
  ];
  const hash = await sha256(JSON.stringify([data, tabs]));
  if (hash === body.hash) return { unchanged: true, hash };
  const { links, ...backup } = data;
  return {
    hash,
    links,
    tabs,
    photos: await photosOf(data),
    backup: JSON.stringify(
      { saved_at: new Date().toISOString(), ...backup },
      null,
      1,
    ),
  };
}

async function fullBackup(body: Row) {
  const { links: _links, ...backup } = await snapshot(body.secret, true);
  return {
    backup: JSON.stringify(
      { saved_at: new Date().toISOString(), ...backup },
      null,
      1,
    ),
  };
}

async function photoLinks(body: Row) {
  const wanted = new Set<string>(body.keys);
  const photos = (await photosOf(await snapshot(body.secret, false))).filter(
    (photo) => wanted.has(photo.key),
  );
  const urls: Record<string, string> = {};
  for (const bucket of new Set(photos.map((photo) => photo.bucket))) {
    const group = photos.filter((photo) => photo.bucket === bucket);
    const { data, error } = await client.storage.from(bucket).createSignedUrls(
      group.map((photo) => photo.path),
      600,
    );
    if (error) throw new Error(error.message);
    data.forEach((item, index) => {
      if (item.signedUrl) urls[group[index].key] = item.signedUrl;
    });
  }
  return { urls };
}

async function report(body: Row) {
  const { error } = await client.schema("tedx").rpc("google_sync_report", {
    secret: body.secret,
    failure: body.error ?? null,
    details: body.details ?? {},
  });
  if (error) throw new Error(error.message);
  return { ok: true };
}

async function askScript(request: Request, body: Row) {
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    request.headers.get("apikey") ?? "",
    {
      auth: { persistSession: false },
      global: {
        headers: { Authorization: request.headers.get("Authorization") ?? "" },
      },
    },
  ).schema("tedx");
  const secret = await admin.rpc("google_sync_secret");
  if (secret.error) throw new Error("admin access required");
  const sync = await admin.from("google_sync").select("script_url").single();
  if (!sync.data?.script_url) throw new Error("Add the script link first");

  const data = await snapshot(secret.data, false);
  const response = await fetch(sync.data.script_url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...body,
      secret: secret.data,
      columns: attendeesTab(data).columns,
    }),
  });
  const text = await response.text();
  let answer: Row;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new Error(
      "Google gave an unexpected answer. Copy the script again and deploy it as a new version.",
    );
  }
  if (answer.error) throw new Error(answer.error);
  return { answer, secret: secret.data as string };
}

const choices: Record<string, [string, Record<string, unknown>]> = {
  food: [
    "Use Veg, Non-veg or Not selected",
    {
      veg: "veg",
      "non-veg": "non-veg",
      "not selected": "Not selected",
      "": "Not selected",
    },
  ],
  fasting: [
    "Use Yes or No",
    { yes: true, true: true, no: false, false: false, "": false },
  ],
  payment: [
    "Use Unchecked, Verified or Mismatch",
    { unchecked: "unchecked", verified: "verified", mismatch: "mismatch" },
  ],
};
const fieldNames: Record<string, string> = {
  food: "food_pref",
  payment: "payment_check",
};
const phonePattern = /^[+0-9][0-9 ()-]{6,24}$/;

function readCell(key: string, text: string) {
  const field = fieldNames[key] ?? key;
  const value = text.trim();
  if (choices[key]) {
    const [problem, allowed] = choices[key];
    return Object.hasOwn(allowed, value.toLowerCase())
      ? { field, value: allowed[value.toLowerCase()] }
      : { field, problem };
  }
  if (key === "phone" && value && !phonePattern.test(value))
    return { field, problem: "This is not a valid phone number" };
  return { field, value };
}

function detailsProblem(fields: Row[], details: Row) {
  for (const field of fields) {
    const value = details[field.key];
    if (value === undefined) {
      if (field.required) return `${field.label} is missing`;
      continue;
    }
    const size = field.type === "year" ? value : value.length;
    const wrong =
      field.type === "select"
        ? !field.options.includes(value)
        : (field.type === "year" && !Number.isInteger(value)) ||
          size < (field.min ?? -Infinity) ||
          size > (field.max ?? Infinity);
    if (wrong)
      return field.type === "select"
        ? `${field.label}: use ${field.options.join(", ")}`
        : `${field.label} is not valid`;
  }
  return "";
}

function readNewPerson(cells: Row, data: Row, columns: Column[]) {
  const get = (key: string) => {
    const column = columns.find((item) => item.key === key);
    return String(column ? (cells[column.label] ?? "") : "").trim();
  };
  const email = get("email").toLowerCase();
  const type = data.ticket_types.find(
    (item: Row) =>
      item.active && item.label.toLowerCase() === get("ticket").toLowerCase(),
  );
  const details: Row = {};
  for (const field of type?.fields ?? []) {
    const value = get(`details.${field.key}`);
    if (value) details[field.key] = field.type === "year" ? Number(value) : value;
  }
  const badDetails = detailsProblem(type?.fields ?? [], details);
  const extras = columns
    .filter(
      (column) =>
        !column.locked && column.key !== "phone" && get(column.key) !== "",
    )
    .map((column) => ({
      label: column.label,
      ...readCell(column.key, get(column.key)),
    }));
  const badExtra = extras.find((extra) => "problem" in extra) as
    | Row
    | undefined;
  let problem = "";
  if (!get("name")) problem = "Name is missing";
  else if (!email.includes("@")) problem = "Email is missing or not valid";
  else if (
    data.registrations.some((row: Row) => row.email?.toLowerCase() === email)
  )
    problem = "This email already has a registration";
  else if (!type) problem = "Ticket does not match an active ticket type";
  else if (type.needs_id_card)
    problem = "This ticket needs an ID card, so add the person on the website";
  else if (badDetails) problem = badDetails;
  else if (get("phone") && !phonePattern.test(get("phone")))
    problem = "This is not a valid phone number";
  else if (get("amount") === "" || !(Number(get("amount")) >= 0))
    problem = "Amount is missing or not a number";
  else if (badExtra) problem = `${badExtra.label}: ${badExtra.problem}`;
  return {
    name: get("name"),
    email,
    phone: get("phone"),
    ticket: get("ticket"),
    ticket_type: type?.id ?? null,
    amount: Number(get("amount")),
    details,
    extras: extras.map(({ label: _label, ...extra }) => extra),
    problem,
  };
}

async function sheetChanges(body: Row, request: Request) {
  const { answer, secret } = await askScript(request, { action: "read" });
  const data = await snapshot(secret, false);
  const tab = attendeesTab(data);
  const people = new Map<string, Row>(
    data.registrations.map((row: Row) => [row.id, row]),
  );
  const shown = new Map<string, Row>(
    tab.rows.map((row: Row) => [row.id, row.values]),
  );
  const labels = new Map(tab.columns.map((item) => [item.key, item.label]));
  const describe = (id: string) => ({
    id,
    name: people.get(id)!.name,
    version: people.get(id)!.version,
  });
  return {
    changes: answer.edits
      .filter((edit: Row) => people.has(edit.id) && labels.has(edit.key))
      .map((edit: Row) => ({
        ...describe(edit.id),
        custom: people.get(edit.id)!.custom,
        key: edit.key,
        label: labels.get(edit.key),
        website: String(shown.get(edit.id)![edit.key]),
        sheet: edit.value,
        conflict: String(shown.get(edit.id)![edit.key]) !== String(edit.base),
        ...readCell(edit.key, edit.value),
      }))
      .filter((change: Row) => change.website !== change.sheet),
    removed: answer.deleted
      .filter((id: string) => people.has(id))
      .map((id: string) => ({
        ...describe(id),
        status: word(people.get(id)!.status),
      })),
    added: answer.added.map((cells: Row) =>
      readNewPerson(cells, data, tab.columns),
    ),
  };
}

async function keepWebsite(body: Row, request: Request) {
  await askScript(request, {
    action: "discard",
    cells: body.cells ?? [],
    rows: body.rows ?? [],
  });
  return { ok: true };
}

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const actions: Record<
  string,
  (body: Row, request: Request) => Promise<unknown>
> = {
  pull,
  report,
  "full-backup": fullBackup,
  "photo-links": photoLinks,
  "sheet-changes": sheetChanges,
  "keep-website": keepWebsite,
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  try {
    const body = await request.json();
    const action = Object.hasOwn(actions, body.action)
      ? actions[body.action]
      : null;
    if (request.method !== "POST" || !action)
      return Response.json({ error: "not found" }, { status: 404, headers });
    return Response.json(await action(body, request), { headers });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "failed";
    return Response.json(
      { error: message },
      {
        status: ["wrong secret", "admin access required"].includes(message)
          ? 403
          : 500,
        headers,
      },
    );
  }
});
