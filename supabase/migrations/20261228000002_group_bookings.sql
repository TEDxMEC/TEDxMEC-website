create extension if not exists btree_gist with schema extensions;

alter table tedx.settings
  add column max_tickets integer not null default 5
  check (max_tickets between 1 and 20);
grant update (max_tickets) on tedx.settings to authenticated;

alter table tedx.registrations
  add column booking_id uuid not null default gen_random_uuid(),
  drop constraint registrations_user_id_key,
  drop constraint registrations_email_unique,
  drop constraint registrations_utr_unique,
  add constraint registrations_utr_one_booking
    exclude using gist (utr with =, booking_id with <>);

create index registrations_user_idx on tedx.registrations (user_id);
create index registrations_booking_idx on tedx.registrations (booking_id);

drop function tedx.public_sale_config();
create function tedx.public_sale_config()
returns table (
  event_name text,
  capacity integer,
  hold_minutes integer,
  max_tickets integer,
  upi_id text,
  payee_name text,
  payment_qr_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.event_name, s.capacity, s.hold_minutes, s.max_tickets,
    s.upi_id, s.payee_name, s.payment_qr_path
  from tedx.settings s
  where s.singleton
$$;
revoke all on function tedx.public_sale_config() from public;
grant execute on function tedx.public_sale_config() to anon, authenticated;

drop function tedx.hold_seat(uuid);
create function tedx.hold_seats(chosen_types uuid[])
returns table (
  registration_id uuid,
  booking uuid,
  phase uuid,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  profile tedx.profiles%rowtype;
  config tedx.settings%rowtype;
  open_phase tedx.sale_phases%rowtype;
  wanted integer := coalesce(cardinality(chosen_types), 0);
  today_local date := (now() at time zone 'Asia/Kolkata')::date;
  attempts integer;
  owned integer;
  seats_free integer;
  unused uuid[];
begin
  if actor is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  select * into profile from tedx.profiles p where p.user_id = actor;
  if not found then
    raise exception 'profile not found';
  end if;
  if wanted = 0 then
    raise exception 'choose at least one ticket';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  select * into config from tedx.settings s where s.singleton for update;
  select * into open_phase
  from tedx.sale_phases p
  where not p.force_closed and p.opens_at <= now() and p.closes_at > now()
  order by p.opens_at desc
  limit 1;
  if not found then
    raise exception 'sales are closed';
  end if;
  if exists (
    select 1 from unnest(chosen_types) chosen(id)
    where not exists (
      select 1 from tedx.ticket_types t where t.id = chosen.id and t.active
    )
  ) then
    raise exception 'ticket type unavailable';
  end if;
  if exists (
    select 1 from tedx.ticket_types t
    where t.id = any(chosen_types) and t.prices ->> open_phase.id::text is null
  ) then
    raise exception 'ticket is not priced for this sale phase';
  end if;
  if exists (
    select 1 from tedx.registrations r
    where r.status = 'blacklisted'
      and (r.user_id = actor or lower(r.email) = lower(profile.email))
  ) then
    raise exception 'registration is blacklisted' using errcode = '42501';
  end if;
  if exists (
    select 1 from tedx.registrations r
    where r.user_id = actor and r.status = 'refund_due'
  ) then
    raise exception 'registration requires admin review';
  end if;

  select count(*)::integer into owned from tedx.registrations r
  where r.user_id = actor and r.status = 'registered';
  if owned + wanted > config.max_tickets then
    raise exception 'one account can have up to % tickets', config.max_tickets;
  end if;

  perform 1 from tedx.registrations r
  where r.user_id = actor and r.status = 'started'
  for update;
  select array_agg(r.id order by r.created_at, r.id),
    coalesce(max(r.hold_attempts) filter (where r.attempt_date = today_local), 0)
  into unused, attempts
  from tedx.registrations r
  where r.user_id = actor and r.status = 'started';
  if attempts >= 3 then
    raise exception 'daily reservation attempt limit reached';
  end if;

  select least(
    config.capacity - count(*),
    open_phase.max_limit - count(*) filter (where r.phase_id = open_phase.id)
  )::integer into seats_free
  from tedx.registrations r
  where r.status = 'registered'
    or (
      r.status = 'started' and r.hold_expires_at > now()
      and r.user_id is distinct from actor
    );
  if seats_free <= 0 then
    raise exception 'no seats are left';
  end if;
  if seats_free < wanted then
    raise exception 'not enough seats, % left', seats_free;
  end if;

  booking := gen_random_uuid();
  phase := open_phase.id;
  expires_at := now() + make_interval(mins => config.hold_minutes);
  for i in 1..wanted loop
    if unused[i] is null then
      insert into tedx.registrations (
        user_id, source, name, email, ticket_type_id, phase_id, booking_id,
        status, hold_expires_at, hold_attempts, attempt_date, created_at
      ) values (
        actor, 'web', profile.full_name, profile.email, chosen_types[i],
        open_phase.id, booking, 'started', expires_at, attempts + 1,
        today_local, clock_timestamp()
      ) returning id into registration_id;
    else
      update tedx.registrations r
      set name = profile.full_name, email = profile.email,
          ticket_type_id = chosen_types[i], phase_id = open_phase.id,
          booking_id = booking, hold_expires_at = expires_at,
          hold_attempts = attempts + 1, attempt_date = today_local,
          created_at = clock_timestamp()
      where r.id = unused[i]
      returning r.id into registration_id;
    end if;
    return next;
  end loop;

  update tedx.registrations r
  set hold_expires_at = now()
  where r.user_id = actor and r.status = 'started'
    and r.booking_id <> booking and r.hold_expires_at > now();
end
$$;
revoke all on function tedx.hold_seats(uuid[]) from public, anon;
grant execute on function tedx.hold_seats(uuid[]) to authenticated;

drop function tedx.submit_registration(
  uuid, text, text, text, boolean, jsonb, jsonb, text, text, text, text
);
create function tedx.submit_booking(
  booking uuid,
  attendees jsonb,
  payment_utr text,
  payment_receipt_path text,
  payment_receipt_sha256 text
)
returns table (registration_id uuid, registration_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  config tedx.settings%rowtype;
  held tedx.registrations%rowtype;
  ticket tedx.ticket_types%rowtype;
  person jsonb;
  person_name text;
  names text[];
  ticket_count integer;
  hold_ends timestamptz;
  held_phase uuid;
  seats_free integer;
  next_status text := 'registered';
begin
  if actor is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  select * into config from tedx.settings s where s.singleton for update;
  select count(*)::integer, min(r.hold_expires_at)
  into ticket_count, hold_ends
  from tedx.registrations r
  where r.booking_id = booking and r.user_id = actor and r.status = 'started';
  if ticket_count = 0 then
    raise exception 'active reservation not found' using errcode = '42501';
  end if;
  if attendees is null or jsonb_typeof(attendees) <> 'array'
    or jsonb_array_length(attendees) <> ticket_count then
    raise exception 'every ticket needs its own details';
  end if;

  if payment_receipt_path is null
    or split_part(payment_receipt_path, '/', 1) <> actor::text then
    raise exception 'payment screenshot is required in the account folder';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'tedx-receipts' and o.name = payment_receipt_path
      and o.owner_id = actor::text
  ) then
    raise exception 'payment screenshot was not uploaded';
  end if;
  if payment_receipt_sha256 is null
    or payment_receipt_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid receipt checksum';
  end if;
  if exists (
    select 1 from tedx.registrations r
    where r.booking_id <> booking and r.status in ('registered', 'refund_due')
      and (
        r.receipt_path = payment_receipt_path
        or r.receipt_sha256 = payment_receipt_sha256
      )
  ) then
    raise exception 'this payment screenshot was already used';
  end if;
  if exists (
    select 1 from tedx.registrations r
    where r.booking_id <> booking and r.utr = nullif(btrim(payment_utr), '')
  ) then
    raise exception 'this UTR was already used';
  end if;

  if hold_ends <= now() then
    select r.phase_id into held_phase from tedx.registrations r
    where r.booking_id = booking limit 1;
    select least(
      config.capacity - count(*),
      (select p.max_limit from tedx.sale_phases p where p.id = held_phase)
        - count(*) filter (where r.phase_id = held_phase)
    )::integer into seats_free
    from tedx.registrations r
    where r.booking_id <> booking
      and (
        r.status = 'registered'
        or (r.status = 'started' and r.hold_expires_at > now())
      );
    if seats_free < ticket_count then
      next_status := 'refund_due';
    end if;
  end if;

  select coalesce(array_agg(lower(regexp_replace(btrim(r.name), '\s+', ' ', 'g'))), '{}')
  into names
  from tedx.registrations r
  where r.user_id = actor and r.status = 'registered';

  for held in
    select * from tedx.registrations r
    where r.booking_id = booking and r.user_id = actor and r.status = 'started'
    order by r.created_at, r.id
    for update
  loop
    select item into person from jsonb_array_elements(attendees) as items(item)
    where item ->> 'registration' = held.id::text
    limit 1;
    if not found then
      raise exception 'every ticket needs its own details';
    end if;
    person_name := regexp_replace(btrim(coalesce(person ->> 'name', '')), '\s+', ' ', 'g');
    if length(person_name) not between 1 and 160 then
      raise exception 'name is required';
    end if;
    if lower(person_name) = any(names) then
      raise exception 'each ticket needs a different person''s name';
    end if;
    names := names || lower(person_name);
    if coalesce(person ->> 'phone', '') !~ '^[+0-9][0-9 ()-]{6,24}$' then
      raise exception 'valid contact number is required';
    end if;
    if coalesce(person ->> 'food_pref', '') not in ('Not selected', 'veg', 'non-veg') then
      raise exception 'invalid food preference';
    end if;

    select * into ticket from tedx.ticket_types t
    where t.id = held.ticket_type_id and t.active;
    if not found then
      raise exception 'ticket type unavailable';
    end if;
    if ticket.prices ->> held.phase_id::text is null then
      raise exception 'ticket is not priced for this sale phase';
    end if;
    if not coalesce(tedx.valid_ticket_values(ticket.fields, person -> 'details'), false) then
      raise exception 'ticket details do not match the selected ticket type';
    end if;
    if ticket.needs_id_card and (
      split_part(coalesce(person ->> 'id_card_path', ''), '/', 1) <> actor::text
      or not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'tedx-id-cards' and o.name = person ->> 'id_card_path'
          and o.owner_id = actor::text
      )
    ) then
      raise exception 'ID card was not uploaded';
    end if;

    update tedx.registrations r
    set name = person_name, phone = btrim(person ->> 'phone'),
        food_pref = person ->> 'food_pref',
        fasting = coalesce((person ->> 'fasting')::boolean, false),
        details = person -> 'details',
        amount = (ticket.prices ->> held.phase_id::text)::numeric(10, 2),
        upi_id = config.upi_id, utr = nullif(btrim(payment_utr), ''),
        receipt_path = payment_receipt_path,
        receipt_sha256 = payment_receipt_sha256,
        id_card_path = case when ticket.needs_id_card then person ->> 'id_card_path' end,
        status = next_status,
        status_reason = case when next_status = 'refund_due'
          then 'hold expired and capacity was filled' end,
        ticket_code = case when next_status = 'registered'
          then tedx.new_ticket_code() end,
        hold_expires_at = null
    where r.id = held.id;
    registration_id := held.id;
    registration_status := next_status;
    return next;
  end loop;
end
$$;
revoke all on function tedx.submit_booking(uuid, jsonb, text, text, text) from public, anon;
grant execute on function tedx.submit_booking(uuid, jsonb, text, text, text) to authenticated;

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

create or replace function tedx.check_in(code text)
returns table (
  attendee_name text,
  attendee_role text,
  checked_in_at timestamptz,
  already boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  ticket tedx.registrations%rowtype;
begin
  if not tedx.is_staff() then
    raise exception 'staff access required' using errcode = '42501';
  end if;
  select * into ticket from tedx.registrations r
  where r.ticket_code = code and r.status = 'registered'
  for update;
  if not found then
    raise exception 'ticket not valid';
  end if;
  select p.role into attendee_role from tedx.profiles p
  where (
      p.user_id = ticket.user_id
      or (ticket.user_id is null and lower(p.email) = lower(ticket.email))
    )
    and not exists (
      select 1 from tedx.registrations r
      where r.user_id = ticket.user_id and r.status = 'registered'
        and (r.created_at, r.id) < (ticket.created_at, ticket.id)
    )
  limit 1;
  attendee_role := coalesce(attendee_role, 'participant');
  attendee_name := ticket.name;
  checked_in_at := coalesce(ticket.checked_in_at, now());
  already := ticket.checked_in_at is not null;
  if not already then
    update tedx.registrations r
    set checked_in_at = now(), checked_in_by = auth.uid()
    where r.id = ticket.id;
  end if;
  return next;
end
$$;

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
  select s.max_tickets * 2 + 3 into max_files
  from tedx.settings s where s.singleton;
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
