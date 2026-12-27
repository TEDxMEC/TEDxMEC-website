create or replace function tedx.admin_add_registration(
  attendee_name text,
  attendee_email text,
  attendee_phone text,
  ticket_type uuid,
  attendee_amount numeric,
  attendee_details jsonb,
  attendee_id_card_path text default null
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
  result tedx.registrations%rowtype;
  used_total integer;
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
  if attendee_amount is null or not (attendee_amount between 0 and 1000000) then
    raise exception 'amount must be zero or more';
  end if;
  if attendee_details is null or jsonb_typeof(attendee_details) <> 'object' then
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
  if exists (select 1 from tedx.registrations r where lower(r.email) = lower(btrim(attendee_email))) then
    raise exception 'this email already has a registration';
  end if;
  select count(*)::integer into used_total from tedx.registrations r
  where r.status = 'registered' or (r.status = 'started' and r.hold_expires_at > now());
  if used_total >= config.capacity then
    raise exception 'event capacity reached';
  end if;
  insert into tedx.registrations (
    source, name, email, phone, ticket_type_id, details, amount, id_card_path, status, ticket_code
  ) values (
    'admin', btrim(attendee_name), lower(btrim(attendee_email)), nullif(btrim(attendee_phone), ''),
    ticket_type, attendee_details, round(attendee_amount, 2), attendee_id_card_path,
    'registered', upper(replace(gen_random_uuid()::text, '-', ''))
  ) returning * into result;
  return result;
end
$$;

revoke all on function tedx.admin_add_registration(text, text, text, uuid, numeric, jsonb, text) from public;
grant execute on function tedx.admin_add_registration(text, text, text, uuid, numeric, jsonb, text) to authenticated;

create table tedx.user_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 320),
  full_name text not null default '' check (length(full_name) <= 160),
  role text not null check (role in ('volunteer', 'admin')),
  custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object'),
  created_at timestamptz not null default now()
);

alter table tedx.user_invites enable row level security;
revoke all on tedx.user_invites from anon, authenticated;
grant select, delete on tedx.user_invites to authenticated;
grant update (full_name, role, custom) on tedx.user_invites to authenticated;

create policy user_invites_admin_read on tedx.user_invites for select to authenticated using (tedx.is_admin());
create policy user_invites_admin_update on tedx.user_invites for update to authenticated using (tedx.is_admin()) with check (tedx.is_admin());
create policy user_invites_admin_delete on tedx.user_invites for delete to authenticated using (tedx.is_admin());

create trigger user_invites_audit after insert or update or delete on tedx.user_invites
for each row execute function tedx.audit_row();

create or replace function tedx.admin_add_user(user_email text, user_role text, user_name text default '')
returns tedx.user_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_email text := lower(btrim(user_email));
  result tedx.user_invites%rowtype;
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if clean_email is null or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'valid email is required';
  end if;
  if user_role is null or user_role not in ('volunteer', 'admin') then
    raise exception 'role must be volunteer or admin';
  end if;
  if exists (select 1 from tedx.profiles p where lower(p.email) = clean_email) then
    raise exception 'this person already has an account, change their role in the table';
  end if;
  if exists (select 1 from tedx.user_invites i where i.email = clean_email) then
    raise exception 'this email was already added';
  end if;
  insert into tedx.user_invites (email, role, full_name)
  values (clean_email, user_role, btrim(coalesce(user_name, '')))
  returning * into result;
  return result;
end
$$;

revoke all on function tedx.admin_add_user(text, text, text) from public;
grant execute on function tedx.admin_add_user(text, text, text) to authenticated;

create or replace function tedx.claim_user_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite tedx.user_invites%rowtype;
begin
  if new.provider <> 'google' or (new.identity_data ->> 'email_verified') is distinct from 'true' then
    return new;
  end if;
  delete from tedx.user_invites i
  where i.email = lower(btrim(new.identity_data ->> 'email'))
  returning i.* into invite;
  if found then
    update tedx.profiles p
    set role = case when p.role = 'admin' then p.role else invite.role end,
        full_name = coalesce(nullif(p.full_name, ''), invite.full_name),
        custom = invite.custom || p.custom
    where p.user_id = new.user_id;
  end if;
  return new;
end
$$;

revoke all on function tedx.claim_user_invite() from public;

create trigger tedx_claim_user_invite after insert on auth.identities
for each row execute function tedx.claim_user_invite();
