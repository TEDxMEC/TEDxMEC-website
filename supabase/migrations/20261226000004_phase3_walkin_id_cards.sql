create or replace function tedx.admin_create_registration_with_id_card(
  attendee_name text,
  attendee_email text,
  attendee_phone text,
  ticket_type uuid,
  sale_phase uuid,
  attendee_details jsonb,
  attendee_custom jsonb,
  attendee_food_pref text,
  attendee_fasting boolean,
  payment_utr text,
  attendee_id_card_path text
)
returns tedx.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  config tedx.settings%rowtype;
  ticket tedx.ticket_types%rowtype;
  selected_phase tedx.sale_phases%rowtype;
  result tedx.registrations%rowtype;
  amount_value numeric(10, 2);
  used_total integer;
  used_phase integer;
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if attendee_name is null or length(btrim(attendee_name)) not between 1 and 160 then
    raise exception 'name is required';
  end if;
  if attendee_email is null or length(btrim(attendee_email)) not between 3 and 320 then
    raise exception 'email is required';
  end if;
  if attendee_phone is not null and attendee_phone !~ '^[+0-9][0-9 ()-]{6,24}$' then
    raise exception 'valid contact number is required';
  end if;
  if attendee_food_pref not in ('Not selected', 'veg', 'non-veg') or jsonb_typeof(attendee_custom) <> 'object' then
    raise exception 'invalid registration values';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  select * into config from tedx.settings s where s.singleton for update;
  select * into ticket from tedx.ticket_types t where t.id = ticket_type and t.active;
  if not found then
    raise exception 'ticket type unavailable';
  end if;
  if not tedx.valid_ticket_values(ticket.fields, attendee_details) then
    raise exception 'ticket details do not match the selected ticket type';
  end if;
  if ticket.needs_id_card and (
    attendee_id_card_path is null
    or split_part(attendee_id_card_path, '/', 1) <> actor::text
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'tedx-id-cards' and o.name = attendee_id_card_path and o.owner_id = actor::text
    )
  ) then
    raise exception 'ID card is required in the admin account folder';
  end if;
  select * into selected_phase from tedx.sale_phases p
  where p.id = sale_phase and not p.force_closed and p.opens_at <= now() and p.closes_at > now();
  if not found then
    raise exception 'sale phase is not open';
  end if;
  if ticket.prices ->> sale_phase::text is null then
    raise exception 'ticket is not priced for this sale phase';
  end if;
  amount_value := (ticket.prices ->> sale_phase::text)::numeric(10, 2);
  select count(*)::integer into used_total from tedx.registrations r
  where r.status = 'registered' or (r.status = 'started' and r.hold_expires_at > now());
  select count(*)::integer into used_phase from tedx.registrations r
  where r.phase_id = sale_phase and (r.status = 'registered' or (r.status = 'started' and r.hold_expires_at > now()));
  if used_total >= config.capacity or used_phase >= selected_phase.max_limit then
    raise exception 'event or sale phase capacity reached';
  end if;
  insert into tedx.registrations (
    source, name, email, phone, food_pref, fasting, ticket_type_id, details, custom,
    phase_id, amount, upi_id, utr, id_card_path, status, payment_check, ticket_code
  ) values (
    'admin', btrim(attendee_name), lower(btrim(attendee_email)), nullif(btrim(attendee_phone), ''),
    attendee_food_pref, coalesce(attendee_fasting, false), ticket_type, attendee_details, attendee_custom,
    sale_phase, amount_value, config.upi_id, nullif(btrim(payment_utr), ''), attendee_id_card_path,
    'registered', 'unchecked', upper(replace(gen_random_uuid()::text, '-', ''))
  ) returning * into result;
  return result;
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
    max_files := case when tedx.is_admin() then 200 else 1 end;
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

revoke all on function tedx.admin_create_registration_with_id_card(text, text, text, uuid, uuid, jsonb, jsonb, text, boolean, text, text) from public;
grant execute on function tedx.admin_create_registration_with_id_card(text, text, text, uuid, uuid, jsonb, jsonb, text, boolean, text, text) to authenticated;
