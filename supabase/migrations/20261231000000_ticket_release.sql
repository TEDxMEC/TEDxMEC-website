alter table tedx.settings add column tickets_release_at timestamptz;
grant update (tickets_release_at) on tedx.settings to authenticated;

drop policy registrations_read_self_or_staff on tedx.registrations;
create policy registrations_read_self_or_staff on tedx.registrations
  for select to authenticated
  using (
    tedx.is_staff()
    or (user_id = (select auth.uid()) and ticket_code is null)
  );

drop function tedx.my_passes();
create function tedx.my_passes()
returns table (
  id uuid,
  name text,
  email text,
  status text,
  ticket_code text,
  tickets_release_at timestamptz,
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
    case
      when r.status = 'registered' and s.tickets_release_at <= now()
      then r.ticket_code
    end,
    s.tickets_release_at, t.label, s.event_name, s.starts_at, s.venue,
    coalesce(
      r.status = 'registered' and r.checked_in_at is not null
        and s.certificates_release_at <= now(),
      false
    )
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
  order by r.created_at, r.id
$$;
revoke all on function tedx.my_passes() from public, anon;
grant execute on function tedx.my_passes() to authenticated;
