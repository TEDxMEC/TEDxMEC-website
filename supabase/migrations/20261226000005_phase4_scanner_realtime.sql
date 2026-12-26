create or replace function tedx.undo_check_in(registration uuid, expected_version integer)
returns tedx.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  result tedx.registrations%rowtype;
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  update tedx.registrations r
  set checked_in_at = null, checked_in_by = null
  where r.id = registration and r.version = expected_version and r.checked_in_at is not null
  returning r.* into result;
  if not found then
    raise exception 'registration is not checked in or its version changed';
  end if;
  return result;
end
$$;

revoke all on function tedx.undo_check_in(uuid, integer) from public;
grant execute on function tedx.undo_check_in(uuid, integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'tedx' and tablename = 'registrations') then
      alter publication supabase_realtime add table tedx.registrations;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'tedx' and tablename = 'sale_phases') then
      alter publication supabase_realtime add table tedx.sale_phases;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'tedx' and tablename = 'ticket_types') then
      alter publication supabase_realtime add table tedx.ticket_types;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'tedx' and tablename = 'settings') then
      alter publication supabase_realtime add table tedx.settings;
    end if;
  end if;
end
$$;
