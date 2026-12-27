alter table tedx.profiles
  add column custom jsonb not null default '{}'::jsonb
  check (jsonb_typeof(custom) = 'object');

create or replace function tedx.admin_update_profile(target_user uuid, changes jsonb)
returns tedx.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  result tedx.profiles%rowtype;
  key_name text;
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if changes is null or jsonb_typeof(changes) <> 'object' or changes = '{}'::jsonb then
    raise exception 'changes must be a non-empty object';
  end if;
  for key_name in select jsonb_object_keys(changes) loop
    if key_name not in ('full_name', 'custom') then
      raise exception 'field cannot be edited: %', key_name;
    end if;
  end loop;
  if changes ? 'full_name' and length(btrim(coalesce(changes ->> 'full_name', ''))) not between 1 and 160 then
    raise exception 'name is required';
  end if;
  if changes ? 'custom' and jsonb_typeof(changes -> 'custom') <> 'object' then
    raise exception 'custom values must be an object';
  end if;
  update tedx.profiles p
  set full_name = case when changes ? 'full_name' then btrim(changes ->> 'full_name') else p.full_name end,
      custom = case when changes ? 'custom' then p.custom || (changes -> 'custom') else p.custom end
  where p.user_id = target_user
  returning p.* into result;
  if not found then
    raise exception 'user profile not found';
  end if;
  return result;
end
$$;

revoke all on function tedx.admin_update_profile(uuid, jsonb) from public;
grant execute on function tedx.admin_update_profile(uuid, jsonb) to authenticated;
