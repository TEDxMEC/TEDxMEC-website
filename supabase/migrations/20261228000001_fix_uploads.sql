create or replace function tedx.limit_uploads()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_account text := coalesce(auth.uid()::text, new.owner_id);
  max_files integer;
  existing_files integer;
begin
  if new.bucket_id not in ('tedx-receipts', 'tedx-id-cards') then
    return new;
  end if;
  if owner_account is null or split_part(new.name, '/', 1) <> owner_account then
    raise exception 'uploads must use the account folder' using errcode = '42501';
  end if;
  max_files := 5;
  if new.bucket_id = 'tedx-id-cards' and exists (
    select 1 from tedx.profiles p
    where p.user_id::text = owner_account and p.role = 'admin'
  ) then
    max_files := 200;
  end if;
  select count(*)::integer into existing_files from storage.objects o
  where o.bucket_id = new.bucket_id and o.owner_id = owner_account;
  if existing_files >= max_files then
    raise exception 'upload limit reached';
  end if;
  return new;
end
$$;
