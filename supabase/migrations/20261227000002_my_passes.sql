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

revoke all on function tedx.my_passes() from public;
grant execute on function tedx.my_passes() to authenticated;
