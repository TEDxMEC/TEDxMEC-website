drop trigger profiles_ticket on tedx.profiles;
drop function tedx.give_profile_ticket();

create or replace function tedx.new_ticket_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  letters constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  random_bytes bytea;
  code text;
begin
  loop
    random_bytes := uuid_send(gen_random_uuid());
    select string_agg(substr(letters, get_byte(random_bytes, place) % 32 + 1, 1), '')
    into code
    from unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) as place;
    exit when not exists (select 1 from tedx.registrations r where r.ticket_code = code);
  end loop;
  return code;
end
$$;

create or replace function tedx.check_in(code text)
returns table (
  attendee_name text,
  attendee_role text,
  checked_in_at timestamptz,
  already boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  ticket tedx.registrations%rowtype;
begin
  if not tedx.is_staff() then
    raise exception 'staff access required' using errcode = '42501';
  end if;
  select * into ticket from tedx.registrations r
  where r.ticket_code = code and r.status = 'registered'
  for update;
  if not found then
    raise exception 'ticket not valid';
  end if;
  select p.role into attendee_role from tedx.profiles p
  where p.user_id = ticket.user_id
    or (ticket.user_id is null and lower(p.email) = lower(ticket.email))
  limit 1;
  attendee_role := coalesce(attendee_role, 'participant');
  attendee_name := ticket.name;
  checked_in_at := coalesce(ticket.checked_in_at, now());
  already := ticket.checked_in_at is not null;
  if not already then
    update tedx.registrations r set checked_in_at = now(), checked_in_by = auth.uid()
    where r.id = ticket.id;
  end if;
  return next;
end
$$;

create or replace function tedx.undo_check_in_by_code(code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  update tedx.registrations r set checked_in_at = null, checked_in_by = null
  where r.ticket_code = code and r.checked_in_at is not null;
  if not found then
    raise exception 'this person is not checked in';
  end if;
end
$$;

create or replace function tedx.my_passes()
returns table (
  id uuid,
  name text,
  email text,
  status text,
  ticket_code text,
  ticket_label text,
  event_name text,
  starts_at timestamptz,
  venue text,
  certificate_ready boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name, r.email, r.status,
    case when r.status = 'registered' then r.ticket_code end,
    t.label, s.event_name, s.starts_at, s.venue,
    coalesce(r.status = 'registered' and r.checked_in_at is not null and s.certificates_release_at <= now(), false)
  from tedx.registrations r
  join tedx.ticket_types t on t.id = r.ticket_type_id
  join tedx.settings s on s.singleton
  where r.user_id = (select auth.uid())
    or (
      r.user_id is null
      and lower(r.email) = (
        select lower(u.email) from auth.users u
        where u.id = (select auth.uid()) and u.email_confirmed_at is not null
      )
    )
  order by r.created_at desc
$$;

drop function tedx.profile_registration(uuid);

alter table tedx.profiles
  drop column ticket_code,
  drop column checked_in_at,
  drop column checked_in_by;

create table tedx.notes (
  id text generated always as (table_name || ':' || row_id) stored,
  table_name text not null check (table_name in ('registrations', 'users', 'audit_log')),
  row_id text not null check (length(row_id) between 1 and 320),
  note text not null default '' check (length(note) <= 2000),
  primary key (table_name, row_id)
);

alter table tedx.notes enable row level security;

create policy notes_read on tedx.notes for select to authenticated
using (tedx.is_admin() or (table_name = 'registrations' and tedx.is_staff()));
create policy notes_admin_insert on tedx.notes for insert to authenticated
with check (tedx.is_admin());
create policy notes_admin_update on tedx.notes for update to authenticated
using (tedx.is_admin()) with check (tedx.is_admin());

revoke all on tedx.notes from public, anon, authenticated;
grant select on tedx.notes to authenticated;
grant insert (table_name, row_id, note), update (table_name, row_id, note) on tedx.notes to authenticated;

create trigger notes_audit
after insert or update or delete on tedx.notes
for each row execute function tedx.audit_row();

alter publication supabase_realtime add table tedx.notes;
