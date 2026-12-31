import { recall, remember } from "@/lib/remember";
import { tedxSchema } from "@/lib/supabase/browser";

export type SearchTarget = {
  href: string;
  view?: string;
  find?: string;
};

export type Person = SearchTarget & {
  key: string;
  name: string;
  detail: string;
};

const places: {
  href: string;
  words: string;
  views?: Record<string, string>;
  adminViews?: Record<string, string>;
}[] = [
  {
    href: "/admin/",
    words:
      "home main start overview summary stats statistics analytics numbers totals count graph chart report insights progress live food seats left remaining",
  },
  {
    href: "/admin/scan/",
    words:
      "scanner scanning qr qrcode barcode code camera check-in checkin gate entry entrance pass ticket door verify validate admit",
  },
  {
    href: "/admin/attendees/",
    words:
      "registrations registered registers signups bookings orders entries records sheet spreadsheet excel table rows data list students buyers customers payments paid money amount utr transaction receipt screenshot proof attendance attending audience guests visitors people participants crowd names food meal lunch diet veg vegetarian nonveg fasting check-in checkin phone email contact walk-in walkin export csv download add new",
    views: {
      Registered: "confirmed paid successful complete booked valid",
      "Checked in": "arrived entered present inside came",
      "Not checked in": "absent missing pending waiting remaining noshow",
    },
    adminViews: {
      "Payment to check":
        "unchecked unverified verify review pending payment waiting",
      "Payment mismatch":
        "wrong incorrect payment verify unverified problem issue error fake suspicious fraud",
      "Refund due": "refunds return money back owed repay",
      Removed: "deleted cancelled canceled dropped withdrawn trash",
      Blacklisted: "banned blocked blacklist spam denied",
    },
  },
  {
    href: "/admin/users/",
    words:
      "profiles accounts members people staff team crew organisers organizers roles permissions rights access login signin google invite invitation add new",
    views: {
      Admins:
        "administrators organisers organizers owners managers superuser core",
      Volunteers: "helpers staff crew ushers scanners",
      Participants: "students public attendees normal regular",
    },
  },
  {
    href: "/admin/settings/",
    words: "options configuration config preferences setup manage edit change",
    views: {
      General:
        "event name title venue place location address hall date time day when where starts schedule capacity seats maximum hold minutes reservation timer upi payee payment bank gpay phonepe paytm qr image tickets certificates release",
      "Sale phases":
        "sales selling open opening close closing start stop end dates early bird discount offer round batch force closed limit registration booking",
      "Ticket types":
        "tickets passes category price pricing cost fee charge rate amount fields form questions college student faculty alumni id card proof",
    },
  },
  {
    href: "/admin/audit/",
    words:
      "history logs changes activity actions record track timeline events security who when edited updated deleted old previous before after",
  },
];

const fillers = new Set(
  "a an the of in on to for my me i is are do how can where what show find go open see please and".split(
    " ",
  ),
);

function split(text: string) {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function queryWords(text: string) {
  const words = split(text);
  const useful = words.filter((word) => !fillers.has(word));
  return useful.length > 0 ? useful : words;
}

function distance(typed: string, word: string) {
  let older: number[] = [];
  let previous = Array.from({ length: word.length + 1 }, (_, index) => index);
  for (let row = 1; row <= typed.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= word.length; column += 1) {
      const changed = typed[row - 1] === word[column - 1] ? 0 : 1;
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + changed,
      );
      if (
        row > 1 &&
        column > 1 &&
        typed[row - 1] === word[column - 2] &&
        typed[row - 2] === word[column - 1]
      ) {
        current[column] = Math.min(current[column], older[column - 2] + 1);
      }
    }
    older = previous;
    previous = current;
  }
  return Math.min(...previous.slice(Math.max(1, typed.length - 1)));
}

function isSimilar(typed: string, word: string) {
  if (typed.length < 4 || word.length < 3) return false;
  const mistakes = distance(typed, word);
  if (typed[0] !== word[0]) return mistakes <= 1 && typed.length >= 5;
  return mistakes <= (typed.length >= 7 ? 2 : 1);
}

