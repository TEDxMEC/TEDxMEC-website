create schema if not exists tedx;
grant usage on schema tedx to anon, authenticated;

create table tedx.settings (
  singleton boolean primary key default true check (singleton),
  event_name text not null default 'TEDxMEC',
  venue text,
  starts_at timestamptz,
  capacity integer not null default 200 check (capacity > 0),
  hold_minutes integer not null default 10 check (hold_minutes between 1 and 60),
  upi_id text,
  payee_name text,
  payment_qr_path text,
  certificates_release_at timestamptz,
  custom_columns jsonb not null default '[]'::jsonb check (jsonb_typeof(custom_columns) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into tedx.settings (singleton) values (true);

create table tedx.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'participant' check (role in ('participant', 'volunteer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table tedx.sale_phases (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  opens_at timestamptz not null,
  closes_at timestamptz not null check (closes_at > opens_at),
  max_limit integer not null check (max_limit > 0),
  force_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function tedx.valid_ticket_fields(value jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  field jsonb;
  field_key text;
begin
  if jsonb_typeof(value) <> 'array' then
    return false;
  end if;
  for field in select item from jsonb_array_elements(value) as items(item) loop
    if jsonb_typeof(field) <> 'object'
      or jsonb_typeof(field -> 'key') <> 'string'
      or length(btrim(field ->> 'key')) = 0
      or jsonb_typeof(field -> 'label') <> 'string'
      or length(btrim(field ->> 'label')) = 0
      or jsonb_typeof(field -> 'required') <> 'boolean'
      or coalesce(field ->> 'type', '') not in ('text', 'select', 'year') then
      return false;
    end if;
    field_key := field ->> 'key';
    if (select count(*) from jsonb_array_elements(value) as other(item) where item ->> 'key' = field_key) <> 1 then
      return false;
    end if;
    if field ->> 'type' = 'select' and (jsonb_typeof(field -> 'options') <> 'array' or jsonb_array_length(field -> 'options') = 0) then
      return false;
    end if;
    if field ? 'min' and jsonb_typeof(field -> 'min') <> 'number' then
      return false;
    end if;
    if field ? 'max' and jsonb_typeof(field -> 'max') <> 'number' then
      return false;
    end if;
    if field ? 'min' and field ? 'max' and (field ->> 'min')::numeric > (field ->> 'max')::numeric then
      return false;
    end if;
  end loop;
  return true;
exception when others then
  return false;
end
$$;

create or replace function tedx.valid_ticket_prices(prices_json jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  entry record;
begin
  if jsonb_typeof(prices_json) <> 'object' then
    return false;
  end if;
  for entry in select item.key, item.amount from jsonb_each(prices_json) as item(key, amount) loop
    if entry.key !~ '^[0-9a-fA-F-]{36}$'
      or jsonb_typeof(entry.amount) <> 'number'
      or (entry.amount #>> '{}')::numeric < 0 then
      return false;
    end if;
  end loop;
  return true;
exception when others then
  return false;
end
$$;

create table tedx.ticket_types (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (length(btrim(label)) > 0),
  fields jsonb not null default '[]'::jsonb check (tedx.valid_ticket_fields(fields)),
  needs_id_card boolean not null default false,
  prices jsonb not null default '{}'::jsonb check (tedx.valid_ticket_prices(prices)),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into tedx.ticket_types (label, fields, needs_id_card, prices, sort_order) values
  ('MEC', '[{"key":"year_of_study","label":"Year of study","type":"select","required":true,"options":["1st year","2nd year","3rd year","4th year"]}]'::jsonb, true, '{}'::jsonb, 10),
  ('xMEC', '[{"key":"year_of_graduation","label":"Year of graduation","type":"year","required":true,"min":1980,"max":2026}]'::jsonb, false, '{}'::jsonb, 20),
  ('non-MEC', '[{"key":"organization_name","label":"Organization name","type":"text","required":true,"min":1,"max":160}]'::jsonb, false, '{}'::jsonb, 30);

create table tedx.registrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  source text not null default 'web' check (source in ('web', 'admin')),
  name text not null,
  email text not null,
  phone text,
  food_pref text not null default 'Not selected' check (food_pref in ('Not selected', 'veg', 'non-veg')),
  fasting boolean not null default false,
  ticket_type_id uuid not null references tedx.ticket_types (id),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object'),
  phase_id uuid references tedx.sale_phases (id),
  amount numeric(10, 2),
  upi_id text,
  utr text,
  receipt_path text,
  receipt_sha256 text check (receipt_sha256 is null or receipt_sha256 ~ '^[0-9a-f]{64}$'),
  id_card_path text,
  status text not null default 'started' check (status in ('started', 'registered', 'removed', 'blacklisted', 'refund_due')),
  status_reason text,
  payment_check text not null default 'unchecked' check (payment_check in ('unchecked', 'verified', 'mismatch')),
  hold_expires_at timestamptz,
  hold_attempts integer not null default 0 check (hold_attempts >= 0),
  attempt_date date,
  ticket_code text unique,
  confirmation_sent_at timestamptz,
  checked_in_at timestamptz,
  checked_in_by uuid,
  certificate_code text unique,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint registrations_email_unique unique (email),
  constraint registrations_utr_unique unique (utr),
  constraint registrations_registered_ticket check (status <> 'registered' or ticket_code is not null)
);

create index registrations_status_created_idx on tedx.registrations (status, created_at desc);
create index registrations_phase_status_idx on tedx.registrations (phase_id, status);
create index registrations_email_lower_idx on tedx.registrations (lower(email));

create table tedx.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_role text,
  action text not null,
  table_name text not null,
  row_id text not null,
  old_data jsonb,
  new_data jsonb
);

create index audit_log_at_idx on tedx.audit_log (at desc);
create index audit_log_actor_at_idx on tedx.audit_log (actor_id, at desc);

create or replace function tedx.current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from tedx.profiles p where p.user_id = (select auth.uid())
$$;

create or replace function tedx.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(tedx.current_role() in ('volunteer', 'admin'), false)
$$;

create or replace function tedx.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(tedx.current_role() = 'admin', false)
$$;

create or replace function tedx.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_value jsonb;
  new_value jsonb;
  affected_id text;
  actor uuid := auth.uid();
begin
  if tg_op <> 'INSERT' then
    old_value := to_jsonb(old);
  end if;
  if tg_op <> 'DELETE' then
    new_value := to_jsonb(new);
  end if;
  affected_id := coalesce(new_value ->> 'id', new_value ->> 'user_id', old_value ->> 'id', old_value ->> 'user_id', 'singleton');
  insert into tedx.audit_log (actor_id, actor_role, action, table_name, row_id, old_data, new_data)
  values (actor, coalesce(tedx.current_role(), 'system'), tg_op, tg_table_name, affected_id, old_value, new_value);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

create or replace function tedx.touch_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_table_name = 'registrations' then
    new.version := old.version + 1;
  end if;
  return new;
end
$$;

create or replace function tedx.prevent_registration_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'registrations cannot be hard deleted';
end
$$;

create or replace function tedx.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_role text;
begin
  perform pg_advisory_xact_lock(hashtextextended('tedx:first-admin-bootstrap', 0));
  if exists (select 1 from tedx.profiles p where p.role = 'admin') then
    assigned_role := 'participant';
  else
    assigned_role := 'admin';
  end if;
  insert into tedx.profiles (user_id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    assigned_role
  );
  return new;
end
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function tedx.handle_new_user();

create trigger settings_touch before update on tedx.settings for each row execute function tedx.touch_row();
create trigger profiles_touch before update on tedx.profiles for each row execute function tedx.touch_row();
create trigger sale_phases_touch before update on tedx.sale_phases for each row execute function tedx.touch_row();
create trigger ticket_types_touch before update on tedx.ticket_types for each row execute function tedx.touch_row();
create trigger registrations_touch before update on tedx.registrations for each row execute function tedx.touch_row();
create trigger registrations_no_delete before delete on tedx.registrations for each row execute function tedx.prevent_registration_delete();

create trigger settings_audit after insert or update or delete on tedx.settings for each row execute function tedx.audit_row();
create trigger profiles_audit after insert or update or delete on tedx.profiles for each row execute function tedx.audit_row();
create trigger sale_phases_audit after insert or update or delete on tedx.sale_phases for each row execute function tedx.audit_row();
create trigger ticket_types_audit after insert or update or delete on tedx.ticket_types for each row execute function tedx.audit_row();
create trigger registrations_audit after insert or update or delete on tedx.registrations for each row execute function tedx.audit_row();

alter table tedx.settings enable row level security;
alter table tedx.profiles enable row level security;
alter table tedx.sale_phases enable row level security;
alter table tedx.ticket_types enable row level security;
alter table tedx.registrations enable row level security;
alter table tedx.audit_log enable row level security;

create policy settings_staff_read on tedx.settings for select to authenticated using (tedx.is_staff());
create policy settings_admin_update on tedx.settings for update to authenticated using (tedx.is_admin()) with check (tedx.is_admin());

create policy profiles_read_self_or_staff on tedx.profiles for select to authenticated using (user_id = (select auth.uid()) or tedx.is_staff());

create policy sale_phases_public_read on tedx.sale_phases for select to anon, authenticated using (not force_closed);
create policy sale_phases_admin_insert on tedx.sale_phases for insert to authenticated with check (tedx.is_admin());
create policy sale_phases_admin_update on tedx.sale_phases for update to authenticated using (tedx.is_admin()) with check (tedx.is_admin());
create policy sale_phases_admin_delete on tedx.sale_phases for delete to authenticated using (tedx.is_admin());

create policy ticket_types_public_read on tedx.ticket_types for select to anon, authenticated using (active or tedx.is_staff());
create policy ticket_types_admin_insert on tedx.ticket_types for insert to authenticated with check (tedx.is_admin());
create policy ticket_types_admin_update on tedx.ticket_types for update to authenticated using (tedx.is_admin()) with check (tedx.is_admin());
create policy ticket_types_admin_delete_unused on tedx.ticket_types for delete to authenticated using (tedx.is_admin() and not exists (select 1 from tedx.registrations r where r.ticket_type_id = ticket_types.id));

create policy registrations_read_self_or_staff on tedx.registrations for select to authenticated using (user_id = (select auth.uid()) or tedx.is_staff());

create policy audit_admin_read on tedx.audit_log for select to authenticated using (tedx.is_admin());

revoke all on tedx.settings, tedx.profiles, tedx.sale_phases, tedx.ticket_types, tedx.registrations, tedx.audit_log from anon, authenticated;
grant select on tedx.settings to authenticated;
grant update (event_name, venue, starts_at, capacity, hold_minutes, upi_id, payee_name, payment_qr_path, certificates_release_at, custom_columns) on tedx.settings to authenticated;
grant select on tedx.profiles to authenticated;
grant select on tedx.sale_phases to anon, authenticated;
grant insert, update, delete on tedx.sale_phases to authenticated;
grant select on tedx.ticket_types to anon, authenticated;
grant insert, update, delete on tedx.ticket_types to authenticated;
grant select on tedx.registrations to authenticated;
grant select on tedx.audit_log to authenticated;
grant usage, select on all sequences in schema tedx to authenticated;

grant execute on function tedx.current_role() to authenticated;
grant execute on function tedx.is_staff() to anon, authenticated;
grant execute on function tedx.is_admin() to authenticated;
