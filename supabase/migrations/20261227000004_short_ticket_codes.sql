create function tedx.new_ticket_code()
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
    exit when not exists (select 1 from tedx.registrations r where r.ticket_code = code)
      and not exists (select 1 from tedx.profiles p where p.ticket_code = code);
  end loop;
  return code;
end
$$;

revoke all on function tedx.new_ticket_code() from public, anon, authenticated;

do $$
declare
  long_code constant text := 'upper(replace(gen_random_uuid()::text, ''-'', ''''))';
  target oid;
begin
  for target in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'tedx' and position(long_code in p.prosrc) > 0
  loop
    execute replace(pg_get_functiondef(target), long_code, 'tedx.new_ticket_code()');
  end loop;
end
$$;

alter function tedx.give_profile_ticket() security definer;
revoke all on function tedx.give_profile_ticket() from public, anon, authenticated;

update tedx.registrations set ticket_code = tedx.new_ticket_code() where ticket_code is not null;
update tedx.profiles set ticket_code = null where ticket_code is not null;