function score(query: string[], label: string, words: string) {
  const names = split(label);
  const related = split(words);
  let total = 0;
  let exact = true;
  for (const typed of query) {
    if (names.some((word) => word.startsWith(typed))) total += 4;
    else if (related.some((word) => word.startsWith(typed))) total += 3;
    else {
      exact = false;
      if (names.some((word) => isSimilar(typed, word))) total += 2;
      else if (related.some((word) => isSimilar(typed, word))) total += 1;
      else return { total: 0, exact };
    }
  }
  return { total, exact };
}

export function searchPlaces<Page extends { href: string; label: string }>(
  text: string,
  pages: Page[],
  admin: boolean,
) {
  const query = queryWords(text);
  const all = pages.flatMap((page) => {
    const place = places.find((item) => item.href === page.href);
    const whole = score(query, page.label, place?.words ?? "");
    return [
      {
        page,
        view: undefined as string | undefined,
        ...whole,
        total: whole.total && whole.total + 0.5,
      },
      ...Object.entries({
        ...place?.views,
        ...(admin ? place?.adminViews : undefined),
      }).map(([view, words]) => ({
        page,
        view: view as string | undefined,
        ...score(query, `${view} ${page.label}`, words),
      })),
    ];
  });
  if (query.length === 0) return all.filter((item) => !item.view);
  const matches = all.filter((item) => item.total > 0);
  const exact = matches.filter((item) => item.exact);
  return (exact.length > 0 ? exact : matches)
    .sort((left, right) => right.total - left.total)
    .slice(0, 8);
}

async function similarPeople(text: string, admin: boolean) {
  const query = queryWords(text);
  if (!query.some((word) => word.length >= 4)) return [];
  let saved = recall<{ at: number; people: Person[] } | null>(
    "search.people",
    null,
  );
  if (!saved || Date.now() - saved.at > 60000) {
    saved = remember("search.people", {
      at: Date.now(),
      people: await loadPeople(admin, null, 1000),
    });
  }
  return saved.people
    .map((person) => ({
      person,
      ...score(query, person.name, person.find?.split("@")[0] ?? ""),
    }))
    .filter((item) => item.total > 0)
    .sort((left, right) => right.total - left.total)
    .slice(0, 6)
    .map((item) => item.person);
}

export async function searchPeople(text: string, admin: boolean) {
  const people = await loadPeople(admin, text, 6);
  return people.length > 0 ? people : similarPeople(text, admin);
}

async function loadPeople(
  admin: boolean,
  text: string | null,
  limit: number,
): Promise<Person[]> {
  const value = `"%${(text ?? "").replace(/[%*"\\]/g, "").trim()}%"`;
  const matches = (fields: string[]) =>
    fields.map((field) => `${field}.ilike.${value}`).join(",");
  const db = tedxSchema();
  const [registrations, profiles, invites] = await Promise.all([
    db
      .from("registrations")
      .select("id,name,email,status")
      .neq("status", "started")
      .or(matches(
          text === null
            ? ["email"]
            : ["name", "email", "phone", "ticket_code", "utr"],
        ))
      .order("name")
      .limit(limit),
    admin
      ? db
          .from("profiles")
          .select("user_id,full_name,email,role")
          .or(matches(["full_name", "email", "role"]))
          .order("full_name")
          .limit(limit)
      : null,
    admin
      ? db
          .from("user_invites")
          .select("id,full_name,email,role")
          .or(matches(["full_name", "email", "role"]))
          .order("full_name")
          .limit(limit)
      : null,
  ]);
  const error = registrations.error ?? profiles?.error ?? invites?.error;
  if (error) throw new Error(error.message);
  return [
    ...(registrations.data ?? []).map((row) => ({
      key: row.id,
      name: row.name,
      detail: `${row.email} · ${row.status.replace("_", " ")}`,
      href: "/admin/attendees/",
      find: row.email,
    })),
    ...(profiles?.data ?? []).map((row) => ({
      key: row.user_id,
      name: row.full_name || row.email,
      detail: `${row.email} · ${row.role} account`,
      href: "/admin/users/",
      find: row.email,
    })),
    ...(invites?.data ?? []).map((row) => ({
      key: row.id,
      name: row.full_name || row.email,
      detail: `${row.email} · ${row.role}, not signed in`,
      href: "/admin/users/",
      find: row.email,
    })),
  ];
}
