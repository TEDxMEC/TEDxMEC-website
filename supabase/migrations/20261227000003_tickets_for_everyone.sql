alter table tedx.profiles
  add column ticket_code text unique,
  add column checked_in_at timestamptz,
  add column checked_in_by uuid;

create function tedx.give_profile_ticket()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role in ('volunteer', 'admin') and new.ticket_code is null then
    new.ticket_code := upper(replace(gen_random_uuid()::text, '-', ''));
  end if;
  return new;
end
$$;

create trigger profiles_ticket
before insert or update on tedx.profiles
for each row execute function tedx.give_profile_ticket();

update tedx.profiles set role = role where role in ('volunteer', 'admin');

create function tedx.profile_registration(person uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id
  from tedx.registrations r
  join tedx.profiles p on p.user_id = person
  where r.status = 'registered'
    and (r.user_id = p.user_id or (r.user_id is null and lower(r.email) = lower(p.email)))
  order by r.user_id nulls last
  limit 1
$$;

revoke all on function tedx.profile_registration(uuid) from public;

drop function tedx.check_in(text);

create function tedx.check_in(code text)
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
  person tedx.profiles%rowtype;
  ticket tedx.registrations%rowtype;
begin
  if not tedx.is_staff() then
    raise exception 'staff access required' using errcode = '42501';
  end if;
  select * into person from tedx.profiles p
  where p.ticket_code = code and p.role in ('volunteer', 'admin')
  for update;
  if found then
    select * into ticket from tedx.registrations r
    where r.id = tedx.profile_registration(person.user_id)
    for update;
  else
    select * into ticket from tedx.registrations r
    where r.ticket_code = code and r.status = 'registered'
    for update;
    if not found then
      raise exception 'ticket not valid';
    end if;
    select * into person from tedx.profiles p
    where p.role in ('volunteer', 'admin')
      and (p.user_id = ticket.user_id or (ticket.user_id is null and lower(p.email) = lower(ticket.email)));
  end if;
  attendee_name := coalesce(ticket.name, nullif(person.full_name, ''), person.email);
  attendee_role := coalesce(person.role, 'participant');
  checked_in_at := coalesce(ticket.checked_in_at, person.checked_in_at);
  already := checked_in_at is not null;
  if not already then
    checked_in_at := now();
    if ticket.id is not null then
      update tedx.registrations r set checked_in_at = now(), checked_in_by = auth.uid()
      where r.id = ticket.id;
    else
      update tedx.profiles p set checked_in_at = now(), checked_in_by = auth.uid()
      where p.user_id = person.user_id;
    end if;
  end if;
  return next;
end
$$;

revoke all on function tedx.check_in(text) from public;
grant execute on function tedx.check_in(text) to authenticated;

create function tedx.undo_check_in_by_code(code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
  total integer := 0;
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  update tedx.profiles p set checked_in_at = null, checked_in_by = null
  where p.checked_in_at is not null
    and (
      p.ticket_code = code
      or exists (
        select 1 from tedx.registrations r
        where r.ticket_code = code and r.id = tedx.profile_registration(p.user_id)
      )
    );
  get diagnostics changed = row_count;
  total := total + changed;
  update tedx.registrations r set checked_in_at = null, checked_in_by = null
  where r.checked_in_at is not null
    and (
      r.ticket_code = code
      or r.id = (
        select tedx.profile_registration(p.user_id) from tedx.profiles p
        where p.ticket_code = code
      )
    );
  get diagnostics changed = row_count;
  total := total + changed;
  if total = 0 then
    raise exception 'this person is not checked in';
  end if;
end
$$;

revoke all on function tedx.undo_check_in_by_code(text) from public;
grant execute on function tedx.undo_check_in_by_code(text) to authenticated;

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
  union all
  select p.user_id, coalesce(nullif(p.full_name, ''), p.email), p.email, p.role,
    p.ticket_code, initcap(p.role), s.event_name, s.starts_at, s.venue,
    coalesce(p.checked_in_at is not null and s.certificates_release_at <= now(), false)
  from tedx.profiles p
  join tedx.settings s on s.singleton
  where p.user_id = (select auth.uid())
    and p.role in ('volunteer', 'admin')
    and tedx.profile_registration(p.user_id) is null
$$;

alter publication supabase_realtime add table tedx.profiles;
