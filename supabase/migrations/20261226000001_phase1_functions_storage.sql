create or replace function tedx.seats_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(s.capacity - count(r.id)::integer, 0)
  from tedx.settings s
  left join tedx.registrations r
    on r.status = 'registered'
    or (r.status = 'started' and r.hold_expires_at > now())
  where s.singleton
  group by s.capacity
$$;

create or replace function tedx.hold_seat(ticket_type uuid)
returns table (registration_id uuid, phase uuid, expires_at timestamptz, attempts_remaining integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  profile tedx.profiles%rowtype;
  existing tedx.registrations%rowtype;
  config tedx.settings%rowtype;
  open_phase tedx.sale_phases%rowtype;
  attempt_count integer;
  used_total integer;
  used_phase integer;
  has_existing boolean;
  today_local date := (now() at time zone 'Asia/Kolkata')::date;
  new_expiry timestamptz;
begin
  if actor is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  select * into profile from tedx.profiles p where p.user_id = actor;
  if not found then
    raise exception 'profile not found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  select * into config from tedx.settings s where s.singleton for update;
  if not exists (select 1 from tedx.ticket_types t where t.id = ticket_type and t.active) then
    raise exception 'ticket type unavailable';
  end if;
  select * into open_phase
  from tedx.sale_phases p
  where not p.force_closed and p.opens_at <= now() and p.closes_at > now()
  order by p.opens_at desc
  limit 1;
  if not found then
    raise exception 'sales are closed';
  end if;
  if exists (
    select 1 from tedx.registrations r
    where r.status = 'blacklisted'
      and (r.user_id = actor or lower(r.email) = lower(profile.email))
  ) then
    raise exception 'registration is blacklisted' using errcode = '42501';
  end if;
  select * into existing from tedx.registrations r where r.user_id = actor for update;
  has_existing := found;
  attempt_count := case when existing.attempt_date = today_local then existing.hold_attempts else 0 end;
  if attempt_count >= 3 then
    raise exception 'daily reservation attempt limit reached';
  end if;
  if has_existing and existing.status = 'registered' then
    raise exception 'account already has a registration';
  end if;
  if has_existing and existing.status = 'refund_due' then
    raise exception 'registration requires admin review';
  end if;
  if has_existing and existing.status = 'started' and existing.hold_expires_at > now() then
    raise exception 'account already has an active hold';
  end if;
  select count(*)::integer into used_total from tedx.registrations r
  where r.status = 'registered' or (r.status = 'started' and r.hold_expires_at > now());
  if used_total >= config.capacity then
    raise exception 'event capacity reached';
  end if;
  select count(*)::integer into used_phase from tedx.registrations r
  where r.phase_id = open_phase.id
    and (r.status = 'registered' or (r.status = 'started' and r.hold_expires_at > now()));
  if used_phase >= open_phase.max_limit then
    raise exception 'sale phase capacity reached';
  end if;
  new_expiry := now() + make_interval(mins => config.hold_minutes);
  if has_existing then
    update tedx.registrations r
    set source = 'web', name = profile.full_name, email = profile.email,
        ticket_type_id = ticket_type, phase_id = open_phase.id,
        status = 'started', status_reason = null, payment_check = 'unchecked',
        hold_expires_at = new_expiry, hold_attempts = attempt_count + 1,
        attempt_date = today_local, ticket_code = null, checked_in_at = null,
        checked_in_by = null, receipt_path = null, receipt_sha256 = null,
        id_card_path = null, amount = null, upi_id = null, utr = null
    where r.id = existing.id
    returning r.id into registration_id;
  else
    insert into tedx.registrations (
      user_id, source, name, email, ticket_type_id, phase_id,
      status, hold_expires_at, hold_attempts, attempt_date
    ) values (
      actor, 'web', profile.full_name, profile.email, ticket_type, open_phase.id,
      'started', new_expiry, attempt_count + 1, today_local
    ) returning id into registration_id;
  end if;
  phase := open_phase.id;
  expires_at := new_expiry;
  attempts_remaining := 2 - attempt_count;
  return next;
end
$$;

create or replace function tedx.submit_registration(
  registration uuid,
  attendee_name text,
  attendee_phone text,
  attendee_food_pref text,
  attendee_fasting boolean,
  attendee_details jsonb,
  attendee_custom jsonb,
  payment_utr text,
  payment_receipt_path text,
  payment_receipt_sha256 text,
  attendee_id_card_path text default null
)
returns table (registration_id uuid, registration_status text, ticket_code text, charged_amount numeric, payee_upi_id text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  row_data tedx.registrations%rowtype;
  ticket tedx.ticket_types%rowtype;
  config tedx.settings%rowtype;
  selected_phase tedx.sale_phases%rowtype;
  field jsonb;
  field_value jsonb;
  amount_text text;
  amount_value numeric(10, 2);
  total_used integer;
  phase_used integer;
  next_status text := 'registered';
  email_value text;
begin
  if actor is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  select * into config from tedx.settings s where s.singleton for update;
  select * into row_data from tedx.registrations r where r.id = registration and r.user_id = actor for update;
  if not found or row_data.status <> 'started' then
    raise exception 'active reservation not found' using errcode = '42501';
  end if;
  select * into ticket from tedx.ticket_types t where t.id = row_data.ticket_type_id and t.active;
  if not found then
    raise exception 'ticket type unavailable';
  end if;
  select * into selected_phase from tedx.sale_phases p where p.id = row_data.phase_id;
  if not found then
    raise exception 'sale phase unavailable';
  end if;
  if attendee_name is null or length(btrim(attendee_name)) not between 1 and 160 then
    raise exception 'name is required';
  end if;
  if attendee_phone is null or attendee_phone !~ '^[+0-9][0-9 ()-]{6,24}$' then
    raise exception 'valid contact number is required';
  end if;
  if attendee_food_pref not in ('Not selected', 'veg', 'non-veg') then
    raise exception 'invalid food preference';
  end if;
  if jsonb_typeof(attendee_details) <> 'object' or jsonb_typeof(attendee_custom) <> 'object' then
    raise exception 'registration details must be objects';
  end if;
  for field in select item from jsonb_array_elements(ticket.fields) as items(item) loop
    field_value := attendee_details -> (field ->> 'key');
    if coalesce((field ->> 'required')::boolean, false) and (field_value is null or field_value = 'null'::jsonb or btrim(field_value #>> '{}') = '') then
      raise exception 'required ticket field missing: %', field ->> 'key';
    end if;
    if field_value is null or field_value = 'null'::jsonb then
      continue;
    end if;
    if field ->> 'type' = 'select' and not exists (
      select 1 from jsonb_array_elements_text(field -> 'options') option_value
      where option_value = field_value #>> '{}'
    ) then
      raise exception 'ticket field value is not allowed: %', field ->> 'key';
    end if;
    if field ->> 'type' = 'year' then
      if jsonb_typeof(field_value) <> 'number' or (field_value #>> '{}')::numeric <> trunc((field_value #>> '{}')::numeric) then
        raise exception 'ticket field must be a year: %', field ->> 'key';
      end if;
      if field ? 'min' and (field_value #>> '{}')::numeric < (field ->> 'min')::numeric then
        raise exception 'ticket field is below its minimum: %', field ->> 'key';
      end if;
      if field ? 'max' and (field_value #>> '{}')::numeric > (field ->> 'max')::numeric then
        raise exception 'ticket field is above its maximum: %', field ->> 'key';
      end if;
    elsif field ->> 'type' = 'text' then
      if jsonb_typeof(field_value) <> 'string' then
        raise exception 'ticket field must be text: %', field ->> 'key';
      end if;
      if field ? 'min' and length(field_value #>> '{}') < (field ->> 'min')::integer then
        raise exception 'ticket field is too short: %', field ->> 'key';
      end if;
      if field ? 'max' and length(field_value #>> '{}') > (field ->> 'max')::integer then
        raise exception 'ticket field is too long: %', field ->> 'key';
      end if;
    end if;
  end loop;
  if exists (
    select 1 from jsonb_object_keys(attendee_details) submitted(key_name)
    where not exists (select 1 from jsonb_array_elements(ticket.fields) as items(item) where item ->> 'key' = submitted.key_name)
  ) then
    raise exception 'unknown ticket field submitted';
  end if;
  if payment_receipt_path is null or split_part(payment_receipt_path, '/', 1) <> actor::text then
    raise exception 'payment screenshot is required in the account folder';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'tedx-receipts' and o.name = payment_receipt_path and o.owner_id = actor::text
  ) then
    raise exception 'payment screenshot was not uploaded';
  end if;
  if ticket.needs_id_card and (attendee_id_card_path is null or split_part(attendee_id_card_path, '/', 1) <> actor::text) then
    raise exception 'ID card is required in the account folder';
  end if;
  if ticket.needs_id_card and not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'tedx-id-cards' and o.name = attendee_id_card_path and o.owner_id = actor::text
  ) then
    raise exception 'ID card was not uploaded';
  end if;
  if payment_receipt_sha256 is not null and payment_receipt_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid receipt checksum';
  end if;
  amount_text := ticket.prices ->> row_data.phase_id::text;
  if amount_text is null then
    raise exception 'ticket is not priced for this sale phase';
  end if;
  amount_value := amount_text::numeric(10, 2);
  select p.email into email_value from tedx.profiles p where p.user_id = actor;
  if row_data.hold_expires_at <= now() then
    select count(*)::integer into total_used from tedx.registrations r
    where r.id <> row_data.id and (r.status = 'registered' or (r.status = 'started' and r.hold_expires_at > now()));
    select count(*)::integer into phase_used from tedx.registrations r
    where r.id <> row_data.id and r.phase_id = row_data.phase_id
      and (r.status = 'registered' or (r.status = 'started' and r.hold_expires_at > now()));
    if total_used >= config.capacity or phase_used >= selected_phase.max_limit then
      next_status := 'refund_due';
    end if;
  end if;
  update tedx.registrations r
  set name = btrim(attendee_name), email = email_value, phone = btrim(attendee_phone),
      food_pref = attendee_food_pref, fasting = coalesce(attendee_fasting, false),
      details = attendee_details, custom = attendee_custom, amount = amount_value,
      upi_id = config.upi_id, utr = nullif(btrim(payment_utr), ''),
      receipt_path = payment_receipt_path, receipt_sha256 = payment_receipt_sha256,
      id_card_path = attendee_id_card_path, status = next_status,
      status_reason = case when next_status = 'refund_due' then 'hold expired and capacity was filled' else null end,
      ticket_code = case when next_status = 'registered' then upper(replace(gen_random_uuid()::text, '-', '')) else null end,
      hold_expires_at = null
  where r.id = row_data.id;
  registration_id := row_data.id;
  registration_status := next_status;
  select r.ticket_code into ticket_code from tedx.registrations r where r.id = row_data.id;
  charged_amount := amount_value;
  payee_upi_id := config.upi_id;
  return next;
end
$$;

create or replace function tedx.set_status(registration uuid, new_status text, reason text, expected_version integer)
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
  if new_status not in ('registered', 'removed', 'blacklisted', 'refund_due') then
    raise exception 'invalid registration status';
  end if;
  update tedx.registrations r
  set status = new_status, status_reason = nullif(btrim(reason), ''),
      ticket_code = case when new_status = 'registered' then coalesce(r.ticket_code, upper(replace(gen_random_uuid()::text, '-', ''))) else null end,
      checked_in_at = case when new_status <> 'registered' then null else r.checked_in_at end,
      checked_in_by = case when new_status <> 'registered' then null else r.checked_in_by end
  where r.id = registration and r.version = expected_version
  returning r.* into result;
  if not found then
    if exists (select 1 from tedx.registrations r where r.id = registration) then
      raise exception 'registration version conflict';
    end if;
    raise exception 'registration not found';
  end if;
  return result;
end
$$;

create or replace function tedx.check_in(code text)
returns table (registration_id uuid, checked_in_at timestamptz, attendee_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not tedx.is_staff() then
    raise exception 'staff access required' using errcode = '42501';
  end if;
  return query
  update tedx.registrations r
  set checked_in_at = now(), checked_in_by = auth.uid()
  where r.ticket_code = code and r.status = 'registered' and r.checked_in_at is null
  returning r.id, r.checked_in_at, r.name;
  if not found then
    raise exception 'ticket invalid or already checked in';
  end if;
end
$$;

create or replace function tedx.limit_uploads()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  max_files integer;
  existing_files integer;
begin
  if new.bucket_id = 'tedx-assets' then
    return new;
  end if;
  if actor is null or split_part(new.name, '/', 1) <> actor::text then
    raise exception 'uploads must use the account folder' using errcode = '42501';
  end if;
  if new.bucket_id = 'tedx-receipts' then
    max_files := 5;
  elsif new.bucket_id = 'tedx-id-cards' then
    max_files := 1;
  else
    return new;
  end if;
  select count(*)::integer into existing_files from storage.objects o
  where o.bucket_id = new.bucket_id and o.owner_id = actor::text;
  if existing_files >= max_files then
    raise exception 'upload limit reached';
  end if;
  return new;
end
$$;

create trigger tedx_limit_uploads before insert on storage.objects
for each row execute function tedx.limit_uploads();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('tedx-receipts', 'tedx-receipts', false, 512000, array['image/jpeg', 'image/png', 'image/webp']),
  ('tedx-id-cards', 'tedx-id-cards', false, 512000, array['image/jpeg', 'image/png', 'image/webp']),
  ('tedx-assets', 'tedx-assets', true, 512000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy tedx_receipts_insert_own on storage.objects for insert to authenticated
with check (bucket_id = 'tedx-receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy tedx_receipts_read_own_or_staff on storage.objects for select to authenticated
using (bucket_id = 'tedx-receipts' and ((storage.foldername(name))[1] = (select auth.uid())::text or tedx.is_staff()));
create policy tedx_receipts_delete_admin on storage.objects for delete to authenticated
using (bucket_id = 'tedx-receipts' and tedx.is_admin());

create policy tedx_id_cards_insert_own on storage.objects for insert to authenticated
with check (bucket_id = 'tedx-id-cards' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy tedx_id_cards_read_own_or_staff on storage.objects for select to authenticated
using (bucket_id = 'tedx-id-cards' and ((storage.foldername(name))[1] = (select auth.uid())::text or tedx.is_staff()));
create policy tedx_id_cards_delete_admin on storage.objects for delete to authenticated
using (bucket_id = 'tedx-id-cards' and tedx.is_admin());

create policy tedx_assets_public_read on storage.objects for select to anon, authenticated
using (bucket_id = 'tedx-assets');
create policy tedx_assets_admin_insert on storage.objects for insert to authenticated
with check (bucket_id = 'tedx-assets' and tedx.is_admin());
create policy tedx_assets_admin_update on storage.objects for update to authenticated
using (bucket_id = 'tedx-assets' and tedx.is_admin()) with check (bucket_id = 'tedx-assets' and tedx.is_admin());
create policy tedx_assets_admin_delete on storage.objects for delete to authenticated
using (bucket_id = 'tedx-assets' and tedx.is_admin());

revoke all on function tedx.seats_left() from public;
revoke all on function tedx.hold_seat(uuid) from public;
revoke all on function tedx.submit_registration(uuid, text, text, text, boolean, jsonb, jsonb, text, text, text, text) from public;
revoke all on function tedx.set_status(uuid, text, text, integer) from public;
revoke all on function tedx.check_in(text) from public;
grant execute on function tedx.seats_left() to anon, authenticated;
grant execute on function tedx.hold_seat(uuid) to authenticated;
grant execute on function tedx.submit_registration(uuid, text, text, text, boolean, jsonb, jsonb, text, text, text, text) to authenticated;
grant execute on function tedx.set_status(uuid, text, text, integer) to authenticated;
grant execute on function tedx.check_in(text) to authenticated;
