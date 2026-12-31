create extension if not exists pg_net;

create table tedx.google_sync (
  singleton boolean primary key default true check (singleton),
  sheet_url text check (sheet_url ~ '^https://docs\.google\.com/spreadsheets/(u/\d+/)?d/[\w-]{20,}'),
  folder_url text check (folder_url ~ '^https://drive\.google\.com/drive/(u/\d+/)?folders/[\w-]{20,}'),
  script_url text check (script_url ~ '^https://script\.google\.com/(a/)?macros/([\w.-]+/)?s/[\w-]{20,}/exec$'),
  requested_at timestamptz,
  reported_at timestamptz,
  synced_at timestamptz,
  error text,
  summary jsonb not null default '{}'
);

insert into tedx.google_sync default values;
alter table tedx.google_sync enable row level security;
revoke all on tedx.google_sync from public, anon, authenticated;
grant select on tedx.google_sync to authenticated;
create policy google_sync_admin_read on tedx.google_sync
  for select to authenticated using (tedx.is_admin());
create trigger google_sync_audit
  after update of sheet_url, folder_url, script_url on tedx.google_sync
  for each row execute function tedx.audit_row();
alter publication supabase_realtime add table tedx.google_sync;

select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'tedx_google_sync'
);

create function tedx.google_sync_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = 'tedx_google_sync'
$$;

create function tedx.google_sync_signal(everything boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target text;
begin
  select script_url into target from tedx.google_sync
  where sheet_url is not null and folder_url is not null;
  if target is null then
    return;
  end if;
  if not everything then
    perform 1 from net.http_request_queue
    where url = target limit 1 for update skip locked;
    if found then
      return;
    end if;
  end if;
  perform net.http_post(
    url := target,
    body := jsonb_build_object(
      'secret', tedx.google_sync_key(), 'everything', everything
    ),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'google sync signal failed: %', sqlerrm;
end
$$;

create function tedx.google_sync_on_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform tedx.google_sync_signal();
  return null;
end
$$;

create trigger registrations_google after insert or update or delete on tedx.registrations
  for each statement execute function tedx.google_sync_on_change();
create trigger profiles_google after insert or update or delete on tedx.profiles
  for each statement execute function tedx.google_sync_on_change();
create trigger user_invites_google after insert or update or delete on tedx.user_invites
  for each statement execute function tedx.google_sync_on_change();
create trigger notes_google after insert or update or delete on tedx.notes
  for each statement execute function tedx.google_sync_on_change();
create trigger settings_google after update on tedx.settings
  for each statement execute function tedx.google_sync_on_change();
create trigger sale_phases_google after insert or update or delete on tedx.sale_phases
  for each statement execute function tedx.google_sync_on_change();
create trigger ticket_types_google after insert or update or delete on tedx.ticket_types
  for each statement execute function tedx.google_sync_on_change();

create function tedx.google_sync_secret()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not tedx.is_admin() then
    raise exception 'admin access required';
  end if;
  return tedx.google_sync_key();
end
$$;

create function tedx.google_sync_save(sheet text, folder text, script text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not tedx.is_admin() then
    raise exception 'admin access required';
  end if;
  update tedx.google_sync set
    sheet_url = nullif(btrim(sheet), ''),
    folder_url = nullif(btrim(folder), ''),
    script_url = nullif(btrim(script), ''),
    requested_at = now(),
    error = null
  where singleton;
  perform tedx.google_sync_signal();
end
$$;

create function tedx.google_sync_now()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not tedx.is_admin() then
    raise exception 'admin access required';
  end if;
  update tedx.google_sync set requested_at = now() where singleton;
  perform tedx.google_sync_signal(true);
end
$$;

create function tedx.google_sync_snapshot(secret text, include_audit boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if secret is null or secret is distinct from tedx.google_sync_key() then
    raise exception 'wrong secret';
  end if;
  return jsonb_build_object(
    'links', (select jsonb_build_object('sheet', sheet_url, 'folder', folder_url) from tedx.google_sync),
    'registrations', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at, r.id), '[]') from tedx.registrations r),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at, p.user_id), '[]') from tedx.profiles p),
    'user_invites', (select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at, i.id), '[]') from tedx.user_invites i),
    'ticket_types', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order, t.id), '[]') from tedx.ticket_types t),
    'sale_phases', (select coalesce(jsonb_agg(to_jsonb(s) order by s.opens_at, s.id), '[]') from tedx.sale_phases s),
    'settings', (select to_jsonb(c) from tedx.settings c),
    'notes', (select coalesce(jsonb_agg(to_jsonb(n) order by n.id), '[]') from tedx.notes n),
    'stored_photos', (
      select coalesce(jsonb_agg(o.bucket_id || '/' || o.name order by o.bucket_id, o.name), '[]')
      from storage.objects o
      where (o.bucket_id = 'tedx-receipts' and o.name in (select r.receipt_path from tedx.registrations r))
        or (o.bucket_id = 'tedx-id-cards' and o.name in (select r.id_card_path from tedx.registrations r))
        or (o.bucket_id = 'tedx-assets' and o.name in (select c.payment_qr_path from tedx.settings c))
    )
  ) || case when include_audit then jsonb_build_object(
    'audit_log', (select coalesce(jsonb_agg(to_jsonb(a) order by a.id), '[]') from tedx.audit_log a)
  ) else '{}'::jsonb end;
end
$$;

create function tedx.google_sync_report(secret text, failure text, details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if secret is null or secret is distinct from tedx.google_sync_key() then
    raise exception 'wrong secret';
  end if;
  update tedx.google_sync set
    reported_at = now(),
    synced_at = case when failure is null then now() else synced_at end,
    error = left(failure, 500),
    summary = case when failure is null then coalesce(details, '{}') else summary end
  where singleton;
end
$$;

revoke all on function
  tedx.google_sync_key(), tedx.google_sync_signal(boolean), tedx.google_sync_on_change(),
  tedx.google_sync_secret(), tedx.google_sync_save(text, text, text), tedx.google_sync_now(),
  tedx.google_sync_snapshot(text, boolean), tedx.google_sync_report(text, text, jsonb)
from public, anon, authenticated;
grant execute on function
  tedx.google_sync_secret(), tedx.google_sync_save(text, text, text), tedx.google_sync_now()
to authenticated;
grant usage on schema tedx to service_role;
grant execute on function
  tedx.google_sync_snapshot(text, boolean), tedx.google_sync_report(text, text, jsonb)
to service_role;
