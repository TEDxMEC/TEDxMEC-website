create function tedx.delete_custom_column(column_table text, column_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if column_table is null or column_table not in ('registrations', 'profiles') then
    raise exception 'unknown table';
  end if;

  update tedx.settings s
  set custom_columns = coalesce(
    (
      select jsonb_agg(item.value order by item.position)
      from jsonb_array_elements(s.custom_columns)
        with ordinality as item(value, position)
      where item.value ->> 'key' is distinct from column_key
        or coalesce(item.value ->> 'table', 'registrations') <> column_table
    ),
    '[]'::jsonb
  )
  where s.singleton;

  if column_table = 'registrations' then
    update tedx.registrations r
    set custom = r.custom - column_key
    where r.custom ? column_key;
  else
    update tedx.profiles p
    set custom = p.custom - column_key
    where p.custom ? column_key;
    update tedx.user_invites i
    set custom = i.custom - column_key
    where i.custom ? column_key;
  end if;
end
$$;
revoke all on function tedx.delete_custom_column(text, text) from public, anon;
grant execute on function tedx.delete_custom_column(text, text) to authenticated;
