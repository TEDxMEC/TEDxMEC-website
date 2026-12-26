create or replace function tedx.valid_ticket_values(field_definitions jsonb, submitted_values jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  field jsonb;
  field_value jsonb;
begin
  if jsonb_typeof(field_definitions) <> 'array' or jsonb_typeof(submitted_values) <> 'object' then
    return false;
  end if;
  for field in select item from jsonb_array_elements(field_definitions) as fields(item) loop
    field_value := submitted_values -> (field ->> 'key');
    if coalesce((field ->> 'required')::boolean, false) and (field_value is null or field_value = 'null'::jsonb or btrim(field_value #>> '{}') = '') then
      return false;
    end if;
    if field_value is null or field_value = 'null'::jsonb then
      continue;
    end if;
    if field ->> 'type' = 'select' and not exists (
      select 1 from jsonb_array_elements_text(field -> 'options') option_value
      where option_value = field_value #>> '{}'
    ) then
      return false;
    end if;
    if field ->> 'type' = 'year' and (
      jsonb_typeof(field_value) <> 'number'
      or (field_value #>> '{}')::numeric <> trunc((field_value #>> '{}')::numeric)
      or (field ? 'min' and (field_value #>> '{}')::numeric < (field ->> 'min')::numeric)
      or (field ? 'max' and (field_value #>> '{}')::numeric > (field ->> 'max')::numeric)
    ) then
      return false;
    end if;
    if field ->> 'type' = 'text' and (
      jsonb_typeof(field_value) <> 'string'
      or (field ? 'min' and length(field_value #>> '{}') < (field ->> 'min')::integer)
      or (field ? 'max' and length(field_value #>> '{}') > (field ->> 'max')::integer)
    ) then
      return false;
    end if;
  end loop;
  if exists (
    select 1 from jsonb_object_keys(submitted_values) submitted(key_name)
    where not exists (select 1 from jsonb_array_elements(field_definitions) as fields(item) where item ->> 'key' = submitted.key_name)
  ) then
    return false;
  end if;
  return true;
exception when others then
  return false;
end
$$;

create or replace function tedx.admin_update_registration(registration uuid, expected_version integer, changes jsonb)
returns tedx.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  result tedx.registrations%rowtype;
  ticket tedx.ticket_types%rowtype;
  key_name text;
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if jsonb_typeof(changes) <> 'object' or changes = '{}'::jsonb then
    raise exception 'changes must be a non-empty object';
  end if;
  for key_name in select jsonb_object_keys(changes) loop
    if key_name not in ('phone', 'food_pref', 'fasting', 'utr', 'payment_check', 'custom') then
      raise exception 'field cannot be edited: %', key_name;
    end if;
  end loop;
  if changes ? 'food_pref' and changes ->> 'food_pref' not in ('Not selected', 'veg', 'non-veg') then
    raise exception 'invalid food preference';
  end if;
  if changes ? 'fasting' and jsonb_typeof(changes -> 'fasting') <> 'boolean' then
    raise exception 'fasting must be boolean';
  end if;
  if changes ? 'payment_check' and changes ->> 'payment_check' not in ('unchecked', 'verified', 'mismatch') then
    raise exception 'invalid payment review state';
  end if;
  if changes ? 'custom' and jsonb_typeof(changes -> 'custom') <> 'object' then
    raise exception 'custom values must be an object';
  end if;
  if changes ? 'phone' and changes ->> 'phone' <> '' and changes ->> 'phone' !~ '^[+0-9][0-9 ()-]{6,24}$' then
    raise exception 'valid contact number is required';
  end if;
  select * into result from tedx.registrations r where r.id = registration;
  if not found then
    raise exception 'registration not found';
  end if;
  select * into ticket from tedx.ticket_types t where t.id = result.ticket_type_id;
  update tedx.registrations r
  set phone = case when changes ? 'phone' then nullif(btrim(changes ->> 'phone'), '') else r.phone end,
      food_pref = case when changes ? 'food_pref' then changes ->> 'food_pref' else r.food_pref end,
      fasting = case when changes ? 'fasting' then (changes ->> 'fasting')::boolean else r.fasting end,
      utr = case when changes ? 'utr' then nullif(btrim(changes ->> 'utr'), '') else r.utr end,
      payment_check = case when changes ? 'payment_check' then changes ->> 'payment_check' else r.payment_check end,
      custom = case when changes ? 'custom' then changes -> 'custom' else r.custom end
  where r.id = registration and r.version = expected_version
  returning r.* into result;
  if not found then
    raise exception 'registration version conflict';
  end if;
  return result;
end
$$;

create or replace function tedx.admin_create_registration(
  attendee_name text,
  attendee_email text,
  attendee_phone text,
  ticket_type uuid,
  sale_phase uuid,
  attendee_details jsonb,
  attendee_custom jsonb,
  attendee_food_pref text,
  attendee_fasting boolean,
  payment_utr text
)
returns tedx.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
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
  if attendee_food_pref not in ('Not selected', 'veg', 'non-veg') then
    raise exception 'invalid food preference';
  end if;
  if jsonb_typeof(attendee_custom) <> 'object' then
    raise exception 'custom values must be an object';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  select * into config from tedx.settings s where s.singleton for update;
  select * into ticket from tedx.ticket_types t where t.id = ticket_type and t.active;
  if not found then
    raise exception 'ticket type unavailable';
  end if;
  if ticket.needs_id_card then
    raise exception 'walk-in ticket requires an ID card flow that is not available';
  end if;
  if not tedx.valid_ticket_values(ticket.fields, attendee_details) then
    raise exception 'ticket details do not match the selected ticket type';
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
    phase_id, amount, upi_id, utr, status, payment_check, ticket_code
  ) values (
    'admin', btrim(attendee_name), lower(btrim(attendee_email)), nullif(btrim(attendee_phone), ''),
    attendee_food_pref, coalesce(attendee_fasting, false), ticket_type, attendee_details, attendee_custom,
    sale_phase, amount_value, config.upi_id, nullif(btrim(payment_utr), ''), 'registered', 'unchecked',
    upper(replace(gen_random_uuid()::text, '-', ''))
  ) returning * into result;
  return result;
end
$$;

create or replace function tedx.set_profile_role(target_user uuid, new_role text)
returns tedx.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  result tedx.profiles%rowtype;
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if new_role not in ('participant', 'volunteer', 'admin') then
    raise exception 'invalid account role';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:admin-role-change', 0));
  if new_role <> 'admin' and (select p.role from tedx.profiles p where p.user_id = target_user) = 'admin'
    and (select count(*) from tedx.profiles p where p.role = 'admin') = 1 then
    raise exception 'the last admin cannot be demoted';
  end if;
  update tedx.profiles p set role = new_role where p.user_id = target_user returning p.* into result;
  if not found then
    raise exception 'user profile not found';
  end if;
  return result;
end
$$;

revoke all on function tedx.valid_ticket_values(jsonb, jsonb) from public;
revoke all on function tedx.admin_update_registration(uuid, integer, jsonb) from public;
revoke all on function tedx.admin_create_registration(text, text, text, uuid, uuid, jsonb, jsonb, text, boolean, text) from public;
revoke all on function tedx.set_profile_role(uuid, text) from public;
grant execute on function tedx.admin_update_registration(uuid, integer, jsonb) to authenticated;
grant execute on function tedx.admin_create_registration(text, text, text, uuid, uuid, jsonb, jsonb, text, boolean, text) to authenticated;
grant execute on function tedx.set_profile_role(uuid, text) to authenticated;
