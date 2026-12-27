create table tedx.sale_signal (
  singleton boolean primary key default true check (singleton),
  changed_at timestamptz not null default now()
);

insert into tedx.sale_signal default values;

alter table tedx.sale_signal enable row level security;
revoke all on tedx.sale_signal from anon, authenticated;
grant select on tedx.sale_signal to anon, authenticated;
create policy sale_signal_public_read on tedx.sale_signal
  for select to anon, authenticated
  using (true);

create function tedx.signal_sale_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update tedx.sale_signal set changed_at = clock_timestamp() where singleton;
  return null;
end
$$;

revoke all on function tedx.signal_sale_change() from public, anon, authenticated;

create trigger sale_phases_signal
  after insert or update or delete on tedx.sale_phases
  for each statement execute function tedx.signal_sale_change();
create trigger ticket_types_signal
  after insert or update or delete on tedx.ticket_types
  for each statement execute function tedx.signal_sale_change();
create trigger settings_signal
  after update on tedx.settings
  for each statement execute function tedx.signal_sale_change();

alter publication supabase_realtime add table tedx.sale_signal;
